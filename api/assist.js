// Assistente AI di Sala Pro: legge il foglio di recap di fine servizio (anche scritto a mano, anche misto
// con lo scontrino di chiusura Z e lo scontrino del POS) e lo trasforma in dati da confermare.
// Ogni richiesta deve arrivare da un account collegato (token Supabase dell'utente) e dallo stesso sito.
// La chiave resta su Vercel: GROQ_API_KEY.
// GET  /api/assist                                         -> { ok, configured }
// POST /api/assist { mode:'recap', images:[…] | text, nomi:{ piatti, vini, dotazione, prenotati } }
//      -> { recap: { cassa, venduto, vini, no_show, prenotazioni, rotture, esauriti, note }, ocr }
// POST /api/assist { mode:'prenotazioni', images:[…] | text, giorno, nomi:{ ospiti } }
//      -> { prenotazioni: [{ nome, giorno, ora, coperti, telefono, allergie, occasione, note }], ocr }
//      (agenda di carta, messaggi WhatsApp o email, appunti presi al telefono)
// POST /api/assist { mode:'vini', images:[…] | text, nomi:{ vini } }
//      -> { documento: { fornitore, numero, data, righe:[{ nome, produttore, annata, formato, qta, prezzo }] }, ocr }
//      (fattura o DDT del fornitore di vini: le bottiglie arrivate e il costo)
// POST /api/assist { mode:'arrivi', images:[…] | text, giorno, nomi:{ camere, pacchetti, ospiti } }
//      -> { arrivi: [{ nome, arrivo, partenza, notti, adulti, bambini, camera, pacchetto, ora, telefono, lingua, allergie, occasione, vip, note }], ocr }
//      (lista degli arrivi del gestionale dell'albergo, email di agenzie e portali, fogli a mano)
// POST /api/assist { mode:'bar_doc', images:[…] | text, nomi:{ bottiglie } }
//      -> { documento: { fornitore, numero, data, tipo, righe:[{ nome, marca, categoria, misura, formato_cl, qta, prezzo }] }, ocr }
//      (fattura, DDT o listino del fornitore del bar: bottiglie e pezzi arrivati, costo netto a bottiglia o pezzo)
// POST /api/assist { mode:'bar_conta', images:[…], nomi:{ bottiglie } }
//      -> { righe: [{ nome, piene, livello, certezza }], foto }
//      (foto dello scaffale o del bancone, oppure del foglio della conta: piene e decimi della bottiglia aperta)
// POST /api/assist { mode:'drink', images:[…] | text, nomi:{ bottiglie, bicchieri, drink } }
//      -> { drink: [{ nome, categoria, prezzo, ingredienti:[{ nome, cl, pz }], metodo, bicchiere, ghiaccio, guarnizione, racconto, allergeni, dosi_proposte }], ocr }
//      (carta dei drink, ricettario, appunti, o solo i nomi: per i classici propone le dosi IBA)
//
// La foto si legge in due passaggi per non inventare dati:
//   1) il modello visivo trascrive ogni foto così com'è (anche a mano, colonne e caselle comprese)
//   2) un modello di testo estrae i campi usando solo la trascrizione e i nomi che la sala conosce
const GROQ_URL = process.env.GROQ_API_URL || 'https://api.groq.com/openai/v1/chat/completions';
const VISION = ['meta-llama/llama-4-scout-17b-16e-instruct', 'meta-llama/llama-4-maverick-17b-128e-instruct'];
const TEXT = ['openai/gpt-oss-120b', 'llama-3.3-70b-versatile', 'openai/gpt-oss-20b'];
if (process.env.GROQ_VISION_MODEL) VISION.unshift(process.env.GROQ_VISION_MODEL);
if (process.env.GROQ_TEXT_MODEL) TEXT.unshift(process.env.GROQ_TEXT_MODEL);

const SB_URL = String(process.env.SUPABASE_URL || '').trim().replace(/\/(rest|auth|storage)\/v1.*$/i, '').replace(/\/+$/, '');
const SB_ANON = String(process.env.SUPABASE_ANON_KEY || '').trim();

function sbHeaders(tok) {
  const h = { apikey: SB_ANON };
  if (!/^sb_/.test(SB_ANON) || tok) h.Authorization = 'Bearer ' + (tok || SB_ANON);
  return h;
}
async function authUser(req) {
  const tok = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  if (!tok || !SB_URL || !SB_ANON) return null;
  try {
    const r = await fetch(SB_URL + '/auth/v1/user', { headers: sbHeaders(tok) });
    if (!r.ok) return null;
    const u = await r.json();
    return u && u.id ? u : null;
  } catch (e) { return null; }
}
// limite di richieste per persona (supabase/core.sql: wl_ai_conta); se il database non risponde blocca, la chiave AI costa
async function limite(req) {
  const tok = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  try {
    const r = await fetch(SB_URL + '/rest/v1/rpc/wl_ai_conta', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, sbHeaders(tok)), body: '{}' });
    if (r.status === 404) return { ok: true };   // database non ancora aggiornato
    if (!r.ok) return { ok: false, troppe: 'errore' };
    const j = await r.json();
    return j && j.ok === false ? j : { ok: true };
  } catch (e) { return { ok: false, troppe: 'errore' }; }
}
function limiteMsg(j) {
  if (j.troppe === 'errore') return 'Non riesco a controllare il limite dell’AI: riprova tra poco.';
  return j.troppe === 'giorno' ? 'Hai usato l’AI molte volte oggi: riprova domani.' : 'Troppe richieste all’AI in poco tempo: riprova tra qualche minuto.';
}
function sameOrigin(req) {
  const origin = req.headers.origin || req.headers.referer || '';
  if (!origin) return false;
  try {
    const host = new URL(origin).host;
    return host === req.headers.host || /^localhost(:\d+)?$/.test(host);
  } catch (e) { return false; }
}
const strip = (t) => String(t || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
const gone = (m) => /does not exist|decommissioned|deprecated|not found|do not have access|model_not_found|not supported/i.test(m);
function parseJson(text) {
  const clean = String(text).replace(/```json|```/g, '').trim();
  try { return JSON.parse(clean); } catch (e) {}
  const m = clean.match(/\{[\s\S]*\}/);
  if (m) { try { return JSON.parse(m[0]); } catch (e) {} }
  return null;
}
async function chat(key, kind, system, user, image, json) {
  const models = kind === 'vision' ? VISION : TEXT;
  let last = '';
  for (const model of models) {
    const content = image ? [{ type: 'text', text: user }, { type: 'image_url', image_url: { url: image } }] : user;
    const body = { model, temperature: 0, max_completion_tokens: 6000, messages: [{ role: 'system', content: system }, { role: 'user', content }] };
    if (json) body.response_format = { type: 'json_object' };
    if (model.indexOf('openai/gpt-oss') === 0) body.reasoning_effort = 'medium';
    const send = (b) => fetch(GROQ_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify(b) });
    let res = await send(body);
    let data = await res.json().catch(() => null);
    let em = (data && data.error && data.error.message) || '';
    if (!res.ok && res.status === 400 && (body.reasoning_effort || body.response_format) && /reasoning|json|response_format/i.test(em)) {
      delete body.reasoning_effort; delete body.response_format;
      res = await send(body); data = await res.json().catch(() => null); em = (data && data.error && data.error.message) || '';
    }
    const out = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (res.ok && out) return { text: strip(out) };
    if (res.status === 401) return { error: 'Chiave Groq non valida', status: 401 };
    if (res.status === 429) return { error: 'Troppe richieste all’AI: attendi 30 secondi e riprova.', status: 429 };
    last = em || 'Errore Groq ' + res.status;
    if (gone(last) || res.status === 404) continue;
    return { error: last, status: res.status || 502 };
  }
  return { error: 'Nessun modello AI disponibile (' + last + ')', status: 502 };
}

const OCR_RECAP = 'Sei un sistema OCR di precisione per i documenti di fine servizio di un ristorante: fogli di recap scritti a mano dalla sala (in stampatello o corsivo), ' +
  'scontrini di chiusura della cassa (rapporto Z, venduto per reparto o per articolo), scontrini e chiusure del POS, stampe del gestionale. Una foto può contenerne più di uno. ' +
  'Trascrivi tutto riga per riga nello stesso ordine, con numeri e importi esattamente come sono scritti. Mantieni i titoli delle sezioni o colonne ' +
  '(es. CASSA, INCASSO, CONTANTI, POS, COPERTI, VENDUTO, VINI, BOTTIGLIE, CALICI, NO SHOW, PRENOTAZIONI, ROTTURE, ESAURITI, NOTE) e scrivi «[sezione: titolo]» prima delle sue voci. ' +
  'Se ci sono più documenti, separali con «--- DOCUMENTO: tipo ---» (foglio a mano, scontrino Z, POS…). Segna caselle spuntate con [x] e vuote con [ ]. ' +
  'Se una parola è incerta scrivila come la leggi. Non saltare righe, nemmeno le note a margine. Rispondi solo con la trascrizione. Se non c’è testo leggibile rispondi: NESSUN TESTO';
const RECAP = 'Ricevi la trascrizione dei documenti di fine servizio di un ristorante (foglio di recap a mano della sala, scontrino di chiusura Z, POS) e gli elenchi dei NOMI CONOSCIUTI della sala. Restituisci SOLO un oggetto JSON:\n' +
  '{"cassa":{"incasso":null,"contanti":null,"pos":null,"coperti":null,"scontrini":null,"servizio":"cena"},"venduto":[{"nome":"","qta":null}],"vini":[{"nome":"","bottiglie":0,"calici":0}],' +
  '"no_show":[""],"prenotazioni":[{"nome":"","giorno":"","ora":"","coperti":null,"telefono":"","note":""}],"rotture":[{"nome":"","qta":null}],"esauriti":[""],"note":[""]}\n' +
  'REGOLE: usa SOLO quello che è scritto, non inventare. Importi in euro come numero col punto (es. «2.430,50» → 2430.5). ' +
  '"cassa": "incasso" = totale incassato del servizio o della giornata IVA inclusa (dal foglio o dal totale dello scontrino Z: se ci sono entrambi e non coincidono usa lo scontrino Z e scrivi la differenza in "note"); ' +
  '"contanti" e "pos" = gli importi per metodo di pagamento se scritti (il totale del POS o delle carte va in "pos"); "coperti" = coperti/clienti/pax; "scontrini" = numero di scontrini se scritto; "servizio" = "pranzo", "cena" o "giorno". ' +
  '"venduto" = piatti e bevande venduti con le porzioni (non i vini a bottiglia o al calice, che vanno in "vini"); se lo stesso piatto compare più volte somma; non mettere totali, reparti generici, IVA, coperto, sconti. ' +
  '"vini" = vini venduti: "bottiglie" = bottiglie intere, "calici" = calici al bicchiere (es. «Falanghina 2 bt + 4 cal» → bottiglie 2, calici 4). ' +
  '"no_show" = nomi delle prenotazioni che non si sono presentate (no show, non venuti, assenti). "prenotazioni" = prenotazioni nuove prese a voce o al telefono durante il servizio, con giorno (AAAA-MM-GG; «domani», «sabato» ecc. calcolali dalla DATA DI OGGI), ora (HH:MM), coperti, telefono e note se scritti. ' +
  '"rotture" = oggetti rotti o persi (bicchieri, calici, piatti, posate, tovaglioli…) con la quantità. "esauriti" = piatti finiti/terminati/esauriti durante il servizio. "note" = tutto il resto, una nota per voce, com’è scritto (reclami, complimenti, guasti, cose da ricordare). ' +
  'Se una voce corrisponde chiaramente a un NOME CONOSCIUTO (anche abbreviato, con errori di scrittura o in maiuscolo) usa ESATTAMENTE quel nome; altrimenti scrivilo con le maiuscole normali. ' +
  'Non tralasciare nessuna riga: se non sai dove metterla, mettila in "note" com’è scritta. Liste vuote se non c’è niente.';

const OCR_PREN = 'Sei un sistema OCR di precisione per le prenotazioni di un ristorante: pagine dell’agenda di carta scritte a mano, schermate di messaggi (WhatsApp, email, SMS), appunti presi al telefono. ' +
  'Trascrivi tutto riga per riga nello stesso ordine, con orari, numeri di persone e telefoni esattamente come sono scritti, e la data della pagina se c’è. Se una parola è incerta scrivila come la leggi. ' +
  'Rispondi solo con la trascrizione. Se non c’è testo leggibile rispondi: NESSUN TESTO';
const PREN = 'Ricevi la trascrizione di prenotazioni di un ristorante (agenda a mano, messaggi, appunti) e gli OSPITI CONOSCIUTI. Restituisci SOLO un oggetto JSON:\n' +
  '{"prenotazioni":[{"nome":"","giorno":"AAAA-MM-GG","ora":"HH:MM","coperti":null,"telefono":"","allergie":[""],"occasione":"","note":""}]}\n' +
  'REGOLE: una voce per prenotazione; non inventare. "giorno": la data della pagina o del messaggio; «oggi», «domani», «sabato», «il 14» calcolali dalla DATA DI OGGI (sempre nel futuro più vicino); se manca, la DATA DI OGGI. ' +
  '"ora" in 24 ore (es. «8 e mezza» di sera → 20:30; «ore 9» per una cena → 21:00); se manca "". "coperti" = numero di persone (es. «x4», «4 pax», «in 4», «2+1 bambino» → 3). "telefono" come scritto. ' +
  '"allergie" solo tra: glutine, crostacei, uova, pesce, arachidi, soia, latte, frutta a guscio, sedano, senape, sesamo, solfiti, lupini, molluschi (es. «celiaco» → glutine, «intollerante al lattosio» → latte). ' +
  '"occasione" se scritta (compleanno, anniversario, lavoro…). "note" = il resto (seggiolone, tavolo fuori, torta…). Se il nome corrisponde chiaramente a un OSPITE CONOSCIUTO usa esattamente quel nome. Lista vuota se non ci sono prenotazioni.';

const OCR_DOC = 'Sei un sistema OCR di precisione. Trascrivi ESATTAMENTE tutto il testo del documento (fattura, DDT o bolla di un fornitore di vini), riga per riga, nello stesso ordine. ' +
  'Copia numeri, annate, formati, quantità e prezzi come sono scritti. Mantieni le righe delle tabelle sulla stessa riga separando le colonne con " | ". Se qualcosa non è leggibile scrivi [?]. ' +
  'Rispondi solo con la trascrizione. Se non c’è testo leggibile rispondi: NESSUN TESTO';
const VINI = 'Ricevi la trascrizione di una fattura o di un DDT di un fornitore di vini e l’elenco dei VINI IN CANTINA. Restituisci SOLO un oggetto JSON:\n' +
  '{"fornitore":"","numero":"","data":"AAAA-MM-GG","righe":[{"nome":"","produttore":"","annata":null,"formato":"0,75 l","qta":null,"prezzo":null}]}\n' +
  'REGOLE: una riga per vino; salta trasporto, cauzioni, contributi, IVA e totali. "qta" = numero di BOTTIGLIE (se è scritto in cartoni, moltiplica per le bottiglie del cartone se indicate, es. «2 ct x 6» → 12). ' +
  '"prezzo" = costo di UNA bottiglia IVA esclusa, già scontato se c’è lo sconto di riga (numero col punto); se c’è solo l’importo di riga dividilo per le bottiglie. "annata" numero a 4 cifre o null. "formato" (0,375 l, 0,75 l, 1,5 l…) se scritto, altrimenti "0,75 l". ' +
  '"fornitore" = chi emette il documento (non il destinatario). Se un vino corrisponde chiaramente a un VINO IN CANTINA usa esattamente quel nome (senza l’annata); altrimenti scrivi il nome del vino con le maiuscole normali e il produttore a parte. Non inventare righe.';

const OCR_ARR = 'Sei un sistema OCR di precisione per gli arrivi di un albergo: stampe della lista arrivi del gestionale (PMS), conferme di Booking, Expedia e agenzie, email, fogli scritti a mano. ' +
  'Trascrivi tutto riga per riga nello stesso ordine, con nomi, date, numero di notti, persone (adulti e bambini), numeri di camera, trattamento (BB, HB, FB, pacchetti), orari e note esattamente come sono scritti. ' +
  'Mantieni le righe delle tabelle sulla stessa riga separando le colonne con " | ". Se una parola è incerta scrivila come la leggi. Rispondi solo con la trascrizione. Se non c’è testo leggibile rispondi: NESSUN TESTO';
const ARR = 'Ricevi la trascrizione degli arrivi di un albergo (lista del gestionale, conferme di prenotazione, email, appunti) con le CAMERE, i PACCHETTI e gli OSPITI CONOSCIUTI. Restituisci SOLO un oggetto JSON:\n' +
  '{"arrivi":[{"nome":"","arrivo":"AAAA-MM-GG","partenza":"AAAA-MM-GG","notti":null,"adulti":null,"bambini":null,"camera":"","pacchetto":"","ora":"HH:MM","telefono":"","lingua":"","allergie":[""],"occasione":"","vip":false,"note":""}]}\n' +
  'REGOLE: una voce per soggiorno (una camera); non inventare. Date in AAAA-MM-GG: «oggi», «domani», «sabato», «dal 12 al 15» calcolale dalla DATA DI OGGI (sempre nel futuro più vicino); se c’è solo il numero di notti, "partenza" = arrivo + notti. ' +
  '"adulti" e "bambini" (es. «2+1», «2 ad. 1 chd», «3 pax» → adulti 3). "camera" = il numero della camera se scritto (deve essere una delle CAMERE, altrimenti ""). ' +
  '"pacchetto" = il trattamento o pacchetto: se corrisponde a uno dei PACCHETTI (BB/B&B = Bed & Breakfast, HB = mezza pensione, FB = pensione completa) usa esattamente quel nome, altrimenti scrivilo com’è. ' +
  '"ora" = ora di arrivo prevista (ETA) in 24 ore se scritta. "lingua" in italiano dalla lingua o nazionalità se scritta (es. DE → Tedesco, GB/US → Inglese). ' +
  '"allergie" solo tra: glutine, crostacei, uova, pesce, arachidi, soia, latte, frutta a guscio, sedano, senape, sesamo, solfiti, lupini, molluschi (es. «celiaco» → glutine, «lattosio» → latte, «frutta secca» → frutta a guscio). ' +
  '"occasione" se scritta (luna di miele, anniversario, compleanno…); "vip" true solo se scritto VIP o simile; "note" = il resto (culla, letti separati, transfer, arrivo tardi…). ' +
  'Se il nome corrisponde chiaramente a un OSPITE CONOSCIUTO usa esattamente quel nome. Lista vuota se non ci sono arrivi.';
const OCR_BAR = 'Sei un sistema OCR di precisione per i documenti del bar di un ristorante o di un albergo: fatture, DDT, bolle e listini prezzi di fornitori di distillati, liquori, vini, birre, bibite e sciroppi. ' +
  'Trascrivi ESATTAMENTE tutto, riga per riga e nello stesso ordine: codici, descrizioni, formati (cl, l, ml), confezioni (CT, conf., x6, x24), quantità, prezzi unitari, sconti, importi, aliquote IVA e totali. ' +
  'Mantieni le righe delle tabelle sulla stessa riga separando le colonne con " | " e scrivi una volta l’intestazione delle colonne. Se qualcosa non è leggibile scrivi [?]. Rispondi solo con la trascrizione. Se non c’è testo leggibile rispondi: NESSUN TESTO';
const BAR_DOC = 'Ricevi la trascrizione di un documento di un fornitore del bar (fattura, DDT, bolla o listino) e le BOTTIGLIE DEL BAR (nome · formato). Restituisci SOLO un oggetto JSON:\n' +
  '{"fornitore":"","numero":"","data":"AAAA-MM-GG","tipo":"fattura|ddt|listino","righe":[{"nome":"","marca":"","categoria":"","misura":"cl|pz","formato_cl":null,"qta":null,"prezzo":null}]}\n' +
  'REGOLE: una riga per prodotto; salta trasporto, cauzioni vuoti, spese, sconti di testata, IVA e totali. ' +
  '"qta" = numero di BOTTIGLIE o PEZZI arrivati, non di cartoni: «2 CT x 6» → 12, «1 conf. da 24» → 24; in un listino senza quantità "qta" = null. ' +
  '"prezzo" = costo unitario per UNA bottiglia o UN pezzo, IVA esclusa, già scontato se la riga ha uno sconto (es. 30,00 con sconto 10% → 27); se c’è solo l’importo della riga, prezzo = importo / qta; se il prezzo è per cartone, dividi per i pezzi del cartone. ' +
  '"formato_cl" in centilitri (0,7 l → 70; 1 l → 100; 75 cl → 75; 200 ml → 20; 33 cl → 33). ' +
  '"misura": "pz" per birre, bibite, toniche, ginger beer, acque e succhi in bottigliette o lattine (si contano a pezzi); "cl" per distillati, liquori, amari, vermouth, aperitivi, vini, spumanti e sciroppi (si versano a dosi). ' +
  '"categoria" tra: gin, vodka, rum, whisky, tequila, brandy, amaro, liquore, vermouth, aperitivo, vino, birra, bibita, sciroppo, altro. "marca" = il produttore o marchio se si capisce. ' +
  'Se un prodotto corrisponde chiaramente a una BOTTIGLIA DEL BAR (anche abbreviato o con un codice in più) usa ESATTAMENTE quel nome; altrimenti scrivi il nome commerciale pulito con le maiuscole normali (es. «GIN MARE 70CL» → «Gin Mare»). ' +
  '"data" in AAAA-MM-GG se scritta. Lista vuota se non ci sono prodotti.';
const BAR_FOTO = 'Sei un barman esperto che fa l’inventario guardando una foto. La foto può essere: uno SCAFFALE, un bancone o un frigo del bar con le bottiglie, oppure un FOGLIO DI CONTA (stampato o scritto a mano). ' +
  'Ricevi le BOTTIGLIE DEL BAR (nome · formato · come si conta). Restituisci SOLO un oggetto JSON:\n' +
  '{"tipo":"scaffale|foglio","righe":[{"nome":"","piene":0,"livello":null,"certezza":"alta|media|bassa"}]}\n' +
  'SCAFFALE: una riga per prodotto riconosciuto dall’etichetta; "piene" = bottiglie chiuse/piene di quel prodotto che vedi; "livello" = quanto resta nella bottiglia APERTA di quel prodotto in decimi da 0 a 9 ' +
  '(guarda l’altezza del liquido rispetto alla spalla della bottiglia: metà → 5, quasi vuota → 1, appena aperta → 9), null se non c’è una bottiglia aperta; per birre e bibite conta solo i pezzi in "piene" e "livello" null. ' +
  'Se non leggi bene l’etichetta o la bottiglia è nascosta usa "certezza":"bassa"; non inventare prodotti che non vedi. ' +
  'FOGLIO: leggi i numeri come sono scritti (es. «Gin Mare 3 + 0,6» o «3 e 6/10» → piene 3, livello 6; «Campari 2 ½» → piene 2, livello 5; «Tonica 28» → piene 28). ' +
  'In entrambi i casi, se un prodotto corrisponde a una BOTTIGLIA DEL BAR usa ESATTAMENTE quel nome. Lista vuota se non vedi bottiglie né righe.';
const OCR_DRINK = 'Sei un sistema OCR di precisione per carte dei drink e ricettari di cocktail (stampati, lavagne, appunti a mano). Trascrivi tutto riga per riga nello stesso ordine: ' +
  'titoli delle sezioni, nomi dei drink, ingredienti con le dosi (cl, ml, oz, dash, barspoon, top), metodo, bicchiere, guarnizione, descrizioni e prezzi esattamente come sono scritti. ' +
  'Se una parola è incerta scrivila come la leggi. Rispondi solo con la trascrizione. Se non c’è testo leggibile rispondi: NESSUN TESTO';
const DRINK = 'Ricevi una carta dei drink, un ricettario, appunti oppure solo un elenco di nomi di cocktail, con le BOTTIGLIE DEL BAR, i BICCHIERI e i DRINK GIÀ IN CARTA. Restituisci SOLO un oggetto JSON:\n' +
  '{"drink":[{"nome":"","categoria":"","prezzo":null,"ingredienti":[{"nome":"","cl":null,"pz":null}],"metodo":"","bicchiere":"","ghiaccio":"","guarnizione":"","racconto":"","allergeni":[""],"dosi_proposte":false}]}\n' +
  'REGOLE: un oggetto per drink, nello stesso ordine. Dosi in centilitri: 1 oz = 3 cl, 10 ml = 1 cl, 1 dash = 0,1 cl, 1 barspoon = 0,5 cl, «parti uguali» in cl reali se c’è il totale; «top», «colmare» con soda, tonica, prosecco → la dose tipica (soda 3 cl, prosecco 9 cl) ' +
  'oppure, per toniche, ginger beer e birre che si contano a bottiglietta, "pz": 1 e "cl": null. Se le dosi sono scritte usa quelle. Se mancano e il drink è un classico conosciuto (IBA o molto diffuso), usa le dosi standard e metti "dosi_proposte": true; se non lo conosci lascia "cl": null e non inventare. ' +
  '"metodo" solo tra shake, stir, build, blend, throw, muddle ("" se non si capisce). "categoria" = la sezione della carta (Cocktail, Signature, Analcolici, Spritz, After dinner…), "Cocktail" se non c’è. "prezzo" in euro come numero se scritto. ' +
  '"bicchiere": se corrisponde a uno dei BICCHIERI usa quel nome, altrimenti quello tipico (Tumbler basso, Highball, Coppa, Calice). "ghiaccio" (Cubetti, Cubo grande, Tritato, Senza), "guarnizione" e "racconto" (una riga, solo se scritta o se è un classico: la sua origine in poche parole). ' +
  '"allergeni" solo tra: glutine, crostacei, uova, pesce, arachidi, soia, latte, frutta a guscio, sedano, senape, sesamo, solfiti, lupini, molluschi (albume → uova, panna → latte, orzata → frutta a guscio, vini e spumanti → solfiti, birra → glutine). ' +
  'Per ogni ingrediente, se corrisponde a una BOTTIGLIA DEL BAR (stesso prodotto o la stessa tipologia quando la ricetta è generica: «gin» → il gin del bar più adatto, «vermouth rosso» → il vermouth rosso del bar) usa ESATTAMENTE quel nome; ' +
  'altrimenti scrivi l’ingrediente com’è (succo di lime, sciroppo di zucchero, albume, menta…). Se il drink ha lo stesso nome di uno dei DRINK GIÀ IN CARTA usa esattamente quel nome. Lista vuota se non ci sono drink.';
// foto: controlla formato e peso; trascrivi: primo passaggio (il modello visivo trascrive ogni foto)
function fotoDi(body, max) {
  const images = (Array.isArray(body.images) ? body.images : []).map((x) => String(x || '')).filter(Boolean).slice(0, max || 6);
  if (images.some((x) => !/^data:image\/(jpeg|png|webp);base64,/.test(x))) return { error: 'Formato immagine non supportato', status: 400 };
  if (images.some((x) => x.length > 6e6)) return { error: 'Foto troppo grande', status: 413 };
  return { images };
}
async function trascrivi(key, images, prompt, ask) {
  const pages = [];
  for (let i = 0; i < images.length; i++) {
    const o = await chat(key, 'vision', prompt, ask, images[i], false);
    if (o.error) return o;
    if (!/^NESSUN TESTO/i.test(o.text)) pages.push((images.length > 1 ? '--- FOTO ' + (i + 1) + ' ---\n' : '') + o.text);
  }
  if (!pages.length) return { error: 'Non trovo testo leggibile: rifai la foto più vicina e dritta', status: 422 };
  return { text: pages.join('\n') };
}
function lista(x, n) { return (Array.isArray(x) ? x : []).map((v) => String(v || '').slice(0, 70)).filter(Boolean).slice(0, n || 300); }

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') return res.status(200).json({ ok: true, configured: !!process.env.GROQ_API_KEY });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Metodo non consentito' });
  if (!sameOrigin(req)) return res.status(403).json({ error: 'Richiesta non autorizzata' });
  const user = await authUser(req);
  if (!user) return res.status(401).json({ error: 'Accedi con il tuo account per usare l’AI' });
  const key = process.env.GROQ_API_KEY;
  if (!key) return res.status(503).json({ error: 'L’AI non è ancora attiva: su Vercel aggiungi GROQ_API_KEY e fai Redeploy.' });
  const lim = await limite(req);
  if (!lim.ok) return res.status(429).json({ error: limiteMsg(lim) });
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = null; } }
  if (!body || typeof body !== 'object') return res.status(400).json({ error: 'Richiesta non valida' });
  try {
    if (body.mode === 'recap') {
      let text = typeof body.text === 'string' ? body.text.trim().slice(0, 12000) : '', ocr = '';
      const images = (Array.isArray(body.images) ? body.images : []).map((x) => String(x || '')).filter(Boolean).slice(0, 6);
      if (images.some((x) => !/^data:image\/(jpeg|png|webp);base64,/.test(x))) return res.status(400).json({ error: 'Formato immagine non supportato' });
      if (images.some((x) => x.length > 6e6)) return res.status(413).json({ error: 'Foto troppo grande' });
      if (!images.length && text.length < 3) return res.status(400).json({ error: 'Manca il foglio: una foto o qualche riga di testo' });
      if (images.length) {
        const pages = [];
        for (let i = 0; i < images.length; i++) {
          const o = await chat(key, 'vision', OCR_RECAP, 'Trascrivi i documenti di fine servizio.', images[i], false);
          if (o.error) return res.status(o.status >= 400 ? o.status : 502).json({ error: o.error });
          if (!/^NESSUN TESTO/i.test(o.text)) pages.push((images.length > 1 ? '--- FOTO ' + (i + 1) + ' ---\n' : '') + o.text);
        }
        if (!pages.length && text.length < 3) return res.status(422).json({ error: 'Non trovo testo leggibile: rifai la foto più vicina e dritta, con più luce' });
        ocr = pages.join('\n');
        text = (ocr + (text ? '\n--- AGGIUNTE A MANO ---\n' + text : '')).slice(0, 20000);
      }
      const n = body.nomi || {};
      const ctx = 'DATA DI OGGI: ' + String(body.giorno || new Date().toISOString().slice(0, 10)).slice(0, 10) + '\n' +
        'PIATTI IN CARTA: ' + lista(n.piatti).join('; ') + '\n' +
        'VINI IN CANTINA: ' + lista(n.vini).join('; ') + '\n' +
        'DOTAZIONE (posate, cristalli, tovagliato…): ' + lista(n.dotazione, 150).join('; ') + '\n' +
        'PRENOTATI DI OGGI: ' + lista(n.prenotati, 150).join('; ');
      const j = await chat(key, 'text', RECAP, ctx + '\n\nDOCUMENTI\n' + text, null, true);
      if (j.error) return res.status(j.status >= 400 ? j.status : 502).json({ error: j.error });
      const d = parseJson(j.text);
      if (!d) return res.status(502).json({ error: 'Non riesco a capire il foglio: riprova o scrivilo a mano' });
      return res.status(200).json({ recap: d, ocr: ocr });
    }
    if (body.mode === 'prenotazioni') {
      let text = typeof body.text === 'string' ? body.text.trim().slice(0, 12000) : '', ocr = '';
      const images = (Array.isArray(body.images) ? body.images : []).map((x) => String(x || '')).filter(Boolean).slice(0, 6);
      if (images.some((x) => !/^data:image\/(jpeg|png|webp);base64,/.test(x))) return res.status(400).json({ error: 'Formato immagine non supportato' });
      if (images.some((x) => x.length > 6e6)) return res.status(413).json({ error: 'Foto troppo grande' });
      if (!images.length && text.length < 3) return res.status(400).json({ error: 'Manca il testo o la foto delle prenotazioni' });
      if (images.length) {
        const pages = [];
        for (let i = 0; i < images.length; i++) {
          const o = await chat(key, 'vision', OCR_PREN, 'Trascrivi le prenotazioni.', images[i], false);
          if (o.error) return res.status(o.status >= 400 ? o.status : 502).json({ error: o.error });
          if (!/^NESSUN TESTO/i.test(o.text)) pages.push(o.text);
        }
        if (!pages.length && text.length < 3) return res.status(422).json({ error: 'Non trovo testo leggibile: rifai la foto più vicina e dritta' });
        ocr = pages.join('\n');
        text = (ocr + (text ? '\n' + text : '')).slice(0, 20000);
      }
      const n = body.nomi || {};
      const ctx = 'DATA DI OGGI: ' + String(body.giorno || new Date().toISOString().slice(0, 10)).slice(0, 10) + ' (' + String(body.giornoNome || '').slice(0, 20) + ')\nOSPITI CONOSCIUTI: ' + lista(n.ospiti, 300).join('; ');
      const j = await chat(key, 'text', PREN, ctx + '\n\nPRENOTAZIONI\n' + text, null, true);
      if (j.error) return res.status(j.status >= 400 ? j.status : 502).json({ error: j.error });
      const d = parseJson(j.text);
      if (!d || !Array.isArray(d.prenotazioni)) return res.status(502).json({ error: 'Non riesco a capire le prenotazioni: riprova o scrivile a mano' });
      return res.status(200).json({ prenotazioni: d.prenotazioni.slice(0, 60), ocr: ocr });
    }
    if (body.mode === 'vini') {
      let text = typeof body.text === 'string' ? body.text.trim().slice(0, 12000) : '', ocr = '';
      const images = (Array.isArray(body.images) ? body.images : []).map((x) => String(x || '')).filter(Boolean).slice(0, 6);
      if (images.some((x) => !/^data:image\/(jpeg|png|webp);base64,/.test(x))) return res.status(400).json({ error: 'Formato immagine non supportato' });
      if (images.some((x) => x.length > 6e6)) return res.status(413).json({ error: 'Foto troppo grande' });
      if (!images.length && text.length < 3) return res.status(400).json({ error: 'Manca la foto del documento' });
      if (images.length) {
        const pages = [];
        for (let i = 0; i < images.length; i++) {
          const o = await chat(key, 'vision', OCR_DOC, 'Trascrivi il documento.', images[i], false);
          if (o.error) return res.status(o.status >= 400 ? o.status : 502).json({ error: o.error });
          if (!/^NESSUN TESTO/i.test(o.text)) pages.push((images.length > 1 ? '--- PAGINA ' + (i + 1) + ' ---\n' : '') + o.text);
        }
        if (!pages.length) return res.status(422).json({ error: 'Non trovo testo leggibile: rifai la foto più vicina e dritta' });
        ocr = pages.join('\n'); text = (ocr + (text ? '\n' + text : '')).slice(0, 20000);
      }
      const j = await chat(key, 'text', VINI, 'VINI IN CANTINA: ' + lista((body.nomi || {}).vini, 400).join('; ') + '\n\nDOCUMENTO\n' + text, null, true);
      if (j.error) return res.status(j.status >= 400 ? j.status : 502).json({ error: j.error });
      const d = parseJson(j.text);
      if (!d || !Array.isArray(d.righe)) return res.status(502).json({ error: 'Non riesco a leggere il documento' });
      return res.status(200).json({ documento: d, ocr: ocr });
    }
    if (body.mode === 'arrivi') {
      let text = typeof body.text === 'string' ? body.text.trim().slice(0, 12000) : '', ocr = '';
      const images = (Array.isArray(body.images) ? body.images : []).map((x) => String(x || '')).filter(Boolean).slice(0, 6);
      if (images.some((x) => !/^data:image\/(jpeg|png|webp);base64,/.test(x))) return res.status(400).json({ error: 'Formato immagine non supportato' });
      if (images.some((x) => x.length > 6e6)) return res.status(413).json({ error: 'Foto troppo grande' });
      if (!images.length && text.length < 3) return res.status(400).json({ error: 'Manca la foto o il testo degli arrivi' });
      if (images.length) {
        const pages = [];
        for (let i = 0; i < images.length; i++) {
          const o = await chat(key, 'vision', OCR_ARR, 'Trascrivi gli arrivi.', images[i], false);
          if (o.error) return res.status(o.status >= 400 ? o.status : 502).json({ error: o.error });
          if (!/^NESSUN TESTO/i.test(o.text)) pages.push((images.length > 1 ? '--- FOTO ' + (i + 1) + ' ---\n' : '') + o.text);
        }
        if (!pages.length) return res.status(422).json({ error: 'Non trovo testo leggibile: rifai la foto più vicina e dritta' });
        ocr = pages.join('\n'); text = (ocr + (text ? '\n' + text : '')).slice(0, 20000);
      }
      const n = body.nomi || {};
      const ctx = 'DATA DI OGGI: ' + String(body.giorno || new Date().toISOString().slice(0, 10)).slice(0, 10) + ' (' + String(body.giornoNome || '').slice(0, 20) + ')\nCAMERE: ' + lista(n.camere, 300).join(', ') +
        '\nPACCHETTI: ' + lista(n.pacchetti, 60).join('; ') + '\nOSPITI CONOSCIUTI: ' + lista(n.ospiti, 400).join('; ');
      const j = await chat(key, 'text', ARR, ctx + '\n\nARRIVI\n' + text, null, true);
      if (j.error) return res.status(j.status >= 400 ? j.status : 502).json({ error: j.error });
      const d = parseJson(j.text);
      if (!d || !Array.isArray(d.arrivi)) return res.status(502).json({ error: 'Non riesco a capire gli arrivi: riprova o inseriscili a mano' });
      return res.status(200).json({ arrivi: d.arrivi.slice(0, 80), ocr: ocr });
    }
    if (body.mode === 'bar_doc' || body.mode === 'drink') {
      const doc = body.mode === 'bar_doc', f = fotoDi(body);
      if (f.error) return res.status(f.status).json({ error: f.error });
      let text = typeof body.text === 'string' ? body.text.trim().slice(0, 12000) : '', ocr = '';
      if (!f.images.length && text.length < 2) return res.status(400).json({ error: doc ? 'Manca la foto del documento' : 'Manca la foto o il testo dei drink' });
      if (f.images.length) {
        const o = await trascrivi(key, f.images, doc ? OCR_BAR : OCR_DRINK, doc ? 'Trascrivi il documento.' : 'Trascrivi la carta o la ricetta.');
        if (o.error) return res.status(o.status >= 400 ? o.status : 502).json({ error: o.error });
        ocr = o.text; text = (ocr + (text ? '\n' + text : '')).slice(0, 20000);
      }
      const n = body.nomi || {};
      const ctx = 'BOTTIGLIE DEL BAR: ' + lista(n.bottiglie, 400).join('; ') + (doc ? '' : '\nBICCHIERI: ' + lista(n.bicchieri, 60).join('; ') + '\nDRINK GIÀ IN CARTA: ' + lista(n.drink, 200).join('; '));
      const j = await chat(key, 'text', doc ? BAR_DOC : DRINK, ctx + '\n\n' + (doc ? 'DOCUMENTO' : 'DRINK') + '\n' + text, null, true);
      if (j.error) return res.status(j.status >= 400 ? j.status : 502).json({ error: j.error });
      const d = parseJson(j.text);
      if (doc) {
        if (!d || !Array.isArray(d.righe)) return res.status(502).json({ error: 'Non riesco a leggere il documento: rifai la foto o riprova' });
        d.righe = d.righe.slice(0, 200);
        return res.status(200).json({ documento: d, ocr: ocr });
      }
      if (!d || !Array.isArray(d.drink)) return res.status(502).json({ error: 'Non riesco a capire i drink: riprova o scrivili a mano' });
      return res.status(200).json({ drink: d.drink.slice(0, 80), ocr: ocr });
    }
    if (body.mode === 'bar_conta') {
      // una foto alla volta: lo scaffale si guarda (non si trascrive); le righe uguali di più foto si sommano
      const f = fotoDi(body, 8);
      if (f.error) return res.status(f.status).json({ error: f.error });
      if (!f.images.length) return res.status(400).json({ error: 'Manca la foto dello scaffale o del foglio di conta' });
      const ctx = 'BOTTIGLIE DEL BAR: ' + lista((body.nomi || {}).bottiglie, 400).join('; ');
      const tot = {}, ord = [];
      for (const img of f.images) {
        const o = await chat(key, 'vision', BAR_FOTO, ctx + '\n\nGuarda la foto e fai la conta.', img, true);
        if (o.error) return res.status(o.status >= 400 ? o.status : 502).json({ error: o.error });
        const d = parseJson(o.text);
        (d && Array.isArray(d.righe) ? d.righe : []).forEach((r) => {
          const nome = String((r && r.nome) || '').trim(); if (!nome) return;
          const k = nome.toLowerCase(), x = tot[k] || (tot[k] = { nome, piene: 0, livello: null, certezza: r.certezza || 'media' });
          if (ord.indexOf(k) < 0) ord.push(k);
          x.piene += Math.max(0, Math.round(+r.piene || 0));
          const l = r.livello == null || r.livello === '' ? null : Math.max(0, Math.min(9, Math.round(+r.livello)));
          if (l != null && !isNaN(l)) x.livello = l;
          if (r.certezza === 'bassa') x.certezza = 'bassa';
        });
      }
      return res.status(200).json({ righe: ord.map((k) => tot[k]).slice(0, 200), foto: f.images.length });
    }
    return res.status(400).json({ error: 'Modo non previsto' });
  } catch (e) {
    return res.status(500).json({ error: 'Errore dell’assistente: ' + String(e && e.message || e).slice(0, 160) });
  }
};
