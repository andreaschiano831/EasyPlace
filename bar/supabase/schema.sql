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
-- ═══ Fine: se vedi questa riga hai copiato tutto ═══
