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

await step('Bar v3: aperte da troppo, cordial della casa, gradazione, batch, cerca per ingrediente, analisi, prezzi, proponilo, scostamenti', async () => {
  const { pg, errs, ctx } = await page('/bar/', { seed: 1 });
  const DB = () => pg.evaluate(() => JSON.parse(sessionStorage.getItem('__mockdb')));
  await pg.click('[data-f="vecchie"]'); await pg.waitForTimeout(300);
  if (!/Vermouth del Professore/.test(await pg.textContent('.ca-list')) || !/aperta da 41 giorni/.test(await pg.textContent('#main'))) throw new Error('aperte da troppo');
  await pg.click('[data-f="vecchie"]'); await pg.waitForTimeout(300);
  await pg.click('.ba-v:has-text("Cordial") .ca-ci'); await pg.waitForTimeout(400);
  if (!/Preparato da 6 giorni/.test(await pg.textContent('#sheet')) || !/resa 50 cl/.test(await pg.textContent('#sheet'))) throw new Error('cordial: ' + (await pg.textContent('#sheet')).slice(0, 300));
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
  await pg.click('.tabbar [data-t="drink"]'); await pg.waitForTimeout(400);
  await pg.fill('#dQ', 'vermouth'); await pg.dispatchEvent('#dQ', 'input'); await pg.waitForTimeout(300);
  const nd = await pg.$$eval('.ba-d', (l) => l.map((x) => x.querySelector('b').textContent).join('|'));
  if (!/Negroni/.test(nd) || /Spritz/.test(nd)) throw new Error('cerca per ingrediente: ' + nd);
  await pg.click('.ba-d:has-text("Negroni")'); await pg.waitForTimeout(400);
  if (!/% vol/.test(await pg.textContent('#sheet .ba-abv'))) throw new Error('gradazione');
  await pg.click('#dBa'); await pg.waitForTimeout(300);
  if (!/per 10/.test(await pg.textContent('#sheet .sp-ticket')) || !/30 cl Campari/.test(await pg.textContent('#sheet .sp-ticket'))) throw new Error('batch: ' + await pg.textContent('#sheet .sp-ticket'));
  await pg.click('#bN [data-v="l"]'); await pg.waitForTimeout(200);
  if (!/un litro/.test(await pg.textContent('#sheet .sp-ticket'))) throw new Error('batch al litro');
  await shot(pg, '40b-batch');
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
  await pg.fill('#dQ', ''); await pg.dispatchEvent('#dQ', 'input'); await pg.waitForTimeout(300);
  await pg.click('.ba-d:has-text("Aperol Spritz")'); await pg.waitForTimeout(400); await pg.click('#dPr'); await pg.waitForTimeout(500);
  if (!(await pg.evaluate(() => window.__SPDRINK))) throw new Error('proponilo');
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
  await pg.click('#dAn'); await pg.waitForTimeout(400);
  if (!(await pg.$('#sheet .ba-q')) && !/Ancora nessuna vendita/.test(await pg.textContent('#sheet'))) throw new Error('analisi della drink list');
  await shot(pg, '40c-analisi');
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
  await pg.click('#dPrz'); await pg.waitForTimeout(300); await pg.click('#pP [data-v="18"]'); await pg.waitForTimeout(300);
  if (!(await pg.$('[data-sel]'))) throw new Error('prezzi da rivedere');
  await pg.click('#pOk'); await pg.waitForTimeout(600);
  if ((((await DB()).sala_moduli.find((m) => m.module_id === 'bar') || {}).settings || {}).costo_pct !== 18) throw new Error('costo % salvato');
  await pg.click('.tabbar [data-t="movimenti"]'); await pg.waitForTimeout(400);
  if (!/Scostamenti tra le conte/.test(await pg.textContent('#main'))) throw new Error('scostamenti');
  if (errs.length) throw new Error(errs[0]);
  await ctx.close(); ok('Aperte da troppo, cordial della casa, gradazione, batch per 10 e al litro, cerca per ingrediente, proponilo nel briefing, analisi, prezzi al costo %, scostamenti');
});

await browser.close();
console.log(fails? fails+' fallite':'ok');
