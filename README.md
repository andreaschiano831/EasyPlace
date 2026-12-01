# Sala Pro · gestione della sala

Rifatto da zero con l'impostazione di Chef's Organizer: un **core** comune e dei **moduli** che ogni sala accende quando le servono. App indipendente: repository, database Supabase e deploy suoi.

- **Core** (sempre attivo): accesso con Google e cambio account, sale (la propria e quelle delle brigate di cui si fa parte), brigata di sala con ruoli e inviti, il proprio rango, nome, logo e pagina d'accesso personalizzata, scelta dei moduli, temi dei colori, veste «Maison».
- **Moduli**:
  | Modulo | Cartella | Stato |
  |---|---|---|
  | Servizio e tavoli | `/servizio/` | pronto: mappa della sala per ambienti (tavoli disegnati e trascinati col dito, con forma, posti e rango), stato dei tavoli in tempo reale su tutti i telefoni, apertura con coperti, nome e allergie, comanda dalla carta per uscite (Subito, 1ª, 2ª…) con avviso allergeni, marcia e servita per uscita, fuori carta, sposta tavolo, conto e chiusura con incasso, tavoli da riapparecchiare, lista «Comande» in ordine di urgenza, carta con lista incollata, lavoro senza rete |
  | Prenotazioni e ospiti | `/prenotazioni/` | pronto: agenda per giorno (pranzo e cena) con coperti, VIP e allergie, nuova prenotazione con scheda ospite richiamata dal nome (telefono, allergie, preferenze, VIP), tavolo con controllo dei tavoli già presi nelle stesse ore, conferma su WhatsApp, «Arrivati» che apre il tavolo nel Servizio, no show e cancellazioni, lista d'attesa, walk-in sui tavoli liberi, schede ospite con visite e spesa contate alla chiusura del conto |
  | Cantina e carta dei vini | `/cantina/` | pronto: etichette per tipologia con bottiglie, bottiglia aperta al calice, sotto scorta e valore a costo, uscite (vendita, calici, rottura, omaggio), carichi con costo, inventario, lista incollata, carta dei vini da stampare; i vini in carta e al calice entrano nella carta del Servizio, la comanda scarica la cantina da sola e il vino finito non si può più ordinare |
  | Briefing e mise en place | `/briefing/` | pronto: briefing di pranzo e cena con coperti, allergie, VIP e occasioni presi dalle Prenotazioni, fuori carta, note per sala e cucina, obiettivo, esauriti che spariscono dalla carta del Servizio, invio nel gruppo, chi l'ha letto; checklist di apertura, chiusura e settimanale con nome e ora; dotazione di posate, tovagliato, cristalli e porcellane con sotto scorta |

La versione precedente (React, dati solo sul telefono) resta nella cronologia di git.

## Ruoli
| Ruolo | Cosa fa |
|---|---|
| Titolare, Admin, Maître | tutto: moduli, brigata, disegno della sala, carta, nome e logo |
| Sommelier | modifica la carta (vini compresi) |
| Chef de rang | guida il suo rango, toglie le righe già in marcia |
| Demi chef de rang, Commis di sala, Barman, Accoglienza, Staff | aprono i tavoli, prendono le comande, mandano in marcia, chiudono i conti |

I permessi li applica il database (regole RLS), non solo l'app.

## Messa online (una volta sola)

### 1. Supabase (progetto nuovo)
1. Crea un nuovo progetto su supabase.com (meglio in regione UE).
2. **SQL Editor → New query**: incolla e lancia **`supabase/tutto.sql`** (contiene core, Servizio, Prenotazioni, Cantina e Briefing nell'ordine giusto; si può rilanciare; si rigenera con `node scripts/sql.mjs`).
3. **Project Settings → API**: copia *Project URL* e chiave *anon public*.

### 2. Login con Google
1. Google Cloud Console → *APIs & Services → Credentials* → **OAuth client ID** (*Web application*), redirect URI: `https://<progetto>.supabase.co/auth/v1/callback`.
2. Supabase → **Authentication → Sign In / Providers → Google**: incolla Client ID e Client Secret.
3. Supabase → **Authentication → URL Configuration**: *Site URL* `https://<app>.vercel.app`, *Redirect URLs* `https://<app>.vercel.app/**`.

### 3. Vercel
1. Importa il repository: nessun build (Framework Preset: *Other*, niente comando di build), sito statico + API in `api/`.
2. Variabili: `SUPABASE_URL`, `SUPABASE_ANON_KEY`. Redeploy.

### 4. Prova
Accedi, vai su **Locale → Carica la sala demo** (tavoli, carta, prenotazioni, cantina e briefing di prova), poi apri i moduli.

## Prove
- `bash tests/sql.sh` — tutto il database su un Postgres vuoto, due volte, più permessi e flusso di servizio.
- `node tests/smoke.mjs` — l'interfaccia con un Supabase finto (serve `npm i playwright`).
