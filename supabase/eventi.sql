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
-- ═══ Fine: se vedi questa riga hai copiato tutto ═══
