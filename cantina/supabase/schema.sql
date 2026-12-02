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
-- ═══ Fine: se vedi questa riga hai copiato tutto ═══
