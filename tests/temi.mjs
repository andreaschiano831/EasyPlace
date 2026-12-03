// Catture di tutti i temi (home, moduli) per controllare i colori: CHROME=… SHOTS=/tmp/shots node tests/temi.mjs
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

for (const t of ['notte','salvia','crema','avorio','carta','ebano','bordeaux','ottanio']) {
  await step('tema ' + t, async () => {
    const init = '() => { try { localStorage.setItem("wl_core_mods:u1", JSON.stringify({servizio:true,prenotazioni:true,cantina:true,briefing:true,bar:true,ospitalita:true})); localStorage.setItem("wl_tema", "' + t + '"); localStorage.setItem("mdl_th", ' + JSON.stringify({notte:'t-notte',salvia:'t-eclat',crema:'t-crema',avorio:'t-avorio',carta:'t-carta',ebano:'t-ebano',bordeaux:'t-bordeaux',ottanio:'t-ottanio'}[t]) + '); } catch (e) {} }';
    const { pg, errs, ctx } = await page('/', { seed: 1, init: eval(init) });
    await pg.waitForTimeout(600); await pg.screenshot({ path: SHOTS + '/tema-' + t + '-home.png', fullPage: false }); await pg.evaluate(() => scrollTo(0, 99999)); await pg.waitForTimeout(400); await pg.screenshot({ path: SHOTS + '/tema-' + t + '-home2.png' });
    await pg.goto('http://app.test/servizio/'); await pg.waitForTimeout(1300); await pg.screenshot({ path: SHOTS + '/tema-' + t + '-serv.png' });
    await pg.goto('http://app.test/prenotazioni/'); await pg.waitForTimeout(1300); await pg.screenshot({ path: SHOTS + '/tema-' + t + '-pren.png' });
    await pg.goto('http://app.test/bar/'); await pg.waitForTimeout(1300); await pg.screenshot({ path: SHOTS + '/tema-' + t + '-bar.png' });
    await pg.goto('http://app.test/ospitalita/'); await pg.waitForTimeout(1300); await pg.screenshot({ path: SHOTS + '/tema-' + t + '-osp.png' }); await pg.goto('http://app.test/ospitalita/#camere'); await pg.waitForTimeout(1200); await pg.screenshot({ path: SHOTS + '/tema-' + t + '-cam.png' }); await pg.goto('http://app.test/cantina/'); await pg.waitForTimeout(1200); await pg.screenshot({ path: SHOTS + '/tema-' + t + '-cant.png' }); await pg.goto('http://app.test/briefing/'); await pg.waitForTimeout(1200); await pg.screenshot({ path: SHOTS + '/tema-' + t + '-brief.png' });
    await ctx.close(); ok(t);
  });
}
await browser.close();
