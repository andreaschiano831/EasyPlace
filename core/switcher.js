/* Sala Pro — cambio di modulo veloce, uguale in tutti i moduli.
   Tocca «Moduli» nella barra in basso: si apre un menu con la home e i moduli attivi della sala
   (stesse regole della home: moduli accesi e permessi dal ruolo). Un tocco e sei nell'altro modulo.
   Usa i colori del tema scelto (core/temi.js). Tasti: 1-9 per scegliere, Esc per chiudere. */
(function () {
  var PAL = {
    notte: ['#0E1118', '#181F2B', '#ECE6DA', '#7C6EF5', '#28324B'],
    salvia: ['#EEF1EA', '#FCFDFA', '#151914', '#8BB62E', '#34462E'], crema: ['#F5EFE0', '#FDFAF3', '#1A1410', '#A8772A', '#3A2E22'],
    avorio: ['#FAF8F2', '#FFFFFF', '#1C1A18', '#8B7A3A', '#2E2C26'], carta: ['#EDE4D0', '#F5EDD8', '#1E1810', '#A87830', '#3B2C1A'],
    ebano: ['#0E0C09', '#17140F', '#EDE5D0', '#D4AE42', '#2A241A'], bordeaux: ['#1A0A10', '#240E16', '#F0E4E8', '#D4A878', '#3A1624'],
    ottanio: ['#081418', '#0C1E24', '#E4F0EE', '#8CCCC0', '#123038']
  };
  var FROM_R = { 't-notte': 'notte', 't-eclat': 'salvia', 't-crema': 'crema', 't-avorio': 'avorio', 't-carta': 'carta', 't-ebano': 'ebano', 't-bordeaux': 'bordeaux', 't-ottanio': 'ottanio' };
  function ls(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function tema() {
    if (window.WLTema) return WLTema.get();
    var r = null, t = null; try { r = localStorage.getItem('mdl_th'); t = localStorage.getItem('wl_tema'); } catch (e) {}
    return FROM_R[r] || (PAL[t] ? t : 'notte');
  }
  function ctx() {
    var raw = ls('wl_auth'), s = raw && raw.currentSession ? raw.currentSession : raw, uid = s && s.user && s.user.id;
    var wsi = uid ? ls('wl_ws:' + uid) || {} : {}, ws = wsi.ws || uid, role = ws === uid ? 'owner' : (wsi.role || 'staff');
    var mods = ws ? ls('wl_core_mods:' + ws) : null, sn = uid ? ls('wl_core_snap:' + uid) || {} : {};
    var k = (sn.kitchens || []).filter(function (x) { return x.ws === ws; })[0] || {};
    var name = (sn.ws === ws && sn.kset && sn.kset.name) || k.name || (ws === uid ? 'La mia sala' : 'Sala');
    var list = (window.MODULI || []).filter(function (m) {
      if (m.stato !== 'pronto') return false;
      var on = mods && mods[m.id] != null ? !!mods[m.id] : !!m.predef;
      var ok = role === 'owner' || !m.ruoli || !m.ruoli.length || m.ruoli.indexOf(role) > -1;
      return on && ok;
    });
    return { list: list, name: name };
  }
  var HOME = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11l8-6.5 8 6.5"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/></svg>';
  var CSS = '.wsw-bg{position:fixed;inset:0;z-index:9995;background:rgba(10,12,10,.38);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);display:flex;align-items:flex-end;justify-content:center;opacity:0;transition:opacity .2s}' +
    '.wsw-bg.on{opacity:1}' +
    '.wsw{width:100%;max-width:560px;max-height:86vh;overflow:auto;background:var(--w-bg);color:var(--w-ink);border-radius:26px 26px 0 0;padding:10px 16px calc(18px + env(safe-area-inset-bottom,0px));box-shadow:0 -20px 60px rgba(0,0,0,.25);transform:translateY(24px);transition:transform .26s cubic-bezier(.2,.8,.2,1);font-family:"DM Sans",system-ui,sans-serif}' +
    '.wsw-bg.on .wsw{transform:none}' +
    '@media(min-width:700px){.wsw-bg{align-items:center}.wsw{border-radius:26px}}' +
    '.wsw-grab{width:40px;height:4px;border-radius:9px;background:color-mix(in srgb,var(--w-ink) 22%,transparent);margin:2px auto 12px}' +
    '.wsw-hd{display:flex;align-items:flex-end;justify-content:space-between;gap:10px;margin:0 4px 12px}' +
    '.wsw-hd small{display:block;font:600 10.5px/1 system-ui,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:color-mix(in srgb,var(--w-ink) 55%,transparent)}' +
    '.wsw-hd b{display:block;font:500 28px/1.05 "Cormorant Garamond",Georgia,serif;margin-top:6px}' +
    '.wsw-th{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:8px;height:36px;padding:0 12px;border-radius:99px;border:1px solid color-mix(in srgb,var(--w-ink) 14%,transparent);font-size:13px;font-weight:600}' +
    '.wsw-hb{display:flex;gap:8px;flex-shrink:0}.wsw-dm svg{width:14px;height:14px;fill:currentColor}' +
    '.wsw-th i{width:16px;height:16px;border-radius:50%;background:conic-gradient(var(--w-hero) 0 50%,var(--w-acc) 0 75%,var(--w-card) 0);box-shadow:0 0 0 1px color-mix(in srgb,var(--w-ink) 20%,transparent)}' +
    '.wsw-g{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}' +
    '.wsw-t{position:relative;display:flex;flex-direction:column;justify-content:space-between;gap:16px;min-height:128px;padding:14px;border-radius:20px;background:var(--w-card);color:var(--w-ink);text-decoration:none;border:1px solid color-mix(in srgb,var(--w-ink) 9%,transparent);box-shadow:0 10px 24px -18px rgba(0,0,0,.45);transition:transform .15s}' +
    '.wsw-t:active{transform:scale(.97)}.wsw-t:focus-visible{outline:2px solid var(--w-acc);outline-offset:2px}' +
    '.wsw-t .ic{width:42px;height:42px;border-radius:13px;display:grid;place-items:center;background:var(--w-hero);color:var(--w-acc)}' +
    '.wsw-t .ic svg{width:22px;height:22px}' +
    '.wsw-t b{display:block;font-weight:600;font-size:15.5px;line-height:1.2}' +
    '.wsw-t small{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:12px;line-height:1.35;color:color-mix(in srgb,var(--w-ink) 60%,transparent);margin-top:3px}' +
    '.wsw-t kbd{position:absolute;top:12px;right:12px;font:600 11px ui-monospace,monospace;color:color-mix(in srgb,var(--w-ink) 40%,transparent)}' +
    '.wsw-t.cur{background:var(--w-hero);color:#F7F4EC;border-color:transparent}.wsw-t.cur small{color:rgba(247,244,236,.7)}.wsw-t.cur .ic{background:rgba(255,255,255,.12)}' +
    '.wsw-t.cur::after{content:"Sei qui";position:absolute;top:12px;right:12px;font:700 10px/1 system-ui,sans-serif;letter-spacing:.1em;text-transform:uppercase;padding:5px 8px;border-radius:99px;background:var(--w-acc);color:var(--w-hero)}' +
    '.wsw-t.cur kbd{display:none}' +
    '.wsw-t.home{grid-column:1/-1;min-height:0;flex-direction:row;align-items:center;justify-content:flex-start;gap:12px}' +
    '.wsw-t.home .ic{background:transparent;border:1px solid color-mix(in srgb,var(--w-ink) 14%,transparent);color:var(--w-ink)}' +
    '@media(prefers-reduced-motion:reduce){.wsw-bg,.wsw{transition:none}}';
  var bg = null, prev = null;
  function close() {
    if (!bg) return; var b = bg; bg = null;
    b.classList.remove('on'); document.removeEventListener('keydown', key, true);
    setTimeout(function () { b.remove(); }, 240);
    if (prev && prev.focus) try { prev.focus(); } catch (e) {}
  }
  function key(e) {
    if (!bg) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (/^[0-9]$/.test(e.key)) { var t = bg.querySelector('[data-n="' + e.key + '"]'); if (t) { e.preventDefault(); t.click(); } }
  }
  function open(anchor) {
    if (bg) { close(); return; }
    prev = anchor || document.activeElement;
    if (!document.getElementById('wswCss')) { var st = document.createElement('style'); st.id = 'wswCss'; st.textContent = CSS; document.head.appendChild(st); }
    var p = PAL[tema()] || PAL.salvia, c = ctx(), here = location.pathname;
    bg = document.createElement('div'); bg.className = 'wsw-bg';
    bg.style.cssText = '--w-bg:' + p[0] + ';--w-card:' + p[1] + ';--w-ink:' + p[2] + ';--w-acc:' + p[3] + ';--w-hero:' + p[4];
    bg.innerHTML = '<div class="wsw" role="dialog" aria-modal="true" aria-label="Cambia modulo"><div class="wsw-grab" aria-hidden="true"></div>' +
      '<div class="wsw-hd"><div><small>' + esc(c.name) + '</small><b>Vai a…</b></div><div class="wsw-hb">' + (window.WLTema ? '<button type="button" class="wsw-th" id="wswTh"><i></i>Tema</button>' : '') + '</div></div>' +
      '<div class="wsw-g"><a class="wsw-t home" href="/" data-n="0"><span class="ic">' + HOME + '</span><span><b>Home della sala</b><small>tutti i moduli, brigata e impostazioni</small></span></a>' +
      c.list.map(function (m, i) {
        var cur = here.indexOf(m.path) === 0;
        return '<a class="wsw-t' + (cur ? ' cur' : '') + '" href="' + esc(m.path) + '"' + (i < 9 ? ' data-n="' + (i + 1) + '"' : '') + (cur ? ' aria-current="page"' : '') + '><kbd>' + (i < 9 ? i + 1 : '') + '</kbd><span class="ic">' + m.icona + '</span><span><b>' + esc(m.breve || m.nome) + '</b><small>' + esc(m.desc || '') + '</small></span></a>';
      }).join('') + '</div></div>';
    document.body.appendChild(bg);
    requestAnimationFrame(function () { if (bg) bg.classList.add('on'); });
    try { navigator.vibrate && navigator.vibrate(8); } catch (e) {}
    bg.addEventListener('click', function (e) {
      if (e.target === bg) { close(); return; }
      var a = e.target.closest('a.wsw-t');
      if (a) { if (a.classList.contains('cur')) { e.preventDefault(); close(); } else { a.style.transform = 'scale(.97)'; } }
    });
    var dm = bg.querySelector('#wswDemo'); if (dm) dm.onclick = function () { close(); setTimeout(demo, 200); };
    var th = bg.querySelector('#wswTh'); if (th) th.onclick = function () { close(); setTimeout(function () { WLTema.open(anchor); }, 200); };
    document.addEventListener('keydown', key, true);
    // i moduli si precaricano mentre scegli
    c.list.forEach(function (m) { if (here.indexOf(m.path) === 0 || document.querySelector('link[data-wsw="' + m.path + '"]')) return; var l = document.createElement('link'); l.rel = 'prefetch'; l.href = m.path; l.dataset.wsw = m.path; document.head.appendChild(l); });
    var f = bg.querySelector('.wsw-t.cur') || bg.querySelector('.wsw-t'); if (f) setTimeout(function () { try { f.focus({ preventScroll: true }); } catch (e) {} }, 60);
  }
  // la demo si carica solo quando serve
  function demo() {
    if (window.WLDemo) return WLDemo.open();
    var sc = document.createElement('script'); sc.src = '/core/demo.js'; sc.onload = function () { if (window.WLDemo) WLDemo.open(); }; document.head.appendChild(sc);
  }
  window.WLDemoOpen = demo;
  // «Moduli» nella barra in basso di ogni modulo apre il menu invece di tornare subito alla home
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a.tb-mod, .tb-moduli, #coreHub, [data-wl-moduli]');
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault(); e.stopPropagation(); open(a);
  }, true);
  window.WLSwitch = { open: open, close: close };
})();
