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
-- ═══ Fine: se vedi questa riga hai copiato tutto ═══
