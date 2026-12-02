// Prove automatiche dell'interfaccia: la home e il Servizio si aprono senza errori e i flussi principali funzionano.
// Supabase è finto (tests/mock.js).
//   npm i playwright && npx playwright install chromium && node tests/smoke.mjs
//   (CHROME=/percorso/chrome per usare un Chrome già installato; SHOTS=cartella per salvare le schermate)
import { chromium } from 'playwright';
import { readFileSync, mkdirSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MOCK = readFileSync(join(ROOT, 'tests/mock.js'), 'utf8');
const SHOTS = process.env.SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const CSP = JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8')).headers[0].headers.filter((h) => h.key === 'Content-Security-Policy').map((h) => h.value.replace(/; upgrade-insecure-requests/, ''))[0];
let fails = 0;
const ok = (m) => console.log('  ✓ ' + m);
const ko = (m) => { fails++; console.log('  ✗ ' + m); };
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args: ['--no-sandbox'] } : {});

async function page(path, opt = {}) {
  const ctx = await browser.newContext({ viewport: opt.tablet ? { width: 1024, height: 768 } : { width: 390, height: 844 }, isMobile: !opt.tablet, hasTouch: true, deviceScaleFactor: 2 });
  if (opt.init) await ctx.addInitScript(opt.init);
  await ctx.addInitScript((o) => { if (o.seed) window.__SEED = 1; if (o.tema) localStorage.setItem('wl_tema', o.tema); if (o.role) localStorage.setItem('wl_ws:u1', JSON.stringify({ ws: 'boss', role: o.role })); }, opt);
  const pg = await ctx.newPage(), errs = [];
  pg.on('pageerror', (e) => errs.push(String(e.message || e)));
  pg.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errs.push(m.text()); });
  pg.on('dialog', (d) => d.accept());
  await pg.route('**/*', async (r) => {
    const u = r.request().url();
    if (u.includes('/api/assist') && (opt.ai || opt.recap)) { await new Promise((ok) => setTimeout(ok, 400)); return r.fulfill({ contentType: 'application/json', body: JSON.stringify(opt.ai || opt.recap) }); }
    if (u.includes('/api/')) return r.fulfill({ contentType: 'application/json', body: '{}' });
    if (u.endsWith('/config.js')) return r.fulfill({ contentType: 'application/javascript', body: '' });
    if (u.includes('supabase-js')) return r.fulfill({ contentType: 'application/javascript', body: MOCK });
    const m = u.match(/^https?:\/\/app\.test(\/[^?#]*)/);
    if (!m) return r.fulfill({ status: 404, body: '' });
    const p = m[1].endsWith('/') ? m[1] + 'index.html' : m[1];
    try { return r.fulfill({ contentType: TYPES[extname(p)] || 'application/octet-stream', headers: extname(p) === '.html' ? { 'Content-Security-Policy': CSP } : {}, body: readFileSync(join(ROOT, p)) }); }
    catch (e) { return r.fulfill({ status: 404, body: '' }); }
  });
  await pg.goto('http://app.test' + path);
  await pg.waitForTimeout(opt.wait || 1200);
  return { pg, errs, ctx };
}
const shot = async (pg, name, full) => { if (SHOTS) await pg.screenshot({ path: join(SHOTS, name + '.png'), fullPage: !!full }); };
async function step(name, fn) { try { await fn(); } catch (e) { ko(name + ': ' + String(e.message || e).split('\n').slice(0, process.env.LUNGO ? 12 : 1).join(' ')); } }

console.log('Core');
await step('Home: saluto, moduli, schede di gestione', async () => {
  const { pg, errs, ctx } = await page('/');
  const t = await pg.textContent('#app');
  if (!/Servizio e tavoli/.test(t) || !/Moduli della sala/.test(t)) throw new Error('home incompleta: ' + t.slice(0, 200));
  if (!/Il mio rango/.test(t)) throw new Error('manca il rango');
  await shot(pg, '01-home', true);
  await pg.click('.tab[data-r="sala"]'); await pg.waitForTimeout(400);
  if (!/Sala demo/.test(await pg.textContent('#main'))) throw new Error('manca la sala demo');
  await pg.click('#demoOn'); await pg.waitForTimeout(500);
  if (!/16 tavoli/.test(await pg.textContent('#demoMsg'))) throw new Error('demo non caricata: ' + await pg.textContent('#demoMsg'));
  await pg.click('.tab[data-r="brigata"]'); await pg.waitForTimeout(300);
  const ro = await pg.$$eval('#invRole option', (o) => o.map((x) => x.textContent));
  if (!ro.includes('Maître') || !ro.includes('Sommelier') || !ro.includes('Chef de rang')) throw new Error('ruoli di sala mancanti: ' + ro);
  if (errs.length) throw new Error(errs[0]);
  await ctx.close(); ok('Home, sala demo e ruoli di sala');
});

console.log('Servizio');
await step('Mappa: tavoli, stati e riepilogo', async () => {
  const { pg, errs, ctx } = await page('/servizio/', { seed: 1 });
  const n = await pg.$$eval('.sp-t', (x) => x.length);
  if (n !== 8) throw new Error('tavoli in sala: ' + n);
  const st = await pg.$$eval('.sp-t', (x) => x.map((b) => b.className.match(/st-(\w+)/)[1]).sort().join(','));
  for (const k of ['seduto', 'marcia', 'conto', 'sporco', 'libero', 'attesa']) if (!st.includes(k)) throw new Error('manca lo stato ' + k + ' in ' + st);
  if (!(await pg.$('.sp-t.urg'))) throw new Error('nessun tavolo urgente (D1 seduto da 14′)');
  if (!/5 tavoli in sala/.test(await pg.textContent('.sp-hero'))) throw new Error('riepilogo: ' + await pg.textContent('.sp-hero'));
  await shot(pg, '02-sala-telefono');
  await pg.click('.sp-zones [data-z]:nth-child(2)'); await pg.waitForTimeout(300);
  if (await pg.$$eval('.sp-t', (x) => x.length) !== 8) throw new Error('terrazza');
  if (errs.length) throw new Error(errs[0]);
  await ctx.close(); ok('Mappa con 7 stati, urgenze, ambienti');
});

await step('Servizio completo: apri, comanda, marcia, servita, conto, chiudi', async () => {
  const { pg, errs, ctx } = await page('/servizio/', { seed: 1 });
  await pg.click('.sp-t:has-text("D2")'); await pg.waitForTimeout(400);
  if (!/Apri il tavolo D2/.test(await pg.textContent('#sheet'))) throw new Error('foglio apertura');
  await pg.click('#oC [data-d="1"]'); await pg.click('[data-al="glutine"]'); await pg.fill('#oN', 'Ferraro');
  await pg.click('#oOk'); await pg.waitForTimeout(600);
  if (!/Cosa prendono/.test(await pg.textContent('#sheet'))) throw new Error('la carta non si apre dopo l’apertura');
  if (!/contiene glutine/.test(await pg.textContent('#pL'))) throw new Error('allergene non segnalato in carta');
  await pg.click('.sp-it:has-text("Acqua minerale")');
  await pg.click('.sp-it:has-text("Crudo di gamberi")'); await pg.click('.sp-it:has-text("Crudo di gamberi")');
  await pg.click('.sp-it:has-text("Risotto al limone")');
  await shot(pg, '03-comanda');
  if (!/Comanda 4/.test(await pg.textContent('#bSend'))) throw new Error('cestino: ' + await pg.textContent('.sh-foot'));
  await pg.click('#bFire'); await pg.waitForTimeout(800);
  const mar = await pg.evaluate(() => window.__MARCIA || []);
  if (!mar.length || mar[mar.length - 1].p_portata !== 1) throw new Error('marcia 1ª non partita: ' + JSON.stringify(mar));
  const sh = await pg.textContent('#sheet');
  if (!/Tavolo D2/.test(sh) || !/Ferraro/.test(sh) || !/Allergie/.test(sh)) throw new Error('foglio del tavolo: ' + sh.slice(0, 200));
  await shot(pg, '04-tavolo');
  await pg.click('[data-srv="1"]'); await pg.waitForTimeout(500);
  await pg.click('[data-mar="2"]'); await pg.waitForTimeout(500);
  if ((await pg.evaluate(() => window.__MARCIA)).slice(-1)[0].p_portata !== 2) throw new Error('marcia 2ª');
  await pg.click('#conto'); await pg.waitForTimeout(500);
  if (!/€ 84/.test(await pg.textContent('.sp-conto'))) throw new Error('conto: ' + await pg.textContent('.sp-conto'));
  await pg.click('#chiudi'); await pg.waitForTimeout(300);
  await pg.fill('#cT', '80'); await pg.click('#cOk'); await pg.waitForTimeout(700);
  if (!(await pg.$('.sp-t.st-sporco:has-text("D2")'))) throw new Error('D2 non è da riapparecchiare');
  if (!/€ 80/.test(await pg.textContent('.sp-hero'))) throw new Error('incasso: ' + await pg.textContent('.sp-hero'));
  if (errs.length) throw new Error(errs[0]);
  await ctx.close(); ok('Apertura con allergie, comanda e marcia, servita, 2ª, conto, chiusura con sconto');
});

await step('Servizio v2: prossima mossa, posti, note veloci, abbinamenti, ticket, unisci, sposta piatti, conto diviso', async () => {
  const { pg, errs, ctx } = await page('/servizio/', { seed: 1, init: 'window.__RITMO=15' });
  const mv = await pg.textContent('.sp-mosse');
  if (!/Porta il conto al D5/.test(mv)) throw new Error('prossima mossa: ' + mv);
  if (await pg.$$eval('.sp-t .sp-dots', (x) => x.length) < 2) throw new Error('pallini delle uscite');
  if (!/una uscita ogni 15/.test(await pg.textContent('.sp-hero'))) throw new Error('ritmo nel riquadro');
  await shot(pg, '20-mossa');
  await pg.click('.sp-zones .chip:has-text("Terrazza")'); await pg.waitForTimeout(300);
  await pg.click('.sp-t:has-text("D12")'); await pg.waitForTimeout(400);
  await pg.click('#addC'); await pg.waitForTimeout(400);
  if (!(await pg.$('.sp-top8 [data-tp]'))) throw new Error('i più presi');
  await pg.click('#pPo [data-v="1"]'); await pg.click('.sp-it:has-text("Risotto al limone")');
  await pg.click('#pPo [data-v="2"]'); await pg.click('.sp-it:has-text("Linguine alle vongole")');
  await pg.click('#pPo [data-v="0"]'); await pg.click('.sp-it:has-text("Acqua minerale")');
  const abb = await pg.textContent('#pW');
  if (!/Con questi piatti/i.test(abb)) throw new Error('abbinamenti: ' + abb);
  await pg.click('#pW [data-w]');
  await pg.click('.sp-bk [data-o="0"]'); await pg.click('#bNp [data-nt="senza glutine"]');
  if ((await pg.inputValue('#bN')) !== 'senza glutine') throw new Error('nota veloce');
  await pg.click('.sp-bk:has-text("Acqua") [data-x]');
  await shot(pg, '21-comanda-posti');
  await pg.click('#bSend'); await pg.waitForTimeout(700);
  const rows = await pg.evaluate(() => JSON.parse(sessionStorage.getItem('__mockdb')).sv_righe.filter((r) => /Risotto|Linguine|Acqua/.test(r.nome) && !r.demo));
  const ris = rows.find((r) => /Risotto/.test(r.nome)), lin = rows.find((r) => /Linguine/.test(r.nome)), acq = rows.find((r) => /Acqua/.test(r.nome));
  if (!ris || ris.posto !== 1 || ris.note !== 'senza glutine' || lin.posto !== 2 || acq.posto || acq.qta !== 2) throw new Error('righe: ' + JSON.stringify(rows));
  if (!/P1/.test(await pg.textContent('#sheet'))) throw new Error('posto nel foglio del tavolo');
  await pg.click('[data-tk="2"]'); await pg.waitForTimeout(300);
  const tk = await pg.textContent('.sp-ticket');
  if (!/TAVOLO D12/.test(tk) || !/Linguine/.test(tk) || !/\[P2\]/.test(tk)) throw new Error('ticket: ' + tk);
  await shot(pg, '22-ticket');
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
  await pg.click('.sp-zones .chip:has-text("Sala")'); await pg.waitForTimeout(300);
  await pg.click('.sp-t:has-text("D1")'); await pg.waitForTimeout(400);
  await pg.click('#more'); await pg.waitForTimeout(300); await pg.click('#aUn'); await pg.waitForTimeout(300);
  await pg.click('[data-un]:has-text("D6")'); await pg.waitForTimeout(800);
  let db = await pg.evaluate(() => JSON.parse(sessionStorage.getItem('__mockdb')));
  const d1 = db.sv_sedute.find((x) => x.tavolo_num === 'D1' && x.stato !== 'chiuso');
  if (!d1 || d1.coperti !== 5 || db.sv_sedute.some((x) => x.tavolo_num === 'D6' && x.stato !== 'chiuso')) throw new Error('unisci: ' + JSON.stringify(d1));
  await pg.click('#more'); await pg.waitForTimeout(300); await pg.click('#aSr'); await pg.waitForTimeout(300);
  await pg.click('.sp-selr label:first-child input'); await pg.click('[data-sp]:has-text("D3")'); await pg.waitForTimeout(800);
  db = await pg.evaluate(() => JSON.parse(sessionStorage.getItem('__mockdb')));
  if (db.sv_righe.filter((r) => r.seduta_id === d1.id).length !== 1) throw new Error('sposta piatti: ' + db.sv_righe.filter((r) => r.seduta_id === d1.id).length);
  await pg.click('#conto'); await pg.waitForTimeout(500); await pg.click('#chiudi'); await pg.waitForTimeout(300);
  await pg.click('#cSc [data-v="10"]'); await pg.click('#cDv [data-v="romana"]'); await pg.waitForTimeout(200);
  if (!(await pg.$('.sp-quota b'))) throw new Error('alla romana');
  await pg.fill('#cM', '10');
  await shot(pg, '23-conto-diviso');
  await pg.click('#cOk'); await pg.waitForTimeout(700);
  const paga = await pg.evaluate(() => window.__PAGA);
  if (!paga || paga.p_mancia !== 10 || !(paga.p_sconto > 0)) throw new Error('pagato: ' + JSON.stringify(paga));
  if (errs.length) throw new Error(errs[0]);
  await ctx.close(); ok('Prossima mossa, ritmo e pallini; comanda per posto con nota veloce, ×coperti e vino abbinato; ticket; tavoli uniti e piatti spostati; conto con sconto, alla romana e mancia');
});

await step('Foglio di recap: foto, controllo, applica, annulla', async () => {
  const FIX = { recap: { cassa: { incasso: 1830, coperti: 41, pos: 1200, contanti: 630 }, venduto: [{ nome: 'Linguine alle vongole', qta: 12 }], vini: [{ nome: 'Falanghina', bottiglie: 2, calici: 3 }],
    no_show: ['Greco'], prenotazioni: [{ nome: 'Verdi', giorno: '', ora: '21:00', coperti: 4, telefono: '333 1234567' }], rotture: [{ nome: 'Calici acqua', qta: 2 }], esauriti: ['Delizia al limone'], note: ['Tavolo 4: complimenti per il pescato'] }, ocr: 'INCASSO 1.830 · COPERTI 41 · ...' };
  const { pg, errs, ctx } = await page('/servizio/#giornata', { seed: 1, recap: FIX, wait: 1500, init: 'window.print = function () { window.__PRINT = (window.__PRINT || 0) + 1; }' });
  if (!/Foglio di recap/.test(await pg.textContent('#main'))) throw new Error('manca il riquadro del recap');
  await pg.click('#rcVuoto'); await pg.waitForTimeout(200);
  if (!(await pg.$('#stampa .rf')) || !(await pg.evaluate(() => window.__PRINT))) throw new Error('foglio vuoto da stampare');
  await pg.evaluate(() => document.body.classList.remove('stampa-on'));
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
  await pg.setInputFiles('#rcFile', [{ name: 'foglio.png', mimeType: 'image/png', buffer: png }, { name: 'z.png', mimeType: 'image/png', buffer: png }]);
  await pg.waitForSelector('text=Controlla e conferma', { timeout: 8000 });
  const sel = await pg.$$eval('.sp-rc-r select', (x) => x.map((s) => s.value));
  if (sel.length !== 4 || sel.some((v) => !v)) throw new Error('abbinamenti del recap: ' + JSON.stringify(sel));
  await shot(pg, '24-recap', false);
  await pg.click('#rcOk'); await pg.waitForTimeout(1200);
  const rc = await pg.evaluate(() => window.__RECAP);
  const d = rc && rc.p_dati;
  if (!d || d.cassa.incasso !== 1830 || d.vini.length !== 1 || d.vini[0].calici !== 3 || d.no_show.length !== 1 || d.rotture.length !== 1 || d.esauriti.length !== 1 || d.prenotazioni.length !== 1 || !/^rc-/.test(rc.p_chiave)) throw new Error('recap inviato: ' + JSON.stringify(rc));
  const db = await pg.evaluate(() => JSON.parse(sessionStorage.getItem('__mockdb')));
  if (db.pr_prenotazioni.find((p) => p.nome === 'Greco').stato !== 'no_show') throw new Error('no show non segnato');
  const t = await pg.textContent('#main');
  if (!/Dal foglio/.test(t) || !/1\.?830/.test(t)) throw new Error('giornata dopo il recap: ' + t.slice(0, 300));
  await shot(pg, '25-giornata-recap', true);
  await pg.click('[data-rcu]'); await pg.waitForTimeout(900);
  if (await pg.$('[data-rcu]')) throw new Error('recap non annullato');
  if (errs.length) throw new Error(errs[0]);
  await ctx.close(); ok('Recap: foglio vuoto da stampare, due foto lette, voci abbinate a cantina, prenotazioni, dotazione e carta; applicato una volta, annullabile');
});

await step('Comande in ordine di urgenza e marcia dalla lista', async () => {
  const { pg, errs, ctx } = await page('/servizio/#comande', { seed: 1 });
  const t = await pg.textContent('#main');
  if (!/Adesso/.test(t) || !/In corso/.test(t) || !/Da riapparecchiare/.test(t)) throw new Error('gruppi: ' + t.slice(0, 300));
  const first = await pg.textContent('.sp-card .sp-cn b');
  if (!['D1', 'D6', 'D5'].includes(first.trim())) throw new Error('primo tavolo non urgente: ' + first);
  await shot(pg, '05-comande', true);
  await pg.click('[data-fire]'); await pg.waitForTimeout(500);
  if (!(await pg.evaluate(() => (window.__MARCIA || []).length))) throw new Error('marcia dalla lista');
  await pg.click('[data-pronto]'); await pg.waitForTimeout(400);
  if (errs.length) throw new Error(errs[0]);
  await ctx.close(); ok('Comande: urgenze in cima, marcia e tavolo pronto con un tocco');
});

await step('Sposta tavolo, fuori carta, togli una riga', async () => {
  const { pg, errs, ctx } = await page('/servizio/', { seed: 1 });
  await pg.click('.sp-t:has-text("D3")'); await pg.waitForTimeout(400);
  await pg.click('#more'); await pg.waitForTimeout(300);
  await pg.click('#aFc'); await pg.waitForTimeout(300);
  await pg.fill('#fN', 'Crudo del giorno'); await pg.fill('#fP', '30'); await pg.click('#fOk'); await pg.waitForTimeout(500);
  if (!/Crudo del giorno/.test(await pg.textContent('#sheet'))) throw new Error('fuori carta');
  await pg.click('.sp-r:has-text("Crudo del giorno")'); await pg.waitForTimeout(300);
  await pg.click('#rDel'); await pg.waitForTimeout(500);
  if (/Crudo del giorno/.test(await pg.textContent('#sheet'))) throw new Error('riga non tolta');
  await pg.click('#more'); await pg.waitForTimeout(300); await pg.click('#aSp');
  await pg.click('[data-to]:has-text("D4")'); await pg.waitForTimeout(600);
  if (!/Tavolo D4/.test(await pg.textContent('#sheet'))) throw new Error('spostamento');
  if (errs.length) throw new Error(errs[0]);
  await ctx.close(); ok('Fuori carta, riga tolta, tavolo spostato');
});

await step('Disegna la sala: trascina, aggiungi tavolo e ambiente', async () => {
  const { pg, errs, ctx } = await page('/servizio/', { seed: 1, tablet: 1 });
  await shot(pg, '06-sala-tablet');
  await pg.click('#editBtn'); await pg.waitForTimeout(300);
  const b = await pg.$('.sp-t:has-text("D4")'), bb = await b.boundingBox();
  await pg.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await pg.mouse.down();
  await pg.mouse.move(bb.x + bb.width / 2 - 120, bb.y + bb.height / 2 + 90, { steps: 8 }); await pg.mouse.up(); await pg.waitForTimeout(400);
  const pos = await pg.evaluate(() => window.__POS || []);
  if (!pos.length) throw new Error('posizione non salvata');
  await pg.click('#addTav'); await pg.waitForTimeout(300);
  await pg.fill('#tN', '20'); await pg.click('#tF [data-v="lungo"]'); await pg.click('#tP [data-d="1"]');
  await shot(pg, '07-nuovo-tavolo');
  await pg.click('#tOk'); await pg.waitForTimeout(500);
  if (!(await pg.$('.sp-t:has-text("20")'))) throw new Error('tavolo 20 non aggiunto');
  await pg.click('#addZona'); await pg.waitForTimeout(300); await pg.fill('#zN', 'Privé'); await pg.click('#zOk'); await pg.waitForTimeout(500);
  if (!/Privé/.test(await pg.textContent('.sp-zones'))) throw new Error('ambiente');
  if (errs.length) throw new Error(errs[0]);
  await ctx.close(); ok('Trascinamento salvato, tavolo e ambiente nuovi');
});

await step('Carta: lista incollata e voce nuova', async () => {
  const { pg, errs, ctx } = await page('/servizio/#carta', { seed: 1 });
  await pg.click('#cImp'); await pg.waitForTimeout(300);
  await pg.fill('#iT', 'Primi:\nPaccheri al ragù napoletano 22\nGnocchi alla sorrentina € 18,50\nDolci:\nTiramisù ..... 10');
  await pg.dispatchEvent('#iT', 'input');
  if (!/Aggiungi 3 voci/.test(await pg.textContent('#iOk'))) throw new Error('lista: ' + await pg.textContent('#iP'));
  await pg.click('#iOk'); await pg.waitForTimeout(500);
  const t = await pg.textContent('#main');
  if (!/Gnocchi alla sorrentina/.test(t) || !/€ 18,5/.test(t) || !/Tiramisù/.test(t)) throw new Error('carta: ' + t.slice(0, 300));
  await shot(pg, '08-carta', true);
  if (errs.length) throw new Error(errs[0]);
  await ctx.close(); ok('Lista incollata con categorie e prezzi');
});

await step('Tema scuro e commis (niente disegno, niente modifica carta)', async () => {
  const { pg, errs, ctx } = await page('/servizio/', { seed: 1, tema: 'ebano', role: 'commis' });
  if (await pg.$('#editBtn')) throw new Error('il commis vede «Disegna»');
  await shot(pg, '09-sala-ebano');
  await pg.click('.tabbar [data-t="carta"]'); await pg.waitForTimeout(400);
  if (await pg.$('#cAdd')) throw new Error('il commis modifica la carta');
  if (errs.length) throw new Error(errs[0]);
  await ctx.close(); ok('Permessi del commis e tema Ebano');
});

await step('Senza rete: la comanda resta sul telefono e parte dopo', async () => {
  const { pg, errs, ctx } = await page('/servizio/', { seed: 1 });
  await pg.click('.sp-t:has-text("D12")'); await pg.waitForTimeout(400);
  await pg.evaluate(() => { window.__OFFLINE = 1; });
  await pg.click('#addC'); await pg.waitForTimeout(300);
  await pg.click('.sp-it:has-text("Caffè")'); await pg.click('#bSend'); await pg.waitForTimeout(700);
  const q = await pg.evaluate(() => Object.keys(localStorage).filter((k) => /wl_outbox/.test(k)).map((k) => JSON.parse(localStorage.getItem(k)).length).reduce((a, b) => a + b, 0));
  if (q !== 1) throw new Error('coda: ' + q);
  await pg.evaluate(() => { window.__OFFLINE = 0; window.dispatchEvent(new Event('online')); });
  await pg.waitForTimeout(1500);
  const q2 = await pg.evaluate(() => Object.keys(localStorage).filter((k) => /wl_outbox/.test(k)).map((k) => JSON.parse(localStorage.getItem(k)).length).reduce((a, b) => a + b, 0));
  if (q2 !== 0) throw new Error('coda non svuotata: ' + q2);
  if (errs.filter((e) => !/Failed to fetch/.test(e)).length) throw new Error(errs[0]);
  await ctx.close(); ok('Comanda senza rete in coda e inviata al ritorno');
});

console.log('Prenotazioni');
await step('Agenda, nuova prenotazione dalla scheda ospite, arrivo che apre il tavolo', async () => {
  const { pg, errs, ctx } = await page('/prenotazioni/', { seed: 1 });
  const t = await pg.textContent('#main');
  if (!/Laura Conti/.test(t) || !/coperti prenotati/.test(t) || !/tavolo da assegnare/.test(t)) throw new Error('agenda: ' + t.slice(0, 300));
  await shot(pg, '10-agenda', true);
  await pg.click('#nuova'); await pg.waitForTimeout(400);
  await pg.fill('#pN', 'tayl'); await pg.dispatchEvent('#pN', 'input'); await pg.waitForTimeout(100);
  await pg.click('[data-os]'); await pg.waitForTimeout(100);
  if (!(await pg.$('[data-al="latte"].on'))) throw new Error('allergie della scheda non riprese');
  await pg.click('#pC [data-d="1"]'); await pg.click('[data-o="21:00"]');
  await pg.click('.pr-tav [data-tv]:not([data-tv=""]):not([disabled])');
  await shot(pg, '11-nuova-prenotazione');
  await pg.click('#pOk'); await pg.waitForTimeout(600);
  const n = await pg.evaluate(() => JSON.parse(sessionStorage.getItem('__mockdb')).pr_prenotazioni.filter((p) => p.nome === 'Mr. & Mrs. Taylor').length);
  if (n !== 2) throw new Error('prenotazione non salvata: ' + n);
  const os = await pg.evaluate(() => JSON.parse(sessionStorage.getItem('__mockdb')).pr_ospiti.length);
  if (os !== 2) throw new Error('scheda ospite doppia: ' + os);
  await pg.click('.pr-card:has-text("Laura Conti") [data-arr]'); await pg.waitForTimeout(700);
  if (!(await pg.evaluate(() => window.__ARRIVO))) throw new Error('arrivo');
  // Greco senza tavolo: si sceglie
  await pg.click('.pr-card:has-text("Greco") [data-arr]'); await pg.waitForTimeout(400);
  if (!/Scegli il tavolo/.test(await pg.textContent('#sheet'))) throw new Error('scelta tavolo per l’arrivo');
  await pg.click('#sheet [data-t]'); await pg.waitForTimeout(600);
  if ((await pg.evaluate(() => window.__ARRIVO)) !== 2) throw new Error('arrivo con tavolo scelto');
  await pg.click('.tabbar [data-t="attesa"]'); await pg.waitForTimeout(400);
  if (!/Marino/.test(await pg.textContent('#main'))) throw new Error('lista d’attesa');
  await pg.click('[data-conf]'); await pg.waitForTimeout(400);
  await pg.click('#walk'); await pg.waitForTimeout(300); await pg.click('#sheet [data-t]'); await pg.waitForTimeout(600);
  if ((await pg.evaluate(() => window.__ARRIVO)) !== 3) throw new Error('walk-in');
  await pg.click('.tabbar [data-t="ospiti"]'); await pg.waitForTimeout(400);
  await pg.click('[data-o]'); await pg.waitForTimeout(300);
  if (!/visite/.test(await pg.textContent('#sheet'))) throw new Error('scheda ospite');
  await shot(pg, '12-ospite');
  if (errs.length) throw new Error(errs[0]);
  await ctx.close(); ok('Agenda, prenotazione collegata all’ospite, arrivi, lista d’attesa, walk-in, schede');
});

await step('Prenotazioni v2: settimana, adesso e ritardi, arrivi per mezz’ora, conferme, tavolo consigliato, cerca, da testo, ospiti, walk-in', async () => {
  const d1 = new Date(Date.now() + 864e5), dom = d1.getFullYear() + '-' + String(d1.getMonth() + 1).padStart(2, '0') + '-' + String(d1.getDate()).padStart(2, '0');
  const AI = { prenotazioni: [{ nome: 'Bianchi', giorno: dom, ora: '21:00', coperti: 4, telefono: '333 1234567', allergie: ['glutine'], occasione: 'Compleanno', note: 'seggiolone' }, { nome: 'Laura Conti', giorno: '', ora: '', coperti: 2 }], ocr: 'Bianchi domani 21 x4' };
  const { pg, errs, ctx } = await page('/prenotazioni/', { seed: 1, ai: AI });
  await pg.evaluate(() => {
    const d = JSON.parse(sessionStorage.getItem('__mockdb')), n = new Date(Date.now() - 25 * 6e4), g = new Date(), c = new Date(Date.now() + 3 * 864e5);
    const k = (x) => x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
    d.pr_prenotazioni.push({ id: 'late1', owner_id: 'u1', giorno: k(g), ora: String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0') + ':00', coperti: 2, nome: 'Ritardatari', telefono: '+39 333 000 1111', stato: 'confermata', tipo: 'standard', allergie: [] });
    d.pr_ospiti.find((o) => o.nome === 'Laura Conti').compleanno = '1990-' + k(c).slice(5);
    sessionStorage.setItem('__mockdb', JSON.stringify(d));
  });
  await pg.reload(); await pg.waitForTimeout(1300);
  if ((await pg.$$('.pr-week .pr-wd')).length !== 15) throw new Error('settimana');
  const now = await pg.textContent('.pr-now');
  if (!/Laura Conti/.test(now) || !/in ritardo di/.test(now)) throw new Error('adesso: ' + now);
  if ((await pg.$$('.pr-piano .pr-pc')).length < 2) throw new Error('arrivi per mezz’ora');
  if (!(await pg.$('.pr-card:has-text("Laura Conti") .pr-tag.cake'))) throw new Error('compleanno in agenda');
  await shot(pg, '26-agenda-v2', true);
  await pg.click('.pr-nw.late [data-ns]'); await pg.waitForTimeout(500);
  let db = await pg.evaluate(() => JSON.parse(sessionStorage.getItem('__mockdb')));
  if (db.pr_prenotazioni.find((p) => p.id === 'late1').stato !== 'no_show') throw new Error('no show dal riquadro Adesso');
  await pg.click('#capE'); await pg.waitForTimeout(300); await pg.click('#cCap [data-d="1"]'); await pg.click('#cDur [data-v="150"]'); await pg.click('#cOk'); await pg.waitForTimeout(500);
  db = await pg.evaluate(() => JSON.parse(sessionStorage.getItem('__mockdb')));
  const st = (db.sala_moduli.find((m) => m.module_id === 'prenotazioni') || {}).settings || {};
  if (!st.capienza || st.durata !== 150) throw new Error('impostazioni: ' + JSON.stringify(st));
  await pg.click('#confB'); await pg.waitForTimeout(300);
  await pg.click('#sheet [data-cf]'); await pg.waitForTimeout(500);
  db = await pg.evaluate(() => JSON.parse(sessionStorage.getItem('__mockdb')));
  if (!db.pr_prenotazioni.some((p) => p.confermata_il)) throw new Error('conferma del cliente');
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
  await pg.click('#nuova'); await pg.waitForTimeout(400); await pg.fill('#pN', 'Neri');
  if (!/Consigliato/.test(await pg.textContent('#pTav'))) throw new Error('tavolo consigliato');
  if (!(await pg.$('.pr-tav .pill.on:not([data-tv=""])'))) throw new Error('tavolo consigliato non scelto');
  await shot(pg, '27-nuova-v2');
  await pg.click('#pOk'); await pg.waitForTimeout(600);
  db = await pg.evaluate(() => JSON.parse(sessionStorage.getItem('__mockdb')));
  if (!db.pr_prenotazioni.find((p) => p.nome === 'Neri').tavolo_id) throw new Error('Neri senza tavolo');
  await pg.fill('#cQ', 'ferrara'); await pg.waitForTimeout(800);
  if (!/Studio Ferrara/.test(await pg.textContent('#main'))) throw new Error('cerca: ' + (await pg.textContent('#main')).slice(0, 300) + ' val=' + await pg.inputValue('#cQ'));
  await pg.fill('#cQ', ''); await pg.waitForTimeout(400);
  await pg.click('#imp'); await pg.waitForTimeout(300); await pg.fill('#iT', 'Bianchi domani ore 21 in 4, 333 1234567, una celiaca'); await pg.click('#iGo');
  await pg.waitForSelector('text=prenotazioni trovate', { timeout: 6000 });
  const chk = await pg.$$eval('.pr-ir input[type=checkbox]', (x) => x.map((c) => c.checked));
  if (chk.join() !== 'true,false') throw new Error('doppione non riconosciuto: ' + chk);
  await shot(pg, '28-importa');
  await pg.click('#iOk'); await pg.waitForTimeout(800);
  db = await pg.evaluate(() => JSON.parse(sessionStorage.getItem('__mockdb')));
  const bi = db.pr_prenotazioni.find((p) => p.nome === 'Bianchi');
  if (!bi || bi.giorno !== dom || bi.allergie[0] !== 'glutine' || !bi.ospite_id) throw new Error('importata: ' + JSON.stringify(bi));
  await pg.click('.tabbar [data-t="ospiti"]'); await pg.waitForTimeout(400);
  if (!/Laura Conti/.test(await pg.textContent('.pr-cmp'))) throw new Error('compleanni in arrivo');
  await pg.click('.sp-ci2[data-o]:has-text("Laura Conti")'); await pg.waitForTimeout(600);
  if (!(await pg.$('#oSt .pr-aff'))) throw new Error('affidabilità');
  await pg.click('[data-tg="Abituale"]'); await shot(pg, '29-ospite-v2'); await pg.click('#oOk'); await pg.waitForTimeout(500);
  db = await pg.evaluate(() => JSON.parse(sessionStorage.getItem('__mockdb')));
  if ((db.pr_ospiti.find((o) => o.nome === 'Laura Conti').tag || []).indexOf('Abituale') < 0) throw new Error('etichetta');
  await pg.click('.tabbar [data-t="attesa"]'); await pg.waitForTimeout(400); await pg.click('#walk'); await pg.waitForTimeout(300);
  await pg.fill('#wC input', '12'); await pg.dispatchEvent('#wC input', 'change'); await pg.waitForTimeout(200);
  if (!(await pg.$('#wS .pr-stima'))) throw new Error('stima dell’attesa');
  await shot(pg, '30-walkin-stima');
  if (errs.length) throw new Error(errs[0]);
  await ctx.close(); ok('Settimana, Adesso con ritardi e no show, arrivi per mezz’ora e capienza, conferme, tavolo consigliato, cerca, da testo con doppioni, compleanni, affidabilità ed etichette, stima del walk-in');
});

await step('Servizio: tavolo prenotato sulla mappa, «Sono arrivati»', async () => {
  const { pg, errs, ctx } = await page('/servizio/', { seed: 1 });
  if (!(await pg.$('.sp-t.st-prenotato:has-text("D4")'))) throw new Error('D4 non risulta prenotato');
  await pg.click('.sp-t:has-text("D4")'); await pg.waitForTimeout(400);
  if (!/Laura Conti/.test(await pg.textContent('#sheet'))) throw new Error('foglio senza prenotazione');
  await pg.click('#arr'); await pg.waitForTimeout(700);
  if (!/Cosa prendono/.test(await pg.textContent('#sheet'))) throw new Error('dopo l’arrivo non si apre la carta');
  if (!/Vini bianchi/.test(await pg.textContent('#pC'))) throw new Error('vini della cantina non in carta: ' + await pg.textContent('#pC'));
  await pg.click('.sp-it:has-text("Calice · Falanghina")'); await pg.click('.sp-it:has-text("Calice · Falanghina")');
  await pg.click('.sp-it:has-text("Taurasi")');
  await pg.click('#bSend'); await pg.waitForTimeout(700);
  const v = await pg.evaluate(() => JSON.parse(sessionStorage.getItem('__mockdb')).ca_vini.filter((x) => /Taurasi|Falanghina/.test(x.nome)).map((x) => x.bottiglie + '/' + x.calici_aperti).join(' '));
  if (v !== '24/1 5/0') throw new Error('cantina non scaricata: ' + v);
  if (errs.length) throw new Error(errs[0]);
  await ctx.close(); ok('Prenotato in mappa, arrivo dal tavolo, vino e calici scaricati dalla cantina');
});

console.log('Cantina');
await step('Cantina: etichette, uscita, carico, carta, lista incollata', async () => {
  const { pg, errs, ctx } = await page('/cantina/', { seed: 1 });
  const t = await pg.textContent('#main');
  if (!/bottiglie/.test(t) || !/Fiorduva/.test(t)) throw new Error('cantina: ' + t.slice(0, 200));
  if (!(await pg.$('.ca-v.low:has-text("Barolo")'))) throw new Error('Barolo non sotto scorta');
  await shot(pg, '13-cantina', true);
  await pg.click('.ca-v:has-text("Fiorduva") [data-out]'); await pg.waitForTimeout(300);
  await pg.click('#uT [data-v="rottura"]'); await pg.click('#uOk'); await pg.waitForTimeout(500);
  await pg.click('.ca-v:has-text("Barolo") [data-in]'); await pg.waitForTimeout(300);
  await pg.fill('#kN', 'DDT 12'); await pg.click('#kOk'); await pg.waitForTimeout(600);
  const v = await pg.evaluate(() => JSON.parse(sessionStorage.getItem('__mockdb')).ca_vini.filter((x) => /Fiorduva|Barolo/.test(x.nome)).map((x) => x.bottiglie).join(' '));
  if (v !== '3 8') throw new Error('movimenti: ' + v);
  await pg.click('.ca-v:has-text("Aglianico")'); await pg.waitForTimeout(300);
  if (!/Ultimi movimenti|bottiglie/.test(await pg.textContent('#sheet'))) throw new Error('scheda vino');
  await pg.click('.sh-x'); await pg.waitForTimeout(300);
  await pg.click('#vImp'); await pg.waitForTimeout(300);
  await pg.fill('#iT', 'Bianchi:\nGreco di Tufo, Benito Ferrara 2022 — 48 — 6 bt\nRossi:\nPiedirosso, Agnanum 2021 € 39');
  await pg.dispatchEvent('#iT', 'input');
  if (!/Aggiungi 2 vini/.test(await pg.textContent('#iOk'))) throw new Error('lista vini: ' + await pg.textContent('#iP'));
  await pg.click('#iOk'); await pg.waitForTimeout(700);
  if (!/Greco di Tufo/.test(await pg.textContent('#main'))) throw new Error('import');
  await pg.click('.tabbar [data-t="carta"]'); await pg.waitForTimeout(400);
  const c = await pg.textContent('#carta');
  if (!/Al calice/.test(c) || !/Greco di Tufo/.test(c)) throw new Error('carta: ' + c.slice(0, 200));
  await shot(pg, '14-carta-vini', true);
  await pg.click('.tabbar [data-t="movimenti"]'); await pg.waitForTimeout(400);
  if (!/Rottura/.test(await pg.textContent('#main'))) throw new Error('movimenti');
  if (errs.length) throw new Error(errs[0]);
  await ctx.close(); ok('Sotto scorta, rottura, carico, scheda, lista incollata, carta, movimenti');
});

await step('Cantina v2: aperte e stanche, da riordinare, finisce presto, ordinamento, inventario, carico da foto, scheda di servizio, i più venduti', async () => {
  const AI = { documento: { fornitore: 'Enoteca Rossi', numero: '112', data: '2026-12-01', righe: [{ nome: 'Taurasi Radici', produttore: 'Mastroberardino', annata: 2016, qta: 6, prezzo: 33 }, { nome: 'Greco di Tufo', produttore: 'Benito Ferrara', annata: 2022, qta: 12, prezzo: 14 }] }, ocr: 'ENOTECA ROSSI DDT 112' };
  const { pg, errs, ctx } = await page('/cantina/', { seed: 1, ai: AI });
  await pg.evaluate(() => {
    const d = JSON.parse(sessionStorage.getItem('__mockdb')), f = d.ca_vini.find((v) => /Falanghina/.test(v.nome)), fi = d.ca_vini.find((v) => /Fiorduva/.test(v.nome)), ba = d.ca_vini.find((v) => /Barolo/.test(v.nome));
    f.aperta_il = new Date(Date.now() - 5 * 864e5).toISOString(); ba.fornitore = 'Enoteca Rossi'; fi.fornitore = 'Marisa Cuomo';
    for (let i = 1; i <= 10; i++) d.ca_movimenti.push({ id: 'm' + i, owner_id: 'u1', vino_id: fi.id, at: new Date(Date.now() - i * 2 * 864e5).toISOString(), tipo: 'vendita', bottiglie: -1, calici: 0, nota: 'Servizio' });
    sessionStorage.setItem('__mockdb', JSON.stringify(d));
  });
  await pg.reload(); await pg.waitForTimeout(1300);
  if (!(await pg.$('.ca-apc.stanca:has-text("Falanghina")'))) throw new Error('bottiglia aperta da troppo');
  if (!/finisce in ~12 giorni/.test(await pg.textContent('.ca-v:has-text("Fiorduva")'))) throw new Error('rotazione: ' + await pg.textContent('.ca-v:has-text("Fiorduva")'));
  await shot(pg, '31-cantina-v2', true);
  await pg.click('.ca-apc:has-text("Falanghina") [data-svu]'); await pg.waitForTimeout(600);
  let db = await pg.evaluate(() => JSON.parse(sessionStorage.getItem('__mockdb')));
  if (db.ca_vini.find((v) => /Falanghina/.test(v.nome)).calici_aperti !== 0) throw new Error('bottiglia non svuotata');
  await pg.click('#ordB'); await pg.waitForTimeout(400);
  const o = await pg.textContent('#sheet');
  if (!/Enoteca Rossi/.test(o) || !/Barolo/.test(o) || !/Marisa Cuomo/.test(o)) throw new Error('ordine: ' + o.slice(0, 200));
  await shot(pg, '32-ordine');
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
  await pg.click('.ca-f [data-f="presto"]'); await pg.waitForTimeout(300);
  if ((await pg.$$('.ca-v')).length !== 1) throw new Error('filtro finisce presto');
  await pg.click('.ca-f [data-f="presto"]'); await pg.selectOption('#vOrd', 'margine'); await pg.waitForTimeout(300);
  await pg.click('#vInvB'); await pg.waitForTimeout(400);
  await pg.click('#sheet .ca-ir:first-of-type [data-d="1"]'); await pg.click('#ivOk'); await pg.waitForTimeout(700);
  db = await pg.evaluate(() => JSON.parse(sessionStorage.getItem('__mockdb')));
  if (!db.ca_movimenti.some((m) => m.tipo === 'inventario')) throw new Error('inventario veloce');
  await pg.selectOption('#vOrd', 'tipo'); await pg.waitForTimeout(300);
  const t0 = db.ca_vini.find((v) => /Taurasi/.test(v.nome)).bottiglie;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
  await pg.click('#vDoc'); await pg.waitForTimeout(300);
  await pg.setInputFiles('#dFile', [{ name: 'ddt.png', mimeType: 'image/png', buffer: png }]);
  await pg.waitForSelector('#sheet h3:has-text("Enoteca Rossi")', { timeout: 6000 });
  const sel = await pg.$$eval('.ca-dr select', (x) => x.map((s) => s.value));
  if (sel[0] === 'nuovo' || sel[1] !== 'nuovo') throw new Error('abbinamenti del documento: ' + sel);
  await shot(pg, '33-carico-doc');
  await pg.click('#dOk'); await pg.waitForTimeout(1800);
  db = await pg.evaluate(() => JSON.parse(sessionStorage.getItem('__mockdb')));
  const ta = db.ca_vini.find((v) => /Taurasi/.test(v.nome)), gr = db.ca_vini.find((v) => /Greco di Tufo/.test(v.nome));
  if (ta.bottiglie !== t0 + 6 || +ta.costo !== 33 || !gr || gr.bottiglie !== 12 || gr.fornitore !== 'Enoteca Rossi') throw new Error('carico: ' + JSON.stringify([ta.bottiglie, ta.costo, gr]));
  await pg.click('.ca-v:has-text("Taurasi")'); await pg.waitForTimeout(400);
  if (!/ricarico/.test(await pg.textContent('#sheet .ca-num'))) throw new Error('numeri del vino');
  await pg.click('#vEd'); await pg.waitForTimeout(400); await pg.fill('#fTe', '16-18 °C'); await pg.fill('#fRa', 'Aglianico di Taurasi, dieci anni in cantina: con la guancia.'); await pg.click('#fOk'); await pg.waitForTimeout(700);
  await pg.click('.ca-v:has-text("Taurasi")'); await pg.waitForTimeout(400);
  if (!/16-18/.test(await pg.textContent('#sheet .ca-serv'))) throw new Error('come si serve');
  await shot(pg, '34-vino-scheda');
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
  await pg.click('.tabbar [data-t="movimenti"]'); await pg.waitForTimeout(400);
  if (!/I più venduti/.test(await pg.textContent('#main'))) throw new Error('i più venduti');
  await pg.click('.tabbar [data-t="carta"]'); await pg.waitForTimeout(400); await pg.click('#cNasc'); await pg.waitForTimeout(300);
  if (errs.length) throw new Error(errs[0]);
  await ctx.close(); ok('Bottiglie aperte da troppo e svuotate, ordine per fornitore, finisce presto, ordinamento, inventario veloce, carico dalla foto del DDT con abbinamenti, ricarico e scheda di servizio, i più venduti, carta senza i finiti');
});

console.log('Briefing');
await step('Briefing con le prenotazioni, esauriti tolti dalla carta, checklist, dotazione', async () => {
  const { pg, errs, ctx } = await page('/briefing/', { seed: 1 });
  const t = await pg.textContent('#main');
  if (!/Allergie/.test(t) || !/Taylor/.test(t) || !/Luna di miele/.test(t) || !/VIP/.test(t)) throw new Error('briefing: ' + t.slice(0, 300));
  await pg.click('[data-es]:has-text("Babà")'.replace('Babà', 'Delizia'));
  await pg.fill('#fO', 'Vendere il Fiorduva');
  await pg.click('#bOk'); await pg.waitForTimeout(600);
  const a = await pg.evaluate(() => JSON.parse(sessionStorage.getItem('__mockdb')).sv_carta.filter((c) => /Delizia/.test(c.nome))[0].attivo);
  if (a !== false) throw new Error('esaurito non tolto dalla carta');
  await shot(pg, '15-briefing', true);
  await pg.click('.tabbar [data-t="checklist"]'); await pg.waitForTimeout(400);
  await pg.click('.br-c'); await pg.waitForTimeout(400);
  if (!(await pg.$('.br-c.on'))) throw new Error('spunta');
  await shot(pg, '16-checklist');
  await pg.click('.tabbar [data-t="dotazione"]'); await pg.waitForTimeout(400);
  if (!/Da riordinare/.test(await pg.textContent('#main'))) throw new Error('sotto scorta tovaglioli');
  await pg.click('.br-d:has-text("Tovaglioli") [data-d="1"]'); await pg.waitForTimeout(900);
  const q = await pg.evaluate(() => JSON.parse(sessionStorage.getItem('__mockdb')).br_dotazione.filter((x) => x.nome === 'Tovaglioli')[0].quantita);
  if (q !== 181) throw new Error('conta dotazione: ' + q);
  if (errs.length) throw new Error(errs[0]);
  await ctx.close(); ok('Briefing con allergie e VIP, esaurito tolto, checklist, dotazione');
});

await step('Briefing v2: arrivi e squadra, ranghi, piatti del giorno in carta, vini da proporre, chi non ha letto, checklist con orari e note, rotture', async () => {
  const { pg, errs, ctx } = await page('/briefing/', { seed: 1 });
  if ((await pg.$$('.br-arr .br-ar')).length < 2 || !(await pg.$('.br-sq .br-rg'))) throw new Error('arrivi o squadra');
  await pg.click('.br-asg summary'); await pg.selectOption('[data-rg="u2"]', 'Rango 1'); await pg.waitForTimeout(600);
  let db = await pg.evaluate(() => JSON.parse(sessionStorage.getItem('__mockdb')));
  if (!db.sala_ranghi.some((r) => r.user_id === 'u2' && r.rango === 'Rango 1')) throw new Error('rango non assegnato');
  await pg.click('#pAdd'); await pg.fill('[data-pk="0.nome"]', 'Crudo di ricciola'); await pg.fill('[data-pk="0.prezzo"]', '26'); await pg.click('[data-pal="0"][data-a="pesce"]');
  await pg.click('#fV [data-vi]');
  await shot(pg, '35-briefing-v2', true);
  await pg.click('#bOk'); await pg.waitForTimeout(800);
  db = await pg.evaluate(() => JSON.parse(sessionStorage.getItem('__mockdb')));
  const c = db.sv_carta.find((x) => x.nome === 'Crudo di ricciola'), br = db.br_briefing.find((x) => (x.piatti || []).length);
  if (!c || c.categoria !== 'Fuori carta' || +c.prezzo !== 26 || c.allergeni[0] !== 'pesce' || !br || (br.vini || []).length !== 1) throw new Error('piatto del giorno: ' + JSON.stringify([c, br && br.vini]));
  if (!/Manca: Marco/.test(await pg.textContent('.br-lt')) || !(await pg.$('#bRic'))) throw new Error('chi non ha letto');
  await pg.click('.tabbar [data-t="checklist"]'); await pg.waitForTimeout(400);
  if (!(await pg.$('.br-st'))) throw new Error('ultimi 7 giorni');
  await pg.click('#cEd'); await pg.waitForTimeout(300); await pg.click('#sheet [data-ve]'); await pg.waitForTimeout(300);
  await pg.fill('#vE', '00:01'); await pg.selectOption('#vR', 'sommelier'); await pg.click('#vOk'); await pg.waitForTimeout(600);
  if (!(await pg.$('.br-c.late'))) throw new Error('voce in ritardo');
  await pg.click('.br-c:not(.on)'); await pg.waitForTimeout(400); await pg.click('.br-c.on'); await pg.waitForTimeout(300);
  await pg.fill('#nT', 'frigo vini a 12 °C'); await pg.click('#nOk'); await pg.waitForTimeout(500);
  db = await pg.evaluate(() => JSON.parse(sessionStorage.getItem('__mockdb')));
  if (!db.br_check_fatti.some((f) => f.nota === 'frigo vini a 12 °C')) throw new Error('nota sulla voce');
  await shot(pg, '36-checklist-v2');
  await pg.click('.tabbar [data-t="dotazione"]'); await pg.waitForTimeout(400);
  const q0 = db.br_dotazione.find((x) => x.nome === 'Calici acqua').quantita;
  await pg.click('.br-d:has-text("Calici acqua") [data-rot]'); await pg.waitForTimeout(300); await pg.click('#rQ [data-d="1"]'); await pg.click('#rOk'); await pg.waitForTimeout(700);
  db = await pg.evaluate(() => JSON.parse(sessionStorage.getItem('__mockdb')));
  if (db.br_dotazione.find((x) => x.nome === 'Calici acqua').quantita !== q0 - 2 || !db.br_dot_mov.some((m) => m.delta === -2 && m.motivo === 'rottura')) throw new Error('rottura');
  if (!/2 pezzi rotti o persi/.test(await pg.textContent('.br-dh'))) throw new Error('rotture del mese');
  await shot(pg, '37-dotazione-v2');
  if (errs.length) throw new Error(errs[0]);
  await ctx.close(); ok('Arrivi con il rango, squadra e ranghi, piatto del giorno in carta con allergeni, vino da proporre, chi non ha letto, voce con orario in ritardo e nota, rotture del mese');
});

await step('Commis: legge il briefing e segna «letto», niente modifica', async () => {
  const { pg, errs, ctx } = await page('/briefing/', { seed: 1, role: 'commis' });
  if (await pg.$('#bOk')) throw new Error('il commis può scrivere');
  if (!(await pg.$('#bRead'))) throw new Error('manca «Ho letto»');
  await pg.click('#bRead'); await pg.waitForTimeout(500);
  if (errs.length) throw new Error(errs[0]);
  await ctx.close(); ok('Lettura del commis');
});

console.log('Back end');
await step('Avvisi in tempo reale, diario, salute del database', async () => {
  const { pg, errs, ctx } = await page('/servizio/', { seed: 1 });
  await pg.evaluate(() => (window.__live.sala_eventi || []).forEach((f) => f({ new: { id: 1, owner_id: 'u1', modulo: 'servizio', tipo: 'conto', livello: 'avviso', titolo: 'Tavolo D5 chiede il conto', testo: '€ 312', by_user: 'u2', at: new Date().toISOString() } })));
  await pg.waitForTimeout(600);
  const b = await pg.textContent('.sp-av'); if (!/D5 chiede il conto/.test(b)) throw new Error('avviso: ' + b);
  await shot(pg, '17-avviso');
  await pg.click('.sp-av'); await pg.waitForTimeout(600);
  if (!/#comande/.test(pg.url())) throw new Error('il tocco non porta alle comande: ' + pg.url());
  // un evento mio o solo informativo non disturba
  await pg.evaluate(() => (window.__live.sala_eventi || []).forEach((f) => f({ new: { modulo: 'servizio', tipo: 'aperto', livello: 'info', titolo: 'Tavolo 1 aperto', by_user: 'u2' } })));
  await pg.waitForTimeout(500); if (await pg.$('.sp-av')) throw new Error('avviso per un evento informativo');
  if (errs.length) throw new Error(errs[0]);
  await ctx.close();
  const h = await page('/', { init: 'window.__VERSIONI={core:1,servizio:1}' });
  await h.pg.evaluate(() => { const d = JSON.parse(sessionStorage.getItem('__mockdb') || 'null') || { user_settings: [{ user_id: 'u1', brand_name: 'Un Piano nel Cielo' }], brigata: [], sala_moduli: [], sala_ranghi: [], sv_zone: [], sv_tavoli: [], sv_carta: [], sv_sedute: [], sv_righe: [] }; d.sala_eventi = [{ at: new Date().toISOString(), tipo: 'conto', livello: 'avviso', titolo: 'Tavolo D5 chiede il conto', testo: '€ 312' }, { at: new Date().toISOString(), tipo: 'nuova', livello: 'info', titolo: 'Nuova prenotazione: Rossi, 4' }]; sessionStorage.setItem('__mockdb', JSON.stringify(d)); localStorage.clear(); });
  await h.pg.reload(); await h.pg.waitForTimeout(1500);
  const t = await h.pg.textContent('#main');
  if (!/Diario della sala/.test(t) || !/Rossi/.test(t)) throw new Error('diario: ' + t.slice(-300));
  if (!/Il database va aggiornato/.test(t) || !/prenotazioni/.test(await h.pg.textContent('.dbsal'))) throw new Error('salute: avviso mancante');
  await shot(h.pg, '18-home-diario', true);
  if (h.errs.length) throw new Error(h.errs[0]);
  await h.ctx.close(); ok('Avviso «conto» con tocco alle comande, diario nella home, database da aggiornare segnalato');
});

await step('Home cruscotto: riquadri, prossimi arrivi con VIP, allergie, tasti rapidi', async () => {
  const { pg, errs, ctx } = await page('/', { seed: 1, wait: 1600 });
  const t = await pg.textContent('#main');
  for (const w of ['Prossimi arrivi', 'Laura Conti', 'VIP', 'Allergie questa sera', 'Greco', 'LIVE', 'Seduti']) if (!t.includes(w)) throw new Error('manca «' + w + '»: ' + t.slice(0, 300));
  const n = await pg.$$eval('#cruscotto .kpi', (x) => x.length), q = await pg.$$eval('.dash-quick a', (x) => x.map((a) => a.textContent));
  if (n < 6 || q.length !== 4) throw new Error('riquadri ' + n + ', tasti ' + q);
  const sed = await pg.textContent('.kpi.k-verde b'); if (sed.trim() !== '17') throw new Error('seduti ' + sed);
  await shot(pg, '01b-home-cruscotto', true);
  await pg.click('.dash-quick a:first-child'); await pg.waitForTimeout(1500);
  if (!/prenotazioni/.test(pg.url()) || !(await pg.$('#sheet .sh'))) throw new Error('+ Prenotazione non apre la scheda: ' + pg.url());
  if (errs.length) throw new Error(errs[0]);
  await ctx.close();
  const tb = await page('/', { seed: 1, tablet: true, wait: 1600 });
  await shot(tb.pg, '01c-home-tablet', true);
  const w = await page('/prenotazioni/#walkin', { seed: 1, tablet: true, wait: 1600 });
  if (!/attesa/.test(w.pg.url()) || !(await w.pg.$('#sheet .sh'))) throw new Error('walk-in non aperto: ' + w.pg.url());
  const lft = await w.pg.$eval('.tabbar', (e) => e.getBoundingClientRect().left); if (lft > 40) throw new Error('barra non di lato sul tablet: ' + lft);
  await shot(w.pg, '01d-walkin-tablet');
  if (tb.errs.length || w.errs.length) throw new Error(tb.errs[0] || w.errs[0]);
  await tb.ctx.close(); await w.ctx.close(); ok('Cruscotto con numeri della serata, arrivi VIP, allergie; tasti rapidi aprono la scheda giusta; barra di lato sul tablet');
});

await step('Giornata: chiusura, condivisione e CSV; collegamento con la cucina', async () => {
  const { pg, errs, ctx } = await page('/servizio/#giornata', { seed: 1 });
  await pg.click('.sp-t:has-text("D5")').catch(() => {});
  await pg.waitForTimeout(300);
  await pg.goto('http://app.test/servizio/'); await pg.waitForTimeout(1200);
  await pg.click('.sp-t:has-text("D5")'); await pg.waitForTimeout(400); await pg.click('#chiudi'); await pg.waitForTimeout(300); await pg.click('#cOk'); await pg.waitForTimeout(800);
  await pg.click('.tabbar [data-t="giornata"]'); await pg.waitForTimeout(900);
  const t = await pg.textContent('#main');
  if (!/€ 312/.test(t) || !/6 coperti/.test(t) || !/ancora aperti/.test(t)) throw new Error('giornata: ' + t.slice(0, 300));
  await shot(pg, '19-giornata', true);
  const dl = pg.waitForEvent('download'); await pg.click('#gCsv'); const f = await dl;
  if (!/venduto-\d{4}-\d{2}-\d{2}\.csv/.test(f.suggestedFilename())) throw new Error('csv');
  if (errs.length) throw new Error(errs[0]);
  await ctx.close();
  const h = await page('/#sala');
  await h.pg.fill('#kitNome', 'Chef’s Organizer'); await h.pg.click('#kitNew'); await h.pg.waitForTimeout(600);
  const m = await h.pg.textContent('#kitMsg'); if (!/\/api\/riepilogo\?k=sp_/.test(m)) throw new Error('indirizzo: ' + m);
  if (!/Chef’s Organizer/.test(await h.pg.textContent('#kitList'))) throw new Error('elenco collegamenti');
  await h.pg.click('[data-rev]'); await h.pg.waitForTimeout(500);
  if (/Chef’s Organizer/.test(await h.pg.textContent('#kitList'))) throw new Error('revoca');
  if (h.errs.length) throw new Error(h.errs[0]);
  await h.ctx.close(); ok('Chiusura della giornata con CSV, indirizzo per la cucina creato e revocato');
});

await browser.close();
console.log(fails ? '\n' + fails + ' prove fallite' : '\nTutto a posto.');
process.exit(fails ? 1 : 0);
