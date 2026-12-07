/* ═══════════════════════════════════════════════════════════════════
   SALA PRO — attrezzi comuni dei moduli
   Sessione e sala dal core, database (con la coda senza rete), testata e barra in basso,
   fogli dal fondo, avvisi, stepper, scelte, allergeni. Ogni modulo:
     var K = SPKit({ mod: 'cantina', tabs: [...], titles: {...}, icons: {...}, cache: true })
     K.start({ load: fn → Promise, views: { tab: fn(el) }, realtime: ['ca_vini', …] })
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function lsGet(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function uuid() { try { return crypto.randomUUID(); } catch (e) { return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, function () { return (Math.random() * 16 | 0).toString(16); }); } }
  function eur(n) { n = +n || 0; return '€ ' + n.toLocaleString('it-IT', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
  function num(v) { var n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : null; }
  function mins(iso) { return iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000)) : 0; }
  function dur(iso) { var m = mins(iso); return m < 60 ? m + '′' : Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0'); }
  function hhmm(iso) { var d = new Date(iso); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function day(d) { d = d || new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function addDays(k, n) { var p = k.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2]); d.setDate(d.getDate() + n); return day(d); }
  function dayLong(k) { var p = k.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2]); try { return d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }); } catch (e) { return k; } }
  function dayShort(k) { var p = k.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2]); try { return d.toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric' }); } catch (e) { return k; } }
  function q(r, s) { return r.querySelector(s); }
  function qa(r, s) { return Array.prototype.slice.call(r.querySelectorAll(s)); }
  function vib(n) { try { navigator.vibrate && navigator.vibrate(n || 8); } catch (e) {} }
  function serviceNow() { var d = new Date(), m = d.getHours() * 60 + d.getMinutes(); return m < 16 * 60 ? 'pranzo' : 'cena'; }
  function I(d, w) { return '<svg viewBox="0 0 24 24" width="' + (w || 22) + '" height="' + (w || 22) + '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; }
  var IC = {
    moduli: I('<rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/>'),
    plus: I('<path d="M12 5v14M5 12h14"/>', 18), minus: I('<path d="M5 12h14"/>', 18), close: I('<path d="M6 6l12 12M18 6L6 18"/>', 18),
    sync: I('<path d="M20 11a8 8 0 0 0-14.6-4.4L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.6 4.4L20 16"/><path d="M20 20v-4h-4"/>', 20),
    check: I('<path d="M5 12.5l4.2 4.2L19 7"/>', 16), chev: I('<path d="M9 6l6 6-6 6"/>', 16), back: I('<path d="M15 6l-6 6 6 6"/>', 16),
    edit: I('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>', 18), euro: I('<path d="M17 6.5A6.5 6.5 0 1 0 17 17.5"/><path d="M4 10.5h9M4 13.5h9"/>', 16), trash: I('<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/>', 16),
    search: I('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>', 18), user: I('<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>', 16),
    warn: I('<path d="M12 4l9 16H3z"/><path d="M12 10v4.5M12 17.5v.5"/>', 16), phone: I('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z"/>', 16),
    star: I('<path d="M12 3.5l2.6 5.3 5.9.9-4.2 4.1 1 5.8-5.3-2.8-5.3 2.8 1-5.8-4.2-4.1 5.9-.9z"/>', 16), cal: I('<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/>', 18),
    clock: I('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>', 16), table: I('<circle cx="8" cy="8" r="3.2"/><circle cx="17" cy="8" r="2.4"/><rect x="5" y="14.5" width="14" height="5" rx="1.6"/>', 18),
    glass: I('<path d="M8 3h8l-.6 5.2a3.4 3.4 0 0 1-6.8 0z"/><path d="M12 11.6V19"/><path d="M8.5 21h7"/>'), bottle: I('<path d="M10 2.5h4M10.5 2.5v4.5L8.5 10v10.5h7V10l-2-3V2.5"/><path d="M8.5 14h7"/>'),
    print: I('<path d="M7 9V3.5h10V9"/><rect x="3.5" y="9" width="17" height="8" rx="2"/><path d="M7 14h10v6.5H7z"/>', 18), share: I('<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 13v7h14v-7"/>', 18),
    list: I('<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>'), box: I('<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5"/>')
  };
  var ALLERGENI = ['glutine', 'crostacei', 'uova', 'pesce', 'arachidi', 'soia', 'latte', 'frutta a guscio', 'sedano', 'senape', 'sesamo', 'solfiti', 'lupini', 'molluschi'];
  var ROLES = { owner: 'Titolare', admin: 'Admin', maitre: 'Maître', sommelier: 'Sommelier', chef_de_rang: 'Chef de rang', demi_chef_de_rang: 'Demi chef de rang', commis: 'Commis di sala', barman: 'Barman', hostess: 'Accoglienza', staff: 'Staff' };
  var LIV = { admin: ['owner', 'admin', 'maitre'], edit: ['owner', 'admin', 'maitre', 'sommelier'], lead: ['owner', 'admin', 'maitre', 'sommelier', 'chef_de_rang'] };

  window.SPKit = function (cfg) {
    var C = window.WL_CONFIG || {}, app = document.getElementById('app');
    var K = { S: { tab: cfg.tabs[0], loaded: false, notice: '', missing: false }, esc: esc, lsGet: lsGet, lsSet: lsSet, uuid: uuid, eur: eur, num: num, mins: mins, dur: dur, hhmm: hhmm, day: day, addDays: addDays, dayLong: dayLong, dayShort: dayShort, q: q, qa: qa, vib: vib, I: I, IC: IC, ALLERGENI: ALLERGENI, ROLES: ROLES, serviceNow: serviceNow };
    var S = K.S;
    for (var ik in (cfg.icons || {})) IC[ik] = cfg.icons[ik];
    var raw = lsGet('wl_auth'), sess0 = raw && raw.currentSession ? raw.currentSession : raw;
    if (!sess0 || !sess0.user) { location.replace('/'); K.dead = true; return K; }
    S.uid = sess0.user.id; S.email = sess0.user.email || '';
    S.myName = ((sess0.user.user_metadata || {}).full_name || '').split(' ')[0] || S.email.split('@')[0];
    var wsi = lsGet('wl_ws:' + S.uid) || {};
    S.ws = wsi.ws || S.uid;
    S.role = S.ws === S.uid ? 'owner' : (wsi.role || 'staff');
    var mods = lsGet('wl_core_mods:' + S.ws);
    if (mods && mods[cfg.mod] === false) { location.replace('/'); K.dead = true; return K; }
    K.modOn = function (id) { var m = lsGet('wl_core_mods:' + S.ws); return !m || m[id] !== false; };
    (function () {
      var sn = lsGet('wl_core_snap:' + S.uid) || {};
      var k = (sn.kitchens || []).filter(function (x) { return x.ws === S.ws; })[0] || {};
      S.kname = (sn.ws === S.ws && sn.kset && sn.kset.name) || k.name || (S.ws === S.uid ? 'La mia sala' : 'Sala');
      S.mioRango = (lsGet('wl_partite:' + S.ws) || {})[S.uid] || '';
    })();
    K.can = function (l) { return (LIV[l] || []).indexOf(S.role) > -1; };
    K.$ = function (id) { return document.getElementById(id); };

    /* ── database ── */
    var sb = null, OB = null;
    function token() { if (!sb) return Promise.resolve(null); return sb.auth.getSession().then(function (r) { return r && r.data && r.data.session ? r.data.session.access_token : null; }); }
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
    K.rawRest = rawRest;
    K.rest = function (path, opt) {
      if (window.WLOutbox && !OB) OB = WLOutbox.wrap(cfg.mod + ':' + S.ws, rawRest, {
        onChange: function (n) { var b = K.$('syncBtn'); if (b) { b.classList.toggle('pend', n > 0); b.setAttribute('data-n', n || ''); } },
        onQueued: function (n) { if (n === 1 || !navigator.onLine) K.toast('Senza rete: salvato sul telefono, lo invio appena torna la connessione'); },
        onFlushed: function (n) { K.toast(n === 1 ? 'Modifica fatta senza rete inviata' : n + ' modifiche fatte senza rete inviate'); K.reload(); },
        onError: function (m) { K.toast('Una modifica fatta senza rete non è stata accettata: ' + m, true); }
      });
      return (OB || rawRest)(path, opt);
    };
    K.rpc = function (fn, body) { return rawRest('rpc/' + fn, { method: 'POST', body: body || {} }); };
    // l'AI (api/assist.js): foto ridotte sul telefono, richiesta con il token dell'utente
    K.riduci = function (file, max) {
      return new Promise(function (ok, ko) {
        var img = new Image(), u = URL.createObjectURL(file);
        img.onload = function () { var m = max || 1700, k = Math.min(1, m / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', .82)); };
        img.onerror = function () { URL.revokeObjectURL(u); ko(new Error('Non riesco ad aprire la foto')); };
        img.src = u;
      });
    };
    K.ai = function (body) {
      return token().then(function (tok) { return fetch('/api/assist', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (tok || '') }, body: JSON.stringify(body) }); })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'L’AI non risponde (' + r.status + ')'); return j; }); });
    };
    K.post = function (t, body, ret) { return K.rest(t, { method: 'POST', headers: { Prefer: ret ? 'return=representation' : 'return=minimal' }, body: body }); };
    K.patch = function (t, id, body) { return K.rest(t + '?id=eq.' + id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: body }); };
    K.del = function (t, id) { return K.rest(t + '?id=eq.' + id, { method: 'DELETE' }); };
    K.isMissing = function (e) { var m = (e && e.message) || ''; return (e && (e.code === '42P01' || e.code === 'PGRST202' || e.code === 'PGRST205')) || (/not find|does not exist|schema cache/i.test(m) && new RegExp(cfg.prefix || cfg.mod).test(m)); };
    K.errText = function (e) {
      var m = (e && e.message) || String(e);
      if (K.isMissing(e)) return 'Il database di questo modulo non è pronto: esegui supabase/tutto.sql nel SQL Editor di Supabase.';
      if (/row-level security|permission|non fai parte/i.test(m)) return 'Il tuo ruolo non permette questa modifica.';
      if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Connessione assente: riprova quando sei online.';
      return m;
    };
    K.fail = function (e) { K.toast(K.errText(e), true); };

    /* ── interfaccia ── */
    K.render = function () {
      if (!K.$('main')) shell();
      qa(document, '.tabbar button[data-t]').forEach(function (b) { var on = b.dataset.t === S.tab; b.classList.toggle('on', on); b.setAttribute('aria-current', on ? 'page' : 'false'); });
      K.$('hTitle').textContent = cfg.titles[S.tab];
      document.title = cfg.titles[S.tab] + ' · ' + S.kname;
      K.view(true);
    };
    function shell() {
      app.innerHTML =
        '<header class="top"><div class="top-in"><div class="ttl"><small class="eyb">' + esc(S.kname) + '<i>' + esc(ROLES[S.role] || 'Staff') + '</i></small><h1 class="fd" id="hTitle"></h1></div>' +
        '<div class="hbtns">' + (window.WLTema ? '<button type="button" class="th-btn" id="temaBtn" aria-label="Tema dei colori"><i></i></button>' : '') + '<button class="icb" id="syncBtn" aria-label="Aggiorna">' + IC.sync + '</button></div></div></header>' +
        '<main id="main"></main>' +
        '<nav class="tabbar" aria-label="Sezioni"><a class="tb-mod" href="/" aria-label="Torna ai moduli della sala">' + IC.moduli + '<span>Moduli</span></a>' +
        cfg.tabs.map(function (t) { return '<button type="button" data-t="' + t + '">' + IC['tab_' + t] + '<span>' + (cfg.tabLbl || cfg.titles)[t] + '</span><em class="bdg" style="display:none"></em></button>'; }).join('') +
        '</nav>';
    // il toast sta fuori dall'app (che ha il suo z-index): così resta sopra le schede aperte e il suo tasto si tocca
    if (!document.getElementById('toast')) { var tst = document.createElement('div'); tst.className = 'toast'; tst.id = 'toast'; tst.setAttribute('role', 'status'); document.body.appendChild(tst); }
      qa(document, '.tabbar button[data-t]').forEach(function (b) { b.onclick = function () { K.go(b.dataset.t); }; });
      K.$('syncBtn').onclick = function () { var b = K.$('syncBtn'); b.classList.add('busy'); K.load().then(function () { K.view(); K.toast('Aggiornato'); }).catch(K.fail).then(function () { b.classList.remove('busy'); }); };
      if (K.$('temaBtn')) K.$('temaBtn').onclick = function () { window.WLTema.open(this); };
    }
    K.go = function (t) {
      if (S.tab === t) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
      S.tab = t; history.replaceState(null, '', '#' + t);
      if (document.startViewTransition && !matchMedia('(prefers-reduced-motion:reduce)').matches) document.startViewTransition(function () { K.render(); window.scrollTo(0, 0); });
      else { K.render(); window.scrollTo(0, 0); }
    };
    K.badge = function (tab, n, hot) { var e = document.querySelector('.tabbar [data-t="' + tab + '"] .bdg'); if (!e) return; e.textContent = n || ''; e.style.display = n ? '' : 'none'; e.classList.toggle('hot', !!hot); };
    K.view = function (anim) {
      var main = K.$('main'); if (!main) return;
      var y = window.scrollY;
      var box = document.createElement('div'); box.className = 'view' + (anim ? ' in' : '');
      if (S.notice) box.innerHTML = '<div class="notice">' + esc(S.notice) + '</div>';
      var body = document.createElement('div'); box.appendChild(body);
      main.innerHTML = ''; main.appendChild(box);
      if (!S.loaded) body.innerHTML = '<div class="boot sm"><span class="spin"></span></div>';
      else if (S.missing) body.innerHTML = '<div class="empty"><div class="em-ic">' + IC.box + '</div><h3 class="fd">Database da preparare</h3><p>Su Supabase → SQL Editor incolla e lancia <b>supabase/tutto.sql</b>, poi torna qui.</p><button class="btn pri" id="retry">Fatto, ricarica</button></div>';
      else K.views[S.tab](body);
      if (K.$('retry')) K.$('retry').onclick = function () { K.load().then(K.view); };
      if (K.badges) K.badges();
      if (!anim) window.scrollTo(0, y);
    };
    K.soft = function () { K.view(); if (K.sheetRefresh && K.$('sheet')) K.sheetRefresh(); };
    K.reload = function () { return K.load().then(K.soft).catch(function () {}); };
    var tTimer;
    K.toast = function (msg, bad, act) {
      var t = K.$('toast'); if (!t) return;
      t.className = 'toast on' + (bad ? ' bad' : '');
      var acts = act ? [].concat(act) : [];
      t.innerHTML = '<span>' + esc(msg) + '</span>' + acts.map(function (a, i) { return '<button type="button" data-ta="' + i + '">' + esc(a.label) + '</button>'; }).join('');
      acts.forEach(function (a, i) { t.querySelector('[data-ta="' + i + '"]').onclick = function () { t.className = 'toast'; a.fn(); }; });
      clearTimeout(tTimer); tTimer = setTimeout(function () { t.className = 'toast'; }, acts.length ? 6000 : 2800);
    };
    // stampa un foglio (A4, nero su bianco) e condivide un testo (WhatsApp, mail…; altrimenti lo copia)
    K.stampa = function (html) {
      var d = K.$('stampa'); if (!d) { d = document.createElement('div'); d.id = 'stampa'; document.body.appendChild(d); }
      d.innerHTML = html; document.body.classList.add('stampa-on');
      var off = function () { document.body.classList.remove('stampa-on'); removeEventListener('afterprint', off); };
      addEventListener('afterprint', off); setTimeout(off, 60000);
      try { window.print(); } catch (e) { off(); }
    };
    K.condividi = function (titolo, testo) {
      if (navigator.share) { navigator.share({ title: titolo, text: testo }).catch(function () {}); return; }
      if (navigator.clipboard) navigator.clipboard.writeText(testo).then(function () { K.toast('Copiato: incollalo dove vuoi'); }, function () { prompt(titolo, testo); }); else prompt(titolo, testo);
    };
    K.sheet = function (html, mount, opt) {
      K.closeSheet(true);
      var w = document.createElement('div'); w.id = 'sheet'; w.className = 'sh-wrap';
      w.innerHTML = '<div class="sh-bg"></div><section class="sh' + (opt && opt.tall ? ' tall' : '') + '" role="dialog" aria-modal="true"><div class="sh-grip" aria-hidden="true"></div>' +
        '<button class="icb sh-x" type="button" aria-label="Chiudi">' + IC.close + '</button><div class="sh-body"></div><div class="sh-foot" hidden></div></section>';
      document.body.appendChild(w); document.body.classList.add('noscroll');
      q(w, '.sh-body').innerHTML = html;
      requestAnimationFrame(function () { w.classList.add('on'); });
      q(w, '.sh-bg').onclick = function () { K.closeSheet(); };
      q(w, '.sh-x').onclick = function () { K.closeSheet(); };
      if (mount) mount(q(w, '.sh'));
      return w;
    };
    K.closeSheet = function (now) {
      var w = K.$('sheet'); K.sheetRefresh = null; if (!w) return;
      document.body.classList.remove('noscroll');
      if (now) { w.remove(); return; }
      w.id = ''; w.classList.remove('on'); setTimeout(function () { w.remove(); }, 280);
    };
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') K.closeSheet(); });
    K.seg = function (id, value, opts) { return '<div class="seg" id="' + id + '" role="group">' + opts.map(function (o) { return '<button type="button" data-v="' + esc(o[0]) + '" class="' + (String(o[0]) === String(value) ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') + '</div>'; };
    K.bindSeg = function (root, id, fn) { qa(root, '#' + id + ' button').forEach(function (b) { b.onclick = function () { qa(root, '#' + id + ' button').forEach(function (y) { y.classList.toggle('on', y === b); }); fn(b.dataset.v); }; }); };
    K.fld = function (label, inner, hint) { return '<label class="fld"><span>' + label + '</span>' + inner + (hint ? '<small class="fh2">' + hint + '</small>' : '') + '</label>'; };
    K.stepper = function (id, v, min, max, step) { return '<div class="stp sp-stp" id="' + id + '" data-min="' + min + '" data-max="' + max + '" data-step="' + (step || 1) + '"><button type="button" data-d="-1" aria-label="Meno">' + IC.minus + '</button><input inputmode="decimal" value="' + v + '" aria-label="Quantità"><button type="button" data-d="1" aria-label="Più">' + IC.plus + '</button></div>'; };
    K.bindStepper = function (root, id, fn) {
      var el = q(root, '#' + id); if (!el) return;
      var inp = q(el, 'input'), mn = +el.dataset.min, mx = +el.dataset.max, st = +el.dataset.step || 1;
      function set(v) { v = Math.max(mn, Math.min(mx, Math.round(v / st) * st)); if (!isFinite(v)) v = mn; inp.value = String(+v.toFixed(2)).replace('.', ','); el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); if (fn) fn(v); }
      qa(el, 'button').forEach(function (b) { b.onclick = function () { vib(6); set((num(inp.value) || 0) + (+b.dataset.d) * st); }; });
      inp.onchange = function () { set(num(inp.value) || 0); };
    };
    K.stpVal = function (root, id) { var el = q(root, '#' + id + ' input'); return el ? num(el.value) || 0 : 0; };
    K.allergPills = function (sel) { return '<div class="pills sp-all">' + ALLERGENI.map(function (a) { return '<button type="button" class="pill' + (sel.indexOf(a) > -1 ? ' on warn' : '') + '" data-al="' + esc(a) + '">' + esc(a) + '</button>'; }).join('') + '</div>'; };
    K.bindAllerg = function (root, arr) { qa(root, '[data-al]').forEach(function (b) { b.onclick = function () { var a = b.dataset.al, i = arr.indexOf(a); if (i > -1) arr.splice(i, 1); else arr.push(a); b.classList.toggle('on', i < 0); b.classList.toggle('warn', i < 0); }; }); };
    K.empty = function (ic, title, text, btn) { return '<div class="empty"><div class="em-ic">' + ic + '</div><h3 class="fd">' + title + '</h3><p>' + text + '</p>' + (btn || '') + '</div>'; };

    /* ── avvio ── */
    K.start = function (o) {
      K.views = o.views; K.load = function () {
        return o.load().then(function () { S.missing = false; S.notice = ''; S.loaded = true; if (cfg.cache) lsSet(cfg.mod + '_cache:' + S.ws, o.snapshot ? o.snapshot() : null); })
          .catch(function (e) { S.loaded = true; if (K.isMissing(e)) { S.missing = true; return; } if (!o.hasData || !o.hasData()) S.notice = K.errText(e); else K.toast(K.errText(e), true); });
      };
      if (!C.supabaseUrl || !C.supabaseAnonKey || !window.supabase) {
        app.innerHTML = '<div class="empty-pg"><h1 class="fd">Configurazione mancante</h1><p>Su Vercel imposta SUPABASE_URL e SUPABASE_ANON_KEY, poi fai Redeploy.</p><a class="btn" href="/">Torna ai moduli</a></div>';
        return;
      }
      sb = window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey, { auth: { storageKey: 'wl_auth', flowType: 'pkce', detectSessionInUrl: false, persistSession: true, autoRefreshToken: true } });
      if (window.SPAvvisi) SPAvvisi.attach(sb, S.ws, S.uid);
      var h = (location.hash || '').replace('#', ''); if (cfg.tabs.indexOf(h) > -1) S.tab = h;
      // azioni dirette dalla home (es. /prenotazioni/#nuova): si eseguono una volta, a dati caricati
      var act = o.azioni && o.azioni[h] ? o.azioni[h] : null;
      if (act) { S.tab = act.tab || S.tab; try { history.replaceState(null, '', location.pathname + '#' + S.tab); } catch (e) {} }
      if (cfg.cache && o.restore) { var c = lsGet(cfg.mod + '_cache:' + S.ws); if (c) { o.restore(c); S.loaded = true; } }
      K.render();
      sb.auth.getSession().then(function (r) {
        if (!r || !r.data || !r.data.session) { location.replace('/'); return; }
        return K.load().then(K.render).then(function () { if (act) { var f = act.fn; act = null; setTimeout(f, 60); } });
      }).catch(function (e) { S.notice = K.errText(e); K.render(); });
      var rt = null;
      try {
        var ch = sb.channel(cfg.mod + '-' + S.ws), again = function () { clearTimeout(rt); rt = setTimeout(K.reload, 400); };
        (o.realtime || []).forEach(function (t) { ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: t, filter: 'owner_id=eq.' + S.ws }, again); });
        ch.subscribe();
      } catch (e) {}
      function busy() { var a = document.activeElement; return a && /INPUT|TEXTAREA|SELECT/.test(a.tagName); }
      setInterval(function () { if (!document.hidden && !busy() && !K.$('sheet')) K.reload(); }, 90000);
      document.addEventListener('visibilitychange', function () { if (!document.hidden && !busy()) K.reload(); });
      addEventListener('hashchange', function () { var t = (location.hash || '').replace('#', ''); if (t !== S.tab && cfg.tabs.indexOf(t) > -1) { S.tab = t; K.render(); } });
    };
    return K;
  };
})();
