/* Sala Pro — rete affidabile.
   In cucina il segnale va e viene: ogni richiesta al database ha un tempo massimo, così una richiesta appesa
   non blocca lo schermo. Le letture che falliscono per la rete o per un server momentaneamente occupato
   (429, 502, 503, 504) si riprovano da sole due volte, con una pausa che cresce.
   Le scritture non si ripetono qui: ci pensa la coda (core/outbox.js), con id scelti dal telefono, senza doppioni.
   Uso: (window.WLNet ? WLNet.fetch : fetch)(url, init) — stessa firma di fetch. */
(function () {
  var LETTURA = 15000, SCRITTURA = 25000;
  // funzioni del database che leggono soltanto: si possono riprovare come le letture
  var SOLO_LETTURA = /\/rest\/v1\/rpc\/(prep_stato|hr_stato|prep_quadratura|hr_brigata|brigata_people|wl_salute|hr_mia_scheda)(\?|$)/;
  function attesa(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
  function pausa(n) { return 600 * Math.pow(2, n) + Math.random() * 300; }
  function wlFetch(url, init, o) {
    init = init || {}; o = o || {};
    var m = String(init.method || 'GET').toUpperCase();
    var lettura = m === 'GET' || m === 'HEAD' || !!o.lettura || SOLO_LETTURA.test(String(url));
    var tentativi = o.tentativi != null ? o.tentativi : (lettura ? 2 : 0);
    var ms = o.timeout || (lettura ? LETTURA : SCRITTURA);
    function uno(n) {
      var ctl = typeof AbortController !== 'undefined' && !init.signal ? new AbortController() : null;
      var i2 = ctl ? Object.assign({}, init, { signal: ctl.signal }) : init;
      return new Promise(function (ok, no) {
        // tempo scaduto: per il resto dell'app è come la rete che manca (si mette in coda o si riprova)
        var fatto = false, t = setTimeout(function () {
          if (fatto) return; fatto = true; if (ctl) try { ctl.abort(); } catch (e) {}
          no(new TypeError('Rete lenta: nessuna risposta in ' + Math.round(ms / 1000) + ' secondi'));
        }, ms);
        fetch(url, i2).then(function (r) { if (!fatto) { fatto = true; clearTimeout(t); ok(r); } }, function (e) { if (!fatto) { fatto = true; clearTimeout(t); no(e); } });
      }).then(function (r) {
        if (lettura && n < tentativi && (r.status === 429 || r.status === 502 || r.status === 503 || r.status === 504)) {
          var ra = +(r.headers && r.headers.get && r.headers.get('Retry-After'));
          return attesa(ra > 0 ? Math.min(ra * 1000, 5000) : pausa(n)).then(function () { return uno(n + 1); });
        }
        return r;
      }, function (e) {
        if (lettura && n < tentativi && navigator.onLine !== false) return attesa(pausa(n)).then(function () { return uno(n + 1); });
        throw e;
      });
    }
    return uno(0);
  }
  window.WLNet = { fetch: wlFetch };

  // versione nuova dell'app scaricata in sottofondo (sw.js): un avviso, si aggiorna quando si vuole
  function avvisoVersione() {
    if (document.getElementById('wlNuova') || !document.body) return;
    var d = document.createElement('div'); d.id = 'wlNuova'; d.setAttribute('role', 'status');
    d.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom,0px) + 92px);z-index:9999;display:flex;align-items:center;gap:10px;padding:10px 10px 10px 16px;border-radius:999px;background:rgba(28,32,24,.94);color:#fff;font:600 14px/1.2 system-ui,-apple-system,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.25);max-width:calc(100vw - 24px);white-space:nowrap;width:max-content';
    d.innerHTML = '<span>Versione nuova pronta</span><button type="button" style="all:unset;cursor:pointer;padding:8px 14px;border-radius:999px;background:#A7C957;color:#1c2018;font-weight:700">Aggiorna</button><button type="button" aria-label="Più tardi" style="all:unset;cursor:pointer;padding:6px 8px;opacity:.7">✕</button>';
    var b = d.querySelectorAll('button');
    b[0].onclick = function () { location.reload(); };
    b[1].onclick = function () { d.remove(); };
    document.body.appendChild(d);
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', function (e) { if (e.data && e.data.tipo === 'wl-aggiornato') avvisoVersione(); });
  window.WLNet.avvisoVersione = avvisoVersione;
})();
