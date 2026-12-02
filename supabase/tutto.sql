-- ═══ SALA PRO — TUTTO IL DATABASE ═══
-- FILE GENERATO da scripts/sql.mjs: incollalo intero in Supabase → SQL Editor → Run. Si può rilanciare.
-- Contiene, in ordine: supabase/core.sql, servizio/supabase/schema.sql, prenotazioni/supabase/schema.sql, cantina/supabase/schema.sql, briefing/supabase/schema.sql, supabase/eventi.sql, supabase/giornata.sql, supabase/recap.sql, supabase/prestazioni.sql

-- ════════════ supabase/core.sql ════════════
-- ═══════════════════════════════════════════════════════════════════
--  SALA PRO — database del CORE
--  Supabase → SQL Editor → New query → incolla tutto → Run.
--  Si può rieseguire senza perdere dati.
--
--  Il core contiene ciò che serve a TUTTI i moduli:
--    · il locale (nome, sottotitolo, logo, indirizzo personale)
--    · la brigata di sala con i ruoli e gli inviti
--    · quali moduli sono attivi in ogni sala
--
--  Una sala è identificata dall'id del suo titolare (owner_id).
--
--  ORDINE: prima questo file, poi gli SQL dei moduli
--  (es. servizio/supabase/schema.sql). Più semplice: supabase/tutto.sql.
-- ═══════════════════════════════════════════════════════════════════



create extension if not exists pgcrypto;

-- ─── IL LOCALE (impostazioni del titolare) ───────────────────────────
create table if not exists public.user_settings (
  user_id     uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  slug        text unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,40}$'),
  brand_name  text,
  brand_sub   text,
  logo        text,          -- immagine (data URL, ridimensionata dall'app)
  data        jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now()
);

-- ─── BRIGATA ─────────────────────────────────────────────────────────
create table if not exists public.brigata (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users(id) on delete cascade,
  email       text not null,
  member_id   uuid references auth.users(id) on delete cascade,
  role        text not null default 'commis',
  status      text not null default 'invited' check (status in ('invited','pending','active')),
  name        text,
  created_at  timestamptz not null default now(),
  unique (owner_id, email)
);
create index if not exists brigata_member_idx on public.brigata(member_id);
alter table public.brigata drop constraint if exists brigata_role_check;
alter table public.brigata add constraint brigata_role_check check (role in ('admin','maitre','sommelier','chef_de_rang','demi_chef_de_rang','commis','barman','hostess','staff'));

-- ruolo di chi è collegato nella sala di p_owner ('owner', un ruolo, o null)
create or replace function public.wl_role(p_owner uuid)
returns text language sql stable security definer set search_path = public as $$
  select case when p_owner = auth.uid() then 'owner'
    else (select b.role from public.brigata b where b.owner_id = p_owner and b.member_id = auth.uid() and b.status = 'active' limit 1) end;
$$;
create or replace function public.wl_can_read(p_owner uuid)
returns boolean language sql stable as $$ select public.wl_role(p_owner) is not null; $$;
create or replace function public.wl_can_edit(p_owner uuid)
returns boolean language sql stable as $$ select coalesce(public.wl_role(p_owner) in ('owner','admin','maitre','sommelier'), false); $$;
create or replace function public.wl_can_lead(p_owner uuid)
returns boolean language sql stable as $$ select coalesce(public.wl_role(p_owner) in ('owner','admin','maitre','sommelier','chef_de_rang'), false); $$;
create or replace function public.wl_is_admin(p_owner uuid)
returns boolean language sql stable as $$ select coalesce(public.wl_role(p_owner) in ('owner','admin','maitre'), false); $$;
create or replace function public.wl_path_owner(p text)
returns uuid language plpgsql immutable as $$
begin return p::uuid; exception when others then return null; end $$;

-- ─── SICUREZZA VELOCE ──────────────────────────────────────────────────
-- Le sale in cui chi è collegato ha almeno quel livello: 1 legge e serve, 2 guida (chef de rang), 3 modifica (sommelier), 4 amministra (maître).
-- Nelle regole si usa «owner_id = any ((select public.wl_sale(1))::uuid[])»: Postgres la calcola una volta per richiesta,
-- non riga per riga (con migliaia di righe la differenza è grande). Identica in tutti i file: si può rieseguire.
create or replace function public.wl_sale(p_livello int default 1)
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(o), '{}') from (
    select auth.uid() as o where auth.uid() is not null
    union
    select b.owner_id from public.brigata b
     where b.member_id = auth.uid() and b.status = 'active'
       and case p_livello when 1 then true
             when 2 then b.role in ('admin','maitre','sommelier','chef_de_rang')
             when 3 then b.role in ('admin','maitre','sommelier')
             else b.role in ('admin','maitre') end
  ) s;
$$;

-- ─── MODULI ATTIVI IN OGNI SALA ────────────────────────────────────
-- module_id: 'servizio', 'prenotazioni', 'cantina', … (vedi core/moduli.js)
-- settings: impostazioni del modulo per quella sala
create table if not exists public.sala_moduli (
  owner_id    uuid not null references auth.users(id) on delete cascade,
  module_id   text not null check (module_id ~ '^[a-z][a-z0-9_-]{1,30}$'),
  enabled     boolean not null default true,
  settings    jsonb not null default '{}'::jsonb,
  updated_by  uuid default auth.uid(),
  updated_at  timestamptz not null default now(),
  primary key (owner_id, module_id)
);

-- ─── SICUREZZA ───────────────────────────────────────────────────────
alter table public.user_settings enable row level security;
alter table public.brigata       enable row level security;
alter table public.sala_moduli enable row level security;

drop policy if exists own_rows on public.user_settings;
create policy own_rows on public.user_settings for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists team_read on public.user_settings;
create policy team_read on public.user_settings for select to authenticated using ((user_id = any ((select public.wl_sale(1))::uuid[])));

drop policy if exists brigata_select on public.brigata;
drop policy if exists brigata_write  on public.brigata;
create policy brigata_select on public.brigata for select to authenticated using ((owner_id = any ((select public.wl_sale(4))::uuid[])) or member_id = (select auth.uid()));
create policy brigata_write  on public.brigata for all to authenticated using ((owner_id = any ((select public.wl_sale(4))::uuid[]))) with check ((owner_id = any ((select public.wl_sale(4))::uuid[])));

-- moduli: li vede tutta la brigata, li accende e spegne solo titolare/admin
drop policy if exists moduli_select on public.sala_moduli;
drop policy if exists moduli_write  on public.sala_moduli;
create policy moduli_select on public.sala_moduli for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy moduli_write  on public.sala_moduli for all to authenticated using ((owner_id = any ((select public.wl_sale(4))::uuid[]))) with check ((owner_id = any ((select public.wl_sale(4))::uuid[])));

revoke all on public.user_settings, public.brigata, public.sala_moduli from anon;
grant select, insert, update, delete on public.user_settings, public.brigata, public.sala_moduli to authenticated;

-- ─── FUNZIONI DELLA BRIGATA ───────────
-- al login: attiva gli inviti fatti alla mia email e restituisce le sale di cui faccio parte
create or replace function public.brigata_mine()
returns table(owner_id uuid, role text, brand_name text, brand_sub text, logo text)
language plpgsql security definer set search_path = public as $$
declare em text := lower(coalesce(auth.jwt()->>'email', ''));
begin
  if auth.uid() is null then return; end if;
  update public.brigata b set member_id = auth.uid(), status = 'active',
         name = coalesce(b.name, auth.jwt()->'user_metadata'->>'full_name')
   where lower(b.email) = em and b.status = 'invited';
  return query select b.owner_id, b.role, s.brand_name, s.brand_sub, s.logo
    from public.brigata b left join public.user_settings s on s.user_id = b.owner_id
   where b.member_id = auth.uid() and b.status = 'active' order by b.created_at;
end $$;
revoke all on function public.brigata_mine() from public;
grant execute on function public.brigata_mine() to authenticated;

-- link d'invito ?join=…: se non ero invitato diventa una richiesta da approvare
create or replace function public.brigata_join(p_owner uuid)
returns text language plpgsql security definer set search_path = public as $$
declare em text := lower(coalesce(auth.jwt()->>'email', '')); st text;
begin
  if auth.uid() is null or p_owner is null then return 'error'; end if;
  if p_owner = auth.uid() then return 'owner'; end if;
  if not exists (select 1 from auth.users where id = p_owner) then return 'error'; end if;
  perform public.brigata_mine();
  select status into st from public.brigata where owner_id = p_owner and lower(email) = em;
  if st is null then
    insert into public.brigata(owner_id, email, member_id, role, status, name)
    values (p_owner, em, auth.uid(), 'staff', 'pending', auth.jwt()->'user_metadata'->>'full_name');
    return 'pending';
  end if;
  return st;
end $$;
revoke all on function public.brigata_join(uuid) from public;
grant execute on function public.brigata_join(uuid) to authenticated;

-- impostazioni condivise salvate da un membro (admin anche logo e nome)
create or replace function public.brigata_save_settings(p_owner uuid, p_data jsonb, p_brand jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.wl_can_edit(p_owner) then raise exception 'Solo titolare, admin, maître e sommelier possono modificare'; end if;
  update public.user_settings set data = data || coalesce(p_data, '{}'::jsonb), updated_at = now() where user_id = p_owner;
  if p_brand is not null and public.wl_is_admin(p_owner) then
    update public.user_settings set brand_name = p_brand->>'name', brand_sub = p_brand->>'sub', logo = p_brand->>'logo' where user_id = p_owner;
  end if;
  return true;
end $$;
revoke all on function public.brigata_save_settings(uuid, jsonb, jsonb) from public;
grant execute on function public.brigata_save_settings(uuid, jsonb, jsonb) to authenticated;

-- persone della brigata (titolare compreso), per destinatari e responsabili
create or replace function public.brigata_people(p_owner uuid)
returns table(user_id uuid, name text, email text, role text)
language sql stable security definer set search_path = public as $$
  select u.id, coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', split_part(u.email, '@', 1)), u.email, 'owner'
    from auth.users u where u.id = p_owner and public.wl_can_read(p_owner)
  union all
  select b.member_id, coalesce(b.name, split_part(b.email, '@', 1)), b.email, b.role
    from public.brigata b where b.owner_id = p_owner and b.status = 'active' and b.member_id is not null and public.wl_can_read(p_owner);
$$;
revoke all on function public.brigata_people(uuid) from public;
grant execute on function public.brigata_people(uuid) to authenticated;

-- pagina d'accesso personalizzata (?a=nome-locale): solo nome e logo
create or replace function public.get_branding(p_slug text)
returns table(brand_name text, brand_sub text, logo text)
language sql stable security definer set search_path = public as $$
  select s.brand_name, s.brand_sub, s.logo from public.user_settings s where s.slug = lower(p_slug) limit 1;
$$;
revoke all on function public.get_branding(text) from public;
grant execute on function public.get_branding(text) to anon, authenticated;

-- keepalive: lettura minima che tiene sveglio il database
create or replace function public.keepalive()
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from (select 1 from public.user_settings limit 1) x;
$$;
revoke all on function public.keepalive() from public;
grant execute on function public.keepalive() to anon, authenticated;


-- ─── RANGHI DELLA BRIGATA DI SALA ────────────────────────────────────
-- Ognuno indica il suo rango (Rango 1, Bar, Cantina…); titolare, admin e maître lo possono cambiare a tutti.
-- Il Servizio lo usa per mostrare prima «i miei tavoli».
create table if not exists public.sala_ranghi (
  owner_id    uuid not null,
  user_id     uuid not null,
  rango       text,
  updated_at  timestamptz not null default now(),
  primary key (owner_id, user_id)
);
alter table public.sala_ranghi enable row level security;
drop policy if exists p_sel on public.sala_ranghi;
drop policy if exists p_ins on public.sala_ranghi;
drop policy if exists p_upd on public.sala_ranghi;
drop policy if exists p_del on public.sala_ranghi;
create policy p_sel on public.sala_ranghi for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy p_ins on public.sala_ranghi for insert to authenticated with check ((owner_id = any ((select public.wl_sale(1))::uuid[])) and (user_id = (select auth.uid()) or (owner_id = any ((select public.wl_sale(4))::uuid[]))));
create policy p_upd on public.sala_ranghi for update to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])) and (user_id = (select auth.uid()) or (owner_id = any ((select public.wl_sale(4))::uuid[])))) with check ((owner_id = any ((select public.wl_sale(1))::uuid[])) and (user_id = (select auth.uid()) or (owner_id = any ((select public.wl_sale(4))::uuid[]))));
create policy p_del on public.sala_ranghi for delete to authenticated using (user_id = (select auth.uid()) or (owner_id = any ((select public.wl_sale(4))::uuid[])));
revoke all on public.sala_ranghi from anon;
grant select, insert, update, delete on public.sala_ranghi to authenticated;
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'sala_ranghi') then
    alter publication supabase_realtime add table public.sala_ranghi;
  end if;
end $$;

-- ─── VERSIONI DEGLI SQL ─────────────────────────────────────────────
-- Ogni file SQL, alla fine, scrive qui la sua versione. L'app (core/moduli.js, SALA_SCHEMA) sa quale le serve:
-- se il database è indietro, la home del titolare dice di rilanciare supabase/tutto.sql.
create table if not exists public.sala_schema (
  file       text primary key,
  versione   int not null,
  at         timestamptz not null default now()
);
alter table public.sala_schema enable row level security;
drop policy if exists sch_sel on public.sala_schema;
create policy sch_sel on public.sala_schema for select to authenticated using (true);
revoke all on public.sala_schema from anon;
grant select on public.sala_schema to authenticated;
-- ─── LIMITE DELL'AI (api/assist.js): richieste per persona, all'ora e al giorno ───
create table if not exists public.wl_ai_uso (
  user_id uuid not null,
  giorno  date not null default current_date,
  ora     int  not null default extract(hour from now())::int,
  n       int  not null default 0,
  primary key (user_id, giorno, ora)
);
alter table public.wl_ai_uso enable row level security;
revoke all on public.wl_ai_uso from anon, authenticated;
create or replace function public.wl_ai_conta(p_ora int default 40, p_giorno int default 150)
returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); h int := extract(hour from now())::int; nh int; nd int;
begin
  if u is null then return jsonb_build_object('ok', false, 'troppe', 'ora'); end if;
  select coalesce(sum(n), 0) into nd from public.wl_ai_uso where user_id = u and giorno = current_date;
  select coalesce(n, 0) into nh from public.wl_ai_uso where user_id = u and giorno = current_date and ora = h;
  if coalesce(nd, 0) >= p_giorno then return jsonb_build_object('ok', false, 'troppe', 'giorno'); end if;
  if coalesce(nh, 0) >= p_ora then return jsonb_build_object('ok', false, 'troppe', 'ora'); end if;
  insert into public.wl_ai_uso(user_id, giorno, ora, n) values (u, current_date, h, 1)
  on conflict (user_id, giorno, ora) do update set n = public.wl_ai_uso.n + 1;
  delete from public.wl_ai_uso where user_id = u and giorno < current_date - 7;
  return jsonb_build_object('ok', true, 'ora', coalesce(nh, 0) + 1, 'giorno', coalesce(nd, 0) + 1);
end $$;
revoke all on function public.wl_ai_conta(int, int) from public;
grant execute on function public.wl_ai_conta(int, int) to authenticated;

insert into public.sala_schema(file, versione) values ('core', 2) on conflict (file) do update set versione = excluded.versione, at = now();

notify pgrst, 'reload schema';


-- ════════════ servizio/supabase/schema.sql ════════════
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

-- i dati demo dei moduli che ci sono (Prenotazioni, Cantina, Briefing): ognuno ha la sua funzione <prefisso>_demo
create or replace function public.sala_demo_moduli(p_owner uuid, p_togli boolean)
returns void language plpgsql security definer set search_path = public as $$
declare f text;
begin
  foreach f in array array['pr_demo','ca_demo','br_demo'] loop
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


-- ════════════ prenotazioni/supabase/schema.sql ════════════
-- ═══════════════════════════════════════════════════════════════════
--  SALA PRO — modulo PRENOTAZIONI E OSPITI
--  Dopo supabase/core.sql e servizio/supabase/schema.sql. Si può rieseguire.
--
--  pr_ospiti         le schede ospite: contatti, allergie, preferenze, visite e spesa
--  pr_prenotazioni   l'agenda: giorno, ora, coperti, tavolo, stato
--  Collegamenti: l'arrivo apre il tavolo nel Servizio (pr_arrivo → sv_apri);
--  quando il tavolo si chiude, la scheda ospite conta la visita e la spesa.
-- ═══════════════════════════════════════════════════════════════════

create table if not exists public.pr_ospiti (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references auth.users(id) on delete cascade,
  nome         text not null check (length(trim(nome)) between 1 and 80),
  telefono     text,
  email        text,
  allergie     text[] not null default '{}',
  preferenze   text,
  note         text,
  vip          boolean not null default false,
  compleanno   date,
  visite       int not null default 0,
  spesa        numeric(12,2) not null default 0,
  ultima_visita date,
  demo         boolean not null default false,
  created_at   timestamptz not null default now()
);
create index if not exists pr_ospiti_owner on public.pr_ospiti(owner_id, lower(nome));

create table if not exists public.pr_prenotazioni (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references auth.users(id) on delete cascade,
  giorno       date not null,
  ora          time not null default '20:00',
  coperti      int not null default 2 check (coperti between 1 and 200),
  nome         text not null check (length(trim(nome)) between 1 and 80),
  telefono     text,
  email        text,
  ospite_id    uuid references public.pr_ospiti(id) on delete set null,
  tavolo_id    uuid references public.sv_tavoli(id) on delete set null,
  stato        text not null default 'confermata' check (stato in ('confermata','attesa','arrivata','no_show','cancellata')),
  tipo         text not null default 'standard' check (tipo in ('standard','vip','evento')),
  canale       text,
  occasione    text,
  allergie     text[] not null default '{}',
  note         text,
  seduta_id    uuid references public.sv_sedute(id) on delete set null,
  arrivata_il  timestamptz,
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  demo         boolean not null default false
);
create index if not exists pr_pren_giorno on public.pr_prenotazioni(owner_id, giorno, ora);
create index if not exists pr_pren_ospite on public.pr_prenotazioni(ospite_id);
create index if not exists pr_pren_tavolo on public.pr_prenotazioni(tavolo_id);
create index if not exists pr_pren_seduta on public.pr_prenotazioni(seduta_id);
-- v2: conferma del cliente (promemoria del giorno prima), durata prevista, etichette dell'ospite
alter table public.pr_prenotazioni add column if not exists confermata_il timestamptz;
alter table public.pr_prenotazioni add column if not exists durata int check (durata is null or durata between 30 and 480);
alter table public.pr_ospiti add column if not exists tag text[] not null default '{}';
create index if not exists pr_pren_by on public.pr_prenotazioni(created_by);

alter table public.pr_ospiti enable row level security;
alter table public.pr_prenotazioni enable row level security;
-- tutta la brigata vede e scrive (l'accoglienza prende le prenotazioni); cancellare: chef de rang e sopra
drop policy if exists o_sel on public.pr_ospiti; drop policy if exists o_ins on public.pr_ospiti; drop policy if exists o_upd on public.pr_ospiti; drop policy if exists o_del on public.pr_ospiti;
create policy o_sel on public.pr_ospiti for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy o_ins on public.pr_ospiti for insert to authenticated with check ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy o_upd on public.pr_ospiti for update to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[]))) with check ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy o_del on public.pr_ospiti for delete to authenticated using ((owner_id = any ((select public.wl_sale(2))::uuid[])));
drop policy if exists p_sel on public.pr_prenotazioni; drop policy if exists p_ins on public.pr_prenotazioni; drop policy if exists p_upd on public.pr_prenotazioni; drop policy if exists p_del on public.pr_prenotazioni;
create policy p_sel on public.pr_prenotazioni for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy p_ins on public.pr_prenotazioni for insert to authenticated with check ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy p_upd on public.pr_prenotazioni for update to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[]))) with check ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy p_del on public.pr_prenotazioni for delete to authenticated using ((owner_id = any ((select public.wl_sale(2))::uuid[])));
revoke all on public.pr_ospiti, public.pr_prenotazioni from anon;
grant select, insert, update, delete on public.pr_ospiti, public.pr_prenotazioni to authenticated;

-- tutto quello che serve all'agenda di un periodo; «liberano» = tra quanto (stima, in minuti) si libera ogni tavolo aperto
create or replace function public.pr_stato(p_owner uuid, p_dal date, p_al date)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'prenotazioni', coalesce((select jsonb_agg(p order by p.giorno, p.ora, p.created_at) from public.pr_prenotazioni p where p.owner_id = p_owner and p.giorno between p_dal and p_al), '[]'::jsonb),
    'ospiti', coalesce((select jsonb_agg(o order by o.nome) from public.pr_ospiti o where o.owner_id = p_owner), '[]'::jsonb),
    'tavoli', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'num', t.num, 'posti', t.posti, 'zona_id', t.zona_id) order by t.num) from public.sv_tavoli t where t.owner_id = p_owner), '[]'::jsonb),
    'zone', coalesce((select jsonb_agg(jsonb_build_object('id', z.id, 'nome', z.nome, 'colore', z.colore) order by z.ordine) from public.sv_zone z where z.owner_id = p_owner), '[]'::jsonb),
    'aperti', coalesce((select jsonb_agg(s.tavolo_id) from public.sv_sedute s where s.owner_id = p_owner and s.stato <> 'chiuso'), '[]'::jsonb),
    'liberano', coalesce((select jsonb_agg(jsonb_build_object('tavolo_id', s.tavolo_id, 'stato', s.stato, 'coperti', s.coperti,
        'minuti', case when s.stato = 'conto' then 8 when u.n = 0 then 75 else least(120, 12 + 18 * u.da_fare) end))
      from public.sv_sedute s
      cross join lateral (select count(*) n, count(*) filter (where not fatto) da_fare from (select bool_and(r.stato = 'servito') fatto from public.sv_righe r where r.seduta_id = s.id and r.portata > 0 group by r.portata) x) u
      where s.owner_id = p_owner and s.stato <> 'chiuso'), '[]'::jsonb),
    'impostazioni', coalesce((select m.settings from public.sala_moduli m where m.owner_id = p_owner and m.module_id = 'prenotazioni'), '{}'::jsonb)
  );
$$;

-- la storia di un ospite: prenotazioni, affidabilità, cosa prende di solito, il tavolo preferito
create or replace function public.pr_ospite_storia(p_ospite uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'prenotazioni', coalesce((select jsonb_agg(x) from (select jsonb_build_object('id', p.id, 'giorno', p.giorno, 'ora', p.ora, 'coperti', p.coperti, 'stato', p.stato, 'occasione', p.occasione, 'tavolo', t.num, 'totale', s.totale) x
        from public.pr_prenotazioni p left join public.sv_tavoli t on t.id = p.tavolo_id left join public.sv_sedute s on s.id = p.seduta_id
       where p.ospite_id = p_ospite order by p.giorno desc, p.ora desc limit 30) q), '[]'::jsonb),
    'no_show', (select count(*) from public.pr_prenotazioni where ospite_id = p_ospite and stato = 'no_show'),
    'cancellate', (select count(*) from public.pr_prenotazioni where ospite_id = p_ospite and stato = 'cancellata'),
    'arrivate', (select count(*) from public.pr_prenotazioni where ospite_id = p_ospite and stato = 'arrivata'),
    'piatti', coalesce((select jsonb_agg(x) from (select jsonb_build_object('nome', r.nome, 'qta', sum(r.qta)) x
        from public.sv_righe r join public.pr_prenotazioni p on p.seduta_id = r.seduta_id where p.ospite_id = p_ospite and r.portata > 0
       group by r.nome order by sum(r.qta) desc, r.nome limit 8) q), '[]'::jsonb),
    'bevande', coalesce((select jsonb_agg(x) from (select jsonb_build_object('nome', r.nome, 'qta', sum(r.qta)) x
        from public.sv_righe r join public.pr_prenotazioni p on p.seduta_id = r.seduta_id where p.ospite_id = p_ospite and r.portata = 0
       group by r.nome order by sum(r.qta) desc, r.nome limit 5) q), '[]'::jsonb),
    'tavolo', (select t.num from public.pr_prenotazioni p join public.sv_tavoli t on t.id = p.tavolo_id where p.ospite_id = p_ospite and p.stato = 'arrivata' group by t.num order by count(*) desc, max(p.giorno) desc limit 1)
  );
$$;

-- cerca ovunque: nome o telefono, anche nei giorni passati
create or replace function public.pr_cerca(p_owner uuid, p_q text)
returns jsonb language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (
    select to_jsonb(p) x from public.pr_prenotazioni p
     where p.owner_id = p_owner and length(trim(coalesce(p_q, ''))) >= 2
       and (p.nome ilike '%' || replace(replace(trim(p_q), '%', ''), '_', '') || '%'
            or (length(regexp_replace(p_q, '\D', '', 'g')) >= 4 and regexp_replace(coalesce(p.telefono, ''), '\D', '', 'g') like '%' || regexp_replace(p_q, '\D', '', 'g') || '%'))
     order by abs(p.giorno - current_date), p.ora limit 40) q;
$$;

-- gli ospiti arrivano: si apre il tavolo nel Servizio (quello assegnato o quello scelto adesso)
create or replace function public.pr_arrivo(p_id uuid, p_tavolo uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p public.pr_prenotazioni; s public.sv_sedute; nt text;
begin
  select * into p from public.pr_prenotazioni where id = p_id for update;
  if p.id is null or not public.wl_can_read(p.owner_id) then raise exception 'Prenotazione non trovata'; end if;
  if p.stato = 'arrivata' and p.seduta_id is not null then raise exception 'Già arrivati'; end if;
  if coalesce(p_tavolo, p.tavolo_id) is null then raise exception 'Scegli il tavolo'; end if;
  nt := concat_ws(' · ', nullif(p.occasione, ''), nullif(p.note, ''), case when p.tipo = 'vip' then 'VIP' end);
  s := public.sv_apri(coalesce(p_tavolo, p.tavolo_id), p.coperti, p.nome, nullif(nt, ''), p.allergie);
  update public.pr_prenotazioni set stato = 'arrivata', arrivata_il = now(), seduta_id = s.id, tavolo_id = s.tavolo_id where id = p.id;
  return jsonb_build_object('seduta', to_jsonb(s), 'tavolo', s.tavolo_num);
end $$;
revoke all on function public.pr_stato(uuid, date, date), public.pr_arrivo(uuid, uuid), public.pr_ospite_storia(uuid), public.pr_cerca(uuid, text) from public;
grant execute on function public.pr_stato(uuid, date, date), public.pr_arrivo(uuid, uuid), public.pr_ospite_storia(uuid), public.pr_cerca(uuid, text) to authenticated;

-- il tavolo si chiude: la scheda ospite conta la visita e la spesa
create or replace function public.pr_visita() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.stato = 'chiuso' and old.stato <> 'chiuso' then
    update public.pr_ospiti o set visite = visite + 1, spesa = spesa + coalesce(new.totale, 0), ultima_visita = current_date
      from public.pr_prenotazioni p where p.seduta_id = new.id and o.id = p.ospite_id;
  end if;
  return new;
end $$;
drop trigger if exists pr_visita on public.sv_sedute;
create trigger pr_visita after update of stato on public.sv_sedute for each row execute function public.pr_visita();

-- demo (la chiama sala_demo_carica/togli del Servizio)
create or replace function public.pr_demo(p_owner uuid, p_togli boolean default false)
returns int language plpgsql security definer set search_path = public as $$
declare o1 uuid; o2 uuid; o3 uuid; d date := current_date; n int;
begin
  if not public.wl_is_admin(p_owner) then raise exception 'Solo maître e admin'; end if;
  delete from public.pr_prenotazioni where owner_id = p_owner and demo; delete from public.pr_ospiti where owner_id = p_owner and demo;
  if p_togli then return 0; end if;
  insert into public.pr_ospiti(owner_id, nome, telefono, allergie, preferenze, vip, visite, spesa, ultima_visita, demo) values (p_owner, 'Famiglia Esposito', '+39 333 111 2233', '{crostacei}', 'Tavolo vicino alla vetrata, acqua frizzante', false, 6, 1840, d - 40, true) returning id into o1;
  insert into public.pr_ospiti(owner_id, nome, telefono, email, preferenze, vip, visite, spesa, ultima_visita, demo) values (p_owner, 'Laura Conti', '+39 347 555 8899', 'laura@example.com', 'Ama i bianchi campani, niente coriandolo', true, 12, 4620, d - 9, true) returning id into o2;
  insert into public.pr_ospiti(owner_id, nome, telefono, allergie, vip, visite, spesa, demo) values (p_owner, 'Mr. & Mrs. Taylor', '+44 7700 900123', '{latte}', false, 1, 380, true) returning id into o3;
  insert into public.pr_prenotazioni(owner_id, giorno, ora, coperti, nome, telefono, ospite_id, tavolo_id, tipo, canale, occasione, allergie, note, demo) values
    (p_owner, d, '20:00', 2, 'Laura Conti', '+39 347 555 8899', o2, (select id from public.sv_tavoli where owner_id = p_owner and num = 'D4'), 'vip', 'telefono', null, '{}', 'Calice di benvenuto offerto', true),
    (p_owner, d, '20:30', 2, 'Mr. & Mrs. Taylor', '+44 7700 900123', o3, (select id from public.sv_tavoli where owner_id = p_owner and num = 'D11'), 'standard', 'concierge', 'Luna di miele', '{latte}', null, true),
    (p_owner, d, '21:00', 6, 'Romano', '+39 320 444 1212', null, (select id from public.sv_tavoli where owner_id = p_owner and num = 'D16'), 'standard', 'sito', 'Compleanno', '{}', 'Torta portata da loro', true),
    (p_owner, d, '21:15', 4, 'Greco', null, null, null, 'standard', 'telefono', null, '{glutine}', null, true),
    (p_owner, d, '21:30', 2, 'Marino', '+39 328 777 0001', null, null, 'standard', 'telefono', null, '{}', 'Se si libera un tavolo in terrazza', true),
    (p_owner, d + 1, '20:00', 4, 'Famiglia Esposito', '+39 333 111 2233', o1, (select id from public.sv_tavoli where owner_id = p_owner and num = 'D3'), 'standard', 'telefono', null, '{crostacei}', null, true),
    (p_owner, d + 1, '20:45', 8, 'Studio Ferrara', '+39 081 000 1122', null, (select id from public.sv_tavoli where owner_id = p_owner and num = 'D8'), 'evento', 'email', 'Cena aziendale', '{}', 'Menu degustazione per tutti', true);
  update public.pr_prenotazioni set stato = 'attesa' where owner_id = p_owner and demo and nome = 'Marino';
  select count(*) into n from public.pr_prenotazioni where owner_id = p_owner and demo;
  return n;
end $$;
revoke all on function public.pr_demo(uuid, boolean) from public;
grant execute on function public.pr_demo(uuid, boolean) to authenticated;

do $$ declare t text; begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['pr_prenotazioni','pr_ospiti'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

insert into public.sala_schema(file, versione) values ('prenotazioni', 2) on conflict (file) do update set versione = excluded.versione, at = now();
notify pgrst, 'reload schema';


-- ════════════ cantina/supabase/schema.sql ════════════
-- ═══════════════════════════════════════════════════════════════════
--  SALA PRO — modulo CANTINA E CARTA DEI VINI
--  Dopo servizio/supabase/schema.sql. Si può rieseguire.
--
--  ca_vini        le etichette: bottiglie in cantina, bottiglia aperta al calice, costi e prezzi
--  ca_movimenti   carichi, vendite, calici, rotture, omaggi, inventari
--  Collegamenti: i vini «in carta» e «al calice» compaiono nella carta del Servizio (sv_carta.vino_id);
--  una bottiglia o un calice in comanda scarica la cantina da solo, e torna se la riga si toglie.
-- ═══════════════════════════════════════════════════════════════════

create table if not exists public.ca_vini (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null references auth.users(id) on delete cascade,
  nome          text not null check (length(trim(nome)) between 1 and 100),
  produttore    text,
  denominazione text,
  tipologia     text not null default 'rosso' check (tipologia in ('bollicine','bianco','rosato','rosso','dolce','altro')),
  regione       text,
  annata        int check (annata is null or annata between 1900 and 2100),
  formato       text not null default '0,75 l',
  bottiglie     int not null default 0,
  calici_aperti int not null default 0 check (calici_aperti >= 0),
  calici_bottiglia int not null default 6 check (calici_bottiglia between 1 and 40),
  minimo        int,
  costo         numeric(10,2),
  prezzo        numeric(10,2),
  prezzo_calice numeric(10,2),
  in_carta      boolean not null default true,
  al_calice     boolean not null default false,
  posizione     text,
  note          text,
  demo          boolean not null default false,
  created_at    timestamptz not null default now()
);
create index if not exists ca_vini_owner on public.ca_vini(owner_id, tipologia, nome);
-- v2: fornitore e scorta ideale (per gli ordini), scheda di servizio, quando è stata aperta la bottiglia al calice
alter table public.ca_vini add column if not exists fornitore text;
alter table public.ca_vini add column if not exists obiettivo int check (obiettivo is null or obiettivo >= 0);
alter table public.ca_vini add column if not exists temperatura text;
alter table public.ca_vini add column if not exists bicchiere text;
alter table public.ca_vini add column if not exists decantare boolean not null default false;
alter table public.ca_vini add column if not exists racconto text;
alter table public.ca_vini add column if not exists aperta_il timestamptz;

create table if not exists public.ca_movimenti (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references auth.users(id) on delete cascade,
  vino_id    uuid not null references public.ca_vini(id) on delete cascade,
  at         timestamptz not null default now(),
  tipo       text not null check (tipo in ('carico','vendita','calice','rottura','omaggio','inventario')),
  bottiglie  int not null default 0,
  calici     int not null default 0,
  valore     numeric(10,2),
  riga_id    uuid,
  nota       text,
  by_user    uuid default auth.uid(),
  demo       boolean not null default false
);
create index if not exists ca_mov_vino on public.ca_movimenti(vino_id, at desc);
create index if not exists ca_mov_owner on public.ca_movimenti(owner_id, at desc);
create index if not exists ca_mov_riga on public.ca_movimenti(riga_id);
create index if not exists ca_mov_by on public.ca_movimenti(by_user);

-- la carta del Servizio sa quale vino vende
alter table public.sv_carta add column if not exists vino_id uuid references public.ca_vini(id) on delete cascade;
alter table public.sv_carta add column if not exists calice boolean not null default false;
create unique index if not exists sv_carta_vino on public.sv_carta(vino_id, calice) where vino_id is not null;

alter table public.ca_vini enable row level security;
alter table public.ca_movimenti enable row level security;
-- tutti vedono; etichette e prezzi: sommelier e sopra; i movimenti li registra chiunque serve (vendite), solo tramite ca_muovi
drop policy if exists v_sel on public.ca_vini; drop policy if exists v_all on public.ca_vini;
create policy v_sel on public.ca_vini for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy v_all on public.ca_vini for all to authenticated using ((owner_id = any ((select public.wl_sale(3))::uuid[]))) with check ((owner_id = any ((select public.wl_sale(3))::uuid[])));
drop policy if exists m_sel on public.ca_movimenti;
create policy m_sel on public.ca_movimenti for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
revoke all on public.ca_vini, public.ca_movimenti from anon;
grant select, insert, update, delete on public.ca_vini to authenticated;
grant select on public.ca_movimenti to authenticated;

-- un movimento di cantina. p_bottiglie e p_calici: quante ne escono (vendita, calice, rottura, omaggio) o entrano (carico);
-- per l'inventario p_bottiglie è il conto vero. Un calice apre una bottiglia nuova quando quella aperta è finita.
create or replace function public.ca_muovi(p_vino uuid, p_tipo text, p_bottiglie int default 0, p_calici int default 0, p_nota text default null, p_riga uuid default null, p_chk boolean default true)
returns public.ca_vini language plpgsql security definer set search_path = public as $$
declare v public.ca_vini; db int := 0; dc int := 0; k int; val numeric; apre boolean := false;
begin
  select * into v from public.ca_vini where id = p_vino for update;
  if v.id is null then raise exception 'Vino non trovato'; end if;
  if p_chk and not public.wl_can_read(v.owner_id) then raise exception 'Non fai parte di questa sala'; end if;
  if p_tipo in ('carico','inventario') and p_chk and not public.wl_can_edit(v.owner_id) then raise exception 'Carichi e inventari: sommelier, maître e admin'; end if;
  if p_tipo = 'carico' then db := greatest(coalesce(p_bottiglie, 0), 0);
  elsif p_tipo = 'inventario' then db := coalesce(p_bottiglie, v.bottiglie) - v.bottiglie; dc := coalesce(p_calici, v.calici_aperti) - v.calici_aperti;
  elsif p_tipo = 'calice' then
    k := greatest(coalesce(p_calici, 1), 1);
    while k > 0 loop
      if v.calici_aperti + dc = 0 then db := db - 1; dc := dc + v.calici_bottiglia; apre := true; end if;
      dc := dc - 1; k := k - 1;
    end loop;
  else db := -greatest(coalesce(p_bottiglie, 1), 0); dc := -least(greatest(coalesce(p_calici, 0), 0), v.calici_aperti);
  end if;
  val := round(coalesce(v.costo, 0) * (db + dc::numeric / v.calici_bottiglia), 2);
  if p_tipo = 'inventario' and v.calici_aperti = 0 and v.calici_aperti + dc > 0 then apre := true; end if;
  update public.ca_vini set bottiglie = bottiglie + db, calici_aperti = greatest(0, calici_aperti + dc) where id = v.id returning * into v;
  -- la bottiglia al calice: da quando è aperta (per non servire un vino stanco)
  if v.calici_aperti = 0 and v.aperta_il is not null then update public.ca_vini set aperta_il = null where id = v.id returning * into v;
  elsif v.calici_aperti > 0 and (apre or v.aperta_il is null) then update public.ca_vini set aperta_il = now() where id = v.id returning * into v; end if;
  insert into public.ca_movimenti(owner_id, vino_id, tipo, bottiglie, calici, valore, riga_id, nota, by_user)
  values (v.owner_id, v.id, p_tipo, db, dc, case when v.costo is null then null else val end, p_riga, nullif(trim(p_nota), ''), auth.uid());
  return v;
end $$;
revoke all on function public.ca_muovi(uuid, text, int, int, text, uuid, boolean) from public;
grant execute on function public.ca_muovi(uuid, text, int, int, text, uuid, boolean) to authenticated;

-- la carta dei vini entra nella carta del Servizio (e ne esce quando un vino non è più in carta)
create or replace function public.ca_sync_carta(p_owner uuid)
returns int language plpgsql security definer set search_path = public as $$
declare v record; n int := 0; cat text;
begin
  if not public.wl_can_edit(p_owner) then raise exception 'Solo sommelier, maître e admin'; end if;
  delete from public.sv_carta c using public.ca_vini w where c.vino_id = w.id and c.owner_id = p_owner and ((not c.calice and not w.in_carta) or (c.calice and not w.al_calice));
  for v in select * from public.ca_vini where owner_id = p_owner and (in_carta or al_calice) loop
    cat := (case v.tipologia when 'bollicine' then 'Bollicine' when 'bianco' then 'Vini bianchi' when 'rosato' then 'Vini rosati' when 'rosso' then 'Vini rossi' when 'dolce' then 'Vini dolci' else 'Altri vini' end);
    if v.in_carta then
      insert into public.sv_carta(owner_id, nome, categoria, portata, prezzo, allergeni, attivo, vino_id, calice, demo)
      values (p_owner, left(concat_ws(' ', v.nome, v.annata::text), 80), cat, 0, v.prezzo, '{solfiti}', v.bottiglie > 0, v.id, false, v.demo)
      on conflict (vino_id, calice) where vino_id is not null do update set nome = excluded.nome, categoria = excluded.categoria, prezzo = excluded.prezzo, attivo = excluded.attivo;
      n := n + 1;
    end if;
    if v.al_calice then
      insert into public.sv_carta(owner_id, nome, categoria, portata, prezzo, allergeni, attivo, vino_id, calice, demo)
      values (p_owner, left('Calice · ' || v.nome, 80), 'Vini al calice', 0, v.prezzo_calice, '{solfiti}', v.bottiglie > 0 or v.calici_aperti > 0, v.id, true, v.demo)
      on conflict (vino_id, calice) where vino_id is not null do update set nome = excluded.nome, prezzo = excluded.prezzo, attivo = excluded.attivo;
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke all on function public.ca_sync_carta(uuid) from public;
grant execute on function public.ca_sync_carta(uuid) to authenticated;

-- la comanda scarica la cantina; togliendo la riga la bottiglia torna
create or replace function public.ca_da_comanda() returns trigger language plpgsql security definer set search_path = public as $$
declare c public.sv_carta; m record;
begin
  if tg_op = 'INSERT' then
    if new.carta_id is null then return new; end if;
    select * into c from public.sv_carta where id = new.carta_id;
    if c.vino_id is null then return new; end if;
    if c.calice then perform public.ca_muovi(c.vino_id, 'calice', 0, new.qta, 'Tavolo ' || coalesce((select tavolo_num from public.sv_sedute where id = new.seduta_id), ''), new.id, false);
    else perform public.ca_muovi(c.vino_id, 'vendita', new.qta, 0, 'Tavolo ' || coalesce((select tavolo_num from public.sv_sedute where id = new.seduta_id), ''), new.id, false); end if;
    return new;
  end if;
  -- cancellazione: si annullano i movimenti di quella riga
  for m in select * from public.ca_movimenti where riga_id = old.id loop
    update public.ca_vini set bottiglie = bottiglie - m.bottiglie, calici_aperti = greatest(0, calici_aperti - m.calici) where id = m.vino_id;
    delete from public.ca_movimenti where id = m.id;
  end loop;
  return old;
end $$;
drop trigger if exists ca_da_comanda_ins on public.sv_righe;
drop trigger if exists ca_da_comanda_del on public.sv_righe;
create trigger ca_da_comanda_ins after insert on public.sv_righe for each row execute function public.ca_da_comanda();
create trigger ca_da_comanda_del after delete on public.sv_righe for each row execute function public.ca_da_comanda();

-- quando le bottiglie finiscono, il vino non si può più ordinare (e torna quando si ricarica)
create or replace function public.ca_disponibile() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.sv_carta set attivo = case when calice then new.bottiglie > 0 or new.calici_aperti > 0 else new.bottiglie > 0 end
   where vino_id = new.id and attivo is distinct from (case when calice then new.bottiglie > 0 or new.calici_aperti > 0 else new.bottiglie > 0 end);
  return new;
end $$;
drop trigger if exists ca_disponibile on public.ca_vini;
create trigger ca_disponibile after update of bottiglie, calici_aperti on public.ca_vini for each row execute function public.ca_disponibile();

create or replace function public.ca_stato(p_owner uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'vini', coalesce((select jsonb_agg(v order by v.tipologia, v.nome) from public.ca_vini v where v.owner_id = p_owner), '[]'::jsonb),
    'movimenti', coalesce((select jsonb_agg(m order by m.at desc) from (select * from public.ca_movimenti where owner_id = p_owner and at > now() - interval '60 days' order by at desc limit 400) m), '[]'::jsonb),
    -- rotazione: bottiglie (calici compresi) uscite negli ultimi 30 e 90 giorni, e l'ultima uscita
    'rotazione', coalesce((select jsonb_agg(x) from (select jsonb_build_object('vino_id', m.vino_id,
        'b30', round(sum(case when m.at > now() - interval '30 days' then -m.bottiglie - m.calici::numeric / v.calici_bottiglia else 0 end), 1),
        'b90', round(sum(-m.bottiglie - m.calici::numeric / v.calici_bottiglia), 1), 'ultima', max(m.at)) x
      from public.ca_movimenti m join public.ca_vini v on v.id = m.vino_id
      where m.owner_id = p_owner and m.tipo in ('vendita', 'calice') and m.at > now() - interval '90 days' group by m.vino_id) q), '[]'::jsonb)
  );
$$;
revoke all on function public.ca_stato(uuid) from public;
grant execute on function public.ca_stato(uuid) to authenticated;

create or replace function public.ca_demo(p_owner uuid, p_togli boolean default false)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.wl_is_admin(p_owner) then raise exception 'Solo maître e admin'; end if;
  delete from public.sv_carta where owner_id = p_owner and vino_id in (select id from public.ca_vini where owner_id = p_owner and demo);
  delete from public.ca_vini where owner_id = p_owner and demo;
  if p_togli then return 0; end if;
  -- i vini della carta demo del Servizio si sostituiscono con quelli della cantina
  delete from public.sv_carta where owner_id = p_owner and demo and categoria in ('Vini al calice','Vini in bottiglia');
  insert into public.ca_vini(owner_id, nome, produttore, denominazione, tipologia, regione, annata, bottiglie, calici_aperti, minimo, costo, prezzo, prezzo_calice, in_carta, al_calice, posizione, demo) values
    (p_owner, 'Franciacorta Satèn', 'Ca’ del Bosco', 'Franciacorta DOCG', 'bollicine', 'Lombardia', 2019, 9, 0, 6, 34, 85, null, true, false, 'Cella A1', true),
    (p_owner, 'Falanghina', 'Feudi di San Gregorio', 'Falanghina del Sannio DOC', 'bianco', 'Campania', 2023, 24, 3, 12, 9, 38, 9, true, true, 'Frigo calici', true),
    (p_owner, 'Fiano di Avellino', 'Ciro Picariello', 'Fiano di Avellino DOCG', 'bianco', 'Campania', 2022, 11, 0, 6, 16, 52, null, true, false, 'Cella B2', true),
    (p_owner, 'Furore Bianco Fiorduva', 'Marisa Cuomo', 'Costa d’Amalfi DOC', 'bianco', 'Campania', 2022, 4, 0, 6, 48, 140, null, true, false, 'Cella B1', true),
    (p_owner, 'Lacryma Christi Rosato', 'Mastroberardino', 'Vesuvio DOC', 'rosato', 'Campania', 2023, 7, 0, 4, 10, 36, 8, true, true, 'Frigo calici', true),
    (p_owner, 'Aglianico', 'Villa Matilde', 'Falerno del Massico DOC', 'rosso', 'Campania', 2020, 14, 5, 6, 11, 42, 10, true, true, 'Scaffale R2', true),
    (p_owner, 'Taurasi Radici', 'Mastroberardino', 'Taurasi DOCG', 'rosso', 'Campania', 2016, 6, 0, 4, 32, 98, null, true, false, 'Cella R1', true),
    (p_owner, 'Barolo Bricco Boschis', 'Cavallotto', 'Barolo DOCG', 'rosso', 'Piemonte', 2017, 2, 0, 3, 55, 150, null, true, false, 'Cella R3', true),
    (p_owner, 'Passito di Pantelleria Ben Ryé', 'Donnafugata', 'Passito di Pantelleria DOC', 'dolce', 'Sicilia', 2020, 5, 2, 3, 28, 75, 12, true, true, 'Frigo calici', true);
  update public.ca_vini set formato = '0,375 l', calici_bottiglia = 5 where owner_id = p_owner and demo and nome like 'Passito%';
  insert into public.ca_movimenti(owner_id, vino_id, at, tipo, bottiglie, calici, valore, nota, demo)
    select p_owner, id, now() - (g || ' days')::interval, case when g % 3 = 0 then 'calice' else 'vendita' end, case when g % 3 = 0 then 0 else -1 end, case when g % 3 = 0 then -2 else 0 end, -costo, 'Servizio', true
    from public.ca_vini, generate_series(1, 6) g where owner_id = p_owner and demo and tipologia in ('bianco','rosso');
  perform public.ca_sync_carta(p_owner);
  select count(*) into n from public.ca_vini where owner_id = p_owner and demo;
  return n;
end $$;
revoke all on function public.ca_demo(uuid, boolean) from public;
grant execute on function public.ca_demo(uuid, boolean) to authenticated;

do $$ declare t text; begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['ca_vini','ca_movimenti'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

insert into public.sala_schema(file, versione) values ('cantina', 2) on conflict (file) do update set versione = excluded.versione, at = now();
notify pgrst, 'reload schema';


-- ════════════ briefing/supabase/schema.sql ════════════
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
    'carta', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'categoria', c.categoria, 'attivo', c.attivo, 'portata', c.portata) order by c.portata, c.categoria, c.nome) from public.sv_carta c where c.owner_id = p_owner and c.portata > 0), '[]'::jsonb),
    'voci', coalesce((select jsonb_agg(v order by v.momento, v.ordine, v.created_at) from public.br_check_voci v where v.owner_id = p_owner), '[]'::jsonb),
    'fatti', coalesce((select jsonb_agg(f) from public.br_check_fatti f where f.owner_id = p_owner and f.giorno = p_giorno), '[]'::jsonb),
    'dotazione', coalesce((select jsonb_agg(d order by d.categoria, d.nome) from public.br_dotazione d where d.owner_id = p_owner), '[]'::jsonb),
    'persone', coalesce((select jsonb_agg(x) from public.brigata_people(p_owner) x), '[]'::jsonb),
    'ranghi', coalesce((select jsonb_agg(jsonb_build_object('user_id', r.user_id, 'rango', r.rango)) from public.sala_ranghi r where r.owner_id = p_owner and r.rango is not null), '[]'::jsonb),
    'tavoli', coalesce((select jsonb_agg(jsonb_build_object('num', t.num, 'rango', t.rango, 'posti', t.posti)) from public.sv_tavoli t where t.owner_id = p_owner), '[]'::jsonb),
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
  if p_togli then return 0; end if;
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

insert into public.sala_schema(file, versione) values ('briefing', 2) on conflict (file) do update set versione = excluded.versione, at = now();
notify pgrst, 'reload schema';


-- ════════════ supabase/eventi.sql ════════════
-- ═══════════════════════════════════════════════════════════════════
--  SALA PRO — EVENTI TRA MODULI
--  Dopo i moduli (servizio, prenotazioni, cantina, briefing). Si può rieseguire.
--
--  Ogni cosa importante che succede in sala diventa un evento in sala_eventi, scritto dal database
--  (trigger), non dall'app: così vale per tutti i telefoni, anche se chi agisce perde la rete subito dopo.
--  I moduli si parlano attraverso gli eventi senza dipendere l'uno dall'altro: se un modulo non c'è,
--  i suoi trigger semplicemente non esistono.
--    · avvisi in tempo reale su tutti i telefoni (core/avvisi.js): conto chiesto, tavolo che aspetta, vino finito…
--    · il diario della serata nella home
-- ═══════════════════════════════════════════════════════════════════

create table if not exists public.sala_eventi (
  id        bigint generated always as identity primary key,
  owner_id  uuid not null references auth.users(id) on delete cascade,
  at        timestamptz not null default now(),
  modulo    text not null,
  tipo      text not null,
  livello   text not null default 'info' check (livello in ('info','avviso','urgente')),
  titolo    text not null,
  testo     text,
  tavolo    text,
  rif       uuid,
  by_user   uuid default auth.uid(),
  dati      jsonb not null default '{}'::jsonb
);
create index if not exists sala_eventi_owner on public.sala_eventi(owner_id, at desc);
create index if not exists sala_eventi_by on public.sala_eventi(by_user);

alter table public.sala_eventi enable row level security;
drop policy if exists e_sel on public.sala_eventi;
create policy e_sel on public.sala_eventi for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
revoke all on public.sala_eventi from anon;
grant select on public.sala_eventi to authenticated;

-- scrive un evento (solo dai trigger e dalle funzioni del database) e tiene la tabella leggera: 45 giorni
create or replace function public.sala_evento(p_owner uuid, p_modulo text, p_tipo text, p_livello text, p_titolo text, p_testo text default null, p_tavolo text default null, p_rif uuid default null, p_dati jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.sala_eventi(owner_id, modulo, tipo, livello, titolo, testo, tavolo, rif, dati) values (p_owner, p_modulo, p_tipo, p_livello, left(p_titolo, 140), left(p_testo, 400), p_tavolo, p_rif, coalesce(p_dati, '{}'::jsonb));
  if random() < 0.02 then delete from public.sala_eventi where owner_id = p_owner and at < now() - interval '45 days'; end if;
end $$;
revoke all on function public.sala_evento(uuid, text, text, text, text, text, text, uuid, jsonb) from public, anon, authenticated;

-- ── Servizio: tavoli aperti, marce, conti, chiusure ──
create or replace function public.ev_sedute() returns trigger language plpgsql security definer set search_path = public as $$
declare tot numeric;
begin
  if new.demo and tg_op = 'INSERT' then return new; end if;   -- i dati demo appena caricati non fanno rumore; quello che ci fai dopo sì
  if tg_op = 'INSERT' then
    perform public.sala_evento(new.owner_id, 'servizio', 'aperto', 'info', 'Tavolo ' || coalesce(new.tavolo_num, '?') || ' aperto', new.coperti || ' coperti' || coalesce(' · ' || new.nome, '') || case when array_length(new.allergie, 1) > 0 then ' · allergie: ' || array_to_string(new.allergie, ', ') else '' end, new.tavolo_num, new.id);
    return new;
  end if;
  if new.portata_marcia > old.portata_marcia then
    perform public.sala_evento(new.owner_id, 'servizio', 'marcia', 'info', 'Tavolo ' || coalesce(new.tavolo_num, '?') || ': marcia la ' || new.portata_marcia || 'ª', null, new.tavolo_num, new.id, jsonb_build_object('portata', new.portata_marcia));
  end if;
  if new.stato = 'conto' and old.stato <> 'conto' then
    perform public.sala_evento(new.owner_id, 'servizio', 'conto', 'avviso', 'Tavolo ' || coalesce(new.tavolo_num, '?') || ' chiede il conto', '€ ' || to_char(coalesce(new.totale, 0), 'FM999G990D00'), new.tavolo_num, new.id, jsonb_build_object('totale', new.totale));
  elsif new.stato = 'chiuso' and old.stato <> 'chiuso' then
    perform public.sala_evento(new.owner_id, 'servizio', 'chiuso', 'info', 'Tavolo ' || coalesce(new.tavolo_num, '?') || ' chiuso', '€ ' || to_char(coalesce(new.totale, 0), 'FM999G990D00') || ' · ' || new.coperti || ' coperti · ' || greatest(1, round(extract(epoch from (now() - new.aperta_il)) / 60)) || ' minuti', new.tavolo_num, new.id, jsonb_build_object('totale', new.totale, 'coperti', new.coperti));
  end if;
  if new.tavolo_id is distinct from old.tavolo_id and new.stato <> 'chiuso' then
    perform public.sala_evento(new.owner_id, 'servizio', 'spostato', 'info', 'Tavolo ' || coalesce(old.tavolo_num, '?') || ' spostato sul ' || coalesce(new.tavolo_num, '?'), coalesce(new.nome, null), new.tavolo_num, new.id);
  end if;
  return new;
end $$;
drop trigger if exists ev_sedute on public.sv_sedute;
create trigger ev_sedute after insert or update on public.sv_sedute for each row execute function public.ev_sedute();

-- ── Prenotazioni: nuove (per oggi e i prossimi giorni), arrivi, no show, cancellazioni ──
do $$ begin
  if to_regclass('public.pr_prenotazioni') is null then return; end if;
  execute $f$
  create or replace function public.ev_prenotazioni() returns trigger language plpgsql security definer set search_path = public as $b$
  declare quando text;
  begin
    if new.demo and tg_op = 'INSERT' then return new; end if;   -- i dati demo appena caricati non fanno rumore; quello che ci fai dopo sì
    quando := case when new.giorno = current_date then 'oggi' when new.giorno = current_date + 1 then 'domani' else to_char(new.giorno, 'DD/MM') end || ' alle ' || to_char(new.ora, 'HH24:MI');
    if tg_op = 'INSERT' then
      if new.giorno >= current_date and coalesce(new.canale, '') <> 'Walk-in' then
        perform public.sala_evento(new.owner_id, 'prenotazioni', case when new.stato = 'attesa' then 'attesa' else 'nuova' end, case when new.giorno = current_date then 'avviso' else 'info' end,
          case when new.stato = 'attesa' then 'In lista d’attesa: ' else 'Nuova prenotazione: ' end || new.nome || ', ' || new.coperti, quando || case when new.tipo = 'vip' then ' · VIP' else '' end || case when array_length(new.allergie, 1) > 0 then ' · allergie: ' || array_to_string(new.allergie, ', ') else '' end, null, new.id);
      end if;
      return new;
    end if;
    if new.stato is distinct from old.stato then
      if new.stato = 'arrivata' then perform public.sala_evento(new.owner_id, 'prenotazioni', 'arrivo', 'info', new.nome || ' è arrivato', new.coperti || ' coperti', (select num from public.sv_tavoli where id = new.tavolo_id), new.id);
      elsif new.stato = 'no_show' then perform public.sala_evento(new.owner_id, 'prenotazioni', 'no_show', 'info', 'No show: ' || new.nome, quando, null, new.id);
      elsif new.stato = 'cancellata' then perform public.sala_evento(new.owner_id, 'prenotazioni', 'cancellata', case when new.giorno = current_date then 'avviso' else 'info' end, 'Cancellata: ' || new.nome || ', ' || new.coperti, quando, null, new.id);
      end if;
    end if;
    return new;
  end $b$;
  $f$;
  drop trigger if exists ev_prenotazioni on public.pr_prenotazioni;
  create trigger ev_prenotazioni after insert or update on public.pr_prenotazioni for each row execute function public.ev_prenotazioni();
end $$;

-- ── Cantina: scorta minima superata, vino finito ──
do $$ begin
  if to_regclass('public.ca_vini') is null then return; end if;
  execute $f$
  create or replace function public.ev_cantina() returns trigger language plpgsql security definer set search_path = public as $b$
  begin
    if new.demo and tg_op = 'INSERT' then return new; end if;   -- i dati demo appena caricati non fanno rumore; quello che ci fai dopo sì
    if new.bottiglie <= 0 and old.bottiglie > 0 and new.calici_aperti = 0 then
      perform public.sala_evento(new.owner_id, 'cantina', 'finito', 'avviso', 'Finito: ' || new.nome || coalesce(' ' || new.annata, ''), 'Non si può più ordinare dalla carta', null, new.id);
    elsif new.minimo is not null and new.bottiglie <= new.minimo and old.bottiglie > new.minimo then
      perform public.sala_evento(new.owner_id, 'cantina', 'scorta', 'info', 'Sotto scorta: ' || new.nome || coalesce(' ' || new.annata, ''), new.bottiglie || ' bottiglie (minimo ' || new.minimo || ')', null, new.id);
    end if;
    return new;
  end $b$;
  $f$;
  drop trigger if exists ev_cantina on public.ca_vini;
  create trigger ev_cantina after update of bottiglie on public.ca_vini for each row execute function public.ev_cantina();
end $$;

-- ── Briefing pubblicato ──
do $$ begin
  if to_regclass('public.br_briefing') is null then return; end if;
  execute $f$
  create or replace function public.ev_briefing() returns trigger language plpgsql security definer set search_path = public as $b$
  begin
    if new.demo and tg_op = 'INSERT' then return new; end if;   -- i dati demo appena caricati non fanno rumore; quello che ci fai dopo sì
    if tg_op = 'UPDATE' and new.updated_at = old.updated_at then return new; end if;   -- solo «letto»
    perform public.sala_evento(new.owner_id, 'briefing', 'briefing', 'avviso', 'Briefing ' || case when new.servizio = 'pranzo' then 'del pranzo' else 'della cena' end || ' pubblicato',
      case when array_length(new.esauriti, 1) > 0 then array_length(new.esauriti, 1) || ' esauriti tolti dalla carta' else coalesce(left(new.obiettivo, 120), 'Leggilo prima del servizio') end, null, null, jsonb_build_object('giorno', new.giorno, 'servizio', new.servizio));
    return new;
  end $b$;
  $f$;
  drop trigger if exists ev_briefing on public.br_briefing;
  create trigger ev_briefing after insert or update on public.br_briefing for each row execute function public.ev_briefing();
end $$;

-- il diario: gli ultimi eventi della sala
create or replace function public.sala_diario(p_owner uuid, p_limite int default 40)
returns setof public.sala_eventi language sql stable security invoker set search_path = public as $$
  select * from public.sala_eventi where owner_id = p_owner order by at desc limit least(greatest(p_limite, 1), 200);
$$;
revoke all on function public.sala_diario(uuid, int) from public;
grant execute on function public.sala_diario(uuid, int) to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'sala_eventi') then
    alter publication supabase_realtime add table public.sala_eventi;
  end if;
end $$;

insert into public.sala_schema(file, versione) values ('eventi', 1) on conflict (file) do update set versione = excluded.versione, at = now();
notify pgrst, 'reload schema';


-- ════════════ supabase/giornata.sql ════════════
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
             || jsonb_build_object('tra_uscite', (
                  with u as (select r.seduta_id, r.portata, min(r.marcia_il) m from public.sv_righe r join public._sala_sedute(p_owner, p_giorno) x on x.id = r.seduta_id
                              where r.portata > 0 and r.marcia_il is not null group by 1, 2),
                       d as (select extract(epoch from (m - lag(m) over (partition by seduta_id order by portata))) / 60 v from u)
                  select round(avg(v)) from d where v > 1 and v < 120));
  select coalesce(jsonb_agg(x order by x->>'servizio' desc), '[]'::jsonb) into serv from (
    select jsonb_build_object('servizio', servizio, 'tavoli', count(*), 'coperti', sum(coperti), 'incasso', sum(totale)) x from public._sala_sedute(p_owner, p_giorno) group by servizio) q;
  -- venduto: piatti, bevande e vini dei tavoli chiusi
  select coalesce(jsonb_agg(x order by (x->>'qta')::int desc, x->>'nome'), '[]'::jsonb) into ven from (
    select jsonb_build_object('nome', r.nome, 'categoria', coalesce(c.categoria, 'Fuori carta'), 'portata', min(r.portata), 'qta', sum(r.qta), 'importo', sum(r.qta * coalesce(r.prezzo, 0))) x
      from public.sv_righe r join public._sala_sedute(p_owner, p_giorno) s on s.id = r.seduta_id left join public.sv_carta c on c.id = r.carta_id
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
  se as (select s.*, (select coalesce(sum(r.qta * coalesce(r.prezzo, 0)), 0) from public.sv_righe r where r.seduta_id = s.id) aperto from public.sv_sedute s where s.owner_id = p_owner and s.stato <> 'chiuso')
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

insert into public.sala_schema(file, versione) values ('giornata', 3) on conflict (file) do update set versione = excluded.versione, at = now();
notify pgrst, 'reload schema';


-- ════════════ supabase/recap.sql ════════════
-- ═══════════════════════════════════════════════════════════════════
--  SALA PRO — FOGLIO DI RECAP (fine servizio)
--  Dopo i moduli e la chiusura. Si può rieseguire.
--
--  A fine servizio la sala fotografa il foglio scritto a mano, lo scontrino di chiusura (Z) e il POS,
--  oppure scrive due righe: l'AI (api/assist.js, modo «recap») li legge, chi è in sala controlla e conferma.
--  Poi ogni modulo prende la sua parte, in un colpo solo e annullabile:
--    · Cantina       bottiglie e calici venduti fuori dall'app → scaricati (movimenti «vendita»/«calice»)
--    · Prenotazioni  no show segnati; prenotazioni prese a voce inserite
--    · Briefing      rotture tolte dalla dotazione
--    · Servizio      piatti esauriti tolti dalla carta
--    · Giornata      cassa (incasso, contanti, POS, coperti) e venduto dal foglio, accanto ai numeri dell'app
--  sala_recap_applica(owner, giorno, dati, chiave)   la chiave (dal telefono) evita il doppio invio
--  sala_recap_annulla(id)                            rimette tutto com'era
-- ═══════════════════════════════════════════════════════════════════

create table if not exists public.sala_recap (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references auth.users(id) on delete cascade,
  giorno       date not null,
  chiave       text not null check (length(chiave) between 8 and 80),
  dati         jsonb not null default '{}'::jsonb,
  effetti      jsonb not null default '[]'::jsonb,
  annullato_il timestamptz,
  by_user      uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  unique (owner_id, chiave)
);
create index if not exists sala_recap_giorno on public.sala_recap(owner_id, giorno);
alter table public.sala_recap enable row level security;
drop policy if exists rc_sel on public.sala_recap;
create policy rc_sel on public.sala_recap for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
revoke all on public.sala_recap from anon;
revoke insert, update, delete on public.sala_recap from authenticated;
grant select on public.sala_recap to authenticated;

create or replace function public.sala_recap_applica(p_owner uuid, p_giorno date, p_dati jsonb, p_chiave text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.sala_recap; e jsonb; eff jsonb := '[]'::jsonb; mid uuid; n int; vid uuid; x uuid; pre text; q int;
begin
  if not public.wl_can_lead(p_owner) then raise exception 'Il recap lo conferma chi guida la sala (chef de rang, sommelier, maître, admin)'; end if;
  if p_dati is null or jsonb_typeof(p_dati) <> 'object' then raise exception 'Recap vuoto'; end if;
  select * into r from public.sala_recap where owner_id = p_owner and chiave = p_chiave;
  if r.id is not null and r.annullato_il is null then return jsonb_build_object('id', r.id, 'gia', true, 'effetti', jsonb_array_length(r.effetti)); end if;
  if r.id is not null then delete from public.sala_recap where id = r.id; end if;
  p_giorno := coalesce(p_giorno, public.sala_oggi());

  -- Cantina: bottiglie e calici
  if to_regclass('public.ca_vini') is not null then
    for e in select * from jsonb_array_elements(coalesce(p_dati->'vini', '[]'::jsonb)) loop
      vid := nullif(e->>'vino_id', '')::uuid;
      if vid is null or not exists (select 1 from public.ca_vini where id = vid and owner_id = p_owner) then continue; end if;
      q := greatest(coalesce((e->>'bottiglie')::int, 0), 0);
      if q > 0 then
        perform public.ca_muovi(vid, 'vendita', q, 0, 'Dal foglio di recap', null, false);
        select m.id into mid from public.ca_movimenti m where m.vino_id = vid and not exists (select 1 from jsonb_array_elements(eff) z where z->>'id' = m.id::text) order by m.at desc, m.ctid desc limit 1;
        eff := eff || jsonb_build_object('t', 'mov', 'id', mid);
      end if;
      q := greatest(coalesce((e->>'calici')::int, 0), 0);
      if q > 0 then
        perform public.ca_muovi(vid, 'calice', 0, q, 'Dal foglio di recap', null, false);
        select m.id into mid from public.ca_movimenti m where m.vino_id = vid and not exists (select 1 from jsonb_array_elements(eff) z where z->>'id' = m.id::text) order by m.at desc, m.ctid desc limit 1;
        eff := eff || jsonb_build_object('t', 'mov', 'id', mid);
      end if;
    end loop;
  end if;

  -- Prenotazioni: no show e prenotazioni prese a voce
  if to_regclass('public.pr_prenotazioni') is not null then
    for e in select * from jsonb_array_elements(coalesce(p_dati->'no_show', '[]'::jsonb)) loop
      x := nullif(coalesce(e->>'id', e #>> '{}'), '')::uuid;
      select stato into pre from public.pr_prenotazioni where id = x and owner_id = p_owner for update;
      if pre in ('confermata', 'attesa') then
        update public.pr_prenotazioni set stato = 'no_show' where id = x;
        eff := eff || jsonb_build_object('t', 'pren_stato', 'id', x, 'prima', pre);
      end if;
    end loop;
    for e in select * from jsonb_array_elements(coalesce(p_dati->'prenotazioni', '[]'::jsonb)) loop
      if length(trim(coalesce(e->>'nome', ''))) = 0 then continue; end if;
      insert into public.pr_prenotazioni(owner_id, giorno, ora, coperti, nome, telefono, note, canale, stato)
      values (p_owner, coalesce(nullif(e->>'giorno', '')::date, p_giorno + 1), coalesce(nullif(e->>'ora', '')::time, '20:00'),
              least(200, greatest(1, coalesce(nullif(e->>'coperti', '')::int, 2))), left(trim(e->>'nome'), 80), nullif(trim(e->>'telefono'), ''),
              nullif(trim(e->>'note'), ''), 'Telefono', 'confermata')
      returning id into x;
      eff := eff || jsonb_build_object('t', 'pren_nuova', 'id', x);
    end loop;
  end if;

  -- Briefing: rotture tolte dalla dotazione
  if to_regclass('public.br_dotazione') is not null then
    for e in select * from jsonb_array_elements(coalesce(p_dati->'rotture', '[]'::jsonb)) loop
      x := nullif(e->>'dotazione_id', '')::uuid; q := greatest(coalesce((e->>'qta')::int, 0), 0);
      if x is null or q = 0 then continue; end if;
      select quantita into n from public.br_dotazione where id = x and owner_id = p_owner for update;
      if n is not null then
        update public.br_dotazione set quantita = greatest(0, n - q) where id = x;
        mid := null;
        if to_regclass('public.br_dot_mov') is not null and least(q, n) > 0 then
          execute 'insert into public.br_dot_mov(owner_id, dotazione_id, delta, motivo) values ($1, $2, $3, ''rottura'') returning id' into mid using p_owner, x, -least(q, n);
        end if;
        eff := eff || jsonb_build_object('t', 'dot', 'id', x, 'q', least(q, n), 'mov', mid);
      end if;
    end loop;
  end if;

  -- Servizio: esauriti tolti dalla carta
  for e in select * from jsonb_array_elements(coalesce(p_dati->'esauriti', '[]'::jsonb)) loop
    x := nullif(coalesce(e->>'id', e #>> '{}'), '')::uuid;
    update public.sv_carta set attivo = false where id = x and owner_id = p_owner and attivo;
    if found then eff := eff || jsonb_build_object('t', 'carta', 'id', x); end if;
  end loop;

  insert into public.sala_recap(owner_id, giorno, chiave, dati, effetti) values (p_owner, p_giorno, p_chiave, p_dati, eff) returning * into r;
  if to_regprocedure('public.sala_evento(uuid,text,text,text,text,text,text,uuid,jsonb)') is not null then
    perform public.sala_evento(p_owner, 'giornata', 'recap', 'info', 'Foglio di recap applicato',
      concat_ws(' · ', case when (p_dati #>> '{cassa,incasso}') is not null then '€ ' || (p_dati #>> '{cassa,incasso}') end,
                       case when (p_dati #>> '{cassa,coperti}') is not null then (p_dati #>> '{cassa,coperti}') || ' coperti' end,
                       jsonb_array_length(eff) || ' modifiche'), null, r.id, '{}'::jsonb);
  end if;
  return jsonb_build_object('id', r.id, 'gia', false, 'effetti', jsonb_array_length(eff));
end $$;

-- annulla un recap: ogni modifica torna com'era (i movimenti di cantina si tolgono, le giacenze tornano)
create or replace function public.sala_recap_annulla(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.sala_recap; e jsonb; m record; n int := 0;
begin
  select * into r from public.sala_recap where id = p_id for update;
  if r.id is null or not public.wl_can_lead(r.owner_id) then raise exception 'Recap non trovato'; end if;
  if r.annullato_il is not null then return jsonb_build_object('id', r.id, 'annullati', 0); end if;
  for e in select * from jsonb_array_elements(r.effetti) loop
    if e->>'t' = 'mov' and to_regclass('public.ca_movimenti') is not null then
      select * into m from public.ca_movimenti where id = (e->>'id')::uuid;
      if m.id is not null then
        update public.ca_vini set bottiglie = bottiglie - m.bottiglie, calici_aperti = greatest(0, calici_aperti - m.calici) where id = m.vino_id;
        delete from public.ca_movimenti where id = m.id; n := n + 1;
      end if;
    elsif e->>'t' = 'pren_stato' then
      update public.pr_prenotazioni set stato = coalesce(e->>'prima', 'confermata') where id = (e->>'id')::uuid and stato = 'no_show'; n := n + 1;
    elsif e->>'t' = 'pren_nuova' then
      delete from public.pr_prenotazioni where id = (e->>'id')::uuid and seduta_id is null and stato = 'confermata'; n := n + 1;
    elsif e->>'t' = 'dot' then
      update public.br_dotazione set quantita = quantita + (e->>'q')::int where id = (e->>'id')::uuid; n := n + 1;
      if e->>'mov' is not null and to_regclass('public.br_dot_mov') is not null then execute 'delete from public.br_dot_mov where id = $1' using (e->>'mov')::uuid; end if;
    elsif e->>'t' = 'carta' then
      update public.sv_carta set attivo = true where id = (e->>'id')::uuid; n := n + 1;
    end if;
  end loop;
  update public.sala_recap set annullato_il = now() where id = r.id;
  return jsonb_build_object('id', r.id, 'annullati', n);
end $$;

-- i recap di un giorno (per la Giornata)
create or replace function public.sala_recap_giorno(p_owner uuid, p_giorno date default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when public.wl_can_read(p_owner) then coalesce((select jsonb_agg(jsonb_build_object('id', id, 'at', created_at, 'dati', dati, 'effetti', jsonb_array_length(effetti), 'annullato', annullato_il is not null) order by created_at desc)
    from public.sala_recap where owner_id = p_owner and giorno = coalesce(p_giorno, public.sala_oggi())), '[]'::jsonb) else '[]'::jsonb end;
$$;

revoke all on function public.sala_recap_applica(uuid, date, jsonb, text), public.sala_recap_annulla(uuid), public.sala_recap_giorno(uuid, date) from public, anon;
grant execute on function public.sala_recap_applica(uuid, date, jsonb, text), public.sala_recap_annulla(uuid), public.sala_recap_giorno(uuid, date) to authenticated;

insert into public.sala_schema(file, versione) values ('recap', 1) on conflict (file) do update set versione = excluded.versione, at = now();


-- ════════════ supabase/prestazioni.sql ════════════
-- ═══════════════════════════════════════════════════════════════════
--  SALA PRO — INTEGRITÀ, VELOCITÀ E SALUTE DEL DATABASE
--  SEMPRE PER ULTIMO (supabase/tutto.sql lo mette già in fondo). Si può rieseguire.
--
--  · integrità: un dato non può puntare a un dato di un altro locale (tavolo, zona, carta, ospite, vino…),
--    anche se qualcuno scrivesse direttamente al database con un id preso altrove
--  · velocità: indici sulle ricerche di ogni giorno
--  · salute: sala_salute() dice all'app quali SQL sono installati e in che versione
-- ═══════════════════════════════════════════════════════════════════

-- ─── STESSO LOCALE ────────────────────────────────────────────────
-- uso: trigger … execute function sala_stesso_locale('colonna', 'tabella_collegata')
create or replace function public.sala_stesso_locale() returns trigger language plpgsql security definer set search_path = public as $$
declare col text := tg_argv[0]; tab text := tg_argv[1]; ref uuid; o uuid;
begin
  execute format('select ($1).%I', col) into ref using new;
  if ref is null then return new; end if;
  execute format('select owner_id from public.%I where id = $1', tab) into o using ref;
  if o is distinct from new.owner_id then raise exception 'Collegamento non valido: % appartiene a un altro locale', col using errcode = '23503'; end if;
  return new;
end $$;

do $$
declare r record;
begin
  for r in select * from (values
      ('sv_tavoli', 'zona_id', 'sv_zone'), ('sv_sedute', 'tavolo_id', 'sv_tavoli'), ('sv_righe', 'carta_id', 'sv_carta'),
      ('pr_prenotazioni', 'tavolo_id', 'sv_tavoli'), ('pr_prenotazioni', 'ospite_id', 'pr_ospiti'), ('pr_prenotazioni', 'seduta_id', 'sv_sedute'),
      ('ca_movimenti', 'vino_id', 'ca_vini'), ('sv_carta', 'vino_id', 'ca_vini'), ('br_check_fatti', 'voce_id', 'br_check_voci')
    ) v(t, c, rt)
  loop
    if to_regclass('public.' || r.t) is null or to_regclass('public.' || r.rt) is null then continue; end if;
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = r.t and column_name = r.c) then continue; end if;
    execute format('drop trigger if exists %I on public.%I', 'sl_' || r.c, r.t);
    execute format('create trigger %I before insert or update of %I, owner_id on public.%I for each row execute function public.sala_stesso_locale(%L, %L)', 'sl_' || r.c, r.c, r.t, r.c, r.rt);
  end loop;
end $$;

-- ─── VELOCITÀ ─────────────────────────────────────────────────────
-- le comande ancora aperte (tutto il Servizio le legge a ogni aggiornamento)
create index if not exists sv_sedute_aperte on public.sv_sedute(owner_id) where stato <> 'chiuso';
create index if not exists sv_righe_attesa on public.sv_righe(seduta_id) where stato <> 'servito';
do $$ begin
  if to_regclass('public.pr_prenotazioni') is not null then
    create index if not exists pr_pren_confermate on public.pr_prenotazioni(owner_id, giorno, ora) where stato = 'confermata';
  end if;
end $$;

-- ─── SALUTE ───────────────────────────────────────────────────────
create or replace function public.sala_salute()
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object('versioni', coalesce((select jsonb_object_agg(file, versione) from public.sala_schema), '{}'::jsonb), 'at', now());
$$;
revoke all on function public.sala_salute() from public;
grant execute on function public.sala_salute() to authenticated;

insert into public.sala_schema(file, versione) values ('prestazioni', 1) on conflict (file) do update set versione = excluded.versione, at = now();
notify pgrst, 'reload schema';

-- ═══ Fine: se vedi questa riga hai copiato tutto ═══
