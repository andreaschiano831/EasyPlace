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
# ── servizio v3: coperto automatico, pezzi contati, omaggi ──
as $CAPO capo@x.it "insert into public.sv_carta(owner_id,nome,categoria,portata,prezzo,coperto) values ('$CAPO','Coperto','Coperto',0,3,true)" >/dev/null
r=$(asx $CAPO capo@x.it "insert into public.sv_carta(owner_id,nome,categoria,portata,prezzo,coperto) values ('$CAPO','Coperto 2','Coperto',0,3,true)" | grep -c "duplicate\|unique" || true); chk "un solo coperto per sala" "$r" "1"
S3=$(as $COMMIS commis@x.it "select (public.sv_apri((select id from public.sv_tavoli where num='D7' and owner_id='$CAPO'), 4)).id")
r=$(as $COMMIS commis@x.it "select qta||'/'||stato from public.sv_righe where seduta_id='$S3' and nome='Coperto'"); chk "coperto automatico: 4, già servito" "$r" "4/servito"
as $COMMIS commis@x.it "update public.sv_sedute set coperti=5 where id='$S3'" >/dev/null
r=$(as $COMMIS commis@x.it "select qta from public.sv_righe where seduta_id='$S3' and nome='Coperto'"); chk "coperto: segue i coperti (5)" "$r" "5"
as $CAPO capo@x.it "update public.sv_carta set rimasti=2 where owner_id='$CAPO' and nome='Babà al rum'" >/dev/null
as $COMMIS commis@x.it "insert into public.sv_righe(owner_id,seduta_id,carta_id,nome,qta,prezzo,portata) select '$CAPO','$S3',id,nome,2,prezzo,4 from public.sv_carta where owner_id='$CAPO' and nome='Babà al rum'" >/dev/null
r=$(as $COMMIS commis@x.it "select rimasti||'/'||attivo from public.sv_carta where owner_id='$CAPO' and nome='Babà al rum'"); chk "pezzi contati: finiti, non si ordina più" "$r" "0/false"
as $COMMIS commis@x.it "update public.sv_righe set qta=1 where seduta_id='$S3' and nome='Babà al rum'" >/dev/null
r=$(as $COMMIS commis@x.it "select rimasti||'/'||attivo from public.sv_carta where owner_id='$CAPO' and nome='Babà al rum'"); chk "pezzi contati: uno tolto torna disponibile" "$r" "1/true"
R3=$(as $COMMIS commis@x.it "select id from public.sv_righe where seduta_id='$S3' and nome='Babà al rum'")
r=$(asx $COMMIS commis@x.it "select public.sv_omaggio('$R3','compleanno')" | grep -c "spetta" || true); chk "commis: non offre" "$r" "1"
as $CAPO capo@x.it "update public.brigata set role='chef_de_rang' where email='commis@x.it'" >/dev/null
r=$(as $COMMIS commis@x.it "select (public.sv_omaggio('$R3','  compleanno ')).omaggio"); chk "chef de rang: offre con il motivo" "$r" "compleanno"
r=$(as $COMMIS commis@x.it "select (public.sv_conto('$S3')).totale"); chk "conto senza l'omaggio: 5 coperti × 3" "$r" "15.00"
r=$(as $COMMIS commis@x.it "select (public.sv_omaggio('$R3', null)).omaggio is null"); chk "omaggio tolto" "$r" "t"
r=$(as $COMMIS commis@x.it "select totale from public.sv_sedute where id='$S3'"); chk "il conto chiesto si aggiorna (15 + 12)" "$r" "27.00"
as $COMMIS commis@x.it "select public.sv_omaggio('$R3','cliente abituale')" >/dev/null
as $COMMIS commis@x.it "select public.sv_paga('$S3')" >/dev/null
r=$(as $COMMIS commis@x.it "select (t->>'offerti')||'/'||(t->>'coperto') from (select public.sala_chiusura('$CAPO', public.sala_oggi())->'totale' t) x"); chk "chiusura: offerti e coperto" "$r" "12.00/15.00"
as $CAPO capo@x.it "update public.brigata set role='commis' where email='commis@x.it'; delete from public.sv_sedute where id='$S3'; delete from public.sv_carta where owner_id='$CAPO' and coperto" >/dev/null
# ── prenotazioni: l'arrivo apre il tavolo, la chiusura conta la visita ──
r=$(as $CAPO capo@x.it "select count(*) from public.pr_prenotazioni where owner_id='$CAPO' and demo and soggiorno_id is null"); chk "prenotazioni demo" "$r" "7"
P=$(as $CAPO capo@x.it "select id from public.pr_prenotazioni where nome='Laura Conti' and owner_id='$CAPO'")
r=$(as $COMMIS commis@x.it "select (public.pr_arrivo('$P'))->>'tavolo'"); chk "arrivo: si apre D4" "$r" "D4"
r=$(as $COMMIS commis@x.it "select stato from public.pr_prenotazioni where id='$P'"); chk "prenotazione arrivata" "$r" "arrivata"
SD=$(as $COMMIS commis@x.it "select seduta_id from public.pr_prenotazioni where id='$P'")
r=$(as $COMMIS commis@x.it "select (public.sv_conto('$SD', true, 200)).stato"); chk "chiusura del tavolo della prenotazione" "$r" "chiuso"
r=$(as $COMMIS commis@x.it "select visite||'/'||spesa from public.pr_ospiti where nome='Laura Conti' and owner_id='$CAPO'"); chk "ospite: visita e spesa contate" "$r" "13/4820.00"
OL=$(as $CAPO capo@x.it "select id from public.pr_ospiti where nome='Laura Conti' and owner_id='$CAPO'")
r=$(as $COMMIS commis@x.it "select (s->>'arrivate')||'/'||(s->>'tavolo')||'/'||(s->>'no_show') from (select public.pr_ospite_storia('$OL') s) x"); chk "storia ospite: arrivi, tavolo preferito, no show" "$r" "1/D4/0"
r=$(as $COMMIS commis@x.it "select jsonb_array_length(public.pr_cerca('$CAPO', 'conti'))||'/'||jsonb_array_length(public.pr_cerca('$CAPO', '555 88'))"); chk "cerca per nome e per telefono" "$r" "1/1"
# ── prenotazioni v3: no show nelle schede, unire i doppioni ──
r=$(as $COMMIS commis@x.it "select (x->>'no_show') from jsonb_array_elements((public.pr_stato('$CAPO', current_date, current_date))->'ospiti') x where x->>'nome'='Laura Conti'"); chk "pr_stato: no show della scheda" "$r" "0"
O1=$(as $CAPO capo@x.it "with i as (insert into public.pr_ospiti(owner_id,nome,telefono,visite,spesa,allergie,tag) values ('$CAPO','Marco Bassi','+39 333 1112223',3,300,'{latte}','{Abituale}') returning id) select id from i")
O2=$(as $CAPO capo@x.it "with i as (insert into public.pr_ospiti(owner_id,nome,email,visite,spesa,allergie,vip) values ('$CAPO','Bassi Marco','mb@x.it',1,90,'{glutine}',true) returning id) select id from i")
as $CAPO capo@x.it "insert into public.pr_prenotazioni(owner_id,giorno,nome,coperti,ospite_id,stato) values ('$CAPO',current_date+3,'Bassi',2,'$O2','confermata')" >/dev/null
r=$(asx $COMMIS commis@x.it "select public.pr_unisci_ospiti('$O1','$O2')" | grep -c "spetta" || true); chk "commis: non unisce le schede" "$r" "1"
r=$(as $CAPO capo@x.it "select visite||'/'||spesa||'/'||vip||'/'||array_length(allergie,1)||'/'||coalesce(email,'') from public.pr_unisci_ospiti('$O1','$O2')"); chk "schede unite: visite, spesa, VIP, allergie, email" "$r" "4/390.00/true/2/mb@x.it"
r=$(as $CAPO capo@x.it "select count(*) from public.pr_prenotazioni where ospite_id='$O1'")"/"$(as $CAPO capo@x.it "select count(*) from public.pr_ospiti where id='$O2'"); chk "la prenotazione passa alla scheda che resta" "$r" "1/0"
r=$(as $COMMIS commis@x.it "select jsonb_array_length((public.pr_stato('$CAPO', current_date, current_date))->'liberano') = (select count(*) from public.sv_sedute where owner_id='$CAPO' and stato<>'chiuso')"); chk "stima dei tavoli che si liberano" "$r" "t"
r=$(as $COMMIS commis@x.it "select min((x->>'minuti')::int) from jsonb_array_elements((public.pr_stato('$CAPO', current_date, current_date))->'liberano') x where x->>'stato'='conto'"); chk "tavolo al conto: si libera tra 8 minuti" "${r:-8}" "8"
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
r=$(as $CAPO capo@x.it "select aperta_il > now() - interval '1 minute' from public.ca_vini where nome='Lacryma Christi Rosato' and owner_id='$CAPO'"); chk "bottiglia al calice: si sa da quando è aperta" "$r" "t"
as $CAPO capo@x.it "select public.ca_muovi(id,'rottura',0,2) from public.ca_vini where nome='Lacryma Christi Rosato' and owner_id='$CAPO'" >/dev/null
r=$(as $CAPO capo@x.it "select calici_aperti||'/'||coalesce(aperta_il::text,'chiusa') from public.ca_vini where nome='Lacryma Christi Rosato' and owner_id='$CAPO'"); chk "bottiglia aperta svuotata: torna chiusa" "$r" "0/chiusa"
r=$(as $COMMIS commis@x.it "select (x->>'b30')::numeric > 0 from jsonb_array_elements((public.ca_stato('$CAPO'))->'rotazione') x join public.ca_vini v on v.id = (x->>'vino_id')::uuid where v.nome='Lacryma Christi Rosato'"); chk "rotazione: uscite degli ultimi 30 giorni" "$r" "t"
# ── cantina v3: storia dei costi, ordini in arrivo, briefing «da proporre» ──
VF=$(as $CAPO capo@x.it "select id from public.ca_vini where owner_id='$CAPO' and nome like 'Furore%'")
r=$(as $CAPO capo@x.it "select jsonb_array_length((public.ca_stato('$CAPO'))->'costi')||'/'||jsonb_array_length((public.ca_stato('$CAPO'))->'ordini')"); chk "demo: un costo salito e un ordine in arrivo" "$r" "1/1"
r=$(asx $COMMIS commis@x.it "select public.ca_costo('$VF', 50, 'listino')" | grep -c "sommelier" || true); chk "commis: non cambia i costi" "$r" "1"
r=$(as $CAPO capo@x.it "select (public.ca_costo('$VF', 50, 'Fattura 118')).costo"); chk "costo nuovo" "$r" "50.00"
r=$(as $CAPO capo@x.it "select costo_prima||'>'||costo_dopo||' '||nota from public.ca_movimenti where vino_id='$VF' and tipo='costo' order by at desc limit 1"); chk "storia del costo con la nota" "$r" "48.00>50.00 Fattura 118"
as $CAPO capo@x.it "update public.ca_vini set costo=52 where id='$VF'" >/dev/null
r=$(as $CAPO capo@x.it "select count(*)||coalesce(max(nota),'-') from public.ca_movimenti where vino_id='$VF' and tipo='costo' and costo_dopo=52"); chk "anche il costo cambiato a mano resta" "$r" "1-"
OR=$(as $CAPO capo@x.it "select id from public.ca_ordini where owner_id='$CAPO' and stato='inviato' limit 1")
B1=$(as $CAPO capo@x.it "select bottiglie from public.ca_vini where id='$VF'")
r=$(as $CAPO capo@x.it "select public.ca_ricevi('$OR', jsonb_build_array(jsonb_build_object('vino_id','$VF','qta',5,'costo',49)))"); chk "ordine arrivato: 5 bottiglie caricate" "$r" "5"
r=$(as $CAPO capo@x.it "select (bottiglie-$B1)||'/'||costo from public.ca_vini where id='$VF'")"/"$(as $CAPO capo@x.it "select stato from public.ca_ordini where id='$OR'"); chk "cantina e ordine aggiornati" "$r" "5/49.00/ricevuto"
r=$(asx $CAPO capo@x.it "select public.ca_ricevi('$OR', '[]')" | grep -c "già chiuso" || true); chk "un ordine si riceve una volta" "$r" "1"
r=$(as $CAPO capo@x.it "select public.br_spingi('$CAPO', current_date + 5, 'cena', '$VF')||'/'||public.br_spingi('$CAPO', current_date + 5, 'cena', '$VF')"); chk "vino spinto nel briefing (una volta sola)" "$r" "1/1"
# ── briefing: prenotazioni dentro, esauriti fuori dalla carta ──
as $CAPO capo@x.it "select public.br_salva('$CAPO', current_date + 3, 'cena', '{\"piatti\":[{\"nome\":\"Crudo di ricciola\",\"prezzo\":26,\"portata\":1,\"allergeni\":[\"pesce\"]}]}'::jsonb)" >/dev/null
r=$(as $CAPO capo@x.it "select categoria||'/'||prezzo||'/'||array_to_string(allergeni,',') from public.sv_carta where owner_id='$CAPO' and nome='Crudo di ricciola'"); chk "piatto del giorno nella carta del Servizio" "$r" "Fuori carta/26.00/pesce"
as $CAPO capo@x.it "select public.br_salva('$CAPO', current_date + 3, 'cena', '{\"piatti\":[]}'::jsonb)" >/dev/null
r=$(as $CAPO capo@x.it "select count(*) from public.sv_carta where owner_id='$CAPO' and nome='Crudo di ricciola'"); chk "tolto dal briefing: esce dalla carta" "$r" "0"
DQ=$(as $CAPO capo@x.it "select id from public.br_dotazione where owner_id='$CAPO' and nome='Calici acqua'")
DQ0=$(as $CAPO capo@x.it "select quantita from public.br_dotazione where id='$DQ'")
r=$(as $COMMIS commis@x.it "select (public.br_dot_muovi('$DQ', 3, 'rottura')).quantita"); chk "rottura segnata dal commis" "$r" "$((DQ0 - 3))"
r=$(as $COMMIS commis@x.it "select (x->>'pezzi')::int from jsonb_array_elements((public.br_oggi('$CAPO', current_date, 'cena'))->'rotture') x where x->>'nome'='Calici acqua'"); chk "rotture del mese nel briefing" "$r" "3"
r=$(as $COMMIS commis@x.it "select jsonb_array_length((public.br_oggi('$CAPO', current_date, 'cena'))->'storia') > 0 and jsonb_array_length((public.br_oggi('$CAPO', current_date, 'cena'))->'vini') > 0"); chk "storia della checklist e vini da proporre" "$r" "t"
r=$(as $CAPO capo@x.it "select jsonb_array_length((public.br_oggi('$CAPO', current_date, 'cena'))->'prenotazioni')"); chk "briefing: prenotazioni della cena (4 confermate/arrivate + la cena dell'ospite in camera)" "$r" "5"
C1=$(as $CAPO capo@x.it "select id from public.sv_carta where owner_id='$CAPO' and nome='Babà al rum'")
r=$(as $CAPO capo@x.it "select (public.br_salva('$CAPO', current_date, 'cena', jsonb_build_object('note_sala','ok','esauriti',jsonb_build_array('$C1')))).servizio"); chk "briefing salvato" "$r" "cena"
r=$(as $CAPO capo@x.it "select attivo from public.sv_carta where id='$C1'"); chk "babà esaurito tolto dalla carta" "$r" "f"
as $CAPO capo@x.it "select public.br_salva('$CAPO', current_date, 'cena', jsonb_build_object('note_sala','ok'))" >/dev/null
r=$(as $CAPO capo@x.it "select attivo from public.sv_carta where id='$C1'"); chk "babà ripristinato" "$r" "t"
r=$(asx $COMMIS commis@x.it "select public.br_salva('$CAPO', current_date, 'cena', '{}')" | grep -c "chef de rang" || true); chk "il commis non scrive il briefing" "$r" "1"
r=$(as $COMMIS commis@x.it "select public.br_letto('$CAPO', current_date, 'cena')"); chk "il commis segna «letto»" "$r" "t"
r=$(as $COMMIS commis@x.it "insert into public.br_check_fatti(owner_id,voce_id,giorno) select '$CAPO',id,current_date from public.br_check_voci where owner_id='$CAPO' limit 1 returning 1"); chk "il commis spunta la checklist" "$r" "INSERT 0 1"
r=$(as $CAPO capo@x.it "select count(*) from public.br_dotazione where owner_id='$CAPO'"); chk "dotazione di base" "$r" "16"
# ── briefing v3: diario, orari, venduti, voci per giorno ──
r=$(as $COMMIS commis@x.it "with i as (insert into public.br_diario(owner_id,giorno,servizio,categoria,testo) values ('$CAPO',current_date,'cena','ospiti','Tavolo D2 contento del Taurasi') returning 1) select count(*) from i"); chk "commis: scrive nel diario" "$r" "1"
r=$(asx $COMMIS commis@x.it "insert into public.br_diario(owner_id,giorno,servizio,testo,by_user) values ('$CAPO',current_date,'cena','a nome di altri','$CAPO') returning 1" | grep -c "row-level\|policy" || true); chk "commis: non scrive a nome di altri" "$r" "1"
r=$(as $COMMIS commis@x.it "select jsonb_array_length((public.br_oggi('$CAPO', current_date, 'cena'))->'diario') >= 1"); chk "diario nel briefing" "$r" "t"
r=$(asx $COMMIS commis@x.it "select public.br_orari('$CAPO', current_date, 'cena', '{}')" | grep -c "Gli orari" || true); chk "commis: non dà gli orari" "$r" "1"
E0=$(as $CAPO capo@x.it "select count(*) from public.sala_eventi where owner_id='$CAPO' and tipo='briefing'")
r=$(as $CAPO capo@x.it "select (public.br_orari('$CAPO', current_date + 6, 'cena', jsonb_build_object('$COMMIS', jsonb_build_object('in','18:30','chiude',true))))->'$COMMIS'->>'in'"); chk "orari della squadra" "$r" "18:30"
r=$(as $CAPO capo@x.it "select count(*) from public.sala_eventi where owner_id='$CAPO' and tipo='briefing'"); chk "gli orari non sono un briefing pubblicato" "$r" "$E0"
r=$(as $CAPO capo@x.it "update public.br_check_voci set giorni='{1,8}' where owner_id='$CAPO' returning 1" 2>&1 | grep -c "violates\|check" || true); chk "giorni della settimana validi" "$r" "1"
r=$(as $CAPO capo@x.it "select jsonb_typeof((public.br_oggi('$CAPO', current_date, 'cena'))->'venduti')"); chk "venduti del servizio" "$r" "array"
# ── back end: eventi, chiusura di giornata, chiavi, integrità ──
r=$(as $CAPO capo@x.it "select count(*) from public.sala_eventi where owner_id='$CAPO' and tipo='conto'"); chk "evento «conto chiesto» scritto dal database" "$r" "2"
r=$(as $CAPO capo@x.it "select count(*) from public.sala_eventi where owner_id='$CAPO' and tipo in ('aperto','chiuso','marcia','spostato')" ); chk "eventi del servizio (aperture, marce, chiusure, spostamenti)" "$([ "$r" -ge 6 ] && echo ok || echo $r)" "ok"
r=$(as $CAPO capo@x.it "select count(*) from public.sala_eventi where owner_id='$CAPO' and tipo='briefing'"); chk "evento briefing (salvato quattro volte, il «letto» non conta)" "$r" "4"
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
# ── v2 del Servizio: posti, piatti spostati, tavoli uniti, sconto e mancia, ritmo delle uscite ──
SA=$(as $COMMIS commis@x.it "select (public.sv_apri((select id from public.sv_tavoli where num='D11' and owner_id='$CAPO'), 2, 'Neri', null, '{latte}')).id")
SB=$(as $COMMIS commis@x.it "select (public.sv_apri((select id from public.sv_tavoli where num='D18' and owner_id='$CAPO'), 3, 'Blu', null, '{glutine}')).id")
as $COMMIS commis@x.it "insert into public.sv_righe(owner_id,seduta_id,nome,qta,prezzo,portata,posto) values ('$CAPO','$SA','Crudo',1,28,1,1),('$CAPO','$SA','Risotto',1,24,2,2),('$CAPO','$SB','Linguine',3,26,2,null)" >/dev/null
r=$(asx $COMMIS commis@x.it "insert into public.sv_righe(owner_id,seduta_id,nome,posto) values ('$CAPO','$SA','X',99)" | grep -c "check" || true); chk "posto: fuori misura respinto" "$r" "1"
R=$(as $COMMIS commis@x.it "select id from public.sv_righe where seduta_id='$SA' and nome='Risotto'")
r=$(as $COMMIS commis@x.it "select public.sv_sposta_righe(array['$R']::uuid[], '$SB')"); chk "un piatto spostato su un altro tavolo" "$r" "1"
r=$(as $COMMIS commis@x.it "select seduta_id = '$SB' and posto is null from public.sv_righe where id='$R'"); chk "il piatto spostato perde il posto" "$r" "t"
r=$(as $COMMIS commis@x.it "select (public.sv_unisci('$SB', '$SA')).coperti"); chk "tavoli uniti: 2 + 3 coperti" "$r" "5"
r=$(as $COMMIS commis@x.it "select array_to_string(allergie, ',', '') || '|' || nome from public.sv_sedute where id='$SA'"); chk "uniti: allergie e nomi insieme" "$([[ "$r" == *glutine* && "$r" == *latte* && "$r" == *"Neri + Blu"* ]] && echo ok || echo $r)" "ok"
r=$(as $COMMIS commis@x.it "select count(*) from public.sv_righe where seduta_id='$SA'"); chk "uniti: tutte le comande sul tavolo che resta" "$r" "3"
r=$(as $COMMIS commis@x.it "select count(*)||'/'||(select da_riapparecchiare from public.sv_tavoli where num='D18' and owner_id='$CAPO') from public.sv_sedute where id='$SB'"); chk "uniti: l'altro tavolo si libera da riapparecchiare" "$r" "0/true"
r=$(asx $COMMIS commis@x.it "select public.sv_unisci('$SA', '$SA')" | grep -c "altro tavolo" || true); chk "non si unisce un tavolo con sé stesso" "$r" "1"
as $COMMIS commis@x.it "update public.sv_righe set marcia_il = now() - interval '30 minutes' where seduta_id='$SA' and portata=1; update public.sv_righe set marcia_il = now() - interval '12 minutes' where seduta_id='$SA' and portata=2" >/dev/null
r=$(as $COMMIS commis@x.it "select (public.sv_stato('$CAPO'))->'oggi'->>'tra_uscite'"); chk "ritmo della sala tra le uscite (minuti)" "$([ "${r:-0}" -ge 1 ] 2>/dev/null && echo ok || echo $r)" "ok"
r=$(as $COMMIS commis@x.it "select (public.sv_paga('$SA', 120, 30, 15)).totale"); chk "pagato con sconto: incasso 120" "$r" "120.00"
r=$(as $COMMIS commis@x.it "select sconto||'/'||mancia||'/'||stato from public.sv_sedute where id='$SA'"); chk "sconto e mancia salvati, tavolo chiuso" "$r" "30.00/15.00/chiuso"
r=$(as $CAPO capo@x.it "select (public.sala_chiusura('$CAPO'))->'totale'->>'mance'"); chk "chiusura: mance a parte" "$r" "15.00"
r=$(as $CAPO capo@x.it "select (public.sala_chiusura('$CAPO'))->'totale'->>'tra_uscite'"); chk "chiusura: ritmo delle uscite" "$r" "18"
r=$(as $CAPO capo@x.it "select count(*) from public.sala_eventi where owner_id='$CAPO' and tipo='unito'"); chk "evento tavoli uniti" "$r" "1"
# ── foglio di recap: ogni modulo prende la sua parte, e si annulla ──
VB=$(as $CAPO capo@x.it "select id from public.ca_vini where owner_id='$CAPO' and nome ilike 'Falanghina%' limit 1")
B0=$(as $CAPO capo@x.it "select bottiglie||'/'||calici_aperti from public.ca_vini where id='$VB'")
PN=$(as $CAPO capo@x.it "select id from public.pr_prenotazioni where owner_id='$CAPO' and stato='confermata' and giorno = public.sala_oggi() limit 1")
DT=$(as $CAPO capo@x.it "select id from public.br_dotazione where owner_id='$CAPO' order by nome limit 1"); Q0=$(as $CAPO capo@x.it "select quantita from public.br_dotazione where id='$DT'")
CR=$(as $CAPO capo@x.it "select id from public.sv_carta where owner_id='$CAPO' and attivo and vino_id is null and portata > 0 limit 1")
REC="{\"cassa\":{\"incasso\":1830,\"coperti\":41,\"pos\":1200,\"contanti\":630},\"venduto\":[{\"nome\":\"Tagliolini\",\"qta\":12}],\"vini\":[{\"vino_id\":\"$VB\",\"bottiglie\":2,\"calici\":3}],\"no_show\":[\"$PN\"],\"prenotazioni\":[{\"nome\":\"Verdi da telefono\",\"ora\":\"21:00\",\"coperti\":4}],\"rotture\":[{\"dotazione_id\":\"$DT\",\"qta\":2}],\"esauriti\":[\"$CR\"]}"
r=$(asx $COMMIS commis@x.it "select public.sala_recap_applica('$CAPO', null, '$REC'::jsonb, 'prova-recap-1')" | grep -c "chi guida la sala" || true); chk "recap: il commis non lo applica" "$r" "1"
as $CAPO capo@x.it "update public.brigata set role='chef_de_rang' where email='commis@x.it'" >/dev/null
RID=$(as $COMMIS commis@x.it "select (public.sala_recap_applica('$CAPO', null, '$REC'::jsonb, 'prova-recap-1'))->>'id'")
r=$(as $COMMIS commis@x.it "select (public.sala_recap_applica('$CAPO', null, '$REC'::jsonb, 'prova-recap-1'))->>'gia'"); chk "recap: inviato due volte, applicato una" "$r" "true"
r=$(as $CAPO capo@x.it "select count(*) from public.ca_movimenti where nota='Dal foglio di recap'"); chk "recap › cantina: bottiglie e calici scaricati" "$r" "2"
r=$(as $CAPO capo@x.it "select stato from public.pr_prenotazioni where id='$PN'"); chk "recap › prenotazioni: no show" "$r" "no_show"
r=$(as $CAPO capo@x.it "select coperti||' '||ora from public.pr_prenotazioni where nome='Verdi da telefono'"); chk "recap › prenotazioni: presa a voce" "$r" "4 21:00:00"
r=$(as $CAPO capo@x.it "select $Q0 - quantita from public.br_dotazione where id='$DT'"); chk "recap › dotazione: rotture" "$r" "2"
r=$(as $CAPO capo@x.it "select attivo from public.sv_carta where id='$CR'"); chk "recap › carta: esaurito tolto" "$r" "f"
r=$(as $CAPO capo@x.it "select (public.sala_chiusura('$CAPO'))->'recap'->'cassa'->>'incasso'"); chk "recap nella chiusura: incasso dal foglio" "$r" "1830"
r=$(as $CAPO capo@x.it "select count(*) from public.br_dot_mov where dotazione_id='$DT' and motivo='rottura' and delta=-2"); chk "recap › rotture anche nella storia della dotazione" "$r" "1"
r=$(as $COMMIS commis@x.it "select (public.sala_recap_annulla('$RID'))->>'annullati'"); chk "recap annullato: 6 modifiche" "$r" "6"
r=$(as $CAPO capo@x.it "select bottiglie||'/'||calici_aperti from public.ca_vini where id='$VB'"); chk "annullato › cantina com'era" "$r" "$B0"
r=$(as $CAPO capo@x.it "select stato||'/'||(select count(*) from public.pr_prenotazioni where nome='Verdi da telefono')||'/'||(select quantita from public.br_dotazione where id='$DT')||'/'||(select attivo from public.sv_carta where id='$CR') from public.pr_prenotazioni where id='$PN'"); chk "annullato › prenotazioni, dotazione e carta com'erano" "$r" "confermata/0/$Q0/true"
r=$(as $CAPO capo@x.it "select (public.sala_chiusura('$CAPO'))->'recap'"); chk "annullato › sparito dalla chiusura" "${r:-null}" "null"
r=$(as $COMMIS commis@x.it "select (public.sala_recap_applica('$CAPO', null, '$REC'::jsonb, 'prova-recap-1'))->>'gia'"); chk "recap: dopo l'annullo si può riapplicare" "$r" "false"
as $CAPO capo@x.it "update public.brigata set role='commis' where email='commis@x.it'" >/dev/null
# ── BAR ──
O="owner_id='$CAPO'"
r=$(as $CAPO capo@x.it "select jsonb_array_length((public.ba_stato('$CAPO'))->'bottiglie')"); chk "bar demo: 19 bottiglie (con il cordial della casa)" "$r" "19"
r=$(as $CAPO capo@x.it "select count(*) filter (where bar_drink_id is not null)||'/'||count(*) filter (where bar_bott_id is not null) from public.sv_carta where $O"); chk "bar › carta del Servizio: 9 drink e 7 bottiglie in carta" "$r" "9/7"
r=$(as $COMMIS commis@x.it "with u as (update public.ba_bottiglie set prezzo=1 where $O returning 1) select count(*) from u"); chk "bar: il commis non cambia i prezzi" "$r" "0"
r=$(asx $COMMIS commis@x.it "select public.ba_muovi((select id from public.ba_bottiglie where $O and nome='Gin Mare'), 'carico', 6)" | grep -c "barman, sommelier" || true); chk "bar: il commis non carica" "$r" "1"
as $CAPO capo@x.it "update public.brigata set role='barman' where email='commis@x.it'" >/dev/null
r=$(as $COMMIS commis@x.it "with u as (update public.ba_bottiglie set prezzo=15 where $O and nome='Gin Mare' returning 1) select count(*) from u"); chk "bar: il barman cura le bottiglie" "$r" "1"
r=$(as $COMMIS commis@x.it "select (public.ba_muovi((select id from public.ba_bottiglie where $O and nome='Gin Mare'), 'inventario', 4, 0, null, null, null, true, 0.5)).aperta"); chk "bar: conta a decimi (4 piene + 0,5)" "$r" "0.500"
as $CAPO capo@x.it "update public.brigata set role='commis' where email='commis@x.it'" >/dev/null
SB=$(as $COMMIS commis@x.it "select (public.sv_apri((select id from public.sv_tavoli where num='D16' and $O), 2, 'Bar')).id")
RN=$(as $COMMIS commis@x.it "with i as (insert into public.sv_righe(owner_id,seduta_id,carta_id,nome,qta,prezzo,portata) select '$CAPO','$SB',id,nome,2,prezzo,0 from public.sv_carta where $O and nome='Negroni' returning id) select id from i")
r=$(as $CAPO capo@x.it "select string_agg(nome||'='||(piene+aperta), ' ' order by nome) from public.ba_bottiglie where $O and nome in ('Campari','Tanqueray No. Ten','Vermouth del Professore Rosso')"); chk "comanda: 2 Negroni scaricano 6 cl per bottiglia" "$r" "Campari=4.440 Tanqueray No. Ten=2.214 Vermouth del Professore Rosso=3.620"
as $COMMIS commis@x.it "delete from public.sv_righe where id='$RN'" >/dev/null
r=$(as $CAPO capo@x.it "select string_agg(nome||'='||(piene+aperta), ' ' order by nome) from public.ba_bottiglie where $O and nome in ('Campari','Tanqueray No. Ten')"); chk "riga tolta: le dosi tornano" "$r" "Campari=4.500 Tanqueray No. Ten=2.300"
as $COMMIS commis@x.it "insert into public.sv_righe(owner_id,seduta_id,carta_id,nome,qta,prezzo,portata) select '$CAPO','$SB',id,nome,1,prezzo,0 from public.sv_carta where $O and nome='Gin Tonic Mediterraneo'" >/dev/null
r=$(as $CAPO capo@x.it "select piene from public.ba_bottiglie where $O and nome='Tonica Fever-Tree'"); chk "comanda: la tonica si scarica a pezzi" "$r" "29"
r=$(as $COMMIS commis@x.it "select piene||'/'||aperta from public.ba_muovi((select id from public.ba_bottiglie where $O and nome='Malfy Gin Limone'), 'vendita', 0, 15)"); chk "bottiglia aperta finita: si apre la piena da sola" "$r" "0/0.986"
as $COMMIS commis@x.it "select public.ba_muovi((select id from public.ba_bottiglie where $O and nome='Ginger beer'), 'vendita', 8)" >/dev/null
r=$(as $CAPO capo@x.it "select string_agg(nome||'='||attivo, ' ' order by nome) from public.sv_carta where $O and nome in ('Moscow Mule','Costiera Virgin','Negroni')"); chk "ginger beer finita: Moscow Mule e Virgin non si ordinano" "$r" "Costiera Virgin=false Moscow Mule=false Negroni=true"
as $CAPO capo@x.it "select public.ba_muovi((select id from public.ba_bottiglie where $O and nome='Ginger beer'), 'carico', 6)" >/dev/null
r=$(as $CAPO capo@x.it "select bool_and(attivo) from public.sv_carta where $O and nome in ('Moscow Mule','Costiera Virgin')"); chk "carico: tornano in carta" "$r" "t"
r=$(as $CAPO capo@x.it "select (x->>'prima')||'>'||(x->>'dopo') from jsonb_array_elements((public.ba_stato('$CAPO'))->'costi') x where x->>'bottiglia_id' = (select id::text from public.ba_bottiglie where $O and nome='Gin Mare')"); chk "bar: la storia dei costi (Gin Mare da 29 a 32 con la fattura)" "$r" "29.00>32.00"
as $CAPO capo@x.it "update public.ba_bottiglie set costo=33.5 where $O and nome='Gin Mare'" >/dev/null
r=$(as $CAPO capo@x.it "select count(*)||' '||max(costo_dopo) from public.ba_movimenti where $O and tipo='costo' and bottiglia_id=(select id from public.ba_bottiglie where $O and nome='Gin Mare')"); chk "costo cambiato a mano: resta nella storia" "$r" "2 33.50"
r=$(as $CAPO capo@x.it "select (public.ba_costo((select id from public.ba_bottiglie where $O and nome='Campari'), 14.6, 'Fattura 77 — Cash')).costo"); chk "costo dalla fattura" "$r" "14.60"
r=$(as $CAPO capo@x.it "select nota||' '||costo_prima||'>'||costo_dopo from public.ba_movimenti where $O and tipo='costo' and not demo and bottiglia_id=(select id from public.ba_bottiglie where $O and nome='Campari')"); chk "…con il documento nella storia" "$r" "Fattura 77 — Cash 14.00>14.60"
r=$(asx $COMMIS commis@x.it "select public.ba_costo((select id from public.ba_bottiglie where $O and nome='Campari'), 1)" | grep -c "Costi del bar" || true); chk "il commis non cambia i costi" "$r" "1"
r=$(as $COMMIS commis@x.it "select (public.ba_bic_muovi((select id from public.ba_bicchieri where $O and nome='Tumbler basso'), 2, 'rottura')).quantita"); chk "bicchieri: due tumbler rotti" "$r" "44"
r=$(as $CAPO capo@x.it "select costo from public.ba_bic_mov where $O and motivo='rottura' and not demo"); chk "bicchieri: la rottura costa 13 €" "$r" "13.00"
r=$(as $CAPO capo@x.it "select (select x->>'qta' from jsonb_array_elements((public.ba_stato('$CAPO'))->'venduti') x where x->>'drink_id' = (select id::text from public.ba_drink where $O and nome='Gin Tonic Mediterraneo'))"); chk "bar: i drink venduti dalle comande" "$r" "1"
# ── bar v3: aperta da quando, cordial della casa, drink da proporre nel briefing ──
r=$(as $CAPO capo@x.it "select (now() - aperta_il) > interval '40 days' from public.ba_bottiglie where owner_id='$CAPO' and nome like 'Vermouth del Prof%'"); chk "vermouth aperto da più di 40 giorni" "$r" "t"
as $CAPO capo@x.it "update public.ba_bottiglie set aperta=0 where owner_id='$CAPO' and nome='Belvedere'" >/dev/null
r=$(as $CAPO capo@x.it "select aperta_il is null from public.ba_bottiglie where owner_id='$CAPO' and nome='Belvedere'"); chk "finita la bottiglia, niente data di apertura" "$r" "t"
as $CAPO capo@x.it "update public.ba_bottiglie set aperta=0.95, piene=piene-1 where owner_id='$CAPO' and nome='Belvedere'" >/dev/null
r=$(as $CAPO capo@x.it "select now() - aperta_il < interval '1 minute' from public.ba_bottiglie where owner_id='$CAPO' and nome='Belvedere'"); chk "aperta una nuova: la data riparte" "$r" "t"
r=$(as $CAPO capo@x.it "select (ricetta->>'resa')||'/'||categoria from public.ba_bottiglie where owner_id='$CAPO' and nome like 'Cordial%'"); chk "preparazione della casa con la ricetta" "$r" "50/preparazione"
DN=$(as $CAPO capo@x.it "select id from public.ba_drink where owner_id='$CAPO' and nome='Negroni'")
E1=$(as $CAPO capo@x.it "select count(*) from public.sala_eventi where owner_id='$CAPO' and tipo='briefing'")
r=$(as $CAPO capo@x.it "select public.br_spingi_drink('$CAPO', current_date, 'cena', '$DN')||'/'||public.br_spingi_drink('$CAPO', current_date, 'cena', '$DN')"); chk "drink proposto nel briefing (una volta)" "$r" "1/1"
r=$(as $CAPO capo@x.it "select (public.br_drink_oggi('$CAPO', current_date, 'cena'))->0->>'nome'"); chk "il briefing vede il drink proposto" "$r" "Negroni"
r=$(as $CAPO capo@x.it "select public.br_spingi_drink('$CAPO', current_date, 'cena', '$DN', true)")"/"$(as $CAPO capo@x.it "select count(*) from public.sala_eventi where owner_id='$CAPO' and tipo='briefing'"); chk "tolto, e nessun avviso di briefing" "$r" "0/$E1"
# ── OSPITALITÀ ──
r=$(as $CAPO capo@x.it "select jsonb_array_length(x->'camere')||'/'||jsonb_array_length(x->'pacchetti')||'/'||jsonb_array_length(x->'soggiorni')||'/'||jsonb_array_length(x->'ordini') from public.os_stato('$CAPO', current_date) x"); chk "ospitalità demo: 12 camere, 5 pacchetti, 7 soggiorni, 2 room dining" "$r" "12/5/7/2"
# ── ospitalità v2: richieste e guasti, non disturbare, late check-out, storia dell'ospite ──
r=$(as $CAPO capo@x.it "select jsonb_array_length((public.os_stato('$CAPO', current_date))->'richieste')"); chk "demo: quattro richieste aperte" "$r" "4"
r=$(as $COMMIS commis@x.it "with i as (insert into public.os_richieste(owner_id,camera_id,testo) select '$CAPO', id, 'Ghiaccio per lo champagne' from public.os_camere where owner_id='$CAPO' and num='106' returning 1) select count(*) from i"); chk "commis: segna una richiesta" "$r" "1"
r=$(as $COMMIS commis@x.it "with u as (update public.os_richieste set stato='fatta', fatta_il=now() where owner_id='$CAPO' and testo like 'Ghiaccio%' returning 1) select count(*) from u"); chk "commis: la segna fatta" "$r" "1"
r=$(asx $CAPO capo@x.it "update public.os_soggiorni set late_checkout='mezzogiorno' where owner_id='$CAPO'" | grep -c "violates\|check" || true); chk "late check-out: solo un orario" "$r" "1"
r=$(as $CAPO capo@x.it "select count(*) from public.os_camere where owner_id='$CAPO' and nd")"/"$(as $CAPO capo@x.it "select count(*) from public.os_soggiorni where owner_id='$CAPO' and late_checkout is not null"); chk "demo: una camera non disturbare, un late check-out" "$r" "1/1"
r=$(as 33333333-3333-3333-3333-333333333333 altro@x.it "select jsonb_array_length((public.os_stato('$CAPO', current_date))->'soggiorni')"); chk "estraneo: non vede i soggiorni" "$r" "0"
DD="{\"nome\":\"Ferri\",\"telefono\":\"+39 340 000 1111\",\"arrivo\":\"$(date +%F)\",\"partenza\":\"$(date -d '+2 day' +%F)\",\"adulti\":2,\"camera_id\":\"$(psql -X -At -d $DB -c "select id from public.os_camere where owner_id='$CAPO' and num='101'" | tail -1)\",\"pacchetto_id\":\"$(psql -X -At -d $DB -c "select id from public.os_pacchetti where owner_id='$CAPO' and nome='Mezza pensione'" | tail -1)\",\"allergie\":[\"sedano\"],\"preferenze\":\"Cuscino alto\"}"
r=$(asx $COMMIS commis@x.it "select public.os_soggiorno_salva('$CAPO', null, '$DD'::jsonb)" | grep -c "accoglienza" || true); chk "soggiorni: il commis non li prende" "$r" "1"
as $CAPO capo@x.it "update public.brigata set role='hostess' where email='commis@x.it'" >/dev/null
SF=$(as $COMMIS commis@x.it "select (public.os_soggiorno_salva('$CAPO', null, '$DD'::jsonb)).id")
r=$(as $CAPO capo@x.it "select 'hotel' = any(tag) and allergie = '{sedano}' and preferenze = 'Cuscino alto' from public.pr_ospiti where $O and nome='Ferri'"); chk "soggiorno › scheda ospite delle Prenotazioni creata, con allergie e preferenze" "$r" "t"
DX=$(echo "$DD" | sed 's/"Ferri"/"Galli"/; s/"+39 340 000 1111"/"+39 1"/')
r=$(asx $COMMIS commis@x.it "select public.os_soggiorno_salva('$CAPO', null, '$DX'::jsonb)" | grep -c "occupata da Ferri" || true); chk "camera già presa in quelle notti: non si sovrappone" "$r" "1"
as $CAPO capo@x.it "update public.pr_ospiti set allergie='{latte,sedano}' where $O and nome='Ferri'" >/dev/null
r=$(as $CAPO capo@x.it "select allergie from public.os_soggiorni where id='$SF'"); chk "scheda ospite cambiata dalle Prenotazioni › il soggiorno si aggiorna" "$r" "{latte,sedano}"
PF=$(as $COMMIS commis@x.it "select (public.os_prenota_cena('$SF', current_date, '20:00')).id")
r=$(as $CAPO capo@x.it "select allergie::text||' '||(note like 'Camera 101 · Mezza pensione: cena inclusa%')||' '||coperti from public.pr_prenotazioni where id='$PF'"); chk "cena inclusa prenotata con camera, pacchetto e allergie" "$r" "{latte,sedano} true 2"
r=$(as $COMMIS commis@x.it "select (public.os_soggiorno_stato('$SF', 'arrivato')).stato"); chk "check-in" "$r" "arrivato"
as $CAPO capo@x.it "update public.pr_ospiti set allergie='{latte,sedano,uova}' where $O and nome='Ferri'" >/dev/null
r=$(as $CAPO capo@x.it "select allergie from public.pr_prenotazioni where id='$PF'"); chk "allergia nuova › arriva anche alla cena già prenotata" "$r" "{latte,sedano,uova}"
r=$(as $COMMIS commis@x.it "select (public.pr_arrivo('$PF', (select id from public.sv_tavoli where num='D17' and $O)))->'seduta'->>'id' is not null"); chk "la cena diventa un tavolo nel Servizio" "$r" "t"
ST=$(as $CAPO capo@x.it "select seduta_id from public.pr_prenotazioni where id='$PF'")
r=$(as $CAPO capo@x.it "select camera||' '||(soggiorno_id='$SF')||' '||allergie::text from public.sv_sedute where id='$ST'"); chk "il tavolo sa la camera e le allergie dell'ospite" "$r" "101 true {latte,sedano,uova}"
as $COMMIS commis@x.it "insert into public.sv_righe(owner_id,seduta_id,nome,qta,prezzo,portata) values ('$CAPO','$ST','Menu della sera',2,30,1)" >/dev/null
as $COMMIS commis@x.it "insert into public.sv_righe(owner_id,seduta_id,carta_id,nome,qta,prezzo,portata) select '$CAPO','$ST',id,nome,2,prezzo,0 from public.sv_carta where $O and nome='Negroni'" >/dev/null
r=$(as $COMMIS commis@x.it "select (x->>'incluso')||'/'||(x->>'addebitato') from public.os_tavolo_in_camera('$ST', '$SF', 'm2', 28, current_date) x"); chk "conto in camera: cena inclusa 60 €, bevande 28 € sul conto" "$r" "60.00/28.00"
r=$(as $CAPO capo@x.it "select stato||' '||totale from public.sv_sedute where id='$ST'"); chk "il tavolo si chiude come pagato" "$r" "chiuso 88.00"
r=$(as $CAPO capo@x.it "select count(*) from public.os_uso where soggiorno_id='$SF' and voce='m2' and rif='$ST'"); chk "la cena inclusa risulta goduta" "$r" "1"
AP0=$(as $CAPO capo@x.it "select piene+aperta from public.ba_bottiglie where $O and nome='Aperol'")
RD="{\"soggiorno_id\":\"$SF\",\"ospiti\":2,\"righe\":[{\"carta_id\":\"$(psql -X -At -d $DB -c "select id from public.sv_carta where owner_id='$CAPO' and nome='Aperol Spritz'" | tail -1)\",\"qta\":2,\"prezzo\":1},{\"nome\":\"Frutta fresca\",\"qta\":1,\"prezzo\":8}]}"
OR=$(as $COMMIS commis@x.it "select (public.os_ordina('$CAPO', '$RD'::jsonb)).id")
r=$(as $CAPO capo@x.it "select totale||' '||camera||' '||allergie::text from public.os_ordini where id='$OR'"); chk "room dining: prezzi dalla carta (2×12 + 8), camera e allergie dal soggiorno" "$r" "32.00 101 {latte,sedano,uova}"
r=$(as $CAPO capo@x.it "select round(($AP0 - (piene+aperta)) * 100, 1) from public.ba_bottiglie where $O and nome='Aperol'"); chk "room dining › il bar scarica 12 cl di Aperol" "$r" "12.0"
r=$(as $CAPO capo@x.it "select importo||' '||incluso from public.os_addebiti where rif='$OR'"); chk "room dining › nel conto della camera" "$r" "32.00 false"
as $COMMIS commis@x.it "select public.os_ordine_stato('$OR', 'annullato')" >/dev/null
r=$(as $CAPO capo@x.it "select (select count(*) from public.os_addebiti where rif='$OR')||' '||(select round(piene+aperta - $AP0, 3) from public.ba_bottiglie where $O and nome='Aperol')"); chk "ordine annullato: via dal conto, l'Aperol torna" "$r" "0 0.000"
ST1=$(psql -X -At -d $DB -c "select id from public.os_soggiorni where owner_id='$CAPO' and nome='Mr. & Mrs. Taylor'" | tail -1)
RT="{\"soggiorno_id\":\"$ST1\",\"ospiti\":2,\"incluso_voce\":\"r1\",\"righe\":[{\"nome\":\"Colazione continentale\",\"qta\":2,\"prezzo\":18}]}"
r=$(as $COMMIS commis@x.it "select incluso from public.os_ordina('$CAPO', '$RT'::jsonb)"); chk "colazione in camera inclusa nel pacchetto Romantico" "$r" "t"
r=$(as $CAPO capo@x.it "select count(*) from public.os_addebiti where soggiorno_id='$ST1' and descrizione like 'Room dining · Colazione in camera' and incluso and importo=36"); chk "…si vede nel conto, ma non si paga" "$r" "1"
r=$(as $COMMIS commis@x.it "select public.os_uso_segna('$SF', 'm1', current_date, true, 2)"); chk "colazione segnata" "$r" "1"
r=$(asx $COMMIS commis@x.it "select public.os_uso_segna('$SF', 'zz', current_date, true)" | grep -c "non è incluso" || true); chk "un servizio che non è nel pacchetto non si segna" "$r" "1"
r=$(as $COMMIS commis@x.it "select jsonb_array_length(public.os_in_casa('$CAPO', current_date))"); chk "Servizio: gli ospiti in casa (3 della demo + Ferri)" "$r" "4"
as $CAPO capo@x.it "update public.brigata set role='commis' where email='commis@x.it'" >/dev/null
r=$(asx $COMMIS commis@x.it "select public.os_soggiorno_stato('$SF', 'partito')" | grep -c "accoglienza" || true); chk "check-out: il commis no" "$r" "1"
as $CAPO capo@x.it "select public.os_soggiorno_stato('$SF', 'partito')" >/dev/null
r=$(as $CAPO capo@x.it "select (select stato from public.os_soggiorni where id='$SF')||' '||stato from public.os_camere where $O and num='101'"); chk "check-out: la camera passa «da rifare»" "$r" "partito da_rifare"
r=$(as $COMMIS commis@x.it "select (public.os_camera_stato((select id from public.os_camere where $O and num='101'), 'pronta')).stato"); chk "pulizie: chiunque segna la camera pronta" "$r" "pronta"
r=$(as $CAPO capo@x.it "select string_agg(distinct tipo, ',' order by tipo) from public.sala_eventi where owner_id='$CAPO' and modulo='ospitalita'"); chk "avvisi: arrivo, partenza e room dining" "$r" "checkin,partenza,room"
r=$(as $CAPO capo@x.it "select (public.wl_ai_conta())->>'ok'"); chk "limite AI: conta le richieste" "$r" "true"
psql -q -X -d $DB -c "insert into auth.users(id,email) values ('33333333-3333-3333-3333-333333333333','altro@x.it') on conflict do nothing" >/dev/null
ZA=$(psql -X -At -d $DB -c "select id from public.sv_zone where owner_id='$CAPO' limit 1" | tail -1)   # un id visto altrove
r=$(asx 33333333-3333-3333-3333-333333333333 altro@x.it "insert into public.sv_tavoli(owner_id,num,zona_id) values ('33333333-3333-3333-3333-333333333333','X1','$ZA')" | grep -c "altro locale" || true); chk "integrità: niente tavoli nella zona di un altro locale" "$r" "1"
r=$(as $CAPO capo@x.it "select (public.sala_salute())->'versioni'->>'prestazioni'"); chk "salute: versioni degli SQL" "$r" "1"
# ogni collegamento (FK) e ogni owner_id ha un indice che parte da lì
OS=$(as $CAPO capo@x.it "select ospite_id from public.os_soggiorni where owner_id='$CAPO' and ospite_id is not null limit 1")
r=$(as $CAPO capo@x.it "select jsonb_array_length(public.os_storia('$OS')) >= 1"); chk "storia dei soggiorni dell'ospite" "$r" "t"
n=$(psql -X -At -d $DB -c "select string_agg(c.conrelid::regclass || '.' || a.attname, ', ') from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1] where c.contype='f' and c.connamespace='public'::regnamespace and not exists (select 1 from pg_index i where i.indrelid=c.conrelid and i.indkey[0]=c.conkey[1])" | tail -1)
chk "ogni collegamento ha il suo indice" "${n:-nessuno}" "nessuno"
r=$(as $CAPO capo@x.it "select (public.sala_demo_togli('$CAPO'))->>'tolti'"); chk "togli demo" "$([ "$r" -gt 20 ] && echo ok)" "ok"
r=$(as $CAPO capo@x.it "select count(*) from public.sv_tavoli where owner_id='$CAPO'"); chk "dopo: nessun tavolo demo" "$r" "0"
r=$(as $CAPO capo@x.it "select (select count(*) from public.os_camere where owner_id='$CAPO' and demo)+(select count(*) from public.ba_bottiglie where owner_id='$CAPO' and demo)+(select count(*) from public.os_pacchetti where owner_id='$CAPO' and demo)"); chk "dopo: niente camere, pacchetti e bottiglie demo" "$r" "0"
[ -n "${KEEP:-}" ] || psql -q -d postgres -c "drop database $DB" >/dev/null
echo "Tutto a posto."
