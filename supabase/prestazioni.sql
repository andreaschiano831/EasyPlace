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
