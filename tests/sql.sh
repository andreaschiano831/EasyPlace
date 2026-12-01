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
r=$(as $CAPO capo@x.it "select (public.sala_demo_togli('$CAPO'))->>'tolti'"); chk "togli demo" "$([ "$r" -gt 20 ] && echo ok)" "ok"
r=$(as $CAPO capo@x.it "select count(*) from public.sv_tavoli where owner_id='$CAPO'"); chk "dopo: nessun tavolo demo" "$r" "0"
psql -q -d postgres -c "drop database $DB" >/dev/null
echo "Tutto a posto."
