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
    broom: I('<path d="M14 4l-4 8"/><path d="M6.5 12h7l1.5 8H5z"/><path d="M8.5 16v4M11.5 16v4"/>', 16), layers: I('<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>', 18)
  };
  var ALLERGENI = ['glutine', 'crostacei', 'uova', 'pesce', 'arachidi', 'soia', 'latte', 'frutta a guscio', 'sedano', 'senape', 'sesamo', 'solfiti', 'lupini', 'molluschi'];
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
  function zonaDi(id) { return S.zone.filter(function (z) { return z.id === id; })[0] || null; }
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
      return { k: 'marcia', l: portataBreve(pm) + ' in marcia', at: at, s: s, rr: rr, urg: mins(at) >= 18 };
    }
    if (att.length) {
      var pa = Math.min.apply(null, att.map(function (r) { return r.portata; }));
      var last = srv.reduce(function (a, r) { return !a || r.servito_il > a ? r.servito_il : a; }, null) || s.aperta_il;
      return { k: 'attesa', l: 'Marcia ' + portataBreve(pa), at: last, s: s, rr: rr, prossima: pa, urg: mins(last) >= 12 };
    }
    var ls = srv.reduce(function (a, r) { return !a || r.servito_il > a ? r.servito_il : a; }, null);
    return { k: 'servito', l: 'Tutto servito', at: ls, s: s, rr: rr };
  }
  // la prossima prenotazione del tavolo, da un'ora prima a tre ore dopo (chi è in ritardo resta visibile)
  function prenDi(t) {
    var now = new Date(), m = now.getHours() * 60 + now.getMinutes();
    return (S.pren || []).filter(function (p) { if (p.tavolo_id !== t.id) return false; var o = String(p.ora).split(':'), pm = +o[0] * 60 + +o[1]; return pm - m <= 180 && m - pm <= 60; })[0] || null;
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
      '</nav><div class="toast" id="toast" role="status"></div>';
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
    t.innerHTML = '<span>' + esc(msg) + '</span>' + (act ? '<button type="button">' + esc(act.label) + '</button>' : '');
    if (act) t.querySelector('button').onclick = function () { t.className = 'toast'; act.fn(); };
    clearTimeout(tTimer); tTimer = setTimeout(function () { t.className = 'toast'; }, act ? 6000 : 2800);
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
      '<p>' + (tot ? cop + ' coperti · ' + (tot - occ - sporchi) + ' tavoli liberi' + (sporchi ? ' · ' + sporchi + ' da riapparecchiare' : '') : 'Aggiungi gli ambienti e i tavoli: li sposti col dito.') + '</p></div>' +
      '<div class="sp-ring" style="--p:' + pct + '"><span>' + pct + '<small>%</small></span><em>occupata</em></div>' +
      '<div class="sp-kpi"><button type="button" data-go="comande"><b>' + mar + '</b><span>da comandare o marciare</span></button><button type="button" data-go="comande"><b>' + conti + '</b><span>conti chiesti</span></button><div><b>' + eur(S.oggi.incasso || 0) + '</b><span>incasso di oggi · ' + (S.oggi.coperti || 0) + ' coperti</span></div></div></section>';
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
      el.innerHTML = html; bindSala(el); return;
    }
    var z = zonaDi(S.zona);
    html += '<div class="sp-map' + (S.edit ? ' edit' : '') + '" id="map" style="--zc:' + esc(z ? z.colore : '#2A4FA5') + '">' +
      (S.edit ? '<div class="sp-grid" aria-hidden="true"></div>' : '') +
      tavoliZona().map(tavoloHTML).join('') +
      (!tavoliZona().length ? '<p class="sp-mapempty">' + (S.edit ? 'Tocca «Tavolo» per aggiungere il primo tavolo di questo ambiente.' : 'Nessun tavolo in questo ambiente.') + '</p>' : '') + '</div>';
    if (S.edit) html += '<div class="sp-editbar"><button class="btn pri" id="addTav">' + IC.plus + 'Tavolo</button>' + (z ? '<button class="btn" id="editZona">' + IC.edit + esc(z.nome) + '</button>' : '') + '<p class="hint">Trascina i tavoli per metterli al loro posto; toccane uno per numero, posti, forma e rango.</p></div>';
    else html += '<div class="sp-legend">' + ['libero', 'prenotato', 'seduto', 'attesa', 'marcia', 'servito', 'conto', 'sporco'].filter(function (k) { return k !== 'prenotato' || (S.pren || []).length; }).map(function (k) { return '<span class="lg-' + k + '"><i></i>' + COL[k] + '</span>'; }).join('') + '</div>';
    el.innerHTML = html; bindSala(el);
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
    return '<button type="button" class="sp-t f-' + esc(t.forma) + pz + (t.verticale ? ' v' : '') + ' st-' + st.k + (st.urg ? ' urg' : '') + (mio ? ' dim' : '') + '" data-t="' + t.id + '" style="left:' + t.x + '%;top:' + t.y + '%;--n:' + (+t.posti || 2) + '" aria-label="Tavolo ' + esc(t.num) + ', ' + esc(st.l) + '">' +
      '<span class="sp-ch" aria-hidden="true">' + sedie(t).map(function (p) { return '<i style="left:' + p[0].toFixed(1) + '%;top:' + p[1].toFixed(1) + '%;transform:translate(-50%,-50%) rotate(' + Math.round(p[2]) + 'deg)"></i>'; }).join('') + '</span>' +
      '<span class="sp-top"><b>' + esc(t.num) + '</b>' + (s ? '<small>' + s.coperti + IC.user + '</small>' : '<small>' + t.posti + ' p.</small>') + (corto && (t.forma === 'rettangolo' || t.forma === 'lungo') ? '<small class="sp-nm">' + esc(corto) + '</small>' : '') + '</span>' +
      (st.at && s ? '<span class="sp-tm">' + dur(st.at) + '</span>' : st.p ? '<span class="sp-tm pr">' + esc(String(st.p.ora).slice(0, 5)) + '</span>' : '') +
      (al ? '<span class="sp-al" title="Allergie">!</span>' : '') +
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
    var rr = righeDi(s), z = zonaDi(t.zona_id), tot = rr.reduce(function (a, r) { return a + r.qta * (+r.prezzo || 0); }, 0);
    var porte = {}; rr.forEach(function (r) { (porte[r.portata] = porte[r.portata] || []).push(r); });
    var keys = Object.keys(porte).map(Number).sort(function (a, b) { return a - b; });
    var sy = body.scrollTop;
    body.innerHTML =
      '<div class="sp-sh-hd st-' + st.k + '"><div><small class="sp-k">' + esc(z ? z.nome : 'Sala') + (t.rango ? ' · ' + esc(t.rango) : '') + ' · aperto alle ' + hhmm(s.aperta_il) + '</small>' +
      '<h3 class="fd sp-h">Tavolo ' + esc(t.num) + (s.nome ? ' <em>' + esc(s.nome) + '</em>' : '') + '</h3></div>' +
      '<span class="sp-stato"><i></i>' + esc(st.l) + (st.at ? ' · ' + dur(st.at) : '') + '</span></div>' +
      '<div class="sp-facts"><button type="button" id="eCop">' + IC.user + '<b>' + s.coperti + '</b> coperti</button><span>' + IC.euro + '<b>' + eur(tot) + '</b></span>' + (s.coperti > 1 && tot ? '<span>' + eur(Math.round(tot / s.coperti * 100) / 100) + ' a testa</span>' : '') + '</div>' +
      (s.allergie && s.allergie.length ? '<div class="sp-alw">' + IC.warn + '<span><b>Allergie:</b> ' + s.allergie.map(esc).join(', ') + '</span></div>' : '') +
      (s.note ? '<p class="sp-note">' + esc(s.note) + '</p>' : '') +
      (keys.length ? keys.map(function (p) {
        var list = porte[p], att = list.filter(function (r) { return r.stato === 'attesa'; }).length, mar = list.filter(function (r) { return r.stato === 'marcia'; }).length;
        var act = att ? '<button type="button" class="btn sm pri sp-mar" data-mar="' + p + '">' + IC.fire + 'Marcia</button>' : mar ? '<button type="button" class="btn sm okb" data-srv="' + p + '">' + IC.check + 'Servita</button>' : '<span class="sp-done">' + IC.check + 'servita</span>';
        var ag = p === 0 ? '' : list.reduce(function (a, r) { return !a || (r.marcia_il && r.marcia_il < a) ? r.marcia_il : a; }, null);
        return '<section class="sp-por' + (att ? ' att' : mar ? ' mar' : ' srv') + '"><header><b>' + portataLbl(p) + '</b>' + (mar && ag ? '<small>in marcia da ' + dur(ag) + '</small>' : '') + act + '</header>' +
          list.map(function (r) {
            var al = allergRiga(r, s);
            return '<button type="button" class="sp-r r-' + r.stato + '" data-r="' + r.id + '"><span class="sp-q">' + r.qta + '×</span><span class="sp-n">' + esc(r.nome) + (r.note ? '<small>' + esc(r.note) + '</small>' : '') + (al.length ? '<small class="bad">' + IC.warn + ' contiene ' + al.map(esc).join(', ') + '</small>' : '') + '</span><span class="sp-p">' + (r.prezzo != null ? eur(r.qta * r.prezzo) : '') + '</span></button>';
          }).join('') + '</section>';
      }).join('') : '<div class="sp-none"><p>Nessuna comanda ancora.</p></div>');
    var lead = canLead();
    foot.hidden = false;
    foot.innerHTML = s.stato === 'conto'
      ? '<div class="sp-conto"><span><small>Conto</small><b>' + eur(s.totale != null ? s.totale : tot) + '</b></span><button class="btn" id="riapri">Riapri</button><button class="btn pri" id="chiudi">' + IC.check + 'Pagato, libera</button></div>'
      : '<div class="sp-ft"><button class="btn pri" id="addC">' + IC.plus + 'Comanda</button><button class="btn" id="conto">' + IC.euro + 'Conto</button><button class="btn icb" id="more" aria-label="Altro">⋯</button></div>';
    body.scrollTop = sy;
    qa(body, '[data-mar]').forEach(function (b) { b.onclick = function () { marcia(s, +b.dataset.mar); }; });
    qa(body, '[data-srv]').forEach(function (b) { b.onclick = function () { b.disabled = true; vib(); rpc('sv_servito', { p_seduta: s.id, p_portata: +b.dataset.srv }).then(function () { righeDi(s).forEach(function (r) { if (r.portata === +b.dataset.srv) { r.stato = 'servito'; r.servito_il = new Date().toISOString(); } }); soft(); return load(); }).then(soft).catch(fail); }; });
    qa(body, '[data-r]').forEach(function (b) { b.onclick = function () { rigaSheet(s, rr.filter(function (r) { return r.id === b.dataset.r; })[0], t.id); }; });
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
  function marcia(s, p) {
    vib(14);
    var now = new Date().toISOString();
    righeDi(s).forEach(function (r) { if (r.stato === 'attesa' && r.portata <= p) { r.stato = 'marcia'; r.marcia_il = now; } });
    soft();
    rpc('sv_marcia', { p_seduta: s.id, p_portata: p }).then(function (n) { toast(portataLbl(p) + ' in marcia' + (n ? ' · ' + n + (n === 1 ? ' piatto' : ' piatti') : '')); return load(); }).then(soft).catch(function (e) { fail(e); load().then(soft); });
  }
  function rigaSheet(s, r, tid) {
    if (!r) return;
    var lead = canLead(), mia = r.created_by === S.uid && r.stato === 'attesa';
    var d = { qta: r.qta, portata: r.portata };
    var w = sheet('<small class="sp-k">Tavolo ' + esc(s.tavolo_num) + ' · ' + portataLbl(r.portata) + '</small><h3 class="fd sp-h">' + esc(r.nome) + '</h3>' +
      '<p class="hint">' + (r.stato === 'attesa' ? 'In attesa di marcia' : r.stato === 'marcia' ? 'In marcia dalle ' + hhmm(r.marcia_il) : 'Servito alle ' + hhmm(r.servito_il)) + '</p>' +
      '<label class="fld"><span>Quantità</span>' + stepper('rQ', r.qta, 1, 99) + '</label>' +
      '<label class="fld"><span>Uscita</span></label>' + seg('rP', r.portata, [0, 1, 2, 3, 4, 5].map(function (p) { return [p, portataBreve(p)]; })) +
      fld('Nota per la cucina', '<input id="rN" maxlength="120" value="' + esc(r.note || '') + '" placeholder="Senza cipolla, cottura media, mezza porzione…">') +
      '<div class="row sp-acts"><button class="btn pri" id="rOk">Salva</button>' + (lead || mia ? '<button class="btn danger" id="rDel">' + IC.trash + 'Togli</button>' : '') + '</div>',
    function (sh) {
      bindStepper(sh, 'rQ'); bindSeg(sh, 'rP', function (v) { d.portata = +v; });
      q(sh, '#rOk').onclick = function () {
        var body = { qta: stpVal(sh, 'rQ'), portata: d.portata, note: q(sh, '#rN').value.trim() || null };
        Object.assign(r, body);
        rest('sv_righe?id=eq.' + r.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: body }).then(function () { back(); return load(); }).then(soft).catch(fail);
      };
      if (q(sh, '#rDel')) q(sh, '#rDel').onclick = function () {
        if (r.stato !== 'attesa' && !confirm(r.nome + ' è già ' + (r.stato === 'marcia' ? 'in marcia' : 'servito') + ': toglierlo dal conto?')) return;
        S.righe = S.righe.filter(function (x) { return x.id !== r.id; });
        rest('sv_righe?id=eq.' + r.id, { method: 'DELETE' }).then(function () { back(); toast('Tolto ' + r.nome); return load(); }).then(soft).catch(fail);
      };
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
      q(sh, '#aCh').onclick = function () { chiudiSheet(s, t, righeDi(s).reduce(function (a, r) { return a + r.qta * (+r.prezzo || 0); }, 0)); };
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
  function chiudiSheet(s, t, tot) {
    var dovuto = s.totale != null ? +s.totale : tot;
    sheet('<small class="sp-k">Tavolo ' + esc(t.num) + (s.nome ? ' · ' + esc(s.nome) : '') + '</small><h3 class="fd sp-h">Chiudi il tavolo</h3>' +
      '<div class="sp-bill"><span>Dalle comande</span><b>' + eur(tot) + '</b></div>' +
      fld('Incassato', '<input id="cT" inputmode="decimal" value="' + String(Math.round(dovuto * 100) / 100).replace('.', ',') + '">', 'Cambialo se hai fatto uno sconto o il conto è stato diviso altrove.') +
      '<p class="hint">Il tavolo passa a «da riapparecchiare» finché qualcuno non lo segna pronto.</p>' +
      '<button class="btn pri wide sp-big" id="cOk">' + IC.check + 'Pagato, libera il tavolo</button>',
    function (sh) {
      q(sh, '#cOk').onclick = function () {
        var v = num(q(sh, '#cT').value); this.disabled = true;
        rpc('sv_conto', { p_seduta: s.id, p_chiudi: true, p_totale: v }).then(function () {
          vib(16); S.chiusura = null; S.sedute = S.sedute.filter(function (x) { return x.id !== s.id; }); t.da_riapparecchiare = true;
          S.oggi.incasso = (+S.oggi.incasso || 0) + (v != null ? v : dovuto); S.oggi.coperti = (+S.oggi.coperti || 0) + s.coperti;
          closeSheet(); view(); toast('Tavolo ' + t.num + ' chiuso · ' + eur(v != null ? v : dovuto), false, { label: 'Annulla', fn: function () { toast('Per riaprirlo, aprilo di nuovo dalla mappa', true); } });
          return load();
        }).then(soft).catch(function (e) { fail(e); q(sh, '#cOk').disabled = false; });
      };
    });
  }

  /* ── la carta per prendere la comanda: tocchi i piatti, scegli l'uscita, mandi ── */
  function cartaPicker(s) {
    var basket = [], cat = '', qq = '';
    var t = S.tavoli.filter(function (x) { return x.id === s.tavolo_id; })[0] || {};
    var attivi = S.carta.filter(function (c) { return c.attivo !== false; });
    var cats = []; attivi.forEach(function (c) { if (cats.indexOf(c.categoria) < 0) cats.push(c.categoria); });
    sheet('<small class="sp-k">Comanda · tavolo ' + esc(s.tavolo_num) + ' · ' + s.coperti + ' coperti</small><h3 class="fd sp-h">Cosa prendono?</h3>' +
      (s.allergie && s.allergie.length ? '<div class="sp-alw">' + IC.warn + '<span><b>Allergie:</b> ' + s.allergie.map(esc).join(', ') + '</span></div>' : '') +
      '<div class="srch sp-srch">' + IC.search + '<input id="pQ" placeholder="Cerca in carta" autocomplete="off"></div>' +
      '<div class="chips" id="pC"></div><div id="pL" class="sp-pick"></div>' +
      (attivi.length ? '' : '<div class="empty"><p>La carta è vuota. ' + (canCarta() ? 'Aggiungi piatti e vini dalla sezione Carta, oppure usa «Fuori carta».' : 'Chiedi al maître di compilarla; intanto usa «Fuori carta» dal menu ⋯ del tavolo.') + '</p></div>'),
    function (sh) {
      var foot = q(sh, '.sh-foot');
      function chips() {
        q(sh, '#pC').innerHTML = '<button type="button" class="chip' + (!cat ? ' on' : '') + '" data-c="">Tutto</button>' + cats.map(function (c) { return '<button type="button" class="chip' + (c === cat ? ' on' : '') + '" data-c="' + esc(c) + '">' + esc(c) + '</button>'; }).join('');
        qa(sh, '#pC [data-c]').forEach(function (b) { b.onclick = function () { cat = b.dataset.c; chips(); list(); }; });
      }
      function inB(c) { return basket.filter(function (b) { return b.carta_id === c.id; })[0]; }
      function list() {
        var n = qq.toLowerCase();
        var l = attivi.filter(function (c) { return (!cat || c.categoria === cat) && (!n || (c.nome + ' ' + c.categoria).toLowerCase().indexOf(n) > -1); });
        q(sh, '#pL').innerHTML = l.map(function (c) {
          var b = inB(c), bad = (c.allergeni || []).filter(function (a) { return (s.allergie || []).indexOf(a) > -1; });
          return '<button type="button" class="sp-it' + (b ? ' on' : '') + (bad.length ? ' bad' : '') + '" data-i="' + c.id + '"><span class="sp-n"><b>' + esc(c.nome) + '</b><small>' + esc(c.categoria) + ' · ' + portataBreve(c.portata) + (bad.length ? ' · contiene ' + bad.map(esc).join(', ') : '') + '</small></span>' +
            '<span class="sp-p">' + (c.prezzo != null ? eur(c.prezzo) : '') + '</span>' + (b ? '<span class="sp-cnt">' + b.qta + '</span>' : '<span class="sp-plus">' + IC.plus + '</span>') + '</button>';
        }).join('') || (attivi.length ? '<p class="hint c">Niente con «' + esc(qq) + '».</p>' : '');
        qa(sh, '[data-i]').forEach(function (b) {
          b.onclick = function () {
            var c = attivi.filter(function (x) { return x.id === b.dataset.i; })[0], x = inB(c);
            var bad = (c.allergeni || []).filter(function (a) { return (s.allergie || []).indexOf(a) > -1; });
            if (bad.length && !x && !confirm(c.nome + ' contiene ' + bad.join(', ') + ', segnalato al tavolo. Aggiungerlo lo stesso?')) return;
            vib(6);
            if (x) x.qta++; else basket.push({ carta_id: c.id, nome: c.nome, prezzo: c.prezzo, portata: c.portata, qta: 1 });
            list(); paintFoot();
          };
        });
      }
      function paintFoot() {
        if (!basket.length) { foot.hidden = true; return; }
        var n = basket.reduce(function (a, b) { return a + b.qta; }, 0), tot = basket.reduce(function (a, b) { return a + b.qta * (+b.prezzo || 0); }, 0);
        foot.hidden = false;
        foot.innerHTML = '<div class="sp-basket">' + basket.map(function (b, i) {
          return '<div class="sp-bk"><span class="sp-n">' + esc(b.nome) + '</span><button type="button" class="sp-u" data-u="' + i + '">' + portataBreve(b.portata) + '</button>' + stepper('bq' + i, b.qta, 0, 99) + '</div>';
        }).join('') + '</div>' +
          '<div class="sp-ft"><button class="btn" id="bSend">Comanda ' + n + '</button><button class="btn pri" id="bFire">' + IC.fire + 'Comanda e marcia ' + portataBreve(minPort()) + '</button></div>' + (tot ? '<p class="hint c">' + eur(tot) + '</p>' : '');
        basket.forEach(function (b, i) { bindStepper(foot, 'bq' + i, function (v) { b.qta = v; if (!v) { basket.splice(i, 1); } list(); paintFoot(); }); });
        qa(foot, '[data-u]').forEach(function (u) { u.onclick = function () { var b = basket[+u.dataset.u]; b.portata = (b.portata + 1) % 6; paintFoot(); }; });
        q(foot, '#bSend').onclick = function () { aggiungi(s, basket, t.id); };
        q(foot, '#bFire').onclick = function () { aggiungi(s, basket, t.id, minPort()); };
      }
      function minPort() { var p = basket.map(function (b) { return b.portata; }).filter(function (x) { return x > 0; }); return p.length ? Math.min.apply(null, p) : 0; }
      q(sh, '#pQ').oninput = function () { qq = this.value.trim(); list(); };
      chips(); list(); paintFoot();
    }, { tall: true });
  }
  // aggiunge le righe (con id scelti dal telefono: senza rete vanno in coda e partono dopo, senza doppioni)
  function aggiungi(s, items, tid, fire) {
    items = items.filter(function (b) { return b.qta > 0; }); if (!items.length) return;
    var now = new Date().toISOString();
    var rows = items.map(function (b) { return { id: uuid(), owner_id: S.ws, seduta_id: s.id, carta_id: b.carta_id || null, nome: b.nome, qta: b.qta, prezzo: b.prezzo == null ? null : b.prezzo, portata: b.portata, created_by: S.uid }; });
    rows.forEach(function (r) { S.righe.push(Object.assign({ stato: 'attesa', created_at: now }, r)); });
    vib(12); closeSheet(true); tavoloSheet(tid); view();
    var n = rows.reduce(function (a, r) { return a + r.qta; }, 0);
    rest('sv_righe', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: rows }).then(function () {
      if (fire != null) return marcia(s, fire);
      toast(n + (n === 1 ? ' piatto in comanda' : ' piatti in comanda') + ' · tavolo ' + s.tavolo_num);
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
    el.innerHTML = gruppi.map(function (g) {
      if (!g[1].length) return '';
      return '<h3 class="h3">' + g[0] + '<small>' + g[1].length + '</small></h3><div class="sp-cards">' + g[1].map(function (x) {
        var t = x.t, st = x.st, s = st.s, z = zonaDi(t.zona_id);
        if (!s) return '<div class="sp-card st-sporco"><div class="sp-cn"><b>' + esc(t.num) + '</b><small>' + esc(z ? z.nome : '') + '</small></div><div class="sp-ci"><span class="sp-stato"><i></i>Da riapparecchiare</span></div><button class="btn sm" data-pronto="' + t.id + '">' + IC.check + 'Pronto</button></div>';
        var rr = st.rr || [], att = rr.filter(function (r) { return r.stato === 'attesa'; }), mar = rr.filter(function (r) { return r.stato === 'marcia'; });
        var cosa = st.k === 'seduto' ? 'Seduti da ' + dur(s.aperta_il) + ': prendi la comanda' : st.k === 'attesa' ? 'Servito da ' + dur(st.at) + ': ' + att.filter(function (r) { return r.portata === st.prossima; }).map(function (r) { return r.qta + '× ' + r.nome; }).join(', ') : st.k === 'marcia' ? mar.map(function (r) { return r.qta + '× ' + r.nome; }).join(', ') : st.k === 'conto' ? 'Conto ' + eur(s.totale) + ' chiesto da ' + dur(s.conto_il) : 'Tutto servito da ' + dur(st.at);
        var btn = st.k === 'attesa' ? '<button class="btn sm pri" data-fire="' + s.id + '" data-p="' + st.prossima + '">' + IC.fire + 'Marcia ' + portataBreve(st.prossima) + '</button>' : st.k === 'seduto' ? '<button class="btn sm pri" data-com="' + t.id + '">' + IC.plus + 'Comanda</button>' : '';
        return '<div class="sp-card st-' + st.k + (st.urg ? ' urg' : '') + '" data-open="' + t.id + '"><div class="sp-cn"><b>' + esc(t.num) + '</b><small>' + esc(z ? z.nome : '') + '</small></div>' +
          '<div class="sp-ci"><span class="sp-stato"><i></i>' + esc(st.l) + (st.at ? ' · ' + dur(st.at) : '') + '</span><p>' + esc(cosa) + '</p><small>' + s.coperti + ' coperti' + (s.nome ? ' · ' + esc(s.nome) : '') + (s.allergie && s.allergie.length ? ' · <span class="bad">' + IC.warn + esc(s.allergie.join(', ')) + '</span>' : '') + '</small></div>' + btn + '</div>';
      }).join('') + '</div>';
    }).join('');
    qa(el, '[data-open]').forEach(function (c) { c.onclick = function (e) { if (e.target.closest('button')) return; tavoloSheet(c.dataset.open); }; });
    qa(el, '[data-fire]').forEach(function (b) { b.onclick = function () { var s = S.sedute.filter(function (x) { return x.id === b.dataset.fire; })[0]; if (s) marcia(s, +b.dataset.p); }; });
    qa(el, '[data-com]').forEach(function (b) { b.onclick = function () { var t = S.tavoli.filter(function (x) { return x.id === b.dataset.com; })[0], s = t && sedutaDi(t); if (s) { tavoloSheet(t.id); cartaPicker(s); } }; });
    qa(el, '[data-pronto]').forEach(function (b) { b.onclick = function () { var t = S.tavoli.filter(function (x) { return x.id === b.dataset.pronto; })[0]; t.da_riapparecchiare = false; view(); rpc('sv_riapparecchia', { p_tavolo: t.id, p_da_fare: false }).then(function () { toast('Tavolo ' + t.num + ' pronto'); return load(); }).then(soft).catch(fail); }; });
  }

  /* ══════════════ CARTA ══════════════ */
  function viewCarta(el) {
    var can = canCarta(), n = S.cartaQ.toLowerCase();
    var cats = []; S.carta.forEach(function (c) { if (cats.indexOf(c.categoria) < 0) cats.push(c.categoria); });
    var l = S.carta.filter(function (c) { return (!S.cartaCat || c.categoria === S.cartaCat) && (!n || (c.nome + ' ' + c.categoria).toLowerCase().indexOf(n) > -1); });
    var html = '<p class="lead">Piatti, vini e bevande che la brigata tocca per prendere le comande. L’uscita dice quando partono: «Subito» per bevande e vini, poi 1ª, 2ª…</p>' +
      '<div class="srch">' + IC.search + '<input id="cQ" placeholder="Cerca in carta" value="' + esc(S.cartaQ) + '" autocomplete="off"></div>' +
      (cats.length > 1 ? '<div class="chips"><button type="button" class="chip' + (!S.cartaCat ? ' on' : '') + '" data-cc="">Tutto<em>' + S.carta.length + '</em></button>' + cats.map(function (c) { return '<button type="button" class="chip' + (c === S.cartaCat ? ' on' : '') + '" data-cc="' + esc(c) + '">' + esc(c) + '<em>' + S.carta.filter(function (x) { return x.categoria === c; }).length + '</em></button>'; }).join('') + '</div>' : '') +
      (can ? '<div class="row" style="margin:4px 0 12px"><button class="btn pri" id="cAdd">' + IC.plus + 'Nuova voce</button><button class="btn" id="cImp">Incolla una lista</button></div>' : '');
    var byCat = {}; l.forEach(function (c) { (byCat[c.categoria] = byCat[c.categoria] || []).push(c); });
    html += Object.keys(byCat).map(function (k) {
      return '<h3 class="h3">' + esc(k) + '<small>' + byCat[k].length + '</small></h3><div class="panel sp-carta">' + byCat[k].map(function (c) {
        return '<button type="button" class="sp-ci2' + (c.attivo === false ? ' off' : '') + '" data-ci="' + c.id + '"><span class="sp-n"><b>' + esc(c.nome) + '</b><small>' + portataLbl(c.portata) + ((c.allergeni || []).length ? ' · ' + c.allergeni.map(esc).join(', ') : '') + (c.attivo === false ? ' · non disponibile' : '') + '</small></span><span class="sp-p">' + (c.prezzo != null ? eur(c.prezzo) : '—') + '</span></button>';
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
      '<div class="row sp-acts"><button class="btn pri" id="kOk">' + (c ? 'Salva' : 'Aggiungi in carta') + '</button>' + (c ? '<button class="btn danger" id="kDel">' + IC.trash + 'Elimina</button>' : '') + '</div>',
    function (sh) {
      bindSeg(sh, 'kU', function (v) { d.portata = +v; }); bindAllerg(sh, d.allergeni);
      q(sh, '#kC').onchange = function () { var p = CAT_PORT[this.value.trim()]; if (p != null && !c) { d.portata = p; qa(sh, '#kU button').forEach(function (b) { b.classList.toggle('on', +b.dataset.v === p); }); } };
      q(sh, '#kOk').onclick = function () {
        var body = { nome: q(sh, '#kN').value.trim(), categoria: q(sh, '#kC').value.trim() || 'Altro', prezzo: num(q(sh, '#kP').value), portata: d.portata, allergeni: d.allergeni, attivo: q(sh, '#kA').checked };
        if (!body.nome) { q(sh, '#kN').focus(); return; }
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
    html += '<section class="sp-hero"><div class="sp-hero-t"><small>' + esc(giornoLungo(d.giorno)) + '</small><h2 class="fd">' + eur(t.incasso || 0) + '</h2><p>' + (t.coperti || 0) + ' coperti · ' + (t.tavoli || 0) + ' tavoli chiusi' + (t.minuti_medi ? ' · ' + t.minuti_medi + ' minuti a tavolo' : '') + '</p></div>' +
      '<div class="sp-kpi"><div><b>' + (t.medio_coperto != null ? eur(t.medio_coperto) : '—') + '</b><span>a coperto</span></div><div><b>' + (t.medio_tavolo != null ? eur(t.medio_tavolo) : '—') + '</b><span>a tavolo</span></div><div><b>' + (pr ? pr.no_show : '—') + '</b><span>no show</span></div></div></section>';
    if (ap.tavoli) html += '<div class="notice">' + ap.tavoli + (ap.tavoli === 1 ? ' tavolo ancora aperto' : ' tavoli ancora aperti') + ' (' + ap.coperti + ' coperti): entrano nel conto quando li chiudi.</div>';
    if ((d.servizi || []).length) html += '<div class="sp-facts">' + d.servizi.map(function (x) { return '<span><b>' + (x.servizio === 'pranzo' ? 'Pranzo' : 'Cena') + '</b> ' + eur(x.incasso) + ' · ' + x.coperti + ' coperti</span>'; }).join('') + '</div>';
    if (pr) html += '<h3 class="h3">Prenotazioni</h3><div class="sp-facts"><span><b>' + pr.arrivate + '</b>/' + pr.totale + ' arrivate</span><span><b>' + pr.walk_in + '</b> walk-in</span><span><b>' + pr.cancellate + '</b> cancellate</span><span><b>' + pr.no_show + '</b> no show</span></div>';
    var ven = (d.venduto || []).filter(function (v) { return v.portata > 0; }), bev = (d.venduto || []).filter(function (v) { return v.portata === 0; });
    var max = Math.max.apply(null, [1].concat((d.venduto || []).map(function (v) { return v.qta; })));
    function righe(l) { return '<div class="panel sp-carta">' + l.map(function (v) { return '<div class="sp-ci2 sp-ven" style="--p:' + Math.round(v.qta / max * 100) + '%"><span class="sp-n"><b>' + esc(v.nome) + '</b><small>' + esc(v.categoria) + '</small></span><span class="sp-q">' + v.qta + '×</span><span class="sp-p">' + eur(v.importo) + '</span></div>'; }).join('') + '</div>'; }
    if (ven.length) html += '<h3 class="h3">Piatti<small>' + ven.reduce(function (a, v) { return a + v.qta; }, 0) + '</small></h3>' + righe(ven);
    if (bev.length) html += '<h3 class="h3">Vini e bevande<small>' + eur(bev.reduce(function (a, v) { return a + v.importo; }, 0)) + '</small></h3>' + righe(bev);
    if (!t.tavoli && !ap.tavoli) html += '<div class="empty"><div class="em-ic">' + IC.giornata + '</div><h3 class="fd">Nessun tavolo chiuso</h3><p>La chiusura si compone da sola mentre chiudi i conti: incasso, coperti, piatti e vini venduti.</p></div>';
    else html += '<div class="row" style="margin-top:14px"><button class="btn pri" id="gShare">' + IC.share + 'Condividi la chiusura</button><button class="btn" id="gCsv">' + IC.down + 'Scarica il venduto</button></div>';
    el.innerHTML = html; bindG(el);
    if ($('gShare')) $('gShare').onclick = function () { condividiChiusura(d); };
    if ($('gCsv')) $('gCsv').onclick = function () { csvChiusura(d); };
  }
  function bindG(el) {
    qa(el, '[data-gd]').forEach(function (b) { b.onclick = function () { S.gday = b.dataset.gd; S.chiusura = null; view(); }; });
    var i = q(el, '#gdSel'); if (i) i.onchange = function () { if (this.value) { S.gday = this.value; S.chiusura = null; view(); } };
  }
  function caricaGiornata() {
    var g = S.gday;
    rpc('sala_chiusura', { p_owner: S.ws, p_giorno: g }).then(function (d) { if (S.gday !== g) return; S.chiusura = d; if (S.tab === 'giornata') view(); })
      .catch(function (e) { if (S.tab === 'giornata') { var m = $('main'); if (m) m.innerHTML = '<div class="notice">' + esc(errText(e)) + '</div>'; } });
  }
  function testoChiusura(d) {
    var t = d.totale || {}, pr = d.prenotazioni;
    var x = 'CHIUSURA · ' + (d.locale || S.kname) + ' · ' + giornoLungo(d.giorno) + '\n' + 'Incasso ' + eur(t.incasso) + ' · ' + (t.coperti || 0) + ' coperti · ' + (t.tavoli || 0) + ' tavoli' + (t.medio_coperto != null ? ' · ' + eur(t.medio_coperto) + ' a coperto' : '') + '\n';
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
  // un tavolo chiuso cambia la chiusura: si ricarica se la si sta guardando
  addEventListener('sp-evento', function (e) { if (e.detail && e.detail.tipo === 'chiuso' && S.tab === 'giornata') { S.chiusura = null; view(); } });

  boot();
})();
