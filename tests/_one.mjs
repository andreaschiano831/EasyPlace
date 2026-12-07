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

await step('Ospitalità v2: kpi, richieste e guasti, camere libere, planning, giro pulizie, non disturbare, late check-out, minibar, conto, messaggi, storia', async () => {
  const { pg, errs, ctx } = await page('/ospitalita/', { seed: 1 });
  const DB = () => pg.evaluate(() => JSON.parse(sessionStorage.getItem('__mockdb')));
  await pg.evaluate(() => { const d = JSON.parse(sessionStorage.getItem('__mockdb')); const t = d.os_soggiorni.find((x) => /Taylor/.test(x.nome)); t.ospite_id = t.ospite_id || 'o-taylor'; sessionStorage.setItem('__mockdb', JSON.stringify(d)); });
  await pg.reload(); await pg.waitForTimeout(1200);
  if (!/occupazione oggi/.test(await pg.textContent('.os-kpi'))) throw new Error('kpi');
  if ((await pg.$$('.os-rl .os-ric')).length !== 2) throw new Error('richieste aperte');
  if (!/late check-out 13:00/.test(await pg.textContent('.os-par'))) throw new Error('late check-out in partenza');
  await shot(pg, '45-osp-v2', true);
  await pg.click('.os-rl [data-rf]'); await pg.waitForTimeout(500);
  if ((await DB()).os_richieste.filter((r) => r.stato === 'fatta').length !== 1) throw new Error('richiesta fatta');
  await pg.click('#rAdd'); await pg.waitForTimeout(300); await pg.click('#rT [data-v="transfer"]');
  const c106 = (await DB()).os_camere.find((c) => c.num === '106').id;
  await pg.selectOption('#rC', c106); await pg.fill('#rX', 'Taxi per il porto'); await pg.fill('#rO', '10:15'); await pg.click('#rOk'); await pg.waitForTimeout(600);
  const rq = (await DB()).os_richieste.find((r) => /Taxi/.test(r.testo));
  if (!rq || rq.tipo !== 'transfer' || rq.ora !== '10:15') throw new Error('nuova richiesta: ' + JSON.stringify(rq));
  await pg.click('#dLib'); await pg.waitForTimeout(400);
  const nl = (await pg.$$('#sheet [data-lb]')).length;
  if (!nl) throw new Error('camere libere');
  const lb = await pg.getAttribute('#sheet [data-lb]', 'data-lb'); await pg.click('#sheet [data-lb]'); await pg.waitForTimeout(500);
  if (await pg.inputValue('#sC').catch(() => '') !== lb) throw new Error('prenota dalla camera libera');
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
  await pg.click('.os-card:has-text("Taylor")'); await pg.waitForTimeout(800);
  await pg.click('[data-lc="14:00"]'); await pg.waitForTimeout(500);
  if ((await DB()).os_soggiorni.find((x) => /Taylor/.test(x.nome)).late_checkout !== '14:00') throw new Error('late check-out');
  if (!(await pg.$('#sheet .os-msgs a'))) throw new Error('messaggi all’ospite');
  if (!/Soggiorni precedenti/.test(await pg.textContent('#sheet'))) throw new Error('storia dei soggiorni');
  await pg.click('#zMb'); await pg.waitForTimeout(300);
  await pg.click('#mb0 [data-d="1"]'); await pg.click('#mb0 [data-d="1"]'); await pg.click('#mbOk'); await pg.waitForTimeout(600);
  if (!(await DB()).os_addebiti.some((a) => /Minibar · 2× Acqua/.test(a.descrizione) && +a.importo === 6)) throw new Error('minibar');
  await pg.click('.os-card:has-text("Dupont")'); await pg.waitForTimeout(600); await pg.click('#zCo'); await pg.waitForTimeout(300);
  if (!/Totale/.test(await pg.textContent('#sheet .sp-ticket'))) throw new Error('conto camera');
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
  await pg.click('.tabbar [data-t="camere"]'); await pg.waitForTimeout(400);
  await pg.click('#cVis [data-v="plan"]'); await pg.waitForTimeout(400);
  if ((await pg.$$('.os-plb')).length < 4) throw new Error('planning');
  await shot(pg, '46-planning', true);
  await pg.click('#cGiro'); await pg.waitForTimeout(400);
  const gi = await pg.textContent('#sheet .os-giro');
  if (!/non disturbare/.test(gi) || !/Completa/.test(gi)) throw new Error('giro pulizie: ' + gi);
  await shot(pg, '47-giro');
  if (errs.length) throw new Error(errs[0]);
  await ctx.close(); ok('Occupazione, richieste e guasti, camere libere, planning, giro pulizie con non disturbare, late check-out, minibar, conto, messaggi, soggiorni precedenti');
});

await browser.close();
console.log(fails? fails+' fallite':'ok');
