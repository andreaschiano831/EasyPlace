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
