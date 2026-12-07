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

await step('Cantina v3: in arrivo, costi saliti, da bere, vitigno, storia del costo, nuova annata, ordine ricevuto, prezzi, proponila, analisi, carta con opzioni', async () => {
  const { pg, errs, ctx } = await page('/cantina/', { seed: 1 });
  const DB = () => pg.evaluate(() => JSON.parse(sessionStorage.getItem('__mockdb')));
  await pg.evaluate(() => { const d = JSON.parse(sessionStorage.getItem('__mockdb')); const a = d.ca_vini.find((v) => v.nome === 'Aglianico'); a.aperta_il = new Date(Date.now() - 6 * 864e5).toISOString(); sessionStorage.setItem('__mockdb', JSON.stringify(d)); });
  await pg.reload(); await pg.waitForTimeout(1200);
  if (!/Enoteca della Costiera/.test(await pg.textContent('.ca-arr'))) throw new Error('in arrivo');
  if (!/Fiorduva/.test(await pg.textContent('.ca-cs'))) throw new Error('costi saliti');
  await shot(pg, '29-cantina-v3', true);
  await pg.click('.ca-cs [data-prz]'); await pg.waitForTimeout(600);
  if ((await DB()).ca_vini.find((v) => /Fiorduva/.test(v.nome)).prezzo !== 145) throw new Error('prezzo per tornare al ricarico');
  await pg.click('[data-spi]'); await pg.waitForTimeout(500);
  if (!(await pg.evaluate(() => window.__SPINGI))) throw new Error('proponila nel briefing');
  await pg.click('.ca-f [data-f="bere"]'); await pg.waitForTimeout(300);
  if (!/Falanghina/.test(await pg.textContent('.ca-list'))) throw new Error('da bere');
  await pg.click('.ca-f [data-f="bere"]'); await pg.fill('#cQ', 'fenile'); await pg.dispatchEvent('#cQ', 'input'); await pg.waitForTimeout(300);
  if (!/Fiorduva/.test(await pg.textContent('.ca-list'))) throw new Error('ricerca per vitigno');
  await pg.click('.ca-v:has-text("Fiorduva")'); await pg.waitForTimeout(400);
  const sh = await pg.textContent('#sheet');
  if (!/Fenile/.test(sh) || !/€ 44 → € 48/.test(sh) || !/da bere entro il 2029/.test(sh)) throw new Error('scheda: ' + sh.slice(0, 400));
  await pg.click('#vAnn'); await pg.waitForTimeout(400);
  if (await pg.inputValue('#fA') !== '2023' || await pg.inputValue('#fVi') !== 'Fenile, Ginestra, Ripoli') throw new Error('nuova annata precompilata');
  await pg.click('#fOk'); await pg.waitForTimeout(700);
  if ((await DB()).ca_vini.filter((v) => /Fiorduva/.test(v.nome)).length !== 2) throw new Error('nuova annata non creata');
  await pg.fill('#cQ', ''); await pg.dispatchEvent('#cQ', 'input'); await pg.waitForTimeout(300);
  await pg.click('[data-ric]'); await pg.waitForTimeout(400);
  await pg.fill('[data-rc="0"]', '50'); await pg.click('#oOk'); await pg.waitForTimeout(700);
  let d = await DB(), f = d.ca_vini.find((v) => /Fiorduva/.test(v.nome) && v.annata === 2022);
  if (f.bottiglie !== 10 || f.costo !== 50 || d.ca_ordini[0].stato !== 'ricevuto') throw new Error('ordine ricevuto: ' + f.bottiglie + '/' + f.costo + '/' + d.ca_ordini[0].stato);
  await pg.click('#vPrz'); await pg.waitForTimeout(300); await pg.click('#rR [data-v="3.5"]'); await pg.waitForTimeout(300);
  const n = await pg.$$eval('[data-sel]', (l) => l.length);
  if (!n) throw new Error('prezzi da rivedere');
  await pg.click('#rOk'); await pg.waitForTimeout(700);
  d = await DB();
  if (((d.sala_moduli.find((m) => m.module_id === 'cantina') || {}).settings || {}).ricarico !== 3.5) throw new Error('ricarico salvato');
  await pg.click('.tabbar [data-t="movimenti"]'); await pg.waitForTimeout(400);
  const an = await pg.textContent('.ca-an');
  if (!/Margine generato/.test(an) || !/Capitale fermo/.test(an)) throw new Error('analisi: ' + an);
  await shot(pg, '30-cantina-analisi', true);
  await pg.click('.tabbar [data-t="carta"]'); await pg.waitForTimeout(400);
  await pg.click('[data-opz="prezzi"]'); await pg.waitForTimeout(300);
  if (!(await pg.$('.ca-carta.np'))) throw new Error('carta senza prezzi');
  await pg.click('[data-opz="calici"]'); await pg.waitForTimeout(300);
  if (/Barolo/.test(await pg.textContent('.ca-carta'))) throw new Error('solo calici');
  if (errs.length) throw new Error(errs[0]);
  await ctx.close(); ok('In arrivo, costi saliti col prezzo giusto, da bere, vitigno, storia del costo, nuova annata, ordine caricato col costo nuovo, prezzi rivisti, proposta nel briefing, analisi, carta con opzioni');
});

await browser.close();
console.log(fails? fails+' fallite':'ok');
