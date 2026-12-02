/* ═══════════════════════════════════════════════════════════════════
   SALA PRO — CORE
   Login Google, sale (la propria e quelle delle brigate), moduli attivi,
   brigata di sala con ruoli, nome e logo del locale.

   Compatibilità con i moduli (es. /servizio/):
     · stessa sessione Supabase  → localStorage 'wl_auth'
     · stessa sala attiva        → localStorage 'wl_ws:<id utente>' = { ws, role, teams }
     · moduli attivi (cache)     → localStorage 'wl_core_mods:<sala>' = { id: true/false }
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var C = window.WL_CONFIG || {};
  var AUTH_KEY = 'wl_auth';
  var ROLES = { owner: 'Titolare', admin: 'Admin', maitre: 'Maître', sommelier: 'Sommelier', chef_de_rang: 'Chef de rang', demi_chef_de_rang: 'Demi chef de rang', commis: 'Commis di sala', barman: 'Barman', hostess: 'Accoglienza', staff: 'Staff' };
  var ROLE_LIST = ['admin', 'maitre', 'sommelier', 'chef_de_rang', 'demi_chef_de_rang', 'commis', 'barman', 'hostess', 'staff'];
  var MODS = window.MODULI || [];
  var S = { sb: null, user: null, uid: null, kitchens: [], ws: null, role: null, mods: {}, kset: null, notice: '', noticeBad: false };
  var app = document.getElementById('app');

  /* ── utilità ── */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(id) { return document.getElementById(id); }
  function lsGet(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function initials(s) { s = String(s || '').trim(); if (!s) return '·'; var p = s.split(/\s+/); return (p[0][0] + (p[1] ? p[1][0] : '')).toUpperCase(); }
  function roleLabel(r) { return ROLES[r] || 'Staff'; }
  function isAdmin() { return S.role === 'owner' || S.role === 'admin' || S.role === 'maitre'; }
  function isOwner() { return S.ws === S.uid; }
  function firstName() { var m = (S.user && S.user.user_metadata) || {}; var n = m.full_name || m.name || ''; return n ? n.split(' ')[0] : ''; }
  function email() { return (S.user && S.user.email) || ''; }
  function serviceName(d) {
    d = d || new Date(); var m = d.getHours() * 60 + d.getMinutes();
    if (m < 5 * 60) return 'Fuori servizio';
    if (m < 11 * 60 + 45) return 'Mise en place di sala';
    if (m < 15 * 60 + 30) return 'Servizio di pranzo';
    if (m < 19 * 60) return 'Mise en place della sera';
    return 'Servizio di cena';
  }
  function dateLong(d) { d = d || new Date(); try { return d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }); } catch (e) { return d.toDateString(); } }
  function timeNow(d) { d = d || new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function greeting() { var h = new Date().getHours(); return h < 13 ? 'Buongiorno' : h < 18 ? 'Buon pomeriggio' : 'Buonasera'; }
  function cleanUrl(keep) {
    var u = new URL(location.href);
    ['code', 'error', 'error_description', 'error_code', 'state'].concat(keep ? [] : ['join']).forEach(function (p) { u.searchParams.delete(p); });
    return u.origin + u.pathname + (u.search || '');
  }
  function errText(e) {
    var m = (e && e.message) || String(e);
    if (/sala_moduli|schema cache|does not exist|brigata_mine/i.test(m)) return 'Il database non è ancora pronto: esegui supabase/tutto.sql nel SQL Editor di Supabase.';
    if (/duplicate key|unique/i.test(m)) return 'Questo valore è già usato da un altro locale.';
    if (/Failed to fetch|NetworkError/i.test(m)) return 'Connessione assente: riprova quando sei online.';
    return m;
  }

  /* ── database (REST con il token dell'utente) ── */
  function rest(path, opt) {
    opt = opt || {};
    return S.sb.auth.getSession().then(function (r) {
      var tok = r && r.data && r.data.session ? r.data.session.access_token : C.supabaseAnonKey;
      var h = { apikey: C.supabaseAnonKey, 'Content-Type': 'application/json' };
      if (!/^sb_/.test(tok)) h.Authorization = 'Bearer ' + tok;   // le chiavi nuove (sb_publishable_…) vanno solo in «apikey»
      if (opt.headers) for (var k in opt.headers) h[k] = opt.headers[k];
      return (window.WLNet ? WLNet.fetch : fetch)(C.supabaseUrl + '/rest/v1/' + path, { method: opt.method || 'GET', headers: h, body: opt.body ? JSON.stringify(opt.body) : undefined });
    }).then(function (r) {
      return r.text().then(function (t) {
        var d = null; try { d = t ? JSON.parse(t) : null; } catch (e) {}
        if (!r.ok) { var er = new Error((d && (d.message || d.error)) || ('Errore ' + r.status)); er.status = r.status; throw er; }
        return d;
      });
    });
  }
  function rpc(fn, body) { return rest('rpc/' + fn, { method: 'POST', body: body || {} }); }

  /* ══════════════ AVVIO ══════════════ */
  function boot() {
    if (!C.supabaseUrl || !C.supabaseAnonKey || !window.supabase) {
      app.innerHTML = '<div class="login"><div class="mark">' + markSvg() + '</div><h1 class="fd">Configurazione mancante</h1><p>Su Vercel imposta <b>SUPABASE_URL</b> e <b>SUPABASE_ANON_KEY</b> (Settings → Environment Variables), poi fai Redeploy.</p></div>';
      return;
    }
    S.sb = window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey, {
      auth: { storageKey: AUTH_KEY, flowType: 'pkce', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true }
    });
    S.sb.auth.onAuthStateChange(function (ev) { if (ev === 'SIGNED_OUT') renderLogin(); });
    S.sb.auth.getSession().then(function (r) {
      var u = new URL(location.href), fromLogin = u.searchParams.has('code');
      if (fromLogin || u.searchParams.has('error')) history.replaceState(null, '', cleanUrl(true) + location.hash);
      var sess = r && r.data && r.data.session;
      if (!sess) return renderLogin(u.searchParams.get('error_description') || '');
      S.user = sess.user; S.uid = sess.user.id;
      if (fromLogin) showMarcia();
      else fastPaint();
      return start();
    }).catch(function (e) { renderLogin(errText(e)); });
  }

  function markSvg() { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3h8l-.6 5.2a3.4 3.4 0 0 1-6.8 0z"/><path d="M12 11.6V19"/><path d="M8.5 21h7"/><path d="M8.4 6.5h7.2"/></svg>'; }

  /* ══════════════ ACCESSO ══════════════ */
  function signIn(selectAccount) {
    return S.sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: cleanUrl(true), queryParams: selectAccount ? { prompt: 'select_account' } : {} } });
  }
  // il biglietto d'accesso: testata, servizio, moduli, accesso
  function ticketHTML(b, opt) {
    b = b || {}; opt = opt || {};
    var lines = [], D = function () { return ''; };
    lines.push('<div class="tl" ' + D() + '><span>' + esc(serviceName()) + '</span><span>' + timeNow() + '</span></div>');
    lines.push('<div class="tl" ' + D() + '><span>' + esc(dateLong()) + '</span></div>');
    lines.push('<hr class="cut">');
    MODS.forEach(function (m) {
      var on = m.stato === 'pronto';
      lines.push('<div class="tl' + (on ? '' : ' off') + '" ' + D() + '><span class="q">' + (on ? '1' : '–') + '</span><span class="it">' + esc(m.breve || m.nome) + '</span><span class="st">' + (on ? '' : 'in arrivo') + '</span></div>');
    });
    var actsDelay = '2.05s';
    return '<article class="ticket" aria-label="Accesso">' +
      '<header class="hd">' + (b.logo ? '<img src="' + esc(b.logo) + '" alt="">' : '<div class="mk">' + markSvg() + '</div>') +
      '<div class="name">' + esc(b.brand_name || 'Sala Pro') + '</div>' +
      (b.brand_sub ? '<div class="sub">' + esc(b.brand_sub) + '</div>' : '<div class="sub scena">La sala, il servizio e la cantina,<br>apparecchiati in un’unica mise en place.</div>') + '</header>' +
      '<hr class="cut">' + lines.join('') + '<hr class="cut">' +
      (opt.acts === false ? '' : '<div class="acts" style="--d:' + actsDelay + '">' +
        (opt.join ? '<p class="n" style="font-family:var(--sans);margin-bottom:4px">Sei stato invitato nella brigata di sala. Accedi con l’email Google che hai comunicato.</p>' : '') +
        '<button class="gbtn" id="gIn">' + googleSvg() + 'Accedi con Google</button>' +
        '<button class="linkbtn" id="gOther">Usa un altro account Google</button>' +
        (opt.err ? '<p class="err">' + esc(opt.err) + '</p>' : '') + '</div>') +
      '</article>';
  }
  // barra del telefono in tinta col pass (ambra), poi di nuovo quella dell'app
  function tinta(c) { var m = document.querySelector('meta[name="theme-color"]'); if (m) { if (!m.dataset.base) m.dataset.base = m.getAttribute('content'); m.setAttribute('content', c || m.dataset.base); } }
  function passHTML(b, opt) {
    tinta('#EFAE52');
    return '<div class="pass' + (opt && opt.go ? ' go' : '') + '" id="pass"><div class="lamp" aria-hidden="true"></div><div class="rail" aria-hidden="true"></div>' +
      ticketHTML(b, opt) + (opt && opt.go ? '<div class="stamp" aria-hidden="true">In sala!</div>' : '') +
      '<p class="bottom">Sala Pro</p></div>';
  }
  function renderLogin(err) {
    var u = new URL(location.href), slug = u.searchParams.get('a');
    var draw = function (b) {
      app.innerHTML = passHTML(b, { err: err, join: u.searchParams.get('join') });
      $('gIn').onclick = function () { this.disabled = true; signIn(false); };
      $('gOther').onclick = function () { signIn(true); };
    };
    if (slug && S.sb) rest('rpc/get_branding', { method: 'POST', body: { p_slug: slug } }).then(function (r) { draw(r && r[0]); }, function () { draw(); });
    else draw();
  }
  // dopo l'accesso: il biglietto viene timbrato «In sala!» mentre la sala si carica
  function showMarcia() {
    var b = null;
    try { var p = lsGet('wl_ws:' + S.uid); if (p && p.ws && p.teams) p.teams.forEach(function (t) { if (t.ws === p.ws) b = { brand_name: t.name, brand_sub: t.sub, logo: t.logo }; }); } catch (e) {}
    app.innerHTML = passHTML(b, { go: true, acts: false });
    S.marcia = Date.now() + 1100;
  }
  function googleSvg() { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.3 14.6 2.3 12 2.3 6.7 2.3 2.4 6.6 2.4 12s4.3 9.7 9.6 9.7c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"/></svg>'; }
  function signOut() { S.sb.auth.signOut().then(function () { renderLogin(); }); }

  /* ══════════════ CUCINE ══════════════ */
  function wsKey() { return 'wl_ws:' + S.uid; }
  function saveWs() {
    lsSet(wsKey(), { ws: S.ws, role: S.ws === S.uid ? null : S.role, teams: S.kitchens.filter(function (k) { return k.ws !== S.uid; }).map(function (k) { return { ws: k.ws, role: k.role, name: k.name, sub: k.sub, logo: k.logo }; }) });
  }
  function start() {
    if (!S.marcia && !S.fast) app.innerHTML = '<div class="boot"><span class="spin"></span></div>';
    var joinOwner = new URL(location.href).searchParams.get('join');
    var step = Promise.resolve(null);
    if (joinOwner && /^[0-9a-f-]{36}$/i.test(joinOwner)) {
      step = rpc('brigata_join', { p_owner: joinOwner }).catch(function () { return null; });
      history.replaceState(null, '', cleanUrl(false) + location.hash);
    }
    return step.then(function (joinRes) {
      return Promise.all([
        rpc('brigata_mine'),
        rest('user_settings?select=user_id,slug,brand_name,brand_sub,logo&user_id=eq.' + S.uid)
      ]).then(function (res) {
        S.notice = ''; S.noticeBad = false;
        var teams = res[0] || [], own = res[1] && res[1][0];
        if (!own) rest('user_settings?on_conflict=user_id', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: { user_id: S.uid } }).catch(function () {});
        S.kitchens = [{ ws: S.uid, role: 'owner', name: (own && own.brand_name) || '', sub: (own && own.brand_sub) || '', logo: (own && own.logo) || '' }]
          .concat(teams.map(function (t) { return { ws: t.owner_id, role: t.role, name: t.brand_name || '', sub: t.brand_sub || '', logo: t.logo ? String(t.logo).slice(0, 60000) : '' }; }));
        var prev = lsGet(wsKey()) || {};
        var prevTeams = prev.teams || [];
        var fresh = S.kitchens.filter(function (k) { return k.ws !== S.uid && !prevTeams.some(function (p) { return p.ws === k.ws; }); })[0];
        var want = prev.ws || S.uid;
        if (joinRes === 'active' && joinOwner) want = joinOwner;
        else if (fresh && prev.ws) want = fresh.ws;
        if (!S.kitchens.some(function (k) { return k.ws === want; })) want = S.uid;
        if (joinRes === 'pending') { S.notice = 'Richiesta inviata: vedrai la sala quando l’admin ti avrà approvato.'; S.noticeBad = false; }
        else if (joinRes === 'error') { S.notice = 'Il link d’invito non è valido.'; S.noticeBad = true; }
        return useKitchen(want, true);
      });
    }).catch(function (e) {
      S.notice = errText(e); S.noticeBad = true;
      if (S.fast && S.kitchens.length) { render(); return; }
      S.kitchens = [{ ws: S.uid, role: 'owner', name: '', sub: '', logo: '' }];
      return useKitchen(S.uid, true);
    });
  }
  function snapKey() { return 'wl_core_snap:' + S.uid; }
  function saveSnap() { lsSet(snapKey(), { ws: S.ws, role: S.role, kitchens: S.kitchens, mods: S.mods, kset: S.kset }); }
  function fastPaint() {
    var sn = lsGet(snapKey()); if (!sn || !sn.kitchens || !sn.kitchens.length) return;
    S.kitchens = sn.kitchens; S.ws = sn.ws; S.role = sn.role; S.mods = sn.mods || {}; S.kset = sn.kset || { name: '', sub: '', logo: '', slug: '' };
    S.fast = true; render();
  }
  function useKitchen(ws, silent) {
    var k = S.kitchens.filter(function (x) { return x.ws === ws; })[0] || S.kitchens[0];
    S.ws = k.ws; S.role = k.role; saveWs();
    if (!silent) app.innerHTML = '<div class="boot"><span class="spin"></span></div>';
    return Promise.all([
      rest('sala_moduli?select=module_id,enabled,settings&owner_id=eq.' + S.ws).catch(function (e) { if (!S.notice) { S.notice = errText(e); S.noticeBad = true; } return []; }),
      rest('user_settings?select=user_id,slug,brand_name,brand_sub,logo&user_id=eq.' + S.ws).catch(function () { return []; }),
      rest('sala_ranghi?select=user_id,rango&owner_id=eq.' + S.ws).then(function (r) { S.partOk = true; return r; }).catch(function () { S.partOk = false; return []; })
    ]).then(function (res) {
      S.partite = {}; (res[2] || []).forEach(function (r) { if (r.rango) S.partite[r.user_id] = r.rango; }); savePartite();
      S.mods = {}; (res[0] || []).forEach(function (r) { S.mods[r.module_id] = r; });
      var st = (res[1] && res[1][0]) || {};
      S.kset = { slug: st.slug || '', name: st.brand_name || k.name || '', sub: st.brand_sub || k.sub || '', logo: st.logo || k.logo || '' };
      k.name = S.kset.name; k.sub = S.kset.sub; k.logo = S.kset.logo;
      cacheMods(); saveSnap(); render();
      if (window.SPAvvisi) SPAvvisi.attach(S.sb, S.ws, S.uid);
    });
  }
  // ranghi della brigata di sala: ognuno sceglie il suo, titolare/admin/maître li cambiano a tutti
  var PARTITE = [['Rango 1', '#2A4FA5'], ['Rango 2', '#8B1E2F'], ['Rango 3', '#3D7A4A'], ['Rango 4', '#7A5A1E'], ['Bar', '#8B4A1E'], ['Cantina', '#6A2A4A'], ['Accoglienza', '#555555']];
  function partColor(p) { var x = PARTITE.filter(function (y) { return y[0] === p; })[0]; return x ? x[1] : '#7A8376'; }
  function savePartite() { lsSet('wl_partite:' + S.ws, S.partite || {}); }
  function partOpts(sel) { return '<option value="">Nessun rango</option>' + PARTITE.map(function (p) { return '<option' + (p[0] === sel ? ' selected' : '') + '>' + p[0] + '</option>'; }).join(''); }
  function setPartita(uid, val) {
    S.partite = S.partite || {}; if (val) S.partite[uid] = val; else delete S.partite[uid]; savePartite();
    return rest('sala_ranghi?on_conflict=owner_id,user_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: { owner_id: S.ws, user_id: uid, rango: val || null, updated_at: new Date().toISOString() } });
  }
  function modOn(m) { if (m.stato !== 'pronto') return false; var r = S.mods[m.id]; return r ? !!r.enabled : !!m.predef; }
  function modAllowed(m) { return S.role === 'owner' || !m.ruoli || !m.ruoli.length || m.ruoli.indexOf(S.role) > -1; }
  function cacheMods() { var o = {}; MODS.forEach(function (m) { o[m.id] = modOn(m); }); lsSet('wl_core_mods:' + S.ws, o); }

  /* ══════════════ INTERFACCIA ══════════════ */
  function route() { var h = (location.hash || '').replace('#', ''); var ok = ['home', 'moduli', 'brigata', 'sala']; if (ok.indexOf(h) < 0) h = 'home'; if (h !== 'home' && !isAdmin()) h = 'home'; return h; }
  function kitLogo(k, cls) { return k.logo ? '<img class="lg ' + (cls || '') + '" src="' + esc(k.logo) + '" alt="">' : '<span class="lg ph ' + (cls || '') + '">' + esc(initials(k.name || 'Sala')) + '</span>'; }
  function kitName(k) { return k.name || (k.ws === S.uid ? 'La mia sala' : 'Sala senza nome'); }

  var TAB_ORDER = ['home', 'moduli', 'brigata', 'sala'];
  function render(force) {
    if (S.marcia) {
      var wait = Math.max(0, S.marcia - Date.now()); S.marcia = 0;
      setTimeout(function () { var p = $('pass'); if (p) p.classList.add('leave'); setTimeout(render, 420); }, wait);
      return;
    }
    setTimeout(function () { tinta(document.getElementById('pass') ? '#EFAE52' : null); }, 0);
    var k = S.kitchens.filter(function (x) { return x.ws === S.ws; })[0];
    var r = route();
    var sig = S.ws + '|' + S.role + '|' + kitName(k) + '|' + (k.sub || '') + '|' + (k.logo || '').length;
    if (force || !$('main') || app.dataset.sig !== sig) { shell(k, r); app.dataset.sig = sig; }
    view(r);
  }
  function shell(k, r) {
    var av = (S.user.user_metadata || {}).avatar_url;
    document.title = kitName(k);
    var tabs = [['home', 'Home']].concat(isAdmin() ? [['moduli', 'Moduli'], ['brigata', 'Brigata'], ['sala', 'Locale']] : []);
    app.innerHTML =
      '<header class="top"><div class="top-in">' +
        '<button class="kit" id="kitBtn" aria-label="Cambia sala">' + kitLogo(k) + '<span style="min-width:0"><b>' + esc(kitName(k)) + '</b><small>' + esc(k.sub || roleLabel(S.role)) + '</small></span>' +
        '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg></button>' +
        (window.WLTema ? '<button type="button" class="th-btn hm" id="temaBtn" aria-label="Tema dei colori, per tutti i moduli"><i></i></button>' : '') +
        '<button class="me" id="meBtn" aria-label="Account">' + (av ? '<img src="' + esc(av) + '" alt="" referrerpolicy="no-referrer">' : esc(initials(firstName() || email()))) + '</button>' +
      '</div>' +
      (tabs.length > 1 ? '<nav class="tabs" id="tabs">' + tabs.map(function (t) { return '<button class="tab" data-r="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '<span class="ink" aria-hidden="true"></span></nav>' : '') +
      '</header><main id="main"></main>';
    Array.prototype.forEach.call(app.querySelectorAll('.tab'), function (b) { b.onclick = function () { if (route() !== b.dataset.r) location.hash = b.dataset.r; }; });
    $('kitBtn').onclick = openSheet; $('meBtn').onclick = openSheet;
    if ($('temaBtn')) $('temaBtn').onclick = function () { WLTema.open(this); };
    S.lastRoute = null;
  }
  function moveInk(instant) {
    var nav = $('tabs'); if (!nav) return;
    var on = nav.querySelector('.tab.on'), ink = nav.querySelector('.ink'); if (!on || !ink) return;
    if (instant) ink.style.transition = 'none';
    ink.style.width = on.offsetWidth + 'px'; ink.style.transform = 'translateX(' + on.offsetLeft + 'px)';
    if (instant) { void ink.offsetWidth; ink.style.transition = ''; }
  }
  function view(r) {
    var main = $('main'), prev = S.lastRoute; S.lastRoute = r;
    Array.prototype.forEach.call(app.querySelectorAll('.tab'), function (b) { b.classList.toggle('on', b.dataset.r === r); b.setAttribute('aria-current', b.dataset.r === r ? 'page' : 'false'); });
    moveInk(!prev);
    main.innerHTML = S.notice ? '<div class="notice' + (S.noticeBad ? ' bad' : '') + '">' + esc(S.notice) + '</div>' : '';
    var box = document.createElement('div');
    box.className = 'view' + (prev && TAB_ORDER.indexOf(r) < TAB_ORDER.indexOf(prev) ? ' back' : '');
    if (!prev || prev === r) box.className = '';
    main.appendChild(box);
    ({ home: viewHome, moduli: viewModuli, brigata: viewBrigata, sala: viewCucina })[r](box);
    if (prev && prev !== r) window.scrollTo(0, 0);
  }
  addEventListener('resize', function () { moveInk(true); });

  /* ── Home ── */
  function viewHome(el) {
    var k = S.kitchens.filter(function (x) { return x.ws === S.ws; })[0];
    var on = MODS.filter(function (m) { return modOn(m) && modAllowed(m); });
    var soon = MODS.filter(function (m) { return m.stato !== 'pronto'; });
    var off = MODS.filter(function (m) { return m.stato === 'pronto' && !modOn(m); });
    var where = isOwner() ? 'nella tua sala' : 'nella brigata di ' + kitName(k);
    var has = function (id) { return on.some(function (m) { return m.id === id; }); };
    var I = function (d) { return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
    // tasti rapidi: le quattro cose che si fanno di più, solo per i moduli accesi
    var quick = [
      has('prenotazioni') && ['/prenotazioni/#nuova', I('<path d="M12 5v14M5 12h14"/>'), 'Prenotazione'],
      has('prenotazioni') && ['/prenotazioni/#walkin', I('<path d="M13 4a1.6 1.6 0 1 0 0 .1M10 21l2-6 3 3v3M8 12l3-3 3 2 3 1M9 9l-2 5"/>'), 'Walk-in'],
      has('servizio') && ['/servizio/', I('<circle cx="12" cy="12" r="8"/><path d="M12 8v8M8 12h8"/>'), 'Apri tavolo'],
      has('briefing') && ['/briefing/', I('<path d="M6 3h9l3 3v15H6z"/><path d="M9 11h6M9 15h6"/>'), 'Briefing'],
      has('ospitalita') && ['/ospitalita/', I('<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l2.5 2.5M14 9l2 2"/>'), 'Arrivi']
    ].filter(Boolean);
    el.innerHTML =
      '<section class="dash-hd"><div class="dash-hi"><h1>' + greeting() + (firstName() ? ', ' + esc(firstName()) : '') + ' <span class="wave" aria-hidden="true">👋</span></h1>' +
      '<p class="when">' + esc(dateLong()) + ' · <b>' + esc(serviceName()) + '</b> · ' + esc(where) + '</p></div>' +
      '<div class="dash-live"><b id="dashClock">' + oraOra() + '</b><span class="live"><i></i>LIVE</span><span class="role"><i aria-hidden="true"></i>' + esc(roleLabel(S.role)) + '</span>' +
      (S.partOk !== false ? '<button type="button" class="part pbtn" id="myPart" style="--pc:' + partColor((S.partite || {})[S.uid]) + '" aria-label="Il mio rango"><i aria-hidden="true"></i><b>' + esc((S.partite || {})[S.uid] || 'Il mio rango') + '</b><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>' : '') + '</div></section>' +
      (quick.length ? '<nav class="dash-quick" aria-label="Azioni rapide">' + quick.map(function (x) { return '<a href="' + x[0] + '">' + x[1] + '<span>' + x[2] + '</span></a>'; }).join('') + '</nav>' : '') +
      ((S.partite || {})[S.uid] || S.partOk === false || ['chef_de_rang', 'demi_chef_de_rang', 'commis'].indexOf(S.role) < 0 ? '' : '<div class="notice">Scegli il tuo rango qui sopra: il Servizio ti mostra prima i tuoi tavoli.</div>') +
      (isAdmin() ? '<div id="dbSal"></div>' : '') +
      '<div id="cruscotto" class="kpis sk"><div class="kpi"></div><div class="kpi"></div><div class="kpi"></div><div class="kpi"></div><div class="kpi"></div><div class="kpi"></div></div>' +
      '<div id="dashMid"></div>' +
      (on.length
        ? '<h2 class="h2">Moduli della sala</h2><div class="stations">' + on.map(function (m) {
            return '<a class="station" data-mod="' + esc(m.id) + '" href="' + esc(m.path) + '">' +
              '<span class="ic">' + m.icona + '</span>' +
              '<div class="row2"><div><b>' + esc(m.nome) + '</b><p>' + esc(m.desc) + '</p></div><span class="go">Apri</span></div></a>';
          }).join('') + '</div>'
        : '<div class="card empty"><h3>Nessun modulo attivo</h3><p>' + (isAdmin() ? 'Scegli i moduli da usare in questa sala: compariranno qui per tutta la brigata.' : 'L’admin della sala non ha ancora attivato moduli.') + '</p>' +
          (isAdmin() ? '<a class="btn pri" href="#moduli">Scegli i moduli</a>' : '') + '</div>') +
      (soon.length || (isAdmin() && off.length)
        ? '<h2 class="h2">' + (isAdmin() && off.length ? 'Altri moduli' : 'In arrivo') + '</h2><div class="soon">' + (isAdmin() ? off : []).concat(soon).map(function (m) {
            var ready = m.stato === 'pronto';
            return '<div class="r"><span class="ic">' + m.icona + '</span><span class="tx"><b>' + esc(m.nome) + '</b><small>' + esc(m.desc) + '</small></span>' +
              (ready ? '<a class="btn sm" href="#moduli">Attiva</a>' : (isAdmin() && off.length ? '<em>In arrivo</em>' : '')) + '</div>';
          }).join('') + '</div>'
        : '') +
      '<div id="diario"></div>';
    cruscotto(el, has);
    var mp = el.querySelector('#myPart');
    if (mp) mp.onclick = partitaSheet;
    salute(el.querySelector('#dbSal'));
    diario(el.querySelector('#diario'));
  }

  function oraOra() { var d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  setInterval(function () { var c = document.getElementById('dashClock'); if (c) c.textContent = oraOra(); }, 15000);
  // le iniziali colorate degli ospiti, sempre dello stesso colore per lo stesso nome
  var AVC = ['#7C6EF5', '#4EC97A', '#D4A843', '#4DBBDB', '#F57AB5', '#E07B5C', '#8B78D4', '#5EC490'];
  function avatar(n) {
    n = String(n || '?'); var h = 0; for (var i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) >>> 0;
    var w = n.replace(/^(mr\.?|mrs\.?|sig\.?ra?|dott\.?|famiglia)\s+/i, '').split(/[\s&]+/).filter(Boolean);
    return '<span class="av" style="--avc:' + AVC[h % AVC.length] + '">' + esc(((w[0] || '?')[0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase()) + '</span>';
  }
  function eur0(n) { n = +n || 0; return '€ ' + n.toLocaleString('it-IT', { minimumFractionDigits: 0, maximumFractionDigits: n % 1 ? 2 : 0 }); }
  // il cruscotto della serata (supabase/giornata.sql: sala_cruscotto): riquadri, prossimi arrivi, allergie
  function cruscotto(el, has) {
    var box = el.querySelector('#cruscotto'), mid = el.querySelector('#dashMid'), K = 'sp_crusc:' + S.ws;
    function paint(d) {
      if (!box || !box.isConnected || !d) return;
      var p = d.prenotazioni || {}, sa = d.sala || {}, inc = d.incasso || {}, ca = d.cantina || {}, br = d.briefing;
      var tiles = [];
      if (has('prenotazioni')) tiles.push(['viola', 'Prenotazioni', p.totale, p.coperti + ' coperti' + (p.attesa ? ' · ' + p.attesa + ' in attesa' : ''), '/prenotazioni/']);
      if (has('prenotazioni')) tiles.push(['oro', 'VIP', p.vip, 'questa sera', '/prenotazioni/']);
      if (has('servizio')) tiles.push(['verde', 'Seduti', sa.coperti, sa.aperti + (sa.aperti === 1 ? ' tavolo' : ' tavoli') + ' su ' + sa.tavoli, '/servizio/']);
      if (has('servizio')) tiles.push(['blu', 'Da fare', (sa.conti || 0) + (sa.da_riapparecchiare || 0), (sa.conti === 1 ? '1 conto' : (sa.conti || 0) + ' conti') + ' · ' + (sa.da_riapparecchiare || 0) + ' da riapparecchiare', '/servizio/#comande']);
      if (has('servizio')) tiles.push(['menta', 'Incasso', eur0(inc.totale), (+sa.aperto ? '+ ' + eur0(sa.aperto) + ' ai tavoli aperti' : inc.coperti + ' coperti chiusi'), '/servizio/#giornata']);
      if (has('cantina')) tiles.push(['rosa', 'Cantina', ca.sotto || 0, (ca.sotto === 1 ? 'vino' : 'vini') + ' sotto scorta' + (ca.finiti ? ' · ' + ca.finiti + ' finiti' : ''), '/cantina/']);
      else if (has('briefing')) tiles.push(['rosa', 'Briefing', br ? (br.letto ? '✓' : '!') : '—', br ? (br.letto ? 'letto' : 'da leggere') : 'non ancora scritto', '/briefing/']);
      box.classList.remove('sk');
      box.innerHTML = tiles.map(function (t) { return '<a class="kpi k-' + t[0] + '" href="' + t[4] + '"><small>' + esc(t[1]) + '</small><b>' + esc(t[2] == null ? '0' : t[2]) + '</b><span>' + esc(t[3]) + '</span></a>'; }).join('');
      if (!mid) return;
      var arr = d.prossimi || [], al = d.allergie || [];
      var html = '';
      if (has('prenotazioni')) html += '<section class="card dash-card"><header><h3>Prossimi arrivi</h3><a href="/prenotazioni/">Agenda</a></header>' + (arr.length ? arr.map(function (r) {
          return '<a class="dash-r" href="/prenotazioni/">' + avatar(r.nome) + '<span class="t"><b>' + esc(r.nome) + '</b><small>' + r.coperti + (r.coperti === 1 ? ' ospite' : ' ospiti') + ' · ' + esc(String(r.ora).slice(0, 5)) + (r.tavolo ? ' · tavolo ' + esc(r.tavolo) : '') + (r.occasione ? ' · ' + esc(r.occasione) : '') + '</small></span>' +
            (r.tipo === 'vip' ? '<em class="vip">VIP</em>' : r.visite > 2 ? '<em class="hab">' + r.visite + '° visita</em>' : '') + '</a>';
        }).join('') : '<p class="dash-vuoto">Nessun arrivo in programma.</p>') + '</section>';
      if (has('prenotazioni') || has('servizio')) html += '<section class="card dash-card dash-al"><header><h3><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4l9 16H3z"/><path d="M12 10v4.5M12 17.5v.5"/></svg>Allergie questa sera</h3></header>' + (al.length ? al.map(function (a) {
          return '<div class="dash-a"><b>' + esc(a.nome) + '</b><small>' + (a.seduti ? 'al tavolo ' + esc(a.tavolo || '') : (a.ora ? 'alle ' + esc(String(a.ora).slice(0, 5)) : '') + (a.tavolo ? ' · tavolo ' + esc(a.tavolo) : '')) + '</small><span>' + (a.allergie || []).map(function (x) { return '<i>' + esc(x) + '</i>'; }).join('') + '</span></div>';
        }).join('') : '<p class="dash-vuoto">Nessuna allergia segnalata.</p>') + '</section>';
      mid.innerHTML = html ? '<div class="dash-grid">' + html + '</div>' : '';
    }
    var c = lsGet(K); if (c) paint(c);
    rpc('sala_cruscotto', { p_owner: S.ws }).then(function (d) { lsSet(K, d); paint(d); }).catch(function () { if (!c && box) { box.classList.remove('sk'); box.innerHTML = ''; } });
  }
  var crT = null;
  addEventListener('sp-evento', function () { clearTimeout(crT); crT = setTimeout(function () { var app = document.getElementById('cruscotto'); if (app && app.parentNode) cruscotto(app.parentNode, function (id) { return MODS.some(function (m) { return m.id === id && modOn(m) && modAllowed(m); }); }); }, 700); });

  // il database ha gli SQL che servono a questa versione dell'app? (sala_schema ↔ SALA_SCHEMA in core/moduli.js)
  function salute(box) {
    if (!box) return;
    var K = 'sp_salute:' + S.ws, c = lsGet(K), want = window.SALA_SCHEMA || {};
    function paint(v) {
      if (!box.isConnected) return;
      var manca = Object.keys(want).filter(function (f) { return !(v && v[f] >= want[f]); });
      box.innerHTML = manca.length ? '<div class="notice dbsal"><b>Il database va aggiornato</b><p>Su Supabase → SQL Editor incolla e lancia <code>supabase/tutto.sql</code> (contiene tutto, nell’ordine giusto, e si può rilanciare).</p><p class="dbsal-m">Da aggiornare: ' + manca.map(function (f) { return '<code>' + esc(f) + '</code>'; }).join(' ') + '</p><button type="button" class="btn sm" id="dbSalR">Fatto, ricontrolla</button></div>' : '';
      var r = box.querySelector('#dbSalR'); if (r) r.onclick = function () { lsSet(K, null); salute(box); };
      return manca.length;
    }
    if (c && Date.now() - c.t < 6 * 3600e3 && !paint(c.v)) return;
    rpc('sala_salute').then(function (d) { var v = (d && d.versioni) || {}; if (!paint(v)) lsSet(K, { t: Date.now(), v: v }); })
      .catch(function (e) { if (e && (e.status === 404 || /sala_salute|Could not find/i.test(e.message || ''))) paint({}); });
  }
  // il diario della sala: cosa è successo nelle ultime ore, scritto dal database (supabase/eventi.sql)
  var ICO_EV = { aperto: '◎', marcia: '🔥', conto: '€', chiuso: '✓', spostato: '⇄', nuova: '✦', attesa: '⌛', arrivo: '➜', no_show: '✕', cancellata: '✕', finito: '◍', scorta: '◍', briefing: '✎' };
  function diario(box) {
    if (!box) return;
    rpc('sala_diario', { p_owner: S.ws, p_limite: 30 }).then(function (l) {
      if (!box.isConnected) return;
      l = (l || []).filter(function (e) { return Date.now() - new Date(e.at).getTime() < 18 * 3600e3; }).slice(0, 12);
      if (!l.length) { box.innerHTML = ''; return; }
      box.innerHTML = '<h2 class="h2">Diario della sala</h2><div class="card sp-diario">' + l.map(function (e) {
        var d = new Date(e.at);
        return '<div class="ev ' + esc(e.livello) + '"><time>' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + '</time><i aria-hidden="true">' + (ICO_EV[e.tipo] || '•') + '</i><span><b>' + esc(e.titolo) + '</b>' + (e.testo ? '<small>' + esc(e.testo) + '</small>' : '') + '</span></div>';
      }).join('') + '</div>';
    }).catch(function () { box.innerHTML = ''; });
  }
  var diarioT = null;
  addEventListener('sp-evento', function () { clearTimeout(diarioT); diarioT = setTimeout(function () { var b = document.getElementById('diario'); if (b) diario(b); }, 600); });

  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a.station');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    a.classList.add('opening');
  });

  /* ── Moduli ── */
  function viewModuli(el) {
    el.innerHTML = '<div class="card"><h3 class="fd">Moduli della sala</h3><p class="n">Accendi solo quelli che ti servono. Spegnere un modulo lo nasconde a tutta la brigata: i suoi dati restano salvati.</p>' +
      MODS.map(function (m) {
        var ready = m.stato === 'pronto';
        return '<div class="mod"><span class="ic">' + m.icona + '</span><span class="tx"><b>' + esc(m.nome) + '</b><small>' + esc(m.desc) + '</small></span>' +
          (ready ? '<label class="sw" aria-label="Attiva ' + esc(m.nome) + '"><input type="checkbox" data-m="' + esc(m.id) + '"' + (modOn(m) ? ' checked' : '') + '><span></span></label>'
                 : '<span class="badge warn">In arrivo</span>') + '</div>';
      }).join('') + '<p class="msg" id="modMsg"></p></div>';
    Array.prototype.forEach.call(el.querySelectorAll('[data-m]'), function (inp) {
      inp.onchange = function () {
        var id = inp.dataset.m, val = inp.checked; inp.disabled = true; $('modMsg').textContent = 'Salvo…';
        rest('sala_moduli?on_conflict=owner_id,module_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: { owner_id: S.ws, module_id: id, enabled: val, updated_at: new Date().toISOString() } })
          .then(function () { S.mods[id] = { module_id: id, enabled: val }; cacheMods(); $('modMsg').textContent = val ? 'Modulo attivato.' : 'Modulo spento.'; })
          .catch(function (e) { inp.checked = !val; $('modMsg').textContent = errText(e); })
          .then(function () { inp.disabled = false; });
      };
    });
  }

  /* ── Brigata ── */
  function roleOpts(sel) { return ROLE_LIST.map(function (r) { return '<option value="' + r + '"' + (r === sel ? ' selected' : '') + '>' + ROLES[r] + '</option>'; }).join(''); }
  function inviteLink() { var q = (S.kset.slug && isOwner() ? 'a=' + encodeURIComponent(S.kset.slug) + '&' : '') + 'join=' + S.ws; return location.origin + '/?' + q; }
  function viewBrigata(el) {
    el.innerHTML = '<div class="card"><h3 class="fd">Invita nella brigata</h3>' +
      '<p class="n"><b>Admin e Maître</b> gestiscono tutto: sala, tavoli, carta, brigata. <b>Sommelier</b> cura carta dei vini e cantina. <b>Chef de rang</b> guida il suo rango. <b>Demi chef de rang, Commis, Barman, Accoglienza e Staff</b> aprono i tavoli e prendono le comande. I permessi valgono in tutti i moduli e li applica il database.</p>' +
      '<div class="row"><input class="in" id="invEmail" type="email" placeholder="email@gmail.com" autocomplete="off"><select class="in sm" id="invRole">' + roleOpts('commis') + '</select></div>' +
      '<div class="row" style="margin-top:10px"><button class="btn gold" id="invAdd">Aggiungi</button><button class="btn" id="invShare">Invia il link</button><button class="btn" id="invCopy">Copia link</button></div>' +
      '<p class="msg" id="teamMsg"></p></div>' +
      '<div class="card"><h3 class="fd">Membri</h3><div id="team"><p class="n">Caricamento…</p></div></div>';
    loadTeam();
    $('invAdd').onclick = function () {
      var em = $('invEmail').value.trim().toLowerCase(), role = $('invRole').value, msg = $('teamMsg');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) { msg.textContent = 'Scrivi un’email valida.'; return; }
      if (em === email().toLowerCase()) { msg.textContent = 'È il tuo account.'; return; }
      msg.textContent = 'Aggiungo…';
      rest('brigata?on_conflict=owner_id,email', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: { owner_id: S.ws, email: em, role: role, status: 'invited' } })
        .then(function () { $('invEmail').value = ''; msg.textContent = 'Aggiunto. Ora invia il link a ' + em + '.'; loadTeam(); })
        .catch(function (e) { msg.textContent = errText(e); });
    };
    $('invShare').onclick = function () {
      var t = 'Ti ho aggiunto alla brigata' + (S.kset.name ? ' di ' + S.kset.name : ' di sala') + '. Apri il link e accedi con Google:\n' + inviteLink();
      if (navigator.share) { navigator.share({ title: S.kset.name || 'Sala', text: t }).catch(function () {}); return; }
      location.href = 'mailto:?subject=' + encodeURIComponent('Invito in brigata') + '&body=' + encodeURIComponent(t);
    };
    $('invCopy').onclick = function () {
      var l = inviteLink();
      if (navigator.clipboard) navigator.clipboard.writeText(l).then(function () { $('teamMsg').textContent = 'Link copiato.'; }, function () { prompt('Copia il link', l); });
      else prompt('Copia il link', l);
    };
  }
  function loadTeam() {
    var box = $('team'), msg = $('teamMsg'); if (!box) return;
    rest('brigata?select=*&owner_id=eq.' + S.ws + '&order=status.desc,created_at.asc').then(function (rows) {
      rows = rows || [];
      if (!rows.length) { box.innerHTML = '<p class="n">Nessun membro ancora.</p>'; return; }
      box.innerHTML = rows.map(function (m) {
        var st = m.status === 'pending' ? '<span class="badge warn">Richiesta</span>' : m.status === 'invited' ? '<span class="badge">Invitato</span>' : '<span class="badge ok">Attivo</span>';
        return '<div class="mem" data-id="' + esc(m.id) + '"><span class="who"><b>' + esc(m.name || m.email) + '</b><small>' + esc(m.email) + '</small></span>' + st +
          '<select class="in sm" data-a="role" aria-label="Ruolo">' + roleOpts(m.role) + '</select>' +
          (m.member_id && S.partOk !== false ? '<select class="in sm" data-a="part" aria-label="Rango">' + partOpts((S.partite || {})[m.member_id]) + '</select>' : '') +
          (m.status === 'pending' ? '<button class="btn sm gold" data-a="ok">Approva</button>' : '') +
          '<button class="btn sm danger" data-a="del">' + (m.status === 'pending' ? 'Rifiuta' : 'Rimuovi') + '</button></div>';
      }).join('');
      Array.prototype.forEach.call(box.querySelectorAll('.mem'), function (row) {
        var id = row.dataset.id, m = rows.filter(function (x) { return x.id === id; })[0];
        var patch = function (body, ok) {
          rest('brigata?id=eq.' + id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: body })
            .then(function () { msg.textContent = ok; loadTeam(); }).catch(function (e) { msg.textContent = errText(e); });
        };
        row.querySelector('[data-a=role]').onchange = function () { patch({ role: this.value }, 'Ruolo aggiornato.'); };
        var pt = row.querySelector('[data-a=part]'); if (pt) pt.onchange = function () { setPartita(m.member_id, this.value).then(function () { msg.textContent = 'Rango aggiornato.'; }).catch(function (e) { msg.textContent = errText(e); }); };
        var okb = row.querySelector('[data-a=ok]'); if (okb) okb.onclick = function () { patch({ status: 'active', role: row.querySelector('[data-a=role]').value }, 'Accesso approvato.'); };
        row.querySelector('[data-a=del]').onclick = function () {
          if (!confirm((m.status === 'pending' ? 'Rifiutare la richiesta di ' : 'Togliere dalla brigata ') + (m.name || m.email) + '?')) return;
          rest('brigata?id=eq.' + id, { method: 'DELETE' }).then(function () { msg.textContent = 'Fatto.'; loadTeam(); }).catch(function (e) { msg.textContent = errText(e); });
        };
      });
    }).catch(function (e) { box.innerHTML = '<p class="n">' + esc(errText(e)) + '</p>'; });
  }

  /* ── Locale: nome, logo, indirizzo ── */
  function shrinkLogo(file) {
    return new Promise(function (ok, ko) {
      var rd = new FileReader();
      rd.onerror = ko;
      rd.onload = function () {
        var im = new Image();
        im.onerror = function () { ko(new Error('Immagine non leggibile')); };
        im.onload = function () {
          var max = 256, s = Math.min(1, max / Math.max(im.width, im.height));
          var c = document.createElement('canvas'); c.width = Math.round(im.width * s); c.height = Math.round(im.height * s);
          c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
          var d = c.toDataURL('image/webp', 0.9); if (d.indexOf('image/webp') < 0) d = c.toDataURL('image/png');
          ok(d);
        };
        im.src = rd.result;
      };
      rd.readAsDataURL(file);
    });
  }
  function slugify(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40); }
  function viewCucina(el) {
    var logo = S.kset.logo;
    el.innerHTML = '<div class="card"><h3 class="fd">Nome e logo</h3><p class="n">Compaiono in tutta l’app, nei moduli e nella pagina d’accesso.</p>' +
      '<div class="logo-ed">' + (logo ? '<img class="pv" id="pv" src="' + esc(logo) + '" alt="">' : '<span class="pv ph" id="pv">Nessun logo</span>') +
      '<div class="row"><label class="btn">Carica logo<input type="file" accept="image/*" id="logoFile" hidden></label>' + (logo ? '<button class="btn ghost" id="logoDel">Togli</button>' : '') + '</div></div>' +
      '<label class="l" for="kName">Nome del locale</label><input class="in" id="kName" maxlength="60" value="' + esc(S.kset.name) + '" placeholder="Es. Ristorante Da Mario">' +
      '<label class="l" for="kSub">Sottotitolo</label><input class="in" id="kSub" maxlength="60" value="' + esc(S.kset.sub) + '" placeholder="Es. Sala · Hotel Bellavista">' +
      (isOwner() ? '<label class="l" for="kSlug">Indirizzo personale della pagina d’accesso</label><input class="in" id="kSlug" maxlength="40" value="' + esc(S.kset.slug) + '" placeholder="es. piano-nel-cielo"><p class="n" id="slugInfo" style="margin-top:6px"></p>' : '') +
      '<button class="btn gold wide" id="kSave" style="margin-top:14px">Salva</button><p class="msg" id="kMsg"></p></div>' +
      '<div class="card" id="kitCard"><h3 class="fd">Collegamento con la cucina</h3><p class="n">Un indirizzo privato da cui Chef’s Organizer (o il tuo commercialista) legge la chiusura di ogni giornata: incasso, coperti, pranzo e cena, piatti e vini venduti, prenotazioni e no show. Chi ha l’indirizzo legge solo il riepilogo, non entra nell’app; lo puoi revocare quando vuoi.</p>' +
      '<div id="kitList"></div><div class="row" style="margin-top:10px"><input class="in" id="kitNome" maxlength="60" placeholder="A chi lo dai (es. Cucina, Commercialista)"><button class="btn gold" id="kitNew">Crea l’indirizzo</button></div><p class="msg" id="kitMsg"></p></div>' +
      '<div class="card" id="demoCard"><h3 class="fd">Sala demo</h3><p class="n">Carica una sala di prova per vedere subito il Servizio: due ambienti con 16 tavoli, la carta, qualche tavolo già aperto con le comande, prenotazioni di oggi e domani con schede ospite, una cantina di 9 etichette e il briefing della sera. Tutto è segnato «DEMO» e si toglie con un tocco, senza toccare i dati veri.</p>' +
      '<div class="row" style="margin-top:10px"><button class="btn gold" id="demoOn">Carica la sala demo</button><button class="btn ghost" id="demoOff" style="display:none">Togli i dati demo</button></div><p class="msg" id="demoMsg"></p></div>';
    bindDemo(); bindKit();
    var showSlug = function () { var s = $('kSlug') && slugify($('kSlug').value); if ($('slugInfo')) $('slugInfo').textContent = s ? location.origin + '/?a=' + s : 'Facoltativo: un indirizzo che mostra il tuo logo prima dell’accesso.'; };
    if ($('kSlug')) { $('kSlug').oninput = showSlug; showSlug(); }
    $('logoFile').onchange = function (e) {
      var f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
      shrinkLogo(f).then(function (d) {
        logo = d; var pv = $('pv'); var im = document.createElement('img'); im.className = 'pv'; im.id = 'pv'; im.alt = ''; im.src = d; pv.replaceWith(im);
        $('kMsg').textContent = 'Anteprima: premi «Salva» per confermare.';
      }, function (er) { $('kMsg').textContent = errText(er); });
    };
    if ($('logoDel')) $('logoDel').onclick = function () { logo = ''; var pv = $('pv'); var sp = document.createElement('span'); sp.className = 'pv ph'; sp.id = 'pv'; sp.textContent = 'Nessun logo'; pv.replaceWith(sp); $('kMsg').textContent = 'Premi «Salva» per confermare.'; };
    $('kSave').onclick = function () {
      var name = $('kName').value.trim(), sub = $('kSub').value.trim(), slug = $('kSlug') ? slugify($('kSlug').value) : S.kset.slug;
      if ($('kSlug') && $('kSlug').value.trim() && slug.length < 2) { $('kMsg').textContent = 'L’indirizzo deve avere almeno 2 caratteri.'; return; }
      $('kMsg').textContent = 'Salvo…'; $('kSave').disabled = true;
      var p = isOwner()
        ? rest('user_settings?on_conflict=user_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: { user_id: S.uid, brand_name: name || null, brand_sub: sub || null, logo: logo || null, slug: slug || null, updated_at: new Date().toISOString() } })
        : rpc('brigata_save_settings', { p_owner: S.ws, p_data: {}, p_brand: { name: name, sub: sub, logo: logo } });
      p.then(function () {
        S.kset.name = name; S.kset.sub = sub; S.kset.logo = logo; S.kset.slug = slug;
        var k = S.kitchens.filter(function (x) { return x.ws === S.ws; })[0]; k.name = name; k.sub = sub; k.logo = logo;
        saveWs(); saveSnap(); render(); var m = $('kMsg'); if (m) m.textContent = 'Salvato.';
      }).catch(function (e) { $('kMsg').textContent = errText(e); $('kSave').disabled = false; });
    };
  }

  // collegamento con la cucina: chiavi per /api/riepilogo (supabase/giornata.sql). La chiave si vede una volta sola.
  function bindKit() {
    var list = $('kitList'), msg = $('kitMsg'); if (!list) return;
    function url(k) { return location.origin + '/api/riepilogo?k=' + k; }
    function carica() {
      rpc('sala_chiavi_elenco', { p_owner: S.ws }).then(function (l) {
        l = l || [];
        list.innerHTML = l.map(function (c) { return '<div class="mem"><span class="who"><b>' + esc(c.nome) + '</b><small>creato il ' + new Date(c.creata_il).toLocaleDateString('it-IT') + ' · ' + (c.ultimo_uso ? 'letto ' + c.usi + (c.usi === 1 ? ' volta' : ' volte') + ', l’ultima il ' + new Date(c.ultimo_uso).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'mai usato') + '</small></span><button class="btn sm danger" data-rev="' + esc(c.id) + '">Revoca</button></div>'; }).join('');
        Array.prototype.forEach.call(list.querySelectorAll('[data-rev]'), function (b) { b.onclick = function () { if (!confirm('Revocare questo indirizzo? Chi lo usa non potrà più leggere i riepiloghi.')) return; rpc('sala_chiave_revoca', { p_id: b.dataset.rev }).then(function () { msg.textContent = 'Revocato.'; carica(); }).catch(function (e) { msg.textContent = errText(e); }); }; });
      }).catch(function (e) { list.innerHTML = /sala_chiavi|Could not find/i.test(e.message || '') ? '<p class="n">Prima esegui supabase/tutto.sql nel SQL Editor di Supabase.</p>' : ''; });
    }
    $('kitNew').onclick = function () {
      var b = this; b.disabled = true; msg.textContent = 'Creo…';
      rpc('sala_chiave_nuova', { p_owner: S.ws, p_nome: $('kitNome').value.trim() || 'Cucina' }).then(function (k) {
        b.disabled = false; $('kitNome').value = '';
        msg.innerHTML = '<b>Copialo adesso: non si vedrà più.</b><br><code class="kit-url">' + esc(url(k)) + '</code><br><button class="btn sm" id="kitCopy">Copia l’indirizzo</button>';
        $('kitCopy').onclick = function () { var u = url(k); if (navigator.clipboard) navigator.clipboard.writeText(u).then(function () { $('kitCopy').textContent = 'Copiato'; }, function () { prompt('Copia l’indirizzo', u); }); else prompt('Copia l’indirizzo', u); };
        carica();
      }).catch(function (e) { b.disabled = false; msg.textContent = errText(e); });
    };
    carica();
  }

  // dati demo: caricati e tolti dal database (servizio/supabase/schema.sql)
  function bindDemo() {
    var on = $('demoOn'), off = $('demoOff'), msg = $('demoMsg'); if (!on) return;
    function stato(n) { on.style.display = n > 0 ? 'none' : ''; off.style.display = n > 0 ? '' : 'none'; msg.textContent = n > 0 ? 'Dati demo caricati (' + n + ' righe). Apri i moduli per provarli.' : ''; }
    function err(e) { var t = errText(e); msg.textContent = /sala_demo|schema cache|does not exist|Could not find/i.test(t) ? 'Prima esegui supabase/tutto.sql nel SQL Editor di Supabase.' : t; on.disabled = off.disabled = false; }
    rpc('sala_demo_stato', { p_owner: S.ws }).then(function (r) { stato((r && r.caricati) || 0); }, function () {});
    function pulisci() { try { Object.keys(localStorage).forEach(function (k) { if (/^(sv_)[a-z0-9_]*cache/i.test(k)) localStorage.removeItem(k); }); } catch (e) {} }
    on.onclick = function () {
      on.disabled = true; msg.textContent = 'Apparecchio la sala demo…';
      rpc('sala_demo_carica', { p_owner: S.ws }).then(function (r) { on.disabled = false; pulisci(); stato((r && r.righe) || 1); msg.textContent = 'Fatto: ' + r.tavoli + ' tavoli, ' + r.aperti + ' tavoli in servizio, prenotazioni, cantina, briefing, bar e un piccolo albergo. Apri i moduli.'; }, err);
    };
    off.onclick = function () {
      if (!confirm('Togliere tutti i dati demo? I dati veri restano.')) return;
      off.disabled = true; msg.textContent = 'Tolgo i dati demo…';
      rpc('sala_demo_togli', { p_owner: S.ws }).then(function (r) { off.disabled = false; pulisci(); stato(0); msg.textContent = 'Tolti ' + ((r && r.tolti) || 0) + ' elementi demo.'; }, err);
    };
  }

  /* ── foglio: il mio rango, in griglia (niente menu a tendina) ── */
  function partitaSheet() {
    var mia = (S.partite || {})[S.uid] || '', per = {};
    try { per = (JSON.parse(localStorage.getItem('wl_brief:' + S.ws + ':' + S.uid) || 'null') || {}).perPart || {}; } catch (e) {}
    var cell = function (k, nome, col) {
      var n = per[k || '-'];
      return '<button type="button" class="pcell' + (mia === k ? ' on' : '') + '" data-part="' + esc(k) + '" style="--pc:' + col + '"><i></i><b>' + esc(nome) + '</b><small>' + (k ? (n ? n + ' tavoli aperti' : 'i tuoi tavoli prima') : 'vedo tutta la sala') + '</small></button>';
    };
    var bg = document.createElement('div'); bg.className = 'sheet-bg';
    bg.innerHTML = '<div class="sheet" role="dialog" aria-label="Il mio rango"><small class="sh-k">Il mio rango</small><h3 class="fd">Dove servi oggi?</h3>' +
      '<p class="n" style="margin:-6px 0 14px">Il Servizio ti mostra prima i tavoli del tuo rango.</p>' +
      '<div class="pgrid">' + PARTITE.map(function (p) { return cell(p[0], p[0], p[1]); }).join('') + cell('', 'Nessun rango', 'var(--acciaio)') + '</div>' +
      '<div class="row" style="margin-top:14px"><button class="btn ghost" id="ptClose">Chiudi</button></div></div>';
    document.body.appendChild(bg);
    requestAnimationFrame(function () { bg.classList.add('on'); });
    var close = function () { bg.classList.remove('on'); setTimeout(function () { bg.remove(); }, 200); };
    bg.onclick = function (e) { if (e.target === bg) close(); };
    bg.querySelector('#ptClose').onclick = close;
    Array.prototype.forEach.call(bg.querySelectorAll('[data-part]'), function (b) {
      b.onclick = function () {
        var v = b.dataset.part; close();
        if (v === mia) return;
        setPartita(S.uid, v).then(function () { render(); }).catch(function (e) { S.notice = errText(e); S.noticeBad = true; render(); });
      };
    });
  }

  /* ── foglio: cambio sala e account ── */
  function openSheet() {
    var bg = document.createElement('div'); bg.className = 'sheet-bg';
    bg.innerHTML = '<div class="sheet" role="dialog" aria-label="Sale e account">' +
      '<h3 class="fd">Sale</h3>' +
      S.kitchens.map(function (k) {
        return '<button class="opt' + (k.ws === S.ws ? ' on' : '') + '" data-ws="' + esc(k.ws) + '">' + kitLogo(k) + '<span><b>' + esc(kitName(k)) + '</b><small>' + esc(roleLabel(k.role)) + '</small></span></button>';
      }).join('') +
      (window.WLTema ? '<h3 class="fd" style="margin-top:16px">Aspetto</h3><button class="thr" id="shTema"><i></i><span><b>Tema dei colori</b><small>vale per la home e per tutti i moduli</small></span></button>' : '') +
      '<h3 class="fd" style="margin-top:16px">Account</h3>' +
      '<p class="n" style="margin-bottom:10px">' + esc(email()) + '</p>' +
      '<div class="row"><button class="btn" id="swAcc">Cambia account</button><button class="btn danger" id="outAcc">Esci</button><button class="btn ghost" id="shClose">Chiudi</button></div></div>';
    document.body.appendChild(bg);
    requestAnimationFrame(function () { bg.classList.add('on'); });
    var close = function () { bg.classList.remove('on'); setTimeout(function () { bg.remove(); }, 200); };
    bg.onclick = function (e) { if (e.target === bg) close(); };
    $('shClose').onclick = close;
    if ($('shTema')) $('shTema').onclick = function () { close(); setTimeout(function () { WLTema.open($('temaBtn')); }, 220); };
    $('swAcc').onclick = function () { signIn(true); };
    $('outAcc').onclick = function () { if (confirm('Uscire da questo account? I dati restano salvati.')) { close(); signOut(); } };
    Array.prototype.forEach.call(bg.querySelectorAll('.opt'), function (b) {
      b.onclick = function () { close(); if (b.dataset.ws !== S.ws) { S.notice = ''; location.hash = 'home'; useKitchen(b.dataset.ws); } };
    });
  }

  /* Gesto «indietro» sulla home (scorrimento da sinistra su iPhone, tasto indietro su Android):
     con una finestra aperta (rango, sale e account, segnala intolleranza, ricerca) la chiude invece di uscire.
     All'apertura (dentro il tocco) si aggiunge una voce alla cronologia; chiudendo dal tasto la si toglie. */
  (function () {
    var pushed = false, skip = false;
    function aperta() { return document.querySelector('.sheet-bg, #cxBg'); }
    new MutationObserver(function () {
      var o = aperta();
      if (o && !pushed) { try { history.pushState({ wlSheet: 1 }, '', location.href); pushed = true; } catch (e) {} }
      else if (!o && pushed) { pushed = false; if (history.state && history.state.wlSheet) { skip = true; history.back(); } }
    }).observe(document.body, { childList: true });
    addEventListener('popstate', function () {
      if (skip) { skip = false; return; }
      if (!pushed) return;
      pushed = false;
      if ($('cxBg') && window.WLCerca) { WLCerca.chiudi(); return; }
      var bg = document.querySelector('.sheet-bg'); if (bg) bg.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    // tornando alla home dalla cache del browser: niente stazioni «in apertura» né finestre rimaste aperte
    addEventListener('pageshow', function (e) {
      if (!e.persisted) return;
      [].forEach.call(document.querySelectorAll('.station.opening'), function (a) { a.classList.remove('opening'); });
      [].forEach.call(document.querySelectorAll('.sheet-bg, .wsw-bg'), function (n) { n.remove(); });
      if ($('cxBg') && window.WLCerca) { try { WLCerca.chiudi(); } catch (x) {} }
      pushed = false;
    });
  })();

  window.addEventListener('hashchange', function () { if (location.hash === '#tema' && window.WLTema) { history.replaceState(null, '', '#home'); WLTema.open($('temaBtn')); return; } if (S.ws && $('main')) render(); });
  boot();
})();
