-- ═══════════════════════════════════════════════════════════════════
--  SALA PRO — CHIUSURA DI GIORNATA E COLLEGAMENTO CON LA CUCINA
--  Dopo i moduli. Si può rieseguire.
--
--  sala_giorno(ts)            il giorno di servizio di un momento: ora italiana, e fino alle 5 del mattino
--                             conta ancora la sera prima (il tavolo chiuso all'una è della cena)
--  sala_chiusura(owner, g)    il riepilogo del giorno: incasso, coperti, servizi, venduto, vini, prenotazioni
--  sala_chiavi                chiavi per leggere il riepilogo da fuori (Chef's Organizer, commercialista…),
--                             salvate solo come impronta (sha256): la chiave si vede una volta sola
--  sala_chiusura_chiave(k, g) il riepilogo con la chiave, per /api/riepilogo (anche senza accesso)
-- ═══════════════════════════════════════════════════════════════════

create or replace function public.sala_giorno(ts timestamptz)
returns date language sql immutable as $$ select ((ts at time zone 'Europe/Rome') - interval '5 hours')::date $$;
create or replace function public.sala_oggi()
returns date language sql stable as $$ select public.sala_giorno(now()) $$;

-- «oggi» del Servizio: giorno di servizio italiano, non il giorno UTC del server
create or replace function public.sv_stato(p_owner uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'zone',   coalesce((select jsonb_agg(z order by z.ordine, z.created_at) from public.sv_zone z where z.owner_id = p_owner), '[]'::jsonb),
    'tavoli', coalesce((select jsonb_agg(t order by t.num) from public.sv_tavoli t where t.owner_id = p_owner), '[]'::jsonb),
    'carta',  coalesce((select jsonb_agg(c order by c.portata, c.categoria, c.ordine, c.nome) from public.sv_carta c where c.owner_id = p_owner), '[]'::jsonb),
    'sedute', coalesce((select jsonb_agg(s order by s.aperta_il) from public.sv_sedute s where s.owner_id = p_owner and s.stato <> 'chiuso'), '[]'::jsonb),
    'righe',  coalesce((select jsonb_agg(r order by r.portata, r.created_at) from public.sv_righe r join public.sv_sedute s on s.id = r.seduta_id where r.owner_id = p_owner and s.stato <> 'chiuso'), '[]'::jsonb),
    'oggi',   (select jsonb_build_object('tavoli', count(*), 'coperti', coalesce(sum(coperti), 0), 'incasso', coalesce(sum(totale), 0))
                 from public.sv_sedute where owner_id = p_owner and stato = 'chiuso' and chiusa_il >= now() - interval '30 hours' and public.sala_giorno(chiusa_il) = public.sala_oggi())
              -- il ritmo della sala: minuti medi tra una uscita e la successiva, sui tavoli di oggi
              || jsonb_build_object('tra_uscite', (
                 with u as (select r.seduta_id, r.portata, min(r.marcia_il) m from public.sv_righe r join public.sv_sedute s on s.id = r.seduta_id
                             where r.owner_id = p_owner and s.aperta_il >= now() - interval '30 hours' and public.sala_giorno(s.aperta_il) = public.sala_oggi()
                               and r.portata > 0 and r.marcia_il is not null group by 1, 2),
                      d as (select extract(epoch from (m - lag(m) over (partition by seduta_id order by portata))) / 60 x from u)
                 select round(avg(x)) from d where x > 1 and x < 120))
  );
$$;

create index if not exists sv_sedute_chiuse on public.sv_sedute(owner_id, chiusa_il) where stato = 'chiuso';

-- i tavoli chiusi in un giorno di servizio
create or replace function public._sala_sedute(p_owner uuid, p_giorno date)
returns table(id uuid, coperti int, totale numeric, aperta_il timestamptz, chiusa_il timestamptz, servizio text)
language sql stable security definer set search_path = public as $$
  select s.id, s.coperti, coalesce(s.totale, 0), s.aperta_il, s.chiusa_il,
         case when extract(hour from s.aperta_il at time zone 'Europe/Rome') between 5 and 15 then 'pranzo' else 'cena' end
    from public.sv_sedute s
   where s.owner_id = p_owner and s.stato = 'chiuso'
     and s.chiusa_il >= (p_giorno::timestamp + interval '5 hours') at time zone 'Europe/Rome'
     and s.chiusa_il <  (p_giorno::timestamp + interval '29 hours') at time zone 'Europe/Rome';
$$;
revoke all on function public._sala_sedute(uuid, date) from public, anon, authenticated;

-- il riepilogo vero e proprio (interno: lo chiamano solo le due funzioni pubbliche qui sotto)
create or replace function public._sala_chiusura(p_owner uuid, p_giorno date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare tot jsonb; serv jsonb; ven jsonb; vin jsonb := '[]'::jsonb; pr jsonb := null; aperti jsonb; has_vini boolean; rc jsonb := null;
begin
  select jsonb_build_object('tavoli', count(*), 'coperti', coalesce(sum(coperti), 0), 'incasso', coalesce(sum(totale), 0),
           'medio_coperto', case when sum(coperti) > 0 then round(sum(totale) / sum(coperti), 2) end,
           'medio_tavolo', case when count(*) > 0 then round(sum(totale) / count(*), 2) end,
           'minuti_medi', round(avg(extract(epoch from (chiusa_il - aperta_il)) / 60)))
    into tot from public._sala_sedute(p_owner, p_giorno);
  -- mance e sconti (dalla v2 del Servizio) e il ritmo medio tra le uscite
  tot := tot || (select jsonb_build_object('mance', coalesce(sum(s.mancia), 0), 'sconti', coalesce(sum(s.sconto), 0))
                   from public.sv_sedute s join public._sala_sedute(p_owner, p_giorno) x on x.id = s.id)
             -- v3 del Servizio: offerti (omaggi con il loro valore) e coperto incassato
             || (select jsonb_build_object('offerti', coalesce(sum(r.qta * coalesce(r.prezzo, 0)) filter (where r.omaggio is not null), 0),
                                           'offerti_n', coalesce(sum(r.qta) filter (where r.omaggio is not null), 0),
                                           'coperto', coalesce(sum(r.qta * coalesce(r.prezzo, 0)) filter (where c.coperto and r.omaggio is null), 0))
                   from public.sv_righe r join public._sala_sedute(p_owner, p_giorno) x on x.id = r.seduta_id left join public.sv_carta c on c.id = r.carta_id)
             || jsonb_build_object('tra_uscite', (
                  with u as (select r.seduta_id, r.portata, min(r.marcia_il) m from public.sv_righe r join public._sala_sedute(p_owner, p_giorno) x on x.id = r.seduta_id
                              where r.portata > 0 and r.marcia_il is not null group by 1, 2),
                       d as (select extract(epoch from (m - lag(m) over (partition by seduta_id order by portata))) / 60 v from u)
                  select round(avg(v)) from d where v > 1 and v < 120));
  select coalesce(jsonb_agg(x order by x->>'servizio' desc), '[]'::jsonb) into serv from (
    select jsonb_build_object('servizio', servizio, 'tavoli', count(*), 'coperti', sum(coperti), 'incasso', sum(totale)) x from public._sala_sedute(p_owner, p_giorno) group by servizio) q;
  -- venduto: piatti, bevande e vini dei tavoli chiusi
  select coalesce(jsonb_agg(x order by (x->>'qta')::int desc, x->>'nome'), '[]'::jsonb) into ven from (
    select jsonb_build_object('nome', r.nome, 'categoria', coalesce(c.categoria, 'Fuori carta'), 'portata', min(r.portata), 'qta', sum(r.qta), 'importo', coalesce(sum(r.qta * coalesce(r.prezzo, 0)) filter (where r.omaggio is null), 0), 'offerti', coalesce(sum(r.qta) filter (where r.omaggio is not null), 0)) x
      from public.sv_righe r join public._sala_sedute(p_owner, p_giorno) s on s.id = r.seduta_id left join public.sv_carta c on c.id = r.carta_id
     where not coalesce(c.coperto, false)
     group by r.nome, coalesce(c.categoria, 'Fuori carta')) q;
  -- vini (se c'è la Cantina): bottiglie e calici venduti dalle comande
  select exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'sv_carta' and column_name = 'vino_id') into has_vini;
  if has_vini then
    execute $q$ select coalesce(jsonb_agg(x order by x->>'nome'), '[]'::jsonb) from (
        select jsonb_build_object('nome', v.nome || coalesce(' ' || v.annata, ''), 'bottiglie', coalesce(sum(r.qta) filter (where not c.calice), 0), 'calici', coalesce(sum(r.qta) filter (where c.calice), 0), 'importo', sum(r.qta * coalesce(r.prezzo, 0))) x
          from public.sv_righe r join public._sala_sedute($1, $2) s on s.id = r.seduta_id join public.sv_carta c on c.id = r.carta_id join public.ca_vini v on v.id = c.vino_id
         group by v.nome, v.annata) q $q$
      into vin using p_owner, p_giorno;
  end if;
  if to_regclass('public.pr_prenotazioni') is not null then
    execute $q$ select jsonb_build_object('totale', count(*) filter (where canale is distinct from 'Walk-in' and stato <> 'attesa'), 'arrivate', count(*) filter (where stato = 'arrivata' and canale is distinct from 'Walk-in'),
        'no_show', count(*) filter (where stato = 'no_show'), 'cancellate', count(*) filter (where stato = 'cancellata'), 'walk_in', count(*) filter (where canale = 'Walk-in'),
        'coperti_prenotati', coalesce(sum(coperti) filter (where stato in ('confermata','arrivata') and canale is distinct from 'Walk-in'), 0))
      from public.pr_prenotazioni where owner_id = $1 and giorno = $2 $q$ into pr using p_owner, p_giorno;
  end if;
  select jsonb_build_object('tavoli', count(*), 'coperti', coalesce(sum(coperti), 0)) into aperti from public.sv_sedute where owner_id = p_owner and stato <> 'chiuso' and public.sala_giorno(aperta_il) = p_giorno;
  -- il foglio di recap del giorno (supabase/recap.sql), se c'è: cassa e venduto scritti a mano
  if to_regclass('public.sala_recap') is not null then
    execute $q$ select jsonb_build_object('cassa', dati->'cassa', 'venduto', coalesce(dati->'venduto', '[]'::jsonb), 'note', dati->'note', 'at', created_at)
      from public.sala_recap where owner_id = $1 and giorno = $2 and annullato_il is null order by created_at desc limit 1 $q$ into rc using p_owner, p_giorno;
  end if;
  return jsonb_build_object('giorno', p_giorno, 'totale', tot, 'servizi', serv, 'venduto', ven, 'vini', coalesce(vin, '[]'::jsonb), 'prenotazioni', pr, 'ancora_aperti', aperti, 'recap', rc,
    'locale', (select brand_name from public.user_settings where user_id = p_owner), 'creato_il', now());
end $$;
revoke all on function public._sala_chiusura(uuid, date) from public, anon, authenticated;

create or replace function public.sala_chiusura(p_owner uuid, p_giorno date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.wl_can_read(p_owner) then raise exception 'Non fai parte di questa sala'; end if;
  return public._sala_chiusura(p_owner, coalesce(p_giorno, public.sala_oggi()));
end $$;
revoke all on function public.sala_chiusura(uuid, date) from public;
grant execute on function public.sala_chiusura(uuid, date) to authenticated;

-- ─── CHIAVI PER IL COLLEGAMENTO ────────────────────────────────────
create table if not exists public.sala_chiavi (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users(id) on delete cascade,
  nome        text not null default 'Cucina',
  impronta    text not null unique,
  creata_il   timestamptz not null default now(),
  creata_da   uuid default auth.uid(),
  ultimo_uso  timestamptz,
  usi         int not null default 0,
  revocata    boolean not null default false
);
create index if not exists sala_chiavi_owner on public.sala_chiavi(owner_id);
create index if not exists sala_chiavi_da on public.sala_chiavi(creata_da);
alter table public.sala_chiavi enable row level security;
revoke all on public.sala_chiavi from anon, authenticated;   -- solo dalle funzioni: l'impronta non esce mai

create or replace function public.sala_chiave_nuova(p_owner uuid, p_nome text default 'Cucina')
returns text language plpgsql security definer set search_path = public as $$
declare k text := 'sp_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not public.wl_is_admin(p_owner) then raise exception 'Solo titolare, admin e maître creano collegamenti'; end if;
  insert into public.sala_chiavi(owner_id, nome, impronta) values (p_owner, left(coalesce(nullif(trim(p_nome), ''), 'Cucina'), 60), encode(sha256(convert_to(k, 'UTF8')), 'hex'));
  return k;
end $$;
create or replace function public.sala_chiavi_elenco(p_owner uuid)
returns table(id uuid, nome text, creata_il timestamptz, ultimo_uso timestamptz, usi int)
language sql stable security definer set search_path = public as $$
  select c.id, c.nome, c.creata_il, c.ultimo_uso, c.usi from public.sala_chiavi c where c.owner_id = p_owner and not c.revocata and public.wl_is_admin(p_owner) order by c.creata_il;
$$;
create or replace function public.sala_chiave_revoca(p_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare o uuid;
begin
  select owner_id into o from public.sala_chiavi where id = p_id;
  if o is null or not public.wl_is_admin(o) then raise exception 'Collegamento non trovato'; end if;
  update public.sala_chiavi set revocata = true where id = p_id;
  return true;
end $$;
-- il riepilogo con la chiave: per /api/riepilogo (la chiama il server con la chiave pubblica)
create or replace function public.sala_chiusura_chiave(p_chiave text, p_giorno date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.sala_chiavi;
begin
  select * into c from public.sala_chiavi where impronta = encode(sha256(convert_to(coalesce(p_chiave, ''), 'UTF8')), 'hex') and not revocata;
  if c.id is null then raise exception 'Chiave non valida' using errcode = '28000'; end if;
  update public.sala_chiavi set ultimo_uso = now(), usi = usi + 1 where id = c.id;
  return public._sala_chiusura(c.owner_id, coalesce(p_giorno, public.sala_oggi()));
end $$;
revoke all on function public.sala_chiave_nuova(uuid, text), public.sala_chiavi_elenco(uuid), public.sala_chiave_revoca(uuid), public.sala_chiusura_chiave(text, date) from public;
grant execute on function public.sala_chiave_nuova(uuid, text), public.sala_chiavi_elenco(uuid), public.sala_chiave_revoca(uuid) to authenticated;
grant execute on function public.sala_chiusura_chiave(text, date) to anon, authenticated;

-- ─── CRUSCOTTO DELLA HOME ─────────────────────────────────────────
-- Tutto quello che serve alla home in una chiamata: prenotazioni e arrivi di oggi, VIP, allergie,
-- sala (tavoli aperti, coperti, conti), incasso, cantina sotto scorta, briefing. Valgono le regole RLS.
create or replace function public.sala_cruscotto(p_owner uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  with g as (select public.sala_oggi() d, case when extract(hour from now() at time zone 'Europe/Rome') between 5 and 15 then 'pranzo' else 'cena' end serv),
  pr as (select p.*, (select num from public.sv_tavoli t where t.id = p.tavolo_id) tavolo_num, (select o.visite from public.pr_ospiti o where o.id = p.ospite_id) visite, (select o.preferenze from public.pr_ospiti o where o.id = p.ospite_id) preferenze
           from public.pr_prenotazioni p, g where p.owner_id = p_owner and p.giorno = g.d),
  se as (select s.*, (select coalesce(sum(r.qta * coalesce(r.prezzo, 0)) filter (where r.omaggio is null), 0) from public.sv_righe r where r.seduta_id = s.id) aperto from public.sv_sedute s where s.owner_id = p_owner and s.stato <> 'chiuso')
  select jsonb_build_object(
    'giorno', (select d from g), 'servizio', (select serv from g),
    'prenotazioni', jsonb_build_object(
      'totale', (select count(*) from pr where stato in ('confermata','arrivata') and canale is distinct from 'Walk-in'),
      'coperti', (select coalesce(sum(coperti), 0) from pr where stato in ('confermata','arrivata')),
      'attesa', (select count(*) from pr where stato = 'attesa'),
      'arrivate', (select count(*) from pr where stato = 'arrivata'),
      'vip', (select count(*) from pr where tipo = 'vip' and stato in ('confermata','arrivata')),
      'no_show', (select count(*) from pr where stato = 'no_show')),
    'prossimi', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'ora', ora, 'nome', nome, 'coperti', coperti, 'tipo', tipo, 'tavolo', tavolo_num, 'allergie', allergie, 'occasione', occasione, 'note', note, 'visite', visite) order by ora)
                            from (select * from pr where stato = 'confermata' order by ora limit 8) x), '[]'::jsonb),
    'allergie', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('nome', nome, 'allergie', allergie, 'tavolo', tavolo_num, 'ora', ora, 'seduti', false) x from pr where stato = 'confermata' and array_length(allergie, 1) > 0
        union all
        select jsonb_build_object('nome', coalesce(nome, 'Tavolo ' || tavolo_num), 'allergie', allergie, 'tavolo', tavolo_num, 'ora', null, 'seduti', true) from se where array_length(allergie, 1) > 0) q), '[]'::jsonb),
    'sala', jsonb_build_object(
      'tavoli', (select count(*) from public.sv_tavoli where owner_id = p_owner),
      'posti', (select coalesce(sum(posti), 0) from public.sv_tavoli where owner_id = p_owner),
      'aperti', (select count(*) from se), 'coperti', (select coalesce(sum(coperti), 0) from se),
      'conti', (select count(*) from se where stato = 'conto'),
      'da_riapparecchiare', (select count(*) from public.sv_tavoli t where t.owner_id = p_owner and t.da_riapparecchiare and not exists (select 1 from se where se.tavolo_id = t.id)),
      'aperto', (select coalesce(sum(aperto), 0) from se)),
    'incasso', (select jsonb_build_object('totale', coalesce(sum(totale), 0), 'coperti', coalesce(sum(coperti), 0), 'tavoli', count(*)) from public.sv_sedute
                  where owner_id = p_owner and stato = 'chiuso' and chiusa_il >= now() - interval '30 hours' and public.sala_giorno(chiusa_il) = (select d from g)),
    'cantina', jsonb_build_object('sotto', (select count(*) from public.ca_vini where owner_id = p_owner and minimo is not null and bottiglie <= minimo),
                                  'finiti', (select count(*) from public.ca_vini where owner_id = p_owner and bottiglie <= 0 and in_carta)),
    'briefing', (select jsonb_build_object('servizio', b.servizio, 'letto', auth.uid() = any(b.letto_da), 'esauriti', coalesce(array_length(b.esauriti, 1), 0), 'obiettivo', b.obiettivo)
                   from public.br_briefing b, g where b.owner_id = p_owner and b.giorno = g.d order by (b.servizio = g.serv) desc limit 1)
  );
$$;
revoke all on function public.sala_cruscotto(uuid) from public;
grant execute on function public.sala_cruscotto(uuid) to authenticated;

insert into public.sala_schema(file, versione) values ('giornata', 4) on conflict (file) do update set versione = excluded.versione, at = now();
notify pgrst, 'reload schema';
-- ═══ Fine: se vedi questa riga hai copiato tutto ═══
