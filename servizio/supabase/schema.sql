-- ═══════════════════════════════════════════════════════════════════
--  SALA PRO — modulo SERVIZIO E TAVOLI
--  Dopo supabase/core.sql. Si può rieseguire senza perdere dati.
--
--  sv_zone      gli ambienti della sala (Sala, Terrazza, Privé…)
--  sv_tavoli    i tavoli sulla mappa: numero, posti, forma, posizione, rango
--  sv_carta     la carta per le comande: piatti, vini e bevande con portata e prezzo
--  sv_sedute    un tavolo aperto, dall'arrivo al conto
--  sv_righe     le comande del tavolo, per portata: in attesa → in marcia → servito
--
--  Permessi (core): tutta la brigata apre i tavoli e prende le comande;
--  chef de rang e sopra tolgono le righe; sommelier e sopra cambiano la carta;
--  maître e admin disegnano la sala.
-- ═══════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;

-- ─── AMBIENTI ──────────────────────────────────────────────────────
create table if not exists public.sv_zone (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users(id) on delete cascade,
  nome        text not null check (length(trim(nome)) between 1 and 40),
  colore      text not null default '#2A4FA5' check (colore ~ '^#[0-9A-Fa-f]{6}$'),
  ordine      int not null default 0,
  demo        boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists sv_zone_owner on public.sv_zone(owner_id, ordine);

-- ─── TAVOLI ────────────────────────────────────────────────────────
create table if not exists public.sv_tavoli (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users(id) on delete cascade,
  zona_id     uuid references public.sv_zone(id) on delete cascade,
  num         text not null check (length(trim(num)) between 1 and 12),
  posti       int not null default 4 check (posti between 1 and 60),
  forma       text not null default 'tondo' check (forma in ('tondo','quadrato','rettangolo','lungo')),
  x           numeric(5,2) not null default 50 check (x between 0 and 100),
  y           numeric(5,2) not null default 50 check (y between 0 and 100),
  verticale   boolean not null default false,
  rango       text,
  da_riapparecchiare boolean not null default false,
  demo        boolean not null default false,
  created_at  timestamptz not null default now(),
  unique (owner_id, num)
);
create index if not exists sv_tavoli_zona on public.sv_tavoli(zona_id);

-- ─── CARTA (per le comande) ────────────────────────────────────────
create table if not exists public.sv_carta (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users(id) on delete cascade,
  nome        text not null check (length(trim(nome)) between 1 and 80),
  categoria   text not null default 'Altro',
  portata     int not null default 1 check (portata between 0 and 9),   -- 0 = bevande, escono subito
  prezzo      numeric(10,2) check (prezzo is null or prezzo >= 0),
  descrizione text,
  allergeni   text[] not null default '{}',
  attivo      boolean not null default true,
  ordine      int not null default 0,
  demo        boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists sv_carta_owner on public.sv_carta(owner_id, categoria, ordine);

-- ─── TAVOLI APERTI ─────────────────────────────────────────────────
create table if not exists public.sv_sedute (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users(id) on delete cascade,
  tavolo_id   uuid references public.sv_tavoli(id) on delete set null,
  tavolo_num  text,
  coperti     int not null default 2 check (coperti between 1 and 200),
  nome        text,
  note        text,
  allergie    text[] not null default '{}',
  stato       text not null default 'seduto' check (stato in ('seduto','conto','chiuso')),
  portata_marcia int not null default 0,
  aperta_il   timestamptz not null default now(),
  aperta_da   uuid default auth.uid(),
  marcia_il   timestamptz,
  conto_il    timestamptz,
  chiusa_il   timestamptz,
  totale      numeric(10,2),
  demo        boolean not null default false
);
create unique index if not exists sv_sedute_una_aperta on public.sv_sedute(tavolo_id) where stato <> 'chiuso';
create index if not exists sv_sedute_owner on public.sv_sedute(owner_id, stato, aperta_il desc);
create index if not exists sv_sedute_aperta_da on public.sv_sedute(aperta_da);

-- ─── COMANDE ───────────────────────────────────────────────────────
create table if not exists public.sv_righe (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users(id) on delete cascade,
  seduta_id   uuid not null references public.sv_sedute(id) on delete cascade,
  carta_id    uuid references public.sv_carta(id) on delete set null,
  nome        text not null check (length(trim(nome)) between 1 and 80),
  qta         int not null default 1 check (qta between 1 and 99),
  prezzo      numeric(10,2) check (prezzo is null or prezzo >= 0),
  portata     int not null default 1 check (portata between 0 and 9),
  note        text,
  stato       text not null default 'attesa' check (stato in ('attesa','marcia','servito')),
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid(),
  marcia_il   timestamptz,
  servito_il  timestamptz,
  demo        boolean not null default false
);
create index if not exists sv_righe_seduta on public.sv_righe(seduta_id, portata);
create index if not exists sv_righe_owner on public.sv_righe(owner_id);
create index if not exists sv_righe_carta on public.sv_righe(carta_id);
create index if not exists sv_righe_by on public.sv_righe(created_by);

-- v2: il posto al tavolo di ogni piatto (1, 2, 3… in senso orario dal capotavola), sconto e mancia alla chiusura
alter table public.sv_righe  add column if not exists posto smallint check (posto is null or posto between 1 and 60);
alter table public.sv_sedute add column if not exists sconto numeric(10,2) check (sconto is null or sconto >= 0);
alter table public.sv_sedute add column if not exists mancia numeric(10,2) check (mancia is null or mancia >= 0);

-- ─── SICUREZZA ─────────────────────────────────────────────────────
alter table public.sv_zone   enable row level security;
alter table public.sv_tavoli enable row level security;
alter table public.sv_carta  enable row level security;
alter table public.sv_sedute enable row level security;
alter table public.sv_righe  enable row level security;

drop policy if exists z_sel on public.sv_zone;   drop policy if exists z_all on public.sv_zone;
create policy z_sel on public.sv_zone for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy z_all on public.sv_zone for all to authenticated using ((owner_id = any ((select public.wl_sale(4))::uuid[]))) with check ((owner_id = any ((select public.wl_sale(4))::uuid[])));

drop policy if exists t_sel on public.sv_tavoli; drop policy if exists t_all on public.sv_tavoli;
create policy t_sel on public.sv_tavoli for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy t_all on public.sv_tavoli for all to authenticated using ((owner_id = any ((select public.wl_sale(4))::uuid[]))) with check ((owner_id = any ((select public.wl_sale(4))::uuid[])));

drop policy if exists c_sel on public.sv_carta;  drop policy if exists c_all on public.sv_carta;
create policy c_sel on public.sv_carta for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy c_all on public.sv_carta for all to authenticated using ((owner_id = any ((select public.wl_sale(3))::uuid[]))) with check ((owner_id = any ((select public.wl_sale(3))::uuid[])));

drop policy if exists s_sel on public.sv_sedute; drop policy if exists s_ins on public.sv_sedute; drop policy if exists s_upd on public.sv_sedute; drop policy if exists s_del on public.sv_sedute;
create policy s_sel on public.sv_sedute for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy s_ins on public.sv_sedute for insert to authenticated with check ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy s_upd on public.sv_sedute for update to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[]))) with check ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy s_del on public.sv_sedute for delete to authenticated using ((owner_id = any ((select public.wl_sale(2))::uuid[])));

drop policy if exists r_sel on public.sv_righe; drop policy if exists r_ins on public.sv_righe; drop policy if exists r_upd on public.sv_righe; drop policy if exists r_del on public.sv_righe;
create policy r_sel on public.sv_righe for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy r_ins on public.sv_righe for insert to authenticated with check ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy r_upd on public.sv_righe for update to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[]))) with check ((owner_id = any ((select public.wl_sale(1))::uuid[])));
-- una riga ancora in attesa la toglie chi l'ha presa; quelle già in marcia solo chef de rang e sopra
create policy r_del on public.sv_righe for delete to authenticated using ((owner_id = any ((select public.wl_sale(2))::uuid[])) or ((owner_id = any ((select public.wl_sale(1))::uuid[])) and stato = 'attesa' and created_by = (select auth.uid())));

revoke all on public.sv_zone, public.sv_tavoli, public.sv_carta, public.sv_sedute, public.sv_righe from anon;
grant select, insert, update, delete on public.sv_zone, public.sv_tavoli, public.sv_carta, public.sv_sedute, public.sv_righe to authenticated;

-- la riga di comanda resta nella sala della sua seduta
create or replace function public.sv_righe_coerenza() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from public.sv_sedute s where s.id = new.seduta_id and s.owner_id = new.owner_id) then
    raise exception 'Comanda di un tavolo di un’altra sala';
  end if;
  if tg_op = 'INSERT' and exists (select 1 from public.sv_sedute s where s.id = new.seduta_id and s.stato = 'chiuso') then
    raise exception 'Il tavolo è già chiuso';
  end if;
  return new;
end $$;
drop trigger if exists sv_righe_coerenza on public.sv_righe;
create trigger sv_righe_coerenza before insert or update of seduta_id, owner_id on public.sv_righe for each row execute function public.sv_righe_coerenza();

-- ─── STATO DELLA SALA IN UNA CHIAMATA ──────────────────────────────
-- ambienti, tavoli, carta, tavoli aperti con le comande e il riepilogo di oggi. Valgono le regole RLS di chi chiama.
create or replace function public.sv_stato(p_owner uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'zone',   coalesce((select jsonb_agg(z order by z.ordine, z.created_at) from public.sv_zone z where z.owner_id = p_owner), '[]'::jsonb),
    'tavoli', coalesce((select jsonb_agg(t order by t.num) from public.sv_tavoli t where t.owner_id = p_owner), '[]'::jsonb),
    'carta',  coalesce((select jsonb_agg(c order by c.portata, c.categoria, c.ordine, c.nome) from public.sv_carta c where c.owner_id = p_owner), '[]'::jsonb),
    'sedute', coalesce((select jsonb_agg(s order by s.aperta_il) from public.sv_sedute s where s.owner_id = p_owner and s.stato <> 'chiuso'), '[]'::jsonb),
    'righe',  coalesce((select jsonb_agg(r order by r.portata, r.created_at) from public.sv_righe r join public.sv_sedute s on s.id = r.seduta_id where r.owner_id = p_owner and s.stato <> 'chiuso'), '[]'::jsonb),
    'oggi',   (select jsonb_build_object('tavoli', count(*), 'coperti', coalesce(sum(coperti), 0), 'incasso', coalesce(sum(totale), 0))
                 from public.sv_sedute where owner_id = p_owner and stato = 'chiuso' and chiusa_il >= date_trunc('day', now()))
              -- il ritmo della sala: minuti medi tra una uscita e la successiva, sui tavoli di oggi
              || jsonb_build_object('tra_uscite', (
                 with u as (select r.seduta_id, r.portata, min(r.marcia_il) m from public.sv_righe r join public.sv_sedute s on s.id = r.seduta_id
                             where r.owner_id = p_owner and s.aperta_il >= now() - interval '14 hours' and r.portata > 0 and r.marcia_il is not null group by 1, 2),
                      d as (select extract(epoch from (m - lag(m) over (partition by seduta_id order by portata))) / 60 x from u)
                 select round(avg(x)) from d where x > 1 and x < 120))
  );
$$;
revoke all on function public.sv_stato(uuid) from public;
grant execute on function public.sv_stato(uuid) to authenticated;

-- ─── AZIONI DI SERVIZIO ────────────────────────────────────────────
-- apre un tavolo (se è libero) e lo toglie da «da riapparecchiare»
create or replace function public.sv_apri(p_tavolo uuid, p_coperti int default 2, p_nome text default null, p_note text default null, p_allergie text[] default '{}')
returns public.sv_sedute language plpgsql security definer set search_path = public as $$
declare t public.sv_tavoli; s public.sv_sedute;
begin
  select * into t from public.sv_tavoli where id = p_tavolo for update;
  if t.id is null then raise exception 'Tavolo non trovato'; end if;
  if not public.wl_can_read(t.owner_id) then raise exception 'Non fai parte di questa sala'; end if;
  if exists (select 1 from public.sv_sedute where tavolo_id = t.id and stato <> 'chiuso') then raise exception 'Il tavolo % è già aperto', t.num; end if;
  insert into public.sv_sedute(owner_id, tavolo_id, tavolo_num, coperti, nome, note, allergie, aperta_da)
  values (t.owner_id, t.id, t.num, greatest(1, coalesce(p_coperti, t.posti)), nullif(trim(p_nome), ''), nullif(trim(p_note), ''), coalesce(p_allergie, '{}'), auth.uid())
  returning * into s;
  update public.sv_tavoli set da_riapparecchiare = false where id = t.id;
  return s;
end $$;

-- manda in marcia una portata: le sue righe in attesa partono (e quelle delle portate prima, se dimenticate)
create or replace function public.sv_marcia(p_seduta uuid, p_portata int)
returns int language plpgsql security definer set search_path = public as $$
declare s public.sv_sedute; n int;
begin
  select * into s from public.sv_sedute where id = p_seduta for update;
  if s.id is null or not public.wl_can_read(s.owner_id) then raise exception 'Tavolo non trovato'; end if;
  if s.stato = 'chiuso' then raise exception 'Il tavolo è già chiuso'; end if;
  update public.sv_righe set stato = 'marcia', marcia_il = now() where seduta_id = s.id and stato = 'attesa' and portata <= p_portata;
  get diagnostics n = row_count;
  update public.sv_sedute set portata_marcia = greatest(portata_marcia, p_portata), marcia_il = now() where id = s.id;
  return n;
end $$;

-- segna servita una portata
create or replace function public.sv_servito(p_seduta uuid, p_portata int)
returns int language plpgsql security definer set search_path = public as $$
declare s public.sv_sedute; n int;
begin
  select * into s from public.sv_sedute where id = p_seduta;
  if s.id is null or not public.wl_can_read(s.owner_id) then raise exception 'Tavolo non trovato'; end if;
  update public.sv_righe set stato = 'servito', servito_il = now(), marcia_il = coalesce(marcia_il, now())
   where seduta_id = s.id and portata = p_portata and stato <> 'servito';
  get diagnostics n = row_count;
  return n;
end $$;

-- chiede il conto (totale dalle comande) oppure, con p_chiudi, chiude il tavolo e lo segna da riapparecchiare
create or replace function public.sv_conto(p_seduta uuid, p_chiudi boolean default false, p_totale numeric default null)
returns public.sv_sedute language plpgsql security definer set search_path = public as $$
declare s public.sv_sedute; tot numeric;
begin
  select * into s from public.sv_sedute where id = p_seduta for update;
  if s.id is null or not public.wl_can_read(s.owner_id) then raise exception 'Tavolo non trovato'; end if;
  if s.stato = 'chiuso' then return s; end if;
  select coalesce(sum(qta * coalesce(prezzo, 0)), 0) into tot from public.sv_righe where seduta_id = s.id;
  if p_chiudi then
    update public.sv_sedute set stato = 'chiuso', chiusa_il = now(), conto_il = coalesce(conto_il, now()), totale = round(coalesce(p_totale, tot), 2) where id = s.id returning * into s;
    update public.sv_tavoli set da_riapparecchiare = true where id = s.tavolo_id;
  else
    update public.sv_sedute set stato = 'conto', conto_il = now(), totale = round(tot, 2) where id = s.id returning * into s;
  end if;
  return s;
end $$;

-- riapre un conto chiesto per sbaglio
create or replace function public.sv_riapri(p_seduta uuid)
returns public.sv_sedute language plpgsql security definer set search_path = public as $$
declare s public.sv_sedute;
begin
  select * into s from public.sv_sedute where id = p_seduta for update;
  if s.id is null or not public.wl_can_read(s.owner_id) then raise exception 'Tavolo non trovato'; end if;
  if s.stato <> 'conto' then return s; end if;
  update public.sv_sedute set stato = 'seduto', conto_il = null where id = s.id returning * into s;
  return s;
end $$;

-- sposta un tavolo aperto su un tavolo libero (il vecchio resta da riapparecchiare)
create or replace function public.sv_sposta(p_seduta uuid, p_tavolo uuid)
returns public.sv_sedute language plpgsql security definer set search_path = public as $$
declare s public.sv_sedute; t public.sv_tavoli; vecchio uuid;
begin
  select * into s from public.sv_sedute where id = p_seduta for update;
  if s.id is null or not public.wl_can_read(s.owner_id) then raise exception 'Tavolo non trovato'; end if;
  if s.stato = 'chiuso' then raise exception 'Il tavolo è già chiuso'; end if;
  select * into t from public.sv_tavoli where id = p_tavolo and owner_id = s.owner_id for update;
  if t.id is null then raise exception 'Tavolo di arrivo non trovato'; end if;
  if t.id = s.tavolo_id then return s; end if;
  if exists (select 1 from public.sv_sedute where tavolo_id = t.id and stato <> 'chiuso') then raise exception 'Il tavolo % è occupato', t.num; end if;
  vecchio := s.tavolo_id;
  update public.sv_sedute set tavolo_id = t.id, tavolo_num = t.num where id = s.id returning * into s;
  update public.sv_tavoli set da_riapparecchiare = true where id = vecchio;
  update public.sv_tavoli set da_riapparecchiare = false where id = t.id;
  return s;
end $$;

-- tavolo di nuovo pronto (o da riapparecchiare)
create or replace function public.sv_riapparecchia(p_tavolo uuid, p_da_fare boolean default false)
returns boolean language plpgsql security definer set search_path = public as $$
declare o uuid;
begin
  select owner_id into o from public.sv_tavoli where id = p_tavolo;
  if o is null or not public.wl_can_read(o) then raise exception 'Tavolo non trovato'; end if;
  update public.sv_tavoli set da_riapparecchiare = coalesce(p_da_fare, false) where id = p_tavolo;
  return true;
end $$;

-- sposta il disegno della sala in un colpo (trascinamento di più tavoli)
create or replace function public.sv_posiziona(p_owner uuid, p_pos jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.wl_is_admin(p_owner) then raise exception 'Solo maître e admin disegnano la sala'; end if;
  update public.sv_tavoli t set x = least(100, greatest(0, (e->>'x')::numeric)), y = least(100, greatest(0, (e->>'y')::numeric))
    from jsonb_array_elements(coalesce(p_pos, '[]'::jsonb)) e
   where t.owner_id = p_owner and t.id = (e->>'id')::uuid;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.sv_apri(uuid, int, text, text, text[]), public.sv_marcia(uuid, int), public.sv_servito(uuid, int), public.sv_conto(uuid, boolean, numeric), public.sv_riapri(uuid), public.sv_sposta(uuid, uuid), public.sv_riapparecchia(uuid, boolean), public.sv_posiziona(uuid, jsonb) from public;
grant execute on function public.sv_apri(uuid, int, text, text, text[]), public.sv_marcia(uuid, int), public.sv_servito(uuid, int), public.sv_conto(uuid, boolean, numeric), public.sv_riapri(uuid), public.sv_sposta(uuid, uuid), public.sv_riapparecchia(uuid, boolean), public.sv_posiziona(uuid, jsonb) to authenticated;

-- ─── v2: UNIRE TAVOLI, SPOSTARE PIATTI, PAGARE CON SCONTO E MANCIA ──
-- unisce il tavolo p_da nel tavolo p_a: comande, coperti, allergie e nomi passano su p_a; p_da si libera (da riapparecchiare)
create or replace function public.sv_unisci(p_da uuid, p_a uuid)
returns public.sv_sedute language plpgsql security definer set search_path = public as $$
declare da public.sv_sedute; a public.sv_sedute;
begin
  if p_da = p_a then raise exception 'Scegli un altro tavolo'; end if;
  select * into a from public.sv_sedute where id = p_a for update;
  select * into da from public.sv_sedute where id = p_da for update;
  if a.id is null or da.id is null or a.owner_id <> da.owner_id or not public.wl_can_read(a.owner_id) then raise exception 'Tavolo non trovato'; end if;
  if a.stato = 'chiuso' or da.stato = 'chiuso' then raise exception 'Uno dei due tavoli è già chiuso'; end if;
  update public.sv_righe set seduta_id = a.id where seduta_id = da.id;
  if to_regclass('public.pr_prenotazioni') is not null then
    execute 'update public.pr_prenotazioni set seduta_id = $1 where seduta_id = $2' using a.id, da.id;
  end if;
  update public.sv_sedute set coperti = least(200, a.coperti + da.coperti),
         nome = case when a.nome is null then da.nome when da.nome is null or da.nome = a.nome then a.nome else a.nome || ' + ' || da.nome end,
         allergie = (select coalesce(array_agg(distinct x), '{}') from unnest(a.allergie || da.allergie) x),
         note = nullif(concat_ws(' · ', a.note, da.note, 'unito con il ' || coalesce(da.tavolo_num, '?')), ''),
         stato = 'seduto', conto_il = null, portata_marcia = greatest(a.portata_marcia, da.portata_marcia),
         aperta_il = least(a.aperta_il, da.aperta_il)
   where id = a.id returning * into a;
  delete from public.sv_sedute where id = da.id;
  update public.sv_tavoli set da_riapparecchiare = true where id = da.tavolo_id;
  if to_regprocedure('public.sala_evento(uuid,text,text,text,text,text,text,uuid,jsonb)') is not null then
    perform public.sala_evento(a.owner_id, 'servizio', 'unito', 'info', 'Tavoli ' || coalesce(a.tavolo_num, '?') || ' e ' || coalesce(da.tavolo_num, '?') || ' uniti', a.coperti || ' coperti', a.tavolo_num, a.id, '{}'::jsonb);
  end if;
  return a;
end $$;

-- sposta alcuni piatti su un altro tavolo aperto (es. chi cambia tavolo a metà cena, un piatto battuto sul tavolo sbagliato)
create or replace function public.sv_sposta_righe(p_righe uuid[], p_seduta uuid)
returns int language plpgsql security definer set search_path = public as $$
declare a public.sv_sedute; n int;
begin
  select * into a from public.sv_sedute where id = p_seduta for update;
  if a.id is null or not public.wl_can_read(a.owner_id) then raise exception 'Tavolo non trovato'; end if;
  if a.stato = 'chiuso' then raise exception 'Il tavolo è già chiuso'; end if;
  update public.sv_righe r set seduta_id = a.id, posto = null
    from public.sv_sedute s
   where r.id = any(coalesce(p_righe, '{}')) and s.id = r.seduta_id and s.owner_id = a.owner_id and s.stato <> 'chiuso' and r.seduta_id <> a.id;
  get diagnostics n = row_count;
  return n;
end $$;

-- chiude il tavolo con l'incassato, lo sconto e la mancia (la mancia non entra nell'incasso)
create or replace function public.sv_paga(p_seduta uuid, p_totale numeric default null, p_sconto numeric default null, p_mancia numeric default null)
returns public.sv_sedute language plpgsql security definer set search_path = public as $$
declare s public.sv_sedute;
begin
  select * into s from public.sv_sedute where id = p_seduta;
  if s.id is null or not public.wl_can_read(s.owner_id) then raise exception 'Tavolo non trovato'; end if;
  if s.stato <> 'chiuso' then
    update public.sv_sedute set sconto = nullif(round(coalesce(p_sconto, 0), 2), 0), mancia = nullif(round(coalesce(p_mancia, 0), 2), 0) where id = s.id;
  end if;
  return public.sv_conto(p_seduta, true, p_totale);
end $$;

revoke all on function public.sv_unisci(uuid, uuid), public.sv_sposta_righe(uuid[], uuid), public.sv_paga(uuid, numeric, numeric, numeric) from public;
grant execute on function public.sv_unisci(uuid, uuid), public.sv_sposta_righe(uuid[], uuid), public.sv_paga(uuid, numeric, numeric, numeric) to authenticated;

-- ─── SALA DEMO ─────────────────────────────────────────────────────
create or replace function public.sala_demo_stato(p_owner uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('caricati', case when public.wl_can_read(p_owner) then
    (select count(*) from public.sv_zone where owner_id = p_owner and demo) + (select count(*) from public.sv_tavoli where owner_id = p_owner and demo) + (select count(*) from public.sv_carta where owner_id = p_owner and demo)
  else 0 end);
$$;

-- i dati demo dei moduli che ci sono (Prenotazioni, Cantina, Briefing, Bar, Ospitalità): ognuno ha la sua funzione <prefisso>_demo
create or replace function public.sala_demo_moduli(p_owner uuid, p_togli boolean)
returns void language plpgsql security definer set search_path = public as $$
declare f text;
begin
  foreach f in array array['pr_demo','ca_demo','br_demo','ba_demo','os_demo'] loop
    if to_regprocedure('public.' || f || '(uuid,boolean)') is not null then
      execute format('select public.%I($1, $2)', f) using p_owner, p_togli;
    end if;
  end loop;
end $$;
revoke all on function public.sala_demo_moduli(uuid, boolean) from public;

create or replace function public.sala_demo_togli(p_owner uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n int := 0; k int;
begin
  if not public.wl_is_admin(p_owner) then raise exception 'Solo maître e admin'; end if;
  -- prima i dati demo degli altri moduli (se ci sono)
  perform public.sala_demo_moduli(p_owner, true);
  delete from public.sv_sedute where owner_id = p_owner and (demo or tavolo_id in (select id from public.sv_tavoli where owner_id = p_owner and demo)); get diagnostics k = row_count; n := n + k;
  delete from public.sv_tavoli where owner_id = p_owner and demo; get diagnostics k = row_count; n := n + k;
  delete from public.sv_zone where owner_id = p_owner and demo; get diagnostics k = row_count; n := n + k;
  delete from public.sv_carta where owner_id = p_owner and demo; get diagnostics k = row_count; n := n + k;
  return jsonb_build_object('tolti', n);
end $$;

create or replace function public.sala_demo_carica(p_owner uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare zs uuid; zt uuid; s1 uuid; s2 uuid; s3 uuid; c record; i int;
begin
  if not public.wl_is_admin(p_owner) then raise exception 'Solo maître e admin'; end if;
  perform public.sala_demo_togli(p_owner);
  insert into public.sv_zone(owner_id, nome, colore, ordine, demo) values (p_owner, 'Sala', '#2A4FA5', 1, true) returning id into zs;
  insert into public.sv_zone(owner_id, nome, colore, ordine, demo) values (p_owner, 'Terrazza', '#3D7A4A', 2, true) returning id into zt;
  -- numeri «D…» per non scontrarsi con i tavoli veri
  insert into public.sv_tavoli(owner_id, zona_id, num, posti, forma, x, y, rango, demo) values
    (p_owner, zs, 'D1', 2, 'quadrato', 14, 18, 'Rango 1', true), (p_owner, zs, 'D2', 2, 'quadrato', 32, 18, 'Rango 1', true),
    (p_owner, zs, 'D3', 4, 'tondo', 52, 20, 'Rango 1', true),    (p_owner, zs, 'D4', 4, 'tondo', 74, 20, 'Rango 2', true),
    (p_owner, zs, 'D5', 6, 'rettangolo', 20, 52, 'Rango 1', true),(p_owner, zs, 'D6', 4, 'tondo', 48, 54, 'Rango 2', true),
    (p_owner, zs, 'D7', 4, 'tondo', 72, 54, 'Rango 2', true),    (p_owner, zs, 'D8', 10, 'lungo', 46, 84, 'Rango 2', true),
    (p_owner, zt, 'D11', 2, 'tondo', 16, 22, 'Rango 3', true),  (p_owner, zt, 'D12', 2, 'tondo', 38, 22, 'Rango 3', true),
    (p_owner, zt, 'D13', 2, 'tondo', 60, 22, 'Rango 3', true),  (p_owner, zt, 'D14', 4, 'quadrato', 82, 22, 'Rango 3', true),
    (p_owner, zt, 'D15', 4, 'quadrato', 22, 62, 'Rango 3', true),(p_owner, zt, 'D16', 6, 'rettangolo', 52, 62, 'Rango 3', true),
    (p_owner, zt, 'D17', 8, 'lungo', 80, 66, 'Rango 3', true),  (p_owner, zt, 'D18', 2, 'tondo', 40, 88, 'Rango 3', true);
  insert into public.sv_carta(owner_id, nome, categoria, portata, prezzo, allergeni, ordine, demo) values
    (p_owner, 'Acqua minerale', 'Bevande', 0, 4, '{}', 1, true),
    (p_owner, 'Calice di Falanghina', 'Vini al calice', 0, 9, '{solfiti}', 1, true),
    (p_owner, 'Calice di Aglianico', 'Vini al calice', 0, 10, '{solfiti}', 2, true),
    (p_owner, 'Fiano di Avellino DOCG', 'Vini in bottiglia', 0, 42, '{solfiti}', 1, true),
    (p_owner, 'Taurasi DOCG', 'Vini in bottiglia', 0, 68, '{solfiti}', 2, true),
    (p_owner, 'Crudo di gamberi rossi, limone e finocchietto', 'Antipasti', 1, 28, '{crostacei}', 1, true),
    (p_owner, 'Parmigiana di melanzane', 'Antipasti', 1, 18, '{latte,glutine,uova}', 2, true),
    (p_owner, 'Linguine alle vongole', 'Primi', 2, 26, '{glutine,molluschi}', 1, true),
    (p_owner, 'Risotto al limone di Amalfi', 'Primi', 2, 24, '{latte}', 2, true),
    (p_owner, 'Pescato del giorno all’acqua pazza', 'Secondi', 3, 34, '{pesce}', 1, true),
    (p_owner, 'Guancia di vitello, sedano rapa', 'Secondi', 3, 32, '{sedano,latte}', 2, true),
    (p_owner, 'Delizia al limone', 'Dolci', 4, 14, '{latte,uova,glutine}', 1, true),
    (p_owner, 'Babà al rum', 'Dolci', 4, 12, '{glutine,uova,latte}', 2, true),
    (p_owner, 'Caffè', 'Caffetteria', 5, 3, '{}', 1, true);
  -- tre tavoli in servizio, in tre momenti diversi
  insert into public.sv_sedute(owner_id, tavolo_id, tavolo_num, coperti, nome, allergie, aperta_il, portata_marcia, marcia_il, demo)
    select p_owner, id, num, 4, 'Esposito', '{crostacei}', now() - interval '52 minutes', 2, now() - interval '9 minutes', true from public.sv_tavoli where owner_id = p_owner and num = 'D3' returning id into s1;
  insert into public.sv_sedute(owner_id, tavolo_id, tavolo_num, coperti, nome, note, aperta_il, demo)
    select p_owner, id, num, 2, 'Rossi', 'Anniversario: candelina col dolce', now() - interval '8 minutes', true from public.sv_tavoli where owner_id = p_owner and num = 'D12' returning id into s2;
  insert into public.sv_sedute(owner_id, tavolo_id, tavolo_num, coperti, nome, stato, aperta_il, portata_marcia, conto_il, demo)
    select p_owner, id, num, 6, 'Bianchi', 'conto', now() - interval '1 hour 40 minutes', 4, now() - interval '3 minutes', true from public.sv_tavoli where owner_id = p_owner and num = 'D5' returning id into s3;
  for c in select * from public.sv_carta where owner_id = p_owner and demo loop
    if c.nome in ('Acqua minerale','Fiano di Avellino DOCG') then
      insert into public.sv_righe(owner_id, seduta_id, carta_id, nome, qta, prezzo, portata, stato, marcia_il, servito_il, demo) values (p_owner, s1, c.id, c.nome, 1, c.prezzo, c.portata, 'servito', now() - interval '48 minutes', now() - interval '47 minutes', true);
    elsif c.nome in ('Parmigiana di melanzane') then
      insert into public.sv_righe(owner_id, seduta_id, carta_id, nome, qta, prezzo, portata, stato, marcia_il, servito_il, demo) values (p_owner, s1, c.id, c.nome, 2, c.prezzo, c.portata, 'servito', now() - interval '40 minutes', now() - interval '26 minutes', true);
    elsif c.nome in ('Linguine alle vongole','Risotto al limone di Amalfi') then
      insert into public.sv_righe(owner_id, seduta_id, carta_id, nome, qta, prezzo, portata, stato, marcia_il, demo) values (p_owner, s1, c.id, c.nome, 2, c.prezzo, c.portata, 'marcia', now() - interval '9 minutes', true);
    elsif c.nome in ('Pescato del giorno all’acqua pazza') then
      insert into public.sv_righe(owner_id, seduta_id, carta_id, nome, qta, prezzo, portata, demo) values (p_owner, s1, c.id, c.nome, 2, c.prezzo, c.portata, true);
    end if;
    if c.nome in ('Calice di Falanghina') then
      insert into public.sv_righe(owner_id, seduta_id, carta_id, nome, qta, prezzo, portata, stato, marcia_il, servito_il, demo) values (p_owner, s2, c.id, c.nome, 2, c.prezzo, c.portata, 'servito', now() - interval '5 minutes', now() - interval '4 minutes', true);
    elsif c.nome in ('Crudo di gamberi rossi, limone e finocchietto','Guancia di vitello, sedano rapa') then
      insert into public.sv_righe(owner_id, seduta_id, carta_id, nome, qta, prezzo, portata, demo) values (p_owner, s2, c.id, c.nome, 1, c.prezzo, c.portata, true);
    end if;
    if c.portata between 1 and 4 and c.ordine = 1 then
      insert into public.sv_righe(owner_id, seduta_id, carta_id, nome, qta, prezzo, portata, stato, marcia_il, servito_il, demo) values (p_owner, s3, c.id, c.nome, 3, c.prezzo, c.portata, 'servito', now() - interval '80 minutes', now() - interval '70 minutes', true);
    end if;
  end loop;
  update public.sv_sedute set totale = (select sum(qta * prezzo) from public.sv_righe where seduta_id = s3) where id = s3;
  update public.sv_tavoli set da_riapparecchiare = true where owner_id = p_owner and num = 'D7';
  perform public.sala_demo_moduli(p_owner, false);
  select count(*) into i from public.sv_tavoli where owner_id = p_owner and demo;
  return jsonb_build_object('tavoli', i, 'carta', (select count(*) from public.sv_carta where owner_id = p_owner and demo), 'aperti', 3, 'righe', i + 3);
end $$;
revoke all on function public.sala_demo_stato(uuid), public.sala_demo_togli(uuid), public.sala_demo_carica(uuid) from public;
grant execute on function public.sala_demo_stato(uuid), public.sala_demo_togli(uuid), public.sala_demo_carica(uuid) to authenticated;

-- ─── TEMPO REALE (tutti i telefoni della brigata vedono subito) ────
do $$ declare t text; begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['sv_tavoli','sv_sedute','sv_righe','sv_carta','sv_zone'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

insert into public.sala_schema(file, versione) values ('servizio', 2) on conflict (file) do update set versione = excluded.versione, at = now();
notify pgrst, 'reload schema';
-- ═══ Fine: se vedi questa riga hai copiato tutto ═══
