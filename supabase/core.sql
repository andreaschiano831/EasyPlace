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
