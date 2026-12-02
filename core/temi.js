/* Sala Pro — temi condivisi dai moduli (Preparazioni, HACCP…).
   Si carica in <head> PRIMA dei fogli di stile: applica subito il tema salvato, senza lampi.
   Stessa struttura e stesso front: cambiano solo i colori. Scelta salvata in localStorage 'wl_tema'. */
(function () {
  var PAL = {"notte": {"n": "Notte", "d": "Scuro · blu notte e viola", "bg": "#0E1118", "card": "#181F2B", "ink": "#ECE6DA", "acc": "#7C6EF5", "hero": "#28324B"}, "salvia": {"n": "Salvia", "d": "Chiaro · verde salvia", "bg": "#EEF1EA", "card": "#FCFDFA", "ink": "#151914", "acc": "#8BB62E", "hero": "#34462E"}, "atelier": {"n": "Atelier", "d": "Avorio · oliva · oro", "bg": "#F3F0E8", "card": "#FFFFFF", "ink": "#1A1A16", "acc": "#9A7B4F", "hero": "#3E4630"}, "crema": {"n": "Crema", "d": "Chiaro · caldo", "bg": "#F5EFE0", "card": "#FDFAF3", "ink": "#1A1410", "acc": "#A8772A", "hero": "#3A2E22"}, "avorio": {"n": "Avorio", "d": "Chiaro · luminoso", "bg": "#FAF8F2", "card": "#FFFFFF", "ink": "#1C1A18", "acc": "#8B7A3A", "hero": "#2E2C26"}, "carta": {"n": "Carta", "d": "Chiaro · pergamena", "bg": "#EDE4D0", "card": "#F5EDD8", "ink": "#1E1810", "acc": "#A87830", "hero": "#3B2C1A"}, "ebano": {"n": "Ebano", "d": "Scuro · oro", "bg": "#0E0C09", "card": "#17140F", "ink": "#EDE5D0", "acc": "#D4AE42", "hero": "#2A241A"}, "bordeaux": {"n": "Bordeaux", "d": "Scuro · vino", "bg": "#1A0A10", "card": "#240E16", "ink": "#F0E4E8", "acc": "#D4A878", "hero": "#3A1624"}, "ottanio": {"n": "Ottanio", "d": "Scuro · verde mare", "bg": "#081418", "card": "#0C1E24", "ink": "#E4F0EE", "acc": "#8CCCC0", "hero": "#123038"}};
  var ORDER = ['notte', 'salvia', 'crema', 'avorio', 'carta', 'ebano', 'bordeaux', 'ottanio'];
  // stesso tema del Ricettario: la scelta vive in 'mdl_th' (sincronizzata col profilo) e vale per tutta l'app
  var TO_R = { notte: 't-notte', salvia: 't-eclat', crema: 't-crema', avorio: 't-avorio', carta: 't-carta', ebano: 't-ebano', bordeaux: 't-bordeaux', ottanio: 't-ottanio' }, FROM_R = {};
  for (var k0 in TO_R) FROM_R[TO_R[k0]] = k0;
  PAL.salvia.n = 'Atelier'; PAL.salvia.d = 'Salvia · lime';
  var DARK = { notte: 1, ebano: 1, bordeaux: 1, ottanio: 1 };
  function get() {
    var r = null, t = null; try { r = localStorage.getItem('mdl_th'); t = localStorage.getItem('wl_tema'); } catch (e) {}
    if (r && FROM_R[r]) return FROM_R[r];
    return PAL[t] && ORDER.indexOf(t) > -1 ? t : 'notte';   // di base il tema scuro della sala
  }
  function apply(t) {
    var h = document.documentElement;
    if (t === 'salvia') h.removeAttribute('data-tema'); else h.setAttribute('data-tema', t);
    if (DARK[t]) h.setAttribute('data-scuro', ''); else h.removeAttribute('data-scuro');
    var m = document.querySelector('meta[name="theme-color"]'); if (m) { m.dataset.base = PAL[t].bg; if (!document.getElementById('pass')) m.setAttribute('content', PAL[t].bg); }
    var sb = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]'); if (sb) sb.setAttribute('content', DARK[t] ? 'black-translucent' : 'default');
  }
  apply(get());
  // l'app installata si apre subito e anche senza rete (/sw.js)
  try { if ('serviceWorker' in navigator && location.protocol === 'https:') addEventListener('load', function () { navigator.serviceWorker.register('/sw.js').catch(function () {}); }); } catch (e) {}
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { apply(get()); });
  // un'altra scheda o un altro modulo ha cambiato tema
  addEventListener('storage', function (e) { if (e.key === 'wl_tema' || e.key === 'mdl_th') apply(get()); });

  function set(t, x, y) {
    if (t === get()) return;
    try { localStorage.setItem('wl_tema', t); localStorage.setItem('mdl_th', TO_R[t]); } catch (e) {}
    try { navigator.vibrate && navigator.vibrate(12); } catch (e) {}
    var R = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (document.startViewTransition && !reduce) {
      document.documentElement.classList.add('vt-tema');
      var vt = document.startViewTransition(function () { apply(t); });
      var off = function () { document.documentElement.classList.remove('vt-tema'); };
      vt.finished.then(off, off);
      vt.ready.then(function () {
        document.documentElement.animate({ clipPath: ['circle(0px at ' + x + 'px ' + y + 'px)', 'circle(' + R + 'px at ' + x + 'px ' + y + 'px)'] }, { duration: 620, easing: 'cubic-bezier(.2,.8,.2,1)', pseudoElement: '::view-transition-new(root)' });
      }).catch(function () {});
    } else if (!reduce) {
      var w = document.createElement('div'); w.className = 'th-wave'; w.style.cssText = 'left:' + x + 'px;top:' + y + 'px;background:' + PAL[t].bg;
      document.body.appendChild(w);
      requestAnimationFrame(function () { w.style.transform = 'translate(-50%,-50%) scale(' + (R / 10) + ')'; });
      setTimeout(function () { apply(t); w.style.opacity = '0'; }, 320); setTimeout(function () { w.remove(); }, 800);
    } else apply(t);
  }
  function open(anchor) {
    var cur = get();
    var bg = document.createElement('div'); bg.className = 'th-bg';
    bg.innerHTML = '<div class="th-sh" role="dialog" aria-modal="true" aria-label="Tema"><div class="th-grab"></div><div class="th-hd"><b>Scegli il tema</b><small>Cambiano i colori, non la disposizione. Vale per la home e per tutti i moduli.</small></div><div class="th-grid">' +
      ORDER.map(function (k) {
        var p = PAL[k];
        return '<button type="button" class="th-card' + (k === cur ? ' on' : '') + '" data-t="' + k + '" style="--tb:' + p.bg + ';--tc:' + p.card + ';--ti:' + p.ink + ';--ta:' + p.acc + ';--th:' + p.hero + '" aria-pressed="' + (k === cur) + '">' +
          '<span class="th-prev"><span class="t">' + (location.pathname === '/' ? 'Sala Pro' : 'Servizio') + '</span><span class="c"><i class="a"></i><i></i><i class="s"></i></span><span class="bar"></span></span>' +
          '<span class="th-meta"><b>' + p.n + '</b><small>' + p.d + '</small></span><span class="th-check" aria-hidden="true">✓</span></button>';
      }).join('') + '</div></div>';
    document.body.appendChild(bg);
    requestAnimationFrame(function () { bg.classList.add('on'); });
    function close() { bg.classList.remove('on'); document.removeEventListener('keydown', esc); setTimeout(function () { bg.remove(); }, 280); if (anchor && anchor.focus) anchor.focus(); }
    function esc(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', esc);
    bg.onclick = function (e) {
      if (e.target === bg) { close(); return; }
      var b = e.target.closest('[data-t]'); if (!b) return;
      var r = (anchor && anchor.isConnected ? anchor : b).getBoundingClientRect();
      close(); setTimeout(function () { set(b.dataset.t, r.left + r.width / 2, r.top + r.height / 2); }, 200);
    };
    var on = bg.querySelector('.th-card.on'); if (on) setTimeout(function () { on.focus(); }, 50);
  }
  window.WLTema = { open: open, get: get, set: function (t) { set(t, innerWidth / 2, 60); }, list: ORDER };
})();
