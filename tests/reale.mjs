// Prova sul database VERO: Postgres con tutti gli SQL (supabase/tutto.sql), le chiamate REST dell'app servite da
// tests/pgrest.mjs (stessa forma di Supabase), supabase-js vero nel browser, due account (titolare e commis).
// Ogni azione nell'interfaccia si controlla poi nel database. Serve Postgres raggiungibile (PGUSER) e playwright.
//   node tests/reale.mjs        (SHOTS=cartella per le schermate)
import { chromium } from 'playwright';
import { readFileSync, mkdirSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { avvia } from './pgrest.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DBN = 'sala_reale', SB = 'https://sb.test';
const CAPO = '11111111-1111-1111-1111-111111111111', COMMIS = '22222222-2222-2222-2222-222222222222';
const SHOTS = process.env.SHOTS || ''; if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const sh = (c) => execSync(c, { stdio: 'pipe' }).toString();
sh(`node ${ROOT}/scripts/sql.mjs`);
sh(`psql -q -d postgres -c "drop database if exists ${DBN}" -c "create database ${DBN}"`);
sh(`psql -q -X -v ON_ERROR_STOP=1 -d ${DBN} -f ${ROOT}/tests/supabase-finto.sql 2>/dev/null || true`);
sh(`psql -q -X -v ON_ERROR_STOP=1 -d ${DBN} -f ${ROOT}/supabase/tutto.sql 2>&1 | grep -v NOTICE || true`);
sh(`psql -q -X -d ${DBN} -c "update auth.users set raw_user_meta_data='{\\"full_name\\":\\"Andrea Schiano\\"}' where id='${CAPO}'; update auth.users set raw_user_meta_data='{\\"full_name\\":\\"Marco Rossi\\"}' where id='${COMMIS}'"`);
const srv = await avvia({ database: DBN });
const db = async (sql, p) => (await srv.pool.query(sql, p)).rows;

const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2' };
let fails = 0; const ok = (m) => console.log('  ✓ ' + m); const ko = (m) => { fails++; console.log('  ✗ ' + m); };
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args: ['--no-sandbox'] } : {});
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function sessione(id, email, nome) {
  const exp = Math.floor(Date.now() / 1000) + 86400, user = { id, email, aud: 'authenticated', role: 'authenticated', user_metadata: { full_name: nome }, app_metadata: { provider: 'google' } };
  const tok = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: id, email, role: 'authenticated', aud: 'authenticated', exp, user_metadata: { full_name: nome } }) + '.firma';
  return { access_token: tok, token_type: 'bearer', expires_in: 86400, expires_at: exp, refresh_token: 'r-' + id, user };
}
async function contesto(id, email, nome, opt = {}) {
  const ctx = await browser.newContext({ viewport: opt.tablet ? { width: 1024, height: 768 } : { width: 390, height: 844 }, isMobile: !opt.tablet, hasTouch: true, deviceScaleFactor: 2 });
  await ctx.addInitScript((s) => { if (!localStorage.getItem('wl_auth')) localStorage.setItem('wl_auth', JSON.stringify(s)); }, sessione(id, email, nome));
  await ctx.route('**/*', async (r) => {
    const u = r.request().url();
    if (u.startsWith(SB + '/rest/v1/')) { const res = await r.fetch({ url: 'http://127.0.0.1:' + srv.porta + u.slice(SB.length) }); return r.fulfill({ response: res }); }
    if (u.startsWith(SB)) return r.fulfill({ status: 404, body: '{}' });
    if (u.endsWith('/config.js')) return r.fulfill({ contentType: 'application/javascript', body: 'window.WL_CONFIG={supabaseUrl:"' + SB + '",supabaseAnonKey:"anon"};' });
    if (u.includes('/api/')) return r.fulfill({ contentType: 'application/json', body: '{}' });
    const m = u.match(/^https?:\/\/app\.test(\/[^?#]*)/); if (!m) return r.fulfill({ status: 404, body: '' });
    const p = m[1].endsWith('/') ? m[1] + 'index.html' : m[1];
    try { return r.fulfill({ contentType: TYPES[extname(p)] || 'application/octet-stream', body: readFileSync(join(ROOT, p)) }); } catch (e) { return r.fulfill({ status: 404, body: '' }); }
  });
  const pg = await ctx.newPage(), errs = [];
  pg.on('pageerror', (e) => errs.push(String(e.message || e)));
  pg.on('console', (m) => { const t = m.text(); if (m.type() === 'error' && !/favicon|WebSocket|realtime|Failed to load resource/i.test(t)) errs.push(t); });
  pg.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'Controllo luci esterne' : undefined));
  pg.vai = async (path, w) => { globalThis.ULTIMA = pg; await pg.goto('http://app.test' + path); await pg.waitForTimeout(w || 1500); };
  return { ctx, pg, errs };
}
const shot = async (pg, n, full) => { if (SHOTS) await pg.screenshot({ path: join(SHOTS, n + '.png'), fullPage: !!full }); };
async function step(name, fn) { const n0 = srv.log.length; try { await fn(); const bad = srv.log.slice(n0).filter((l) => / [45]\d\d /.test(l) && !/409|Chiave non valida/.test(l)); /* chiavi sbagliate e revocate: respinte apposta */ if (bad.length) ko(name + ' — richieste rifiutate: ' + bad.slice(0, 3).join(' | ')); else ok(name); } catch (e) { ko(name + ': ' + String(e.message || e).split('\n')[0]); if (SHOTS && globalThis.ULTIMA) await globalThis.ULTIMA.screenshot({ path: join(SHOTS, 'errore-' + fails + '.png') }).catch(() => {}); } }

console.log('Titolare');
const A = await contesto(CAPO, 'capo@x.it', 'Andrea Schiano');
await step('Primo accesso: la sala si crea, quattro moduli accesi', async () => {
  await A.pg.vai('/');
  const t = await A.pg.textContent('#app');
  for (const m of ['Servizio e tavoli', 'Prenotazioni e ospiti', 'Cantina e carta dei vini', 'Briefing e mise en place']) if (!t.includes(m)) throw new Error('manca ' + m);
  if (!(await db('select 1 from public.user_settings where user_id=$1', [CAPO])).length) throw new Error('user_settings non creato');
});
await step('Nome del locale e sala demo dal database', async () => {
  await A.pg.click('.tab[data-r="sala"]'); await A.pg.waitForTimeout(500);
  await A.pg.fill('#kName', 'Un Piano nel Cielo'); await A.pg.fill('#kSub', 'Sala · Casa Angelina'); await A.pg.click('#kSave'); await A.pg.waitForTimeout(800);
  if ((await db('select brand_name from public.user_settings where user_id=$1', [CAPO]))[0].brand_name !== 'Un Piano nel Cielo') throw new Error('nome non salvato');
  await A.pg.click('#demoOn'); await A.pg.waitForTimeout(1500);
  const msg = await A.pg.textContent('#demoMsg'); if (!/16 tavoli/.test(msg)) throw new Error('demo: ' + msg);
  const n = (await db("select (select count(*) from sv_tavoli) t, (select count(*) from pr_prenotazioni) p, (select count(*) from ca_vini) v, (select count(*) from br_check_voci) c"))[0];
  if (+n.t !== 16 || +n.p !== 8 || +n.v !== 9 || +n.c < 10) throw new Error('dati demo: ' + JSON.stringify(n));
});
await step('Brigata: invito il commis', async () => {
  await A.pg.click('.tab[data-r="brigata"]'); await A.pg.waitForTimeout(500);
  await A.pg.fill('#invEmail', 'commis@x.it'); await A.pg.selectOption('#invRole', 'commis'); await A.pg.click('#invAdd'); await A.pg.waitForTimeout(800);
  if (!(await db("select 1 from brigata where email='commis@x.it' and role='commis' and status='invited'")).length) throw new Error('invito non salvato');
  await shot(A.pg, 'r01-brigata');
});

console.log('Servizio');
await step('Apro il tavolo D2 con allergie, comanda e marcia della 1ª', async () => {
  await A.pg.vai('/servizio/');
  if ((await A.pg.$$('.sp-t')).length !== 8) throw new Error('tavoli in mappa: ' + (await A.pg.$$('.sp-t')).length);
  await A.pg.click('.sp-t:has-text("D2")'); await A.pg.waitForTimeout(500);
  await A.pg.click('[data-al="glutine"]'); await A.pg.fill('#oN', 'Ferraro'); await A.pg.click('#oOk'); await A.pg.waitForTimeout(1200);
  await A.pg.click('.sp-it:has-text("Acqua minerale")'); await A.pg.click('.sp-it:has-text("Crudo di gamberi")'); await A.pg.click('.sp-it:has-text("Linguine alle vongole")');
  await A.pg.click('#bFire'); await A.pg.waitForTimeout(1500);
  const r = await db("select r.nome, r.stato, r.portata from sv_righe r join sv_sedute s on s.id=r.seduta_id where s.tavolo_num='D2' and s.stato<>'chiuso' order by r.portata");
  const st = r.map((x) => x.portata + ':' + x.stato).join(',');
  if (st !== '0:marcia,1:marcia,2:attesa') throw new Error('righe: ' + st);
  const s = (await db("select nome, allergie from sv_sedute where tavolo_num='D2' and stato<>'chiuso'"))[0];
  if (s.nome !== 'Ferraro' || s.allergie[0] !== 'glutine') throw new Error('seduta: ' + JSON.stringify(s));
  await shot(A.pg, 'r02-tavolo');
});
await step('Bottiglia e calici dalla cantina: scarico automatico', async () => {
  const v0 = (await db("select nome, bottiglie, calici_aperti from ca_vini where nome in ('Taurasi Radici','Aglianico') order by nome"));
  await A.pg.click('#addC'); await A.pg.waitForTimeout(500);
  await A.pg.click('.sp-it:has-text("Taurasi Radici")'); await A.pg.click('.sp-it:has-text("Calice · Aglianico")'); await A.pg.click('.sp-it:has-text("Calice · Aglianico")');
  await A.pg.click('#bSend'); await A.pg.waitForTimeout(1500);
  const v1 = (await db("select nome, bottiglie, calici_aperti from ca_vini where nome in ('Taurasi Radici','Aglianico') order by nome"));
  if (v1[1].bottiglie !== v0[1].bottiglie - 1) throw new Error('Taurasi ' + v0[1].bottiglie + ' → ' + v1[1].bottiglie);
  if (v1[0].calici_aperti !== v0[0].calici_aperti - 2) throw new Error('Aglianico calici ' + v0[0].calici_aperti + ' → ' + v1[0].calici_aperti);
});
await step('Servita, conto, chiusura con sconto: tavolo da riapparecchiare', async () => {
  await A.pg.click('[data-srv="1"]'); await A.pg.waitForTimeout(900);
  await A.pg.click('#conto'); await A.pg.waitForTimeout(1200);
  const tot = (await db("select totale from sv_sedute where tavolo_num='D2' and stato='conto'"))[0];
  if (!tot || +tot.totale !== 4 + 28 + 26 + 98 + 20) throw new Error('conto: ' + JSON.stringify(tot));
  await A.pg.click('#chiudi'); await A.pg.waitForTimeout(500); await A.pg.fill('#cT', '160'); await A.pg.click('#cOk'); await A.pg.waitForTimeout(1500);
  const t = (await db("select da_riapparecchiare from sv_tavoli where num='D2'"))[0];
  const s = (await db("select totale from sv_sedute where tavolo_num='D2' and stato='chiuso'"))[0];
  if (!t.da_riapparecchiare || +s.totale !== 160) throw new Error('chiusura: ' + JSON.stringify([t, s]));
});
await step('Marcia dalla lista Comande e tavolo pronto', async () => {
  await A.pg.click('.tabbar [data-t="comande"]'); await A.pg.waitForTimeout(800);
  const att0 = +(await db("select count(*) n from sv_righe where stato='attesa'"))[0].n;
  await A.pg.click('[data-fire]'); await A.pg.waitForTimeout(1200);
  const att1 = +(await db("select count(*) n from sv_righe where stato='attesa'"))[0].n;
  if (att1 >= att0) throw new Error('marcia: ' + att0 + ' → ' + att1);
  await A.pg.click('[data-pronto]'); await A.pg.waitForTimeout(1000);
  if ((await db("select count(*) n from sv_tavoli where da_riapparecchiare"))[0].n !== '1') throw new Error('pronto');
});
await step('Disegno: sposto un tavolo e ne aggiungo uno', async () => {
  const B = await contesto(CAPO, 'capo@x.it', 'Andrea Schiano', { tablet: true });
  await B.pg.vai('/servizio/');
  await B.pg.click('#editBtn'); await B.pg.waitForTimeout(400);
  const x0 = +(await db("select x from sv_tavoli where num='D4'"))[0].x;
  const el = await B.pg.$('.sp-t:has-text("D4")'), bb = await el.boundingBox();
  await B.pg.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await B.pg.mouse.down(); await B.pg.mouse.move(bb.x - 100, bb.y + 60, { steps: 8 }); await B.pg.mouse.up(); await B.pg.waitForTimeout(1000);
  const x1 = +(await db("select x from sv_tavoli where num='D4'"))[0].x; if (x1 === x0) throw new Error('posizione non salvata');
  await B.pg.click('#addTav'); await B.pg.waitForTimeout(400); await B.pg.fill('#tN', '30'); await B.pg.click('#tF [data-v="rettangolo"]'); await B.pg.click('#tOk'); await B.pg.waitForTimeout(1200);
  if (!(await db("select 1 from sv_tavoli where num='30' and forma='rettangolo'")).length) throw new Error('tavolo 30');
  await shot(B.pg, 'r03-sala-tablet');
  if (B.errs.length) throw new Error(B.errs[0]);
  await B.ctx.close();
});
await step('Carta: lista incollata', async () => {
  await A.pg.vai('/servizio/#carta');
  await A.pg.click('#cImp'); await A.pg.waitForTimeout(400);
  await A.pg.fill('#iT', 'Primi:\nPaccheri al ragù 22\nDolci:\nTiramisù 10'); await A.pg.dispatchEvent('#iT', 'input'); await A.pg.click('#iOk'); await A.pg.waitForTimeout(1200);
  if ((await db("select count(*) n from sv_carta where nome in ('Paccheri al ragù','Tiramisù')"))[0].n !== '2') throw new Error('carta');
});

console.log('Prenotazioni');
await step('Nuova prenotazione con scheda ospite, arrivo che apre il tavolo', async () => {
  await A.pg.vai('/prenotazioni/');
  await A.pg.click('#nuova'); await A.pg.waitForTimeout(500);
  await A.pg.fill('#pN', 'Laura'); await A.pg.dispatchEvent('#pN', 'input'); await A.pg.waitForTimeout(150); await A.pg.click('[data-os]');
  await A.pg.click('#pC [data-d="1"]'); await A.pg.click('[data-o="13:00"]'); await A.pg.click('#pOk'); await A.pg.waitForTimeout(1500);
  const p = await db("select p.coperti, p.tipo, p.ospite_id = o.id ok from pr_prenotazioni p join pr_ospiti o on o.nome='Laura Conti' where p.nome='Laura Conti' and p.ora='13:00'");
  if (!p.length || p[0].coperti !== 3 || p[0].tipo !== 'vip' || !p[0].ok) throw new Error('prenotazione: ' + JSON.stringify(p));
  if ((await db("select count(*) n from pr_ospiti where nome='Laura Conti'"))[0].n !== '1') throw new Error('ospite doppio');
  await A.pg.click('.pr-card:has-text("Romano") [data-arr]'); await A.pg.waitForTimeout(1500);
  const s = await db("select s.tavolo_num, s.coperti from pr_prenotazioni p join sv_sedute s on s.id=p.seduta_id where p.nome='Romano'");
  if (!s.length || s[0].tavolo_num !== 'D16' || s[0].coperti !== 6) throw new Error('arrivo: ' + JSON.stringify(s));
  await shot(A.pg, 'r04-agenda', true);
});
await step('Walk-in e lista d’attesa', async () => {
  await A.pg.click('.tabbar [data-t="attesa"]'); await A.pg.waitForTimeout(600);
  await A.pg.click('[data-conf]'); await A.pg.waitForTimeout(1000);
  if ((await db("select stato from pr_prenotazioni where nome='Marino'"))[0].stato !== 'confermata') throw new Error('attesa');
  await A.pg.click('#walk'); await A.pg.waitForTimeout(400); await A.pg.fill('#wN', 'Bruno'); await A.pg.click('#sheet [data-t]'); await A.pg.waitForTimeout(1600);
  if (!(await db("select 1 from pr_prenotazioni p join sv_sedute s on s.id=p.seduta_id where p.nome='Bruno' and p.canale='Walk-in'")).length) throw new Error('walk-in');
});

await step('Prenotazioni v2: capienza salvata, tavolo consigliato, conferma del cliente, storia dell’ospite', async () => {
  await A.pg.click('.tabbar [data-t="agenda"]'); await A.pg.waitForTimeout(600);
  await A.pg.click('#capE'); await A.pg.waitForTimeout(400); await A.pg.click('#cDur [data-v="150"]'); await A.pg.click('#cOk'); await A.pg.waitForTimeout(1200);
  const st = (await db("select settings from sala_moduli where module_id='prenotazioni'"))[0];
  if (!st || st.settings.durata !== 150 || !st.settings.capienza) throw new Error('impostazioni: ' + JSON.stringify(st));
  await A.pg.click('[data-g="' + (await db("select to_char(current_date + 1, 'YYYY-MM-DD') g"))[0].g + '"]'); await A.pg.waitForTimeout(500);
  await A.pg.click('#nuova'); await A.pg.waitForTimeout(500); await A.pg.fill('#pN', 'Galli'); await A.pg.click('[data-o="21:00"]'); await A.pg.waitForTimeout(200);
  await A.pg.click('#pOk'); await A.pg.waitForTimeout(1500);
  const g = (await db("select tavolo_id, durata from pr_prenotazioni where nome='Galli'"))[0];
  if (!g || !g.tavolo_id) throw new Error('tavolo consigliato non salvato: ' + JSON.stringify(g));
  await A.pg.click('#confB'); await A.pg.waitForTimeout(500); await A.pg.click('#sheet [data-cf]'); await A.pg.waitForTimeout(1200);
  if (!(await db('select 1 from pr_prenotazioni where confermata_il is not null')).length) throw new Error('conferma del cliente');
  await A.pg.keyboard.press('Escape'); await A.pg.waitForTimeout(300);
  await A.pg.click('.tabbar [data-t="ospiti"]'); await A.pg.waitForTimeout(600);
  await A.pg.click('.sp-ci2[data-o]:has-text("Laura Conti")'); await A.pg.waitForTimeout(1500);
  if (!(await A.pg.$('#oSt .pr-aff'))) throw new Error('storia dell’ospite');
  await A.pg.keyboard.press('Escape'); await A.pg.waitForTimeout(300);
});

await step('Prenotazioni v3: doppioni uniti e tavoli assegnati in un tocco, sul database vero', async () => {
  await db("insert into pr_ospiti(owner_id,nome,telefono,visite,spesa) values ($1,'Giulia Russo','+39 347 1010101',2,180),($1,'Russo Giulia','3471010101',1,95)", [CAPO]);
  await db("insert into pr_prenotazioni(owner_id,giorno,ora,nome,coperti,stato) values ($1,current_date+2,'20:00','Assegnami',2,'confermata')", [CAPO]);
  await A.pg.vai('/prenotazioni/'); await A.pg.click('.tabbar [data-t="ospiti"]'); await A.pg.waitForTimeout(800);
  if (!(await A.pg.$('[data-unp]'))) throw new Error('doppioni non proposti: ' + (await A.pg.textContent('#main')).slice(0, 300));
  await A.pg.click('[data-unp]'); await A.pg.waitForTimeout(400); await A.pg.click('#sheet [data-k="0"]'); await A.pg.waitForTimeout(1500);
  const r = await db("select visite, spesa from pr_ospiti where owner_id=$1 and nome ilike '%russo%'", [CAPO]);
  if (r.length !== 1 || r[0].visite !== 3) throw new Error('unione: ' + JSON.stringify(r));
  await A.pg.vai('/prenotazioni/');
  await A.pg.click('.pr-wd:nth-child(4)'); await A.pg.waitForTimeout(800);
  if (!(await A.pg.$('#assT'))) throw new Error('niente «Assegna»: ' + (await A.pg.textContent('#main')).slice(0, 400));
  await A.pg.click('#assT'); await A.pg.waitForTimeout(1500);
  const t = await db("select tavolo_id from pr_prenotazioni where owner_id=$1 and nome='Assegnami'", [CAPO]);
  if (!t[0].tavolo_id) throw new Error('tavolo non assegnato');
});

console.log('Cantina');
await step('Rottura, carico con costo, inventario, lista e sincronizzazione', async () => {
  await A.pg.vai('/cantina/');
  await A.pg.click('.ca-v:has-text("Fiorduva") [data-out]'); await A.pg.waitForTimeout(400); await A.pg.click('#uT [data-v="rottura"]'); await A.pg.click('#uOk'); await A.pg.waitForTimeout(1000);
  await A.pg.click('.ca-v:has-text("Barolo") [data-in]'); await A.pg.waitForTimeout(400); await A.pg.fill('#kC', '57'); await A.pg.click('#kQ [data-d="1"]'); await A.pg.click('#kOk'); await A.pg.waitForTimeout(1300);
  const v = await db("select nome, bottiglie, costo from ca_vini where nome in ('Furore Bianco Fiorduva','Barolo Bricco Boschis') order by nome");
  if (v[0].bottiglie !== 9 || +v[0].costo !== 57 || v[1].bottiglie !== 3) throw new Error(JSON.stringify(v));   // Barolo 2 + 7, Fiorduva 4 − 1
  await A.pg.click('.ca-v:has-text("Taurasi")'); await A.pg.waitForTimeout(400); await A.pg.click('#vInv'); await A.pg.waitForTimeout(400);
  await A.pg.click('#iB [data-d="-1"]'); await A.pg.click('#iOk'); await A.pg.waitForTimeout(1000);
  const inv = await db("select v.bottiglie, (select tipo from ca_movimenti m where m.vino_id=v.id order by at desc limit 1) t from ca_vini v where v.nome='Taurasi Radici'");
  if (inv[0].t !== 'inventario') throw new Error('inventario: ' + JSON.stringify(inv));
  if ((await db("select attivo from sv_carta where nome like 'Barolo%'"))[0].attivo !== true) throw new Error('Barolo non tornato ordinabile');
  await A.pg.click('#vImp'); await A.pg.waitForTimeout(400);
  await A.pg.fill('#iT', 'Bianchi:\nGreco di Tufo, Benito Ferrara 2022 — 48 — 6 bt'); await A.pg.dispatchEvent('#iT', 'input'); await A.pg.click('#iOk'); await A.pg.waitForTimeout(1600);
  const g = await db("select v.bottiglie, (select count(*) from sv_carta c where c.vino_id=v.id) c from ca_vini v where v.nome='Greco di Tufo'");
  if (!g.length || g[0].bottiglie !== 6 || g[0].c !== '1') throw new Error('import: ' + JSON.stringify(g));
  await shot(A.pg, 'r05-cantina');
});

await step('Cantina v3: ordine in arrivo caricato col costo nuovo, prezzo per tornare al ricarico', async () => {
  const f0 = (await db("select bottiglie, costo from ca_vini where owner_id=$1 and nome like 'Furore%'", [CAPO]))[0];
  await A.pg.vai('/cantina/');
  await A.pg.click('[data-ric]'); await A.pg.waitForTimeout(500);
  await A.pg.fill('.ca-ri:has-text("Furore") [data-rc]', '50'); await A.pg.click('#oOk'); await A.pg.waitForTimeout(1500);
  const f1 = (await db("select bottiglie, costo from ca_vini where owner_id=$1 and nome like 'Furore%'", [CAPO]))[0];
  const o = (await db("select stato from ca_ordini where owner_id=$1 order by created_at limit 1", [CAPO]))[0];
  if (f1.bottiglie - f0.bottiglie !== 6 || +f1.costo !== 50 || o.stato !== 'ricevuto') throw new Error('ordine: ' + JSON.stringify([f0, f1, o]));
  const st = await db("select nota from ca_movimenti where owner_id=$1 and tipo='costo' and costo_dopo=50", [CAPO]);
  if (!st.length || !/Ordine/.test(st[0].nota)) throw new Error('storia del costo: ' + JSON.stringify(st));
});

console.log('Briefing');
await step('Briefing salvato, esaurito fuori carta, checklist e dotazione', async () => {
  await A.pg.vai('/briefing/');
  await A.pg.click('#bS [data-v="cena"]'); await A.pg.waitForTimeout(1000);
  if (!/Allergie/.test(await A.pg.textContent('#main'))) throw new Error('prenotazioni nel briefing');
  await A.pg.click('[data-es]:has-text("Babà al rum")'); await A.pg.fill('#fO', 'Proporre il Fiorduva'); await A.pg.click('#bOk'); await A.pg.waitForTimeout(1300);
  if ((await db("select attivo from sv_carta where nome='Babà al rum'"))[0].attivo !== false) throw new Error('esaurito');
  await A.pg.click('.tabbar [data-t="checklist"]'); await A.pg.waitForTimeout(600);
  await A.pg.click('.br-c'); await A.pg.waitForTimeout(1000);
  if ((await db("select count(*) n from br_check_fatti"))[0].n !== '1') throw new Error('spunta');
  await A.pg.click('#cAdd'); await A.pg.waitForTimeout(500); await A.pg.fill('#vT', 'Controllo luci esterne'); await A.pg.fill('#vE', '19:00'); await A.pg.selectOption('#vR', 'commis'); await A.pg.click('#vOk'); await A.pg.waitForTimeout(1200);
  if (!(await db("select 1 from br_check_voci where voce='Controllo luci esterne' and entro='19:00' and ruolo='commis'")).length) throw new Error('voce nuova con orario e ruolo');
  await A.pg.click('.br-c.on'); await A.pg.waitForTimeout(500); await A.pg.fill('#nT', 'tutto acceso'); await A.pg.click('#nOk'); await A.pg.waitForTimeout(1200);
  if (!(await db("select 1 from br_check_fatti where nota='tutto acceso'")).length) throw new Error('nota sulla voce (policy di modifica)');
  await A.pg.click('.tabbar [data-t="dotazione"]'); await A.pg.waitForTimeout(600);
  await A.pg.click('.br-d:has-text("Tovaglioli") [data-d="-1"]'); await A.pg.waitForTimeout(1300);
  if ((await db("select quantita from br_dotazione where nome='Tovaglioli'"))[0].quantita !== 299) throw new Error('dotazione');
  if (!(await db("select 1 from br_dot_mov where motivo='conta' and delta=-1")).length) throw new Error('conta nella storia');
  await A.pg.click('.br-d:has-text("Calici acqua") [data-rot]'); await A.pg.waitForTimeout(500); await A.pg.click('#rOk'); await A.pg.waitForTimeout(1300);
  if (!(await db("select 1 from br_dot_mov where motivo='rottura' and delta=-1")).length) throw new Error('rottura');
});
await step('Briefing v3: diario del servizio e orari della squadra sul database vero', async () => {
  await A.pg.vai('/briefing/');
  await A.pg.fill('#dTx', 'Fornitore del pane in ritardo'); await A.pg.click('#dOk'); await A.pg.waitForTimeout(1200);
  const d = await db("select categoria, by_user from br_diario where owner_id=$1 and testo like 'Fornitore del pane%'", [CAPO]);
  if (d.length !== 1 || d[0].by_user !== CAPO) throw new Error('diario: ' + JSON.stringify(d));
  await A.pg.click('#orB'); await A.pg.waitForTimeout(400); await A.pg.fill('#sheet [data-oi]', '17:45'); await A.pg.click('#oOk'); await A.pg.waitForTimeout(1500);
  const o = await db("select orari from br_briefing where owner_id=$1 and giorno=current_date and orari <> '{}'::jsonb", [CAPO]);
  if (!o.length || !/17:45/.test(JSON.stringify(o[0].orari))) throw new Error('orari: ' + JSON.stringify(o));
});

console.log('Back end');
await step('Eventi scritti dal database: diario nella home, database aggiornato', async () => {
  const ev = await db("select tipo from sala_eventi where owner_id=$1", [CAPO]);
  const tipi = new Set(ev.map((e) => e.tipo));
  for (const t of ['aperto', 'marcia', 'conto', 'chiuso', 'nuova', 'arrivo', 'briefing']) if (!tipi.has(t)) throw new Error('manca l’evento ' + t + ' (ci sono: ' + [...tipi].join(', ') + ')');
  await A.pg.vai('/');
  const t = await A.pg.textContent('#main');
  if (!/Diario della sala/.test(t) || !/chiede il conto/.test(t)) throw new Error('diario: ' + t.slice(-300));
  if (/Il database va aggiornato/.test(t)) throw new Error('la salute segnala SQL mancanti');
  await shot(A.pg, 'r06-home', true);
});
await step('Giornata: la chiusura nell’app coincide con il database', async () => {
  await A.pg.vai('/servizio/#giornata', 2000);
  const inc = +(await db("select coalesce(sum(totale),0) s from sv_sedute where stato='chiuso'"))[0].s;
  const t = await A.pg.textContent('#main');
  if (!t.includes('€ ' + inc.toLocaleString('it-IT'))) throw new Error('incasso ' + inc + ' non mostrato: ' + t.slice(0, 200));
  if (!/Linguine alle vongole/.test(t) || !/Taurasi Radici/.test(t)) throw new Error('venduto');
  if (!/ancora aperti/.test(t)) throw new Error('tavoli ancora aperti');
});
await step('Servizio v2: comanda per posto, tavoli uniti, conto con sconto e mancia', async () => {
  const lib = await db("select t.id, t.num from sv_tavoli t join sv_zone z on z.id=t.zona_id where z.ordine = (select min(ordine) from sv_zone where owner_id=t.owner_id) and not t.da_riapparecchiare and not exists (select 1 from sv_sedute s where s.tavolo_id=t.id and s.stato<>'chiuso') and not exists (select 1 from pr_prenotazioni p where p.tavolo_id=t.id and p.giorno=public.sala_oggi() and p.stato='confermata') order by t.num limit 2");
  if (lib.length < 2) throw new Error('servono due tavoli liberi');
  const [X, Y] = lib;
  await A.pg.vai('/servizio/');
  await A.pg.click('.sp-t[data-t="' + X.id + '"]'); await A.pg.waitForTimeout(500); await A.pg.click('#oOk'); await A.pg.waitForTimeout(1200);
  await A.pg.click('#pPo [data-v="1"]'); await A.pg.click('.sp-it:has-text("Risotto")');
  await A.pg.click('#pPo [data-v="2"]'); await A.pg.click('.sp-it:has-text("Linguine")');
  await A.pg.click('#bSend'); await A.pg.waitForTimeout(1500);
  const pos = (await db("select r.posto from sv_righe r join sv_sedute s on s.id=r.seduta_id where s.tavolo_id=$1 and s.stato<>'chiuso' order by r.posto", [X.id])).map((x) => x.posto).join(',');
  if (pos !== '1,2') throw new Error('posti: ' + pos);
  await A.pg.keyboard.press('Escape'); await A.pg.waitForTimeout(400);
  await A.pg.click('.sp-t[data-t="' + Y.id + '"]'); await A.pg.waitForTimeout(500); await A.pg.click('#oOk'); await A.pg.waitForTimeout(1200);
  await A.pg.keyboard.press('Escape'); await A.pg.waitForTimeout(400);
  await A.pg.click('.sp-t[data-t="' + X.id + '"]'); await A.pg.waitForTimeout(600);
  await A.pg.click('#more'); await A.pg.waitForTimeout(300); await A.pg.click('#aUn'); await A.pg.waitForTimeout(300);
  await A.pg.click('[data-un="' + Y.id + '"]'); await A.pg.waitForTimeout(1500);
  const sx = (await db("select id, coperti from sv_sedute where tavolo_id=$1 and stato<>'chiuso'", [X.id]))[0], sy = await db("select 1 from sv_sedute where tavolo_id=$1 and stato<>'chiuso'", [Y.id]);
  if (!sx || sy.length) throw new Error('unisci: ' + JSON.stringify([sx, sy.length]));
  await A.pg.click('#conto'); await A.pg.waitForTimeout(1200); await A.pg.click('#chiudi'); await A.pg.waitForTimeout(400);
  await A.pg.click('#cSc [data-v="10"]'); await A.pg.fill('#cM', '5'); await A.pg.click('#cOk'); await A.pg.waitForTimeout(1500);
  const c = (await db('select stato, totale, sconto, mancia from sv_sedute where id=$1', [sx.id]))[0];
  if (c.stato !== 'chiuso' || +c.mancia !== 5 || !(+c.sconto > 0) || Math.abs(+c.totale + +c.sconto - 50) > .01) throw new Error('pagato: ' + JSON.stringify(c));
});
await step('Servizio v3: coperto da solo, omaggio e marcia annullata sul database vero', async () => {
  await db("insert into sv_carta(owner_id,nome,categoria,portata,prezzo,coperto) values ($1,'Coperto','Coperto',0,3,true)", [CAPO]);
  const X = (await db("select t.id, t.posti from sv_tavoli t join sv_zone z on z.id=t.zona_id where z.ordine = (select min(ordine) from sv_zone where owner_id=t.owner_id) and not t.da_riapparecchiare and not exists (select 1 from sv_sedute s where s.tavolo_id=t.id and s.stato<>'chiuso') and not exists (select 1 from pr_prenotazioni p where p.tavolo_id=t.id and p.giorno=current_date and p.stato='confermata') order by t.num limit 1"))[0];
  await A.pg.vai('/servizio/');
  await A.pg.click('.sp-t[data-t="' + X.id + '"]'); await A.pg.waitForTimeout(500); await A.pg.click('#oOk'); await A.pg.waitForTimeout(1200);
  const cp = await db("select r.qta, r.stato from sv_righe r join sv_sedute s on s.id=r.seduta_id where s.tavolo_id=$1 and s.stato<>'chiuso' and r.nome='Coperto'", [X.id]);
  if (cp.length !== 1 || cp[0].stato !== 'servito' || !(cp[0].qta > 0)) throw new Error('coperto: ' + JSON.stringify(cp));
  await A.pg.click('.sp-it:has-text("Risotto")'); await A.pg.click('#bSend'); await A.pg.waitForTimeout(1500);
  await A.pg.click('[data-mar="2"]'); await A.pg.waitForTimeout(1200);
  await A.pg.click('#toast [data-ta="0"]'); await A.pg.waitForTimeout(1500);
  const st = await db("select r.stato from sv_righe r join sv_sedute s on s.id=r.seduta_id where s.tavolo_id=$1 and s.stato<>'chiuso' and r.nome like 'Risotto%'", [X.id]);
  if (st[0].stato !== 'attesa') throw new Error('marcia non annullata: ' + st[0].stato);
  await A.pg.click('.sp-r:has-text("Risotto")'); await A.pg.waitForTimeout(400); await A.pg.click('[data-om="Cliente abituale"]'); await A.pg.waitForTimeout(1500);
  const om = await db("select r.omaggio from sv_righe r join sv_sedute s on s.id=r.seduta_id where s.tavolo_id=$1 and s.stato<>'chiuso' and r.nome like 'Risotto%'", [X.id]);
  if (om[0].omaggio !== 'Cliente abituale') throw new Error('omaggio: ' + JSON.stringify(om));
  await A.pg.click('#conto'); await A.pg.waitForTimeout(1500);
  const tot = (await db("select totale, coperti from sv_sedute where tavolo_id=$1 and stato<>'chiuso'", [X.id]))[0];
  if (+tot.totale !== 3 * tot.coperti) throw new Error('conto con omaggio: ' + JSON.stringify(tot));
  await db("delete from sv_carta where owner_id=$1 and coperto", [CAPO]);
  await A.pg.keyboard.press('Escape');
});

await step('Foglio di recap sul database vero: applicato e annullato', async () => {
  const pr = (await db("select id, nome from pr_prenotazioni where giorno=public.sala_oggi() and stato='confermata' and seduta_id is null order by ora limit 1"))[0];
  const dot = (await db('select id, nome, quantita from br_dotazione order by nome limit 1'))[0];
  const v0 = (await db("select id, bottiglie from ca_vini where nome ilike 'Falanghina%' limit 1"))[0];
  await A.ctx.route('**/api/assist', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ recap: { cassa: { incasso: 2100, coperti: 44 }, vini: [{ nome: 'Falanghina', bottiglie: 1, calici: 0 }], no_show: [pr.nome], rotture: [{ nome: dot.nome, qta: 1 }], prenotazioni: [], esauriti: [], venduto: [], note: [] }, ocr: 'INCASSO 2100' }) }));
  await A.pg.vai('/servizio/#giornata', 2000);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
  await A.pg.setInputFiles('#rcFile', [{ name: 'foglio.png', mimeType: 'image/png', buffer: png }]);
  await A.pg.waitForSelector('text=Controlla e conferma', { timeout: 10000 });
  await A.pg.click('#rcOk'); await A.pg.waitForTimeout(2000);
  const rc = (await db('select id, annullato_il, jsonb_array_length(effetti) n from sala_recap order by created_at desc limit 1'))[0];
  const st = (await db('select stato from pr_prenotazioni where id=$1', [pr.id]))[0].stato, q = (await db('select quantita from br_dotazione where id=$1', [dot.id]))[0].quantita, v1 = (await db('select bottiglie from ca_vini where id=$1', [v0.id]))[0].bottiglie;
  if (!rc || rc.n !== 3 || st !== 'no_show' || q !== dot.quantita - 1 || v1 !== v0.bottiglie - 1) throw new Error('applicato: ' + JSON.stringify({ rc, st, q, v1 }));
  if (!/Dal foglio/.test(await A.pg.textContent('#main'))) throw new Error('cassa del foglio non mostrata');
  await A.pg.click('[data-rcu]'); await A.pg.waitForTimeout(1500);
  const st2 = (await db('select stato from pr_prenotazioni where id=$1', [pr.id]))[0].stato, v2 = (await db('select bottiglie from ca_vini where id=$1', [v0.id]))[0].bottiglie;
  if (st2 !== 'confermata' || v2 !== v0.bottiglie || !(await db('select annullato_il from sala_recap where id=$1', [rc.id]))[0].annullato_il) throw new Error('annullato: ' + JSON.stringify({ st2, v2 }));
});
await step('Collegamento con la cucina: indirizzo creato nell’app, /api/riepilogo risponde', async () => {
  await A.pg.vai('/#sala');
  await A.pg.fill('#kitNome', 'Chef’s Organizer'); await A.pg.click('#kitNew'); await A.pg.waitForTimeout(1000);
  const m = (await A.pg.textContent('#kitMsg')).match(/k=(sp_[0-9a-f]{64})/); if (!m) throw new Error('indirizzo non mostrato');
  process.env.SUPABASE_URL = 'http://127.0.0.1:' + srv.porta; process.env.SUPABASE_ANON_KEY = 'anon';
  const { createRequire } = await import('node:module'); const api = createRequire(import.meta.url)('../api/riepilogo.js');
  const chiama = (query, headers = {}) => new Promise((ok) => { const res = { h: {}, setHeader(k, v) { this.h[k] = v; }, status(c) { this.c = c; return this; }, json(b) { ok({ c: this.c, b }); }, send(b) { ok({ c: this.c, b }); }, end() { ok({ c: this.c }); } }; api({ method: 'GET', query, headers }, res); });
  const r = await chiama({ k: m[1] });
  const inc = +(await db("select coalesce(sum(totale),0) s from sv_sedute where stato='chiuso'"))[0].s;
  if (r.c !== 200 || +r.b.totale.incasso !== inc || r.b.locale !== 'Un Piano nel Cielo') throw new Error('json: ' + JSON.stringify(r).slice(0, 200));
  const tx = await chiama({ formato: 'testo' }, { 'x-sala-chiave': m[1] });
  if (tx.c !== 200 || !/CHIUSURA Un Piano nel Cielo/.test(tx.b)) throw new Error('testo: ' + JSON.stringify(tx).slice(0, 200));
  const no = await chiama({ k: 'sp_' + '0'.repeat(64) }); if (no.c !== 401) throw new Error('chiave sbagliata: ' + no.c);
  if ((await db("select usi from sala_chiavi"))[0].usi !== 2) throw new Error('usi non contati');
  await A.pg.click('[data-rev]'); await A.pg.waitForTimeout(1000);
  const rv = await chiama({ k: m[1] }); if (rv.c !== 401) throw new Error('revocata ma ancora valida');
});
console.log('Bar e Ospitalità');
await step('Moduli: accendo Bar e Ospitalità', async () => {
  await A.pg.vai('/#moduli');
  for (const m of ['bar', 'ospitalita']) { await A.pg.$eval('[data-m="' + m + '"]', (x) => { x.checked = true; x.dispatchEvent(new Event('change', { bubbles: true })); }); await A.pg.waitForTimeout(900); }
  const r = await db("select module_id from sala_moduli where enabled and module_id in ('bar','ospitalita') order by 1");
  if (r.length !== 2) throw new Error('moduli: ' + JSON.stringify(r));
});
await step('Bar: livello a decimi, drink nuovo nella carta, la comanda scarica dosi e pezzi', async () => {
  await A.pg.vai('/bar/');
  await A.pg.click('.ba-v:has-text("Gin Mare") .ca-ci'); await A.pg.waitForTimeout(500);
  await A.pg.click('#sheet [data-lv="3"]'); await A.pg.waitForTimeout(1300);
  const gm = (await db("select piene, aperta from ba_bottiglie where nome='Gin Mare'"))[0];
  if (+gm.aperta !== 0.3 || gm.piene !== 3) throw new Error('livello: ' + JSON.stringify(gm));
  await A.pg.click('.tabbar [data-t="drink"]'); await A.pg.waitForTimeout(500);
  await A.pg.click('#dAdd'); await A.pg.waitForTimeout(400); await A.pg.fill('#dN', 'Mare Tonic'); await A.pg.fill('#dP', '15');
  await A.pg.selectOption('#dIng [data-ib="0"]', { label: 'Gin Mare' }); await A.pg.click('#dIAdd'); await A.pg.selectOption('#dIng [data-ib="1"]', { label: 'Tonica Fever-Tree' });
  await A.pg.click('#dOk'); await A.pg.waitForTimeout(1500);
  const d = (await db("select d.ingredienti, c.prezzo, c.portata from ba_drink d join sv_carta c on c.bar_drink_id=d.id where d.nome='Mare Tonic'"))[0];
  if (!d || d.ingredienti.length !== 2 || +d.prezzo !== 15 || d.portata !== 0) throw new Error('drink nella carta: ' + JSON.stringify(d));
  const t0 = (await db("select piene from ba_bottiglie where nome='Tonica Fever-Tree'"))[0].piene;
  await A.pg.vai('/servizio/');
  await A.pg.click('.sp-t:has-text("D6")'); await A.pg.waitForTimeout(500); await A.pg.fill('#oN', 'Ospite camera'); await A.pg.click('#oOk'); await A.pg.waitForTimeout(1300);
  await A.pg.click('.sp-it:has-text("Mare Tonic")'); await A.pg.click('.sp-it:has-text("Mare Tonic")'); await A.pg.click('#bSend'); await A.pg.waitForTimeout(1500);
  const b = (await db("select (select piene+aperta from ba_bottiglie where nome='Gin Mare') g, (select piene from ba_bottiglie where nome='Tonica Fever-Tree') t"))[0];
  if (Math.abs(+b.g - (3.3 - 10 / 70)) > 0.002 || b.t !== t0 - 2) throw new Error('scarico: ' + JSON.stringify(b));
});
await step('Servizio: il conto del tavolo in camera 106, pensione completa: pagano solo le bevande', async () => {
  await A.pg.click('#more'); await A.pg.waitForTimeout(400); await A.pg.click('#aCh'); await A.pg.waitForTimeout(500);
  await A.pg.click('#cCam'); await A.pg.waitForTimeout(1200);
  await A.pg.click('#sheet [data-so]:has-text("Marco Rossi")'); await A.pg.waitForTimeout(300);
  if (!(await A.pg.$('.sp-incl .pill.on'))) throw new Error('pasto incluso non proposto');
  await A.pg.click('#kOk'); await A.pg.waitForTimeout(1500);
  const a = await db("select importo, incluso from os_addebiti a join os_soggiorni s on s.id=a.soggiorno_id where s.nome='Marco Rossi' and a.descrizione like '%tavolo D6%' and not a.demo order by incluso");
  const se = (await db("select stato, camera from sv_sedute where tavolo_num='D6' order by aperta_il desc limit 1"))[0];
  if (a.length !== 1 || +a[0].importo !== 30 || a[0].incluso || se.stato !== 'chiuso' || se.camera !== '106') throw new Error('in camera: ' + JSON.stringify([a, se]));
  await shot(A.pg, 'r10-in-camera');
});
await step('Ospitalità: check-in, room dining incluso, soggiorno nuovo con la scheda ospite, partenza', async () => {
  await A.pg.vai('/ospitalita/');
  await A.pg.click('.os-arr:has-text("Laura Conti") [data-act="in"]'); await A.pg.waitForTimeout(1300);
  if ((await db("select stato from os_soggiorni where nome='Laura Conti'"))[0].stato !== 'arrivato') throw new Error('check-in');
  await A.pg.click('#oAdd'); await A.pg.waitForTimeout(500);
  const tid = (await db("select id from os_soggiorni where nome='Mr. & Mrs. Taylor'"))[0].id;
  await A.pg.selectOption('#oS', tid); await A.pg.waitForTimeout(300);
  if (!(await A.pg.$('.os-incp .pill.on'))) throw new Error('colazione in camera non proposta');
  await A.pg.click('.os-pi:has-text("Caffè") [data-p]'); await A.pg.click('#oOk'); await A.pg.waitForTimeout(1500);
  const o = (await db("select incluso, camera, totale from os_ordini where soggiorno_id=$1 and not demo", [tid]))[0];
  const ai = await db("select 1 from os_addebiti where soggiorno_id=$1 and incluso and descrizione like 'Room dining%' and not demo", [tid]);
  if (!o || !o.incluso || o.camera !== '301' || !ai.length) throw new Error('room dining: ' + JSON.stringify(o));
  await A.pg.click('.tabbar [data-t="oggi"]'); await A.pg.waitForTimeout(400);
  await A.pg.click('#sAdd'); await A.pg.waitForTimeout(500); await A.pg.fill('#sN', 'Paola Neri'); await A.pg.fill('#sT', '+39 345 000 9999'); await A.pg.click('#sheet [data-al="uova"]');
  await A.pg.click('#sOk'); await A.pg.waitForTimeout(1500);
  const pn = (await db("select s.stato, o.tag, o.allergie from os_soggiorni s join pr_ospiti o on o.id=s.ospite_id where s.nome='Paola Neri'"))[0];
  if (!pn || !pn.tag.includes('hotel') || pn.allergie[0] !== 'uova') throw new Error('soggiorno e scheda ospite: ' + JSON.stringify(pn));
  await A.pg.click('.os-par [data-act="out"]'); await A.pg.waitForTimeout(500); await A.pg.click('#pOk'); await A.pg.waitForTimeout(1500);
  if ((await db("select stato from os_camere where num='202'"))[0].stato !== 'da_rifare') throw new Error('partenza');
  await shot(A.pg, 'r11-ospitalita', true);
});
if (A.errs.length) ko('errori nella pagina del titolare: ' + A.errs.slice(0, 3).join(' | ')); else ok('Nessun errore nelle pagine del titolare');

await step('Bar v3: drink proposto nel briefing e visto dal Briefing, sul database vero', async () => {
  await A.pg.vai('/bar/'); await A.pg.click('.tabbar [data-t="drink"]'); await A.pg.waitForTimeout(600);
  if (!(await A.pg.$('.ba-d:has-text("Negroni")'))) throw new Error('niente Negroni: ' + (await A.pg.textContent('#main')).slice(0, 300));
  await A.pg.click('.ba-d:has-text("Negroni")'); await A.pg.waitForTimeout(500);
  if (!(await A.pg.$('#dPr'))) throw new Error('niente «Proponilo»: ' + (await A.pg.textContent('#sheet')).slice(0, 300) + ' mods=' + await A.pg.evaluate(() => JSON.stringify(Object.keys(localStorage).filter((k) => /mods/.test(k)).map((k) => localStorage.getItem(k)))));
  await A.pg.click('#dPr'); await A.pg.waitForTimeout(1500);
  const r = await db("select count(*)::int n from br_briefing b join ba_drink d on d.id = any(b.drink) where b.owner_id=$1 and d.nome='Negroni'", [CAPO]);
  if (r[0].n !== 1) throw new Error('drink non proposto');
  await A.pg.vai('/briefing/'); await A.pg.waitForTimeout(800);
  if (await A.pg.$('#bS [data-v="' + (new Date().getHours() < 16 ? 'pranzo' : 'cena') + '"]:not(.on)')) { await A.pg.click('#bS [data-v="' + (new Date().getHours() < 16 ? 'pranzo' : 'cena') + '"]'); await A.pg.waitForTimeout(800); }
  if (!/Negroni/.test(await A.pg.textContent('.br-sp'))) throw new Error('il briefing non lo vede');
});

await step('Ospitalità v2: richiesta, late check-out e minibar sul database vero', async () => {
  await A.pg.vai('/ospitalita/'); await A.pg.waitForTimeout(800);
  await A.pg.click('#rAdd'); await A.pg.waitForTimeout(400); await A.pg.click('#rT [data-v="guasto"]'); await A.pg.fill('#rX', 'Il phon non si accende'); await A.pg.click('#rOk'); await A.pg.waitForTimeout(1500);
  const r = await db("select tipo, created_by from os_richieste where owner_id=$1 and testo like 'Il phon%'", [CAPO]);
  if (r.length !== 1 || r[0].tipo !== 'guasto' || r[0].created_by !== CAPO) throw new Error('richiesta: ' + JSON.stringify(r));
  const s = (await db("select id, nome from os_soggiorni where owner_id=$1 and stato='arrivato' order by nome limit 1", [CAPO]))[0];
  if (!(await A.pg.$('.os-card[data-s="' + s.id + '"]'))) throw new Error('card di ' + s.nome + ' assente');
  await A.pg.click('.os-card[data-s="' + s.id + '"] .os-n'); await A.pg.waitForTimeout(800);
  if (!(await A.pg.$('[data-lc="12:00"]'))) throw new Error('niente late check-out: ' + (await A.pg.textContent('#sheet')).slice(0, 200));
  await A.pg.click('[data-lc="12:00"]'); await A.pg.waitForTimeout(1200);
  await A.pg.click('#zMb'); await A.pg.waitForTimeout(400); await A.pg.click('#mb1 [data-d="1"]'); await A.pg.click('#mbOk'); await A.pg.waitForTimeout(1500);
  const x = await db("select (select late_checkout from os_soggiorni where id=$1) lc, (select count(*)::int from os_addebiti where soggiorno_id=$1 and fonte='minibar') mb", [s.id]);
  if (x[0].lc !== '12:00' || x[0].mb < 1) throw new Error('late o minibar: ' + JSON.stringify(x));
});

console.log('Commis (invitato)');
const C = await contesto(COMMIS, 'commis@x.it', 'Marco Rossi');
await step('Link d’invito: entra nella sala del titolare', async () => {
  await C.pg.vai('/?join=' + CAPO, 2200);
  const t = await C.pg.textContent('#app');
  if (!/Un Piano nel Cielo/.test(t) || !/Commis di sala/.test(t)) throw new Error('home commis: ' + t.slice(0, 200));
  if ((await db("select status from brigata where email='commis@x.it'"))[0].status !== 'active') throw new Error('invito non attivato');
  if (await C.pg.$('.tab[data-r="brigata"]')) throw new Error('il commis vede la gestione della brigata');
});
await step('Il commis serve: apre un tavolo e manda la comanda, senza poter disegnare', async () => {
  await C.pg.vai('/servizio/');
  if (await C.pg.$('#editBtn')) throw new Error('il commis vede «Disegna»');
  await C.pg.click('.sp-zones [data-z]:nth-child(2)'); await C.pg.waitForTimeout(400);
  await C.pg.click('.sp-t:has-text("D13")'); await C.pg.waitForTimeout(500); await C.pg.click('#oOk'); await C.pg.waitForTimeout(1300);
  await C.pg.click('.sp-it:has-text("Caffè")'); await C.pg.click('#bSend'); await C.pg.waitForTimeout(1300);
  const r = await db("select r.created_by, s.aperta_da from sv_righe r join sv_sedute s on s.id=r.seduta_id where s.tavolo_num='D13' and r.nome='Caffè'");
  if (!r.length || r[0].created_by !== COMMIS || r[0].aperta_da !== COMMIS) throw new Error('comanda del commis: ' + JSON.stringify(r));
  await C.pg.keyboard.press('Escape'); await C.pg.waitForTimeout(400);
  await C.pg.click('.tabbar [data-t="carta"]'); await C.pg.waitForTimeout(500);
  if (await C.pg.$('#cAdd')) throw new Error('il commis modifica la carta');
});
await step('Il commis legge il briefing e segna «letto»', async () => {
  await C.pg.vai('/briefing/'); await C.pg.click('#bS [data-v="cena"]'); await C.pg.waitForTimeout(1000);
  if (await C.pg.$('#bOk')) throw new Error('il commis scrive il briefing');
  await C.pg.click('#bRead'); await C.pg.waitForTimeout(1000);
  if (!(await db("select 1 from br_briefing where $1 = any(letto_da) and servizio='cena'", [COMMIS])).length) throw new Error('letto');
});
await step('Il database respinge il commis anche fuori dall’app', async () => {
  // le stesse chiamate che farebbe qualcuno dal telefono, senza passare dall'interfaccia
  const tok = sessione(COMMIS, 'commis@x.it', 'Marco Rossi').access_token;
  const call = (m, path, body) => srv.gestisci({ method: m, url: '/rest/v1/' + path, headers: { authorization: 'Bearer ' + tok, prefer: 'return=representation' } }, body);
  const a = await call('PATCH', 'sv_carta?nome=eq.Caffè', { prezzo: 0 });
  if (a.st < 400 && a.body.length) throw new Error('ha cambiato il prezzo');
  const b = await call('POST', 'rpc/ca_muovi', { p_vino: (await db("select id from ca_vini limit 1"))[0].id, p_tipo: 'carico', p_bottiglie: 50 });
  if (b.st < 400) throw new Error('ha caricato la cantina');
  const c = await call('POST', 'rpc/sala_demo_togli', { p_owner: CAPO });
  if (c.st < 400) throw new Error('ha tolto la demo');
});
if (C.errs.length) ko('errori nella pagina del commis: ' + C.errs.slice(0, 3).join(' | ')); else ok('Nessun errore nelle pagine del commis');

await browser.close(); await srv.chiudi();
sh(`psql -q -d postgres -c "drop database ${DBN}"`);
console.log(fails ? '\n' + fails + ' prove fallite' : '\nTutto a posto: ogni azione è arrivata nel database con i permessi giusti.');
process.exit(fails ? 1 : 0);
