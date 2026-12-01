/* Sala Pro — cambio di schermata e di modulo.
   Caricato in testa a ogni modulo (dopo temi.js). Tre cose:
   1. Transizioni pulite: barra in basso e testata restano ferme mentre cambia solo il contenuto;
      i tocchi durante la transizione arrivano subito alla pagina nuova; una transizione nuova
      chiude quella in corso invece di accavallarsi.
   2. Tasto «indietro» (Android, gesto su iPhone): chiude prima la finestra aperta, poi torna dalla
      sotto-sezione, poi alla prima scheda del modulo e solo alla fine esce dal modulo.
      Prima chiudeva il modulo con la finestra aperta, perdendo quello che stavi scrivendo.
   3. Tornando indietro a un modulo già aperto (cache del browser) non restano menu aperti. */
(function () {
  'use strict';
  if (window.WLNav) return;
  var H = history, D = document, root = D.documentElement;

  /* ── 1. transizioni ── */
  var css = D.createElement('style'); css.id = 'wlNavCss';
  css.textContent =
    '::view-transition{pointer-events:none}' +
    '.tabbar{view-transition-name:wl-tabbar}header.top{view-transition-name:wl-top}.wsw{view-transition-name:wl-sw}' +
    '::view-transition-group(wl-tabbar){animation-duration:.26s;animation-timing-function:cubic-bezier(.2,.8,.2,1)}' +
    '::view-transition-old(wl-tabbar){animation:none;opacity:0}::view-transition-new(wl-tabbar){animation:none}' +
    '::view-transition-group(wl-top){animation:none}' +
    '::view-transition-old(wl-top){animation:wlFadeOut .14s ease both}::view-transition-new(wl-top){animation:wlFadeIn .2s ease both}' +
    '::view-transition-old(wl-sw){animation:wlSwOut .26s cubic-bezier(.4,0,1,1) both}' +
    '@keyframes wlFadeOut{to{opacity:0}}@keyframes wlFadeIn{from{opacity:0}}@keyframes wlSwOut{to{transform:translateY(105%);opacity:.6}}' +
    'html.vt-tema .tabbar,html.vt-tema header.top,html.vt-tema .wsw{view-transition-name:none}' +
    '@media(prefers-reduced-motion:reduce){::view-transition-group(*),::view-transition-old(*),::view-transition-new(*){animation:none!important}}';
  (D.head || root).appendChild(css);

  var orig = D.startViewTransition, cur = null;
  if (orig) {
    D.startViewTransition = function (cb) {
      if (cur) { try { cur.skipTransition(); } catch (e) {} }
      var vt;
      try { vt = orig.call(D, cb); } catch (e) { if (typeof cb === 'function') cb(); return { ready: Promise.reject(e), finished: Promise.resolve(), updateCallbackDone: Promise.resolve(), skipTransition: function () {} }; }
      cur = vt;
      ['ready', 'finished', 'updateCallbackDone'].forEach(function (k) { if (vt[k] && vt[k].catch) vt[k].catch(function () {}); });
      vt.finished.then(function () { if (cur === vt) cur = null; }, function () { if (cur === vt) cur = null; });
      return vt;
    };
  }

  /* ── 2. tasto indietro ── */
  function vis(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; }
  function esc() { D.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); }
  /* la finestra più in alto: chiuderla */
  function closeTop() {
    var cx = D.getElementById('cxBg'); if (cx && window.WLCerca) { WLCerca.chiudi(); return true; }
    if (D.getElementById('dmBg')) { window.WLDemo && WLDemo.close(); return true; }
    if (D.getElementById('rpBg')) { esc(); return true; }
    var sw = D.querySelector('.wsw-bg'); if (sw && window.WLSwitch) { WLSwitch.close(); return true; }
    var sh = D.getElementById('sheet'); if (sh && sh.querySelector('.sh-x')) { sh.querySelector('.sh-x').click(); return true; }
    if (D.getElementById('csBg')) { if (window.WLSET && WLSET.close) WLSET.close(); else esc(); return true; }
    var sb = [].filter.call(D.querySelectorAll('.sheet-bg'), vis).pop(); if (sb) { sb.dispatchEvent(new MouseEvent('click', { bubbles: true })); return true; }
    var m = [].filter.call(D.querySelectorAll('[aria-modal="true"]'), vis); if (m.length) { esc(); return true; }
    return false;
  }
  /* senza finestre: sotto-sezione → prima scheda → fuori dal modulo */
  function stepBack() {
    var b = D.getElementById('hBack'); if (b && !b.hidden && vis(b)) { b.click(); return true; }
    var tabs = D.querySelectorAll('.tabbar button[data-t]');
    if (tabs.length && !tabs[0].classList.contains('on')) { tabs[0].click(); return true; }
    return false;
  }
  function leave() {
    var same = false; try { same = !!D.referrer && new URL(D.referrer).origin === location.origin; } catch (e) {}
    if (same && H.length > 2) H.back(); else location.href = '/';
  }

  var rs = H.replaceState, ps = H.pushState, armed = false, guardUrl = location.href, swallow = 0;
  /* i moduli cambiano scheda con replaceState(null): lo stato della guardia non va perso */
  H.replaceState = function (s, t, u) {
    var st = H.state;
    if (s == null && st && (st.wlGuard || st.wlBase)) s = st;
    var r = rs.apply(H, [s, t, u]);
    if (s && s.wlGuard) guardUrl = location.href;
    return r;
  };
  function arm() { if (armed) return; try { if (!(H.state && H.state.wlGuard)) { ps.call(H, { wlGuard: 1 }, '', location.href); } guardUrl = location.href; armed = true; } catch (e) {} }
  addEventListener('popstate', function (e) {
    if (!armed || !e.state || !e.state.wlBase) return;
    // l'indirizzo torna quello della scheda aperta: il cambio di hash non deve cambiare scheda
    if (location.href !== guardUrl) { swallow = Date.now(); try { rs.call(H, { wlBase: 1 }, '', guardUrl); } catch (x) {} }
    armed = false;
    // la guardia si riarma al prossimo tocco, non subito: una voce aggiunta senza un gesto dell'utente
    // viene saltata dal gesto «indietro» di iPhone (e da Chrome) e si finiva fuori dal modulo, in home
    if (closeTop() || stepBack()) return;
    leave();
  });
  addEventListener('hashchange', function (e) { if (swallow && Date.now() - swallow < 400) { swallow = 0; e.stopImmediatePropagation(); } }, true);
  function start() {
    try { if (!(H.state && (H.state.wlGuard || H.state.wlBase))) rs.call(H, { wlBase: 1 }, ''); } catch (e) {}
    if (H.state && H.state.wlGuard) { armed = true; guardUrl = location.href; }
    // La guardia si arma solo dentro un gesto vero dell'utente (fine del tocco, clic, tasto): su iPhone
    // «pointerdown» col dito non conta come gesto, la voce restava «senza gesto» e lo scorrimento
    // dal bordo sinistro la saltava, tornando alla home. Resta in ascolto: dopo ogni «indietro» si riarma al tocco dopo.
    // solo gesti veri (isTrusted): i clic simulati dal codice (es. chiudere la finestra) non contano come gesto
    var go = function (e) { if (!armed && e && e.isTrusted) arm(); };
    ['touchend', 'click', 'keydown'].forEach(function (k) { addEventListener(k, go, true); });
  }
  start();

  /* ── 3. ritorno dalla cache del browser ── */
  function tidy() {
    if (D.getElementById('cxBg') && window.WLCerca) { try { WLCerca.chiudi(); } catch (e) {} }
    [].forEach.call(D.querySelectorAll('.wsw-bg, #dmBg, #dmOut, #csOut, #rpBg'), function (n) { n.remove(); });
    [].forEach.call(D.querySelectorAll('.wsw-t'), function (a) { a.style.transform = ''; });
    root.classList.remove('dm-lock', 'vt-tema');
    if (!D.getElementById('sheet')) D.body && D.body.classList.remove('noscroll');
  }
  addEventListener('pageshow', function (e) { if (e.persisted) tidy(); });

  window.WLNav = { back: function () { if (!closeTop() && !stepBack()) leave(); }, closeTop: closeTop, tidy: tidy };
})();
