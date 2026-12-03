# Sala Pro · gestione della sala

Rifatto da zero con l'impostazione di Chef's Organizer: un **core** comune e dei **moduli** che ogni sala accende quando le servono. App indipendente: repository, database Supabase e deploy suoi.

- **Core** (sempre attivo): accesso con Google e cambio account, sale (la propria e quelle delle brigate di cui si fa parte), brigata di sala con ruoli e inviti, il proprio rango, nome, logo e pagina d'accesso personalizzata, scelta dei moduli, temi dei colori (di base **Notte**, scuro blu e viola come la vecchia app; i chiari restano), veste «Maison». La home è il **cruscotto della serata**: saluto, ora e LIVE, tasti rapidi (+ Prenotazione, Walk-in, Apri tavolo, Briefing), riquadri con prenotazioni, VIP, seduti, cose da fare, incasso e cantina, prossimi arrivi con iniziali e VIP, allergie di stasera. Su tablet e computer la barra dei moduli sta di lato e le schede (il tavolo, la prenotazione) si aprono in un pannello accanto, senza coprire la sala.
- **Moduli**:
  | Modulo | Cartella | Stato |
  |---|---|---|
  | Servizio e tavoli | `/servizio/` | pronto: mappa della sala per ambienti (tavoli disegnati e trascinati col dito, con forma, posti e rango), stato dei tavoli in tempo reale su tutti i telefoni, apertura con coperti, nome e allergie, comanda dalla carta per uscite (Subito, 1ª, 2ª…) con avviso allergeni, marcia e servita per uscita, fuori carta, sposta tavolo, conto e chiusura con incasso, tavoli da riapparecchiare, lista «Comande» in ordine di urgenza, carta con lista incollata, lavoro senza rete. **v2**: *prossima mossa* (le 1-3 cose da fare adesso, con il tasto giusto), ritmo della sala (minuti tra le uscite) e tavoli lenti, pallini delle uscite sulla mappa; comanda per posto (P1, P2…), «i più presi» in cima, note veloci (senza glutine, cottura, mezza porzione…), «× coperti», vini abbinati ai piatti del tavolo; ticket per la cucina da stampare o mandare; unisci tavoli e sposta piatti; conto con sconto, alla romana o per posto, mancia a parte e pre-conto; **foglio di recap** a fine servizio (vedi sotto) |
  | Prenotazioni e ospiti | `/prenotazioni/` | pronto: settimana a colpo d'occhio con i coperti di 15 giorni, «Adesso» con chi arriva e chi è in ritardo (chiama, WhatsApp, no show), conferme da fare con un tocco, piano degli arrivi ogni 30′ contro la capienza della cucina, nuova prenotazione con il carico delle ore e il tavolo consigliato, durata, ricerca per nome o telefono su tutte le date, import da lista o da foto (AI) con doppioni segnalati, walk-in con stima dell'attesa dai tavoli che si liberano, compleanni del mese, ospiti con etichette e storia (piatti e vini abituali, spesa, visite); «Arrivati» apre il tavolo nel Servizio |
  | Cantina e carta dei vini | `/cantina/` | pronto: bottiglie aperte al calice con i calici rimasti e da quanto sono aperte, ordine al fornitore già pronto (sotto obiettivo, raggruppato per fornitore, da mandare su WhatsApp), filtri (sotto scorta, aperte, da bere presto, fermi da 90 giorni, margine), ordinamento, inventario a conta rapida, carico da foto della bolla (AI) con abbinamento alle etichette, scheda del vino con margine, ricarico, venduto a 30 e 90 giorni, servizio (temperatura, bicchiere, decantazione) e racconto per la sala; carta dei vini da stampare o condividere; la comanda scarica la cantina da sola |
  | Briefing e mise en place | `/briefing/` | pronto: arrivi della serata per ora, squadra con i ranghi assegnati ai settori, copia di ieri, fuori carta con allergeni e prezzo che entrano nella carta del Servizio, vini da spingere dalla Cantina, esauriti, note sala e cucina, obiettivo, chi l'ha letto e chi manca (con sollecito); checklist con orario limite e ruolo, voci in ritardo, nota sulla voce, «solo le mie», storia dei 7 giorni; dotazione con valore, rotture registrate con motivo e costo, conta che resta nella storia |
  | Bar e drink list | `/bar/` | pronto (da accendere in Moduli): bottiglie piene e livello di quella aperta a decimi (la conta è un tocco), dosi versate, sotto scorta, «finisce tra…» e ordine al fornitore su WhatsApp, conta del bar per posizione; ricette in cl con metodo, bicchiere, ghiaccio, guarnizione e racconto, costo calcolato dalle bottiglie e costo % sul prezzo (con il prezzo per stare al 22%), venduti a 30 giorni; drink e lisci «in carta» entrano nella carta del Servizio e del room dining, ogni comanda scarica le dosi (e i pezzi: toniche, birre) e quando una bottiglia finisce i drink che la usano non si ordinano più; carta del bar da stampare o condividere; bicchieri e attrezzi con rotture e costo del mese. **Con l'AI**: fattura, DDT o listino fotografati → prodotti abbinate alle bottiglie (o nuove), bottiglie e pezzi caricati, costi aggiornati con la differenza e i drink che cambiano costo; conta da foto dello scaffale, del bancone o del foglio di conta (piene e livello a decimi, righe incerte da controllare); ricette dalla carta, dal ricettario o dai soli nomi (dosi standard proposte per i classici), collegate alle bottiglie, nuove o aggiornate. Storia dei costi: ogni cambio resta (con il documento) e i «costi saliti» mostrano i drink toccati e il prezzo per tornare al 22% |
  | Ospitalità e camere | `/ospitalita/` | pronto (da accendere in Moduli): oggi e domani con arrivi (camera pronta o da rifare, amenity da preparare, check-in), partenze con il conto della camera, ospiti in casa con i servizi inclusi del giorno (colazione segnata, cena da prenotare o già prenotata); camere per piano con occupazione e pulizie con un tocco, camere aggiunte a blocchi; soggiorni con date, persone, camera (solo libere), pacchetto, servizi in più, allergie e preferenze; pacchetti salvati da modelli (B&B, mezza pensione, pensione completa, romantico, benessere) che si aggiornano una volta per tutti i soggiorni; room dining dalla carta del Servizio con allergeni segnalati, orario, stato della consegna, incluso nel pacchetto o in camera, scarico di cantina e bar; arrivi da foto o testo (lista del gestionale, Booking, email) con l'AI. La **scheda ospite è una sola** con le Prenotazioni: allergie, preferenze e VIP valgono per albergo, ristorante e bar, nei due sensi. Nel Servizio il conto del tavolo va **in camera** (la cena inclusa si vede ma non si paga, le bevande vanno sul conto) |

## Back end (database e API)
Le regole stanno nel database, non nell'app: valgono per ogni telefono, anche senza rete o con un'app vecchia.
- **Eventi tra moduli** (`supabase/eventi.sql`): conto chiesto, tavoli aperti e chiusi, marce, prenotazioni nuove e arrivi, no show, vini finiti o sotto scorta, briefing pubblicato. Li scrive il database (trigger); ogni modulo li riceve in tempo reale (`core/avvisi.js`): avviso in alto con un tocco al modulo giusto, e diario della sala nella home.
- **Chiusura di giornata** (`supabase/giornata.sql`, Servizio › Giornata): incasso, coperti, pranzo e cena, scontrino medio, piatti e vini venduti, prenotazioni, no show e walk-in; si condivide o si scarica in CSV. Il giorno di servizio va fino alle 5 del mattino (ora italiana).
- **Foglio di recap** (`supabase/recap.sql`, `api/assist.js`, Servizio › Giornata): a fine servizio si fotografano il foglio scritto a mano, lo scontrino di chiusura (Z) e il POS, anche insieme, o si scrivono due righe. L'AI (Groq) prima trascrive, poi estrae: cassa, venduto, vini a bottiglia e al calice, no show, prenotazioni prese a voce, rotture, esauriti, note. Chi guida la sala controlla e corregge gli abbinamenti, poi conferma: la Cantina scarica i vini, le Prenotazioni segnano i no show e aggiungono le nuove, il Briefing toglie le rotture dalla dotazione, la carta toglie gli esauriti, la chiusura mostra la cassa del foglio accanto ai tavoli chiusi. Inviato due volte vale una; si annulla con un tocco. C'è anche il foglio vuoto da stampare.
- **Collegamento con la cucina** (home › Locale): un indirizzo privato `/api/riepilogo?k=…` (anche `&giorno=AAAA-MM-GG`, `&formato=testo`) da cui Chef's Organizer o il commercialista leggono la chiusura. La chiave si vede una volta, nel database c'è solo la sua impronta, e si revoca quando vuoi.
- **Integrità e velocità** (`supabase/prestazioni.sql`, sempre per ultimo): nessun dato può puntare a un altro locale, indici su ogni collegamento e sulle ricerche del servizio.
- **Salute**: ogni file SQL scrive la sua versione; se il database è indietro rispetto all'app, la home del titolare dice di rilanciare `supabase/tutto.sql`.

La versione precedente (React, dati solo sul telefono) resta nella cronologia di git.

## Ruoli
| Ruolo | Cosa fa |
|---|---|
| Titolare, Admin, Maître | tutto: moduli, brigata, disegno della sala, carta, nome e logo |
| Sommelier | modifica la carta (vini compresi) e il bar |
| Barman | cura il bar: bottiglie, carichi e conte, ricette e prezzi dei drink, bicchieri |
| Accoglienza | soggiorni, arrivi e partenze, camere e pacchetti (anche chef de rang, maître e admin) |
| Chef de rang | guida il suo rango, toglie le righe già in marcia |
| Demi chef de rang, Commis di sala, Barman, Accoglienza, Staff | aprono i tavoli, prendono le comande, mandano in marcia, chiudono i conti |

I permessi li applica il database (regole RLS), non solo l'app.

## Messa online (una volta sola)

### 1. Supabase (progetto nuovo)
1. Crea un nuovo progetto su supabase.com (meglio in regione UE).
2. **SQL Editor → New query**: incolla e lancia **`supabase/tutto.sql`** (contiene core, Servizio, Prenotazioni, Cantina, Briefing, Bar, Ospitalità, eventi, giornata, recap e prestazioni nell'ordine giusto; si può rilanciare; si rigenera con `node scripts/sql.mjs`).
3. **Project Settings → Data API**: copia il *Project URL*. **Project Settings → API Keys → scheda «Legacy API Keys»**: copia la chiave *anon public* (comincia con `eyJ…`). Va bene anche la *Publishable key* (`sb_publishable_…`) della scheda accanto. In alternativa, il tasto **Connect** in alto nella pagina del progetto mostra URL e chiave insieme.

### 2. Login con Google
1. Google Cloud Console → *APIs & Services → Credentials* → **OAuth client ID** (*Web application*), redirect URI: `https://<progetto>.supabase.co/auth/v1/callback`.
2. Supabase → **Authentication → Sign In / Providers → Google**: incolla Client ID e Client Secret.
3. Supabase → **Authentication → URL Configuration**: *Site URL* `https://<app>.vercel.app`, *Redirect URLs* `https://<app>.vercel.app/**`.

### 3. Vercel
1. Importa il repository: nessun build (Framework Preset: *Other*, niente comando di build), sito statico + API in `api/`.
2. Variabili: `SUPABASE_URL`, `SUPABASE_ANON_KEY` e, per il foglio di recap, `GROQ_API_KEY` (la stessa di Chef's Organizer va bene: serve al foglio di recap, all'import delle prenotazioni e degli arrivi da foto, al carico dei vini e del bar dalle fatture, alla conta del bar da foto e alle ricette dei drink). Redeploy.

### 4. Prova
Accedi, vai su **Locale → Carica la sala demo** (tavoli, carta, prenotazioni, cantina e briefing di prova), poi apri i moduli.

## Prove
- `bash tests/sql.sh` — tutto il database su un Postgres vuoto, due volte, più permessi e flusso di servizio.
- `node tests/smoke.mjs` — l'interfaccia con un Supabase finto (serve `npm i playwright`).
- `node tests/reale.mjs` — l'app vera nel browser sul database vero: le chiamate REST passano da `tests/pgrest.mjs` (stessa forma di Supabase, ruoli e RLS veri), con un titolare e un commis; ogni azione si controlla nel database (serve anche `npm i pg`).
