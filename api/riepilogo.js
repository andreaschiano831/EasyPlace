// /api/riepilogo?k=<chiave>&giorno=AAAA-MM-GG[&formato=testo]
// La chiusura di una giornata di servizio per chi ha l'indirizzo creato in Sala Pro (home › Locale › Collegamento
// con la cucina): Chef's Organizer, il commercialista, un foglio di calcolo. Solo lettura, nessun accesso all'app.
// La chiave può arrivare anche nell'intestazione «X-Sala-Chiave». Il database la controlla (supabase/giornata.sql):
// qui c'è solo la chiave pubblica «anon», mai quella di servizio.
const SB_URL = () => String(process.env.SUPABASE_URL || '').trim().replace(/\/(rest|auth|storage)\/v1.*$/i, '').replace(/\/+$/, '');
const SB_KEY = () => String(process.env.SUPABASE_ANON_KEY || '').trim();

function eur(n) { return '€ ' + (Math.round((+n || 0) * 100) / 100).toLocaleString('it-IT', { minimumFractionDigits: 0, maximumFractionDigits: 2 }); }
function testo(d) {
  const t = d.totale || {}, pr = d.prenotazioni;
  let x = 'CHIUSURA ' + (d.locale || 'Sala Pro') + ' — ' + d.giorno + '\n';
  x += 'Incasso ' + eur(t.incasso) + ' · ' + (t.coperti || 0) + ' coperti · ' + (t.tavoli || 0) + ' tavoli\n';
  (d.servizi || []).forEach((s) => { x += (s.servizio === 'pranzo' ? 'Pranzo' : 'Cena') + ': ' + eur(s.incasso) + ', ' + s.coperti + ' coperti\n'; });
  if (pr) x += 'Prenotazioni: ' + pr.arrivate + '/' + pr.totale + ' arrivate, ' + pr.walk_in + ' walk-in, ' + pr.no_show + ' no show\n';
  if ((d.venduto || []).length) x += '\nVenduto\n' + d.venduto.map((v) => v.qta + '× ' + v.nome).join('\n') + '\n';
  return x;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'X-Sala-Chiave, Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ errore: 'Solo lettura (GET)' });
  const url = SB_URL(), key = SB_KEY();
  if (!url || !key) return res.status(503).json({ errore: 'SUPABASE_URL / SUPABASE_ANON_KEY non configurate su Vercel' });
  const q = req.query || {};
  const chiave = String(req.headers['x-sala-chiave'] || q.k || '').trim();
  const giorno = q.giorno && /^\d{4}-\d{2}-\d{2}$/.test(q.giorno) ? q.giorno : null;
  if (!/^sp_[0-9a-f]{64}$/.test(chiave)) return res.status(401).json({ errore: 'Chiave mancante o non valida' });
  try {
    const r = await fetch(url + '/rest/v1/rpc/sala_chiusura_chiave', { method: 'POST', headers: Object.assign({ apikey: key, 'Content-Type': 'application/json' }, /^sb_/.test(key) ? {} : { Authorization: 'Bearer ' + key }), body: JSON.stringify({ p_chiave: chiave, p_giorno: giorno }) });
    const d = await r.json().catch(() => null);
    if (!r.ok) {
      const m = (d && d.message) || 'Errore ' + r.status;
      return res.status(/Chiave non valida/.test(m) ? 401 : 502).json({ errore: /Chiave non valida/.test(m) ? 'Chiave non valida o revocata' : m });
    }
    if (q.formato === 'testo') { res.setHeader('Content-Type', 'text/plain; charset=utf-8'); return res.status(200).send(testo(d)); }
    return res.status(200).json(Object.assign({ fonte: 'Sala Pro', versione: 1 }, d));
  } catch (e) {
    return res.status(502).json({ errore: 'Database non raggiungibile: ' + String((e && e.message) || e).slice(0, 160) });
  }
};
