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
-- ═══ Fine: se vedi questa riga hai copiato tutto ═══
