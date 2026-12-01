#!/usr/bin/env bash
# Controllo degli SQL su un database vuoto: supabase/tutto.sql due volte (deve essere rilanciabile),
# poi prove dei permessi e del flusso di servizio. Serve un Postgres raggiungibile con psql.
set -euo pipefail
cd "$(dirname "$0")/.."
DB="${DB:-sala_prova}"
node scripts/sql.mjs >/dev/null
psql -q -d postgres -c "drop database if exists $DB" -c "create database $DB" >/dev/null
P="psql -q -X -v ON_ERROR_STOP=1 -d $DB"
$P -f tests/supabase-finto.sql >/dev/null
for giro in 1 2; do $P -f supabase/tutto.sql >/dev/null 2>/tmp/sql_err || { echo "✗ supabase/tutto.sql (giro $giro)"; grep -v NOTICE /tmp/sql_err | head -5; exit 1; }; done
echo "✓ supabase/tutto.sql applicato due volte"
{ cat supabase/tutto.sql; } > /tmp/sp_uno.sql
$P -1 -f /tmp/sp_uno.sql >/dev/null 2>/tmp/sql_err || { echo "✗ tutto.sql in una sola transazione"; grep -v NOTICE /tmp/sql_err | head -5; exit 1; }
echo "✓ anche in una sola transazione (come l'editor di Supabase)"
CAPO=11111111-1111-1111-1111-111111111111; COMMIS=22222222-2222-2222-2222-222222222222
asx() { psql -X -At -d $DB -c "set request.jwt.claim.sub='$1'; set request.jwt.claims='{\"email\":\"$2\"}'; set role authenticated; $3" 2>&1; }
as() { psql -X -At -v ON_ERROR_STOP=1 -d $DB -c "set request.jwt.claim.sub='$1'; set request.jwt.claims='{\"email\":\"$2\"}'; set role authenticated; $3" 2>&1 | tail -1; }
chk() { if [ "$2" = "$3" ]; then echo "✓ $1"; else echo "✗ $1: atteso «$3», ottenuto «$2»"; exit 1; fi; }
# il titolare carica la sala demo
r=$(as $CAPO capo@x.it "select (public.sala_demo_carica('$CAPO'))->>'tavoli'"); chk "sala demo: 16 tavoli" "$r" "16"
r=$(as $CAPO capo@x.it "select jsonb_array_length((public.sv_stato('$CAPO'))->'sedute')"); chk "sv_stato: 3 tavoli aperti" "$r" "3"
# il commis non vede niente finché non è in brigata
r=$(as $COMMIS commis@x.it "select jsonb_array_length((public.sv_stato('$CAPO'))->'tavoli')"); chk "estraneo: non vede i tavoli" "$r" "0"
r=$(asx $COMMIS commis@x.it "select public.sv_apri((select id from public.sv_tavoli where num='D1'), 2)" | grep -c "non trovato\|Non fai parte" || true); chk "estraneo: non apre tavoli" "$r" "1"
as $CAPO capo@x.it "insert into public.brigata(owner_id,email,role,status) values ('$CAPO','commis@x.it','commis','invited') on conflict do nothing" >/dev/null
r=$(as $COMMIS commis@x.it "select count(*) from public.brigata_mine()"); chk "commis: invito attivato al login" "$r" "1"
r=$(as $COMMIS commis@x.it "select jsonb_array_length((public.sv_stato('$CAPO'))->'tavoli')"); chk "commis: vede i 16 tavoli" "$r" "16"
# servizio completo fatto dal commis
S=$(as $COMMIS commis@x.it "select (public.sv_apri((select id from public.sv_tavoli where num='D1' and owner_id='$CAPO'), 2, 'Verdi', null, '{glutine}')).id")
r=$(asx $COMMIS commis@x.it "select public.sv_apri((select id from public.sv_tavoli where num='D1' and owner_id='$CAPO'), 2)" | grep -c "già aperto" || true); chk "un tavolo aperto non si apre due volte" "$r" "1"
as $COMMIS commis@x.it "insert into public.sv_righe(owner_id,seduta_id,nome,qta,prezzo,portata) values ('$CAPO','$S','Parmigiana',2,18,1),('$CAPO','$S','Linguine',2,26,2),('$CAPO','$S','Acqua',1,4,0)" >/dev/null
r=$(as $COMMIS commis@x.it "select public.sv_marcia('$S', 1)"); chk "marcia 1ª: parte acqua e antipasti (2 righe)" "$r" "2"
r=$(as $COMMIS commis@x.it "select public.sv_servito('$S', 1)"); chk "1ª servita" "$r" "1"
r=$(asx $COMMIS commis@x.it "delete from public.sv_righe where seduta_id='$S' and nome='Parmigiana' returning 1" | grep -c "^1$" || true); chk "commis: non toglie una riga già uscita" "$r" "0"
r=$(as $COMMIS commis@x.it "select (public.sv_conto('$S')).totale"); chk "conto: 2×18 + 2×26 + 4 = 92" "$r" "92.00"
r=$(as $COMMIS commis@x.it "select (public.sv_riapri('$S')).stato"); chk "conto riaperto" "$r" "seduto"
r=$(as $COMMIS commis@x.it "select (public.sv_sposta('$S', (select id from public.sv_tavoli where num='D2' and owner_id='$CAPO'))).tavolo_num"); chk "spostato su D2" "$r" "D2"
r=$(as $COMMIS commis@x.it "select da_riapparecchiare from public.sv_tavoli where num='D1' and owner_id='$CAPO'"); chk "D1 da riapparecchiare dopo lo spostamento" "$r" "t"
r=$(as $COMMIS commis@x.it "select (public.sv_conto('$S', true, 90)).stato"); chk "tavolo chiuso con totale scontato" "$r" "chiuso"
r=$(asx $COMMIS commis@x.it "insert into public.sv_righe(owner_id,seduta_id,nome) values ('$CAPO','$S','Caffè')" | grep -c "già chiuso" || true); chk "niente comande su un tavolo chiuso" "$r" "1"
r=$(as $COMMIS commis@x.it "select (public.sv_stato('$CAPO'))->'oggi'->>'incasso'"); chk "incasso di oggi" "$r" "90.00"
# permessi sul disegno e sulla carta
r=$(asx $COMMIS commis@x.it "update public.sv_tavoli set x=1 where owner_id='$CAPO' returning 1" | grep -c "^1$" || true); chk "commis: non sposta i tavoli" "$r" "0"
r=$(asx $COMMIS commis@x.it "update public.sv_carta set prezzo=1 where owner_id='$CAPO' returning 1" | grep -c "^1$" || true); chk "commis: non cambia i prezzi" "$r" "0"
as $CAPO capo@x.it "update public.brigata set role='maitre' where email='commis@x.it'" >/dev/null
r=$(as $COMMIS commis@x.it "select public.sv_posiziona('$CAPO', jsonb_build_array(jsonb_build_object('id',(select id from public.sv_tavoli where num='D1' and owner_id='$CAPO'),'x',33,'y',44)))"); chk "maître: ridisegna la sala" "$r" "1"
as $CAPO capo@x.it "update public.brigata set role='commis' where email='commis@x.it'" >/dev/null
# ── prenotazioni: l'arrivo apre il tavolo, la chiusura conta la visita ──
r=$(as $CAPO capo@x.it "select count(*) from public.pr_prenotazioni where owner_id='$CAPO' and demo"); chk "prenotazioni demo" "$r" "7"
P=$(as $CAPO capo@x.it "select id from public.pr_prenotazioni where nome='Laura Conti' and owner_id='$CAPO'")
r=$(as $COMMIS commis@x.it "select (public.pr_arrivo('$P'))->>'tavolo'"); chk "arrivo: si apre D4" "$r" "D4"
r=$(as $COMMIS commis@x.it "select stato from public.pr_prenotazioni where id='$P'"); chk "prenotazione arrivata" "$r" "arrivata"
SD=$(as $COMMIS commis@x.it "select seduta_id from public.pr_prenotazioni where id='$P'")
r=$(as $COMMIS commis@x.it "select (public.sv_conto('$SD', true, 200)).stato"); chk "chiusura del tavolo della prenotazione" "$r" "chiuso"
r=$(as $COMMIS commis@x.it "select visite||'/'||spesa from public.pr_ospiti where nome='Laura Conti' and owner_id='$CAPO'"); chk "ospite: visita e spesa contate" "$r" "13/4820.00"
P2=$(as $CAPO capo@x.it "select id from public.pr_prenotazioni where nome='Greco' and owner_id='$CAPO'")
r=$(asx $COMMIS commis@x.it "select public.pr_arrivo('$P2')" | grep -c "Scegli il tavolo" || true); chk "arrivo senza tavolo: chiede quale" "$r" "1"
r=$(as $COMMIS commis@x.it "select (public.pr_arrivo('$P2', (select id from public.sv_tavoli where num='D6' and owner_id='$CAPO')))->>'tavolo'"); chk "arrivo su tavolo scelto" "$r" "D6"
# ── cantina: la comanda scarica, togliere la riga ricarica ──
r=$(as $CAPO capo@x.it "select count(*) from public.sv_carta where owner_id='$CAPO' and vino_id is not null"); chk "vini in carta nel Servizio (9 bottiglie + 4 calici)" "$r" "13"
S2=$(as $COMMIS commis@x.it "select (public.sv_apri((select id from public.sv_tavoli where num='D13' and owner_id='$CAPO'), 2)).id")
as $COMMIS commis@x.it "insert into public.sv_righe(owner_id,seduta_id,carta_id,nome,qta,prezzo,portata) select '$CAPO','$S2',id,nome,1,prezzo,0 from public.sv_carta where owner_id='$CAPO' and nome like 'Taurasi%'" >/dev/null
r=$(as $COMMIS commis@x.it "select bottiglie from public.ca_vini where nome='Taurasi Radici' and owner_id='$CAPO'"); chk "bottiglia venduta: Taurasi 6 → 5" "$r" "5"
as $COMMIS commis@x.it "insert into public.sv_righe(owner_id,seduta_id,carta_id,nome,qta,prezzo,portata) select '$CAPO','$S2',id,nome,4,prezzo,0 from public.sv_carta where owner_id='$CAPO' and nome = 'Calice · Lacryma Christi Rosato'" >/dev/null
r=$(as $COMMIS commis@x.it "select bottiglie||'/'||calici_aperti from public.ca_vini where nome='Lacryma Christi Rosato' and owner_id='$CAPO'"); chk "4 calici: apre una bottiglia (7 → 6, restano 2 calici)" "$r" "6/2"
r=$(as $CAPO capo@x.it "delete from public.sv_righe where seduta_id='$S2' and nome like 'Taurasi%' returning 1"); 
r=$(as $COMMIS commis@x.it "select bottiglie from public.ca_vini where nome='Taurasi Radici' and owner_id='$CAPO'"); chk "riga tolta: la bottiglia torna" "$r" "6"
as $CAPO capo@x.it "select public.ca_muovi(id,'rottura',2) from public.ca_vini where nome='Barolo Bricco Boschis' and owner_id='$CAPO'" >/dev/null
r=$(as $CAPO capo@x.it "select attivo from public.sv_carta where owner_id='$CAPO' and nome like 'Barolo%'"); chk "bottiglie finite: il Barolo non si ordina più" "$r" "f"
r=$(asx $COMMIS commis@x.it "select public.ca_muovi(id,'carico',10) from public.ca_vini where nome='Barolo Bricco Boschis' and owner_id='$CAPO'" | grep -c "sommelier" || true); chk "il commis non carica la cantina" "$r" "1"
# ── briefing: prenotazioni dentro, esauriti fuori dalla carta ──
r=$(as $CAPO capo@x.it "select jsonb_array_length((public.br_oggi('$CAPO', current_date, 'cena'))->'prenotazioni')"); chk "briefing: prenotazioni della cena (4 confermate/arrivate)" "$r" "4"
C1=$(as $CAPO capo@x.it "select id from public.sv_carta where owner_id='$CAPO' and nome='Babà al rum'")
r=$(as $CAPO capo@x.it "select (public.br_salva('$CAPO', current_date, 'cena', jsonb_build_object('note_sala','ok','esauriti',jsonb_build_array('$C1')))).servizio"); chk "briefing salvato" "$r" "cena"
r=$(as $CAPO capo@x.it "select attivo from public.sv_carta where id='$C1'"); chk "babà esaurito tolto dalla carta" "$r" "f"
as $CAPO capo@x.it "select public.br_salva('$CAPO', current_date, 'cena', jsonb_build_object('note_sala','ok'))" >/dev/null
r=$(as $CAPO capo@x.it "select attivo from public.sv_carta where id='$C1'"); chk "babà ripristinato" "$r" "t"
r=$(asx $COMMIS commis@x.it "select public.br_salva('$CAPO', current_date, 'cena', '{}')" | grep -c "chef de rang" || true); chk "il commis non scrive il briefing" "$r" "1"
r=$(as $COMMIS commis@x.it "select public.br_letto('$CAPO', current_date, 'cena')"); chk "il commis segna «letto»" "$r" "t"
r=$(as $COMMIS commis@x.it "insert into public.br_check_fatti(owner_id,voce_id,giorno) select '$CAPO',id,current_date from public.br_check_voci where owner_id='$CAPO' limit 1 returning 1"); chk "il commis spunta la checklist" "$r" "INSERT 0 1"
r=$(as $CAPO capo@x.it "select count(*) from public.br_dotazione where owner_id='$CAPO'"); chk "dotazione di base" "$r" "16"
# ── back end: eventi, chiusura di giornata, chiavi, integrità ──
r=$(as $CAPO capo@x.it "select count(*) from public.sala_eventi where owner_id='$CAPO' and tipo='conto'"); chk "evento «conto chiesto» scritto dal database" "$r" "1"
r=$(as $CAPO capo@x.it "select count(*) from public.sala_eventi where owner_id='$CAPO' and tipo in ('aperto','chiuso','marcia','spostato')" ); chk "eventi del servizio (aperture, marce, chiusure, spostamenti)" "$([ "$r" -ge 6 ] && echo ok || echo $r)" "ok"
r=$(as $CAPO capo@x.it "select count(*) from public.sala_eventi where owner_id='$CAPO' and tipo='briefing'"); chk "evento briefing (salvato due volte, il «letto» non conta)" "$r" "2"
r=$(as $CAPO capo@x.it "select count(*) from public.sala_eventi where tipo='finito'"); chk "evento vino finito (Barolo)" "$r" "1"
r=$(as $COMMIS commis@x.it "select count(*) from public.sala_diario('$CAPO', 100)"); chk "il commis legge il diario" "$([ "$r" -ge 8 ] && echo ok || echo $r)" "ok"
r=$(asx $COMMIS commis@x.it "insert into public.sala_eventi(owner_id,modulo,tipo,titolo) values ('$CAPO','x','x','falso')" | grep -c "permission denied" || true); chk "nessuno scrive eventi a mano" "$r" "1"
r=$(as $CAPO capo@x.it "select (public.sala_chiusura('$CAPO'))->'totale'->>'incasso'"); chk "chiusura: incasso del giorno (90 + 200)" "$r" "290.00"
r=$(as $CAPO capo@x.it "select (public.sala_chiusura('$CAPO'))->'prenotazioni'->>'arrivate'"); chk "chiusura: prenotazioni arrivate" "$r" "2"
r=$(as $CAPO capo@x.it "select jsonb_array_length((public.sala_chiusura('$CAPO'))->'venduto')"); chk "chiusura: venduto" "$([ "$r" -ge 3 ] && echo ok || echo $r)" "ok"
K=$(as $CAPO capo@x.it "select public.sala_chiave_nuova('$CAPO', 'Chef''s Organizer')")
r=$(psql -X -At -d $DB -c "set role anon; select (public.sala_chiusura_chiave('$K'))->'totale'->>'coperti'" | tail -1); chk "con la chiave, senza accesso: coperti del giorno" "$r" "4"
r=$(psql -X -At -d $DB -c "set role anon; select public.sala_chiusura_chiave('sp_sbagliata')" 2>&1 | grep -c "Chiave non valida" || true); chk "chiave sbagliata respinta" "$r" "1"
r=$(asx $COMMIS commis@x.it "select public.sala_chiave_nuova('$CAPO')" | grep -c "Solo titolare" || true); chk "il commis non crea chiavi" "$r" "1"
r=$(psql -X -At -d $DB -c "select count(*) from public.sala_chiavi where impronta like 'sp_%'" | tail -1); chk "la chiave è salvata solo come impronta" "$r" "0"
KI=$(as $CAPO capo@x.it "select id from public.sala_chiavi_elenco('$CAPO')")
as $CAPO capo@x.it "select public.sala_chiave_revoca('$KI')" >/dev/null
r=$(psql -X -At -d $DB -c "set role anon; select public.sala_chiusura_chiave('$K')" 2>&1 | grep -c "Chiave non valida" || true); chk "chiave revocata respinta" "$r" "1"
psql -q -X -d $DB -c "insert into auth.users(id,email) values ('33333333-3333-3333-3333-333333333333','altro@x.it') on conflict do nothing" >/dev/null
ZA=$(psql -X -At -d $DB -c "select id from public.sv_zone where owner_id='$CAPO' limit 1" | tail -1)   # un id visto altrove
r=$(asx 33333333-3333-3333-3333-333333333333 altro@x.it "insert into public.sv_tavoli(owner_id,num,zona_id) values ('33333333-3333-3333-3333-333333333333','X1','$ZA')" | grep -c "altro locale" || true); chk "integrità: niente tavoli nella zona di un altro locale" "$r" "1"
r=$(as $CAPO capo@x.it "select (public.sala_salute())->'versioni'->>'prestazioni'"); chk "salute: versioni degli SQL" "$r" "1"
# ogni collegamento (FK) e ogni owner_id ha un indice che parte da lì
n=$(psql -X -At -d $DB -c "select string_agg(c.conrelid::regclass || '.' || a.attname, ', ') from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1] where c.contype='f' and c.connamespace='public'::regnamespace and not exists (select 1 from pg_index i where i.indrelid=c.conrelid and i.indkey[0]=c.conkey[1])" | tail -1)
chk "ogni collegamento ha il suo indice" "${n:-nessuno}" "nessuno"
r=$(as $CAPO capo@x.it "select (public.sala_demo_togli('$CAPO'))->>'tolti'"); chk "togli demo" "$([ "$r" -gt 20 ] && echo ok)" "ok"
r=$(as $CAPO capo@x.it "select count(*) from public.sv_tavoli where owner_id='$CAPO'"); chk "dopo: nessun tavolo demo" "$r" "0"
psql -q -d postgres -c "drop database $DB" >/dev/null
echo "Tutto a posto."
