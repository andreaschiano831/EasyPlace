-- ═══════════════════════════════════════════════════════════════════
--  SALA PRO — modulo BRIEFING E MISE EN PLACE
--  Dopo servizio (e, se ci sono, prenotazioni e cantina). Si può rieseguire.
--
--  br_briefing       il briefing di ogni servizio: fuori carta, esauriti, note per sala e cucina, chi l'ha letto
--  br_check_voci     le voci delle checklist (apertura, chiusura, settimanale)
--  br_check_fatti    chi ha spuntato cosa, giorno per giorno
--  br_dotazione      posate, tovagliato, cristalli, porcellane: quanti ce ne sono e il minimo
--  Collegamenti: coperti, VIP, allergie e occasioni arrivano dalle Prenotazioni; gli esauriti
--  si tolgono dalla carta del Servizio e tornano con «Ripristina».
-- ═══════════════════════════════════════════════════════════════════

create table if not exists public.br_briefing (
  owner_id    uuid not null references auth.users(id) on delete cascade,
  giorno      date not null,
  servizio    text not null check (servizio in ('pranzo','cena')),
  fuori_carta text,
  note_sala   text,
  note_cucina text,
  obiettivo   text,
  esauriti    uuid[] not null default '{}',
  letto_da    uuid[] not null default '{}',
  updated_by  uuid default auth.uid(),
  updated_at  timestamptz not null default now(),
  demo        boolean not null default false,
  primary key (owner_id, giorno, servizio)
);

create table if not exists public.br_check_voci (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references auth.users(id) on delete cascade,
  momento    text not null default 'apertura' check (momento in ('apertura','chiusura','settimanale')),
  voce       text not null check (length(trim(voce)) between 1 and 120),
  ordine     int not null default 0,
  demo       boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists br_voci_owner on public.br_check_voci(owner_id, momento, ordine);

create table if not exists public.br_check_fatti (
  id        uuid primary key default gen_random_uuid(),
  owner_id  uuid not null references auth.users(id) on delete cascade,
  voce_id   uuid not null references public.br_check_voci(id) on delete cascade,
  giorno    date not null,
  fatto_da  uuid default auth.uid(),
  nome      text,
  fatto_il  timestamptz not null default now(),
  unique (voce_id, giorno)
);
create index if not exists br_fatti_owner on public.br_check_fatti(owner_id, giorno);
create index if not exists br_fatti_by on public.br_check_fatti(fatto_da);

create table if not exists public.br_dotazione (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references auth.users(id) on delete cascade,
  categoria  text not null default 'Posate',
  nome       text not null check (length(trim(nome)) between 1 and 80),
  quantita   int not null default 0 check (quantita >= 0),
  minimo     int,
  note       text,
  contato_il timestamptz,
  demo       boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists br_dot_owner on public.br_dotazione(owner_id, categoria, nome);

-- v2: piatti del giorno strutturati (vanno nella carta del Servizio), vini da proporre, orario e ruolo delle voci,
-- nota sulla voce fatta, costo della dotazione e storia di rotture e perdite
alter table public.br_briefing add column if not exists piatti jsonb not null default '[]'::jsonb;
alter table public.br_briefing add column if not exists vini uuid[] not null default '{}';
alter table public.br_check_voci add column if not exists entro time;
alter table public.br_check_voci add column if not exists ruolo text;
alter table public.br_check_fatti add column if not exists nota text;
alter table public.br_dotazione add column if not exists costo numeric(10,2) check (costo is null or costo >= 0);
create table if not exists public.br_dot_mov (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references auth.users(id) on delete cascade,
  dotazione_id uuid not null references public.br_dotazione(id) on delete cascade,
  delta        int not null,
  motivo       text not null check (motivo in ('rottura','perso','carico','conta')),
  at           timestamptz not null default now(),
  by_user      uuid default auth.uid()
);
create index if not exists br_dot_mov_dot on public.br_dot_mov(dotazione_id, at desc);
create index if not exists br_dot_mov_owner on public.br_dot_mov(owner_id, at desc);
create index if not exists br_dot_mov_by on public.br_dot_mov(by_user);

-- v3: voci della checklist solo in certi giorni (1 = lunedì … 7 = domenica), orari della squadra, diario del servizio
alter table public.br_check_voci add column if not exists giorni smallint[] check (giorni is null or giorni <@ array[1,2,3,4,5,6,7]::smallint[]);
alter table public.br_briefing add column if not exists orari jsonb not null default '{}'::jsonb;
create table if not exists public.br_diario (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references auth.users(id) on delete cascade,
  giorno     date not null,
  servizio   text not null check (servizio in ('pranzo','cena')),
  categoria  text not null default 'sala' check (categoria in ('ospiti','sala','cucina','attrezzatura','personale','altro')),
  testo      text not null check (length(trim(testo)) between 1 and 500),
  by_user    uuid default auth.uid(),
  at         timestamptz not null default now(),
  demo       boolean not null default false
);
create index if not exists br_diario_owner on public.br_diario(owner_id, giorno desc, at desc);
create index if not exists br_diario_by on public.br_diario(by_user);
alter table public.br_diario enable row level security;
drop policy if exists bd_sel on public.br_diario; drop policy if exists bd_ins on public.br_diario; drop policy if exists bd_del on public.br_diario;
create policy bd_sel on public.br_diario for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy bd_ins on public.br_diario for insert to authenticated with check ((owner_id = any ((select public.wl_sale(1))::uuid[])) and by_user = (select auth.uid()));
create policy bd_del on public.br_diario for delete to authenticated using ((owner_id = any ((select public.wl_sale(2))::uuid[])) or by_user = (select auth.uid()));
revoke all on public.br_diario from anon;
grant select, insert, delete on public.br_diario to authenticated;
alter table public.br_dot_mov enable row level security;
drop policy if exists dm_sel on public.br_dot_mov;
create policy dm_sel on public.br_dot_mov for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
revoke all on public.br_dot_mov from anon;
revoke insert, update, delete on public.br_dot_mov from authenticated;
grant select on public.br_dot_mov to authenticated;

alter table public.br_briefing enable row level security;
alter table public.br_check_voci enable row level security;
alter table public.br_check_fatti enable row level security;
alter table public.br_dotazione enable row level security;
-- briefing: lo leggono tutti, lo scrivono chef de rang e sopra (la lettura si segna con br_letto)
drop policy if exists b_sel on public.br_briefing; drop policy if exists b_all on public.br_briefing;
create policy b_sel on public.br_briefing for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy b_all on public.br_briefing for all to authenticated using ((owner_id = any ((select public.wl_sale(2))::uuid[]))) with check ((owner_id = any ((select public.wl_sale(2))::uuid[])));
-- voci delle checklist: maître e admin; spuntare: tutti
drop policy if exists cv_sel on public.br_check_voci; drop policy if exists cv_all on public.br_check_voci;
create policy cv_sel on public.br_check_voci for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy cv_all on public.br_check_voci for all to authenticated using ((owner_id = any ((select public.wl_sale(4))::uuid[]))) with check ((owner_id = any ((select public.wl_sale(4))::uuid[])));
drop policy if exists cf_sel on public.br_check_fatti; drop policy if exists cf_ins on public.br_check_fatti; drop policy if exists cf_del on public.br_check_fatti; drop policy if exists cf_upd on public.br_check_fatti;
create policy cf_sel on public.br_check_fatti for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy cf_ins on public.br_check_fatti for insert to authenticated with check ((owner_id = any ((select public.wl_sale(1))::uuid[])) and fatto_da = (select auth.uid()));
create policy cf_del on public.br_check_fatti for delete to authenticated using (fatto_da = (select auth.uid()) or (owner_id = any ((select public.wl_sale(2))::uuid[])));
drop policy if exists cf_upd on public.br_check_fatti;
create policy cf_upd on public.br_check_fatti for update to authenticated using (fatto_da = (select auth.uid()) or (owner_id = any ((select public.wl_sale(2))::uuid[]))) with check ((owner_id = any ((select public.wl_sale(1))::uuid[])));
-- dotazione: tutti contano (quantità), maître e admin aggiungono e tolgono voci
drop policy if exists d_sel on public.br_dotazione; drop policy if exists d_ins on public.br_dotazione; drop policy if exists d_upd on public.br_dotazione; drop policy if exists d_del on public.br_dotazione;
create policy d_sel on public.br_dotazione for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy d_ins on public.br_dotazione for insert to authenticated with check ((owner_id = any ((select public.wl_sale(4))::uuid[])));
create policy d_upd on public.br_dotazione for update to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[]))) with check ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy d_del on public.br_dotazione for delete to authenticated using ((owner_id = any ((select public.wl_sale(4))::uuid[])));
revoke all on public.br_briefing, public.br_check_voci, public.br_check_fatti, public.br_dotazione from anon;
grant select, insert, update, delete on public.br_briefing, public.br_check_voci, public.br_check_fatti, public.br_dotazione to authenticated;

-- il briefing di un servizio con tutto quello che serve, prenotazioni comprese (se il modulo c'è)
create or replace function public.br_oggi(p_owner uuid, p_giorno date, p_servizio text)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare out jsonb; pr jsonb := null;
begin
  if to_regclass('public.pr_prenotazioni') is not null then
    execute $q$
      select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'ora', p.ora, 'coperti', p.coperti, 'nome', p.nome, 'tipo', p.tipo, 'occasione', p.occasione, 'allergie', p.allergie, 'note', p.note, 'stato', p.stato,
               'tavolo', (select num from public.sv_tavoli t where t.id = p.tavolo_id), 'visite', (select visite from public.pr_ospiti o where o.id = p.ospite_id),
               'preferenze', (select preferenze from public.pr_ospiti o where o.id = p.ospite_id)) order by p.ora), '[]'::jsonb)
        from public.pr_prenotazioni p
       where p.owner_id = $1 and p.giorno = $2 and p.stato in ('confermata','arrivata')
         and (case when $3 = 'pranzo' then p.ora < '16:00' else p.ora >= '16:00' end)$q$
      into pr using p_owner, p_giorno, p_servizio;
  end if;
  select jsonb_build_object(
    'briefing', (select to_jsonb(b) from public.br_briefing b where b.owner_id = p_owner and b.giorno = p_giorno and b.servizio = p_servizio),
    'ieri', (select to_jsonb(b) from public.br_briefing b where b.owner_id = p_owner and (b.giorno, b.servizio) < (p_giorno, p_servizio) order by b.giorno desc, b.servizio desc limit 1),
    'prenotazioni', pr,
    'carta', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'categoria', c.categoria, 'attivo', c.attivo, 'portata', c.portata, 'allergeni', c.allergeni, 'prezzo', c.prezzo) order by c.portata, c.categoria, c.nome) from public.sv_carta c where c.owner_id = p_owner and c.portata > 0), '[]'::jsonb),
    'voci', coalesce((select jsonb_agg(v order by v.momento, v.ordine, v.created_at) from public.br_check_voci v where v.owner_id = p_owner), '[]'::jsonb),
    'fatti', coalesce((select jsonb_agg(f) from public.br_check_fatti f where f.owner_id = p_owner and f.giorno = p_giorno), '[]'::jsonb),
    'dotazione', coalesce((select jsonb_agg(d order by d.categoria, d.nome) from public.br_dotazione d where d.owner_id = p_owner), '[]'::jsonb),
    'persone', coalesce((select jsonb_agg(x) from public.brigata_people(p_owner) x), '[]'::jsonb),
    'ranghi', coalesce((select jsonb_agg(jsonb_build_object('user_id', r.user_id, 'rango', r.rango)) from public.sala_ranghi r where r.owner_id = p_owner and r.rango is not null), '[]'::jsonb),
    'tavoli', coalesce((select jsonb_agg(jsonb_build_object('num', t.num, 'rango', t.rango, 'posti', t.posti)) from public.sv_tavoli t where t.owner_id = p_owner), '[]'::jsonb),
    -- v3: il diario degli ultimi 7 giorni e quanto si è venduto in questo servizio (per «da proporre»)
    'diario', coalesce((select jsonb_agg(x order by x.giorno desc, x.at desc) from (select * from public.br_diario where owner_id = p_owner and giorno between p_giorno - 7 and p_giorno order by giorno desc, at desc limit 80) x), '[]'::jsonb),
    'venduti', coalesce((select jsonb_agg(jsonb_build_object('carta_id', r.carta_id, 'vino_id', (select to_jsonb(c)->>'vino_id' from public.sv_carta c where c.id = r.carta_id), 'qta', r.q)) from (select r.carta_id, sum(r.qta) q from public.sv_righe r join public.sv_sedute s on s.id = r.seduta_id
        where r.owner_id = p_owner and r.carta_id is not null and r.omaggio is null and (s.aperta_il at time zone 'Europe/Rome')::date = p_giorno
          and (case when p_servizio = 'pranzo' then extract(hour from s.aperta_il at time zone 'Europe/Rome') < 16 else extract(hour from s.aperta_il at time zone 'Europe/Rome') >= 16 end)
        group by r.carta_id) r), '[]'::jsonb),
    -- la checklist degli ultimi 7 giorni: quante voci fatte su quante
    'storia', coalesce((select jsonb_agg(jsonb_build_object('giorno', g::date, 'momento', m.momento,
        'fatti', (select count(*) from public.br_check_fatti f join public.br_check_voci v on v.id = f.voce_id where f.owner_id = p_owner and f.giorno = g::date and v.momento = m.momento),
        'voci', m.n) order by g, m.momento)
      from generate_series(p_giorno - 6, p_giorno, interval '1 day') g
      cross join (select momento, count(*) n from public.br_check_voci where owner_id = p_owner and momento in ('apertura', 'chiusura') group by momento) m), '[]'::jsonb),
    -- rotture e perdite del mese, a pezzi e in euro
    'rotture', coalesce((select jsonb_agg(x) from (select jsonb_build_object('dotazione_id', d.id, 'nome', d.nome, 'pezzi', -sum(mv.delta), 'euro', round(-sum(mv.delta) * coalesce(d.costo, 0), 2)) x
        from public.br_dot_mov mv join public.br_dotazione d on d.id = mv.dotazione_id
       where mv.owner_id = p_owner and mv.motivo in ('rottura', 'perso') and mv.at >= date_trunc('month', now()) group by d.id, d.nome, d.costo order by -sum(mv.delta) desc) q), '[]'::jsonb)
  ) into out;
  -- i vini da proporre stasera: alto margine e fermi da un po' (se c'è la Cantina)
  if to_regclass('public.ca_vini') is not null then
    execute $q$ select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select jsonb_build_object('id', v.id, 'nome', v.nome, 'annata', v.annata, 'produttore', v.produttore, 'tipologia', v.tipologia, 'prezzo', v.prezzo, 'prezzo_calice', v.prezzo_calice, 'al_calice', v.al_calice,
                 'bottiglie', v.bottiglie, 'racconto', v.racconto, 'margine', case when v.costo is not null and v.prezzo is not null then v.prezzo - v.costo end,
                 'ultima', (select max(m.at) from public.ca_movimenti m where m.vino_id = v.id and m.tipo in ('vendita','calice'))) x
          from public.ca_vini v where v.owner_id = $1 and v.bottiglie > 0 and (v.in_carta or v.al_calice)
         order by (case when v.costo is not null and v.prezzo is not null then v.prezzo - v.costo else 0 end) desc limit 30) q $q$ into pr using p_owner;
    out := out || jsonb_build_object('vini', pr);
  end if;
  return out;
end $$;

-- salva il briefing e applica gli esauriti alla carta (quelli tolti dalla lista tornano disponibili)
create or replace function public.br_salva(p_owner uuid, p_giorno date, p_servizio text, p_dati jsonb)
returns public.br_briefing language plpgsql security definer set search_path = public as $$
declare b public.br_briefing; prima uuid[]; dopo uuid[]; pv jsonb; pn jsonb := '[]'::jsonb; e jsonb; cid uuid; tenuti uuid[] := '{}';
begin
  if not public.wl_can_lead(p_owner) then raise exception 'Il briefing lo scrivono chef de rang, sommelier, maître e admin'; end if;
  select esauriti, piatti into prima, pv from public.br_briefing where owner_id = p_owner and giorno = p_giorno and servizio = p_servizio;
  -- i piatti del giorno entrano nella carta del Servizio (categoria «Fuori carta») con prezzo, uscita e allergeni
  for e in select * from jsonb_array_elements(coalesce(p_dati->'piatti', '[]'::jsonb)) loop
    if length(trim(coalesce(e->>'nome', ''))) = 0 then continue; end if;
    cid := nullif(e->>'carta_id', '')::uuid;
    if cid is not null and exists (select 1 from public.sv_carta where id = cid and owner_id = p_owner) then
      update public.sv_carta set nome = left(trim(e->>'nome'), 80), prezzo = nullif(e->>'prezzo', '')::numeric, portata = least(9, greatest(0, coalesce(nullif(e->>'portata', '')::int, 1))),
             allergeni = coalesce((select array_agg(a) from jsonb_array_elements_text(coalesce(e->'allergeni', '[]'::jsonb)) a), '{}'), descrizione = nullif(trim(e->>'descrizione'), ''), attivo = true
       where id = cid;
    else
      insert into public.sv_carta(owner_id, nome, categoria, portata, prezzo, allergeni, descrizione, attivo, ordine)
      values (p_owner, left(trim(e->>'nome'), 80), 'Fuori carta', least(9, greatest(0, coalesce(nullif(e->>'portata', '')::int, 1))), nullif(e->>'prezzo', '')::numeric,
              coalesce((select array_agg(a) from jsonb_array_elements_text(coalesce(e->'allergeni', '[]'::jsonb)) a), '{}'), nullif(trim(e->>'descrizione'), ''), true, 0)
      returning id into cid;
    end if;
    tenuti := tenuti || cid;
    pn := pn || (e || jsonb_build_object('carta_id', cid));
  end loop;
  -- quelli tolti dal briefing escono dalla carta
  delete from public.sv_carta where owner_id = p_owner and categoria = 'Fuori carta' and id in (select (x->>'carta_id')::uuid from jsonb_array_elements(coalesce(pv, '[]'::jsonb)) x where x->>'carta_id' is not null) and not (id = any(tenuti));
  dopo := coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(coalesce(p_dati->'esauriti', '[]'::jsonb)) x), '{}');
  insert into public.br_briefing(owner_id, giorno, servizio, fuori_carta, note_sala, note_cucina, obiettivo, esauriti, piatti, vini, letto_da, updated_by, updated_at)
  values (p_owner, p_giorno, p_servizio, p_dati->>'fuori_carta', p_dati->>'note_sala', p_dati->>'note_cucina', p_dati->>'obiettivo', dopo, pn,
          coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(coalesce(p_dati->'vini', '[]'::jsonb)) x), '{}'), array[auth.uid()], auth.uid(), now())
  on conflict (owner_id, giorno, servizio) do update set fuori_carta = excluded.fuori_carta, note_sala = excluded.note_sala, note_cucina = excluded.note_cucina, obiettivo = excluded.obiettivo,
    esauriti = excluded.esauriti, piatti = excluded.piatti, vini = excluded.vini, letto_da = array[auth.uid()], updated_by = auth.uid(), updated_at = now(), demo = false
  returning * into b;
  update public.sv_carta set attivo = false where owner_id = p_owner and id = any(dopo);
  update public.sv_carta set attivo = true where owner_id = p_owner and id = any(coalesce(prima, '{}')) and not (id = any(dopo)) and vino_id is null;
  return b;
end $$;

-- «letto»: chiunque della brigata
create or replace function public.br_letto(p_owner uuid, p_giorno date, p_servizio text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.wl_can_read(p_owner) then raise exception 'Non fai parte di questa sala'; end if;
  update public.br_briefing set letto_da = array_append(array_remove(letto_da, auth.uid()), auth.uid()) where owner_id = p_owner and giorno = p_giorno and servizio = p_servizio;
  return found;
end $$;
-- dotazione: rotture e perdite le segna chiunque; carichi e conte restano nella storia
create or replace function public.br_dot_muovi(p_id uuid, p_delta int, p_motivo text)
returns public.br_dotazione language plpgsql security definer set search_path = public as $$
declare d public.br_dotazione; dl int;
begin
  select * into d from public.br_dotazione where id = p_id for update;
  if d.id is null or not public.wl_can_read(d.owner_id) then raise exception 'Articolo non trovato'; end if;
  if p_motivo not in ('rottura', 'perso', 'carico', 'conta') then raise exception 'Motivo non valido'; end if;
  dl := case when p_motivo in ('rottura', 'perso') then -abs(coalesce(p_delta, 1)) when p_motivo = 'carico' then abs(coalesce(p_delta, 0)) else coalesce(p_delta, 0) end;
  if d.quantita + dl < 0 then dl := -d.quantita; end if;
  update public.br_dotazione set quantita = quantita + dl, contato_il = case when p_motivo = 'conta' then now() else contato_il end where id = d.id returning * into d;
  if dl <> 0 then insert into public.br_dot_mov(owner_id, dotazione_id, delta, motivo) values (d.owner_id, d.id, dl, p_motivo); end if;
  return d;
end $$;
revoke all on function public.br_oggi(uuid, date, text), public.br_salva(uuid, date, text, jsonb), public.br_letto(uuid, date, text), public.br_dot_muovi(uuid, int, text) from public;
grant execute on function public.br_oggi(uuid, date, text), public.br_salva(uuid, date, text, jsonb), public.br_letto(uuid, date, text), public.br_dot_muovi(uuid, int, text) to authenticated;

-- una sala nuova parte con checklist e dotazione di base (si possono cambiare)
create or replace function public.br_base(p_owner uuid)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.wl_is_admin(p_owner) then raise exception 'Solo maître e admin'; end if;
  if exists (select 1 from public.br_check_voci where owner_id = p_owner and not demo) then return 0; end if;
  insert into public.br_check_voci(owner_id, momento, voce, ordine)
  select p_owner, xm, xv, xo from (values
    ('apertura','Luci, musica e temperatura della sala',1),('apertura','Tavoli apparecchiati e allineati',2),('apertura','Cristalli lucidati e controllati',3),
    ('apertura','Posate lucidate',4),('apertura','Tovagliato e tovaglioli piegati',5),('apertura','Candele e fiori',6),('apertura','Menu e carta dei vini puliti e aggiornati',7),
    ('apertura','Pane, burro, olio e acqua pronti',8),('apertura','Vini al calice aperti e in temperatura',9),('apertura','Stazione di servizio rifornita',10),
    ('apertura','Briefing con la cucina fatto',11),('apertura','Bagni controllati',12),
    ('chiusura','Tavoli sparecchiati e riapparecchiati per domani',1),('chiusura','Cristalli e posate in lavaggio',2),('chiusura','Tovagliato sporco contato e in sacco',3),
    ('chiusura','Bottiglie aperte tappate e in frigo',4),('chiusura','Macchina del caffè pulita',5),('chiusura','Cassa chiusa',6),('chiusura','Candele spente, luci e musica spente',7),
    ('settimanale','Inventario cantina',1),('settimanale','Conta del tovagliato con la lavanderia',2),('settimanale','Pulizia a fondo della stazione e dei carrelli',3),('settimanale','Lucidatura argenteria',4)
  ) x(xm, xv, xo);
  if not exists (select 1 from public.br_dotazione where owner_id = p_owner) then
    insert into public.br_dotazione(owner_id, categoria, nome, quantita, minimo)
    select p_owner, xc, xn, xq, xm from (values
      ('Posate','Forchette da tavola',120,100),('Posate','Coltelli da tavola',120,100),('Posate','Cucchiai',80,60),('Posate','Posate da pesce',60,50),('Posate','Cucchiaini da dolce',80,60),
      ('Tovagliato','Tovaglie',60,40),('Tovagliato','Coprimacchia',80,50),('Tovagliato','Tovaglioli',300,200),('Tovagliato','Torcioni',60,40),
      ('Cristalli','Calici acqua',120,90),('Cristalli','Calici vino bianco',100,80),('Cristalli','Calici vino rosso',100,80),('Cristalli','Flûte',60,40),
      ('Porcellane','Piatti segnaposto',70,60),('Porcellane','Piatti da pane',70,60),('Porcellane','Tazzine da caffè',50,40)
    ) x(xc, xn, xq, xm);
  end if;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.br_base(uuid) from public;
grant execute on function public.br_base(uuid) to authenticated;

create or replace function public.br_demo(p_owner uuid, p_togli boolean default false)
returns int language plpgsql security definer set search_path = public as $$
begin
  if not public.wl_is_admin(p_owner) then raise exception 'Solo maître e admin'; end if;
  delete from public.br_briefing where owner_id = p_owner and demo;
  delete from public.br_diario where owner_id = p_owner and demo;
  if p_togli then return 0; end if;
  insert into public.br_diario(owner_id, giorno, servizio, categoria, testo, by_user, at, demo) values
    (p_owner, current_date - 1, 'cena', 'ospiti', 'D5 Bianchi: il secondo è uscito dopo 28′, offerto il dessert. Da ricordare se tornano.', p_owner, now() - interval '20 hours', true),
    (p_owner, current_date - 1, 'cena', 'attrezzatura', 'La lavabicchieri perde acqua: chiamato il tecnico, viene domani alle 15.', p_owner, now() - interval '19 hours', true);
  perform public.br_base(p_owner);
  insert into public.br_briefing(owner_id, giorno, servizio, fuori_carta, note_sala, note_cucina, obiettivo, esauriti, demo)
  values (p_owner, current_date, 'cena', 'Crudo di ricciola con agrumi della Costiera — 26 €', 'Tavolo Conti (VIP): calice di benvenuto. Taylor in luna di miele: due coppe di Franciacorta al dessert.', 'Romano 6 pax compleanno: torta loro, servire a 21:30 con candelina.', 'Proporre il Fiorduva in abbinamento al pescato', '{}', true)
  on conflict (owner_id, giorno, servizio) do nothing;
  return 1;
end $$;
revoke all on function public.br_demo(uuid, boolean) from public;
grant execute on function public.br_demo(uuid, boolean) to authenticated;

do $$ declare t text; begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['br_briefing','br_check_fatti','br_dotazione'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- v3: gli orari della squadra per il servizio ({user_id: {"in": "18:30", "chiude": true}}); non è una nuova pubblicazione
create or replace function public.br_orari(p_owner uuid, p_giorno date, p_servizio text, p_orari jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o jsonb;
begin
  if not public.wl_can_lead(p_owner) then raise exception 'Gli orari li danno chef de rang, sommelier, maître e admin'; end if;
  if p_servizio not in ('pranzo','cena') or jsonb_typeof(coalesce(p_orari, '{}'::jsonb)) <> 'object' then raise exception 'Dati non validi'; end if;
  perform set_config('br.zitto', '1', true);
  insert into public.br_briefing(owner_id, giorno, servizio, orari, updated_by, updated_at) values (p_owner, p_giorno, p_servizio, coalesce(p_orari, '{}'::jsonb), auth.uid(), now())
  on conflict (owner_id, giorno, servizio) do update set orari = coalesce(p_orari, '{}'::jsonb) returning orari into o;
  perform set_config('br.zitto', '', true);
  return o;
end $$;
revoke all on function public.br_orari(uuid, date, text, jsonb) from public;
grant execute on function public.br_orari(uuid, date, text, jsonb) to authenticated;

-- v3: un vino da proporre aggiunto al briefing del servizio (dalla Cantina: la bottiglia aperta da finire)
create or replace function public.br_spingi(p_owner uuid, p_giorno date, p_servizio text, p_vino uuid)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.wl_can_lead(p_owner) then raise exception 'Il briefing lo scrivono chef de rang, sommelier, maître e admin'; end if;
  if p_servizio not in ('pranzo','cena') then raise exception 'Servizio sconosciuto'; end if;
  if not exists (select 1 from public.ca_vini where id = p_vino and owner_id = p_owner) then raise exception 'Vino non trovato'; end if;
  perform set_config('br.zitto', '1', true);
  insert into public.br_briefing(owner_id, giorno, servizio, vini, updated_by, updated_at) values (p_owner, p_giorno, p_servizio, array[p_vino], auth.uid(), now())
  on conflict (owner_id, giorno, servizio) do update set vini = case when p_vino = any(br_briefing.vini) then br_briefing.vini else br_briefing.vini || p_vino end;
  perform set_config('br.zitto', '', true);
  select coalesce(array_length(vini, 1), 0) into n from public.br_briefing where owner_id = p_owner and giorno = p_giorno and servizio = p_servizio;
  return n;
end $$;
revoke all on function public.br_spingi(uuid, date, text, uuid) from public;
grant execute on function public.br_spingi(uuid, date, text, uuid) to authenticated;

insert into public.sala_schema(file, versione) values ('briefing', 3) on conflict (file) do update set versione = excluded.versione, at = now();
notify pgrst, 'reload schema';
-- ═══ Fine: se vedi questa riga hai copiato tutto ═══
