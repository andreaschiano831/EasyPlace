// Un piccolo PostgREST per le prove: stessa forma delle chiamate REST di Supabase (/rest/v1/…),
// sul database Postgres vero, con il ruolo «authenticated» e i claim del JWT per ogni richiesta.
// Così valgono davvero le regole RLS, i vincoli e le funzioni dei file SQL.
//   import { avvia } from './pgrest.mjs'; const srv = await avvia({ database: 'sala_reale' }); … srv.chiudi()
// Gestisce ciò che usa l'app: select/filtri eq·neq·in·is·gt·gte·lt·lte, order, limit, POST (anche array, on_conflict,
// resolution=merge|ignore-duplicates), PATCH, DELETE, Prefer return=representation|minimal, rpc con parametri per nome.
import pg from 'pg';
import http from 'node:http';

const ID = /^[a-z_][a-z0-9_]*$/;
const q = (s) => { if (!ID.test(s)) throw Object.assign(new Error('nome non valido: ' + s), { status: 400 }); return '"' + s + '"'; };

export async function avvia(opt = {}) {
  const pool = new pg.Pool({ database: opt.database, user: opt.user || process.env.PGUSER || 'root', host: opt.host || process.env.PGHOST || '/var/run/postgresql', max: 6 });
  const tipi = new Map();      // colonne di ogni tabella: nome → tipo
  const funz = new Map();      // funzioni: nome → [{ args: [{nome, tipo}], setof, scalare }]
  async function schema() {
    tipi.clear(); funz.clear();
    const c = await pool.query(`select table_name t, column_name c, udt_name u, data_type d from information_schema.columns where table_schema='public'`);
    c.rows.forEach((r) => { if (!tipi.has(r.t)) tipi.set(r.t, {}); tipi.get(r.t)[r.c] = r.d === 'ARRAY' ? r.u.replace(/^_/, '') + '[]' : r.u; });
    const f = await pool.query(`select p.proname n, p.proretset s, t.typtype tt, coalesce(p.proargnames,'{}') an, p.proargtypes::regtype[]::text[] at, p.pronargs na, p.proargmodes m
      from pg_proc p join pg_namespace s on s.oid=p.pronamespace join pg_type t on t.oid=p.prorettype where s.nspname='public'`);
    f.rows.forEach((r) => { const args = (r.at || []).map((t, i) => ({ nome: r.an[i], tipo: t })); (funz.get(r.n) || funz.set(r.n, []).get(r.n)).push({ args, setof: r.s, composto: r.tt === 'c', tabella: !!(r.m && r.m.includes('t')) }); });
  }
  await schema();

  function claims(req) {
    const a = req.headers.authorization || ''; const tok = a.replace(/^Bearer\s+/i, '');
    try { const p = JSON.parse(Buffer.from(tok.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString()); if (p.sub) return p; } catch (e) {}
    return null;
  }
  function cast(col, t) { return t ? '::' + (t.endsWith('[]') ? t : t) : ''; }
  function filtri(tab, sp, vals) {
    const w = [];
    for (const [k, v] of sp) {
      if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k)) continue;
      const m = v.match(/^(not\.)?(eq|neq|gt|gte|lt|lte|in|is|like|ilike)\.(.*)$/s); if (!m) continue;
      const col = q(k), t = (tipi.get(tab) || {})[k], neg = m[1] ? 'not ' : '';
      if (m[2] === 'is') { w.push(neg + col + ' is ' + ({ null: 'null', true: 'true', false: 'false' }[m[3]] || 'null')); continue; }
      if (m[2] === 'in') { const l = m[3].replace(/^\(|\)$/g, '').split(',').filter(Boolean); vals.push(l); w.push(neg + col + ' = any($' + vals.length + '::' + (t || 'text') + '[])'); continue; }
      const op = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', like: 'like', ilike: 'ilike' }[m[2]];
      vals.push(m[2].endsWith('like') ? m[3].replace(/\*/g, '%') : m[3]); w.push(neg + col + ' ' + op + ' $' + vals.length + cast(k, t));
    }
    return w.length ? ' where ' + w.join(' and ') : '';
  }
  function ordine(sp) {
    const o = sp.get('order'); if (!o) return '';
    return ' order by ' + o.split(',').map((x) => { const p = x.split('.'); return q(p[0]) + (p.includes('desc') ? ' desc' : ' asc') + (p.includes('nullsfirst') ? ' nulls first' : p.includes('nullslast') ? ' nulls last' : ''); }).join(', ');
  }
  function colonne(sp) { const s = sp.get('select'); return !s || s === '*' ? '*' : s.split(',').map((c) => q(c.trim())).join(', '); }
  function val(v, t) { if (v === null || v === undefined) return null; if (t === 'jsonb' || t === 'json') return JSON.stringify(v); if (Array.isArray(v)) return v; if (typeof v === 'object') return JSON.stringify(v); return v; }
  function errore(e) {
    const c = e.code, m = e.message;
    const st = e.status || (c === '23505' ? 409 : c === '42501' ? 403 : c === '42P01' || c === '42883' ? 404 : c === 'PGRST202' ? 404 : /row-level security/.test(m) ? 403 : 400);
    return { st, body: { code: c, message: m, details: e.detail || null, hint: e.hint || null } };
  }

  async function gestisci(req, body) {
    const u = new URL(req.url, 'http://x'), path = u.pathname.replace(/^\/rest\/v1\//, ''), sp = u.searchParams, m = req.method;
    const prefer = req.headers.prefer || '', rep = /return=representation/.test(prefer);
    const cl = claims(req); const ruolo = cl ? 'authenticated' : 'anon';
    const cli = await pool.connect();
    try {
      await cli.query('begin');
      await cli.query("select set_config('role', $1, true), set_config('request.jwt.claims', $2, true), set_config('request.jwt.claim.sub', $3, true)", [ruolo, JSON.stringify(cl || {}), cl ? cl.sub : '']);
      let out, st = 200;
      if (path.startsWith('rpc/')) {
        const fn = path.slice(4); const cand = (funz.get(fn) || []); const b = body || {};
        const f = cand.find((x) => x.args.filter((a) => a.nome).every((a) => a.nome in b || true) && Object.keys(b).every((k) => x.args.some((a) => a.nome === k))) || cand[0];
        if (!f) throw Object.assign(new Error('Could not find the function public.' + fn + ' in the schema cache'), { code: 'PGRST202', status: 404 });
        const vals = [], parti = [];
        Object.keys(b).forEach((k) => { const a = f.args.find((x) => x.nome === k); vals.push(val(b[k], a.tipo)); parti.push(q(k) + ' => $' + vals.length + '::' + a.tipo); });
        const call = 'public.' + q(fn) + '(' + parti.join(', ') + ')';
        if (f.setof || f.tabella) { const r = await cli.query('select * from ' + call + ' x', vals); out = f.composto || f.tabella || r.fields.length > 1 ? r.rows : r.rows.map((x) => Object.values(x)[0]); }
        else if (f.composto) { const r = await cli.query('select * from ' + call + ' x', vals); out = r.rows[0] && Object.values(r.rows[0]).some((v) => v !== null) ? r.rows[0] : null; }
        else { const r = await cli.query('select ' + call + ' as v', vals); out = r.rows[0].v; }
      } else {
        const tab = path; if (!tipi.has(tab)) throw Object.assign(new Error('relation "public.' + tab + '" does not exist'), { code: '42P01' });
        const T = tipi.get(tab), vals = [];
        if (m === 'GET') {
          const r = await cli.query('select ' + colonne(sp) + ' from public.' + q(tab) + filtri(tab, sp, vals) + ordine(sp) + (sp.get('limit') ? ' limit ' + (+sp.get('limit')) : ''), vals);
          out = r.rows;
        } else if (m === 'POST') {
          const rows = Array.isArray(body) ? body : [body]; out = [];
          const oc = sp.get('on_conflict'), merge = /resolution=merge-duplicates/.test(prefer), ign = /resolution=ignore-duplicates/.test(prefer);
          for (const r of rows) {
            const ks = Object.keys(r), v2 = ks.map((k) => val(r[k], T[k]));
            let sql = 'insert into public.' + q(tab) + '(' + ks.map(q).join(', ') + ') values (' + ks.map((k, i) => '$' + (i + 1) + '::' + (T[k] || 'text')).join(', ') + ')';
            if (oc && (merge || ign)) { const cs = oc.split(','); sql += ' on conflict (' + cs.map(q).join(', ') + ') ' + (ign ? 'do nothing' : 'do update set ' + (ks.filter((k) => !cs.includes(k)).map((k) => q(k) + ' = excluded.' + q(k)).join(', ') || cs.map((k) => q(k) + ' = excluded.' + q(k)).join(', '))); }
            const x = await cli.query(sql + ' returning *', v2); out.push(...x.rows);
          }
          st = 201;
        } else if (m === 'PATCH') {
          const ks = Object.keys(body || {}); ks.forEach((k) => vals.push(val(body[k], T[k])));
          const set = ks.map((k, i) => q(k) + ' = $' + (i + 1) + '::' + (T[k] || 'text')).join(', ');
          const r = await cli.query('update public.' + q(tab) + ' set ' + set + filtri(tab, sp, vals) + ' returning *', vals); out = r.rows;
        } else if (m === 'DELETE') {
          const r = await cli.query('delete from public.' + q(tab) + filtri(tab, sp, vals) + ' returning *', vals); out = r.rows; st = rep ? 200 : 204;
        }
        if (m !== 'GET' && !rep) { st = st === 201 ? 201 : 204; out = undefined; }
      }
      await cli.query('commit');
      return { st, body: out };
    } catch (e) { await cli.query('rollback').catch(() => {}); const x = errore(e); return { st: x.st, body: x.body }; }
    finally { cli.release(); }
  }

  const log = [];
  const srv = http.createServer((req, res) => {
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', async () => {
      let body = null; try { body = b ? JSON.parse(b) : null; } catch (e) {}
      const r = await gestisci(req, body);
      log.push(req.method + ' ' + req.url.replace(/\?.*/, '') + ' ' + r.st + (r.st >= 400 ? ' ' + (r.body && r.body.message) : ''));
      res.writeHead(r.st, { 'Content-Type': 'application/json' }); res.end(r.body === undefined ? '' : JSON.stringify(r.body));
    });
  });
  await new Promise((ok) => srv.listen(opt.port || 0, '127.0.0.1', ok));
  return { porta: srv.address().port, log, schema, pool, gestisci, chiudi: async () => { srv.close(); await pool.end(); } };
}
