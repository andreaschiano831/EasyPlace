# Sala Pro · gestione della sala

Rifatto da zero con l'impostazione di Chef's Organizer: un **core** comune e dei **moduli** che ogni sala accende quando le servono. App indipendente: repository, database Supabase e deploy suoi.

- **Core** (sempre attivo): accesso con Google e cambio account, sale (la propria e quelle delle brigate di cui si fa parte), brigata di sala con ruoli e inviti, il proprio rango, nome, logo e pagina d'accesso personalizzata, scelta dei moduli, temi dei colori, veste «Maison».
- **Moduli**:
  | Modulo | Cartella | Stato |
  |---|---|---|
  | Servizio e tavoli | `/servizio/` | pronto: mappa della sala per ambienti (tavoli disegnati e trascinati col dito, con forma, posti e rango), stato dei tavoli in tempo reale su tutti i telefoni, apertura con coperti, nome e allergie, comanda dalla carta per uscite (Subito, 1ª, 2ª…) con avviso allergeni, marcia e servita per uscita, fuori carta, sposta tavolo, conto e chiusura con incasso, tavoli da riapparecchiare, lista «Comande» in ordine di urgenza, carta con lista incollata, lavoro senza rete |
  | Prenotazioni e ospiti | `/prenotazioni/` | in arrivo |
  | Cantina e carta dei vini | `/cantina/` | in arrivo |
  | Briefing e mise en place | `/briefing/` | in arrivo |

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
2. **SQL Editor → New query**: incolla e lancia **`supabase/tutto.sql`** (contiene `supabase/core.sql` e `servizio/supabase/schema.sql` nell'ordine giusto; si può rilanciare; si rigenera con `node scripts/sql.mjs`).
3. **Project Settings → API**: copia *Project URL* e chiave *anon public*.

### 2. Login con Google
1. Google Cloud Console → *APIs & Services → Credentials* → **OAuth client ID** (*Web application*), redirect URI: `https://<progetto>.supabase.co/auth/v1/callback`.
2. Supabase → **Authentication → Sign In / Providers → Google**: incolla Client ID e Client Secret.
3. Supabase → **Authentication → URL Configuration**: *Site URL* `https://<app>.vercel.app`, *Redirect URLs* `https://<app>.vercel.app/**`.

### 3. Vercel
1. Importa il repository: nessun build (Framework Preset: *Other*, niente comando di build), sito statico + API in `api/`.
2. Variabili: `SUPABASE_URL`, `SUPABASE_ANON_KEY`. Redeploy.

### 4. Prova
Accedi, vai su **Locale → Carica la sala demo**, poi apri **Servizio e tavoli**.

## Prove
- `bash tests/sql.sh` — tutto il database su un Postgres vuoto, due volte, più permessi e flusso di servizio.
- `node tests/smoke.mjs` — l'interfaccia con un Supabase finto (serve `npm i playwright`).
