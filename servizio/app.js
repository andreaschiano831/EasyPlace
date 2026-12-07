/* ═══════════════════════════════════════════════════════════════════
   SALA PRO — modulo SERVIZIO E TAVOLI
   Stessa impostazione dei moduli di Chef's Organizer: core comune (sessione, sala, ruoli, temi),
   veste «Maison», barra in basso, fogli che salgono dal fondo, tempo reale tra i telefoni.

   Sala      mappa dei tavoli per ambiente, colori dello stato, tocco → tavolo
   Comande   i tavoli aperti in ordine di urgenza: da comandare, da marciare, conti
   Carta     piatti, vini e bevande per le comande (portata, prezzo, allergeni)

   Core: sessione 'wl_auth', sala 'wl_ws:<utente>', ruoli wl_* nel database.
   Database: servizio/supabase/schema.sql (sv_stato, sv_apri, sv_marcia, sv_servito, sv_conto…).
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var C = window.WL_CONFIG || {};
  var MOD = 'servizio';
  var ROLES = { owner: 'Titolare', admin: 'Admin', maitre: 'Maître', sommelier: 'Sommelier', chef_de_rang: 'Chef de rang', demi_chef_de_rang: 'Demi chef de rang', commis: 'Commis di sala', barman: 'Barman', hostess: 'Accoglienza', staff: 'Staff' };
  var app = document.getElementById('app');

  /* ══════════════ UTILITÀ ══════════════ */
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function lsGet(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function uuid() { try { return crypto.randomUUID(); } catch (e) { return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, function () { return (Math.random() * 16 | 0).toString(16); }); } }
  function eur(n) { n = +n || 0; return '€ ' + n.toLocaleString('it-IT', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
  function num(v) { var n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : null; }
  function mins(iso) { return iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000)) : 0; }
  function dur(iso) { var m = mins(iso); return m < 60 ? m + '′' : Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0'); }
  function hhmm(iso) { var d = new Date(iso); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function q(r, s) { return r.querySelector(s); }
  function qa(r, s) { return Array.prototype.slice.call(r.querySelectorAll(s)); }
  function vib(n) { try { navigator.vibrate && navigator.vibrate(n || 8); } catch (e) {} }
  function serviceName() {
    var d = new Date(), m = d.getHours() * 60 + d.getMinutes();
    if (m < 5 * 60) return 'Fuori servizio';
    if (m < 11 * 60 + 45) return 'Mise en place';
    if (m < 15 * 60 + 30) return 'Servizio di pranzo';
    if (m < 19 * 60) return 'Mise en place della sera';
    return 'Servizio di cena';
  }

  function I(d, w) { return '<svg viewBox="0 0 24 24" width="' + (w || 22) + '" height="' + (w || 22) + '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; }
  var IC = {
    moduli: I('<rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/>'),
    sala: I('<circle cx="8" cy="8" r="3.2"/><circle cx="17" cy="8" r="2.4"/><rect x="5" y="14.5" width="14" height="5" rx="1.6"/>'),
    comande: I('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>'),
    carta: I('<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/><path d="M9 8h6"/>'),
    giornata: I('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'), share: I('<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 13v7h14v-7"/>', 18), down: I('<path d="M12 4v12M7 11l5 5 5-5"/><path d="M5 20h14"/>', 18),
    plus: I('<path d="M12 5v14M5 12h14"/>', 18), minus: I('<path d="M5 12h14"/>', 18), close: I('<path d="M6 6l12 12M18 6L6 18"/>', 18),
    sync: I('<path d="M20 11a8 8 0 0 0-14.6-4.4L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.6 4.4L20 16"/><path d="M20 20v-4h-4"/>', 20),
    check: I('<path d="M5 12.5l4.2 4.2L19 7"/>', 16), chev: I('<path d="M9 6l6 6-6 6"/>', 16), back: I('<path d="M15 6l-6 6 6 6"/>', 16),
    edit: I('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>', 18), move: I('<path d="M12 3v18M3 12h18"/><path d="M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>', 18),
    fire: I('<path d="M12 21c-4 0-6.5-2.6-6.5-6.2 0-3.4 2.4-5.4 3.6-8.3.5 1.8 1.6 3 2.9 3.6C12.4 7 13.6 4.6 15.4 3c.2 3.3 3.1 5.9 3.1 10.3 0 4.6-2.7 7.7-6.5 7.7z"/>', 16),
    bell: I('<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>', 16),
    euro: I('<path d="M17 6.5A6.5 6.5 0 1 0 17 17.5"/><path d="M4 10.5h9M4 13.5h9"/>', 16),
    user: I('<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>', 16),
    warn: I('<path d="M12 4l9 16H3z"/><path d="M12 10v4.5M12 17.5v.5"/>', 16),
    trash: I('<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/>', 16), search: I('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>', 18),
    cal: I('<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/>', 17),
    camera: I('<path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>', 18),
    pen: I('<path d="M4 20h4L19 9l-4-4L4 16z"/>', 18), sheet: I('<path d="M6 3h9l3 3v15H6z"/><path d="M9 10h6M9 14h6M9 18h4"/>', 18),
    print: I('<path d="M7 9V3.5h10V9"/><rect x="3.5" y="9" width="17" height="8" rx="2"/><path d="M7 14h10v6.5H7z"/>', 16),
    link: I('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7L11.5 6.8"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5"/>', 18),
    wine: I('<path d="M8 3h8l-.6 5.2a3.4 3.4 0 0 1-6.8 0z"/><path d="M12 11.6V19"/><path d="M8.5 21h7"/>', 16),
    spark: I('<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6"/>', 18),
    split: I('<path d="M6 3v6a6 6 0 0 0 6 6 6 6 0 0 1 6 6M18 3v6a6 6 0 0 1-3 5.2"/><path d="M3 6l3-3 3 3M15 6l3-3 3 3"/>', 18),
    broom: I('<path d="M14 4l-4 8"/><path d="M6.5 12h7l1.5 8H5z"/><path d="M8.5 16v4M11.5 16v4"/>', 16), layers: I('<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>', 18)
  };
  var ALLERGENI = ['glutine', 'crostacei', 'uova', 'pesce', 'arachidi', 'soia', 'latte', 'frutta a guscio', 'sedano', 'senape', 'sesamo', 'solfiti', 'lupini', 'molluschi'];
  var NOTE_RAPIDE = ['senza glutine', 'senza lattosio', 'al sangue', 'media', 'ben cotta', 'mezza porzione', 'bambino', 'a parte', 'senza cipolla', 'senza aglio'];
  var FORME = [['tondo', 'Tondo'], ['quadrato', 'Quadrato'], ['rettangolo', 'Rettangolo'], ['lungo', 'Tavolata']];
  var RANGHI = ['Rango 1', 'Rango 2', 'Rango 3', 'Rango 4', 'Bar', 'Cantina', 'Accoglienza'];
  var ZCOL = ['#2A4FA5', '#3D7A4A', '#8B1E2F', '#7A5A1E', '#6A4FA5', '#1E8A8A', '#555555'];
  function portataLbl(p) { p = +p || 0; return p === 0 ? 'Subito' : p + 'ª uscita'; }
  function portataBreve(p) { p = +p || 0; return p === 0 ? 'Subito' : p + 'ª'; }

  /* ══════════════ SESSIONE (dal core) ══════════════ */
  var S = { tab: 'sala', zone: [], tavoli: [], carta: [], sedute: [], righe: [], oggi: {}, loaded: false, notice: '', missing: false, zona: null, edit: false, mio: false, cartaQ: '', cartaCat: '' };
  var raw = lsGet('wl_auth'); var sess0 = raw && raw.currentSession ? raw.currentSession : raw;
  if (!sess0 || !sess0.user) { location.replace('/'); return; }
  S.uid = sess0.user.id;
  var wsi = lsGet('wl_ws:' + S.uid) || {};
  S.ws = wsi.ws || S.uid;
  S.role = S.ws === S.uid ? 'owner' : (wsi.role || 'staff');
  var mods = lsGet('wl_core_mods:' + S.ws);
  if (mods && mods[MOD] === false) { location.replace('/'); return; }
  (function () {
    var sn = lsGet('wl_core_snap:' + S.uid) || {};
    var k = (sn.kitchens || []).filter(function (x) { return x.ws === S.ws; })[0] || {};
    S.kname = (sn.ws === S.ws && sn.kset && sn.kset.name) || k.name || (S.ws === S.uid ? 'La mia sala' : 'Sala');
    S.mioRango = (lsGet('wl_partite:' + S.ws) || {})[S.uid] || '';
  })();
  S.mio = !!S.mioRango && lsGet('sv_mio:' + S.ws) !== false;
  function canLayout() { return ['owner', 'admin', 'maitre'].indexOf(S.role) > -1; }
  function canCarta() { return ['owner', 'admin', 'maitre', 'sommelier'].indexOf(S.role) > -1; }
  function canLead() { return ['owner', 'admin', 'maitre', 'sommelier', 'chef_de_rang'].indexOf(S.role) > -1; }
  var CACHE = 'sv_cache:' + S.ws;

  /* ══════════════ DATABASE ══════════════ */
  var sb = null;
  function token() { if (!sb) return Promise.resolve(null); return sb.auth.getSession().then(function (r) { return r && r.data && r.data.session ? r.data.session.access_token : null; }); }
  var OB = null, OBws = null;
  function rest(path, opt) {
    if (window.WLOutbox && S.ws && OBws !== S.ws) {
      OBws = S.ws;
      OB = WLOutbox.wrap('servizio:' + S.ws, rawRest, {
        onChange: function (n) { var b = $('syncBtn'); if (b) { b.classList.toggle('pend', n > 0); b.setAttribute('data-n', n || ''); } },
        onQueued: function (n) { if (n === 1 || !navigator.onLine) toast('Senza rete: comanda salvata sul telefono, la invio appena torna la connessione'); },
        onFlushed: function (n) { toast(n === 1 ? 'Comanda fatta senza rete inviata' : n + ' comande fatte senza rete inviate'); load().then(view).catch(function () {}); },
        onError: function (m) { toast('Una comanda fatta senza rete non è stata accettata: ' + m, true); }
      });
    }
    return (OB || rawRest)(path, opt);
  }
  function rawRest(path, opt) {
    opt = opt || {};
    return token().then(function (tok) {
      if (!tok) { location.replace('/'); throw new Error('Sessione scaduta'); }
      var h = { apikey: C.supabaseAnonKey, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' };
      if (opt.headers) for (var k in opt.headers) h[k] = opt.headers[k];
      return (window.WLNet ? WLNet.fetch : fetch)(C.supabaseUrl + '/rest/v1/' + path, { method: opt.method || 'GET', headers: h, body: opt.body !== undefined ? JSON.stringify(opt.body) : undefined });
    }).then(function (r) {
      return r.text().then(function (t) {
        var d = null; try { d = t ? JSON.parse(t) : null; } catch (e) {}
        if (!r.ok) { var er = new Error((d && (d.message || d.error)) || ('Errore ' + r.status)); er.status = r.status; er.code = d && d.code; throw er; }
        return d;
      });
    });
  }
  function rpc(fn, body) { return rawRest('rpc/' + fn, { method: 'POST', body: body || {} }); }
  function isMissing(e) { var m = (e && e.message) || ''; return (e && (e.code === '42P01' || e.code === 'PGRST202' || e.code === 'PGRST205')) || /sv_/.test(m) && /not find|does not exist|schema cache/i.test(m); }
  function errText(e) {
    var m = (e && e.message) || String(e);
    if (isMissing(e)) return 'Il database del Servizio non è pronto: esegui supabase/tutto.sql nel SQL Editor di Supabase.';
    if (/row-level security|permission|non fai parte|Solo /i.test(m)) return /Solo /.test(m) ? m : 'Il tuo ruolo non permette questa modifica.';
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Connessione assente: riprova quando sei online.';
    return m;
  }
  function fail(e) { toast(errText(e), true); }

  function apply(d) {
    d = d || {};
    S.zone = d.zone || []; S.tavoli = d.tavoli || []; S.pren = d.pren || S.pren || []; S.carta = d.carta || []; S.sedute = d.sedute || []; S.righe = d.righe || []; S.oggi = d.oggi || {};
    if (!S.zona || !S.zone.some(function (z) { return z.id === S.zona; })) S.zona = (lsGet('sv_zona:' + S.ws) && S.zone.some(function (z) { return z.id === lsGet('sv_zona:' + S.ws); })) ? lsGet('sv_zona:' + S.ws) : (S.zone[0] && S.zone[0].id) || null;
  }
  // le prenotazioni di oggi con il tavolo assegnato (se il modulo Prenotazioni è acceso)
  function oggiKey() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function loadPren() {
    var m = lsGet('wl_core_mods:' + S.ws); if (m && m.prenotazioni === false) { S.pren = []; return Promise.resolve(); }
    return rawRest('pr_prenotazioni?select=id,ora,coperti,nome,tavolo_id,allergie,tipo,occasione,note,stato&owner_id=eq.' + S.ws + '&giorno=eq.' + oggiKey() + '&stato=eq.confermata&order=ora')
      .then(function (r) { S.pren = r || []; }).catch(function () { S.pren = []; });
  }
  function load() {
    return Promise.all([rpc('sv_stato', { p_owner: S.ws }), loadPren()]).then(function (res) {
      var d = res[0]; d.pren = S.pren;
      S.missing = false; S.notice = ''; apply(d); S.loaded = true; lsSet(CACHE, { at: Date.now(), d: d });
    }).catch(function (e) {
      if (isMissing(e)) { S.missing = true; S.loaded = true; return; }
      S.loaded = true; if (!S.tavoli.length) S.notice = errText(e); else toast(errText(e), true);
    });
  }
  function paintCache() { var c = lsGet(CACHE); if (c && c.d) { apply(c.d); S.loaded = true; } }

  /* ══════════════ STATO DEI TAVOLI ══════════════ */
  function sedutaDi(t) { return S.sedute.filter(function (s) { return s.tavolo_id === t.id && s.stato !== 'chiuso'; })[0] || null; }
  function righeDi(s) { return s ? S.righe.filter(function (r) { return r.seduta_id === s.id; }) : []; }
  // v3: il coperto (la voce della carta segnata «coperto»), il valore di una riga (gli omaggi non si pagano)
  function copC() { return S.carta.filter(function (c) { return c.coperto; })[0] || null; }
  function isCop(r) { var c = copC(); return !!(c && r.carta_id === c.id); }
  function val(r) { return r.omaggio ? 0 : r.qta * (+r.prezzo || 0); }
  function totS(s) { return righeDi(s).reduce(function (a, r) { return a + val(r); }, 0); }
  function cartaDi(id) { return id ? S.carta.filter(function (c) { return c.id === id; })[0] || null : null; }
  // quando si libera: dalla durata media dei tavoli di quella misura negli ultimi 60 giorni (o 1h30–2h di base)
  function durataMedia(n) { var d = (S.oggi && S.oggi.durate) || {}, k = n <= 2 ? '2' : n <= 4 ? '4' : '6'; return +d[k] || (k === '2' ? 90 : k === '4' ? 105 : 120); }
  function liberaAlle(s) { var a = s.stato === 'conto' ? 0 : new Date(s.aperta_il).getTime() + durataMedia(s.coperti) * 60000; return new Date(Math.max(Date.now() + 10 * 60000, a)); }
  function prossimaPren(t) { return (S.pren || []).filter(function (p) { return p.tavolo_id === t.id && minutiA(p.ora) > 0; }).sort(function (a, b) { return String(a.ora).localeCompare(String(b.ora)); })[0] || null; }
  // minuti che la prossima prenotazione su questo tavolo rischia di aspettare (0 se si libera in tempo)
  function conflitto(s, t) { var p = prossimaPren(t); if (!p) return 0; var w = Math.round((liberaAlle(s).getTime() - Date.now()) / 60000) - minutiA(p.ora); return w > 0 ? w : 0; }
  function zonaDi(id) { return S.zone.filter(function (z) { return z.id === id; })[0] || null; }
  // il ritmo della sala oggi: minuti medi tra una uscita e la successiva (dal database, sui tavoli di oggi)
  function ritmo() { return +(S.oggi && S.oggi.tra_uscite) || 0; }
  // le uscite del tavolo (Subito escluso): a = da marciare, m = in marcia, s = servita
  function uscite(rr) {
    var by = {}; (rr || []).forEach(function (r) { if (r.portata > 0) (by[r.portata] = by[r.portata] || []).push(r); });
    return Object.keys(by).map(Number).sort(function (a, b) { return a - b; }).map(function (p) {
      var l = by[p]; return { p: p, k: l.every(function (r) { return r.stato === 'servito'; }) ? 's' : l.some(function (r) { return r.stato !== 'attesa'; }) ? 'm' : 'a' };
    });
  }
  function dots(rr) { var u = uscite(rr); return u.length ? '<span class="sp-dots" aria-hidden="true">' + u.map(function (x) { return '<i class="d-' + x.k + '"></i>'; }).join('') + '</span>' : ''; }
  // cosa sta succedendo al tavolo e cosa serve adesso
  function statoTavolo(t) {
    var s = sedutaDi(t);
    if (!s) {
      if (t.da_riapparecchiare) return { k: 'sporco', l: 'Da riapparecchiare', at: null };
      var p = prenDi(t);
      if (p) return { k: 'prenotato', l: 'Prenotato ' + String(p.ora).slice(0, 5), at: null, p: p };
      return { k: 'libero', l: 'Libero', at: null };
    }
    var rr = righeDi(s);
    if (s.stato === 'conto') return { k: 'conto', l: 'Conto chiesto', at: s.conto_il, s: s, rr: rr };
    // le bevande («Subito») non fanno lo stato del tavolo: conta il ritmo delle uscite
    var cibo = rr.filter(function (r) { return r.portata > 0; });
    var att = cibo.filter(function (r) { return r.stato === 'attesa'; }), mar = cibo.filter(function (r) { return r.stato === 'marcia'; }), srv = cibo.filter(function (r) { return r.stato === 'servito'; });
    if (!cibo.length) return { k: 'seduto', l: 'Da comandare', at: s.aperta_il, s: s, rr: rr, urg: mins(s.aperta_il) >= 10 };
    if (mar.length) {
      var pm = Math.min.apply(null, mar.map(function (r) { return r.portata; }));
      var at = mar.reduce(function (a, r) { return !a || r.marcia_il < a ? r.marcia_il : a; }, null);
      var lento = mins(at) >= Math.max(18, Math.round(ritmo() * .9));
      return { k: 'marcia', l: portataBreve(pm) + ' in marcia', at: at, s: s, rr: rr, urg: lento, lento: lento };
    }
    if (att.length) {
      var pa = Math.min.apply(null, att.map(function (r) { return r.portata; }));
      var last = srv.reduce(function (a, r) { return !a || r.servito_il > a ? r.servito_il : a; }, null) || s.aperta_il;
      return { k: 'attesa', l: 'Marcia ' + portataBreve(pa), at: last, s: s, rr: rr, prossima: pa, urg: mins(last) >= Math.max(12, Math.round(ritmo() * .6)) };
    }
    var ls = srv.reduce(function (a, r) { return !a || r.servito_il > a ? r.servito_il : a; }, null);
    return { k: 'servito', l: 'Tutto servito', at: ls, s: s, rr: rr };
  }
  // la prossima prenotazione del tavolo, da un'ora prima a tre ore dopo (chi è in ritardo resta visibile)
  function prenDi(t) {
    var now = new Date(), m = now.getHours() * 60 + now.getMinutes();
    return (S.pren || []).filter(function (p) { if (p.tavolo_id !== t.id) return false; var o = String(p.ora).split(':'), pm = +o[0] * 60 + +o[1]; return pm - m <= 180 && m - pm <= 60; })[0] || null;
  }
  // la prossima mossa: le 1-3 cose da fare adesso, in ordine (prima il proprio rango), ognuna con il suo tasto
  function minutiA(ora) { var o = String(ora).split(':'), n = new Date(); return (+o[0] * 60 + +o[1]) - (n.getHours() * 60 + n.getMinutes()); }
  function mosse() {
    var out = [];
    S.tavoli.forEach(function (t) {
      var st = statoTavolo(t), s = st.s, w = S.mio && S.mioRango && t.rango !== S.mioRango ? 50 : 0;
      if (st.k === 'conto') out.push({ p: 10 + w - Math.min(8, mins(st.at)), t: t, txt: 'Porta il conto al ' + t.num, sub: eur(s.totale) + ' · chiesto da ' + dur(st.at), btn: 'Apri', act: 'open', ic: IC.euro });
      else if (st.k === 'attesa' && st.urg) out.push({ p: 20 + w, t: t, txt: 'Marcia la ' + portataBreve(st.prossima) + ' al ' + t.num, sub: 'ultima servita da ' + dur(st.at) + (ritmo() ? ' · ritmo ' + ritmo() + '′' : ''), btn: 'Marcia', act: 'fire', s: s, por: st.prossima, ic: IC.fire });
      else if (st.k === 'seduto' && st.urg) out.push({ p: 25 + w, t: t, txt: 'Prendi la comanda al ' + t.num, sub: 'seduti da ' + dur(s.aperta_il) + ' · ' + s.coperti + ' coperti', btn: 'Comanda', act: 'com', s: s, ic: IC.plus });
      else if (st.k === 'marcia' && st.lento) out.push({ p: 30 + w, t: t, txt: 'Sollecita la cucina per il ' + t.num, sub: st.l + ' da ' + dur(st.at) + (ritmo() ? ' · di solito ' + ritmo() + '′' : ''), btn: 'Apri', act: 'open', ic: IC.bell });
      else if (st.k === 'sporco') { var p = prenDi(t), tra = p ? minutiA(p.ora) : null; if (p && tra <= 45) out.push({ p: 15 + w + Math.max(0, tra) / 4, t: t, txt: 'Riapparecchia il ' + t.num, sub: 'arriva ' + p.nome + ' alle ' + String(p.ora).slice(0, 5), btn: 'Pronto', act: 'pronto', ic: IC.broom }); }
      else if (st.k === 'prenotato' && st.p) { var tr = minutiA(st.p.ora); if (tr <= 10) out.push({ p: 35 + w, t: t, txt: tr < 0 ? st.p.nome + ': in ritardo di ' + (-tr) + '′' : 'Arriva ' + st.p.nome + (tr > 0 ? ' tra ' + tr + '′' : ' adesso'), sub: 'tavolo ' + t.num + ' · ' + st.p.coperti + ' coperti' + (st.p.tipo === 'vip' ? ' · VIP' : '') + ((st.p.allergie || []).length ? ' · allergie: ' + st.p.allergie.join(', ') : ''), btn: 'Apri', act: 'open', ic: IC.bell }); }
    });
    return out.sort(function (a, b) { return a.p - b.p; }).slice(0, 3);
  }
  function mosseHTML(l) {
    if (!l.length) return '';
    return '<section class="sp-mosse"><h3 class="h3">' + IC.spark + 'Prossima mossa</h3>' + l.map(function (m, i) {
      return '<div class="sp-mossa"><span class="ic">' + m.ic + '</span><span class="tx"><b>' + esc(m.txt) + '</b><small>' + esc(m.sub) + '</small></span><button type="button" class="btn sm' + (i ? '' : ' pri') + '" data-mv="' + i + '">' + esc(m.btn) + '</button></div>';
    }).join('') + '</section>';
  }
  function bindMosse(el, l) {
    qa(el, '[data-mv]').forEach(function (b) {
      b.onclick = function () {
        var m = l[+b.dataset.mv]; vib();
        if (m.act === 'fire') marcia(m.s, m.por);
        else if (m.act === 'com') { tavoloSheet(m.t.id); cartaPicker(m.s); }
        else if (m.act === 'pronto') { m.t.da_riapparecchiare = false; view(); rpc('sv_riapparecchia', { p_tavolo: m.t.id, p_da_fare: false }).then(function () { toast('Tavolo ' + m.t.num + ' pronto'); return load(); }).then(soft).catch(fail); }
        else tavoloSheet(m.t.id);
      };
    });
  }
  var COL = { prenotato: 'Prenotato', libero: 'Libero', seduto: 'Da comandare', attesa: 'Da marciare', marcia: 'In marcia', servito: 'Servito', conto: 'Conto', sporco: 'Da riapparecchiare' };

  /* ══════════════ AVVIO ══════════════ */
  var TABS = ['sala', 'comande', 'carta', 'giornata'];
  var TITLES = { sala: 'Sala', comande: 'Comande', carta: 'Carta', giornata: 'Giornata' };
  var rtTimer = null;
  function boot() {
    if (!C.supabaseUrl || !C.supabaseAnonKey || !window.supabase) {
      app.innerHTML = '<div class="empty-pg"><h1 class="fd">Configurazione mancante</h1><p>Su Vercel imposta SUPABASE_URL e SUPABASE_ANON_KEY, poi fai Redeploy.</p><a class="btn" href="/">Torna ai moduli</a></div>';
      return;
    }
    sb = window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey, { auth: { storageKey: 'wl_auth', flowType: 'pkce', detectSessionInUrl: false, persistSession: true, autoRefreshToken: true } });
    if (window.SPAvvisi) SPAvvisi.attach(sb, S.ws, S.uid);
    var h = (location.hash || '').replace('#', ''); if (TABS.indexOf(h) > -1) S.tab = h;
    paintCache(); render();
    sb.auth.getSession().then(function (r) {
      if (!r || !r.data || !r.data.session) { location.replace('/'); return; }
      return load().then(function () { render(); });
    }).catch(function (e) { S.notice = errText(e); render(); });
    // tempo reale: ogni telefono della brigata vede subito tavoli, comande e marce
    try {
      var ch = sb.channel('servizio-' + S.ws), again = function () { clearTimeout(rtTimer); rtTimer = setTimeout(function () { load().then(soft).catch(function () {}); }, 350); };
      ['sv_sedute', 'sv_righe', 'sv_tavoli', 'sv_carta', 'sv_zone'].forEach(function (t) { ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: t, filter: 'owner_id=eq.' + S.ws }, again); });
      ch.subscribe();
    } catch (e) {}
    setInterval(function () { if (!document.hidden && !busy()) soft(); }, 30000);
    setInterval(function () { if (!document.hidden && !busy() && !S.drag) load().then(soft).catch(function () {}); }, 90000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden && !busy()) load().then(soft).catch(function () {}); });
    addEventListener('hashchange', function () { var t = (location.hash || '').replace('#', ''); if (t !== S.tab && TABS.indexOf(t) > -1) { S.tab = t; render(); } });
  }
  function busy() { var a = document.activeElement; return (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) || S.drag; }
  // aggiorna la vista e, se è aperto, il foglio del tavolo
  function soft() { view(); if (S.sheetRefresh && $('sheet')) S.sheetRefresh(); }
  function go(t) {
    if (S.tab === t) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    S.tab = t; S.edit = false; if (t === 'giornata') S.chiusura = null; history.replaceState(null, '', '#' + t);
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion:reduce)').matches) document.startViewTransition(function () { render(); window.scrollTo(0, 0); });
    else { render(); window.scrollTo(0, 0); }
  }

  /* ══════════════ INTERFACCIA ══════════════ */
  function render() {
    if (!$('main')) shell();
    Array.prototype.forEach.call(document.querySelectorAll('.tabbar button[data-t]'), function (b) { var on = b.dataset.t === S.tab; b.classList.toggle('on', on); b.setAttribute('aria-current', on ? 'page' : 'false'); });
    $('hTitle').textContent = TITLES[S.tab];
    document.title = TITLES[S.tab] + ' · ' + S.kname;
    view(true);
  }
  function shell() {
    app.innerHTML =
      '<header class="top"><div class="top-in"><div class="ttl"><small class="eyb">' + esc(S.kname) + '<i>' + esc(ROLES[S.role] || 'Staff') + '</i></small><h1 class="fd" id="hTitle"></h1></div>' +
      '<div class="hbtns">' + (window.WLTema ? '<button type="button" class="th-btn" id="temaBtn" aria-label="Tema dei colori"><i></i></button>' : '') + '<button class="icb" id="syncBtn" aria-label="Aggiorna">' + IC.sync + '</button></div></div></header>' +
      '<main id="main"></main>' +
      '<nav class="tabbar" aria-label="Sezioni">' +
        '<a class="tb-mod" href="/" aria-label="Torna ai moduli della sala">' + IC.moduli + '<span>Moduli</span></a>' +
        TABS.map(function (t) { return '<button type="button" data-t="' + t + '">' + IC[t] + '<span>' + TITLES[t] + '</span><em class="bdg" style="display:none"></em></button>'; }).join('') +
      '</nav>';
    // il toast sta fuori dall'app (che ha il suo z-index): così resta sopra le schede aperte e il suo tasto si tocca
    if (!document.getElementById('toast')) { var tst = document.createElement('div'); tst.className = 'toast'; tst.id = 'toast'; tst.setAttribute('role', 'status'); document.body.appendChild(tst); }
    qa(document, '.tabbar button[data-t]').forEach(function (b) { b.onclick = function () { go(b.dataset.t); }; });
    $('syncBtn').onclick = function () { var b = $('syncBtn'); b.classList.add('busy'); load().then(function () { view(); toast('Aggiornato'); }).catch(fail).then(function () { b.classList.remove('busy'); }); };
    if ($('temaBtn')) $('temaBtn').onclick = function () { window.WLTema.open(this); };
  }
  function badges() {
    var att = 0, conti = 0;
    S.tavoli.forEach(function (t) { var st = statoTavolo(t); if (st.urg || st.k === 'attesa') att++; if (st.k === 'conto') conti++; });
    var e = document.querySelector('.tabbar [data-t="comande"] .bdg');
    if (e) { e.textContent = att + conti || ''; e.style.display = att + conti ? '' : 'none'; e.classList.toggle('hot', att > 0); }
  }
  function view(anim) {
    var main = $('main'); if (!main) return;
    var y = window.scrollY;
    var box = document.createElement('div'); box.className = 'view' + (anim ? ' in' : '');
    if (S.notice) box.innerHTML = '<div class="notice">' + esc(S.notice) + '</div>';
    var body = document.createElement('div'); box.appendChild(body);
    main.innerHTML = ''; main.appendChild(box);
    if (!S.loaded) body.innerHTML = '<div class="boot sm"><span class="spin"></span></div>';
    else if (S.missing) body.innerHTML = '<div class="empty"><div class="em-ic">' + IC.layers + '</div><h3 class="fd">Database da preparare</h3><p>Su Supabase → SQL Editor incolla e lancia <b>supabase/tutto.sql</b>, poi torna qui.</p><button class="btn pri" id="retry">Fatto, ricarica</button></div>';
    else ({ sala: viewSala, comande: viewComande, carta: viewCarta, giornata: viewGiornata })[S.tab](body);
    if ($('retry')) $('retry').onclick = function () { load().then(view); };
    badges();
    if (!anim) window.scrollTo(0, y);
  }
  var tTimer;
  function toast(msg, bad, act) {
    var t = $('toast'); if (!t) return;
    t.className = 'toast on' + (bad ? ' bad' : '');
    var acts = act ? [].concat(act) : [];
    t.innerHTML = '<span>' + esc(msg) + '</span>' + acts.map(function (a, i) { return '<button type="button" data-ta="' + i + '">' + esc(a.label) + '</button>'; }).join('');
    acts.forEach(function (a, i) { t.querySelector('[data-ta="' + i + '"]').onclick = function () { t.className = 'toast'; a.fn(); }; });
    clearTimeout(tTimer); tTimer = setTimeout(function () { t.className = 'toast'; }, acts.length ? 6000 : 2800);
  }
  function sheet(html, mount, opt) {
    closeSheet(true);
    var w = document.createElement('div'); w.id = 'sheet'; w.className = 'sh-wrap';
    w.innerHTML = '<div class="sh-bg"></div><section class="sh' + (opt && opt.tall ? ' tall' : '') + '" role="dialog" aria-modal="true"><div class="sh-grip" aria-hidden="true"></div>' +
      '<button class="icb sh-x" type="button" aria-label="Chiudi">' + IC.close + '</button><div class="sh-body"></div><div class="sh-foot" hidden></div></section>';
    document.body.appendChild(w); document.body.classList.add('noscroll');
    q(w, '.sh-body').innerHTML = html;
    requestAnimationFrame(function () { w.classList.add('on'); });
    q(w, '.sh-bg').onclick = function () { closeSheet(); };
    q(w, '.sh-x').onclick = function () { closeSheet(); };
    if (mount) mount(q(w, '.sh'));
    return w;
  }
  function closeSheet(now) {
    var w = $('sheet'); S.sheetRefresh = null; if (!w) return;
    document.body.classList.remove('noscroll');
    if (now) { w.remove(); return; }
    w.id = ''; w.classList.remove('on'); setTimeout(function () { w.remove(); }, 280);
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeSheet(); });
  function seg(id, value, opts) { return '<div class="seg" id="' + id + '" role="group">' + opts.map(function (o) { return '<button type="button" data-v="' + esc(o[0]) + '" class="' + (String(o[0]) === String(value) ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') + '</div>'; }
  function bindSeg(root, id, fn) { qa(root, '#' + id + ' button').forEach(function (b) { b.onclick = function () { qa(root, '#' + id + ' button').forEach(function (y) { y.classList.toggle('on', y === b); }); fn(b.dataset.v); }; }); }
  function fld(label, inner, hint) { return '<label class="fld"><span>' + label + '</span>' + inner + (hint ? '<small class="fh2">' + hint + '</small>' : '') + '</label>'; }
  function stepper(id, v, min, max) { return '<div class="stp sp-stp" id="' + id + '" data-min="' + min + '" data-max="' + max + '"><button type="button" data-d="-1" aria-label="Meno">' + IC.minus + '</button><input inputmode="numeric" value="' + v + '" aria-label="Quantità"><button type="button" data-d="1" aria-label="Più">' + IC.plus + '</button></div>'; }
  function bindStepper(root, id, fn) {
    var el = q(root, '#' + id); if (!el) return;
    var inp = q(el, 'input'), mn = +el.dataset.min, mx = +el.dataset.max;
    function set(v) { v = Math.max(mn, Math.min(mx, Math.round(v) || mn)); inp.value = v; el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); if (fn) fn(v); }
    qa(el, 'button').forEach(function (b) { b.onclick = function () { vib(6); set((+inp.value || 0) + (+b.dataset.d)); }; });
    inp.onchange = function () { set(+inp.value); };
  }
  function stpVal(root, id) { var el = q(root, '#' + id + ' input'); return el ? +el.value || 0 : 0; }
  // i posti al tavolo: «Tavola» (per tutti) e P1…Pn
  function postiOpz(s) { var o = [[0, 'Tavola']]; for (var i = 1; i <= Math.min(+s.coperti || 2, 16); i++) o.push([i, 'P' + i]); return o; }
  // note veloci: un tocco le aggiunge o le toglie dal campo della nota
  function notePills(id) { return '<div class="pills sp-nts" id="' + id + '">' + NOTE_RAPIDE.map(function (n) { return '<button type="button" class="pill" data-nt="' + esc(n) + '">' + esc(n) + '</button>'; }).join('') + '</div>'; }
  function bindNotePills(root, id, inp, fn) {
    function sync() { var v = (inp.value || '').toLowerCase(); qa(root, '#' + id + ' [data-nt]').forEach(function (b) { b.classList.toggle('on', v.split(/\s*,\s*/).indexOf(b.dataset.nt) > -1); }); }
    qa(root, '#' + id + ' [data-nt]').forEach(function (b) {
      b.onclick = function () {
        var parts = (inp.value || '').split(/\s*,\s*/).filter(Boolean), i = parts.map(function (x) { return x.toLowerCase(); }).indexOf(b.dataset.nt);
        if (i > -1) parts.splice(i, 1); else parts.push(b.dataset.nt);
        inp.value = parts.join(', '); sync(); if (fn) fn(inp.value);
      };
    });
    inp.addEventListener('input', sync); sync();
  }
  function allergPills(sel) { return '<div class="pills sp-all">' + ALLERGENI.map(function (a) { return '<button type="button" class="pill' + (sel.indexOf(a) > -1 ? ' on warn' : '') + '" data-al="' + esc(a) + '">' + esc(a) + '</button>'; }).join('') + '</div>'; }
  function bindAllerg(root, arr) { qa(root, '[data-al]').forEach(function (b) { b.onclick = function () { var a = b.dataset.al, i = arr.indexOf(a); if (i > -1) arr.splice(i, 1); else arr.push(a); b.classList.toggle('on', i < 0); b.classList.toggle('warn', i < 0); }; }); }

  /* ══════════════ SALA: LA MAPPA ══════════════ */
  function tavoliZona() {
    return S.tavoli.filter(function (t) { return S.zone.length ? t.zona_id === S.zona : true; });
  }
  function viewSala(el) {
    var tot = S.tavoli.length, occ = 0, cop = 0, mar = 0, conti = 0, sporchi = 0;
    S.tavoli.forEach(function (t) { var st = statoTavolo(t); if (st.s) { occ++; cop += +st.s.coperti || 0; } if (st.k === 'attesa' || st.k === 'seduto') mar++; if (st.k === 'conto') conti++; if (st.k === 'sporco') sporchi++; });
    var pct = tot ? Math.round(occ / tot * 100) : 0;
    var html = '<section class="sp-hero"><div class="sp-hero-t"><small>' + esc(serviceName()) + '</small><h2 class="fd">' + (occ ? occ + (occ === 1 ? ' tavolo' : ' tavoli') + ' in sala' : tot ? 'La sala è pronta' : 'Disegna la tua sala') + '</h2>' +
      '<p>' + (tot ? cop + ' coperti · ' + (tot - occ - sporchi) + ' tavoli liberi' + (sporchi ? ' · ' + sporchi + ' da riapparecchiare' : '') + (ritmo() ? ' · una uscita ogni ' + ritmo() + '′' : '') : 'Aggiungi gli ambienti e i tavoli: li sposti col dito.') + '</p></div>' +
      '<div class="sp-ring" style="--p:' + pct + '"><span>' + pct + '<small>%</small></span><em>occupata</em></div>' +
      '<div class="sp-kpi"><button type="button" data-go="comande"><b>' + mar + '</b><span>da comandare o marciare</span></button><button type="button" data-go="comande"><b>' + conti + '</b><span>conti chiesti</span></button><div><b>' + eur(S.oggi.incasso || 0) + '</b><span>incasso di oggi · ' + (S.oggi.coperti || 0) + ' coperti</span></div></div></section>';
    // la prossima mossa (solo a sala aperta)
    var mv = S.edit ? [] : mosse(); html += mosseHTML(mv);
    // ambienti
    html += '<div class="sp-bar"><div class="chips sp-zones">' + S.zone.map(function (z) {
      var n = S.tavoli.filter(function (t) { return t.zona_id === z.id && sedutaDi(t); }).length, all = S.tavoli.filter(function (t) { return t.zona_id === z.id; }).length;
      return '<button type="button" class="chip' + (z.id === S.zona ? ' on' : '') + '" data-z="' + z.id + '" style="--zc:' + esc(z.colore) + '"><i class="sp-zd"></i>' + esc(z.nome) + '<em>' + n + '/' + all + '</em></button>';
    }).join('') + (S.edit && canLayout() ? '<button type="button" class="chip sp-addz" id="addZona">' + IC.plus + 'Ambiente</button>' : '') + '</div>' +
      '<div class="sp-tools">' + (S.mioRango ? '<button type="button" class="pill' + (S.mio ? ' on' : '') + '" id="mioBtn" title="Mostra in evidenza i tavoli del tuo rango">' + esc(S.mioRango) + '</button>' : '') +
      (canLayout() ? '<button type="button" class="pill' + (S.edit ? ' on' : '') + '" id="editBtn">' + IC.move + (S.edit ? 'Fatto' : 'Disegna') + '</button>' : '') + '</div></div>';
    if (!S.zone.length && !S.tavoli.length) {
      html += '<div class="empty"><div class="em-ic">' + IC.sala + '</div><h3 class="fd">Ancora nessun tavolo</h3><p>' + (canLayout() ? 'Crea il primo ambiente (Sala, Terrazza, Privé…) e aggiungi i tavoli. Oppure, dalla home › Locale, carica la sala demo per provare.' : 'Il maître non ha ancora disegnato la sala.') + '</p>' +
        (canLayout() ? '<button class="btn pri" id="firstZona">' + IC.plus + 'Crea il primo ambiente</button>' : '') + '</div>';
      el.innerHTML = html; bindSala(el); bindMosse(el, mv); return;
    }
    var z = zonaDi(S.zona);
    html += '<div class="sp-map' + (S.edit ? ' edit' : '') + '" id="map" style="--zc:' + esc(z ? z.colore : '#2A4FA5') + '">' +
      (S.edit ? '<div class="sp-grid" aria-hidden="true"></div>' : '') +
      tavoliZona().map(tavoloHTML).join('') +
      (!tavoliZona().length ? '<p class="sp-mapempty">' + (S.edit ? 'Tocca «Tavolo» per aggiungere il primo tavolo di questo ambiente.' : 'Nessun tavolo in questo ambiente.') + '</p>' : '') + '</div>';
    if (S.edit) html += '<div class="sp-editbar"><button class="btn pri" id="addTav">' + IC.plus + 'Tavolo</button>' + (z ? '<button class="btn" id="editZona">' + IC.edit + esc(z.nome) + '</button>' : '') + '<p class="hint">Trascina i tavoli per metterli al loro posto; toccane uno per numero, posti, forma e rango.</p></div>';
    else html += '<div class="sp-legend">' + ['libero', 'prenotato', 'seduto', 'attesa', 'marcia', 'servito', 'conto', 'sporco'].filter(function (k) { return k !== 'prenotato' || (S.pren || []).length; }).map(function (k) { return '<span class="lg-' + k + '"><i></i>' + COL[k] + '</span>'; }).join('') + '</div>';
    el.innerHTML = html; bindSala(el); bindMosse(el, mv);
  }
  // le sedie intorno al tavolo, in % del tavolo
  function sedie(t) {
    var n = Math.min(+t.posti || 2, 16), out = [], i, f = t.forma, vert = t.verticale;
    if (f === 'tondo') { for (i = 0; i < n; i++) { var a = -Math.PI / 2 + i / n * 2 * Math.PI; out.push([50 + 66 * Math.cos(a), 50 + 66 * Math.sin(a), a * 180 / Math.PI + 90]); } return out; }
    if (f === 'quadrato' && n <= 4) { var pos = [[50, -20, 0], [120, 50, 90], [50, 120, 180], [-20, 50, 270]]; var ord = n === 1 ? [0] : n === 2 ? [3, 1] : n === 3 ? [3, 0, 1] : [0, 1, 2, 3]; return ord.map(function (k) { return pos[k]; }); }
    var top = Math.ceil(n / 2), bot = n - top, ends = 0;
    if (f !== 'lungo' && n > 6) { ends = 2; top = Math.ceil((n - 2) / 2); bot = n - 2 - top; }
    for (i = 0; i < top; i++) out.push([(i + 1) / (top + 1) * 100, -24, 0]);
    for (i = 0; i < bot; i++) out.push([(i + 1) / (bot + 1) * 100, 124, 180]);
    if (ends) { out.push([-12, 50, 270]); out.push([112, 50, 90]); }
    if (vert) out = out.map(function (p) { return [p[1], p[0], p[2] + 90]; });
    return out;
  }
  function tavoloHTML(t) {
    var st = statoTavolo(t), s = st.s, al = s && s.allergie && s.allergie.length;
    var mio = S.mio && S.mioRango && t.rango !== S.mioRango, corto = s && s.nome ? s.nome.split(' ')[0].slice(0, 9) : '';
    var n = +t.posti || 2, pz = n <= 2 ? ' pz-s' : n <= 4 ? '' : n <= 6 ? ' pz-l' : ' pz-xl';
    return '<button type="button" class="sp-t f-' + esc(t.forma) + pz + (t.verticale ? ' v' : '') + ' st-' + st.k + (st.urg ? ' urg' : '') + (st.lento ? ' lento' : '') + (mio ? ' dim' : '') + '" data-t="' + t.id + '" style="left:' + t.x + '%;top:' + t.y + '%;--n:' + (+t.posti || 2) + '" aria-label="Tavolo ' + esc(t.num) + ', ' + esc(st.l) + '">' +
      '<span class="sp-ch" aria-hidden="true">' + sedie(t).map(function (p) { return '<i style="left:' + p[0].toFixed(1) + '%;top:' + p[1].toFixed(1) + '%;transform:translate(-50%,-50%) rotate(' + Math.round(p[2]) + 'deg)"></i>'; }).join('') + '</span>' +
      '<span class="sp-top"><b>' + esc(t.num) + '</b>' + (s ? '<small>' + s.coperti + IC.user + '</small>' : '<small>' + t.posti + ' p.</small>') + (corto && (t.forma === 'rettangolo' || t.forma === 'lungo') ? '<small class="sp-nm">' + esc(corto) + '</small>' : '') + (s ? dots(st.rr) : '') + '</span>' +
      (st.at && s ? '<span class="sp-tm">' + dur(st.at) + '</span>' : st.p ? '<span class="sp-tm pr">' + esc(String(st.p.ora).slice(0, 5)) + '</span>' : '') +
      (al ? '<span class="sp-al" title="Allergie">!</span>' : '') +
      (s && conflitto(s, t) ? '<span class="sp-cf" title="La prenotazione dopo rischia di aspettare">⏱</span>' : '') +
      '</button>';
  }
  function bindSala(el) {
    qa(el, '[data-go]').forEach(function (b) { b.onclick = function () { go(b.dataset.go); }; });
    qa(el, '[data-z]').forEach(function (b) { b.onclick = function () { S.zona = b.dataset.z; lsSet('sv_zona:' + S.ws, S.zona); view(); }; });
    if ($('mioBtn')) $('mioBtn').onclick = function () { S.mio = !S.mio; lsSet('sv_mio:' + S.ws, S.mio); view(); };
    if ($('editBtn')) $('editBtn').onclick = function () { S.edit = !S.edit; view(); };
    if ($('firstZona')) $('firstZona').onclick = function () { S.edit = true; zonaSheet(null); };
    if ($('addZona')) $('addZona').onclick = function () { zonaSheet(null); };
    if ($('editZona')) $('editZona').onclick = function () { zonaSheet(zonaDi(S.zona)); };
    if ($('addTav')) $('addTav').onclick = function () { tavoloEditSheet(null); };
    var map = $('map'); if (!map) return;
    if (S.edit) bindDrag(map);
    else qa(map, '.sp-t').forEach(function (b) { b.onclick = function () { vib(); tavoloSheet(b.dataset.t); }; });
    // scorrendo sulla mappa si cambia ambiente
    if (!S.edit && S.zone.length > 1) {
      var x0 = null, y0 = null;
      map.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
      map.addEventListener('touchend', function (e) {
        if (x0 == null) return; var dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
        if (Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * .6) return;
        var i = S.zone.findIndex(function (z) { return z.id === S.zona; }), n = S.zone[(i + (dx < 0 ? 1 : -1) + S.zone.length) % S.zone.length];
        S.zona = n.id; lsSet('sv_zona:' + S.ws, S.zona); view();
      }, { passive: true });
    }
  }
  // trascinamento dei tavoli (dito o mouse); un tocco senza movimento apre la scheda del tavolo
  function bindDrag(map) {
    qa(map, '.sp-t').forEach(function (b) {
      b.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        var t = S.tavoli.filter(function (x) { return x.id === b.dataset.t; })[0]; if (!t) return;
        var r = map.getBoundingClientRect(), sx = e.clientX, sy = e.clientY, moved = false, x0 = +t.x, y0 = +t.y;
        S.drag = true; b.setPointerCapture(e.pointerId); b.classList.add('drag');
        function mv(ev) {
          var dx = (ev.clientX - sx) / r.width * 100, dy = (ev.clientY - sy) / r.height * 100;
          if (!moved && Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) < 6) return;
          moved = true;
          t.x = Math.max(3, Math.min(97, Math.round((x0 + dx) * 2) / 2)); t.y = Math.max(4, Math.min(96, Math.round((y0 + dy) * 2) / 2));
          b.style.left = t.x + '%'; b.style.top = t.y + '%';
        }
        function up() {
          b.removeEventListener('pointermove', mv); b.removeEventListener('pointerup', up); b.removeEventListener('pointercancel', up);
          b.classList.remove('drag'); S.drag = false;
          if (!moved) { tavoloEditSheet(t); return; }
          vib(6);
          rpc('sv_posiziona', { p_owner: S.ws, p_pos: [{ id: t.id, x: t.x, y: t.y }] }).catch(function (er) { t.x = x0; t.y = y0; view(); fail(er); });
        }
        b.addEventListener('pointermove', mv); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
      });
    });
  }

  /* ── ambienti e tavoli (solo maître e admin) ── */
  function zonaSheet(z) {
    var col = z ? z.colore : ZCOL[S.zone.length % ZCOL.length];
    sheet('<small class="sp-k">' + (z ? 'Ambiente' : 'Nuovo ambiente') + '</small><h3 class="fd sp-h">' + (z ? esc(z.nome) : 'Dove si mangia?') + '</h3>' +
      fld('Nome', '<input id="zN" maxlength="40" value="' + esc(z ? z.nome : '') + '" placeholder="Sala, Terrazza, Privé, Dehors…">') +
      '<label class="fld"><span>Colore</span></label><div class="sp-cols">' + ZCOL.map(function (c) { return '<button type="button" class="sp-col' + (c === col ? ' on' : '') + '" data-c="' + c + '" style="--c:' + c + '" aria-label="Colore ' + c + '"></button>'; }).join('') + '</div>' +
      '<div class="row sp-acts"><button class="btn pri" id="zOk">' + (z ? 'Salva' : 'Crea l’ambiente') + '</button>' + (z ? '<button class="btn danger" id="zDel">' + IC.trash + 'Elimina</button>' : '') + '</div>',
    function (sh) {
      qa(sh, '[data-c]').forEach(function (b) { b.onclick = function () { col = b.dataset.c; qa(sh, '[data-c]').forEach(function (y) { y.classList.toggle('on', y === b); }); }; });
      q(sh, '#zOk').onclick = function () {
        var n = q(sh, '#zN').value.trim(); if (!n) { q(sh, '#zN').focus(); return; }
        this.disabled = true;
        var p = z ? rawRest('sv_zone?id=eq.' + z.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { nome: n, colore: col } })
                  : rawRest('sv_zone', { method: 'POST', headers: { Prefer: 'return=representation' }, body: { owner_id: S.ws, nome: n, colore: col, ordine: S.zone.length + 1 } });
        p.then(function (r) { if (!z && r && r[0]) S.zona = r[0].id; lsSet('sv_zona:' + S.ws, S.zona); closeSheet(); return load(); }).then(view).catch(function (e) { fail(e); q(sh, '#zOk').disabled = false; });
      };
      if (q(sh, '#zDel')) q(sh, '#zDel').onclick = function () {
        var n = S.tavoli.filter(function (t) { return t.zona_id === z.id; }).length;
        if (!confirm('Eliminare «' + z.nome + '»' + (n ? ' e i suoi ' + n + ' tavoli' : '') + '?')) return;
        rawRest('sv_zone?id=eq.' + z.id, { method: 'DELETE' }).then(function () { S.zona = null; closeSheet(); return load(); }).then(view).catch(fail);
      };
      setTimeout(function () { if (!z) q(sh, '#zN').focus(); }, 300);
    });
  }
  function nextNum() {
    var n = S.tavoli.map(function (t) { return parseInt(t.num, 10); }).filter(function (x) { return isFinite(x); });
    return String(n.length ? Math.max.apply(null, n) + 1 : 1);
  }
  function tavoloEditSheet(t) {
    var d = t ? Object.assign({}, t) : { num: nextNum(), posti: 4, forma: 'tondo', rango: S.mioRango || '', zona_id: S.zona, verticale: false, x: 50, y: 50 };
    sheet('<small class="sp-k">' + (t ? 'Tavolo' : 'Nuovo tavolo') + '</small><h3 class="fd sp-h">' + (t ? 'Tavolo ' + esc(t.num) : 'Un tavolo in più') + '</h3>' +
      '<div class="sp-prev" id="tPrev"></div>' +
      '<div class="grid2">' + fld('Numero', '<input id="tN" maxlength="12" value="' + esc(d.num) + '">') + '<label class="fld"><span>Posti</span>' + stepper('tP', d.posti, 1, 40) + '</label></div>' +
      '<label class="fld"><span>Forma</span></label>' + seg('tF', d.forma, FORME) +
      '<label class="sp-chk"><input type="checkbox" id="tV"' + (d.verticale ? ' checked' : '') + '> Girato in verticale</label>' +
      '<div class="grid2">' + fld('Ambiente', '<select id="tZ">' + S.zone.map(function (z) { return '<option value="' + z.id + '"' + (z.id === d.zona_id ? ' selected' : '') + '>' + esc(z.nome) + '</option>'; }).join('') + '</select>') +
      fld('Rango', '<select id="tR"><option value="">Nessuno</option>' + RANGHI.map(function (r) { return '<option' + (r === d.rango ? ' selected' : '') + '>' + r + '</option>'; }).join('') + '</select>') + '</div>' +
      '<div class="row sp-acts"><button class="btn pri" id="tOk">' + (t ? 'Salva' : 'Aggiungi il tavolo') + '</button>' + (t ? '<button class="btn danger" id="tDel">' + IC.trash + 'Elimina</button>' : '') + '</div>',
    function (sh) {
      function prev() { var x = Object.assign({}, d, { x: 50, y: 50 }); q(sh, '#tPrev').innerHTML = '<div class="sp-map sp-mini">' + tavoloHTML(Object.assign(x, { id: '_' })).replace('st-libero', 'st-libero') + '</div>'; }
      bindStepper(sh, 'tP', function (v) { d.posti = v; prev(); });
      bindSeg(sh, 'tF', function (v) { d.forma = v; prev(); });
      q(sh, '#tV').onchange = function () { d.verticale = this.checked; prev(); };
      q(sh, '#tN').oninput = function () { d.num = this.value.trim() || '?'; prev(); };
      prev();
      q(sh, '#tOk').onclick = function () {
        var body = { num: q(sh, '#tN').value.trim(), posti: stpVal(sh, 'tP'), forma: d.forma, verticale: d.verticale, zona_id: q(sh, '#tZ').value || null, rango: q(sh, '#tR').value || null };
        if (!body.num) { q(sh, '#tN').focus(); return; }
        if (S.tavoli.some(function (x) { return x.num.toLowerCase() === body.num.toLowerCase() && (!t || x.id !== t.id); })) { toast('C’è già un tavolo ' + body.num, true); return; }
        if (!t) { var free = freeSpot(body.zona_id); body.x = free[0]; body.y = free[1]; body.owner_id = S.ws; }
        this.disabled = true;
        (t ? rawRest('sv_tavoli?id=eq.' + t.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: body }) : rawRest('sv_tavoli', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: body }))
          .then(function () { closeSheet(); toast(t ? 'Tavolo aggiornato' : 'Tavolo ' + body.num + ' aggiunto: trascinalo al suo posto'); return load(); }).then(view).catch(function (e) { fail(e); q(sh, '#tOk').disabled = false; });
      };
      if (q(sh, '#tDel')) q(sh, '#tDel').onclick = function () {
        if (sedutaDi(t)) { toast('Il tavolo è aperto: chiudilo prima di eliminarlo', true); return; }
        if (!confirm('Eliminare il tavolo ' + t.num + '?')) return;
        rawRest('sv_tavoli?id=eq.' + t.id, { method: 'DELETE' }).then(function () { closeSheet(); return load(); }).then(view).catch(fail);
      };
    });
  }
  // un posto libero sulla mappa per il tavolo nuovo
  function freeSpot(zid) {
    var occ = S.tavoli.filter(function (t) { return t.zona_id === zid; });
    for (var yy = 15; yy <= 85; yy += 17) for (var xx = 12; xx <= 88; xx += 15) {
      if (!occ.some(function (t) { return Math.abs(t.x - xx) < 11 && Math.abs(t.y - yy) < 13; })) return [xx, yy];
    }
    return [50, 50];
  }

  /* ══════════════ IL TAVOLO ══════════════ */
  function tavoloSheet(id) {
    var t = S.tavoli.filter(function (x) { return x.id === id; })[0]; if (!t) return;
    var st = statoTavolo(t);
    if (!st.s) return apriSheet(t);
    var w = sheet('', function (sh) { S.sheetRefresh = function () { paintSeduta(sh, t.id); }; paintSeduta(sh, t.id); }, { tall: true });
    return w;
  }
  function apriSheet(t) {
    var z = zonaDi(t.zona_id), pp = prenDi(t), al = pp ? (pp.allergie || []).slice() : [];
    sheet('<small class="sp-k">' + esc(z ? z.nome : 'Sala') + (t.rango ? ' · ' + esc(t.rango) : '') + '</small><h3 class="fd sp-h">Tavolo ' + esc(t.num) + '</h3>' +
      (t.da_riapparecchiare ? '<div class="sp-dirty">' + IC.broom + '<span><b>Da riapparecchiare</b><small>Il tavolo si è appena liberato.</small></span><button class="btn sm" id="pronto">' + IC.check + 'È pronto</button></div>' : '') +
      (pp ? '<div class="sp-pren">' + IC.bell + '<span><b>Prenotato alle ' + esc(String(pp.ora).slice(0, 5)) + ': ' + esc(pp.nome) + ', ' + pp.coperti + ' coperti</b><small>' + esc([pp.tipo === 'vip' ? 'VIP' : '', pp.occasione, pp.note].filter(Boolean).join(' · ') || 'Se sono loro, apri dalla prenotazione: la scheda ospite conta la visita.') + '</small></span></div><button class="btn pri wide sp-big" id="arr">' + IC.check + 'Sono arrivati</button><p class="hint c">oppure apri il tavolo per altri ospiti</p>' : '') +
      '<div class="sp-open">' +
        '<label class="fld"><span>Coperti</span>' + stepper('oC', pp ? pp.coperti : Math.min(t.posti, 40), 1, 60) + '</label>' +
        fld('Nome sulla prenotazione', '<input id="oN" maxlength="60" placeholder="Facoltativo" autocomplete="off">') +
      '</div>' +
      '<label class="fld"><span>Allergie e intolleranze al tavolo</span></label>' + allergPills(al) +
      fld('Note per la sala', '<input id="oNo" maxlength="140" placeholder="Anniversario, seggiolone, cliente abituale…">') +
      '<button class="btn pri wide sp-big" id="oOk">' + IC.sala + 'Apri il tavolo ' + esc(t.num) + '</button>',
    function (sh) {
      bindStepper(sh, 'oC'); bindAllerg(sh, al);
      if (q(sh, '#arr')) q(sh, '#arr').onclick = function () {
        this.disabled = true;
        rpc('pr_arrivo', { p_id: pp.id, p_tavolo: t.id }).then(function (r) {
          vib(12); S.pren = S.pren.filter(function (x) { return x.id !== pp.id; }); S.sedute.push(r.seduta); view();
          closeSheet(true); tavoloSheet(t.id); cartaPicker(r.seduta); return load();
        }).then(soft).catch(function (e) { fail(e); load().then(view); });
      };
      if (q(sh, '#pronto')) q(sh, '#pronto').onclick = function () { rpc('sv_riapparecchia', { p_tavolo: t.id, p_da_fare: false }).then(function () { t.da_riapparecchiare = false; var d = q(sh, '.sp-dirty'); if (d) d.remove(); view(); toast('Tavolo ' + t.num + ' pronto'); }).catch(fail); };
      q(sh, '#oOk').onclick = function () {
        var b = this; b.disabled = true;
        rpc('sv_apri', { p_tavolo: t.id, p_coperti: stpVal(sh, 'oC'), p_nome: q(sh, '#oN').value, p_note: q(sh, '#oNo').value, p_allergie: al }).then(function (s) {
          vib(12); S.sedute.push(s); t.da_riapparecchiare = false; view();
          closeSheet(true); tavoloSheet(t.id); cartaPicker(s);
          return load();
        }).then(function () { soft(); }).catch(function (e) { fail(e); b.disabled = false; load().then(view); });
      };
    });
  }
  // il foglio del tavolo aperto: si ridisegna da solo quando arrivano le novità dagli altri telefoni
  function paintSeduta(sh, tid) {
    var t = S.tavoli.filter(function (x) { return x.id === tid; })[0], st = t && statoTavolo(t), s = st && st.s;
    var body = q(sh, '.sh-body'), foot = q(sh, '.sh-foot');
    if (!s) { closeSheet(); return; }
    var rr = righeDi(s), z = zonaDi(t.zona_id), tot = totS(s), cop = rr.filter(isCop)[0];
    var porte = {}; rr.forEach(function (r) { if (!isCop(r)) (porte[r.portata] = porte[r.portata] || []).push(r); });
    var keys = Object.keys(porte).map(Number).sort(function (a, b) { return a - b; });
    var sy = body.scrollTop;
    body.innerHTML =
      '<div class="sp-sh-hd st-' + st.k + '"><div><small class="sp-k">' + esc(z ? z.nome : 'Sala') + (t.rango ? ' · ' + esc(t.rango) : '') + ' · aperto alle ' + hhmm(s.aperta_il) + '</small>' +
      '<h3 class="fd sp-h">Tavolo ' + esc(t.num) + (s.nome ? ' <em>' + esc(s.nome) + '</em>' : '') + '</h3></div>' +
      '<span class="sp-stato"><i></i>' + esc(st.l) + (st.at ? ' · ' + dur(st.at) : '') + '</span></div>' +
      '<div class="sp-facts"><button type="button" id="eCop">' + IC.user + '<b>' + s.coperti + '</b> coperti</button><span>' + IC.euro + '<b>' + eur(tot) + '</b></span>' + (s.coperti > 1 && tot ? '<span>' + eur(Math.round(tot / s.coperti * 100) / 100) + ' a testa</span>' : '') + (s.camera ? '<span class="sp-cam">🛎 camera <b>' + esc(s.camera) + '</b></span>' : '') +
      (cop ? '<button type="button" class="sp-copb" data-r="' + cop.id + '">coperto ' + (cop.omaggio ? 'offerto' : eur(val(cop))) + '</button>' : '') +
      '<span class="sp-lib">si libera verso le <b>' + hhmm(liberaAlle(s).toISOString()) + '</b></span></div>' +
      (conflitto(s, t) ? (function (p) { return '<div class="sp-alw sp-cfw">' + IC.warn + '<span><b>Prenotato alle ' + esc(String(p.ora).slice(0, 5)) + '</b> per ' + esc(p.nome) + ' (' + p.coperti + '): rischia di aspettare circa ' + conflitto(s, t) + '′. Valuta un altro tavolo per loro.</span></div>'; })(prossimaPren(t)) : '') +
      ospHTML(s) +
      (s.allergie && s.allergie.length ? '<div class="sp-alw">' + IC.warn + '<span><b>Allergie:</b> ' + s.allergie.map(esc).join(', ') + '</span></div>' : '') +
      (s.note ? '<p class="sp-note">' + esc(s.note) + '</p>' : '') +
      (uscite(rr).length > 1 ? '<div class="sp-prog" aria-label="Avanzamento delle uscite">' + uscite(rr).map(function (x) { return '<span class="u-' + x.k + '"><i></i>' + portataBreve(x.p) + '</span>'; }).join('') + '</div>' : '') +
      (keys.length ? keys.map(function (p) {
        var list = porte[p], att = list.filter(function (r) { return r.stato === 'attesa'; }).length, mar = list.filter(function (r) { return r.stato === 'marcia'; }).length;
        var act = att ? '<button type="button" class="btn sm pri sp-mar" data-mar="' + p + '">' + IC.fire + 'Marcia</button>' : mar ? '<button type="button" class="btn sm okb" data-srv="' + p + '">' + IC.check + 'Servita</button>' : '<span class="sp-done">' + IC.check + 'servita</span>';
        var ag = p === 0 ? '' : list.reduce(function (a, r) { return !a || (r.marcia_il && r.marcia_il < a) ? r.marcia_il : a; }, null);
        var tk = p > 0 ? '<button type="button" class="icb sp-tk" data-tk="' + p + '" aria-label="Ticket della ' + portataLbl(p) + ' per la cucina">' + IC.print + '</button>' : '';
        var rip = p === 0 && s.stato !== 'conto' ? '<button type="button" class="btn sm sp-rip" id="rip" title="Ripeti l’ultimo giro di bevande">↻ Ancora</button>' : '';
        return '<section class="sp-por' + (att ? ' att' : mar ? ' mar' : ' srv') + '"><header><b>' + portataLbl(p) + '</b>' + (mar && ag ? '<small>in marcia da ' + dur(ag) + '</small>' : '') + tk + rip + act + '</header>' +
          list.map(function (r) {
            var al = allergRiga(r, s);
            return '<button type="button" class="sp-r r-' + r.stato + '" data-r="' + r.id + '"><span class="sp-q">' + r.qta + '×</span><span class="sp-n">' + (r.posto ? '<em class="sp-ps">P' + r.posto + '</em>' : '') + esc(r.nome) + (r.note ? '<small>' + esc(r.note) + '</small>' : '') + (al.length ? '<small class="bad">' + IC.warn + ' contiene ' + al.map(esc).join(', ') + '</small>' : '') + (r.omaggio ? '<small class="sp-om">offerto · ' + esc(r.omaggio) + '</small>' : '') + '</span><span class="sp-p">' + (r.omaggio && r.prezzo != null ? '<s>' + eur(r.qta * r.prezzo) + '</s>' : r.prezzo != null && !(+r.prezzo === 0 && /^Percorso · /.test(r.note || '')) ? eur(r.qta * r.prezzo) : '') + '</span></button>';
          }).join('') + '</section>';
      }).join('') : '<div class="sp-none"><p>Nessuna comanda ancora.</p></div>');
    var lead = canLead();
    foot.hidden = false;
    foot.innerHTML = s.stato === 'conto'
      ? '<div class="sp-conto"><span><small>Conto</small><b>' + eur(s.totale != null ? s.totale : tot) + '</b></span><button class="btn icb" id="preC" aria-label="Pre-conto">' + IC.print + '</button><button class="btn" id="riapri">Riapri</button><button class="btn pri" id="chiudi">' + IC.check + 'Pagato…</button></div>'
      : '<div class="sp-ft"><button class="btn pri" id="addC">' + IC.plus + 'Comanda</button><button class="btn" id="conto">' + IC.euro + 'Conto</button><button class="btn icb" id="more" aria-label="Altro">⋯</button></div>';
    body.scrollTop = sy;
    qa(body, '[data-mar]').forEach(function (b) { b.onclick = function () { marcia(s, +b.dataset.mar); }; });
    qa(body, '[data-srv]').forEach(function (b) { b.onclick = function () { b.disabled = true; servita(s, +b.dataset.srv); }; });
    if (q(body, '#rip')) q(body, '#rip').onclick = function () { ripeti(s, t); };
    qa(body, '[data-r]').forEach(function (b) { b.onclick = function () { rigaSheet(s, rr.filter(function (r) { return r.id === b.dataset.r; })[0], t.id); }; });
    qa(body, '[data-tk]').forEach(function (b) { b.onclick = function () { ticketSheet(s, t, +b.dataset.tk); }; });
    if ($('preC')) $('preC').onclick = function () { preconto(s, t); };
    q(body, '#eCop').onclick = function () { sedutaEdit(s, t); };
    if ($('addC')) $('addC').onclick = function () { cartaPicker(s); };
    if ($('conto')) $('conto').onclick = function () {
      var aperte = rr.filter(function (r) { return r.stato !== 'servito' && r.portata > 0; }).length;
      if (aperte && !confirm('Ci sono ancora ' + aperte + ' piatti non serviti. Chiedere il conto lo stesso?')) return;
      rpc('sv_conto', { p_seduta: s.id }).then(function (x) { Object.assign(s, x); vib(10); soft(); return load(); }).then(soft).catch(fail);
    };
    if ($('riapri')) $('riapri').onclick = function () { rpc('sv_riapri', { p_seduta: s.id }).then(function (x) { Object.assign(s, x); soft(); return load(); }).then(soft).catch(fail); };
    if ($('chiudi')) $('chiudi').onclick = function () { chiudiSheet(s, t, tot); };
    if ($('more')) $('more').onclick = function () { altroSheet(s, t, lead); };
  }
  function allergRiga(r, s) {
    if (!s.allergie || !s.allergie.length || !r.carta_id) return [];
    var c = S.carta.filter(function (x) { return x.id === r.carta_id; })[0]; if (!c) return [];
    return (c.allergeni || []).filter(function (a) { return s.allergie.indexOf(a) > -1; });
  }
  function marcia(s, p, o) {
    vib(14);
    var now = new Date().toISOString(), ids = [], pm = s.portata_marcia, mi = s.marcia_il;
    righeDi(s).forEach(function (r) { if (r.stato === 'attesa' && r.portata <= p) { r.stato = 'marcia'; r.marcia_il = now; ids.push(r.id); } });
    soft();
    var t = S.tavoli.filter(function (x) { return x.id === s.tavolo_id; })[0] || { num: s.tavolo_num };
    if (p > 0 && lsGet('sv_tk_auto:' + S.ws)) stampa(ticketHTML(s, p));
    return rpc('sv_marcia', { p_seduta: s.id, p_portata: p }).then(function (n) {
      var und = { label: 'Annulla', fn: o && o.undo ? o.undo : function () { annullaMarcia(s, ids, pm, mi); } };
      toast(o && o.msg ? o.msg : portataLbl(p) + ' in marcia' + (n ? ' · ' + n + (n === 1 ? ' piatto' : ' piatti') : ''), false, [und].concat(p > 0 ? [{ label: 'Ticket', fn: function () { ticketSheet(s, t, p); } }] : []));
      return load();
    }).then(soft).catch(function (e) { fail(e); load().then(soft); });
  }
  /* ── annullare subito dopo: marcia, servita, riga tolta, comanda battuta ── */
  function patchRighe(ids, body) { return rest('sv_righe?id=in.(' + ids.join(',') + ')', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: body }); }
  function annullaMarcia(s, ids, pm, mi) {
    if (!ids.length) return;
    righeDi(s).forEach(function (r) { if (ids.indexOf(r.id) > -1) { r.stato = 'attesa'; r.marcia_il = null; } });
    s.portata_marcia = pm || 0; s.marcia_il = mi || null; soft();
    patchRighe(ids, { stato: 'attesa', marcia_il: null })
      .then(function () { return rest('sv_sedute?id=eq.' + s.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { portata_marcia: pm || 0, marcia_il: mi || null } }); })
      .then(function () { toast('Marcia annullata'); return load(); }).then(soft).catch(fail);
  }
  function servita(s, p) {
    vib();
    var prima = righeDi(s).filter(function (r) { return r.portata === p && r.stato !== 'servito'; }).map(function (r) { return { r: r, stato: r.stato, mi: r.marcia_il }; });
    var now = new Date().toISOString();
    prima.forEach(function (x) { x.r.stato = 'servito'; x.r.servito_il = now; x.r.marcia_il = x.r.marcia_il || now; }); soft();
    rpc('sv_servito', { p_seduta: s.id, p_portata: p }).then(function () {
      toast(portataLbl(p) + ' servita', false, { label: 'Annulla', fn: function () {
        prima.forEach(function (x) { x.r.stato = x.stato; x.r.servito_il = null; x.r.marcia_il = x.mi; }); soft();
        var m = prima.filter(function (x) { return x.stato === 'marcia'; }).map(function (x) { return x.r.id; }), a = prima.filter(function (x) { return x.stato === 'attesa'; }).map(function (x) { return x.r.id; });
        Promise.all([m.length ? patchRighe(m, { stato: 'marcia', servito_il: null }) : null, a.length ? patchRighe(a, { stato: 'attesa', servito_il: null, marcia_il: null }) : null])
          .then(function () { toast('Di nuovo in marcia'); return load(); }).then(soft).catch(fail);
      } });
      return load();
    }).then(soft).catch(function (e) { fail(e); load().then(soft); });
  }
  // ripeti il giro: le bevande battute insieme all'ultima (entro 3 minuti), di nuovo in comanda e subito in marcia
  function ultimoGiro(s) {
    var l = righeDi(s).filter(function (r) { return r.portata === 0 && !isCop(r) && !/^Percorso · /.test(r.note || ''); }); if (!l.length) return [];
    var t0 = Math.max.apply(null, l.map(function (r) { return new Date(r.created_at).getTime(); }));
    return l.filter(function (r) { return t0 - new Date(r.created_at).getTime() < 180000; });
  }
  function ripeti(s, t) {
    var g = ultimoGiro(s), fuori = [];
    var items = g.filter(function (r) { var c = cartaDi(r.carta_id); if (c && (c.attivo === false || (c.rimasti != null && c.rimasti < r.qta))) { fuori.push(r.nome); return false; } return true; })
      .map(function (r) { return { carta_id: r.carta_id, nome: r.nome, qta: r.qta, prezzo: r.prezzo, portata: 0, posto: r.posto, note: r.note }; });
    if (!items.length) { toast(g.length ? 'Finito: ' + fuori.join(', ') : 'Nessun giro da ripetere', true); return; }
    aggiungi(s, items, t.id, 0, { msg: 'Di nuovo: ' + items.map(function (b) { return b.qta + '× ' + b.nome; }).join(', ') + (fuori.length ? ' · finito ' + fuori.join(', ') : '') });
  }
  /* ── l'ospite del tavolo (dalla prenotazione): visite, preferenze, occasione, cosa prende di solito ── */
  function ospiteDi(s) {
    S.ospT = S.ospT || {};
    if (S.ospT[s.id] !== undefined) return S.ospT[s.id];
    S.ospT[s.id] = null;
    var m = lsGet('wl_core_mods:' + S.ws); if (m && m.prenotazioni === false) return null;
    rawRest('pr_prenotazioni?select=id,ospite_id,occasione,tipo,note&seduta_id=eq.' + s.id + '&limit=1').then(function (p) {
      p = p && p[0]; if (!p) return;
      if (!p.ospite_id) { S.ospT[s.id] = { p: p }; soft(); return; }
      return Promise.all([rawRest('pr_ospiti?select=id,nome,visite,ultima_visita,preferenze,vip,note&id=eq.' + p.ospite_id), rpc('pr_ospite_storia', { p_ospite: p.ospite_id }).catch(function () { return null; })])
        .then(function (r) { S.ospT[s.id] = { p: p, o: (r[0] || [])[0] || {}, st: r[1] || {} }; soft(); });
    }).catch(function () {});
    return null;
  }
  function ospHTML(s) {
    var x = ospiteDi(s); if (!x) return '';
    var p = x.p || {}, o = x.o || {}, st = x.st || {}, b = [];
    if (o.vip || p.tipo === 'vip') b.push('<b class="sp-vip">VIP</b>');
    if (x.o) b.push(+o.visite ? (+o.visite + 1) + 'ª visita' + (o.ultima_visita ? ' · ultima il ' + new Date(o.ultima_visita).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }) : '') : 'prima volta');
    if (+st.no_show) b.push('<span class="bad">' + st.no_show + ' no show</span>');
    if (p.occasione) b.push('🎉 ' + esc(p.occasione));
    var abit = (st.piatti || []).slice(0, 3).map(function (z) { return z.nome; }).concat((st.bevande || []).slice(0, 2).map(function (z) { return z.nome; }));
    var righe = [o.preferenze ? '<small><b>Preferenze</b> ' + esc(o.preferenze) + '</small>' : '', abit.length ? '<small><b>Di solito</b> ' + abit.map(esc).join(', ') + '</small>' : '', o.note ? '<small>' + esc(o.note) + '</small>' : ''].filter(Boolean).join('');
    if (!b.length && !righe) return '';
    return '<div class="sp-osp"><div>' + b.join(' · ') + '</div>' + righe + '</div>';
  }
  /* ── il diario del tavolo: cosa è successo e quanto è passato tra una cosa e l'altra ── */
  function diarioSheet(s, t) {
    var ev = [{ at: s.aperta_il, txt: 'Aperto · ' + s.coperti + ' coperti' + (s.nome ? ' · ' + s.nome : '') }];
    var rr = righeDi(s).filter(function (r) { return !isCop(r) && !(/^Percorso · /.test(r.note || '') && +r.prezzo === 0); }), com = {};
    rr.forEach(function (r) { var k = String(r.created_at).slice(0, 16); (com[k] = com[k] || []).push(r); });
    Object.keys(com).forEach(function (k) { var l = com[k]; ev.push({ at: l[0].created_at, txt: 'Comanda: ' + l.map(function (r) { return r.qta + '× ' + r.nome; }).join(', ') }); });
    var by = {}; rr.forEach(function (r) { if (r.portata > 0) (by[r.portata] = by[r.portata] || []).push(r); });
    Object.keys(by).forEach(function (p) {
      var l = by[p], m = l.map(function (r) { return r.marcia_il; }).filter(Boolean).sort()[0], sv = l.every(function (r) { return r.servito_il; }) ? l.map(function (r) { return r.servito_il; }).sort().pop() : null;
      if (m) ev.push({ at: m, txt: portataLbl(+p) + ' in marcia', k: 'm' });
      if (sv) ev.push({ at: sv, txt: portataLbl(+p) + ' servita', k: 's' });
    });
    rr.filter(function (r) { return r.omaggio; }).forEach(function (r) { ev.push({ at: null, txt: 'Offerto: ' + r.qta + '× ' + r.nome + ' (' + r.omaggio + ')' }); });
    if (s.conto_il) ev.push({ at: s.conto_il, txt: 'Conto chiesto · ' + eur(s.totale != null ? s.totale : totS(s)), k: 'c' });
    ev.sort(function (a, b) { return !a.at ? 1 : !b.at ? -1 : new Date(a.at) - new Date(b.at); });
    var prev = null;
    sheet('<small class="sp-k">Tavolo ' + esc(t.num) + '</small><h3 class="fd sp-h">Diario del tavolo</h3>' +
      '<p class="hint">A tavola da ' + dur(s.aperta_il) + ' · si libera verso le ' + hhmm(liberaAlle(s).toISOString()) + ' (in media ' + durataMedia(s.coperti) + '′ per ' + (s.coperti <= 2 ? 'due' : s.coperti <= 4 ? 'quattro' : 'tavoli grandi') + ')</p>' +
      '<ol class="sp-diario">' + ev.map(function (e) {
        var d = e.at && prev ? Math.round((new Date(e.at) - new Date(prev)) / 60000) : null; if (e.at) prev = e.at;
        return '<li class="' + (e.k || '') + '"><b>' + (e.at ? hhmm(e.at) : '—') + '</b><span>' + esc(e.txt) + '</span>' + (d != null && d > 0 ? '<small>+' + d + '′</small>' : '') + '</li>';
      }).join('') + '</ol>', function () {});
  }
  function rigaSheet(s, r, tid) {
    if (!r) return;
    var lead = canLead(), mia = r.created_by === S.uid && r.stato === 'attesa';
    var d = { qta: r.qta, portata: r.portata, posto: r.posto || 0 };
    var w = sheet('<small class="sp-k">Tavolo ' + esc(s.tavolo_num) + ' · ' + portataLbl(r.portata) + '</small><h3 class="fd sp-h">' + esc(r.nome) + '</h3>' +
      '<p class="hint">' + (r.stato === 'attesa' ? 'In attesa di marcia' : r.stato === 'marcia' ? 'In marcia dalle ' + hhmm(r.marcia_il) : 'Servito alle ' + hhmm(r.servito_il)) + '</p>' +
      '<label class="fld"><span>Quantità</span>' + stepper('rQ', r.qta, 1, 99) + '</label>' +
      '<label class="fld"><span>Uscita</span></label>' + seg('rP', r.portata, [0, 1, 2, 3, 4, 5].map(function (p) { return [p, portataBreve(p)]; })) +
      '<label class="fld"><span>Posto al tavolo</span></label>' + seg('rS', d.posto, postiOpz(s)) +
      fld('Nota per la cucina', '<input id="rN" maxlength="120" value="' + esc(r.note || '') + '" placeholder="Senza cipolla, cottura media, mezza porzione…">') + notePills('rNp') +
      (lead && r.prezzo != null && +r.prezzo > 0 ? (r.omaggio ? '<div class="sp-omb"><span>Offerto · <b>' + esc(r.omaggio) + '</b></span><button type="button" class="btn sm" id="rOmX">Rimetti sul conto</button></div>'
        : '<label class="fld"><span>Offri (resta in comanda, non va sul conto)</span></label><div class="pills" id="rOm">' + ['Compleanno', 'Attesa lunga', 'Errore', 'Cliente abituale', 'Ospite della casa', 'Altro…'].map(function (m) { return '<button type="button" class="pill" data-om="' + esc(m) + '">' + esc(m) + '</button>'; }).join('') + '</div>') : '') +
      '<div class="row sp-acts"><button class="btn pri" id="rOk">Salva</button>' + (lead || mia ? '<button class="btn danger" id="rDel">' + IC.trash + 'Togli</button>' : '') + '</div>',
    function (sh) {
      bindStepper(sh, 'rQ'); bindSeg(sh, 'rP', function (v) { d.portata = +v; }); bindSeg(sh, 'rS', function (v) { d.posto = +v; });
      bindNotePills(sh, 'rNp', q(sh, '#rN'));
      q(sh, '#rOk').onclick = function () {
        var body = { qta: stpVal(sh, 'rQ'), portata: d.portata, posto: d.posto || null, note: q(sh, '#rN').value.trim() || null };
        Object.assign(r, body);
        rest('sv_righe?id=eq.' + r.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: body }).then(function () { back(); return load(); }).then(soft).catch(fail);
      };
      if (q(sh, '#rDel')) q(sh, '#rDel').onclick = function () {
        if (r.stato !== 'attesa' && !confirm(r.nome + ' è già ' + (r.stato === 'marcia' ? 'in marcia' : 'servito') + ': toglierlo dal conto?')) return;
        S.righe = S.righe.filter(function (x) { return x.id !== r.id; });
        var copia = {}; ['id', 'owner_id', 'seduta_id', 'carta_id', 'nome', 'qta', 'prezzo', 'portata', 'posto', 'note', 'stato', 'created_at', 'created_by', 'marcia_il', 'servito_il'].forEach(function (k) { if (r[k] !== undefined) copia[k] = r[k]; });
        if (r.omaggio) copia.omaggio = r.omaggio;
        rest('sv_righe?id=eq.' + r.id, { method: 'DELETE' }).then(function () {
          back(); toast('Tolto ' + r.nome, false, { label: 'Annulla', fn: function () { S.righe.push(r); soft(); rest('sv_righe', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: copia }).then(function () { toast('Rimesso ' + r.nome); return load(); }).then(soft).catch(fail); } });
          return load();
        }).then(soft).catch(fail);
      };
      function offri(m) {
        rpc('sv_omaggio', { p_riga: r.id, p_motivo: m }).then(function (x) {
          r.omaggio = x ? x.omaggio : m; back(); vib(8);
          toast(m == null ? r.nome + ' di nuovo sul conto' : 'Offerto: ' + r.nome, false, m == null ? null : { label: 'Annulla', fn: function () { rpc('sv_omaggio', { p_riga: r.id, p_motivo: null }).then(function () { r.omaggio = null; return load(); }).then(soft).catch(fail); } });
          return load();
        }).then(soft).catch(fail);
      }
      qa(sh, '[data-om]').forEach(function (b) { b.onclick = function () { var m = b.dataset.om; if (m === 'Altro…') { m = prompt('Perché lo offrite?', ''); if (m == null) return; m = m.trim() || 'Offerto'; } offri(m); }; });
      if (q(sh, '#rOmX')) q(sh, '#rOmX').onclick = function () { offri(null); };
    });
    function back() { closeSheet(true); tavoloSheet(tid); }
    return w;
  }
  function sedutaEdit(s, t) {
    var al = (s.allergie || []).slice();
    sheet('<small class="sp-k">Tavolo ' + esc(t.num) + '</small><h3 class="fd sp-h">Coperti e ospiti</h3>' +
      '<label class="fld"><span>Coperti</span>' + stepper('eC', s.coperti, 1, 60) + '</label>' +
      fld('Nome', '<input id="eN" maxlength="60" value="' + esc(s.nome || '') + '">') +
      '<label class="fld"><span>Allergie e intolleranze</span></label>' + allergPills(al) +
      fld('Note', '<input id="eNo" maxlength="140" value="' + esc(s.note || '') + '">') +
      '<button class="btn pri wide" id="eOk">Salva</button>',
    function (sh) {
      bindStepper(sh, 'eC'); bindAllerg(sh, al);
      q(sh, '#eOk').onclick = function () {
        var body = { coperti: stpVal(sh, 'eC'), nome: q(sh, '#eN').value.trim() || null, note: q(sh, '#eNo').value.trim() || null, allergie: al };
        Object.assign(s, body);
        rest('sv_sedute?id=eq.' + s.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: body }).then(function () { closeSheet(true); tavoloSheet(t.id); return load(); }).then(soft).catch(fail);
      };
    });
  }
  function altroSheet(s, t, lead) {
    var liberi = S.tavoli.filter(function (x) { return x.id !== t.id && !sedutaDi(x); });
    sheet('<small class="sp-k">Tavolo ' + esc(t.num) + '</small><h3 class="fd sp-h">Altro</h3>' +
      '<div class="sp-menu"><button type="button" id="aCop">' + IC.user + '<span><b>Coperti, nome e allergie</b><small>' + s.coperti + ' coperti' + (s.nome ? ' · ' + esc(s.nome) : '') + '</small></span></button>' +
      '<button type="button" id="aSp">' + IC.move + '<span><b>Sposta su un altro tavolo</b><small>' + liberi.length + ' tavoli liberi</small></span></button>' +
      '<button type="button" id="aUn">' + IC.link + '<span><b>Unisci con un altro tavolo</b><small>tavoli avvicinati, amici arrivati dopo</small></span></button>' +
      '<button type="button" id="aSr">' + IC.split + '<span><b>Sposta alcuni piatti</b><small>su un altro tavolo aperto</small></span></button>' +
      '<button type="button" id="aPc">' + IC.print + '<span><b>Pre-conto</b><small>da stampare o mandare</small></span></button>' +
      '<button type="button" id="aDi">' + IC.comande + '<span><b>Diario del tavolo</b><small>aperto alle ' + hhmm(s.aperta_il) + ' · comande, marce e minuti tra le uscite</small></span></button>' +
      '<button type="button" id="aFc">' + IC.plus + '<span><b>Fuori carta</b><small>un piatto o una bevanda che non è in carta</small></span></button>' +
      '<button type="button" id="aCh">' + IC.check + '<span><b>Chiudi il tavolo</b><small>conto pagato o tavolo da liberare</small></span></button></div>' +
      '<div id="spList" class="sp-sposta" hidden>' + S.zone.map(function (z) {
        var l = liberi.filter(function (x) { return x.zona_id === z.id; }); if (!l.length) return '';
        return '<h4 class="h3">' + esc(z.nome) + '</h4><div class="pills">' + l.map(function (x) { return '<button type="button" class="pill" data-to="' + x.id + '">' + esc(x.num) + ' <small>' + x.posti + 'p</small></button>'; }).join('') + '</div>';
      }).join('') + '</div>',
    function (sh) {
      q(sh, '#aCop').onclick = function () { sedutaEdit(s, t); };
      q(sh, '#aSp').onclick = function () { var l = q(sh, '#spList'); l.hidden = !l.hidden; };
      q(sh, '#aFc').onclick = function () { fuoriCarta(s, t); };
      q(sh, '#aUn').onclick = function () { unisciSheet(s, t); };
      q(sh, '#aSr').onclick = function () { spostaPiatti(s, t); };
      q(sh, '#aPc').onclick = function () { preconto(s, t); };
      q(sh, '#aDi').onclick = function () { diarioSheet(s, t); };
      q(sh, '#aCh').onclick = function () { chiudiSheet(s, t, totS(s)); };
      qa(sh, '[data-to]').forEach(function (b) {
        b.onclick = function () {
          var to = S.tavoli.filter(function (x) { return x.id === b.dataset.to; })[0];
          rpc('sv_sposta', { p_seduta: s.id, p_tavolo: to.id }).then(function (x) { Object.assign(s, x); t.da_riapparecchiare = true; toast('Spostato sul tavolo ' + to.num); closeSheet(true); tavoloSheet(to.id); return load(); }).then(soft).catch(fail);
        };
      });
    });
  }
  function fuoriCarta(s, t) {
    var d = { portata: 1 };
    sheet('<small class="sp-k">Tavolo ' + esc(t.num) + '</small><h3 class="fd sp-h">Fuori carta</h3>' +
      fld('Cosa', '<input id="fN" maxlength="80" placeholder="Es. Crudo del giorno, bottiglia di Greco…">') +
      '<div class="grid2">' + fld('Prezzo', '<input id="fP" inputmode="decimal" placeholder="€">') + '<label class="fld"><span>Quantità</span>' + stepper('fQ', 1, 1, 99) + '</label></div>' +
      '<label class="fld"><span>Uscita</span></label>' + seg('fU', 1, [0, 1, 2, 3, 4, 5].map(function (p) { return [p, portataBreve(p)]; })) +
      '<button class="btn pri wide" id="fOk">Aggiungi alla comanda</button>',
    function (sh) {
      bindStepper(sh, 'fQ'); bindSeg(sh, 'fU', function (v) { d.portata = +v; });
      q(sh, '#fOk').onclick = function () {
        var n = q(sh, '#fN').value.trim(); if (!n) { q(sh, '#fN').focus(); return; }
        aggiungi(s, [{ nome: n, qta: stpVal(sh, 'fQ'), prezzo: num(q(sh, '#fP').value), portata: d.portata, carta_id: null }], t.id);
      };
      setTimeout(function () { q(sh, '#fN').focus(); }, 300);
    });
  }
  /* ── il conto: sconto, divisione (alla romana o per posto), mancia, pre-conto ── */
  // quanto tocca a ogni posto: i piatti col posto vanno a quel posto, quelli «per la tavola» si dividono fra tutti
  function perPosto(s, netto, tot) {
    var n = Math.max(1, +s.coperti || 1), quote = [], comune = 0, f = tot ? netto / tot : 1;
    for (var i = 1; i <= n; i++) quote.push(0);
    righeDi(s).forEach(function (r) { var v = val(r); if (r.posto && r.posto <= n) quote[r.posto - 1] += v; else comune += v; });
    return quote.map(function (v) { return Math.round((v + comune / n) * f * 100) / 100; });
  }
  function chiudiSheet(s, t, tot) {
    var dovuto = s.totale != null ? +s.totale : tot, d = { sc: 0, scE: 0, modo: 'unico', n: +s.coperti || 2 };
    var conPosti = righeDi(s).some(function (r) { return r.posto; });
    sheet('<small class="sp-k">Tavolo ' + esc(t.num) + (s.nome ? ' · ' + esc(s.nome) : '') + ' · ' + s.coperti + ' coperti</small><h3 class="fd sp-h">Il conto</h3>' +
      '<div class="sp-bill"><span>' + (s.totale != null && +s.totale !== tot ? 'Conto' : 'Dalle comande') + '</span><b>' + eur(dovuto) + '</b></div>' +
      '<label class="fld"><span>Sconto</span></label><div class="sp-sc">' + seg('cSc', 0, [[0, 'No'], [5, '5%'], [10, '10%'], [15, '15%'], [20, '20%']]) + '<input id="cSe" inputmode="decimal" placeholder="€" aria-label="Sconto in euro"></div>' +
      '<label class="fld"><span>Dividi</span></label>' + seg('cDv', 'unico', [['unico', 'Unico']].concat([['romana', 'Alla romana']]).concat(conPosti ? [['posto', 'Per posto']] : [])) +
      '<div id="cDiv"></div>' +
      '<div class="grid2">' + fld('Incassato', '<input id="cT" inputmode="decimal" value="' + String(Math.round(dovuto * 100) / 100).replace('.', ',') + '">') + fld('Mancia', '<input id="cM" inputmode="decimal" placeholder="€ 0">', 'non entra nell’incasso') + '</div>' +
      '<p class="hint">Il tavolo passa a «da riapparecchiare» finché qualcuno non lo segna pronto.</p>' +
      (osOn() ? '<button class="btn wide sp-incam" id="cCam">🛎 Addebita in camera' + (s.camera ? ' ' + esc(s.camera) : '') + '</button>' : '') +
      '<div class="row sp-acts"><button class="btn" id="cPre">' + IC.print + 'Pre-conto</button><button class="btn pri sp-big" id="cOk">' + IC.check + 'Pagato, libera</button></div>',
    function (sh) {
      var cT = q(sh, '#cT'), toccato = false;
      cT.oninput = function () { toccato = true; };
      function netto() { var v = d.scE ? Math.max(0, dovuto - d.scE) : dovuto * (1 - d.sc / 100); return Math.round(v * 100) / 100; }
      function paint() {
        var nt = netto(), box = q(sh, '#cDiv'), h = '';
        if (nt !== dovuto) h += '<div class="sp-bill sm"><span>Dopo lo sconto</span><b>' + eur(nt) + '</b></div>';
        if (d.modo === 'romana') h += '<div class="sp-split"><label class="fld"><span>In quanti</span>' + stepper('cN', d.n, 1, 60) + '</label><div class="sp-quota"><small>a testa</small><b>' + eur(Math.round(nt / d.n * 100) / 100) + '</b></div></div>';
        if (d.modo === 'posto') h += '<div class="sp-posq">' + perPosto(s, nt, dovuto).map(function (v, i) { return '<span><small>P' + (i + 1) + '</small><b>' + eur(v) + '</b></span>'; }).join('') + '</div><p class="hint">I piatti «per la tavola» sono divisi fra tutti i posti.</p>';
        box.innerHTML = h;
        if (q(sh, '#cN')) bindStepper(sh, 'cN', function (v) { d.n = v; paint(); });
        if (!toccato) cT.value = String(nt).replace('.', ',');
      }
      bindSeg(sh, 'cSc', function (v) { d.sc = +v; d.scE = 0; q(sh, '#cSe').value = ''; paint(); });
      q(sh, '#cSe').oninput = function () { d.scE = num(this.value) || 0; if (d.scE) { d.sc = 0; qa(sh, '#cSc button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === '0'); }); } paint(); };
      bindSeg(sh, 'cDv', function (v) { d.modo = v; paint(); });
      q(sh, '#cPre').onclick = function () { preconto(s, t, { netto: netto(), modo: d.modo, n: d.n }); };
      if (q(sh, '#cCam')) q(sh, '#cCam').onclick = function () { camSheet(s, t, dovuto); };
      q(sh, '#cOk').onclick = function () {
        var v = num(cT.value), m = num(q(sh, '#cM').value), sc = Math.max(0, Math.round((dovuto - (v != null ? v : netto())) * 100) / 100); this.disabled = true;
        rpc('sv_paga', { p_seduta: s.id, p_totale: v, p_sconto: sc || null, p_mancia: m || null }).then(function () {
          vib(16); S.chiusura = null; S.sedute = S.sedute.filter(function (x) { return x.id !== s.id; }); t.da_riapparecchiare = true;
          S.oggi.incasso = (+S.oggi.incasso || 0) + (v != null ? v : dovuto); S.oggi.coperti = (+S.oggi.coperti || 0) + s.coperti;
          closeSheet(); view(); toast('Tavolo ' + t.num + ' chiuso · ' + eur(v != null ? v : dovuto) + (m ? ' + mancia ' + eur(m) : ''), false, { label: 'Annulla', fn: function () { toast('Per riaprirlo, aprilo di nuovo dalla mappa', true); } });
          return load();
        }).then(soft).catch(function (e) { fail(e); q(sh, '#cOk').disabled = false; });
      };
      paint();
    });
  }

  /* ── il conto in camera (modulo Ospitalità): l'ospite in casa, la cena inclusa nel pacchetto, il resto sul conto della camera ── */
  function osOn() { var m = lsGet('wl_core_mods:' + S.ws); return !!(m && m.ospitalita === true); }
  function camSheet(s, t, dovuto) {
    // il pasto e il giorno sono quelli dell'apertura del tavolo (una cena chiusa dopo mezzanotte resta la cena di ieri)
    var ap = s.aperta_il ? new Date(s.aperta_il) : new Date(), p2 = function (n) { return (n < 10 ? '0' : '') + n; };
    var g = ap.getFullYear() + '-' + p2(ap.getMonth() + 1) + '-' + p2(ap.getDate()), pr = ap.getHours() < 16 ? 'pranzo' : 'cena';
    var bev = Math.round(righeDi(s).filter(function (r) { return +r.portata === 0; }).reduce(function (a, r) { return a + val(r); }, 0) * 100) / 100;
    sheet('<small class="sp-k">Tavolo ' + esc(t.num) + ' · ' + eur(dovuto) + '</small><h3 class="fd sp-h">Addebita in camera</h3><div class="sp-rc-wait"><span class="spin"></span><p>Cerco gli ospiti in casa…</p></div>', function (sh) {
      rpc('os_in_casa', { p_owner: S.ws, p_giorno: g }).then(function (l) {
        l = l || [];
        var d = { id: s.soggiorno_id || (l.length === 1 ? l[0].id : null), voce: undefined, add: null };
        function incl(x) {
          return (x.voci || []).filter(function (v) {
            if (v.tipo !== pr && v.tipo !== 'credito') return false;
            if (v.quando === 'una_volta') return (x.usati || []).indexOf(v.k) < 0;
            if (v.quando === 'ogni_giorno') return g >= x.arrivo && g < x.partenza && (x.usati_oggi || []).indexOf(v.k) < 0;
            return false;
          });
        }
        function paint() {
          var x = l.filter(function (y) { return y.id === d.id; })[0], inc = x ? incl(x) : [];
          if (d.voce === undefined) d.voce = inc.length ? inc[0].k : null;
          if (d.voce && !inc.some(function (v) { return v.k === d.voce; })) d.voce = null;
          var add = d.voce ? (d.add != null ? d.add : bev) : dovuto;
          q(sh, '.sh-body').innerHTML = '<small class="sp-k">Tavolo ' + esc(t.num) + ' · ' + eur(dovuto) + '</small><h3 class="fd sp-h">Addebita in camera</h3>' +
            (l.length ? '<div class="panel sp-carta sp-cams">' + l.map(function (y) { return '<button type="button" class="sp-ci2' + (y.id === d.id ? ' on' : '') + '" data-so="' + y.id + '"><b class="sp-cn">' + esc(y.camera || '—') + '</b><span class="sp-n"><b>' + esc(y.nome) + '</b><small>' + esc([y.pacchetto, (y.allergie || []).length ? 'allergie: ' + y.allergie.join(', ') : ''].filter(Boolean).join(' · ')) + '</small></span>' + (y.id === d.id ? IC.check : '') + '</button>'; }).join('') + '</div>'
              : '<p class="hint">Nessun ospite risulta in casa: fai il check-in nel modulo Ospitalità.</p>') +
            (x && inc.length ? '<label class="fld"><span>Incluso nel pacchetto</span></label><div class="pills sp-incl"><button type="button" class="pill' + (!d.voce ? ' on' : '') + '" data-v="">No, tutto in camera</button>' + inc.map(function (v) { return '<button type="button" class="pill' + (d.voce === v.k ? ' on' : '') + '" data-v="' + esc(v.k) + '">' + esc(v.nome) + (v.valore ? ' (fino a ' + eur(v.valore) + ')' : '') + '</button>'; }).join('') + '</div>' +
              (d.voce ? fld('Da addebitare comunque', '<input id="kAdd" inputmode="decimal" value="' + String(add).replace('.', ',') + '">', 'di solito le bevande: ' + eur(bev)) : '') : '') +
            (x ? '<div class="sp-bill"><span>Sul conto della camera ' + esc(x.camera || '') + '</span><b>' + eur(add) + '</b></div>' + (d.voce ? '<p class="hint">Incluso nel pacchetto: ' + eur(Math.max(0, dovuto - add)) + '. Il tavolo si chiude come pagato.</p>' : '<p class="hint">Il tavolo si chiude come pagato e il conto va in camera.</p>') +
              '<button class="btn pri wide" id="kOk">🛎 Addebita alla camera ' + esc(x.camera || '') + '</button>' : '');
          qa(sh, '[data-so]').forEach(function (b) { b.onclick = function () { d.id = b.dataset.so; d.voce = undefined; d.add = null; paint(); }; });
          qa(sh, '.sp-incl [data-v]').forEach(function (b) { b.onclick = function () { d.voce = b.dataset.v || null; d.add = null; paint(); }; });
          if (q(sh, '#kAdd')) q(sh, '#kAdd').oninput = function () { var n = num(this.value); d.add = n == null ? 0 : Math.max(0, n); var bb = q(sh, '.sp-bill b'); if (bb) bb.textContent = eur(d.add); };
          if (q(sh, '#kOk')) q(sh, '#kOk').onclick = function () {
            this.disabled = true;
            rpc('os_tavolo_in_camera', { p_seduta: s.id, p_soggiorno: d.id, p_voce: d.voce || null, p_addebito: d.voce ? (d.add != null ? d.add : bev) : null, p_giorno: g }).then(function (r) {
              vib(16); S.chiusura = null; S.sedute = S.sedute.filter(function (y) { return y.id !== s.id; }); t.da_riapparecchiare = true;
              closeSheet(); view(); toast('Tavolo ' + t.num + ' in camera ' + (r.camera || '') + ' · ' + eur(r.addebitato) + (+r.incluso ? ' (incluso ' + eur(r.incluso) + ')' : ''));
              return load();
            }).then(soft).catch(function (e) { fail(e); var b = q(sh, '#kOk'); if (b) b.disabled = false; });
          };
        }
        paint();
      }).catch(function (e) { q(sh, '.sh-body').innerHTML = '<h3 class="fd sp-h">Addebita in camera</h3><div class="notice bad">' + esc(errText(e)) + '</div>'; });
    });
  }

  /* ── stampa: ticket per la cucina e pre-conto (stampante del telefono o del tablet, o condivisione) ── */
  function stampa(html) {
    var d = $('stampa'); if (!d) { d = document.createElement('div'); d.id = 'stampa'; document.body.appendChild(d); }
    d.innerHTML = html; document.body.classList.add('stampa-on');
    var off = function () { document.body.classList.remove('stampa-on'); removeEventListener('afterprint', off); };
    addEventListener('afterprint', off); setTimeout(off, 60000);
    try { window.print(); } catch (e) { off(); }
  }
  function condividi(titolo, testo) {
    if (navigator.share) { navigator.share({ title: titolo, text: testo }).catch(function () {}); return; }
    if (navigator.clipboard) navigator.clipboard.writeText(testo).then(function () { toast('Copiato'); }, function () { prompt(titolo, testo); }); else prompt(titolo, testo);
  }
  function oraBreve() { var d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function ticketRighe(s, p) { return righeDi(s).filter(function (r) { return r.portata === p; }).sort(function (a, b) { return (a.posto || 99) - (b.posto || 99); }); }
  function ticketTesto(s, p) {
    var l = ticketRighe(s, p);
    return 'TAVOLO ' + s.tavolo_num + ' · ' + portataLbl(p).toUpperCase() + '\n' + s.coperti + ' coperti' + (s.nome ? ' · ' + s.nome : '') + ' · ' + oraBreve() + '\n' +
      (s.allergie && s.allergie.length ? '!! ALLERGIE: ' + s.allergie.join(', ').toUpperCase() + '\n' : '') + '--------------------------\n' +
      l.map(function (r) { return r.qta + '× ' + r.nome + (r.posto ? '  [P' + r.posto + ']' : '') + (r.note ? '\n   > ' + r.note : ''); }).join('\n');
  }
  function ticketHTML(s, p) {
    var l = ticketRighe(s, p);
    return '<div class="tk"><h1>Tavolo ' + esc(s.tavolo_num) + '</h1><h2>' + esc(portataLbl(p)) + ' · ' + oraBreve() + '</h2><p>' + s.coperti + ' coperti' + (s.nome ? ' · ' + esc(s.nome) : '') + '</p>' +
      (s.allergie && s.allergie.length ? '<p class="al">ALLERGIE: ' + esc(s.allergie.join(', ')) + '</p>' : '') +
      '<ul>' + l.map(function (r) { return '<li><b>' + r.qta + '×</b> ' + esc(r.nome) + (r.posto ? ' <i>P' + r.posto + '</i>' : '') + (r.note ? '<em>' + esc(r.note) + '</em>' : '') + '</li>'; }).join('') + '</ul></div>';
  }
  function ticketSheet(s, t, p) {
    var auto = !!lsGet('sv_tk_auto:' + S.ws);
    sheet('<small class="sp-k">Ticket per la cucina</small><h3 class="fd sp-h">Tavolo ' + esc(t.num) + ' · ' + portataLbl(p) + '</h3>' +
      '<pre class="sp-ticket">' + esc(ticketTesto(s, p)) + '</pre>' +
      '<label class="sp-chk"><input type="checkbox" id="tkA"' + (auto ? ' checked' : '') + '><span>Stampa da solo a ogni marcia, da questo telefono</span></label>' +
      '<div class="row sp-acts"><button class="btn" id="tkS">' + IC.share + 'Condividi</button><button class="btn pri" id="tkP">' + IC.print + 'Stampa</button></div>',
    function (sh) {
      q(sh, '#tkA').onchange = function () { lsSet('sv_tk_auto:' + S.ws, this.checked); };
      q(sh, '#tkS').onclick = function () { condividi('Ticket tavolo ' + t.num, ticketTesto(s, p)); };
      q(sh, '#tkP').onclick = function () { stampa(ticketHTML(s, p)); };
    });
  }
  function precontoTesto(s, t, o) {
    var rr = righeDi(s), tot = totS(s), nt = o && o.netto != null ? o.netto : tot;
    var x = (S.kname || '') + '\nTavolo ' + t.num + (s.nome ? ' · ' + s.nome : '') + ' · ' + s.coperti + ' coperti\n' + new Date().toLocaleDateString('it-IT') + ' ' + oraBreve() + '\n------------------------------\n';
    x += rr.filter(function (r) { return !(+r.prezzo === 0 && /^Percorso · /.test(r.note || '')); }).map(function (r) { return r.qta + '× ' + r.nome + (r.omaggio ? '  offerto' : r.prezzo != null ? '  ' + eur(r.qta * r.prezzo) : ''); }).join('\n') + '\n------------------------------\n';
    if (nt !== tot) x += 'Totale ' + eur(tot) + '\nSconto ' + eur(tot - nt) + '\n';
    x += 'DA PAGARE ' + eur(nt) + '\n';
    if (o && o.modo === 'romana') x += 'Alla romana in ' + o.n + ': ' + eur(Math.round(nt / o.n * 100) / 100) + ' a testa\n';
    if (o && o.modo === 'posto') x += perPosto(s, nt, tot).map(function (v, i) { return 'Posto ' + (i + 1) + ': ' + eur(v); }).join('\n') + '\n';
    return x + '\nPre-conto · non è un documento fiscale';
  }
  function preconto(s, t, o) {
    var txt = precontoTesto(s, t, o);
    sheet('<small class="sp-k">Tavolo ' + esc(t.num) + '</small><h3 class="fd sp-h">Pre-conto</h3><pre class="sp-ticket">' + esc(txt) + '</pre>' +
      '<div class="row sp-acts"><button class="btn" id="pcS">' + IC.share + 'Condividi</button><button class="btn pri" id="pcP">' + IC.print + 'Stampa</button></div>',
    function (sh) {
      q(sh, '#pcS').onclick = function () { condividi('Pre-conto tavolo ' + t.num, txt); };
      q(sh, '#pcP').onclick = function () { stampa('<div class="tk pc"><pre>' + esc(txt) + '</pre></div>'); };
    });
  }

  /* ── unire due tavoli e spostare alcuni piatti ── */
  function unisciSheet(s, t) {
    var aperti = S.tavoli.filter(function (x) { return x.id !== t.id && sedutaDi(x); });
    sheet('<small class="sp-k">Tavolo ' + esc(t.num) + '</small><h3 class="fd sp-h">Unisci con…</h3><p class="hint">Comande, coperti e allergie dell’altro tavolo passano sul ' + esc(t.num) + '; l’altro resta da riapparecchiare.</p>' +
      (aperti.length ? '<div class="pills">' + aperti.map(function (x) { var o = sedutaDi(x); return '<button type="button" class="pill" data-un="' + x.id + '">' + esc(x.num) + ' <small>' + o.coperti + ' cop.' + (o.nome ? ' · ' + esc(o.nome) : '') + '</small></button>'; }).join('') + '</div>' : '<p class="hint c">Nessun altro tavolo aperto.</p>'),
    function (sh) {
      qa(sh, '[data-un]').forEach(function (b) {
        b.onclick = function () {
          var x = S.tavoli.filter(function (y) { return y.id === b.dataset.un; })[0], o = sedutaDi(x);
          if (!confirm('Unire il ' + x.num + ' al ' + t.num + '?')) return;
          rpc('sv_unisci', { p_da: o.id, p_a: s.id }).then(function (r) { Object.assign(s, r); vib(12); toast('Tavoli ' + t.num + ' e ' + x.num + ' uniti'); closeSheet(true); return load(); }).then(function () { soft(); tavoloSheet(t.id); }).catch(fail);
        };
      });
    });
  }
  function spostaPiatti(s, t) {
    var rr = righeDi(s), sel = [], aperti = S.tavoli.filter(function (x) { return x.id !== t.id && sedutaDi(x); });
    sheet('<small class="sp-k">Tavolo ' + esc(t.num) + '</small><h3 class="fd sp-h">Sposta piatti</h3><p class="hint">Scegli i piatti, poi il tavolo dove vanno.</p>' +
      '<div class="sp-selr">' + rr.map(function (r) { return '<label><input type="checkbox" value="' + r.id + '"><span>' + r.qta + '× ' + esc(r.nome) + '<small>' + portataLbl(r.portata) + (r.posto ? ' · P' + r.posto : '') + '</small></span></label>'; }).join('') + '</div>' +
      '<h4 class="h3">Sul tavolo</h4>' + (aperti.length ? '<div class="pills">' + aperti.map(function (x) { return '<button type="button" class="pill" data-sp="' + x.id + '" disabled>' + esc(x.num) + '</button>'; }).join('') + '</div>' : '<p class="hint">Apri prima il tavolo di arrivo dalla mappa.</p>'),
    function (sh) {
      qa(sh, '.sp-selr input').forEach(function (c) { c.onchange = function () { sel = qa(sh, '.sp-selr input:checked').map(function (x) { return x.value; }); qa(sh, '[data-sp]').forEach(function (b) { b.disabled = !sel.length; }); }; });
      qa(sh, '[data-sp]').forEach(function (b) {
        b.onclick = function () {
          var x = S.tavoli.filter(function (y) { return y.id === b.dataset.sp; })[0], o = sedutaDi(x);
          rpc('sv_sposta_righe', { p_righe: sel, p_seduta: o.id }).then(function (n) { vib(10); toast((n || sel.length) + (n === 1 ? ' piatto spostato' : ' piatti spostati') + ' sul ' + x.num); closeSheet(true); return load(); }).then(function () { soft(); tavoloSheet(t.id); }).catch(fail);
        };
      });
    });
  }

  /* ── la carta per prendere la comanda: tocchi i piatti, scegli l'uscita, mandi ──
     · «Più venduti» in cima (si impara dalle comande di questo telefono e dei tavoli aperti)
     · comanda per posto: scegli P1, P2… e i piatti toccati vanno a quel posto; «Tavola» = per tutti
     · nel carrello: nota veloce (senza glutine, cottura…), «× coperti» per lo stesso piatto a tutti
     · abbinamenti: i vini della carta che vanno con i piatti del tavolo, a un tocco */
  function isVino(c) { return !!c.vino_id || /vin|bollicin|calic|champagne|spumant|franciacorta/i.test(c.categoria || ''); }
  function tipoVino(c) {
    var k = c.categoria || '';
    if (c.calice && c.vino_id) { var b = S.carta.filter(function (x) { return x.vino_id === c.vino_id && !x.calice; })[0]; if (b) k = b.categoria; }
    if (/bollicin|spumant|champagne|franciacorta|metodo classico/i.test(k + ' ' + c.nome)) return 'bollicine';
    if (/dolc|passit|moscato/i.test(k)) return 'dolce';
    if (/rosat/i.test(k)) return 'rosato';
    if (/ross/i.test(k)) return 'rosso';
    if (/bianc/i.test(k)) return 'bianco';
    return '';
  }
  var TERRA = /vitell|manzo|agnell|maial|anatra|cinghial|guancia|filetto|brasat|rag[uù]|salsiccia|carne|pollo|coniglio|tagliata|costolett|piccione/i;
  function abbinamenti(s, basket) {
    var vini = S.carta.filter(function (c) { return c.attivo !== false && isVino(c); }); if (!vini.length) return [];
    var cibo = righeDi(s).concat(basket).filter(function (r) { return r.portata > 0; }); if (!cibo.length) return [];
    var mare = 0, terra = 0, dolce = 0, altro = 0;
    cibo.forEach(function (r) {
      var c = S.carta.filter(function (x) { return x.id === r.carta_id; })[0] || {}, al = c.allergeni || [];
      if (r.portata >= 4 || /dolc|dessert|pasticc/i.test(c.categoria || '')) dolce += r.qta;
      else if (TERRA.test(r.nome)) terra += r.qta;
      else if (al.some(function (a) { return a === 'pesce' || a === 'crostacei' || a === 'molluschi'; }) || /pesce|crudo|gamber|vongol|scamp|ricciol|branzin|orata|tonno|polpo|calamar|cozz/i.test(r.nome)) mare += r.qta;
      else altro += r.qta;
    });
    var pref = terra > mare && terra >= dolce ? ['rosso', 'rosato'] : dolce > mare && dolce > terra ? ['dolce', 'bollicine'] : mare ? ['bianco', 'bollicine', 'rosato'] : ['bianco', 'rosso', 'bollicine'];
    var gia = righeDi(s).concat(basket).map(function (r) { return r.carta_id; });
    var calice = (+s.coperti || 2) <= 2;
    return vini.filter(function (c) { return gia.indexOf(c.id) < 0 && pref.indexOf(tipoVino(c)) > -1; })
      .sort(function (a, b) { return pref.indexOf(tipoVino(a)) - pref.indexOf(tipoVino(b)) || ((calice ? !a.calice : !!a.calice) - (calice ? !b.calice : !!b.calice)) || (+a.prezzo || 0) - (+b.prezzo || 0); })
      .slice(0, 3);
  }
  function topVenduti() {
    var m = Object.assign({}, lsGet('sv_top:' + S.ws) || {});
    S.righe.forEach(function (r) { if (r.carta_id) m[r.carta_id] = (m[r.carta_id] || 0) + r.qta; });
    return m;
  }
  function cartaPicker(s) {
    var basket = [], qq = '', posto = 0;
    var t = S.tavoli.filter(function (x) { return x.id === s.tavolo_id; })[0] || {};
    var attivi = S.carta.filter(function (c) { return c.attivo !== false && !c.coperto; });
    var top = topVenduti(), tops = attivi.filter(function (c) { return top[c.id]; }).sort(function (a, b) { return top[b.id] - top[a.id]; }).slice(0, 8);
    var cats = []; attivi.forEach(function (c) { if (cats.indexOf(c.categoria) < 0) cats.push(c.categoria); });
    var cat = '';
    sheet('<small class="sp-k">Comanda · tavolo ' + esc(s.tavolo_num) + ' · ' + s.coperti + ' coperti</small><h3 class="fd sp-h">Cosa prendono?</h3>' +
      (s.allergie && s.allergie.length ? '<div class="sp-alw">' + IC.warn + '<span><b>Allergie:</b> ' + s.allergie.map(esc).join(', ') + '</span></div>' : '') +
      (s.coperti > 1 ? '<div class="sp-posti"><span>Per</span>' + seg('pPo', 0, postiOpz(s)) + '</div>' : '') +
      '<div id="pW"></div>' +
      (tops.length >= 3 ? '<div class="sp-abb sp-top8"><small>★ I più presi</small><div>' + tops.map(function (c) { return '<button type="button" class="pill" data-tp="' + c.id + '">' + esc(c.nome) + '</button>'; }).join('') + '</div></div>' : '') +
      '<div class="srch sp-srch">' + IC.search + '<input id="pQ" placeholder="Cerca in carta" autocomplete="off"></div>' +
      '<div class="chips" id="pC"></div><div id="pL" class="sp-pick"></div>' +
      (attivi.length ? '' : '<div class="empty"><p>La carta è vuota. ' + (canCarta() ? 'Aggiungi piatti e vini dalla sezione Carta, oppure usa «Fuori carta».' : 'Chiedi al maître di compilarla; intanto usa «Fuori carta» dal menu ⋯ del tavolo.') + '</p></div>'),
    function (sh) {
      var foot = q(sh, '.sh-foot'), aperta = -1;
      if (q(sh, '#pPo')) bindSeg(sh, 'pPo', function (v) { posto = +v; list(); });
      function chips() {
        q(sh, '#pC').innerHTML = '<button type="button" class="chip' + (!cat ? ' on' : '') + '" data-c="">Tutto</button>' + cats.map(function (c) { return '<button type="button" class="chip' + (c === cat ? ' on' : '') + '" data-c="' + esc(c) + '">' + esc(c) + '</button>'; }).join('');
        qa(sh, '#pC [data-c]').forEach(function (b) { b.onclick = function () { cat = b.dataset.c; chips(); list(); }; });
      }
      function inB(c) { return basket.filter(function (b) { return b.carta_id === c.id && (b.posto || 0) === posto; })[0]; }
      function quanti(c) { return basket.reduce(function (a, b) { return a + (b.carta_id === c.id ? b.qta : 0); }, 0); }
      function aggiungiUno(c) {
        var x = inB(c);
        var bad = (c.allergeni || []).filter(function (a) { return (s.allergie || []).indexOf(a) > -1; });
        if (bad.length && !quanti(c) && !confirm(c.nome + ' contiene ' + bad.join(', ') + ', segnalato al tavolo. Aggiungerlo lo stesso?')) return;
        if (c.rimasti != null && quanti(c) >= +c.rimasti) { toast(+c.rimasti ? 'Ne restano solo ' + c.rimasti : c.nome + ' è finito', true); return; }
        vib(6);
        if (x) x.qta++; else basket.push({ carta_id: c.id, nome: c.nome, prezzo: c.prezzo, portata: c.portata, qta: 1, posto: posto || null, note: '' });
        list(); paintFoot(); vini();
      }
      function list() {
        var n = qq.toLowerCase();
        var l = n ? attivi.filter(function (c) { return (c.nome + ' ' + c.categoria).toLowerCase().indexOf(n) > -1; })
          : attivi.filter(function (c) { return !cat || c.categoria === cat; });
        q(sh, '#pL').innerHTML = l.map(function (c) {
          var k = quanti(c), bad = (c.allergeni || []).filter(function (a) { return (s.allergie || []).indexOf(a) > -1; });
          return '<button type="button" class="sp-it' + (k ? ' on' : '') + (bad.length ? ' bad' : '') + '" data-i="' + c.id + '"><span class="sp-n"><b>' + esc(c.nome) + '</b><small>' + esc(c.categoria) + ' · ' + portataBreve(c.portata) + (c.percorso && c.percorso.length ? ' · percorso di ' + c.percorso.length + ' portate' : '') + (c.rimasti != null ? ' · <b class="sp-rim' + (+c.rimasti <= 3 ? ' poco' : '') + '">ne restano ' + c.rimasti + '</b>' : '') + (bad.length ? ' · contiene ' + bad.map(esc).join(', ') : '') + '</small></span>' +
            '<span class="sp-p">' + (c.prezzo != null ? eur(c.prezzo) : '') + '</span>' + (k ? '<span class="sp-cnt">' + k + '</span>' : '<span class="sp-plus">' + IC.plus + '</span>') + '</button>';
        }).join('') || (attivi.length ? '<p class="hint c">Niente con «' + esc(qq) + '».</p>' : '');
        qa(sh, '#pL [data-i]').forEach(function (b) { b.onclick = function () { aggiungiUno(attivi.filter(function (x) { return x.id === b.dataset.i; })[0]); }; });
      }
      // i vini che vanno con i piatti del tavolo e del carrello
      function vini() {
        var w = q(sh, '#pW'), l = abbinamenti(s, basket);
        w.innerHTML = l.length ? '<div class="sp-abb"><small>' + IC.wine + 'Con questi piatti</small><div>' + l.map(function (c) { return '<button type="button" class="pill" data-w="' + c.id + '">' + esc(c.nome) + (c.prezzo != null ? ' <em>' + eur(c.prezzo) + '</em>' : '') + '</button>'; }).join('') + '</div></div>' : '';
        qa(w, '[data-w]').forEach(function (b) { b.onclick = function () { var c = attivi.filter(function (x) { return x.id === b.dataset.w; })[0]; if (c) { var p0 = posto; posto = 0; aggiungiUno(c); posto = p0; } }; });
      }
      function paintFoot() {
        if (!basket.length) { foot.hidden = true; return; }
        var n = basket.reduce(function (a, b) { return a + b.qta; }, 0), tot = basket.reduce(function (a, b) { return a + b.qta * (+b.prezzo || 0); }, 0);
        foot.hidden = false;
        foot.innerHTML = '<div class="sp-basket">' + basket.map(function (b, i) {
          return '<div class="sp-bk' + (i === aperta ? ' open' : '') + '"><button type="button" class="sp-n" data-o="' + i + '">' + (b.posto ? '<em class="sp-ps">P' + b.posto + '</em>' : '') + esc(b.nome) + (b.note ? '<small>' + esc(b.note) + '</small>' : '<small class="sp-addn">+ nota</small>') + '</button>' +
            '<button type="button" class="sp-u" data-u="' + i + '" aria-label="Uscita">' + portataBreve(b.portata) + '</button>' +
            (!b.posto && s.coperti > 1 && b.qta !== s.coperti ? '<button type="button" class="sp-x" data-x="' + i + '" title="Uguale per tutti">×' + s.coperti + '</button>' : '') + stepper('bq' + i, b.qta, 0, 99) + '</div>' +
            (i === aperta ? '<div class="sp-bkn"><input id="bN" maxlength="120" value="' + esc(b.note) + '" placeholder="Nota per la cucina">' + notePills('bNp') + '</div>' : '');
        }).join('') + '</div>' +
          '<div class="sp-ft"><button class="btn" id="bSend">Comanda ' + n + '</button><button class="btn pri" id="bFire">' + IC.fire + 'Comanda e marcia ' + portataBreve(minPort()) + '</button></div>' + (tot ? '<p class="hint c">' + eur(tot) + '</p>' : '');
        basket.forEach(function (b, i) { bindStepper(foot, 'bq' + i, function (v) { b.qta = v; if (!v) { basket.splice(i, 1); aperta = -1; } list(); paintFoot(); vini(); }); });
        qa(foot, '[data-u]').forEach(function (u) { u.onclick = function () { var b = basket[+u.dataset.u]; b.portata = (b.portata + 1) % 6; paintFoot(); }; });
        qa(foot, '[data-x]').forEach(function (u) { u.onclick = function () { var b = basket[+u.dataset.x]; b.qta = s.coperti; vib(6); list(); paintFoot(); }; });
        qa(foot, '[data-o]').forEach(function (u) { u.onclick = function () { aperta = aperta === +u.dataset.o ? -1 : +u.dataset.o; paintFoot(); if (aperta > -1) { var x = q(foot, '#bN'); if (x) x.focus(); } }; });
        var bn = q(foot, '#bN'); if (bn) { var b0 = basket[aperta]; bn.oninput = function () { b0.note = bn.value; }; bindNotePills(foot, 'bNp', bn, function (v) { b0.note = v; }); }
        q(foot, '#bSend').onclick = function () { aggiungi(s, basket, t.id); };
        q(foot, '#bFire').onclick = function () { aggiungi(s, basket, t.id, minPort()); };
      }
      function minPort() { var p = basket.map(function (b) { return b.portata; }).filter(function (x) { return x > 0; }); return p.length ? Math.min.apply(null, p) : 0; }
      q(sh, '#pQ').oninput = function () { qq = this.value.trim(); list(); };
      qa(sh, '[data-tp]').forEach(function (b) { b.onclick = function () { aggiungiUno(attivi.filter(function (x) { return x.id === b.dataset.tp; })[0]); }; });
      chips(); list(); paintFoot(); vini();
    }, { tall: true });
  }
  // aggiunge le righe (con id scelti dal telefono: senza rete vanno in coda e partono dopo, senza doppioni)
  function aggiungi(s, items, tid, fire, o) {
    items = items.filter(function (b) { return b.qta > 0; }); if (!items.length) return;
    var now = new Date().toISOString();
    // un menu degustazione mette in comanda anche ogni portata del percorso, nella sua uscita (il prezzo resta sul menu)
    var exp = [];
    items.forEach(function (b) {
      exp.push(b);
      var c = cartaDi(b.carta_id);
      if (c && c.percorso && c.percorso.length) c.percorso.forEach(function (x, i) { exp.push({ carta_id: null, nome: String(x.nome || x).slice(0, 80), qta: b.qta, prezzo: 0, portata: Math.min(9, +x.portata || i + 1), posto: b.posto, note: 'Percorso · ' + c.nome.slice(0, 100) }); });
    });
    items = exp;
    var rows = items.map(function (b) { return { id: uuid(), owner_id: S.ws, seduta_id: s.id, carta_id: b.carta_id || null, nome: b.nome, qta: b.qta, prezzo: b.prezzo == null ? null : b.prezzo, portata: b.portata, posto: b.posto || null, note: (b.note || '').trim() || null, created_by: S.uid }; });
    rows.forEach(function (r) { S.righe.push(Object.assign({ stato: 'attesa', created_at: now }, r)); });
    // i più venduti di questo telefono, per la prossima comanda
    var top = lsGet('sv_top:' + S.ws) || {}; rows.forEach(function (r) { if (r.carta_id) top[r.carta_id] = (top[r.carta_id] || 0) + r.qta; }); lsSet('sv_top:' + S.ws, top);
    vib(12); closeSheet(true); tavoloSheet(tid); view();
    var n = rows.reduce(function (a, r) { return a + r.qta; }, 0);
    rest('sv_righe', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: rows }).then(function () {
      var ids = rows.map(function (r) { return r.id; });
      function togli() { S.righe = S.righe.filter(function (r) { return ids.indexOf(r.id) < 0; }); soft(); rest('sv_righe?id=in.(' + ids.join(',') + ')', { method: 'DELETE' }).then(function () { toast('Comanda annullata'); return load(); }).then(soft).catch(fail); }
      if (fire != null) return marcia(s, fire, o && o.msg ? { msg: o.msg, undo: togli } : null);
      toast((o && o.msg) || (n + (n === 1 ? ' piatto in comanda' : ' piatti in comanda') + ' · tavolo ' + s.tavolo_num), false, { label: 'Annulla', fn: togli });
      return load().then(soft);
    }).catch(function (e) { fail(e); load().then(soft); });
  }

  /* ══════════════ COMANDE: CHI HA BISOGNO DI COSA ══════════════ */
  function viewComande(el) {
    var list = S.tavoli.map(function (t) { return { t: t, st: statoTavolo(t) }; }).filter(function (x) { return x.st.s || x.st.k === 'sporco'; });
    var peso = { conto: 0, seduto: 1, attesa: 2, marcia: 3, servito: 4, sporco: 5 };
    list.sort(function (a, b) { return (b.st.urg ? 1 : 0) - (a.st.urg ? 1 : 0) || peso[a.st.k] - peso[b.st.k] || mins(b.st.at) - mins(a.st.at); });
    if (S.mio && S.mioRango) list.sort(function (a, b) { return (a.t.rango === S.mioRango ? 0 : 1) - (b.t.rango === S.mioRango ? 0 : 1); });
    var gruppi = [['Adesso', list.filter(function (x) { return x.st.urg || x.st.k === 'conto' || x.st.k === 'seduto' || x.st.k === 'attesa'; })], ['In corso', list.filter(function (x) { return !x.st.urg && (x.st.k === 'marcia' || x.st.k === 'servito'); })], ['Da riapparecchiare', list.filter(function (x) { return x.st.k === 'sporco'; })]];
    if (!list.length) { el.innerHTML = '<div class="empty"><div class="em-ic">' + IC.comande + '</div><h3 class="fd">Sala tranquilla</h3><p>Nessun tavolo aperto. Apri un tavolo dalla mappa e le comande compaiono qui, in ordine di urgenza.</p><button class="btn pri" id="toSala">' + IC.sala + 'Vai alla sala</button></div>'; q(el, '#toSala').onclick = function () { go('sala'); }; return; }
    var mv = mosse(), lenti = list.filter(function (x) { return x.st.lento; }).length, tutto = tuttoInsieme();
    el.innerHTML = (ritmo() || lenti ? '<div class="sp-ritmo">' + IC.fire + '<span>' + (ritmo() ? 'Oggi una uscita ogni <b>' + ritmo() + '′</b>' : 'Ritmo di oggi: ancora da misurare') + (lenti ? ' · <b class="bad">' + lenti + (lenti === 1 ? ' tavolo lento' : ' tavoli lenti') + '</b> in cucina' : '') + '</span></div>' : '') + mosseHTML(mv) + tuttoHTML(tutto) + gruppi.map(function (g) {
      if (!g[1].length) return '';
      return '<h3 class="h3">' + g[0] + '<small>' + g[1].length + '</small></h3><div class="sp-cards">' + g[1].map(function (x) {
        var t = x.t, st = x.st, s = st.s, z = zonaDi(t.zona_id);
        if (!s) return '<div class="sp-card st-sporco"><div class="sp-cn"><b>' + esc(t.num) + '</b><small>' + esc(z ? z.nome : '') + '</small></div><div class="sp-ci"><span class="sp-stato"><i></i>Da riapparecchiare</span></div><button class="btn sm" data-pronto="' + t.id + '">' + IC.check + 'Pronto</button></div>';
        var rr = st.rr || [], att = rr.filter(function (r) { return r.stato === 'attesa'; }), mar = rr.filter(function (r) { return r.stato === 'marcia'; });
        var cosa = st.k === 'seduto' ? 'Seduti da ' + dur(s.aperta_il) + ': prendi la comanda' : st.k === 'attesa' ? 'Servito da ' + dur(st.at) + ': ' + att.filter(function (r) { return r.portata === st.prossima; }).map(function (r) { return r.qta + '× ' + r.nome; }).join(', ') : st.k === 'marcia' ? mar.map(function (r) { return r.qta + '× ' + r.nome; }).join(', ') : st.k === 'conto' ? 'Conto ' + eur(s.totale) + ' chiesto da ' + dur(s.conto_il) : 'Tutto servito da ' + dur(st.at);
        var btn = st.k === 'attesa' ? '<button class="btn sm pri" data-fire="' + s.id + '" data-p="' + st.prossima + '">' + IC.fire + 'Marcia ' + portataBreve(st.prossima) + '</button>' : st.k === 'seduto' ? '<button class="btn sm pri" data-com="' + t.id + '">' + IC.plus + 'Comanda</button>' : '';
        return '<div class="sp-card st-' + st.k + (st.urg ? ' urg' : '') + '" data-open="' + t.id + '"><div class="sp-cn"><b>' + esc(t.num) + '</b><small>' + esc(z ? z.nome : '') + '</small>' + dots(rr) + '</div>' +
          '<div class="sp-ci"><span class="sp-stato"><i></i>' + esc(st.l) + (st.at ? ' · ' + dur(st.at) : '') + '</span><p>' + esc(cosa) + '</p><small>' + s.coperti + ' coperti' + (s.nome ? ' · ' + esc(s.nome) : '') + (s.allergie && s.allergie.length ? ' · <span class="bad">' + IC.warn + esc(s.allergie.join(', ')) + '</span>' : '') + '</small></div>' + btn + '</div>';
      }).join('') + '</div>';
    }).join('');
    bindMosse(el, mv);
    var dt = q(el, '#spAll'); if (dt) dt.ontoggle = function () { lsSet('sv_all:' + S.ws, dt.open); };
    qa(el, '[data-open]').forEach(function (c) { c.onclick = function (e) { if (e.target.closest('button')) return; tavoloSheet(c.dataset.open); }; });
    qa(el, '[data-fire]').forEach(function (b) { b.onclick = function () { var s = S.sedute.filter(function (x) { return x.id === b.dataset.fire; })[0]; if (s) marcia(s, +b.dataset.p); }; });
    qa(el, '[data-com]').forEach(function (b) { b.onclick = function () { var t = S.tavoli.filter(function (x) { return x.id === b.dataset.com; })[0], s = t && sedutaDi(t); if (s) { tavoloSheet(t.id); cartaPicker(s); } }; });
    qa(el, '[data-pronto]').forEach(function (b) { b.onclick = function () { var t = S.tavoli.filter(function (x) { return x.id === b.dataset.pronto; })[0]; t.da_riapparecchiare = false; view(); rpc('sv_riapparecchia', { p_tavolo: t.id, p_da_fare: false }).then(function () { toast('Tavolo ' + t.num + ' pronto'); return load(); }).then(soft).catch(fail); }; });
  }

  // «tutto insieme» (come il pass della cucina): quanti di ogni piatto sono in marcia e quanti aspettano la marcia
  function tuttoInsieme() {
    var by = {}, ap = {};
    S.sedute.forEach(function (s) { if (s.stato !== 'chiuso') ap[s.id] = s; });
    S.righe.forEach(function (r) {
      if (!ap[r.seduta_id] || r.portata === 0 || r.stato === 'servito' || isCop(r)) return;
      var b = by[r.nome] = by[r.nome] || { n: r.nome, m: 0, a: 0, t: {} };
      if (r.stato === 'marcia') b.m += r.qta; else b.a += r.qta;
      b.t[ap[r.seduta_id].tavolo_num] = 1;
    });
    return Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.m - a.m || b.a - a.a || a.n.localeCompare(b.n); });
  }
  function tuttoHTML(l) {
    if (!l.length) return '';
    var m = l.reduce(function (a, x) { return a + x.m; }, 0), a = l.reduce(function (a2, x) { return a2 + x.a; }, 0);
    return '<details class="panel sp-all" id="spAll"' + (lsGet('sv_all:' + S.ws) ? ' open' : '') + '><summary><b>Tutto insieme</b><small>' + (m ? m + ' in marcia' : '') + (m && a ? ' · ' : '') + (a ? a + ' da marciare' : '') + '</small></summary>' +
      l.map(function (x) { return '<div class="sp-allr"><span class="sp-q">' + (x.m + x.a) + '×</span><span class="sp-n">' + esc(x.n) + '<small>' + Object.keys(x.t).map(esc).join(' · ') + '</small></span>' + (x.m ? '<em class="m">' + x.m + ' in marcia</em>' : '') + (x.a ? '<em class="a">' + x.a + ' in attesa</em>' : '') + '</div>'; }).join('') + '</details>';
  }

  /* ══════════════ CARTA ══════════════ */
  function viewCarta(el) {
    var can = canCarta(), n = S.cartaQ.toLowerCase();
    var cats = []; S.carta.forEach(function (c) { if (cats.indexOf(c.categoria) < 0) cats.push(c.categoria); });
    var l = S.carta.filter(function (c) { return (!S.cartaCat || c.categoria === S.cartaCat) && (!n || (c.nome + ' ' + c.categoria).toLowerCase().indexOf(n) > -1); });
    var html = '<p class="lead">Piatti, vini e bevande che la brigata tocca per prendere le comande. L’uscita dice quando partono: «Subito» per bevande e vini, poi 1ª, 2ª…</p>' +
      '<div class="srch">' + IC.search + '<input id="cQ" placeholder="Cerca in carta" value="' + esc(S.cartaQ) + '" autocomplete="off"></div>' +
      (cats.length > 1 ? '<div class="chips"><button type="button" class="chip' + (!S.cartaCat ? ' on' : '') + '" data-cc="">Tutto<em>' + S.carta.length + '</em></button>' + cats.map(function (c) { return '<button type="button" class="chip' + (c === S.cartaCat ? ' on' : '') + '" data-cc="' + esc(c) + '">' + esc(c) + '<em>' + S.carta.filter(function (x) { return x.categoria === c; }).length + '</em></button>'; }).join('') + '</div>' : '') +
      (can ? '<div class="sp-gbtns" style="margin:4px 0 12px"><button class="btn pri" id="cAdd">' + IC.plus + 'Nuova voce</button><button class="btn" id="cImp">Incolla una lista</button></div>' : '');
    var byCat = {}; l.forEach(function (c) { (byCat[c.categoria] = byCat[c.categoria] || []).push(c); });
    html += Object.keys(byCat).map(function (k) {
      return '<h3 class="h3">' + esc(k) + '<small>' + byCat[k].length + '</small></h3><div class="panel sp-carta">' + byCat[k].map(function (c) {
        return '<button type="button" class="sp-ci2' + (c.attivo === false ? ' off' : '') + '" data-ci="' + c.id + '"><span class="sp-n"><b>' + esc(c.nome) + '</b><small>' + (c.coperto ? 'coperto, entra da solo per ogni coperto' : portataLbl(c.portata)) + (c.percorso && c.percorso.length ? ' · percorso di ' + c.percorso.length + ' portate' : '') + (c.rimasti != null ? ' · <b class="sp-rim' + (+c.rimasti <= 3 ? ' poco' : '') + '">ne restano ' + c.rimasti + '</b>' : '') + ((c.allergeni || []).length ? ' · ' + c.allergeni.map(esc).join(', ') : '') + (c.attivo === false ? ' · non disponibile' : '') + '</small></span><span class="sp-p">' + (c.prezzo != null ? eur(c.prezzo) : '—') + '</span></button>';
      }).join('') + '</div>';
    }).join('') || (S.carta.length ? '<p class="hint c">Niente con «' + esc(S.cartaQ) + '».</p>' : '<div class="empty"><div class="em-ic">' + IC.carta + '</div><h3 class="fd">Carta vuota</h3><p>' + (can ? 'Aggiungi le voci una per una o incolla una lista (una per riga, col prezzo in fondo).' : 'Il maître o il sommelier la compileranno presto.') + '</p></div>');
    el.innerHTML = html;
    var qi = q(el, '#cQ'); qi.oninput = function () { S.cartaQ = this.value; var p = this.selectionStart; view(); var x = $('cQ'); if (x) { x.focus(); x.setSelectionRange(p, p); } };
    qa(el, '[data-cc]').forEach(function (b) { b.onclick = function () { S.cartaCat = b.dataset.cc; view(); }; });
    qa(el, '[data-ci]').forEach(function (b) { b.onclick = function () { if (can) cartaSheet(S.carta.filter(function (c) { return c.id === b.dataset.ci; })[0]); }; });
    if ($('cAdd')) $('cAdd').onclick = function () { cartaSheet(null); };
    if ($('cImp')) $('cImp').onclick = importSheet;
  }
  var CAT_PORT = { 'Bevande': 0, 'Vini al calice': 0, 'Vini in bottiglia': 0, 'Cocktail': 0, 'Antipasti': 1, 'Primi': 2, 'Secondi': 3, 'Contorni': 3, 'Formaggi': 4, 'Dolci': 4, 'Caffetteria': 5 };
  function cartaSheet(c) {
    var cats = Object.keys(CAT_PORT); S.carta.forEach(function (x) { if (cats.indexOf(x.categoria) < 0) cats.push(x.categoria); });
    var d = c ? Object.assign({}, c, { allergeni: (c.allergeni || []).slice() }) : { nome: '', categoria: S.cartaCat || 'Antipasti', portata: CAT_PORT[S.cartaCat || 'Antipasti'] || 1, prezzo: null, allergeni: [], attivo: true };
    sheet('<small class="sp-k">Carta</small><h3 class="fd sp-h">' + (c ? esc(c.nome) : 'Nuova voce') + '</h3>' +
      fld('Nome', '<input id="kN" maxlength="80" value="' + esc(d.nome) + '" placeholder="Es. Linguine alle vongole">') +
      '<div class="grid2">' + fld('Categoria', '<input id="kC" list="kCl" maxlength="40" value="' + esc(d.categoria) + '"><datalist id="kCl">' + cats.map(function (x) { return '<option value="' + esc(x) + '">'; }).join('') + '</datalist>') +
      fld('Prezzo', '<input id="kP" inputmode="decimal" value="' + (d.prezzo != null ? String(d.prezzo).replace('.', ',') : '') + '" placeholder="€">') + '</div>' +
      '<label class="fld"><span>Uscita</span></label>' + seg('kU', d.portata, [0, 1, 2, 3, 4, 5].map(function (p) { return [p, portataBreve(p)]; })) +
      '<label class="fld"><span>Allergeni</span></label>' + allergPills(d.allergeni) +
      '<label class="sp-chk"><input type="checkbox" id="kA"' + (d.attivo !== false ? ' checked' : '') + '> Disponibile stasera</label>' +
      '<div class="grid2">' + fld('Pezzi stasera', '<input id="kR" inputmode="numeric" value="' + (d.rimasti != null ? d.rimasti : '') + '" placeholder="senza limite">', 'scendono a ogni comanda; a zero è finito') + '</div>' +
      '<label class="sp-chk"><input type="checkbox" id="kCp"' + (d.coperto ? ' checked' : '') + '> È il coperto: entra da solo al tavolo, uno per coperto</label>' +
      '<details class="sp-perc"' + (d.percorso && d.percorso.length ? ' open' : '') + '><summary>Menu degustazione: le portate del percorso</summary>' +
        '<textarea id="kPc" rows="6" placeholder="Una portata per riga, nell’ordine di uscita&#10;Benvenuto dello chef&#10;Crudo di gamberi rossi&#10;Linguine alle vongole&#10;…">' + esc((d.percorso || []).map(function (x) { return x.nome || x; }).join('\n')) + '</textarea>' +
        '<p class="hint">Battuto al tavolo, mette in comanda ogni portata nella sua uscita (1ª, 2ª…); il prezzo resta sul menu.</p></details>' +
      '<div class="row sp-acts"><button class="btn pri" id="kOk">' + (c ? 'Salva' : 'Aggiungi in carta') + '</button>' + (c ? '<button class="btn danger" id="kDel">' + IC.trash + 'Elimina</button>' : '') + '</div>',
    function (sh) {
      bindSeg(sh, 'kU', function (v) { d.portata = +v; }); bindAllerg(sh, d.allergeni);
      q(sh, '#kC').onchange = function () { var p = CAT_PORT[this.value.trim()]; if (p != null && !c) { d.portata = p; qa(sh, '#kU button').forEach(function (b) { b.classList.toggle('on', +b.dataset.v === p); }); } };
      q(sh, '#kOk').onclick = function () {
        var body = { nome: q(sh, '#kN').value.trim(), categoria: q(sh, '#kC').value.trim() || 'Altro', prezzo: num(q(sh, '#kP').value), portata: d.portata, allergeni: d.allergeni, attivo: q(sh, '#kA').checked };
        if (!body.nome) { q(sh, '#kN').focus(); return; }
        // v3 (solo se il database le ha o se servono): pezzi contati, coperto, percorso
        var rim = q(sh, '#kR').value.trim(), cp = q(sh, '#kCp').checked, pc = q(sh, '#kPc').value.split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 15);
        var nuove = c ? 'rimasti' in c : 'rimasti' in (S.carta[0] || {});
        if (nuove || rim !== '') body.rimasti = rim === '' ? null : Math.max(0, Math.round(num(rim) || 0));
        if (nuove || cp) body.coperto = cp;
        if (nuove || pc.length) body.percorso = pc.length ? pc.map(function (x, i) { return { nome: x.slice(0, 80), portata: Math.min(9, i + 1) }; }) : null;
        if (cp && S.carta.some(function (x) { return x.coperto && (!c || x.id !== c.id); })) { toast('C’è già un coperto in carta: togli il segno da quello', true); return; }
        if (body.rimasti != null && body.rimasti > 0 && c && c.rimasti === 0) body.attivo = true;
        this.disabled = true;
        (c ? rawRest('sv_carta?id=eq.' + c.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: body }) : rawRest('sv_carta', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: Object.assign({ owner_id: S.ws, ordine: S.carta.length + 1 }, body) }))
          .then(function () { closeSheet(); toast(c ? 'Salvato' : body.nome + ' in carta'); return load(); }).then(view).catch(function (e) { fail(e); q(sh, '#kOk').disabled = false; });
      };
      if (q(sh, '#kDel')) q(sh, '#kDel').onclick = function () {
        if (!confirm('Togliere «' + c.nome + '» dalla carta? Le comande già fatte restano.')) return;
        rawRest('sv_carta?id=eq.' + c.id, { method: 'DELETE' }).then(function () { closeSheet(); return load(); }).then(view).catch(fail);
      };
    });
  }
  // una lista incollata: «Categoria:» come titolo, poi una voce per riga col prezzo in fondo
  function parseLista(txt) {
    var cat = 'Antipasti', out = [];
    txt.split(/\n+/).forEach(function (l) {
      l = l.trim(); if (!l) return;
      var h = l.match(/^#*\s*([^:€\d]{2,40}):?\s*$/);
      if (h && (/:\s*$/.test(l) || /^#/.test(l) || CAT_PORT[h[1].trim()] != null)) { cat = h[1].trim(); cat = cat.charAt(0).toUpperCase() + cat.slice(1).toLowerCase(); Object.keys(CAT_PORT).forEach(function (k) { if (k.toLowerCase() === cat.toLowerCase()) cat = k; }); return; }
      var m = l.match(/^(.*?)[\s.·…\-–—:]*(?:€\s*)?(\d+(?:[.,]\d{1,2})?)\s*(?:€|eur[o]?)?\s*$/i);
      var nome = (m ? m[1] : l).replace(/[\s.·…\-–—:]+$/, '').trim(); if (!nome) return;
      out.push({ nome: nome.slice(0, 80), categoria: cat, prezzo: m ? num(m[2]) : null, portata: CAT_PORT[cat] != null ? CAT_PORT[cat] : 1 });
    });
    return out;
  }
  function importSheet() {
    sheet('<small class="sp-k">Carta</small><h3 class="fd sp-h">Incolla una lista</h3><p class="hint">Un titolo per categoria (es. «Primi:»), poi una voce per riga col prezzo in fondo. Va bene anche copiata dal menu del sito.</p>' +
      '<label class="fld"><textarea id="iT" rows="9" placeholder="Antipasti:&#10;Crudo di gamberi rossi 28&#10;Parmigiana di melanzane 18&#10;Primi:&#10;Linguine alle vongole € 26"></textarea></label><div id="iP"></div>' +
      '<button class="btn pri wide" id="iOk" disabled>Aggiungi in carta</button>',
    function (sh) {
      var rows = [];
      q(sh, '#iT').oninput = function () {
        rows = parseLista(this.value);
        q(sh, '#iP').innerHTML = rows.length ? '<div class="panel sp-carta">' + rows.map(function (r) { return '<div class="sp-ci2"><span class="sp-n"><b>' + esc(r.nome) + '</b><small>' + esc(r.categoria) + ' · ' + portataLbl(r.portata) + '</small></span><span class="sp-p">' + (r.prezzo != null ? eur(r.prezzo) : '—') + '</span></div>'; }).join('') + '</div>' : '';
        q(sh, '#iOk').disabled = !rows.length; q(sh, '#iOk').textContent = rows.length ? 'Aggiungi ' + rows.length + (rows.length === 1 ? ' voce' : ' voci') : 'Aggiungi in carta';
      };
      q(sh, '#iOk').onclick = function () {
        this.disabled = true;
        rawRest('sv_carta', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: rows.map(function (r, i) { return Object.assign({ owner_id: S.ws, ordine: S.carta.length + i + 1 }, r); }) })
          .then(function () { closeSheet(); toast(rows.length + ' voci in carta'); return load(); }).then(view).catch(function (e) { fail(e); q(sh, '#iOk').disabled = false; });
      };
    });
  }

  /* ══════════════ GIORNATA: LA CHIUSURA ══════════════ */
  // il giorno di servizio: fino alle 5 del mattino conta ancora la sera prima (come nel database, sala_giorno)
  function giornoServizio(d) { d = new Date((d || new Date()).getTime() - 5 * 3600e3); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function giornoPiu(k, n) { var p = k.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2] + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function giornoLungo(k) { var p = k.split('-'); try { return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }); } catch (e) { return k; } }
  function viewGiornata(el) {
    S.gday = S.gday || giornoServizio();
    var oggi = giornoServizio(), d = S.chiusura && S.chiusura.giorno === S.gday ? S.chiusura : null;
    var html = '<div class="chips"><button type="button" class="chip' + (S.gday === oggi ? ' on' : '') + '" data-gd="' + oggi + '">Oggi</button><button type="button" class="chip' + (S.gday === giornoPiu(oggi, -1) ? ' on' : '') + '" data-gd="' + giornoPiu(oggi, -1) + '">Ieri</button>' +
      '<label class="chip pr-cal">' + IC.cal + '<input type="date" id="gdSel" value="' + S.gday + '" max="' + oggi + '"></label></div>';
    if (!d) { el.innerHTML = html + '<div class="boot sm"><span class="spin"></span></div>'; bindG(el); caricaGiornata(); return; }
    var t = d.totale || {}, pr = d.prenotazioni, ap = d.ancora_aperti || {};
    html += '<section class="sp-hero"><div class="sp-hero-t"><small>' + esc(giornoLungo(d.giorno)) + '</small><h2 class="fd">' + eur(t.incasso || 0) + '</h2><p>' + (t.coperti || 0) + ' coperti · ' + (t.tavoli || 0) + ' tavoli chiusi' + (t.minuti_medi ? ' · ' + t.minuti_medi + ' minuti a tavolo' : '') + (t.tra_uscite ? ' · una uscita ogni ' + t.tra_uscite + '′' : '') + '</p></div>' +
      '<div class="sp-kpi"><div><b>' + (t.medio_coperto != null ? eur(t.medio_coperto) : '—') + '</b><span>a coperto</span></div><div><b>' + (t.medio_tavolo != null ? eur(t.medio_tavolo) : '—') + '</b><span>a tavolo</span></div><div><b>' + (pr ? pr.no_show : '—') + '</b><span>no show</span></div></div></section>';
    if (+t.mance || +t.sconti || +t.offerti || +t.coperto) html += '<div class="sp-facts">' + (+t.mance ? '<span>' + IC.euro + '<b>' + eur(t.mance) + '</b> di mance</span>' : '') + (+t.sconti ? '<span><b>' + eur(t.sconti) + '</b> di sconti</span>' : '') + (+t.offerti ? '<span><b>' + eur(t.offerti) + '</b> offerti (' + t.offerti_n + ')</span>' : '') + (+t.coperto ? '<span><b>' + eur(t.coperto) + '</b> di coperto</span>' : '') + '</div>';
    html += recapBox(d);
    if (ap.tavoli) html += '<div class="notice">' + ap.tavoli + (ap.tavoli === 1 ? ' tavolo ancora aperto' : ' tavoli ancora aperti') + ' (' + ap.coperti + ' coperti): entrano nel conto quando li chiudi.</div>';
    if ((d.servizi || []).length) html += '<div class="sp-facts">' + d.servizi.map(function (x) { return '<span><b>' + (x.servizio === 'pranzo' ? 'Pranzo' : 'Cena') + '</b> ' + eur(x.incasso) + ' · ' + x.coperti + ' coperti</span>'; }).join('') + '</div>';
    if (pr) html += '<h3 class="h3">Prenotazioni</h3><div class="sp-facts"><span><b>' + pr.arrivate + '</b>/' + pr.totale + ' arrivate</span><span><b>' + pr.walk_in + '</b> walk-in</span><span><b>' + pr.cancellate + '</b> cancellate</span><span><b>' + pr.no_show + '</b> no show</span></div>';
    var ven = (d.venduto || []).filter(function (v) { return v.portata > 0; }), bev = (d.venduto || []).filter(function (v) { return v.portata === 0; });
    var max = Math.max.apply(null, [1].concat((d.venduto || []).map(function (v) { return v.qta; })));
    function righe(l) { return '<div class="panel sp-carta">' + l.map(function (v) { return '<div class="sp-ci2 sp-ven" style="--p:' + Math.round(v.qta / max * 100) + '%"><span class="sp-n"><b>' + esc(v.nome) + '</b><small>' + esc(v.categoria) + '</small></span><span class="sp-q">' + v.qta + '×</span><span class="sp-p">' + eur(v.importo) + '</span></div>'; }).join('') + '</div>'; }
    if (ven.length) html += '<h3 class="h3">Piatti<small>' + ven.reduce(function (a, v) { return a + v.qta; }, 0) + '</small></h3>' + righe(ven);
    if (bev.length) html += '<h3 class="h3">Vini e bevande<small>' + eur(bev.reduce(function (a, v) { return a + v.importo; }, 0)) + '</small></h3>' + righe(bev);
    if (!t.tavoli && !ap.tavoli && !d.recap) html += '<div class="empty"><div class="em-ic">' + IC.giornata + '</div><h3 class="fd">Nessun tavolo chiuso</h3><p>La chiusura si compone da sola mentre chiudi i conti: incasso, coperti, piatti e vini venduti.</p></div>';
    else html += '<div class="sp-gbtns"><button class="btn pri" id="gShare">' + IC.share + 'Condividi la chiusura</button><button class="btn" id="gCsv">' + IC.down + 'Scarica il venduto</button></div>';
    el.innerHTML = html; bindG(el); bindRecap(el, d);
    if ($('gShare')) $('gShare').onclick = function () { condividiChiusura(d); };
    if ($('gCsv')) $('gCsv').onclick = function () { csvChiusura(d); };
  }
  function bindG(el) {
    qa(el, '[data-gd]').forEach(function (b) { b.onclick = function () { S.gday = b.dataset.gd; S.chiusura = null; view(); }; });
    var i = q(el, '#gdSel'); if (i) i.onchange = function () { if (this.value) { S.gday = this.value; S.chiusura = null; view(); } };
  }
  function caricaGiornata() {
    var g = S.gday;
    rpc('sala_recap_giorno', { p_owner: S.ws, p_giorno: g }).then(function (l) { S.recaps = l || []; }).catch(function () { S.recaps = []; })
      .then(function () { return rpc('sala_chiusura', { p_owner: S.ws, p_giorno: g }); }).then(function (d) { if (S.gday !== g) return; S.chiusura = d; if (S.tab === 'giornata') view(); })
      .catch(function (e) { if (S.tab === 'giornata') { var m = $('main'); if (m) m.innerHTML = '<div class="notice">' + esc(errText(e)) + '</div>'; } });
  }
  function testoChiusura(d) {
    var t = d.totale || {}, pr = d.prenotazioni;
    var x = 'CHIUSURA · ' + (d.locale || S.kname) + ' · ' + giornoLungo(d.giorno) + '\n' + 'Incasso ' + eur(t.incasso) + ' · ' + (t.coperti || 0) + ' coperti · ' + (t.tavoli || 0) + ' tavoli' + (t.medio_coperto != null ? ' · ' + eur(t.medio_coperto) + ' a coperto' : '') + '\n';
    if (d.recap && d.recap.cassa && d.recap.cassa.incasso != null) x += 'Dal foglio di recap: ' + eur(d.recap.cassa.incasso) + (d.recap.cassa.coperti != null ? ', ' + d.recap.cassa.coperti + ' coperti' : '') + (d.recap.cassa.pos != null ? ' · POS ' + eur(d.recap.cassa.pos) : '') + (d.recap.cassa.contanti != null ? ' · contanti ' + eur(d.recap.cassa.contanti) : '') + '\n';
    if (+t.mance) x += 'Mance ' + eur(t.mance) + (+t.sconti ? ' · sconti ' + eur(t.sconti) : '') + '\n';
    if (+t.offerti) x += 'Offerti ' + eur(t.offerti) + ' (' + t.offerti_n + ')\n';
    if (+t.coperto) x += 'Coperto ' + eur(t.coperto) + '\n';
    if (t.tra_uscite) x += 'Ritmo: una uscita ogni ' + t.tra_uscite + ' minuti\n';
    (d.servizi || []).forEach(function (s2) { x += (s2.servizio === 'pranzo' ? 'Pranzo' : 'Cena') + ': ' + eur(s2.incasso) + ', ' + s2.coperti + ' coperti\n'; });
    if (pr) x += 'Prenotazioni: ' + pr.arrivate + '/' + pr.totale + ' arrivate, ' + pr.walk_in + ' walk-in, ' + pr.no_show + ' no show\n';
    var ven = (d.venduto || []).slice(0, 15); if (ven.length) x += '\nVenduto:\n' + ven.map(function (v) { return '· ' + v.qta + '× ' + v.nome; }).join('\n') + '\n';
    return x;
  }
  function condividiChiusura(d) {
    var t = testoChiusura(d);
    if (navigator.share) { navigator.share({ title: 'Chiusura', text: t }).catch(function () {}); return; }
    if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { toast('Chiusura copiata'); }, function () { prompt('Copia la chiusura', t); }); else prompt('Copia la chiusura', t);
  }
  function csvChiusura(d) {
    var r = [['Giorno', 'Nome', 'Categoria', 'Uscita', 'Quantità', 'Importo']].concat((d.venduto || []).map(function (v) { return [d.giorno, v.nome, v.categoria, v.portata, v.qta, String(v.importo).replace('.', ',')]; }));
    var csv = '\ufeff' + r.map(function (x) { return x.map(function (c) { c = String(c == null ? '' : c); return /[;"\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(';'); }).join('\n');
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = 'venduto-' + d.giorno + '.csv'; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  /* ══════════════ FOGLIO DI RECAP: foto o testo → l'AI legge → controlli → ogni modulo prende la sua parte ══════════════ */
  function recapBox(d) {
    var rc = d.recap, t = d.totale || {}, ca = rc && rc.cassa || {}, l = (S.recaps || []).filter(function (x) { return !x.annullato; });
    var h = '<section class="sp-recap"><div class="sp-rc-hd"><span class="ic">' + IC.sheet + '</span><div><b>Foglio di recap</b><small>Foto del foglio scritto a mano, dello scontrino di chiusura e del POS, anche insieme, o due righe di testo. Lo leggo, tu controlli, ogni modulo prende la sua parte.</small></div></div>';
    if (rc && (ca.incasso != null || ca.coperti != null)) {
      var diff = ca.incasso != null ? Math.round((+ca.incasso - (+t.incasso || 0)) * 100) / 100 : null;
      h += '<div class="sp-facts sp-rc-cassa">' + (ca.incasso != null ? '<span>Dal foglio <b>' + eur(ca.incasso) + '</b></span>' : '') + (ca.coperti != null ? '<span><b>' + ca.coperti + '</b> coperti</span>' : '') +
        (ca.pos != null ? '<span>POS <b>' + eur(ca.pos) + '</b></span>' : '') + (ca.contanti != null ? '<span>Contanti <b>' + eur(ca.contanti) + '</b></span>' : '') +
        (diff ? '<span class="' + (Math.abs(diff) > 1 ? 'bad' : '') + '">' + (diff > 0 ? '+' : '') + eur(diff) + ' rispetto ai tavoli chiusi</span>' : '') + '</div>';
    }
    if (l.length) h += '<div class="sp-rc-list">' + l.map(function (x) { var c = (x.dati || {}).cassa || {}; return '<div><span>' + IC.check + 'Applicato alle ' + hhmm(x.at) + (c.incasso != null ? ' · ' + eur(c.incasso) : '') + ' · ' + x.effetti + (x.effetti === 1 ? ' modifica' : ' modifiche') + '</span>' + (canLead() ? '<button type="button" class="btn sm ghost" data-rcu="' + x.id + '">Annulla</button>' : '') + '</div>'; }).join('') + '</div>';
    h += '<div class="sp-rc-btns"><button type="button" class="btn pri" id="rcFoto">' + IC.camera + 'Foto</button><button type="button" class="btn" id="rcTxt">' + IC.pen + 'Scrivi</button><button type="button" class="btn" id="rcVuoto">' + IC.print + 'Foglio vuoto</button></div>' +
      '<input type="file" id="rcFile" accept="image/*" multiple hidden></section>';
    return h;
  }
  function bindRecap(el, d) {
    if (!q(el, '#rcFoto')) return;
    var f = q(el, '#rcFile');
    q(el, '#rcFoto').onclick = function () { f.value = ''; f.click(); };
    f.onchange = function () { var l = Array.prototype.slice.call(f.files || [], 0, 6); if (l.length) recapLeggi(l, ''); };
    q(el, '#rcTxt').onclick = function () { recapTesto(); };
    q(el, '#rcVuoto').onclick = function () { stampa(foglioVuoto()); };
    qa(el, '[data-rcu]').forEach(function (b) { b.onclick = function () { if (!confirm('Annullare il recap? Cantina, prenotazioni, dotazione e carta tornano com’erano.')) return; recapAnnulla(b.dataset.rcu); }; });
  }
  function foglioVuoto() {
    function righe(n, cols) { var r = ''; for (var i = 0; i < n; i++) r += '<tr>' + cols.map(function () { return '<td></td>'; }).join('') + '</tr>'; return r; }
    function tab(tit, cols, n) { return '<section><h3>' + tit + '</h3><table><tr>' + cols.map(function (c) { return '<th>' + c + '</th>'; }).join('') + '</tr>' + righe(n, cols) + '</table></section>'; }
    return '<div class="rf"><header><h1>Recap di fine servizio</h1><p>' + esc(S.kname || '') + ' · Data ____________ · ☐ Pranzo ☐ Cena · Compilato da ____________</p></header>' +
      '<section class="rf-cassa"><h3>Cassa</h3><div><span>Incasso €</span><span>Contanti €</span><span>POS / carte €</span><span>Coperti</span><span>Scontrini</span></div></section>' +
      '<div class="rf-2">' + tab('Venduto (piatti e bevande)', ['Piatto', 'Porzioni'], 14) + tab('Vini', ['Vino', 'Bottiglie', 'Calici'], 14) + '</div>' +
      '<div class="rf-2">' + tab('No show', ['Nome', 'Ora'], 4) + tab('Rotture', ['Cosa', 'Quanti'], 4) + '</div>' +
      tab('Prenotazioni prese a voce', ['Nome', 'Giorno', 'Ora', 'Coperti', 'Telefono', 'Note'], 5) +
      '<div class="rf-2">' + tab('Esauriti', ['Piatto'], 4) + '<section><h3>Note (reclami, complimenti, guasti…)</h3><div class="rf-note"></div></section></div>' +
      '<footer>Fotografalo a fine servizio da Sala Pro › Servizio › Giornata › Foglio di recap, anche insieme allo scontrino di chiusura e al POS.</footer></div>';
  }
  function recapTesto() {
    sheet('<small class="sp-k">Foglio di recap</small><h3 class="fd sp-h">Scrivi il recap</h3>' +
      '<p class="hint">Come viene: «incasso 2.340, 46 coperti, POS 1.800 · Falanghina 3 bt e 5 calici · no show Rossi · prenotato Verdi sabato 21:00 per 4, 333 1234567 · rotti 2 calici · finito il babà».</p>' +
      '<textarea id="rcT" rows="8" class="sp-rc-ta" placeholder="Scrivi qui il recap della serata…"></textarea>' +
      '<div class="row sp-acts"><button class="btn pri" id="rcGo">' + IC.spark + 'Leggi il recap</button></div>',
    function (sh) {
      setTimeout(function () { q(sh, '#rcT').focus(); }, 300);
      q(sh, '#rcGo').onclick = function () { var t = q(sh, '#rcT').value.trim(); if (t.length < 3) { q(sh, '#rcT').focus(); return; } recapLeggi([], t); };
    });
  }
  function riduci(file) {
    return new Promise(function (ok, ko) {
      var img = new Image(), u = URL.createObjectURL(file);
      img.onload = function () {
        var m = 1700, k = Math.min(1, m / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', .82));
      };
      img.onerror = function () { URL.revokeObjectURL(u); ko(new Error('Non riesco ad aprire la foto')); };
      img.src = u;
    });
  }
  // quello che la sala conosce: per far scegliere all'AI i nomi giusti e poi abbinare le voci
  function recapCtx() {
    var g = S.gday || giornoServizio();
    function safe(p) { return rawRest(p).catch(function () { return []; }); }
    return Promise.all([
      safe('ca_vini?select=id,nome,annata,produttore,bottiglie&owner_id=eq.' + S.ws + '&order=nome'),
      safe('br_dotazione?select=id,nome,categoria,quantita&owner_id=eq.' + S.ws + '&order=categoria,nome'),
      safe('pr_prenotazioni?select=id,nome,ora,coperti,stato&owner_id=eq.' + S.ws + '&giorno=eq.' + g + '&stato=in.(confermata,attesa)&order=ora')
    ]).then(function (r) { return { vini: r[0] || [], dot: r[1] || [], pren: r[2] || [], piatti: S.carta.filter(function (c) { return !c.vino_id; }) }; });
  }
  function recapLeggi(files, testo) {
    var w = sheet('<small class="sp-k">Foglio di recap</small><h3 class="fd sp-h">Leggo il foglio…</h3><div class="sp-rc-wait"><span class="spin"></span><p id="rcSt">' + (files.length ? 'Preparo ' + files.length + (files.length === 1 ? ' foto' : ' foto') : 'Leggo il testo') + '</p></div><div class="sp-rc-th" id="rcTh"></div>');
    var st = function (m) { var e = $('rcSt'); if (e) e.textContent = m; }, ctx;
    Promise.all(files.map(riduci)).then(function (imgs) {
      var th = $('rcTh'); if (th) th.innerHTML = imgs.map(function (u) { return '<img src="' + u + '" alt="">'; }).join('');
      st('Raccolgo carta, vini e prenotazioni…');
      return recapCtx().then(function (c) { ctx = c; return imgs; });
    }).then(function (imgs) {
      st(imgs.length ? 'Leggo ' + (imgs.length === 1 ? 'la foto' : 'le ' + imgs.length + ' foto') + ', anche la scrittura a mano: qualche secondo…' : 'Capisco il recap…');
      return token().then(function (tok) {
        return fetch('/api/assist', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (tok || '') }, body: JSON.stringify({
          mode: 'recap', images: imgs, text: testo, giorno: S.gday || giornoServizio(),
          nomi: { piatti: ctx.piatti.map(function (c) { return c.nome; }), vini: ctx.vini.map(function (v) { return v.nome + (v.annata ? ' ' + v.annata : ''); }), dotazione: ctx.dot.map(function (x) { return x.nome; }), prenotati: ctx.pren.map(function (p) { return p.nome; }) }
        }) });
      });
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || !j.recap) throw new Error(j.error || 'Non riesco a leggere il foglio (' + r.status + ')'); return j; }); })
      .then(function (j) { if (!$('sheet')) return; closeSheet(true); recapRevisione(j.recap, ctx, j.ocr || testo); })
      .catch(function (e) {
        if (!$('sheet') || $('sheet') !== w) return;
        q(w, '.sh-body').innerHTML = '<small class="sp-k">Foglio di recap</small><h3 class="fd sp-h">Non ci sono riuscito</h3><div class="notice bad">' + esc(e.message || String(e)) + '</div>' +
          '<div class="row sp-acts"><button class="btn" id="rcRe">' + IC.pen + 'Scrivilo a mano</button></div>';
        q(w, '#rcRe').onclick = function () { closeSheet(true); recapTesto(); };
      });
  }
  function norm(x) { return String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
  function trova(nome, list, key) {
    var n = norm(nome); if (!n) return null;
    var best = null, bs = 0, nw = n.split(' ').filter(function (w) { return w.length > 2; });
    list.forEach(function (o) {
      var m = norm(key(o)), sc = 0;
      if (m === n) sc = 100; else if (m.indexOf(n) === 0 || n.indexOf(m) === 0) sc = 85; else if (m.indexOf(n) > -1 || n.indexOf(m) > -1) sc = 70;
      else { var mw = m.split(' ').filter(function (w) { return w.length > 2; }), k = nw.filter(function (w) { return mw.indexOf(w) > -1; }).length; if (k) sc = Math.round(k / Math.max(nw.length, mw.length) * 90); }
      if (sc > bs) { bs = sc; best = o; }
    });
    return bs >= 45 ? best : null;
  }
  function recapRevisione(raw, ctx, ocr) {
    raw = raw || {};
    var nomeV = function (v) { return v.nome + (v.annata ? ' ' + v.annata : ''); };
    var R = {
      cassa: Object.assign({ incasso: null, contanti: null, pos: null, coperti: null }, raw.cassa || {}),
      venduto: (raw.venduto || []).filter(function (x) { return x && x.nome; }).map(function (x) { return { nome: x.nome, qta: +x.qta || null, on: true }; }),
      vini: (raw.vini || []).filter(function (x) { return x && x.nome; }).map(function (x) { var v = trova(x.nome, ctx.vini, nomeV); return { nome: x.nome, vino_id: v ? v.id : '', bottiglie: +x.bottiglie || 0, calici: +x.calici || 0, on: !!v }; }),
      no_show: (raw.no_show || []).filter(Boolean).map(function (x) { x = typeof x === 'string' ? x : x.nome; var p = trova(x, ctx.pren, function (p) { return p.nome; }); return { nome: x, id: p ? p.id : '', on: !!p }; }),
      prenotazioni: (raw.prenotazioni || []).filter(function (x) { return x && x.nome; }).map(function (x) { return { nome: x.nome, giorno: x.giorno || '', ora: String(x.ora || '').slice(0, 5), coperti: +x.coperti || 2, telefono: x.telefono || '', note: x.note || '', on: true }; }),
      rotture: (raw.rotture || []).filter(function (x) { return x && x.nome; }).map(function (x) { var o = trova(x.nome, ctx.dot, function (o) { return o.nome; }); return { nome: x.nome, dotazione_id: o ? o.id : '', qta: +x.qta || 1, on: !!o }; }),
      esauriti: (raw.esauriti || []).filter(Boolean).map(function (x) { x = typeof x === 'string' ? x : x.nome; var c = trova(x, ctx.piatti, function (c) { return c.nome; }); return { nome: x, id: c ? c.id : '', on: !!c }; }),
      note: (raw.note || []).filter(Boolean).map(String)
    };
    var lead = canLead();
    function opts(list, sel, key, vuoto) { return '<option value="">' + vuoto + '</option>' + list.map(function (o) { return '<option value="' + o.id + '"' + (o.id === sel ? ' selected' : '') + '>' + esc(key(o)) + '</option>'; }).join(''); }
    function chk(path, on) { return '<input type="checkbox" data-k="' + path + '.on"' + (on ? ' checked' : '') + ' aria-label="Applica">'; }
    function sec(tit, n, inner, hint) { return '<section class="sp-rc-sec"><h4 class="h3">' + tit + (n != null ? '<small>' + n + '</small>' : '') + '</h4>' + (hint ? '<p class="hint">' + hint + '</p>' : '') + inner + '</section>'; }
    function paint(sh) {
      var c = R.cassa, h = '<small class="sp-k">Foglio di recap · ' + esc(giornoLungo(S.gday || giornoServizio())) + '</small><h3 class="fd sp-h">Controlla e conferma</h3>' +
        '<p class="hint">Togli la spunta a quello che non va applicato, correggi i numeri e gli abbinamenti. Niente parte finché non confermi, e dopo si può annullare.</p>';
      h += sec('Cassa', null, '<div class="sp-rc-g4">' + [['incasso', 'Incasso €'], ['contanti', 'Contanti €'], ['pos', 'POS €'], ['coperti', 'Coperti']].map(function (f) { return '<label class="fld"><span>' + f[1] + '</span><input inputmode="decimal" data-k="cassa.' + f[0] + '" value="' + (c[f[0]] != null ? String(c[f[0]]).replace('.', ',') : '') + '"></label>'; }).join('') + '</div>', 'Resta nella chiusura del giorno accanto ai numeri dei tavoli chiusi.');
      if (R.vini.length) h += sec('Vini venduti', R.vini.length, R.vini.map(function (x, i) { return '<div class="sp-rc-r">' + chk('vini.' + i, x.on) + '<div class="sp-rc-m"><small>Letto: ' + esc(x.nome) + '</small><select data-k="vini.' + i + '.vino_id">' + opts(ctx.vini, x.vino_id, nomeV, '— non scaricare —') + '</select></div><label class="sp-rc-n"><input inputmode="numeric" data-k="vini.' + i + '.bottiglie" value="' + x.bottiglie + '"><small>bt</small></label><label class="sp-rc-n"><input inputmode="numeric" data-k="vini.' + i + '.calici" value="' + x.calici + '"><small>cal</small></label></div>'; }).join(''), 'Si scaricano dalla Cantina.');
      if (R.no_show.length) h += sec('No show', R.no_show.length, R.no_show.map(function (x, i) { return '<div class="sp-rc-r">' + chk('no_show.' + i, x.on) + '<div class="sp-rc-m"><small>Letto: ' + esc(x.nome) + '</small><select data-k="no_show.' + i + '.id">' + opts(ctx.pren, x.id, function (p) { return String(p.ora).slice(0, 5) + ' · ' + p.nome + ' (' + p.coperti + ')'; }, '— non trovata —') + '</select></div></div>'; }).join(''), 'La prenotazione passa a «no show».');
      if (R.prenotazioni.length) h += sec('Prenotazioni prese a voce', R.prenotazioni.length, R.prenotazioni.map(function (x, i) { return '<div class="sp-rc-r sp-rc-pr">' + chk('prenotazioni.' + i, x.on) + '<div class="sp-rc-pg"><input data-k="prenotazioni.' + i + '.nome" value="' + esc(x.nome) + '" aria-label="Nome"><input type="date" data-k="prenotazioni.' + i + '.giorno" value="' + esc(x.giorno) + '" aria-label="Giorno"><input type="time" data-k="prenotazioni.' + i + '.ora" value="' + esc(x.ora || '20:00') + '" aria-label="Ora"><input inputmode="numeric" data-k="prenotazioni.' + i + '.coperti" value="' + x.coperti + '" aria-label="Coperti"><input data-k="prenotazioni.' + i + '.telefono" value="' + esc(x.telefono) + '" placeholder="Telefono" aria-label="Telefono"></div></div>'; }).join(''), 'Entrano in Prenotazioni, canale «Telefono».');
      if (R.rotture.length) h += sec('Rotture', R.rotture.length, R.rotture.map(function (x, i) { return '<div class="sp-rc-r">' + chk('rotture.' + i, x.on) + '<div class="sp-rc-m"><small>Letto: ' + esc(x.nome) + '</small><select data-k="rotture.' + i + '.dotazione_id">' + opts(ctx.dot, x.dotazione_id, function (o) { return o.nome + ' (' + o.quantita + ')'; }, '— non in dotazione —') + '</select></div><label class="sp-rc-n"><input inputmode="numeric" data-k="rotture.' + i + '.qta" value="' + x.qta + '"><small>pz</small></label></div>'; }).join(''), 'Si tolgono dalla dotazione del Briefing.');
      if (R.esauriti.length) h += sec('Esauriti', R.esauriti.length, R.esauriti.map(function (x, i) { return '<div class="sp-rc-r">' + chk('esauriti.' + i, x.on) + '<div class="sp-rc-m"><small>Letto: ' + esc(x.nome) + '</small><select data-k="esauriti.' + i + '.id">' + opts(ctx.piatti, x.id, function (c) { return c.nome; }, '— non in carta —') + '</select></div></div>'; }).join(''), 'Si tolgono dalla carta finché non li rimetti.');
      if (R.venduto.length) h += sec('Venduto dal foglio', R.venduto.length, '<div class="sp-rc-ven">' + R.venduto.map(function (x, i) { return '<label>' + chk('venduto.' + i, x.on) + '<span>' + esc(x.nome) + '</span><input inputmode="numeric" data-k="venduto.' + i + '.qta" value="' + (x.qta == null ? '' : x.qta) + '"></label>'; }).join('') + '</div>', 'Resta nella chiusura del giorno (non tocca i tavoli).');
      if (R.note.length) h += sec('Note', R.note.length, '<ul class="sp-rc-note">' + R.note.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>');
      if (ocr) h += '<details class="sp-rc-ocr"><summary>Testo letto</summary><pre>' + esc(ocr) + '</pre></details>';
      q(sh, '.sh-body').innerHTML = h;
      var foot = q(sh, '.sh-foot'); foot.hidden = false;
      foot.innerHTML = lead ? '<div class="sp-ft"><button class="btn" id="rcNo">Lascia stare</button><button class="btn pri" id="rcOk">' + IC.check + 'Applica il recap</button></div>' : '<p class="hint c">Il recap lo conferma chi guida la sala (chef de rang, sommelier, maître).</p>';
      if (q(sh, '#rcNo')) q(sh, '#rcNo').onclick = function () { closeSheet(); };
      if (q(sh, '#rcOk')) q(sh, '#rcOk').onclick = function () { applica(this); };
    }
    function applica(b) {
      var on = function (x) { return x.on; }, c = R.cassa, dati = {
        cassa: { incasso: num(c.incasso), contanti: num(c.contanti), pos: num(c.pos), coperti: num(c.coperti) },
        venduto: R.venduto.filter(on).map(function (x) { return { nome: x.nome, qta: num(x.qta) }; }),
        vini: R.vini.filter(function (x) { return x.on && x.vino_id && (+x.bottiglie || +x.calici); }).map(function (x) { return { vino_id: x.vino_id, bottiglie: Math.max(0, Math.round(+x.bottiglie || 0)), calici: Math.max(0, Math.round(+x.calici || 0)) }; }),
        no_show: R.no_show.filter(function (x) { return x.on && x.id; }).map(function (x) { return x.id; }),
        prenotazioni: R.prenotazioni.filter(function (x) { return x.on && String(x.nome).trim(); }).map(function (x) { return { nome: x.nome, giorno: x.giorno || null, ora: x.ora || null, coperti: Math.max(1, Math.round(+x.coperti || 2)), telefono: x.telefono, note: x.note }; }),
        rotture: R.rotture.filter(function (x) { return x.on && x.dotazione_id && +x.qta > 0; }).map(function (x) { return { dotazione_id: x.dotazione_id, qta: Math.round(+x.qta) }; }),
        esauriti: R.esauriti.filter(function (x) { return x.on && x.id; }).map(function (x) { return x.id; }),
        note: R.note
      };
      var js = JSON.stringify(dati), hsh = 5381; for (var i = 0; i < js.length; i++) hsh = ((hsh * 33) ^ js.charCodeAt(i)) >>> 0;
      b.disabled = true;
      rpc('sala_recap_applica', { p_owner: S.ws, p_giorno: S.gday || giornoServizio(), p_dati: dati, p_chiave: 'rc-' + (S.gday || giornoServizio()) + '-' + hsh.toString(16) }).then(function (r) {
        vib(14); closeSheet(); S.chiusura = null;
        toast(r && r.gia ? 'Questo recap era già applicato' : 'Recap applicato · ' + (r ? r.effetti : 0) + (r && r.effetti === 1 ? ' modifica' : ' modifiche'), false, r && r.id && !r.gia ? { label: 'Annulla', fn: function () { recapAnnulla(r.id); } } : null);
        return load();
      }).then(function () { if (S.tab === 'giornata') view(); else soft(); }).catch(function (e) { fail(e); b.disabled = false; });
    }
    sheet('', function (sh) {
      paint(sh);
      sh.addEventListener('change', function (e) { var k = e.target && e.target.dataset && e.target.dataset.k; if (!k) return; var p = k.split('.'), o = R; for (var i = 0; i < p.length - 1; i++) o = o[p[i]]; o[p[p.length - 1]] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; });
    }, { tall: true });
  }
  function recapAnnulla(id) {
    rpc('sala_recap_annulla', { p_id: id }).then(function (r) { toast('Recap annullato · ' + (r ? r.annullati : 0) + ' modifiche tolte'); S.chiusura = null; return load(); }).then(function () { if (S.tab === 'giornata') view(); }).catch(fail);
  }

  // un tavolo chiuso cambia la chiusura: si ricarica se la si sta guardando
  addEventListener('sp-evento', function (e) { if (e.detail && e.detail.tipo === 'chiuso' && S.tab === 'giornata') { S.chiusura = null; view(); } });

  boot();
})();
