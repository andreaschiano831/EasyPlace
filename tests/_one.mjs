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
    if (u.includes('/api/assist') && opt.aiModi) { const mo = (JSON.parse(r.request().postData() || '{}').mode) || ''; await new Promise((ok) => setTimeout(ok, 300)); return r.fulfill({ contentType: 'application/json', body: JSON.stringify(opt.aiModi[mo] || { error: 'modo ' + mo }) }); }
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

await step('Briefing v3: diario di ieri, da spingere, settimana, allergeni, riunione, diario, orari, modelli, voci per giorno, riordino', async () => {
  const { pg, errs, ctx } = await page('/briefing/', { seed: 1 });
  const DB = () => pg.evaluate(() => JSON.parse(sessionStorage.getItem('__mockdb')));
  await pg.evaluate(() => {
    const d = JSON.parse(sessionStorage.getItem('__mockdb')), o = { 'Laura Conti': '20:00:00', 'Mr. & Mrs. Taylor': '20:30:00', 'Greco': '21:00:00' };
    d.pr_prenotazioni.forEach((p) => { if (o[p.nome] && p.stato === 'confermata') p.ora = o[p.nome]; });
    const fal = d.ca_vini.find((v) => v.nome === 'Falanghina'), oggi = new Date(), k = oggi.getFullYear() + '-' + String(oggi.getMonth() + 1).padStart(2, '0') + '-' + String(oggi.getDate()).padStart(2, '0');
    d.br_briefing = d.br_briefing.filter((b) => b.giorno !== k); d.br_briefing.push({ owner_id: 'u1', giorno: k, servizio: 'cena', obiettivo: 'Proporre il calice di Falanghina', vini: [fal.id], esauriti: [], letto_da: [], piatti: [], updated_by: 'u1', updated_at: new Date().toISOString() });
    d.sv_righe.push({ id: 'rv1', owner_id: 'u1', seduta_id: d.sv_sedute[0].id, carta_id: 'k' + fal.id, nome: 'Calice · Falanghina', qta: 2, prezzo: 9, portata: 0, stato: 'servito' });
    d.br_dotazione[0].minimo = d.br_dotazione[0].quantita + 10;
    sessionStorage.setItem('__mockdb', JSON.stringify(d));
  });
  await pg.reload(); await pg.waitForTimeout(1200);
  if (await pg.$('#bS [data-v="cena"]:not(.on)')) { await pg.click('#bS [data-v="cena"]'); await pg.waitForTimeout(800); }
  if (!/lavabicchieri/.test(await pg.textContent('.br-ieri'))) throw new Error('diario di ieri');
  if (!/Falanghina/.test(await pg.textContent('.br-sp')) || (await pg.textContent('.br-spi b')).trim() !== '2') throw new Error('da spingere: ' + await pg.textContent('.br-sp'));
  if (!/Studio Ferrara/.test(await pg.textContent('.br-wkl'))) throw new Error('settimana in vista');
  await shot(pg, '31-briefing-v3', true);
  await pg.click('#tAll'); await pg.waitForTimeout(400);
  if ((await pg.$$('.br-mx tbody tr')).length < 5 || !(await pg.$('.br-mx th.st'))) throw new Error('allergeni della carta');
  await shot(pg, '32-allergeni');
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
  await pg.click('#tRiu'); await pg.waitForTimeout(300);
  if (!/coperti/.test(await pg.textContent('.br-riu'))) throw new Error('riunione');
  await pg.click('.br-rn [data-r="1"]'); await pg.waitForTimeout(150);
  if (!(await pg.$('.br-rs.al'))) throw new Error('riunione: allergie');
  await shot(pg, '33-riunione');
  await pg.click('.br-rx'); await pg.waitForTimeout(200);
  if (await pg.$('.br-riu')) throw new Error('riunione non chiusa');
  await pg.fill('#dTx', 'D3 ha chiesto il conto separato'); await pg.click('#dOk'); await pg.waitForTimeout(500);
  if ((await DB()).br_diario.length !== 3) throw new Error('diario');
  await pg.click('#orB'); await pg.waitForTimeout(300); await pg.fill('#sheet [data-oi]', '18:30'); await pg.click('#oOk'); await pg.waitForTimeout(700);
  if (!/18:30/.test(await pg.textContent('.br-orl'))) throw new Error('orari nella squadra');
  await pg.click('.tabbar [data-t="checklist"]'); await pg.waitForTimeout(400);
  const n0 = (await DB()).br_check_voci.length;
  await pg.click('#cMod'); await pg.waitForTimeout(300); await pg.click('[data-mo="2"]'); await pg.waitForTimeout(600);
  if ((await DB()).br_check_voci.length <= n0) throw new Error('modello');
  await pg.click('#cAdd'); await pg.waitForTimeout(300); await pg.fill('#vT', 'Lucidare il carrello dei formaggi');
  const dw = (new Date().getDay() + 6) % 7 + 1, altro = dw === 7 ? 1 : dw + 1;
  await pg.click('[data-gg="' + altro + '"]'); await pg.click('#vOk'); await pg.waitForTimeout(600);
  if (/Lucidare il carrello/.test(await pg.textContent('#main')) || !/di altri giorni/.test(await pg.textContent('#main'))) throw new Error('voce di un altro giorno');
  await pg.click('.tabbar [data-t="dotazione"]'); await pg.waitForTimeout(400);
  await pg.click('#dRio'); await pg.waitForTimeout(300);
  if (!/Riordino/.test(await pg.textContent('#sheet'))) throw new Error('riordino');
  if (errs.length) throw new Error(errs[0]);
  await ctx.close(); ok('Diario di ieri, da spingere con i venduti, settimana in vista, allergeni della carta, riunione a schermo intero, diario, orari, modelli, voci per giorno, riordino');
});

await browser.close();
console.log(fails? fails+' fallite':'ok');
