-- ═══ SALA PRO — TUTTO IL DATABASE ═══
-- FILE GENERATO da scripts/sql.mjs: incollalo intero in Supabase → SQL Editor → Run. Si può rilanciare.
-- Contiene, in ordine: supabase/core.sql, servizio/supabase/schema.sql, prenotazioni/supabase/schema.sql, cantina/supabase/schema.sql, briefing/supabase/schema.sql, bar/supabase/schema.sql, ospitalita/supabase/schema.sql, supabase/eventi.sql, supabase/giornata.sql, supabase/recap.sql, supabase/prestazioni.sql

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

-- v3: coperto automatico, pezzi contati, percorsi (menu degustazione), omaggi con motivo
alter table public.sv_carta add column if not exists coperto  boolean not null default false;
alter table public.sv_carta add column if not exists rimasti  int check (rimasti is null or rimasti between 0 and 9999);
alter table public.sv_carta add column if not exists percorso jsonb check (percorso is null or jsonb_typeof(percorso) = 'array');
alter table public.sv_righe add column if not exists omaggio  text check (omaggio is null or length(omaggio) between 1 and 80);
create unique index if not exists sv_carta_coperto on public.sv_carta(owner_id) where coperto;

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
              || jsonb_build_object('durate', (
                 select jsonb_object_agg(k, m) from (
                   select case when coperti <= 2 then '2' when coperti <= 4 then '4' else '6' end k, round(avg(extract(epoch from (chiusa_il - aperta_il)) / 60)) m
                     from public.sv_sedute where owner_id = p_owner and stato = 'chiuso' and chiusa_il > now() - interval '60 days'
                      and chiusa_il - aperta_il between interval '20 minutes' and interval '5 hours' group by 1 having count(*) >= 3) q))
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
  select coalesce(sum(qta * coalesce(prezzo, 0)) filter (where omaggio is null), 0) into tot from public.sv_righe where seduta_id = s.id;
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
-- ─── v3: COPERTO, PEZZI CONTATI, OMAGGI ─────────────────────────────
-- il coperto: la voce della carta segnata «coperto» entra da sola all'apertura (una riga, quanti i coperti, già servita)
-- e segue i coperti se cambiano. Si può togliere a mano dal tavolo (bambini, ospiti della casa).
create or replace function public.sv_coperto_sync(p_seduta uuid) returns void language plpgsql security definer set search_path = public as $$
declare s public.sv_sedute; v_c uuid; v_first uuid;
begin
  select * into s from public.sv_sedute where id = p_seduta;
  if s.id is null or s.stato = 'chiuso' then return; end if;
  select id into v_c from public.sv_carta where owner_id = s.owner_id and coperto limit 1;
  if v_c is null then return; end if;
  select id into v_first from public.sv_righe where seduta_id = s.id and carta_id = v_c order by created_at, id limit 1;
  if v_first is null then return; end if;
  delete from public.sv_righe where seduta_id = s.id and carta_id = v_c and id <> v_first;
  update public.sv_righe set qta = least(99, s.coperti) where id = v_first and qta <> least(99, s.coperti);
end $$;
create or replace function public.sv_coperto_trg() returns trigger language plpgsql security definer set search_path = public as $$
declare c public.sv_carta;
begin
  if tg_op = 'INSERT' then
    select * into c from public.sv_carta where owner_id = new.owner_id and coperto and attivo limit 1;
    if c.id is not null and new.stato <> 'chiuso' then
      insert into public.sv_righe(owner_id, seduta_id, carta_id, nome, qta, prezzo, portata, stato, marcia_il, servito_il, created_by, demo)
      values (new.owner_id, new.id, c.id, c.nome, least(99, new.coperti), c.prezzo, 0, 'servito', now(), now(), new.aperta_da, new.demo);
    end if;
  elsif new.coperti is distinct from old.coperti then
    perform public.sv_coperto_sync(new.id);
  end if;
  return null;
end $$;
drop trigger if exists sv_coperto on public.sv_sedute;
create trigger sv_coperto after insert or update of coperti on public.sv_sedute for each row execute function public.sv_coperto_trg();

-- pezzi contati: «ne restano 6». Ogni comanda li scala, a zero la voce non si ordina più; tolta la riga, il pezzo torna.
create or replace function public.sv_rimasti_trg() returns trigger language plpgsql security definer set search_path = public as $$
declare d int; v_c uuid;
begin
  if tg_op = 'INSERT' then
    v_c := new.carta_id; d := new.qta;
  elsif tg_op = 'DELETE' then
    v_c := old.carta_id; d := -old.qta;
  else
    if new.carta_id is distinct from old.carta_id or new.qta = old.qta then return null; end if;
    v_c := new.carta_id; d := new.qta - old.qta;
  end if;
  if v_c is null then return null; end if;
  update public.sv_carta set rimasti = greatest(rimasti - d, 0),
         attivo = case when rimasti - d <= 0 then false when rimasti = 0 and d < 0 then true else attivo end
   where id = v_c and rimasti is not null;
  return null;
end $$;
drop trigger if exists sv_rimasti on public.sv_righe;
create trigger sv_rimasti after insert or delete or update of qta on public.sv_righe for each row execute function public.sv_rimasti_trg();

-- omaggio: la riga resta in comanda (la cucina la fa) ma non va sul conto. Con il motivo; p_motivo null la rimette a pagamento.
create or replace function public.sv_omaggio(p_riga uuid, p_motivo text)
returns public.sv_righe language plpgsql security definer set search_path = public as $$
declare r public.sv_righe; s public.sv_sedute;
begin
  select * into r from public.sv_righe where id = p_riga for update;
  if r.id is null or not public.wl_can_read(r.owner_id) then raise exception 'Riga non trovata'; end if;
  if not public.wl_can_lead(r.owner_id) then raise exception 'Offrire un piatto spetta a chef de rang, sommelier o maître'; end if;
  select * into s from public.sv_sedute where id = r.seduta_id for update;
  if s.stato = 'chiuso' then raise exception 'Il tavolo è già chiuso'; end if;
  update public.sv_righe set omaggio = case when p_motivo is null then null else coalesce(nullif(left(trim(p_motivo), 80), ''), 'Offerto') end
   where id = r.id returning * into r;
  if s.stato = 'conto' then
    update public.sv_sedute set totale = round((select coalesce(sum(qta * coalesce(prezzo, 0)) filter (where omaggio is null), 0) from public.sv_righe where seduta_id = s.id), 2) where id = s.id;
  end if;
  return r;
end $$;
revoke all on function public.sv_coperto_sync(uuid), public.sv_omaggio(uuid, text) from public;
grant execute on function public.sv_omaggio(uuid, text) to authenticated;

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
  perform public.sv_coperto_sync(a.id);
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

insert into public.sala_schema(file, versione) values ('servizio', 3) on conflict (file) do update set versione = excluded.versione, at = now();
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
    'ospiti', coalesce((select jsonb_agg(to_jsonb(o) || jsonb_build_object('no_show', (select count(*) from public.pr_prenotazioni x where x.ospite_id = o.id and x.stato = 'no_show')) order by o.nome) from public.pr_ospiti o where o.owner_id = p_owner), '[]'::jsonb),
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
         and not exists (select 1 from public.sv_carta c where c.id = r.carta_id and c.coperto)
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

-- v3: unire due schede dello stesso ospite (doppioni): prenotazioni, soggiorni, visite e spesa passano a quella che resta
create or replace function public.pr_unisci_ospiti(p_tieni uuid, p_togli uuid)
returns public.pr_ospiti language plpgsql security definer set search_path = public as $$
declare a public.pr_ospiti; b public.pr_ospiti;
begin
  if p_tieni = p_togli then raise exception 'Scegli due schede diverse'; end if;
  select * into a from public.pr_ospiti where id = p_tieni for update;
  select * into b from public.pr_ospiti where id = p_togli for update;
  if a.id is null or b.id is null or a.owner_id <> b.owner_id or not public.wl_can_read(a.owner_id) then raise exception 'Scheda non trovata'; end if;
  if not public.wl_can_lead(a.owner_id) then raise exception 'Unire le schede spetta a chef de rang e maître'; end if;
  update public.pr_prenotazioni set ospite_id = a.id where ospite_id = b.id;
  if to_regclass('public.os_soggiorni') is not null then
    execute 'update public.os_soggiorni set ospite_id = $1 where ospite_id = $2' using a.id, b.id;
  end if;
  update public.pr_ospiti set
    telefono = coalesce(a.telefono, b.telefono), email = coalesce(a.email, b.email), compleanno = coalesce(a.compleanno, b.compleanno),
    allergie = (select coalesce(array_agg(distinct x), '{}') from unnest(a.allergie || b.allergie) x),
    tag = (select coalesce(array_agg(distinct x), '{}') from unnest(coalesce(a.tag, '{}') || coalesce(b.tag, '{}')) x),
    preferenze = nullif(concat_ws(' · ', a.preferenze, case when b.preferenze is distinct from a.preferenze then b.preferenze end), ''),
    note = nullif(concat_ws(' · ', a.note, case when b.note is distinct from a.note then b.note end), ''),
    vip = a.vip or b.vip, visite = a.visite + b.visite, spesa = a.spesa + b.spesa,
    ultima_visita = greatest(a.ultima_visita, b.ultima_visita)
   where id = a.id returning * into a;
  delete from public.pr_ospiti where id = b.id;
  return a;
end $$;
revoke all on function public.pr_unisci_ospiti(uuid, uuid) from public;
grant execute on function public.pr_unisci_ospiti(uuid, uuid) to authenticated;

insert into public.sala_schema(file, versione) values ('prenotazioni', 3) on conflict (file) do update set versione = excluded.versione, at = now();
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

-- v3: vitigno, finestra di beva, storia dei costi (movimento «costo»), ordini in arrivo
alter table public.ca_vini add column if not exists vitigno text check (vitigno is null or length(vitigno) <= 120);
alter table public.ca_vini add column if not exists bere_entro int check (bere_entro is null or bere_entro between 1900 and 2200);
alter table public.ca_movimenti add column if not exists costo_prima numeric(10,2);
alter table public.ca_movimenti add column if not exists costo_dopo numeric(10,2);
alter table public.ca_movimenti drop constraint if exists ca_movimenti_tipo_check;
alter table public.ca_movimenti add constraint ca_movimenti_tipo_check check (tipo in ('carico','vendita','calice','rottura','omaggio','inventario','costo'));
create table if not exists public.ca_ordini (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users(id) on delete cascade,
  fornitore   text,
  righe       jsonb not null default '[]'::jsonb check (jsonb_typeof(righe) = 'array'),   -- [{vino_id, nome, qta}]
  stato       text not null default 'inviato' check (stato in ('inviato','ricevuto','annullato')),
  nota        text,
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid(),
  ricevuto_il timestamptz,
  demo        boolean not null default false
);
create index if not exists ca_ordini_owner on public.ca_ordini(owner_id, stato, created_at desc);
create index if not exists ca_ordini_by on public.ca_ordini(created_by);
alter table public.ca_ordini enable row level security;
drop policy if exists o_sel on public.ca_ordini; drop policy if exists o_all on public.ca_ordini;
create policy o_sel on public.ca_ordini for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy o_all on public.ca_ordini for all to authenticated using ((owner_id = any ((select public.wl_sale(3))::uuid[]))) with check ((owner_id = any ((select public.wl_sale(3))::uuid[])));
revoke all on public.ca_ordini from anon;
grant select, insert, update, delete on public.ca_ordini to authenticated;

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

-- v3: ogni cambio di costo resta nella storia (movimento «costo», con la nota: «fattura del…», «listino 2027»)
create or replace function public.ca_costo_storia() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.costo is distinct from old.costo and old.costo is not null and new.costo is not null then
    insert into public.ca_movimenti(owner_id, vino_id, tipo, bottiglie, calici, nota, costo_prima, costo_dopo, by_user)
    values (new.owner_id, new.id, 'costo', 0, 0, nullif(current_setting('ca.nota', true), ''), old.costo, new.costo, auth.uid());
  end if;
  return null;
end $$;
drop trigger if exists ca_costo_storia on public.ca_vini;
create trigger ca_costo_storia after update of costo on public.ca_vini for each row execute function public.ca_costo_storia();
create or replace function public.ca_costo(p_vino uuid, p_costo numeric, p_nota text default null)
returns public.ca_vini language plpgsql security definer set search_path = public as $$
declare v public.ca_vini;
begin
  select * into v from public.ca_vini where id = p_vino;
  if v.id is null or not public.wl_can_edit(v.owner_id) then raise exception 'I costi li cambiano sommelier, maître e admin'; end if;
  perform set_config('ca.nota', coalesce(left(trim(p_nota), 120), ''), true);
  update public.ca_vini set costo = round(p_costo, 2) where id = v.id returning * into v;
  perform set_config('ca.nota', '', true);
  return v;
end $$;
-- l'ordine arrivato: si caricano le bottiglie davvero arrivate (e i costi nuovi, se ci sono) in un colpo
create or replace function public.ca_ricevi(p_ordine uuid, p_righe jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare o public.ca_ordini; e jsonb; n int := 0; v_q int; v_v uuid;
begin
  select * into o from public.ca_ordini where id = p_ordine for update;
  if o.id is null or not public.wl_can_edit(o.owner_id) then raise exception 'Gli ordini li ricevono sommelier, maître e admin'; end if;
  if o.stato <> 'inviato' then raise exception 'Ordine già chiuso'; end if;
  for e in select * from jsonb_array_elements(coalesce(p_righe, '[]'::jsonb)) loop
    v_v := nullif(e->>'vino_id', '')::uuid; v_q := coalesce(nullif(e->>'qta', '')::int, 0);
    if v_v is null or not exists (select 1 from public.ca_vini where id = v_v and owner_id = o.owner_id) then continue; end if;
    if nullif(e->>'costo', '') is not null then perform public.ca_costo(v_v, (e->>'costo')::numeric, 'Ordine ' || coalesce(o.fornitore, '')); end if;
    if v_q > 0 then perform public.ca_muovi(v_v, 'carico', v_q, 0, 'Ordine ' || coalesce(o.fornitore, '') || ' arrivato'); n := n + v_q; end if;
  end loop;
  update public.ca_ordini set stato = 'ricevuto', ricevuto_il = now(), righe = coalesce(p_righe, righe) where id = o.id;
  return n;
end $$;
revoke all on function public.ca_costo(uuid, numeric, text), public.ca_ricevi(uuid, jsonb) from public;
grant execute on function public.ca_costo(uuid, numeric, text), public.ca_ricevi(uuid, jsonb) to authenticated;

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
      where m.owner_id = p_owner and m.tipo in ('vendita', 'calice') and m.at > now() - interval '90 days' group by m.vino_id) q), '[]'::jsonb),
    -- v3: i cambi di costo di un anno, gli ordini in arrivo e le impostazioni (ricarico che si vuole tenere)
    'costi', coalesce((select jsonb_agg(m order by m.at desc) from (select id, vino_id, at, costo_prima, costo_dopo, nota from public.ca_movimenti where owner_id = p_owner and tipo = 'costo' and at > now() - interval '365 days' order by at desc limit 300) m), '[]'::jsonb),
    'ordini', coalesce((select jsonb_agg(o order by o.created_at desc) from public.ca_ordini o where o.owner_id = p_owner and (o.stato = 'inviato' or o.created_at > now() - interval '30 days')), '[]'::jsonb),
    'impostazioni', coalesce((select m.settings from public.sala_moduli m where m.owner_id = p_owner and m.module_id = 'cantina'), '{}'::jsonb)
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
  delete from public.ca_ordini where owner_id = p_owner and demo;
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
  -- v3: vitigni, finestra di beva, un costo salito, un ordine in arrivo
  update public.ca_vini x set vitigno = d.vt, bere_entro = d.be from (values ('Franciacorta Satèn','Chardonnay',2027),('Falanghina','Falanghina',2026),('Fiano di Avellino','Fiano',2030),
      ('Furore Bianco Fiorduva','Fenile, Ginestra, Ripoli',2029),('Lacryma Christi Rosato','Piedirosso, Aglianico',2025),('Aglianico','Aglianico',2028),('Taurasi Radici','Aglianico',2034),
      ('Barolo Bricco Boschis','Nebbiolo',2037),('Passito di Pantelleria Ben Ryé','Zibibbo',2040)) d(n, vt, be) where x.owner_id = p_owner and x.demo and x.nome = d.n;
  insert into public.ca_movimenti(owner_id, vino_id, at, tipo, nota, costo_prima, costo_dopo, demo)
    select p_owner, id, now() - interval '20 days', 'costo', 'Listino Marisa Cuomo 2027', 44, 48, true from public.ca_vini where owner_id = p_owner and demo and nome = 'Furore Bianco Fiorduva';
  insert into public.ca_ordini(owner_id, fornitore, righe, created_at, demo)
    select p_owner, 'Enoteca della Costiera', jsonb_agg(jsonb_build_object('vino_id', id, 'nome', nome || coalesce(' ' || annata, ''), 'qta', case when nome like 'Furore%' then 6 else 12 end)), now() - interval '2 days', true
      from public.ca_vini where owner_id = p_owner and demo and nome in ('Furore Bianco Fiorduva', 'Falanghina');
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
    foreach t in array array['ca_vini','ca_movimenti','ca_ordini'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

insert into public.sala_schema(file, versione) values ('cantina', 3) on conflict (file) do update set versione = excluded.versione, at = now();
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


-- ════════════ bar/supabase/schema.sql ════════════
-- ═══════════════════════════════════════════════════════════════════
--  SALA PRO — modulo BAR
--  Dopo cantina/supabase/schema.sql. Si può rieseguire.
--
--  ba_bottiglie  distillati, liquori, vermouth, birre, bibite: bottiglie piene e livello di quella aperta
--  ba_drink      la drink list con le ricette (dosi in cl), metodo, bicchiere, guarnizione, prezzo
--  ba_movimenti  carichi, vendite (anche dalle comande e dal room dining), rotture, omaggi, uso interno, conte, cambi di costo
--  ba_bicchieri  bicchieri e attrezzi del bar, con rotture e conte (ba_bic_mov)
--  Collegamenti: drink e bottiglie «in carta» vanno nella carta del Servizio (sv_carta.bar_drink_id / bar_bott_id);
--  un drink in comanda scarica le sue dosi dalle bottiglie (e tornano se la riga si toglie);
--  quando una bottiglia finisce, i drink che la usano non si possono più ordinare.
-- ═══════════════════════════════════════════════════════════════════

-- chi cura il bar: barman, sommelier, maître, admin e il titolare
create or replace function public.ba_sale()
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(o), '{}') from (
    select auth.uid() as o where auth.uid() is not null
    union
    select b.owner_id from public.brigata b where b.member_id = auth.uid() and b.status = 'active' and b.role in ('admin','maitre','sommelier','barman')
  ) s;
$$;
create or replace function public.ba_puo(p_owner uuid)
returns boolean language sql stable as $$ select coalesce(public.wl_role(p_owner) in ('owner','admin','maitre','sommelier','barman'), false); $$;

create table if not exists public.ba_bottiglie (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users(id) on delete cascade,
  nome        text not null check (length(trim(nome)) between 1 and 80),
  marca       text,
  categoria   text not null default 'altro' check (categoria in ('gin','vodka','rum','whisky','tequila','brandy','amaro','liquore','vermouth','aperitivo','vino','birra','bibita','sciroppo','altro')),
  misura      text not null default 'cl' check (misura in ('cl','pz')),      -- cl: si versa a dosi; pz: si conta a pezzi (birre, toniche)
  formato     numeric(6,1) not null default 70 check (formato > 0 and formato <= 600),
  piene       int not null default 0,
  aperta      numeric(5,3) not null default 0 check (aperta >= 0 and aperta < 1),   -- quanto resta della bottiglia aperta (0,6 = 60%)
  dose        numeric(4,1) not null default 4 check (dose > 0 and dose <= 50),
  minimo      int,
  obiettivo   int check (obiettivo is null or obiettivo >= 0),
  costo       numeric(10,2),
  prezzo      numeric(10,2) check (prezzo is null or prezzo >= 0),          -- liscio (una dose) o al pezzo
  in_carta    boolean not null default false,
  fornitore   text,
  posizione   text,
  note        text,
  demo        boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists ba_bott_owner on public.ba_bottiglie(owner_id, categoria, nome);

create table if not exists public.ba_drink (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users(id) on delete cascade,
  nome        text not null check (length(trim(nome)) between 1 and 80),
  categoria   text not null default 'Cocktail' check (length(trim(categoria)) between 1 and 40),
  prezzo      numeric(10,2) check (prezzo is null or prezzo >= 0),
  -- [{ "b": id bottiglia (o null), "nome": "Gin", "cl": 4, "pz": null, "costo": null (per gli ingredienti senza bottiglia) }]
  ingredienti jsonb not null default '[]'::jsonb check (jsonb_typeof(ingredienti) = 'array'),
  metodo      text check (metodo is null or metodo in ('shake','stir','build','blend','throw','muddle')),
  bicchiere   text,
  ghiaccio    text,
  guarnizione text,
  racconto    text,
  allergeni   text[] not null default '{}',
  in_carta    boolean not null default true,
  ordine      int not null default 0,
  demo        boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists ba_drink_owner on public.ba_drink(owner_id, categoria, ordine);

create table if not exists public.ba_movimenti (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users(id) on delete cascade,
  bottiglia_id uuid not null references public.ba_bottiglie(id) on delete cascade,
  at          timestamptz not null default now(),
  tipo        text not null check (tipo in ('carico','vendita','rottura','omaggio','uso','inventario')),
  delta       numeric(9,3) not null default 0,     -- bottiglie (o pezzi) entrate (+) o uscite (−) davvero
  cl          numeric(8,1),                        -- centilitri versati (vendite, omaggi, uso)
  valore      numeric(10,2),
  riga_id     uuid,                                -- la riga di comanda o l'ordine in camera che l'ha fatto
  drink       text,
  nota        text,
  by_user     uuid default auth.uid(),
  demo        boolean not null default false
);
-- v2: la storia dei costi (ogni volta che il costo di una bottiglia cambia: da una fattura, da un listino o a mano)
alter table public.ba_movimenti add column if not exists costo_prima numeric(10,2);
alter table public.ba_movimenti add column if not exists costo_dopo numeric(10,2);
alter table public.ba_movimenti drop constraint if exists ba_movimenti_tipo_check;
alter table public.ba_movimenti add constraint ba_movimenti_tipo_check check (tipo in ('carico','vendita','rottura','omaggio','uso','inventario','costo'));
-- v3: gradazione, da quando è aperta, preparazioni della casa (sciroppi, cordial: ricetta, resa e giorni di tenuta)
alter table public.ba_bottiglie add column if not exists abv numeric(4,1) check (abv is null or abv between 0 and 100);
alter table public.ba_bottiglie add column if not exists aperta_il timestamptz;
alter table public.ba_bottiglie add column if not exists ricetta jsonb check (ricetta is null or jsonb_typeof(ricetta) = 'object');   -- {"ingredienti":[{b,nome,cl,costo}], "resa": cl, "giorni": n}
alter table public.ba_bottiglie drop constraint if exists ba_bottiglie_categoria_check;
alter table public.ba_bottiglie add constraint ba_bottiglie_categoria_check check (categoria in ('gin','vodka','rum','whisky','tequila','brandy','amaro','liquore','vermouth','aperitivo','vino','birra','bibita','sciroppo','preparazione','altro'));
create or replace function public.ba_aperta_il() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.aperta > 0 and new.aperta_il is null then new.aperta_il := now(); end if;
  elsif new.aperta = 0 then new.aperta_il := null;
  elsif old.aperta = 0 or (new.piene < old.piene and new.aperta > old.aperta) then new.aperta_il := now();   -- se n'è aperta una nuova (non quando si annulla una vendita)
  end if;
  return new;
end $$;
drop trigger if exists ba_aperta_il on public.ba_bottiglie;
create trigger ba_aperta_il before insert or update of aperta, piene on public.ba_bottiglie for each row execute function public.ba_aperta_il();
create index if not exists ba_mov_bott on public.ba_movimenti(bottiglia_id, at desc);
create index if not exists ba_mov_owner on public.ba_movimenti(owner_id, at desc);
create index if not exists ba_mov_riga on public.ba_movimenti(riga_id);
create index if not exists ba_mov_by on public.ba_movimenti(by_user);

create table if not exists public.ba_bicchieri (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users(id) on delete cascade,
  nome        text not null check (length(trim(nome)) between 1 and 60),
  tipo        text not null default 'altro' check (tipo in ('tumbler','highball','coppa','martini','calice','flute','tiki','shot','mug','brocca','attrezzo','altro')),
  quantita    int not null default 0 check (quantita >= 0),
  minimo      int,
  costo       numeric(10,2),
  posizione   text,
  note        text,
  contato_il  timestamptz,
  demo        boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists ba_bic_owner on public.ba_bicchieri(owner_id, tipo, nome);

create table if not exists public.ba_bic_mov (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references auth.users(id) on delete cascade,
  bicchiere_id uuid not null references public.ba_bicchieri(id) on delete cascade,
  at           timestamptz not null default now(),
  delta        int not null,
  motivo       text not null check (motivo in ('rottura','perso','carico','conta')),
  costo        numeric(10,2),
  nota         text,
  by_user      uuid default auth.uid(),
  demo         boolean not null default false
);
create index if not exists ba_bicmov_bic on public.ba_bic_mov(bicchiere_id, at desc);
create index if not exists ba_bicmov_owner on public.ba_bic_mov(owner_id, at desc);
create index if not exists ba_bicmov_by on public.ba_bic_mov(by_user);

-- la carta del Servizio sa quale drink o bottiglia vende
alter table public.sv_carta add column if not exists bar_drink_id uuid references public.ba_drink(id) on delete cascade;
alter table public.sv_carta add column if not exists bar_bott_id uuid references public.ba_bottiglie(id) on delete cascade;
create unique index if not exists sv_carta_bar_drink on public.sv_carta(bar_drink_id) where bar_drink_id is not null;
create unique index if not exists sv_carta_bar_bott on public.sv_carta(bar_bott_id) where bar_bott_id is not null;

alter table public.ba_bottiglie enable row level security;
alter table public.ba_drink enable row level security;
alter table public.ba_movimenti enable row level security;
alter table public.ba_bicchieri enable row level security;
alter table public.ba_bic_mov enable row level security;
-- tutti vedono; bottiglie, drink e bicchieri li cura chi sta al bar; i movimenti si scrivono solo con le funzioni
drop policy if exists b_sel on public.ba_bottiglie; drop policy if exists b_all on public.ba_bottiglie;
create policy b_sel on public.ba_bottiglie for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy b_all on public.ba_bottiglie for all to authenticated using ((owner_id = any ((select public.ba_sale())::uuid[]))) with check ((owner_id = any ((select public.ba_sale())::uuid[])));
drop policy if exists d_sel on public.ba_drink; drop policy if exists d_all on public.ba_drink;
create policy d_sel on public.ba_drink for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy d_all on public.ba_drink for all to authenticated using ((owner_id = any ((select public.ba_sale())::uuid[]))) with check ((owner_id = any ((select public.ba_sale())::uuid[])));
drop policy if exists g_sel on public.ba_bicchieri; drop policy if exists g_all on public.ba_bicchieri;
create policy g_sel on public.ba_bicchieri for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy g_all on public.ba_bicchieri for all to authenticated using ((owner_id = any ((select public.ba_sale())::uuid[]))) with check ((owner_id = any ((select public.ba_sale())::uuid[])));
drop policy if exists m_sel on public.ba_movimenti;
create policy m_sel on public.ba_movimenti for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
drop policy if exists bm_sel on public.ba_bic_mov;
create policy bm_sel on public.ba_bic_mov for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
revoke all on public.ba_bottiglie, public.ba_drink, public.ba_movimenti, public.ba_bicchieri, public.ba_bic_mov from anon;
grant select, insert, update, delete on public.ba_bottiglie, public.ba_drink, public.ba_bicchieri to authenticated;
grant select on public.ba_movimenti, public.ba_bic_mov to authenticated;

-- un movimento di bar. Escono (vendita, omaggio, uso, rottura): p_cl centilitri per le bottiglie a dose, oppure p_qta bottiglie o pezzi;
-- entrano (carico): p_qta bottiglie; conta (inventario): p_qta bottiglie piene e p_aperta il livello di quella aperta (0–0,9).
-- Le bottiglie si aprono da sole: quando quella aperta finisce, la dose successiva apre una piena.
create or replace function public.ba_muovi(p_bott uuid, p_tipo text, p_qta numeric default 0, p_cl numeric default 0, p_nota text default null, p_riga uuid default null, p_drink text default null, p_chk boolean default true, p_aperta numeric default null)
returns public.ba_bottiglie language plpgsql security definer set search_path = public as $$
declare b public.ba_bottiglie; tot numeric; d numeric; nuovo numeric; v_cl numeric;
begin
  select * into b from public.ba_bottiglie where id = p_bott for update;
  if b.id is null then raise exception 'Bottiglia non trovata'; end if;
  if p_chk and not public.wl_can_read(b.owner_id) then raise exception 'Non fai parte di questa sala'; end if;
  if p_tipo not in ('carico','vendita','rottura','omaggio','uso','inventario') then raise exception 'Movimento non valido'; end if;
  if p_tipo in ('carico','inventario') and p_chk and not public.ba_puo(b.owner_id) then raise exception 'Carichi e conte del bar: barman, sommelier, maître e admin'; end if;
  tot := b.piene + b.aperta;
  if p_tipo = 'carico' then d := greatest(coalesce(p_qta, 0), 0);
  elsif p_tipo = 'inventario' then
    d := greatest(coalesce(p_qta, b.piene), 0) + case when b.misura = 'pz' then 0 else least(greatest(coalesce(p_aperta, b.aperta), 0), 0.99) end - tot;
  else
    if b.misura = 'cl' and coalesce(p_cl, 0) > 0 then v_cl := p_cl; d := -(p_cl / b.formato);
    elsif coalesce(p_qta, 0) > 0 then d := -p_qta; v_cl := case when b.misura = 'cl' then p_qta * b.formato end;
    elsif b.misura = 'cl' then v_cl := b.dose; d := -(b.dose / b.formato);
    else d := -1; end if;
  end if;
  nuovo := round(greatest(tot + d, 0), 3);
  if b.misura = 'pz' then nuovo := round(nuovo); end if;
  update public.ba_bottiglie set piene = floor(nuovo)::int, aperta = nuovo - floor(nuovo) where id = b.id returning * into b;
  insert into public.ba_movimenti(owner_id, bottiglia_id, tipo, delta, cl, valore, riga_id, drink, nota, by_user)
  values (b.owner_id, b.id, p_tipo, round(nuovo - tot, 3), round(v_cl, 1), case when b.costo is null then null else round(b.costo * case when p_tipo in ('carico','inventario') then nuovo - tot else d end, 2) end,
          p_riga, nullif(trim(p_drink), ''), nullif(trim(p_nota), ''), auth.uid());
  return b;
end $$;
revoke all on function public.ba_muovi(uuid, text, numeric, numeric, text, uuid, text, boolean, numeric) from public;
grant execute on function public.ba_muovi(uuid, text, numeric, numeric, text, uuid, text, boolean, numeric) to authenticated;

-- il costo cambia: resta nella storia (prima e dopo), così si vede quanto sono saliti i costi e quali drink toccano
create or replace function public.ba_costo_storia() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.ba_movimenti(owner_id, bottiglia_id, tipo, delta, costo_prima, costo_dopo, nota, by_user)
  values (new.owner_id, new.id, 'costo', 0, old.costo, new.costo, null, auth.uid());
  return new;
end $$;
drop trigger if exists ba_costo_storia on public.ba_bottiglie;
create trigger ba_costo_storia after update of costo on public.ba_bottiglie for each row
  when (old.costo is distinct from new.costo and old.costo is not null and new.costo is not null) execute function public.ba_costo_storia();

-- costo nuovo da una fattura o da un listino, con il riferimento del documento nella storia
create or replace function public.ba_costo(p_bott uuid, p_costo numeric, p_nota text default null)
returns public.ba_bottiglie language plpgsql security definer set search_path = public as $$
declare b public.ba_bottiglie;
begin
  select * into b from public.ba_bottiglie where id = p_bott;
  if b.id is null or not public.ba_puo(b.owner_id) then raise exception 'Costi del bar: barman, sommelier, maître e admin'; end if;
  if p_costo is null or p_costo < 0 then raise exception 'Costo non valido'; end if;
  update public.ba_bottiglie set costo = round(p_costo, 2) where id = b.id returning * into b;
  update public.ba_movimenti set nota = nullif(trim(p_nota), '') where id = (select id from public.ba_movimenti where bottiglia_id = b.id and tipo = 'costo' order by at desc limit 1) and at > now() - interval '5 seconds';
  return b;
end $$;
revoke all on function public.ba_costo(uuid, numeric, text) from public;
grant execute on function public.ba_costo(uuid, numeric, text) to authenticated;

-- annulla i movimenti fatti da una riga di comanda (o da un ordine in camera): le dosi tornano nelle bottiglie
create or replace function public.ba_annulla(p_riga uuid)
returns int language plpgsql security definer set search_path = public as $$
declare m record; n int := 0; nuovo numeric;
begin
  if p_riga is null then return 0; end if;
  for m in select * from public.ba_movimenti where riga_id = p_riga loop
    select round(greatest(piene + aperta - m.delta, 0), 3) into nuovo from public.ba_bottiglie where id = m.bottiglia_id for update;
    update public.ba_bottiglie set piene = floor(nuovo)::int, aperta = nuovo - floor(nuovo) where id = m.bottiglia_id;
    delete from public.ba_movimenti where id = m.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.ba_annulla(uuid) from public, anon, authenticated;

-- scarica dal bar quello che una voce della carta usa (drink: le sue dosi; bottiglia: una dose o un pezzo)
create or replace function public.ba_da_carta(p_carta uuid, p_qta int, p_riga uuid, p_nota text)
returns int language plpgsql security definer set search_path = public as $$
declare c public.sv_carta; d public.ba_drink; b public.ba_bottiglie; x jsonb; n int := 0;
begin
  select * into c from public.sv_carta where id = p_carta;
  if c.id is null or (c.bar_drink_id is null and c.bar_bott_id is null) then return 0; end if;
  if c.bar_drink_id is not null then
    select * into d from public.ba_drink where id = c.bar_drink_id;
    if d.id is null then return 0; end if;
    for x in select * from jsonb_array_elements(d.ingredienti) loop
      select * into b from public.ba_bottiglie where id = public.wl_path_owner(x->>'b') and owner_id = c.owner_id;
      if b.id is null then continue; end if;
      if b.misura = 'pz' then perform public.ba_muovi(b.id, 'vendita', coalesce(nullif(x->>'pz', '')::numeric, 1) * p_qta, 0, p_nota, p_riga, d.nome, false);
      else perform public.ba_muovi(b.id, 'vendita', 0, coalesce(nullif(x->>'cl', '')::numeric, b.dose) * p_qta, p_nota, p_riga, d.nome, false); end if;
      n := n + 1;
    end loop;
  else
    select * into b from public.ba_bottiglie where id = c.bar_bott_id;
    if b.id is null then return 0; end if;
    if b.misura = 'pz' then perform public.ba_muovi(b.id, 'vendita', p_qta, 0, p_nota, p_riga, b.nome, false);
    else perform public.ba_muovi(b.id, 'vendita', 0, b.dose * p_qta, p_nota, p_riga, b.nome, false); end if;
    n := 1;
  end if;
  return n;
end $$;
revoke all on function public.ba_da_carta(uuid, int, uuid, text) from public, anon, authenticated;

-- la comanda scarica il bar; togliendo la riga le dosi tornano
create or replace function public.ba_da_comanda() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.ba_da_carta(new.carta_id, new.qta, new.id, 'Tavolo ' || coalesce((select tavolo_num from public.sv_sedute where id = new.seduta_id), ''));
    return new;
  end if;
  perform public.ba_annulla(old.id);
  return old;
end $$;
drop trigger if exists ba_da_comanda_ins on public.sv_righe;
drop trigger if exists ba_da_comanda_del on public.sv_righe;
create trigger ba_da_comanda_ins after insert on public.sv_righe for each row when (new.carta_id is not null) execute function public.ba_da_comanda();
create trigger ba_da_comanda_del after delete on public.sv_righe for each row execute function public.ba_da_comanda();

-- un drink si può fare se nessuna delle sue bottiglie è finita
create or replace function public.ba_drink_ok(p_drink uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select not exists (
    select 1 from public.ba_drink d cross join lateral jsonb_array_elements(d.ingredienti) x
    join public.ba_bottiglie b on b.id = public.wl_path_owner(x->>'b')
    where d.id = p_drink and b.piene + b.aperta <= 0);
$$;
revoke all on function public.ba_drink_ok(uuid) from public, anon;
grant execute on function public.ba_drink_ok(uuid) to authenticated;

-- quando una bottiglia finisce (o torna), la carta del Servizio si aggiorna: la bottiglia e i drink che la usano
create or replace function public.ba_disponibile() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.sv_carta set attivo = new.piene + new.aperta > 0 where bar_bott_id = new.id and attivo is distinct from (new.piene + new.aperta > 0);
  update public.sv_carta c set attivo = public.ba_drink_ok(c.bar_drink_id)
   where c.owner_id = new.owner_id and c.bar_drink_id in (select d.id from public.ba_drink d where d.owner_id = new.owner_id and d.ingredienti @> jsonb_build_array(jsonb_build_object('b', new.id::text)));
  return new;
end $$;
drop trigger if exists ba_disponibile on public.ba_bottiglie;
create trigger ba_disponibile after update of piene, aperta on public.ba_bottiglie for each row
  when ((old.piene + old.aperta > 0) is distinct from (new.piene + new.aperta > 0)) execute function public.ba_disponibile();

-- drink list e bottiglie «in carta» entrano nella carta del Servizio (ed escono quando non lo sono più)
create or replace function public.ba_cat_carta(p_categoria text)
returns text language sql immutable as $$
  select case when p_categoria in ('gin','vodka','rum','whisky','tequila','brandy') then 'Distillati' when p_categoria in ('amaro','liquore') then 'Amari e liquori'
    when p_categoria in ('vermouth','aperitivo') then 'Aperitivi' when p_categoria = 'birra' then 'Birre' when p_categoria = 'bibita' then 'Bibite' when p_categoria = 'vino' then 'Vini al bar' else 'Bar' end;
$$;
create or replace function public.ba_sync_carta(p_owner uuid)
returns int language plpgsql security definer set search_path = public as $$
declare rd record; rb record; n int := 0;
begin
  if not public.ba_puo(p_owner) then raise exception 'Solo barman, sommelier, maître e admin'; end if;
  delete from public.sv_carta c using public.ba_drink d where c.bar_drink_id = d.id and c.owner_id = p_owner and not d.in_carta;
  delete from public.sv_carta c using public.ba_bottiglie b where c.bar_bott_id = b.id and c.owner_id = p_owner and not b.in_carta;
  for rd in select * from public.ba_drink where owner_id = p_owner and in_carta loop
    insert into public.sv_carta(owner_id, nome, categoria, portata, prezzo, descrizione, allergeni, attivo, ordine, bar_drink_id, demo)
    values (p_owner, left(rd.nome, 80), rd.categoria, 0, rd.prezzo,
            coalesce(nullif(trim(rd.racconto), ''), (select string_agg(x->>'nome', ', ') from jsonb_array_elements(rd.ingredienti) x where coalesce(x->>'nome', '') <> '')),
            rd.allergeni, public.ba_drink_ok(rd.id), rd.ordine, rd.id, rd.demo)
    on conflict (bar_drink_id) where bar_drink_id is not null do update set nome = excluded.nome, categoria = excluded.categoria, prezzo = excluded.prezzo, descrizione = excluded.descrizione, allergeni = excluded.allergeni, attivo = excluded.attivo, ordine = excluded.ordine;
    n := n + 1;
  end loop;
  for rb in select * from public.ba_bottiglie where owner_id = p_owner and in_carta loop
    insert into public.sv_carta(owner_id, nome, categoria, portata, prezzo, descrizione, allergeni, attivo, bar_bott_id, demo)
    values (p_owner, left(rb.nome, 80), public.ba_cat_carta(rb.categoria), 0, rb.prezzo, case when rb.misura = 'cl' then trim(to_char(rb.dose, 'FM990D0')) || ' cl' end,
            case when rb.categoria in ('birra') then '{glutine}'::text[] when rb.categoria = 'vino' then '{solfiti}'::text[] else '{}'::text[] end, rb.piene + rb.aperta > 0, rb.id, rb.demo)
    on conflict (bar_bott_id) where bar_bott_id is not null do update set nome = excluded.nome, categoria = excluded.categoria, prezzo = excluded.prezzo, descrizione = excluded.descrizione, attivo = excluded.attivo;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.ba_sync_carta(uuid) from public;
grant execute on function public.ba_sync_carta(uuid) to authenticated;

-- bicchieri: rotture, perdite, carichi e conte (le rotture tengono il costo, per il conto del mese)
create or replace function public.ba_bic_muovi(p_id uuid, p_delta int, p_motivo text, p_nota text default null)
returns public.ba_bicchieri language plpgsql security definer set search_path = public as $$
declare g public.ba_bicchieri; dl int;
begin
  select * into g from public.ba_bicchieri where id = p_id for update;
  if g.id is null or not public.wl_can_read(g.owner_id) then raise exception 'Bicchiere non trovato'; end if;
  if p_motivo not in ('rottura','perso','carico','conta') then raise exception 'Motivo non valido'; end if;
  if p_motivo in ('carico','conta') and not public.ba_puo(g.owner_id) then raise exception 'Carichi e conte: barman, sommelier, maître e admin'; end if;
  dl := case when p_motivo in ('rottura','perso') then -abs(coalesce(p_delta, 1)) when p_motivo = 'carico' then abs(coalesce(p_delta, 0)) else coalesce(p_delta, 0) end;
  if g.quantita + dl < 0 then dl := -g.quantita; end if;
  update public.ba_bicchieri set quantita = quantita + dl, contato_il = case when p_motivo = 'conta' then now() else contato_il end where id = g.id returning * into g;
  if dl <> 0 then
    insert into public.ba_bic_mov(owner_id, bicchiere_id, delta, motivo, costo, nota)
    values (g.owner_id, g.id, dl, p_motivo, case when p_motivo in ('rottura','perso') and g.costo is not null then round(g.costo * abs(dl), 2) end, nullif(trim(p_nota), ''));
  end if;
  return g;
end $$;
revoke all on function public.ba_bic_muovi(uuid, int, text, text) from public;
grant execute on function public.ba_bic_muovi(uuid, int, text, text) to authenticated;

-- tutto quello che serve al modulo, in una chiamata
create or replace function public.ba_stato(p_owner uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'bottiglie', coalesce((select jsonb_agg(b order by b.categoria, b.nome) from public.ba_bottiglie b where b.owner_id = p_owner), '[]'::jsonb),
    'drink', coalesce((select jsonb_agg(d order by d.categoria, d.ordine, d.nome) from public.ba_drink d where d.owner_id = p_owner), '[]'::jsonb),
    'bicchieri', coalesce((select jsonb_agg(g order by g.tipo, g.nome) from public.ba_bicchieri g where g.owner_id = p_owner), '[]'::jsonb),
    'movimenti', coalesce((select jsonb_agg(m order by m.at desc) from (select * from public.ba_movimenti where owner_id = p_owner and at > now() - interval '60 days' order by at desc limit 400) m), '[]'::jsonb),
    -- consumo: bottiglie uscite (vendite, omaggi, uso) negli ultimi 30 e 90 giorni
    'consumo', coalesce((select jsonb_agg(x) from (select jsonb_build_object('bottiglia_id', m.bottiglia_id,
        'b30', round(sum(case when m.at > now() - interval '30 days' then coalesce(m.cl / b.formato, -m.delta) else 0 end), 2),
        'b90', round(sum(coalesce(m.cl / b.formato, -m.delta)), 2), 'ultima', max(m.at)) x
      from public.ba_movimenti m join public.ba_bottiglie b on b.id = m.bottiglia_id
      where m.owner_id = p_owner and m.tipo in ('vendita','omaggio','uso') and m.at > now() - interval '90 days' group by m.bottiglia_id) q), '[]'::jsonb),
    -- i drink e i lisci venduti negli ultimi 30 giorni (dalle comande del Servizio)
    'venduti', coalesce((select jsonb_agg(x) from (select jsonb_build_object('drink_id', c.bar_drink_id, 'bott_id', c.bar_bott_id, 'qta', sum(r.qta)) x
      from public.sv_righe r join public.sv_carta c on c.id = r.carta_id
      where r.owner_id = p_owner and r.created_at > now() - interval '30 days' and (c.bar_drink_id is not null or c.bar_bott_id is not null)
      group by c.bar_drink_id, c.bar_bott_id) q), '[]'::jsonb),
    'bic_mov', coalesce((select jsonb_agg(m order by m.at desc) from (select * from public.ba_bic_mov where owner_id = p_owner and at > now() - interval '60 days' order by at desc limit 200) m), '[]'::jsonb),
    -- l'ultimo cambio di costo di ogni bottiglia nell'ultimo anno
    'costi', coalesce((select jsonb_agg(x) from (select distinct on (bottiglia_id) jsonb_build_object('bottiglia_id', bottiglia_id, 'at', at, 'prima', costo_prima, 'dopo', costo_dopo) x
      from public.ba_movimenti where owner_id = p_owner and tipo = 'costo' and at > now() - interval '365 days' order by bottiglia_id, at desc) q), '[]'::jsonb),
    -- v3: le impostazioni del bar (costo % che si vuole tenere sui drink)
    'impostazioni', coalesce((select m.settings from public.sala_moduli m where m.owner_id = p_owner and m.module_id = 'bar'), '{}'::jsonb)
  );
$$;
revoke all on function public.ba_stato(uuid) from public;
grant execute on function public.ba_stato(uuid) to authenticated;

-- dati demo: un bar d'albergo in Costiera
create or replace function public.ba_demo(p_owner uuid, p_togli boolean default false)
returns int language plpgsql security definer set search_path = public as $$
declare n int; g uuid; f uuid;
begin
  if not public.wl_is_admin(p_owner) then raise exception 'Solo maître e admin'; end if;
  delete from public.sv_carta where owner_id = p_owner and (bar_drink_id in (select id from public.ba_drink where owner_id = p_owner and demo) or bar_bott_id in (select id from public.ba_bottiglie where owner_id = p_owner and demo));
  delete from public.ba_drink where owner_id = p_owner and demo;
  delete from public.ba_bottiglie where owner_id = p_owner and demo;
  delete from public.ba_bicchieri where owner_id = p_owner and demo;
  if p_togli then return 0; end if;
  insert into public.ba_bottiglie(owner_id, nome, marca, categoria, misura, formato, piene, aperta, dose, minimo, obiettivo, costo, prezzo, in_carta, fornitore, posizione, demo) values
    (p_owner, 'Gin Mare', 'Gin Mare', 'gin', 'cl', 70, 3, 0.6, 5, 2, 6, 29, 14, true, 'Ghilardi Selezioni', 'Bancone', true),
    (p_owner, 'Tanqueray No. Ten', 'Tanqueray', 'gin', 'cl', 70, 2, 0.3, 4, 2, 5, 30, 13, false, 'Ghilardi Selezioni', 'Bancone', true),
    (p_owner, 'Malfy Gin Limone', 'Malfy', 'gin', 'cl', 70, 1, 0.2, 5, 2, 4, 27, 13, true, 'Ghilardi Selezioni', 'Retro', true),
    (p_owner, 'Belvedere', 'Belvedere', 'vodka', 'cl', 70, 2, 0.5, 4, 1, 3, 28, 12, false, 'Ghilardi Selezioni', 'Bancone', true),
    (p_owner, 'Diplomático Reserva Exclusiva', 'Diplomático', 'rum', 'cl', 70, 2, 0.8, 4, 1, 3, 33, 12, true, 'Ghilardi Selezioni', 'Retro', true),
    (p_owner, 'Lagavulin 16', 'Lagavulin', 'whisky', 'cl', 70, 1, 0.4, 4, 1, 2, 62, 18, true, 'Ghilardi Selezioni', 'Retro', true),
    (p_owner, 'Campari', 'Campari', 'aperitivo', 'cl', 100, 4, 0.5, 3, 2, 6, 13, null, false, 'Cash & Carry', 'Bancone', true),
    (p_owner, 'Aperol', 'Aperol', 'aperitivo', 'cl', 100, 2, 0.2, 6, 3, 8, 12, null, false, 'Cash & Carry', 'Bancone', true),
    (p_owner, 'Vermouth del Professore Rosso', 'Del Professore', 'vermouth', 'cl', 75, 3, 0.7, 3, 1, 4, 18, null, false, 'Ghilardi Selezioni', 'Frigo bar', true),
    (p_owner, 'Limoncello di Amalfi', 'Pallini', 'liquore', 'cl', 70, 6, 0.5, 4, 3, 10, 12, 6, true, 'Distilleria locale', 'Frigo bar', true),
    (p_owner, 'Amaro Montenegro', 'Montenegro', 'amaro', 'cl', 70, 2, 0.6, 4, 1, 3, 13, 6, true, 'Cash & Carry', 'Retro', true),
    (p_owner, 'Prosecco Superiore DOCG', 'Bisol', 'vino', 'cl', 75, 12, 0, 9, 6, 24, 8, null, false, 'Cash & Carry', 'Frigo bar', true),
    (p_owner, 'Soda', null, 'bibita', 'cl', 100, 6, 0.5, 3, 3, 12, 1.2, null, false, 'Cash & Carry', 'Frigo bar', true),
    (p_owner, 'Tonica Fever-Tree', 'Fever-Tree', 'bibita', 'pz', 20, 30, 0, 20, 24, 72, 1.1, 5, false, 'Cash & Carry', 'Frigo bar', true),
    (p_owner, 'Ginger beer', 'Fever-Tree', 'bibita', 'pz', 20, 8, 0, 20, 12, 36, 1.2, 5, false, 'Cash & Carry', 'Frigo bar', true),
    (p_owner, 'Birra Peroni Nastro Azzurro', 'Peroni', 'birra', 'pz', 33, 36, 0, 33, 24, 72, 1, 6, true, 'Cash & Carry', 'Frigo bar', true),
    (p_owner, 'Angostura Bitters', 'Angostura', 'altro', 'cl', 20, 1, 0.5, 0.2, 1, 2, 12, null, false, 'Ghilardi Selezioni', 'Bancone', true),
    (p_owner, 'Sciroppo di zucchero', null, 'sciroppo', 'cl', 70, 1, 0.4, 1, 1, 3, 4, null, false, 'Cash & Carry', 'Bancone', true);
  insert into public.ba_drink(owner_id, nome, categoria, prezzo, ingredienti, metodo, bicchiere, ghiaccio, guarnizione, racconto, allergeni, ordine, demo)
  select p_owner, x.nome, x.cat, x.prezzo, (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('b', (select id::text from public.ba_bottiglie where owner_id = p_owner and demo and nome = i.n), 'nome', i.n, 'cl', i.cl, 'pz', i.pz, 'costo', i.c)) order by i.o)
     from jsonb_to_recordset(x.ing) as i(n text, cl numeric, pz numeric, c numeric, o int)), x.met, x.bic, x.ghi, x.gua, x.rac, x.al, x.ord, true
  from (values
    ('Negroni', 'Cocktail', 14, '[{"n":"Tanqueray No. Ten","cl":3,"o":1},{"n":"Campari","cl":3,"o":2},{"n":"Vermouth del Professore Rosso","cl":3,"o":3}]'::jsonb, 'stir', 'Tumbler basso', 'Cubo grande', 'Scorza d’arancia', 'Il classico fiorentino, in parti uguali, mescolato sul ghiaccio.', '{}'::text[], 1),
    ('Americano', 'Cocktail', 12, '[{"n":"Campari","cl":3,"o":1},{"n":"Vermouth del Professore Rosso","cl":3,"o":2},{"n":"Soda","cl":3,"o":3}]'::jsonb, 'build', 'Tumbler basso', 'Cubetti', 'Fetta d’arancia', null, '{}'::text[], 2),
    ('Aperol Spritz', 'Cocktail', 12, '[{"n":"Aperol","cl":6,"o":1},{"n":"Prosecco Superiore DOCG","cl":9,"o":2},{"n":"Soda","cl":3,"o":3}]'::jsonb, 'build', 'Calice balloon', 'Cubetti', 'Fetta d’arancia', null, '{solfiti}'::text[], 3),
    ('Gin Tonic Mediterraneo', 'Cocktail', 16, '[{"n":"Gin Mare","cl":5,"o":1},{"n":"Tonica Fever-Tree","pz":1,"o":2}]'::jsonb, 'build', 'Calice balloon', 'Cubetti', 'Rosmarino e oliva', 'Gin all’oliva arbequina e rosmarino, tonica mediterranea.', '{}'::text[], 4),
    ('Old Fashioned al rum', 'Cocktail', 15, '[{"n":"Diplomático Reserva Exclusiva","cl":5,"o":1},{"n":"Sciroppo di zucchero","cl":1,"o":2},{"n":"Angostura Bitters","cl":0.2,"o":3}]'::jsonb, 'stir', 'Tumbler basso', 'Cubo grande', 'Scorza d’arancia', null, '{}'::text[], 5),
    ('Moscow Mule', 'Cocktail', 14, '[{"n":"Belvedere","cl":5,"o":1},{"n":"Ginger beer","pz":1,"o":2},{"n":"Lime","cl":1.5,"c":0.2,"o":3}]'::jsonb, 'build', 'Mug in rame', 'Cubetti', 'Spicchio di lime', null, '{}'::text[], 6),
    ('Limoncello Spritz', 'Signature', 13, '[{"n":"Limoncello di Amalfi","cl":4,"o":1},{"n":"Prosecco Superiore DOCG","cl":9,"o":2},{"n":"Soda","cl":3,"o":3}]'::jsonb, 'build', 'Calice balloon', 'Cubetti', 'Fetta di limone e menta', 'Il nostro spritz con il limoncello della Costiera.', '{solfiti}'::text[], 1),
    ('Malfy Sour', 'Signature', 15, '[{"n":"Malfy Gin Limone","cl":5,"o":1},{"n":"Succo di limone","cl":2.5,"c":0.3,"o":2},{"n":"Sciroppo di zucchero","cl":1.5,"o":3},{"n":"Albume","cl":2,"c":0.2,"o":4}]'::jsonb, 'shake', 'Coppa Nick & Nora', 'Senza', 'Zest di limone', null, '{uova}'::text[], 2),
    ('Costiera Virgin', 'Analcolici', 9, '[{"n":"Ginger beer","pz":1,"o":1},{"n":"Succo di limone","cl":3,"c":0.3,"o":2},{"n":"Menta fresca","c":0.2,"o":3}]'::jsonb, 'muddle', 'Highball', 'Cubetti', 'Menta e limone', null, '{}'::text[], 1)
  ) x(nome, cat, prezzo, ing, met, bic, ghi, gua, rac, al, ord);
  insert into public.ba_bicchieri(owner_id, nome, tipo, quantita, minimo, costo, posizione, demo) values
    (p_owner, 'Tumbler basso', 'tumbler', 46, 36, 6.5, 'Bancone', true),
    (p_owner, 'Highball', 'highball', 40, 36, 5.8, 'Bancone', true),
    (p_owner, 'Calice balloon', 'calice', 28, 30, 8.9, 'Bancone', true),
    (p_owner, 'Coppa Nick & Nora', 'coppa', 22, 18, 11, 'Retro', true),
    (p_owner, 'Flute', 'flute', 36, 24, 6, 'Retro', true),
    (p_owner, 'Mug in rame', 'mug', 12, 10, 14, 'Retro', true),
    (p_owner, 'Bicchierino da shot', 'shot', 24, 12, 3, 'Retro', true),
    (p_owner, 'Jigger 25/50', 'attrezzo', 4, 3, 9, 'Bancone', true),
    (p_owner, 'Shaker Boston', 'attrezzo', 3, 2, 22, 'Bancone', true);
  -- due costi saliti con l'ultima fattura (la storia dei costi li registra)
  update public.ba_bottiglie set costo = case nome when 'Gin Mare' then 32 when 'Campari' then 14 end where owner_id = p_owner and demo and nome in ('Gin Mare','Campari');
  update public.ba_movimenti set at = now() - interval '12 days', demo = true, nota = 'Fattura 1184 — Ghilardi Selezioni' where owner_id = p_owner and tipo = 'costo' and bottiglia_id in (select id from public.ba_bottiglie where owner_id = p_owner and demo);
  -- un po' di storia: dosi versate negli ultimi giorni e due bicchieri rotti
  insert into public.ba_movimenti(owner_id, bottiglia_id, at, tipo, delta, cl, valore, drink, nota, demo)
    select p_owner, b.id, now() - (g2 || ' days')::interval - interval '3 hours', 'vendita', -round(b.dose * 3 / b.formato, 3), b.dose * 3, round(b.costo * b.dose * 3 / b.formato, 2), null, 'Servizio', true
    from public.ba_bottiglie b, generate_series(1, 8) g2 where b.owner_id = p_owner and b.demo and b.misura = 'cl' and b.categoria in ('gin','aperitivo','vermouth','liquore','vino');
  select id into g from public.ba_bicchieri where owner_id = p_owner and demo and nome = 'Calice balloon';
  insert into public.ba_bic_mov(owner_id, bicchiere_id, at, delta, motivo, costo, nota, demo) values (p_owner, g, now() - interval '2 days', -2, 'rottura', 17.8, 'Caduti dal vassoio', true);
  select id into f from public.ba_bicchieri where owner_id = p_owner and demo and nome = 'Coppa Nick & Nora';
  insert into public.ba_bic_mov(owner_id, bicchiere_id, at, delta, motivo, costo, nota, demo) values (p_owner, f, now() - interval '5 days', -1, 'rottura', 11, 'Lavastoviglie', true);
  -- v3: gradazioni, un vermouth aperto da troppo, una conta con una perdita, un cordial fatto in casa
  update public.ba_bottiglie x set abv = d.a from (values ('Gin Mare',42.7),('Tanqueray No. Ten',47.3),('Malfy Gin Limone',41),('Belvedere',40),('Diplomático Reserva Exclusiva',40),('Lagavulin 16',43),
      ('Campari',25),('Aperol',11),('Vermouth del Professore Rosso',18),('Sciroppo di zucchero',0)) d(n, a) where x.owner_id = p_owner and x.demo and x.nome = d.n;
  update public.ba_bottiglie set aperta_il = now() - interval '41 days' where owner_id = p_owner and demo and nome = 'Vermouth del Professore Rosso';
  insert into public.ba_movimenti(owner_id, bottiglia_id, at, tipo, delta, valore, nota, demo)
    select p_owner, id, now() - interval '4 days', 'inventario', -0.15, round(-0.15 * costo, 2), 'Conta del bancone', true from public.ba_bottiglie where owner_id = p_owner and demo and nome = 'Gin Mare';
  insert into public.ba_bottiglie(owner_id, nome, categoria, misura, formato, piene, aperta, dose, minimo, costo, posizione, ricetta, demo) values
    (p_owner, 'Cordial al limone di Amalfi', 'preparazione', 'cl', 50, 0, 0.6, 2, 1, 3.2, 'Frigo bar',
     '{"ingredienti":[{"nome":"Succo di limone","cl":25,"costo":1.5},{"nome":"Zucchero","cl":25,"costo":0.6},{"nome":"Scorze e acido citrico","cl":0,"costo":1.1}],"resa":50,"giorni":10}'::jsonb, true);
  update public.ba_bottiglie set aperta_il = now() - interval '6 days' where owner_id = p_owner and demo and nome = 'Cordial al limone di Amalfi';
  -- i vecchi «Bevande» demo del Servizio restano; i drink entrano nella carta
  perform public.ba_sync_carta(p_owner);
  select count(*) into n from public.ba_bottiglie where owner_id = p_owner and demo;
  return n;
end $$;
-- v3: un drink da proporre nel briefing del servizio (dal Bar), e i drink proposti con quanti ne sono usciti
alter table public.br_briefing add column if not exists drink uuid[] not null default '{}';
create or replace function public.br_spingi_drink(p_owner uuid, p_giorno date, p_servizio text, p_drink uuid, p_togli boolean default false)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.wl_can_lead(p_owner) and not public.ba_puo(p_owner) then raise exception 'I drink da proporre li scelgono barman, sommelier, maître e admin'; end if;
  if p_servizio not in ('pranzo','cena') then raise exception 'Servizio sconosciuto'; end if;
  if not exists (select 1 from public.ba_drink where id = p_drink and owner_id = p_owner) then raise exception 'Drink non trovato'; end if;
  perform set_config('br.zitto', '1', true);
  insert into public.br_briefing(owner_id, giorno, servizio, drink, updated_by, updated_at) values (p_owner, p_giorno, p_servizio, case when p_togli then '{}' else array[p_drink] end, auth.uid(), now())
  on conflict (owner_id, giorno, servizio) do update set drink = case when p_togli then array_remove(br_briefing.drink, p_drink) when p_drink = any(br_briefing.drink) then br_briefing.drink else br_briefing.drink || p_drink end;
  perform set_config('br.zitto', '', true);
  select coalesce(array_length(drink, 1), 0) into n from public.br_briefing where owner_id = p_owner and giorno = p_giorno and servizio = p_servizio;
  return n;
end $$;
create or replace function public.br_drink_oggi(p_owner uuid, p_giorno date, p_servizio text)
returns jsonb language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'nome', d.nome, 'prezzo', d.prezzo, 'venduti', (
      select coalesce(sum(r.qta), 0) from public.sv_righe r join public.sv_carta c on c.id = r.carta_id join public.sv_sedute s on s.id = r.seduta_id
       where c.bar_drink_id = d.id and r.omaggio is null and (s.aperta_il at time zone 'Europe/Rome')::date = p_giorno
         and (case when p_servizio = 'pranzo' then extract(hour from s.aperta_il at time zone 'Europe/Rome') < 16 else extract(hour from s.aperta_il at time zone 'Europe/Rome') >= 16 end)))), '[]'::jsonb)
    from public.br_briefing b join public.ba_drink d on d.id = any(b.drink)
   where b.owner_id = p_owner and b.giorno = p_giorno and b.servizio = p_servizio;
$$;
revoke all on function public.br_spingi_drink(uuid, date, text, uuid, boolean), public.br_drink_oggi(uuid, date, text) from public;
grant execute on function public.br_spingi_drink(uuid, date, text, uuid, boolean), public.br_drink_oggi(uuid, date, text) to authenticated;

revoke all on function public.ba_demo(uuid, boolean) from public;
grant execute on function public.ba_demo(uuid, boolean) to authenticated;

do $$ declare t text; begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['ba_bottiglie','ba_drink','ba_bicchieri'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

insert into public.sala_schema(file, versione) values ('bar', 3) on conflict (file) do update set versione = excluded.versione, at = now();
notify pgrst, 'reload schema';


-- ════════════ ospitalita/supabase/schema.sql ════════════
-- ═══════════════════════════════════════════════════════════════════
--  SALA PRO — modulo OSPITALITÀ (camere, soggiorni, pacchetti, room dining)
--  Dopo prenotazioni, cantina e bar. Si può rieseguire.
--
--  os_camere     le camere: numero, tipo, piano, stato delle pulizie (pronta, da rifare, in pulizia, fuori servizio)
--  os_pacchetti  i pacchetti salvati (B&B, mezza pensione, romantico…) con i servizi inclusi; si cambiano una volta
--                e valgono subito per tutti i soggiorni che li usano
--  os_soggiorni  chi arriva, chi è in casa, chi parte: camera, date, pacchetto, servizi in più, allergie e preferenze
--  os_uso        i servizi inclusi già goduti (colazioni, cene, amenity, massaggi…), giorno per giorno
--  os_addebiti   il conto della camera: room dining, ristorante, bar, extra (con la parte inclusa nel pacchetto)
--  os_ordini     il room dining: dalla carta del Servizio alla camera, con lo stato della consegna
--  Collegamenti: la scheda ospite è quella delle Prenotazioni (pr_ospiti): allergie, preferenze e VIP valgono
--  ovunque, nei due sensi; la cena inclusa si prenota in Prenotazioni; il conto di un tavolo va in camera dal Servizio;
--  il room dining scarica cantina e bar come una comanda.
-- ═══════════════════════════════════════════════════════════════════

-- chi gestisce i soggiorni: accoglienza, chef de rang, maître, admin e il titolare
create or replace function public.os_sale()
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(o), '{}') from (
    select auth.uid() as o where auth.uid() is not null
    union
    select b.owner_id from public.brigata b where b.member_id = auth.uid() and b.status = 'active' and b.role in ('admin','maitre','hostess','chef_de_rang')
  ) s;
$$;
create or replace function public.os_puo(p_owner uuid)
returns boolean language sql stable as $$ select coalesce(public.wl_role(p_owner) in ('owner','admin','maitre','hostess','chef_de_rang'), false); $$;

create table if not exists public.os_camere (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users(id) on delete cascade,
  num         text not null check (length(trim(num)) between 1 and 12),
  tipo        text,
  piano       text,
  posti       int not null default 2 check (posti between 1 and 12),
  stato       text not null default 'pronta' check (stato in ('pronta','da_rifare','in_pulizia','fuori_servizio')),
  note        text,
  ordine      int not null default 0,
  stato_il    timestamptz,
  demo        boolean not null default false,
  created_at  timestamptz not null default now(),
  unique (owner_id, num)
);

create table if not exists public.os_pacchetti (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users(id) on delete cascade,
  nome        text not null check (length(trim(nome)) between 1 and 60),
  descrizione text,
  prezzo      numeric(10,2) check (prezzo is null or prezzo >= 0),   -- a notte, per la camera
  colore      text,
  -- [{ "k": "p1", "tipo": "cena", "nome": "Cena gourmet", "quando": "ogni_giorno|arrivo|una_volta|partenza", "qta": 1, "persona": true, "valore": 0 }]
  voci        jsonb not null default '[]'::jsonb check (jsonb_typeof(voci) = 'array'),
  attivo      boolean not null default true,
  ordine      int not null default 0,
  demo        boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists os_pac_owner on public.os_pacchetti(owner_id, ordine);

create table if not exists public.os_soggiorni (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users(id) on delete cascade,
  camera_id   uuid references public.os_camere(id) on delete set null,
  ospite_id   uuid references public.pr_ospiti(id) on delete set null,
  pacchetto_id uuid references public.os_pacchetti(id) on delete set null,
  nome        text not null check (length(trim(nome)) between 1 and 80),
  telefono    text,
  email       text,
  lingua      text,
  arrivo      date not null,
  partenza    date not null,
  adulti      int not null default 2 check (adulti between 1 and 20),
  bambini     int not null default 0 check (bambini between 0 and 20),
  extra       jsonb not null default '[]'::jsonb check (jsonb_typeof(extra) = 'array'),   -- servizi in più, solo per questo soggiorno
  stato       text not null default 'prenotato' check (stato in ('prenotato','arrivato','partito','annullato')),
  ora_arrivo  text,
  arrivato_il timestamptz,
  partito_il  timestamptz,
  vip         boolean not null default false,
  occasione   text,
  allergie    text[] not null default '{}',
  preferenze  text,
  note        text,
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  demo        boolean not null default false,
  check (partenza > arrivo)
);
create index if not exists os_sog_owner on public.os_soggiorni(owner_id, arrivo, partenza);
create index if not exists os_sog_camera on public.os_soggiorni(camera_id, arrivo);
create index if not exists os_sog_ospite on public.os_soggiorni(ospite_id);
create index if not exists os_sog_pacchetto on public.os_soggiorni(pacchetto_id);
create index if not exists os_sog_by on public.os_soggiorni(created_by);

create table if not exists public.os_uso (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references auth.users(id) on delete cascade,
  soggiorno_id uuid not null references public.os_soggiorni(id) on delete cascade,
  voce         text not null,
  giorno       date not null,
  qta          int not null default 1 check (qta between 0 and 99),
  nota         text,
  rif          uuid,          -- l'ordine in camera o il tavolo che l'ha usato
  at           timestamptz not null default now(),
  by_user      uuid default auth.uid(),
  demo         boolean not null default false
);
create index if not exists os_uso_sog on public.os_uso(soggiorno_id, giorno);
create index if not exists os_uso_owner on public.os_uso(owner_id, giorno);
create index if not exists os_uso_rif on public.os_uso(rif);
create index if not exists os_uso_by on public.os_uso(by_user);

create table if not exists public.os_addebiti (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references auth.users(id) on delete cascade,
  soggiorno_id uuid not null references public.os_soggiorni(id) on delete cascade,
  at           timestamptz not null default now(),
  descrizione  text not null check (length(trim(descrizione)) between 1 and 120),
  importo      numeric(10,2) not null default 0,
  fonte        text not null default 'extra' check (fonte in ('room_dining','ristorante','bar','minibar','extra','servizio')),
  incluso      boolean not null default false,     -- coperto dal pacchetto: si vede ma non si paga
  rif          uuid,
  by_user      uuid default auth.uid(),
  demo         boolean not null default false
);
create index if not exists os_add_sog on public.os_addebiti(soggiorno_id, at);
create index if not exists os_add_owner on public.os_addebiti(owner_id, at desc);
create index if not exists os_add_rif on public.os_addebiti(rif);
create index if not exists os_add_by on public.os_addebiti(by_user);

create table if not exists public.os_ordini (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references auth.users(id) on delete cascade,
  soggiorno_id uuid references public.os_soggiorni(id) on delete set null,
  camera       text not null,
  ospiti       int not null default 1 check (ospiti between 1 and 20),
  righe        jsonb not null default '[]'::jsonb check (jsonb_typeof(righe) = 'array'),
  per_le       timestamptz,         -- consegna a un'ora precisa (la colazione alle 8:30); vuoto = appena pronto
  stato        text not null default 'ricevuto' check (stato in ('ricevuto','preparazione','in_consegna','consegnato','annullato')),
  note         text,
  allergie     text[] not null default '{}',
  incluso      boolean not null default false,
  totale       numeric(10,2) not null default 0,
  created_at   timestamptz not null default now(),
  created_by   uuid default auth.uid(),
  stato_il     timestamptz,
  consegnato_il timestamptz,
  demo         boolean not null default false
);
create index if not exists os_ord_owner on public.os_ordini(owner_id, created_at desc);
create index if not exists os_ord_sog on public.os_ordini(soggiorno_id);
create index if not exists os_ord_by on public.os_ordini(created_by);

-- collegamenti con gli altri moduli: la prenotazione della cena e il tavolo del Servizio sanno di che camera sono
alter table public.pr_prenotazioni add column if not exists soggiorno_id uuid references public.os_soggiorni(id) on delete set null;
create index if not exists pr_pren_soggiorno on public.pr_prenotazioni(soggiorno_id);
alter table public.sv_sedute add column if not exists soggiorno_id uuid references public.os_soggiorni(id) on delete set null;
alter table public.sv_sedute add column if not exists camera text;
create index if not exists sv_sedute_soggiorno on public.sv_sedute(soggiorno_id);

alter table public.os_camere enable row level security;
alter table public.os_pacchetti enable row level security;
alter table public.os_soggiorni enable row level security;
alter table public.os_uso enable row level security;
alter table public.os_addebiti enable row level security;
alter table public.os_ordini enable row level security;
-- tutta la brigata vede; camere, pacchetti e soggiorni li cura l'accoglienza (e chi guida la sala);
-- servizi usati, addebiti e room dining si scrivono solo con le funzioni (che controllano)
drop policy if exists c_sel on public.os_camere; drop policy if exists c_all on public.os_camere;
create policy c_sel on public.os_camere for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy c_all on public.os_camere for all to authenticated using ((owner_id = any ((select public.os_sale())::uuid[]))) with check ((owner_id = any ((select public.os_sale())::uuid[])));
drop policy if exists k_sel on public.os_pacchetti; drop policy if exists k_all on public.os_pacchetti;
create policy k_sel on public.os_pacchetti for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy k_all on public.os_pacchetti for all to authenticated using ((owner_id = any ((select public.os_sale())::uuid[]))) with check ((owner_id = any ((select public.os_sale())::uuid[])));
drop policy if exists s_sel on public.os_soggiorni; drop policy if exists s_ins on public.os_soggiorni; drop policy if exists s_upd on public.os_soggiorni; drop policy if exists s_del on public.os_soggiorni;
create policy s_sel on public.os_soggiorni for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy s_ins on public.os_soggiorni for insert to authenticated with check ((owner_id = any ((select public.os_sale())::uuid[])));
create policy s_upd on public.os_soggiorni for update to authenticated using ((owner_id = any ((select public.os_sale())::uuid[]))) with check ((owner_id = any ((select public.os_sale())::uuid[])));
create policy s_del on public.os_soggiorni for delete to authenticated using ((owner_id = any ((select public.wl_sale(4))::uuid[])));
drop policy if exists u_sel on public.os_uso; drop policy if exists a_sel on public.os_addebiti; drop policy if exists o_sel on public.os_ordini;
create policy u_sel on public.os_uso for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy a_sel on public.os_addebiti for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy o_sel on public.os_ordini for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
-- v2: non disturbare, late check-out, richieste e guasti delle camere (sveglie e transfer compresi)
alter table public.os_camere add column if not exists nd boolean not null default false;
alter table public.os_soggiorni add column if not exists late_checkout text check (late_checkout is null or late_checkout ~ '^[0-2]?[0-9]:[0-5][0-9]$');
create table if not exists public.os_richieste (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references auth.users(id) on delete cascade,
  camera_id    uuid references public.os_camere(id) on delete set null,
  soggiorno_id uuid references public.os_soggiorni(id) on delete set null,
  tipo         text not null default 'richiesta' check (tipo in ('richiesta','guasto','sveglia','transfer')),
  testo        text not null check (length(trim(testo)) between 1 and 200),
  giorno       date not null default current_date,
  ora          text check (ora is null or ora ~ '^[0-2]?[0-9]:[0-5][0-9]$'),
  stato        text not null default 'aperta' check (stato in ('aperta','fatta')),
  created_at   timestamptz not null default now(),
  created_by   uuid default auth.uid(),
  fatta_il     timestamptz,
  fatta_da     uuid,
  demo         boolean not null default false
);
create index if not exists os_ric_owner on public.os_richieste(owner_id, stato, giorno);
create index if not exists os_ric_cam on public.os_richieste(camera_id);
create index if not exists os_ric_sog on public.os_richieste(soggiorno_id);
create index if not exists os_ric_by on public.os_richieste(created_by);
alter table public.os_richieste enable row level security;
drop policy if exists r_sel on public.os_richieste; drop policy if exists r_ins on public.os_richieste; drop policy if exists r_upd on public.os_richieste; drop policy if exists r_del on public.os_richieste;
create policy r_sel on public.os_richieste for select to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy r_ins on public.os_richieste for insert to authenticated with check ((owner_id = any ((select public.wl_sale(1))::uuid[])) and created_by = (select auth.uid()));
create policy r_upd on public.os_richieste for update to authenticated using ((owner_id = any ((select public.wl_sale(1))::uuid[]))) with check ((owner_id = any ((select public.wl_sale(1))::uuid[])));
create policy r_del on public.os_richieste for delete to authenticated using ((owner_id = any ((select public.os_sale())::uuid[])) or created_by = (select auth.uid()));
revoke all on public.os_richieste from anon;
grant select, insert, update, delete on public.os_richieste to authenticated;
revoke all on public.os_camere, public.os_pacchetti, public.os_soggiorni, public.os_uso, public.os_addebiti, public.os_ordini from anon;
grant select, insert, update, delete on public.os_camere, public.os_pacchetti, public.os_soggiorni to authenticated;
grant select on public.os_uso, public.os_addebiti, public.os_ordini to authenticated;

-- un evento per gli avvisi e il diario della home (se supabase/eventi.sql c'è)
create or replace function public.os_evento(p_owner uuid, p_tipo text, p_livello text, p_titolo text, p_testo text, p_camera text, p_rif uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if to_regprocedure('public.sala_evento(uuid,text,text,text,text,text,text,uuid,jsonb)') is null then return; end if;
  perform public.sala_evento(p_owner, 'ospitalita', p_tipo, p_livello, p_titolo, p_testo, case when p_camera is null then null else 'Cam. ' || p_camera end, p_rif, '{}'::jsonb);
end $$;
revoke all on function public.os_evento(uuid, text, text, text, text, text, uuid) from public, anon, authenticated;

-- i servizi inclusi di un soggiorno: quelli del pacchetto (aggiornati) più quelli aggiunti a mano
create or replace function public.os_voci(p_soggiorno uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select p.voci from public.os_pacchetti p where p.id = s.pacchetto_id), '[]'::jsonb) || coalesce(s.extra, '[]'::jsonb)
  from public.os_soggiorni s where s.id = p_soggiorno and public.wl_can_read(s.owner_id);
$$;
revoke all on function public.os_voci(uuid) from public, anon;
grant execute on function public.os_voci(uuid) to authenticated;

-- la camera è libera in quelle notti? (null = sì; altrimenti chi c'è)
create or replace function public.os_occupata(p_owner uuid, p_camera uuid, p_arrivo date, p_partenza date, p_escludi uuid)
returns text language sql stable security definer set search_path = public as $$
  select 'La camera ' || c.num || ' è occupata da ' || s.nome || ' (dal ' || to_char(s.arrivo, 'DD/MM') || ' al ' || to_char(s.partenza, 'DD/MM') || ')'
  from public.os_soggiorni s join public.os_camere c on c.id = s.camera_id
  where s.owner_id = p_owner and s.camera_id = p_camera and s.id is distinct from p_escludi and s.stato in ('prenotato','arrivato')
    and s.arrivo < p_partenza and s.partenza > p_arrivo
  order by s.arrivo limit 1;
$$;
revoke all on function public.os_occupata(uuid, uuid, date, date, uuid) from public, anon, authenticated;

-- tutto quello che serve al modulo per un giorno: camere, pacchetti, soggiorni vicini con i servizi usati e gli addebiti,
-- room dining, le cene prenotate, la carta per il room dining e le schede ospite per riconoscere chi torna
create or replace function public.os_stato(p_owner uuid, p_giorno date)
returns jsonb language sql stable security invoker set search_path = public as $$
  with s as (
    select * from public.os_soggiorni where owner_id = p_owner and stato <> 'annullato'
      and ((partenza >= p_giorno - 1 and arrivo <= p_giorno + 45) or stato = 'arrivato')
  )
  select jsonb_build_object(
    'camere', coalesce((select jsonb_agg(c order by c.ordine, c.num) from public.os_camere c where c.owner_id = p_owner), '[]'::jsonb),
    'pacchetti', coalesce((select jsonb_agg(k order by k.ordine, k.nome) from public.os_pacchetti k where k.owner_id = p_owner), '[]'::jsonb),
    'soggiorni', coalesce((select jsonb_agg(s order by s.arrivo, s.nome) from s), '[]'::jsonb),
    'uso', coalesce((select jsonb_agg(u order by u.giorno) from public.os_uso u where u.soggiorno_id in (select id from s)), '[]'::jsonb),
    'addebiti', coalesce((select jsonb_agg(a order by a.at) from public.os_addebiti a where a.soggiorno_id in (select id from s)), '[]'::jsonb),
    'ordini', coalesce((select jsonb_agg(o order by o.created_at desc) from public.os_ordini o where o.owner_id = p_owner
        and (o.created_at > (p_giorno - 1)::timestamptz or o.stato in ('ricevuto','preparazione','in_consegna'))), '[]'::jsonb),
    'cene', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'soggiorno_id', p.soggiorno_id, 'giorno', p.giorno, 'ora', p.ora, 'coperti', p.coperti, 'stato', p.stato) order by p.giorno, p.ora)
        from public.pr_prenotazioni p where p.owner_id = p_owner and p.soggiorno_id in (select id from s) and p.stato <> 'cancellata'), '[]'::jsonb),
    'carta', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'categoria', c.categoria, 'prezzo', c.prezzo, 'allergeni', c.allergeni, 'portata', c.portata, 'descrizione', c.descrizione) order by c.portata, c.categoria, c.ordine, c.nome)
        from public.sv_carta c where c.owner_id = p_owner and c.attivo), '[]'::jsonb),
    'ospiti', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'nome', o.nome, 'telefono', o.telefono, 'email', o.email, 'allergie', o.allergie, 'vip', o.vip, 'preferenze', o.preferenze, 'visite', o.visite, 'tag', o.tag) order by o.nome)
        from (select * from public.pr_ospiti where owner_id = p_owner order by ultima_visita desc nulls last, created_at desc limit 800) o), '[]'::jsonb),
    'impostazioni', coalesce((select m.settings from public.sala_moduli m where m.owner_id = p_owner and m.module_id = 'ospitalita'), '{}'::jsonb),
    'richieste', coalesce((select jsonb_agg(r order by r.giorno, r.ora nulls last, r.created_at) from public.os_richieste r where r.owner_id = p_owner and (r.stato = 'aperta' or r.fatta_il > now() - interval '18 hours')), '[]'::jsonb)
  );
$$;
revoke all on function public.os_stato(uuid, date) from public;
-- v2: i soggiorni passati di un ospite (per riconoscerlo e ricordare cosa ha preso)
create or replace function public.os_storia(p_ospite uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'arrivo', s.arrivo, 'partenza', s.partenza, 'camera', c.num, 'pacchetto', k.nome, 'stato', s.stato, 'occasione', s.occasione,
      'speso', (select coalesce(sum(a.importo), 0) from public.os_addebiti a where a.soggiorno_id = s.id and not a.incluso)) order by s.arrivo desc), '[]'::jsonb)
    from public.os_soggiorni s left join public.os_camere c on c.id = s.camera_id left join public.os_pacchetti k on k.id = s.pacchetto_id
   where s.ospite_id = p_ospite and s.stato <> 'annullato';
$$;
revoke all on function public.os_storia(uuid) from public;
grant execute on function public.os_storia(uuid) to authenticated;
grant execute on function public.os_stato(uuid, date) to authenticated;

-- nuovo soggiorno o modifica. La scheda ospite è quella delle Prenotazioni: si ritrova per nome o telefono
-- (o si crea), e allergie, preferenze e VIP del soggiorno finiscono lì, per il ristorante e il bar.
create or replace function public.os_soggiorno_salva(p_owner uuid, p_id uuid, p_dati jsonb)
returns public.os_soggiorni language plpgsql security definer set search_path = public as $$
declare r public.os_soggiorni; cam uuid; pac uuid; arr date; par date; o uuid; nm text; tel text; msg text; v_al text[]; v_pref text; v_vip boolean;
begin
  if not public.os_puo(p_owner) then raise exception 'Soggiorni: accoglienza, chef de rang, maître e admin'; end if;
  nm := nullif(trim(p_dati->>'nome'), ''); if nm is null then raise exception 'Manca il nome dell''ospite'; end if;
  arr := nullif(p_dati->>'arrivo', '')::date; par := nullif(p_dati->>'partenza', '')::date;
  if arr is null or par is null or par <= arr then raise exception 'Controlla le date: la partenza viene dopo l''arrivo'; end if;
  cam := public.wl_path_owner(p_dati->>'camera_id');
  if cam is not null then
    if not exists (select 1 from public.os_camere where id = cam and owner_id = p_owner) then raise exception 'Camera non trovata'; end if;
    msg := public.os_occupata(p_owner, cam, arr, par, p_id);
    if msg is not null then raise exception '%', msg; end if;
  end if;
  pac := public.wl_path_owner(p_dati->>'pacchetto_id');
  if pac is not null and not exists (select 1 from public.os_pacchetti where id = pac and owner_id = p_owner) then pac := null; end if;
  tel := nullif(trim(p_dati->>'telefono'), '');
  v_al := coalesce(array(select distinct trim(x) from jsonb_array_elements_text(coalesce(p_dati->'allergie', '[]'::jsonb)) x where trim(x) <> ''), '{}');
  v_pref := nullif(trim(p_dati->>'preferenze'), ''); v_vip := coalesce((p_dati->>'vip')::boolean, false);
  -- la scheda ospite
  o := public.wl_path_owner(p_dati->>'ospite_id');
  if o is not null and not exists (select 1 from public.pr_ospiti where id = o and owner_id = p_owner) then o := null; end if;
  if o is null then
    select id into o from public.pr_ospiti where owner_id = p_owner
      and (lower(trim(nome)) = lower(nm) or (length(regexp_replace(coalesce(tel, ''), '\D', '', 'g')) >= 6 and regexp_replace(coalesce(telefono, ''), '\D', '', 'g') = regexp_replace(tel, '\D', '', 'g')))
      order by (lower(trim(nome)) = lower(nm)) desc, visite desc limit 1;
  end if;
  if o is null then
    insert into public.pr_ospiti(owner_id, nome, telefono, email, allergie, preferenze, vip, tag)
    values (p_owner, left(nm, 80), tel, nullif(trim(p_dati->>'email'), ''), v_al, v_pref, v_vip, '{hotel}') returning id into o;
  else
    update public.pr_ospiti set allergie = array(select distinct x from unnest(pr_ospiti.allergie || v_al) x order by 1),
      preferenze = coalesce(v_pref, pr_ospiti.preferenze), vip = pr_ospiti.vip or v_vip,
      telefono = coalesce(telefono, tel), email = coalesce(email, nullif(trim(p_dati->>'email'), '')),
      tag = case when 'hotel' = any(tag) then tag else tag || '{hotel}'::text[] end
    where id = o returning pr_ospiti.allergie, pr_ospiti.preferenze, pr_ospiti.vip into v_al, v_pref, v_vip;
  end if;
  if p_id is null then
    insert into public.os_soggiorni(owner_id, camera_id, ospite_id, pacchetto_id, nome, telefono, email, lingua, arrivo, partenza, adulti, bambini, extra, ora_arrivo, vip, occasione, allergie, preferenze, note)
    values (p_owner, cam, o, pac, left(nm, 80), tel, nullif(trim(p_dati->>'email'), ''), nullif(trim(p_dati->>'lingua'), ''), arr, par,
            greatest(least(coalesce((p_dati->>'adulti')::int, 2), 20), 1), greatest(least(coalesce((p_dati->>'bambini')::int, 0), 20), 0),
            coalesce(p_dati->'extra', '[]'::jsonb), nullif(trim(p_dati->>'ora_arrivo'), ''), v_vip, nullif(trim(p_dati->>'occasione'), ''), v_al, v_pref, nullif(trim(p_dati->>'note'), ''))
    returning * into r;
  else
    update public.os_soggiorni set camera_id = cam, ospite_id = o, pacchetto_id = pac, nome = left(nm, 80), telefono = tel, email = nullif(trim(p_dati->>'email'), ''),
      lingua = nullif(trim(p_dati->>'lingua'), ''), arrivo = arr, partenza = par,
      adulti = greatest(least(coalesce((p_dati->>'adulti')::int, 2), 20), 1), bambini = greatest(least(coalesce((p_dati->>'bambini')::int, 0), 20), 0),
      extra = coalesce(p_dati->'extra', '[]'::jsonb), ora_arrivo = nullif(trim(p_dati->>'ora_arrivo'), ''), vip = v_vip, occasione = nullif(trim(p_dati->>'occasione'), ''),
      allergie = v_al, preferenze = v_pref, note = nullif(trim(p_dati->>'note'), '')
    where id = p_id and owner_id = p_owner returning * into r;
    if r.id is null then raise exception 'Soggiorno non trovato'; end if;
  end if;
  return r;
end $$;
revoke all on function public.os_soggiorno_salva(uuid, uuid, jsonb) from public;
grant execute on function public.os_soggiorno_salva(uuid, uuid, jsonb) to authenticated;

-- la scheda ospite cambia (dalle Prenotazioni o da qui): i soggiorni in corso, le cene già prenotate
-- e i tavoli aperti dell'ospite prendono allergie, preferenze e VIP (le allergie si sommano, non si perdono mai a tavola)
create or replace function public.os_da_ospite() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.os_soggiorni set allergie = new.allergie, preferenze = new.preferenze, vip = new.vip
   where ospite_id = new.id and stato in ('prenotato','arrivato') and (allergie is distinct from new.allergie or preferenze is distinct from new.preferenze or vip is distinct from new.vip);
  if new.allergie is distinct from old.allergie then
    update public.pr_prenotazioni set allergie = array(select distinct x from unnest(allergie || new.allergie) x order by 1)
     where ospite_id = new.id and giorno >= current_date - 1 and stato in ('confermata','attesa','arrivata') and not (allergie @> new.allergie);
    update public.sv_sedute v set allergie = array(select distinct x from unnest(v.allergie || new.allergie) x order by 1)
      from public.pr_prenotazioni p where p.seduta_id = v.id and p.ospite_id = new.id and v.stato <> 'chiuso' and not (v.allergie @> new.allergie);
  end if;
  return new;
end $$;
drop trigger if exists os_da_ospite on public.pr_ospiti;
create trigger os_da_ospite after update of allergie, preferenze, vip on public.pr_ospiti for each row
  when (old.allergie is distinct from new.allergie or old.preferenze is distinct from new.preferenze or old.vip is distinct from new.vip) execute function public.os_da_ospite();

-- arrivo (check-in), partenza (check-out), annullo, o indietro a «prenotato»
create or replace function public.os_soggiorno_stato(p_id uuid, p_stato text, p_camera uuid default null)
returns public.os_soggiorni language plpgsql security definer set search_path = public as $$
declare s public.os_soggiorni; cam uuid; msg text; num text;
begin
  select * into s from public.os_soggiorni where id = p_id for update;
  if s.id is null or not public.wl_can_read(s.owner_id) then raise exception 'Soggiorno non trovato'; end if;
  if not public.os_puo(s.owner_id) then raise exception 'Arrivi e partenze: accoglienza, chef de rang, maître e admin'; end if;
  if p_stato not in ('prenotato','arrivato','partito','annullato') then raise exception 'Stato non valido'; end if;
  cam := coalesce(p_camera, s.camera_id);
  if p_stato = 'arrivato' then
    if cam is null then raise exception 'Assegna prima la camera'; end if;
    if not exists (select 1 from public.os_camere where id = cam and owner_id = s.owner_id) then raise exception 'Camera non trovata'; end if;
    msg := public.os_occupata(s.owner_id, cam, greatest(s.arrivo, current_date), s.partenza, s.id);
    if msg is not null then raise exception '%', msg; end if;
    update public.os_soggiorni set stato = 'arrivato', camera_id = cam, arrivato_il = coalesce(arrivato_il, now()), partito_il = null where id = s.id returning * into s;
    select c.num into num from public.os_camere c where c.id = cam;
    perform public.os_evento(s.owner_id, 'checkin', 'info', s.nome || ' è arrivato', 'Camera ' || num, num, s.id);
  elsif p_stato = 'partito' then
    update public.os_soggiorni set stato = 'partito', partito_il = now(), partenza = least(partenza, greatest(current_date, arrivo + 1)) where id = s.id returning * into s;
    if s.camera_id is not null then update public.os_camere set stato = 'da_rifare', stato_il = now() where id = s.camera_id returning os_camere.num into num; end if;
    perform public.os_evento(s.owner_id, 'partenza', 'info', s.nome || ' è partito', case when num is not null then 'Camera ' || num || ' da rifare' end, num, s.id);
  elsif p_stato = 'annullato' then
    if s.stato <> 'prenotato' then raise exception 'Si annulla solo un soggiorno non ancora arrivato'; end if;
    update public.os_soggiorni set stato = 'annullato' where id = s.id returning * into s;
    update public.pr_prenotazioni set stato = 'cancellata' where soggiorno_id = s.id and stato in ('confermata','attesa') and giorno >= current_date;
  else
    update public.os_soggiorni set stato = 'prenotato', arrivato_il = null, partito_il = null where id = s.id returning * into s;
  end if;
  return s;
end $$;
revoke all on function public.os_soggiorno_stato(uuid, text, uuid) from public;
grant execute on function public.os_soggiorno_stato(uuid, text, uuid) to authenticated;

-- le pulizie: chiunque in brigata segna una camera pronta, da rifare, in pulizia o fuori servizio
create or replace function public.os_camera_stato(p_id uuid, p_stato text, p_note text default null)
returns public.os_camere language plpgsql security definer set search_path = public as $$
declare c public.os_camere;
begin
  select * into c from public.os_camere where id = p_id;
  if c.id is null or not public.wl_can_read(c.owner_id) then raise exception 'Camera non trovata'; end if;
  if p_stato not in ('pronta','da_rifare','in_pulizia','fuori_servizio') then raise exception 'Stato non valido'; end if;
  update public.os_camere set stato = p_stato, stato_il = now(), note = case when p_note is null then note else nullif(trim(p_note), '') end where id = c.id returning * into c;
  return c;
end $$;
revoke all on function public.os_camera_stato(uuid, text, text) from public;
grant execute on function public.os_camera_stato(uuid, text, text) to authenticated;

-- un servizio incluso goduto (o tolto): la colazione di oggi, la bottiglia all'arrivo, il massaggio…
create or replace function public.os_uso_segna(p_soggiorno uuid, p_voce text, p_giorno date, p_on boolean, p_qta int default 1, p_nota text default null)
returns int language plpgsql security definer set search_path = public as $$
declare s public.os_soggiorni; n int;
begin
  select * into s from public.os_soggiorni where id = p_soggiorno;
  if s.id is null or not public.wl_can_read(s.owner_id) then raise exception 'Soggiorno non trovato'; end if;
  if not exists (select 1 from jsonb_array_elements(public.os_voci(s.id)) v where v->>'k' = p_voce) then raise exception 'Questo servizio non è incluso'; end if;
  delete from public.os_uso where soggiorno_id = s.id and voce = p_voce and giorno = p_giorno and rif is null;
  if p_on then
    insert into public.os_uso(owner_id, soggiorno_id, voce, giorno, qta, nota) values (s.owner_id, s.id, p_voce, p_giorno, greatest(least(coalesce(p_qta, 1), 99), 0), nullif(trim(p_nota), ''));
  end if;
  select count(*) into n from public.os_uso where soggiorno_id = s.id and voce = p_voce;
  return n;
end $$;
revoke all on function public.os_uso_segna(uuid, text, date, boolean, int, text) from public;
grant execute on function public.os_uso_segna(uuid, text, date, boolean, int, text) to authenticated;

-- un addebito in camera (minibar, bar, lavanderia, transfer…); togliere: chi gestisce i soggiorni
create or replace function public.os_addebita(p_soggiorno uuid, p_descrizione text, p_importo numeric, p_fonte text default 'extra')
returns public.os_addebiti language plpgsql security definer set search_path = public as $$
declare s public.os_soggiorni; a public.os_addebiti;
begin
  select * into s from public.os_soggiorni where id = p_soggiorno;
  if s.id is null or not public.wl_can_read(s.owner_id) then raise exception 'Soggiorno non trovato'; end if;
  if s.stato in ('partito','annullato') and not public.os_puo(s.owner_id) then raise exception 'L''ospite è già partito'; end if;
  if coalesce(trim(p_descrizione), '') = '' or p_importo is null then raise exception 'Scrivi cosa e quanto'; end if;
  insert into public.os_addebiti(owner_id, soggiorno_id, descrizione, importo, fonte)
  values (s.owner_id, s.id, left(trim(p_descrizione), 120), round(p_importo, 2), case when p_fonte in ('room_dining','ristorante','bar','minibar','extra','servizio') then p_fonte else 'extra' end)
  returning * into a;
  return a;
end $$;
create or replace function public.os_addebito_togli(p_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare a public.os_addebiti;
begin
  select * into a from public.os_addebiti where id = p_id;
  if a.id is null or not public.os_puo(a.owner_id) then raise exception 'Togliere un addebito: accoglienza, chef de rang, maître e admin'; end if;
  delete from public.os_addebiti where id = a.id;
  return true;
end $$;
revoke all on function public.os_addebita(uuid, text, numeric, text), public.os_addebito_togli(uuid) from public;
grant execute on function public.os_addebita(uuid, text, numeric, text), public.os_addebito_togli(uuid) to authenticated;

-- scarica cantina e bar per una voce della carta venduta in camera (come una comanda del Servizio)
create or replace function public.os_scarica(p_carta uuid, p_qta int, p_rif uuid, p_nota text)
returns void language plpgsql security definer set search_path = public as $$
declare c public.sv_carta;
begin
  select * into c from public.sv_carta where id = p_carta;
  if c.id is null then return; end if;
  if c.vino_id is not null and to_regprocedure('public.ca_muovi(uuid,text,integer,integer,text,uuid,boolean)') is not null then
    if c.calice then perform public.ca_muovi(c.vino_id, 'calice', 0, p_qta, p_nota, p_rif, false);
    else perform public.ca_muovi(c.vino_id, 'vendita', p_qta, 0, p_nota, p_rif, false); end if;
  end if;
  if (c.bar_drink_id is not null or c.bar_bott_id is not null) and to_regprocedure('public.ba_da_carta(uuid,integer,uuid,text)') is not null then
    perform public.ba_da_carta(p_carta, p_qta, p_rif, p_nota);
  end if;
end $$;
create or replace function public.os_scarica_annulla(p_rif uuid)
returns void language plpgsql security definer set search_path = public as $$
declare m record;
begin
  if to_regclass('public.ca_movimenti') is not null then
    for m in select * from public.ca_movimenti where riga_id = p_rif loop
      update public.ca_vini set bottiglie = bottiglie - m.bottiglie, calici_aperti = greatest(0, calici_aperti - m.calici) where id = m.vino_id;
      delete from public.ca_movimenti where id = m.id;
    end loop;
  end if;
  if to_regprocedure('public.ba_annulla(uuid)') is not null then perform public.ba_annulla(p_rif); end if;
end $$;
revoke all on function public.os_scarica(uuid, int, uuid, text), public.os_scarica_annulla(uuid) from public, anon, authenticated;

-- room dining: l'ordine dalla carta (i prezzi li prende dalla carta, non dal telefono), lo scarico di cantina e bar,
-- l'addebito in camera e, se lo copre il pacchetto (colazione in camera, credito…), la parte inclusa
create or replace function public.os_ordina(p_owner uuid, p_dati jsonb)
returns public.os_ordini language plpgsql security definer set search_path = public as $$
declare o public.os_ordini; s public.os_soggiorni; x jsonb; c public.sv_carta; v_righe jsonb := '[]'::jsonb; tot numeric := 0; q int; pr numeric; nm text; cam text; voce jsonb; inc numeric := 0; g date;
begin
  if not public.wl_can_read(p_owner) then raise exception 'Non fai parte di questa sala'; end if;
  g := coalesce(nullif(p_dati->>'giorno', '')::date, current_date);
  if public.wl_path_owner(p_dati->>'soggiorno_id') is not null then
    select * into s from public.os_soggiorni where id = public.wl_path_owner(p_dati->>'soggiorno_id') and owner_id = p_owner;
    if s.id is null then raise exception 'Soggiorno non trovato'; end if;
  end if;
  cam := coalesce(nullif(trim(p_dati->>'camera'), ''), (select num from public.os_camere where id = s.camera_id));
  if cam is null then raise exception 'Manca la camera'; end if;
  for x in select * from jsonb_array_elements(coalesce(p_dati->'righe', '[]'::jsonb)) loop
    c := null;
    if public.wl_path_owner(x->>'carta_id') is not null then select * into c from public.sv_carta where id = public.wl_path_owner(x->>'carta_id') and owner_id = p_owner; end if;
    nm := coalesce(c.nome, nullif(trim(x->>'nome'), '')); if nm is null then continue; end if;
    q := greatest(least(coalesce(nullif(x->>'qta', '')::int, 1), 99), 1);
    pr := coalesce(c.prezzo, nullif(x->>'prezzo', '')::numeric, 0);
    v_righe := v_righe || jsonb_build_object('carta_id', c.id, 'nome', left(nm, 80), 'qta', q, 'prezzo', pr, 'portata', coalesce(c.portata, 1), 'note', nullif(trim(x->>'note'), ''));
    tot := tot + q * pr;
  end loop;
  if jsonb_array_length(v_righe) = 0 then raise exception 'L''ordine è vuoto'; end if;
  insert into public.os_ordini(owner_id, soggiorno_id, camera, ospiti, righe, per_le, note, allergie, totale)
  values (p_owner, s.id, left(cam, 12), greatest(least(coalesce(nullif(p_dati->>'ospiti', '')::int, 1), 20), 1), v_righe, nullif(p_dati->>'per_le', '')::timestamptz,
          nullif(trim(p_dati->>'note'), ''), coalesce(array(select distinct x2 from jsonb_array_elements_text(coalesce(p_dati->'allergie', '[]'::jsonb)) x2 where x2 <> ''), '{}') || coalesce(s.allergie, '{}'), round(tot, 2))
  returning * into o;
  update public.os_ordini set allergie = array(select distinct x3 from unnest(os_ordini.allergie) x3 order by 1) where id = o.id returning * into o;
  for x in select * from jsonb_array_elements(v_righe) loop
    if x->>'carta_id' is not null then perform public.os_scarica((x->>'carta_id')::uuid, (x->>'qta')::int, o.id, 'Camera ' || cam); end if;
  end loop;
  if s.id is not null then
    if nullif(p_dati->>'incluso_voce', '') is not null then
      select v into voce from jsonb_array_elements(public.os_voci(s.id)) v where v->>'k' = p_dati->>'incluso_voce' limit 1;
      if voce is not null then
        inc := case when coalesce(nullif(voce->>'valore', '')::numeric, 0) > 0 then least(tot, (voce->>'valore')::numeric) else tot end;
        insert into public.os_uso(owner_id, soggiorno_id, voce, giorno, qta, rif, nota) values (p_owner, s.id, voce->>'k', g, 1, o.id, 'Room dining');
        insert into public.os_addebiti(owner_id, soggiorno_id, descrizione, importo, fonte, incluso, rif) values (p_owner, s.id, left('Room dining · ' || coalesce(voce->>'nome', 'incluso'), 120), round(inc, 2), 'room_dining', true, o.id);
      end if;
    end if;
    if tot - inc > 0 then insert into public.os_addebiti(owner_id, soggiorno_id, descrizione, importo, fonte, rif) values (p_owner, s.id, 'Room dining', round(tot - inc, 2), 'room_dining', o.id); end if;
    update public.os_ordini set incluso = inc > 0 where id = o.id returning * into o;
  end if;
  perform public.os_evento(p_owner, 'room', 'avviso', 'Room dining: camera ' || cam,
    (select string_agg((r->>'qta') || '× ' || (r->>'nome'), ', ') from jsonb_array_elements(v_righe) r) || case when o.per_le is not null then ' · per le ' || to_char(o.per_le at time zone 'Europe/Rome', 'HH24:MI') else '' end, cam, o.id);
  return o;
end $$;
-- l'ordine va avanti (in preparazione, in consegna, consegnato) o si annulla: annullato, tornano cantina e bar e sparisce dal conto
create or replace function public.os_ordine_stato(p_id uuid, p_stato text)
returns public.os_ordini language plpgsql security definer set search_path = public as $$
declare o public.os_ordini;
begin
  select * into o from public.os_ordini where id = p_id for update;
  if o.id is null or not public.wl_can_read(o.owner_id) then raise exception 'Ordine non trovato'; end if;
  if p_stato not in ('ricevuto','preparazione','in_consegna','consegnato','annullato') then raise exception 'Stato non valido'; end if;
  if o.stato = 'annullato' then raise exception 'L''ordine è già annullato'; end if;
  if p_stato = 'annullato' then
    if o.stato = 'consegnato' and not public.os_puo(o.owner_id) then raise exception 'Un ordine consegnato lo annulla chi gestisce i soggiorni'; end if;
    perform public.os_scarica_annulla(o.id);
    delete from public.os_addebiti where rif = o.id;
    delete from public.os_uso where rif = o.id;
  end if;
  update public.os_ordini set stato = p_stato, stato_il = now(), consegnato_il = case when p_stato = 'consegnato' then now() else consegnato_il end where id = o.id returning * into o;
  return o;
end $$;
revoke all on function public.os_ordina(uuid, jsonb), public.os_ordine_stato(uuid, text) from public;
grant execute on function public.os_ordina(uuid, jsonb), public.os_ordine_stato(uuid, text) to authenticated;

-- la cena del soggiorno nelle Prenotazioni: con la scheda ospite, le allergie, la camera e il pacchetto
create or replace function public.os_prenota_cena(p_soggiorno uuid, p_giorno date, p_ora time, p_coperti int default null, p_note text default null)
returns public.pr_prenotazioni language plpgsql security definer set search_path = public as $$
declare s public.os_soggiorni; p public.pr_prenotazioni; num text; pac text; inc boolean;
begin
  select * into s from public.os_soggiorni where id = p_soggiorno;
  if s.id is null or not public.wl_can_read(s.owner_id) then raise exception 'Soggiorno non trovato'; end if;
  if s.stato in ('partito','annullato') then raise exception 'Il soggiorno è chiuso'; end if;
  select c.num into num from public.os_camere c where c.id = s.camera_id;
  select k.nome, exists (select 1 from jsonb_array_elements(k.voci || s.extra) v where v->>'tipo' = 'cena') into pac, inc from public.os_pacchetti k where k.id = s.pacchetto_id;
  if pac is null then inc := exists (select 1 from jsonb_array_elements(s.extra) v where v->>'tipo' = 'cena'); end if;
  insert into public.pr_prenotazioni(owner_id, giorno, ora, coperti, nome, telefono, email, ospite_id, soggiorno_id, stato, tipo, canale, occasione, allergie, note)
  values (s.owner_id, p_giorno, p_ora, greatest(least(coalesce(p_coperti, s.adulti + s.bambini), 200), 1), s.nome, s.telefono, s.email, s.ospite_id, s.id, 'confermata',
          case when s.vip then 'vip' else 'standard' end, 'Hotel', s.occasione, s.allergie,
          concat_ws(' · ', 'Camera ' || coalesce(num, 'da assegnare'), case when inc then coalesce(pac, 'Pacchetto') || ': cena inclusa' else pac end, nullif(trim(s.preferenze), ''), nullif(trim(p_note), '')))
  returning * into p;
  return p;
end $$;
revoke all on function public.os_prenota_cena(uuid, date, time, int, text) from public;
grant execute on function public.os_prenota_cena(uuid, date, time, int, text) to authenticated;

-- quando la cena di un ospite in casa diventa un tavolo, il tavolo sa di che camera è (per il conto in camera)
create or replace function public.os_pren_seduta() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.sv_sedute set soggiorno_id = new.soggiorno_id, camera = (select c.num from public.os_soggiorni s join public.os_camere c on c.id = s.camera_id where s.id = new.soggiorno_id)
   where id = new.seduta_id and soggiorno_id is distinct from new.soggiorno_id;
  return new;
end $$;
drop trigger if exists os_pren_seduta on public.pr_prenotazioni;
create trigger os_pren_seduta after insert or update of seduta_id on public.pr_prenotazioni for each row
  when (new.soggiorno_id is not null and new.seduta_id is not null) execute function public.os_pren_seduta();

-- per il Servizio: gli ospiti in casa, con i servizi inclusi e quelli già usati oggi
create or replace function public.os_in_casa(p_owner uuid, p_giorno date)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not public.wl_can_read(p_owner) then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object(
      'id', s.id, 'nome', s.nome, 'camera', c.num, 'arrivo', s.arrivo, 'partenza', s.partenza, 'adulti', s.adulti, 'bambini', s.bambini, 'allergie', s.allergie, 'vip', s.vip,
      'pacchetto', k.nome, 'voci', public.os_voci(s.id),
      'usati_oggi', coalesce((select jsonb_agg(u.voce) from public.os_uso u where u.soggiorno_id = s.id and u.giorno = p_giorno), '[]'::jsonb),
      'usati', coalesce((select jsonb_agg(u.voce) from public.os_uso u where u.soggiorno_id = s.id), '[]'::jsonb)) order by c.ordine, c.num)
    from public.os_soggiorni s left join public.os_camere c on c.id = s.camera_id left join public.os_pacchetti k on k.id = s.pacchetto_id
    where s.owner_id = p_owner and s.stato = 'arrivato'), '[]'::jsonb) end;
$$;
revoke all on function public.os_in_casa(uuid, date) from public;
grant execute on function public.os_in_casa(uuid, date) to authenticated;

-- il conto di un tavolo va in camera: la parte coperta dal pacchetto (la cena inclusa: di solito i piatti) si vede ma non si paga,
-- il resto (di solito le bevande) va nel conto della camera; il tavolo si chiude come pagato
create or replace function public.os_tavolo_in_camera(p_seduta uuid, p_soggiorno uuid, p_voce text default null, p_addebito numeric default null, p_giorno date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare se public.sv_sedute; s public.os_soggiorni; dov numeric; voce jsonb; inc numeric := 0; carico numeric; cam text; g date := coalesce(p_giorno, current_date);
begin
  select * into se from public.sv_sedute where id = p_seduta;
  if se.id is null or not public.wl_can_read(se.owner_id) then raise exception 'Tavolo non trovato'; end if;
  if se.stato = 'chiuso' then raise exception 'Il tavolo è già chiuso'; end if;
  select * into s from public.os_soggiorni where id = p_soggiorno and owner_id = se.owner_id;
  if s.id is null or s.stato <> 'arrivato' then raise exception 'Questa camera non risulta in casa'; end if;
  select num into cam from public.os_camere where id = s.camera_id;
  dov := coalesce(se.totale, (select sum(qta * coalesce(prezzo, 0)) filter (where omaggio is null) from public.sv_righe where seduta_id = se.id), 0);
  if nullif(p_voce, '') is not null then
    select v into voce from jsonb_array_elements(public.os_voci(s.id)) v where v->>'k' = p_voce limit 1;
    if voce is null then raise exception 'Questo servizio non è nel soggiorno'; end if;
    inc := greatest(dov - greatest(coalesce(p_addebito, 0), 0), 0);
    if coalesce(nullif(voce->>'valore', '')::numeric, 0) > 0 then inc := least(inc, (voce->>'valore')::numeric); end if;
    -- solo se il pacchetto copre davvero qualcosa (un tavolo di sole bevande non consuma la cena inclusa)
    if inc > 0 then
      insert into public.os_uso(owner_id, soggiorno_id, voce, giorno, qta, rif, nota) values (s.owner_id, s.id, voce->>'k', g, se.coperti, se.id, 'Tavolo ' || coalesce(se.tavolo_num, ''));
      insert into public.os_addebiti(owner_id, soggiorno_id, descrizione, importo, fonte, incluso, rif)
      values (s.owner_id, s.id, left(coalesce(voce->>'nome', 'Incluso') || ' · tavolo ' || coalesce(se.tavolo_num, ''), 120), round(inc, 2), 'ristorante', true, se.id);
    end if;
  end if;
  carico := round(dov - inc, 2);
  if carico > 0 then
    insert into public.os_addebiti(owner_id, soggiorno_id, descrizione, importo, fonte, rif) values (s.owner_id, s.id, 'Ristorante · tavolo ' || coalesce(se.tavolo_num, ''), carico, 'ristorante', se.id);
  end if;
  update public.sv_sedute set soggiorno_id = s.id, camera = cam where id = se.id;
  perform public.sv_paga(se.id, dov, null, null);
  return jsonb_build_object('camera', cam, 'nome', s.nome, 'totale', dov, 'incluso', inc, 'addebitato', carico);
end $$;
revoke all on function public.os_tavolo_in_camera(uuid, uuid, text, numeric, date) from public;
grant execute on function public.os_tavolo_in_camera(uuid, uuid, text, numeric, date) to authenticated;

-- dati demo: un piccolo albergo in Costiera, con arrivi, partenze e ospiti in casa oggi
create or replace function public.os_demo(p_owner uuid, p_togli boolean default false)
returns int language plpgsql security definer set search_path = public as $$
declare n int; pb uuid; pm uuid; pr uuid; pp uuid; pw uuid; s1 uuid; s2 uuid; s4 uuid; s5 uuid; c public.sv_carta;
begin
  if not public.wl_is_admin(p_owner) then raise exception 'Solo maître e admin'; end if;
  delete from public.os_ordini where owner_id = p_owner and demo;
  delete from public.os_richieste where owner_id = p_owner and demo;
  delete from public.os_soggiorni where owner_id = p_owner and demo;
  delete from public.os_pacchetti where owner_id = p_owner and demo;
  delete from public.os_camere where owner_id = p_owner and demo;
  if p_togli then return 0; end if;
  insert into public.os_camere(owner_id, num, tipo, piano, posti, stato, note, ordine, demo) values
    (p_owner, '101', 'Classic', '1', 2, 'pronta', null, 1, true), (p_owner, '102', 'Classic', '1', 2, 'pronta', null, 2, true),
    (p_owner, '103', 'Classic', '1', 2, 'fuori_servizio', 'Perdita al bagno: idraulico domattina', 3, true), (p_owner, '104', 'Deluxe vista mare', '1', 2, 'in_pulizia', null, 4, true),
    (p_owner, '105', 'Family', '1', 4, 'da_rifare', null, 5, true), (p_owner, '106', 'Deluxe vista mare', '1', 2, 'pronta', null, 6, true),
    (p_owner, '201', 'Deluxe vista mare', '2', 2, 'pronta', null, 7, true), (p_owner, '202', 'Deluxe vista mare', '2', 2, 'pronta', null, 8, true),
    (p_owner, '203', 'Junior Suite', '2', 3, 'pronta', null, 9, true), (p_owner, '204', 'Junior Suite', '2', 3, 'pronta', null, 10, true),
    (p_owner, '301', 'Suite con terrazza', '3', 2, 'pronta', null, 11, true), (p_owner, '302', 'Suite con terrazza', '3', 2, 'pronta', null, 12, true)
  on conflict (owner_id, num) do nothing;
  insert into public.os_pacchetti(owner_id, nome, descrizione, prezzo, colore, voci, ordine, demo) values
    (p_owner, 'Bed & Breakfast', 'Camera e colazione', null, '#7C8A78', '[{"k":"b1","tipo":"colazione","nome":"Colazione","quando":"ogni_giorno","qta":1,"persona":true}]', 1, true) returning id into pb;
  insert into public.os_pacchetti(owner_id, nome, descrizione, prezzo, colore, voci, ordine, demo) values
    (p_owner, 'Mezza pensione', 'Colazione e cena al ristorante (bevande escluse)', 90, '#2A4FA5', '[{"k":"m1","tipo":"colazione","nome":"Colazione","quando":"ogni_giorno","qta":1,"persona":true},{"k":"m2","tipo":"cena","nome":"Cena al ristorante","quando":"ogni_giorno","qta":1,"persona":true},{"k":"m3","tipo":"amenity","nome":"Frutta di benvenuto in camera","quando":"arrivo","qta":1}]', 2, true) returning id into pm;
  insert into public.os_pacchetti(owner_id, nome, descrizione, prezzo, colore, voci, ordine, demo) values
    (p_owner, 'Romantico', 'Bollicine in camera, colazione in terrazza, una cena degustazione', 220, '#B0485E', '[{"k":"r1","tipo":"room_dining","nome":"Colazione in camera","quando":"ogni_giorno","qta":1,"persona":true},{"k":"r2","tipo":"amenity","nome":"Franciacorta e fragole in camera","quando":"arrivo","qta":1},{"k":"r3","tipo":"cena","nome":"Cena degustazione","quando":"una_volta","qta":1,"persona":true},{"k":"r4","tipo":"altro","nome":"Late check-out alle 14","quando":"partenza","qta":1}]', 3, true) returning id into pr;
  insert into public.os_pacchetti(owner_id, nome, descrizione, prezzo, colore, voci, ordine, demo) values
    (p_owner, 'Pensione completa', 'Colazione, pranzo e cena', 150, '#3D7A4A', '[{"k":"f1","tipo":"colazione","nome":"Colazione","quando":"ogni_giorno","qta":1,"persona":true},{"k":"f2","tipo":"pranzo","nome":"Pranzo a bordo piscina","quando":"ogni_giorno","qta":1,"persona":true},{"k":"f3","tipo":"cena","nome":"Cena al ristorante","quando":"ogni_giorno","qta":1,"persona":true}]', 4, true) returning id into pp;
  insert into public.os_pacchetti(owner_id, nome, descrizione, prezzo, colore, voci, ordine, demo) values
    (p_owner, 'Benessere', 'Colazione, massaggio e credito al bar', 120, '#C98A2B', '[{"k":"w1","tipo":"colazione","nome":"Colazione","quando":"ogni_giorno","qta":1,"persona":true},{"k":"w2","tipo":"spa","nome":"Massaggio 50′","quando":"una_volta","qta":1,"persona":true},{"k":"w3","tipo":"credito","nome":"Credito bar","quando":"una_volta","qta":1,"valore":40}]', 5, true) returning id into pw;
  -- in casa da due giorni, coppia in luna di miele
  insert into public.os_soggiorni(owner_id, camera_id, pacchetto_id, nome, telefono, lingua, arrivo, partenza, adulti, stato, arrivato_il, occasione, allergie, preferenze, demo)
    select p_owner, id, pr, 'Mr. & Mrs. Taylor', '+44 7700 900123', 'Inglese', current_date - 2, current_date + 2, 2, 'arrivato', now() - interval '2 days', 'Luna di miele', '{latte}', 'Tavolo in terrazza, al tramonto', true
    from public.os_camere where owner_id = p_owner and num = '301' and demo returning id into s1;
  -- arrivi di oggi
  insert into public.os_soggiorni(owner_id, camera_id, pacchetto_id, nome, telefono, lingua, arrivo, partenza, adulti, ora_arrivo, vip, preferenze, note, demo)
    select p_owner, id, pm, 'Laura Conti', '+39 347 555 8899', 'Italiano', current_date, current_date + 3, 2, '15:30', true, 'Ama i bianchi campani', 'Cliente storica del ristorante', true
    from public.os_camere where owner_id = p_owner and num = '204' and demo returning id into s2;
  insert into public.os_soggiorni(owner_id, camera_id, pacchetto_id, nome, telefono, lingua, arrivo, partenza, adulti, bambini, ora_arrivo, allergie, note, demo)
    select p_owner, id, pm, 'Famiglia Müller', '+49 151 2345 6789', 'Tedesco', current_date, current_date + 5, 2, 2, '17:00', '{frutta a guscio}', 'Lettino per la bimba di 2 anni', true
    from public.os_camere where owner_id = p_owner and num = '105' and demo;
  -- parte oggi
  insert into public.os_soggiorni(owner_id, camera_id, pacchetto_id, nome, telefono, lingua, arrivo, partenza, adulti, stato, arrivato_il, demo)
    select p_owner, id, pb, 'Dupont', '+33 6 12 34 56 78', 'Francese', current_date - 3, current_date, 2, 'arrivato', now() - interval '3 days', true
    from public.os_camere where owner_id = p_owner and num = '202' and demo returning id into s4;
  -- pensione completa, celiaco
  insert into public.os_soggiorni(owner_id, camera_id, pacchetto_id, nome, telefono, lingua, arrivo, partenza, adulti, stato, arrivato_il, allergie, demo)
    select p_owner, id, pp, 'Marco Rossi', '+39 333 123 4567', 'Italiano', current_date - 1, current_date + 4, 2, 'arrivato', now() - interval '1 day', '{glutine}', true
    from public.os_camere where owner_id = p_owner and num = '106' and demo returning id into s5;
  -- in arrivo nei prossimi giorni
  insert into public.os_soggiorni(owner_id, pacchetto_id, nome, lingua, arrivo, partenza, adulti, ora_arrivo, demo) values
    (p_owner, pb, 'Yamamoto', 'Inglese', current_date + 1, current_date + 4, 2, '14:00', true),
    (p_owner, pw, 'Giulia Bianchi', 'Italiano', current_date + 2, current_date + 5, 1, null, true);
  -- servizi già goduti
  insert into public.os_uso(owner_id, soggiorno_id, voce, giorno, qta, nota, demo) values
    (p_owner, s1, 'r2', current_date - 2, 1, null, true), (p_owner, s1, 'r1', current_date - 1, 2, null, true), (p_owner, s1, 'r3', current_date - 1, 2, 'Tavolo D11', true),
    (p_owner, s4, 'b1', current_date - 2, 2, null, true), (p_owner, s4, 'b1', current_date - 1, 2, null, true), (p_owner, s4, 'b1', current_date, 2, null, true),
    (p_owner, s5, 'f1', current_date, 2, null, true), (p_owner, s5, 'f3', current_date - 1, 2, 'Tavolo D6', true);
  insert into public.os_addebiti(owner_id, soggiorno_id, at, descrizione, importo, fonte, incluso, demo) values
    (p_owner, s4, now() - interval '2 days 3 hours', 'Bar · 2 Aperol Spritz', 24, 'bar', false, true),
    (p_owner, s4, now() - interval '1 day 2 hours', 'Room dining', 54, 'room_dining', false, true),
    (p_owner, s4, now() - interval '20 hours', 'Minibar', 18, 'minibar', false, true),
    (p_owner, s1, now() - interval '1 day 4 hours', 'Cena degustazione · tavolo D11', 260, 'ristorante', true, true),
    (p_owner, s1, now() - interval '1 day 4 hours', 'Ristorante · tavolo D11', 140, 'ristorante', false, true),
    (p_owner, s5, now() - interval '20 hours', 'Cena al ristorante · tavolo D6', 150, 'ristorante', true, true);
  -- la cena di stasera di Rossi, già nelle Prenotazioni
  if to_regclass('public.pr_prenotazioni') is not null then
    insert into public.pr_prenotazioni(owner_id, giorno, ora, coperti, nome, telefono, soggiorno_id, stato, tipo, canale, allergie, note, demo)
    values (p_owner, current_date, '20:30', 2, 'Marco Rossi', '+39 333 123 4567', s5, 'confermata', 'standard', 'Hotel', '{glutine}', 'Camera 106 · Pensione completa: cena inclusa', true);
  end if;
  -- room dining in corso
  select * into c from public.sv_carta where owner_id = p_owner and attivo and portata between 1 and 4 order by portata desc, ordine limit 1;
  insert into public.os_ordini(owner_id, soggiorno_id, camera, ospiti, righe, stato, stato_il, allergie, totale, created_at, demo)
    select p_owner, s1, '301', 2, jsonb_build_array(jsonb_build_object('carta_id', c.id, 'nome', c.nome, 'qta', 2, 'prezzo', c.prezzo, 'portata', c.portata), jsonb_build_object('nome', 'Acqua minerale', 'qta', 1, 'prezzo', 4, 'portata', 0)),
      'preparazione', now() - interval '6 minutes', '{latte}', 2 * coalesce(c.prezzo, 0) + 4, now() - interval '14 minutes', true where c.id is not null;
  insert into public.os_ordini(owner_id, soggiorno_id, camera, ospiti, righe, stato, per_le, allergie, totale, created_at, demo)
    values (p_owner, s5, '106', 2, '[{"nome":"Club sandwich senza glutine","qta":1,"prezzo":22,"portata":1},{"nome":"Acqua minerale","qta":2,"prezzo":4,"portata":0}]', 'ricevuto', now() + interval '25 minutes', '{glutine}', 30, now() - interval '3 minutes', true);
  -- v2: una camera «non disturbare», un late check-out, richieste e un guasto aperti, una sveglia
  update public.os_camere set nd = true where owner_id = p_owner and demo and num = '301';
  update public.os_soggiorni set late_checkout = '13:00' where owner_id = p_owner and demo and partenza = current_date and stato = 'arrivato' and id = (select id from public.os_soggiorni where owner_id = p_owner and demo and partenza = current_date and stato = 'arrivato' order by nome limit 1);
  insert into public.os_richieste(owner_id, camera_id, soggiorno_id, tipo, testo, giorno, ora, created_by, demo)
    select p_owner, cm.id, (select so.id from public.os_soggiorni so where so.camera_id = cm.id and so.stato = 'arrivato' limit 1), x.t, x.tx, current_date + x.g, x.o, p_owner, true
      from (values ('106','richiesta','Due cuscini in più e un accappatoio piccolo',0,null),('203','guasto','La luce del bagno sfarfalla',0,null),('106','sveglia','Sveglia e colazione in camera',1,'07:30'),('301','transfer','Taxi per il porto di Amalfi',1,'10:15')) x(n, t, tx, g, o)
      join public.os_camere cm on cm.owner_id = p_owner and cm.demo and cm.num = x.n;
  select count(*) into n from public.os_soggiorni where owner_id = p_owner and demo;
  return n;
end $$;
revoke all on function public.os_demo(uuid, boolean) from public;
grant execute on function public.os_demo(uuid, boolean) to authenticated;

do $$ declare t text; begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['os_camere','os_soggiorni','os_ordini','os_uso','os_addebiti','os_pacchetti','os_richieste'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

insert into public.sala_schema(file, versione) values ('ospitalita', 2) on conflict (file) do update set versione = excluded.versione, at = now();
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
    if coalesce(current_setting('br.zitto', true), '') = '1' then return new; end if;   -- un vino aggiunto dalla Cantina non è un briefing pubblicato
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
      ('ca_movimenti', 'vino_id', 'ca_vini'), ('sv_carta', 'vino_id', 'ca_vini'), ('br_check_fatti', 'voce_id', 'br_check_voci'),
      ('ba_movimenti', 'bottiglia_id', 'ba_bottiglie'), ('ba_bic_mov', 'bicchiere_id', 'ba_bicchieri'), ('sv_carta', 'bar_drink_id', 'ba_drink'), ('sv_carta', 'bar_bott_id', 'ba_bottiglie'),
      ('os_soggiorni', 'camera_id', 'os_camere'), ('os_soggiorni', 'pacchetto_id', 'os_pacchetti'), ('os_soggiorni', 'ospite_id', 'pr_ospiti'), ('os_uso', 'soggiorno_id', 'os_soggiorni'),
      ('os_addebiti', 'soggiorno_id', 'os_soggiorni'), ('os_ordini', 'soggiorno_id', 'os_soggiorni'), ('pr_prenotazioni', 'soggiorno_id', 'os_soggiorni'), ('sv_sedute', 'soggiorno_id', 'os_soggiorni')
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
