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
  if (n !== 3) throw new Error('prenotazione non salvata: ' + n);
  const os = await pg.evaluate(() => JSON.parse(sessionStorage.getItem('__mockdb')).pr_ospiti.length);
  if (os !== 4) throw new Error('scheda ospite doppia: ' + os);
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

await browser.close();
console.log(fails? fails+' fallite':'ok');
