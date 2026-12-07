/* Sala Pro — service worker: l'app si apre subito e anche senza rete.
   · pagine: subito dalla copia salvata (cambio di modulo istantaneo, anche con poca rete) e intanto si scarica
     la nuova; se è cambiata, «Versione nuova pronta · Aggiorna». Senza copia salvata: la rete
   · file dell'app (js, css, icone): subito dalla copia salvata e intanto si scarica la nuova; se è cambiata,
     l'app mostra «Versione nuova pronta · Aggiorna»
   · librerie esterne con versione fissa (supabase-js, pdf.js, font): dalla copia salvata
   · dati (Supabase, /api): mai salvati qui, ci pensano i moduli */
var V = 'sp-v6';
var SHELL = ['/', '/core/lib/supabase-js-2.45.4/supabase.js', '/servizio/', '/core/temi.css', '/core/look.css', '/core/fonts/fonts.css', '/core/rete.js', '/core/core.css', '/core/core.js', '/core/temi.js', '/core/outbox.js', '/core/switcher.js', '/core/moduli.js', '/core/navigazione.js', '/servizio/app.js', '/core/modulo.css', '/core/sala.css', '/core/stile.css', '/core/avvisi.js', '/core/kit.js', '/prenotazioni/', '/prenotazioni/app.js', '/cantina/', '/cantina/app.js', '/briefing/', '/briefing/app.js', '/bar/', '/bar/app.js', '/ospitalita/', '/ospitalita/app.js', '/manifest.webmanifest'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(V).then(function (c) { return Promise.all(SHELL.map(function (u) { return c.add(new Request(u, { cache: 'reload' })).catch(function () {}); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== V; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});

function fresh(req, ms) {
  // rete con limite di tempo; se manca o è lenta, la copia salvata
  return new Promise(function (ok) {
    var done = false, t = setTimeout(function () { caches.match(req, { ignoreSearch: true }).then(function (c) { if (c && !done) { done = true; ok(c); } }); }, ms);
    fetch(req).then(function (r) {
      if (r && r.ok && r.type === 'basic' && !r.redirected) { var cp = r.clone(); caches.open(V).then(function (c) { c.put(req, cp); }); }
      if (!done) { done = true; clearTimeout(t); ok(r); }
    }).catch(function () {
      caches.match(req, { ignoreSearch: true }).then(function (c) { if (!done) { done = true; clearTimeout(t); ok(c || Response.error()); } });
    });
  });
}
// subito dalla copia salvata; intanto si scarica la versione nuova e, se è cambiata, si avvisa l'app
var avvisoT = null;
function avvisa() {
  clearTimeout(avvisoT);
  avvisoT = setTimeout(function () { self.clients.matchAll({ type: 'window' }).then(function (cs) { cs.forEach(function (c) { c.postMessage({ tipo: 'wl-aggiornato' }); }); }); }, 800);
}
function firma(r) { return r ? [r.headers.get('etag') || '', r.headers.get('last-modified') || '', r.headers.get('content-length') || ''].join('|') : ''; }
function swr(e, req) {
  return caches.open(V).then(function (c) {
    return c.match(req).then(function (hit) {
      var net = fetch(req).then(function (r) {
        if (r && r.ok && r.type === 'basic') {
          var cambiato = hit && firma(hit) !== firma(r), cp = r.clone();
          c.put(req, cp).then(function () { if (cambiato) avvisa(); });
        }
        return r;
      });
      if (hit) { e.waitUntil(net.catch(function () {})); return hit; }
      return net.catch(function () { return c.match(req, { ignoreSearch: true }).then(function (x) { return x || Response.error(); }); });
    });
  });
}
// le pagine dei moduli: dalla copia salvata subito, aggiornata in sottofondo (mai risposte con redirect: Safari le rifiuta)
function pagina(e, req) {
  var u = new URL(req.url), key = new Request(u.origin + u.pathname);
  return caches.open(V).then(function (c) {
    return c.match(key).then(function (hit) {
      var net = fetch(req).then(function (r) {
        if (r && r.ok && r.type === 'basic' && !r.redirected) {
          var cambiato = hit && firma(hit) !== firma(r), cp = r.clone();
          c.put(key, cp).then(function () { if (cambiato) avvisa(); });
        }
        return r;
      });
      if (hit && !hit.redirected) { e.waitUntil(net.catch(function () {})); return hit; }
      return fresh(req, 3500);
    });
  });
}
function saved(req) {
  return caches.match(req).then(function (c) {
    return c || fetch(req).then(function (r) { if (r && (r.ok || r.type === 'opaque')) { var cp = r.clone(); caches.open(V).then(function (ca) { ca.put(req, cp); }); } return r; });
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request; if (req.method !== 'GET') return;
  var u = new URL(req.url);
  if (u.origin === location.origin) {
    if (/^\/(api|config\.js)/.test(u.pathname) || u.pathname === '/sw.js') return;
    if (req.mode === 'navigate') { e.respondWith(pagina(e, req)); return; }
    if (/\.html$/.test(u.pathname)) { e.respondWith(fresh(req, 2500)); return; }
    if (/\.(js|css|webmanifest|png|svg|woff2?)$/.test(u.pathname)) { e.respondWith(swr(e, req)); return; }
    return;
  }
  // librerie e font con versione nell'indirizzo: non cambiano
  if (/(cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|fonts\.googleapis\.com|fonts\.gstatic\.com|unpkg\.com)$/.test(u.hostname)) { e.respondWith(saved(req)); return; }
});

// notifiche: il riepilogo del mattino (api/push.js)
self.addEventListener('push', function (e) {
  var d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Chef’s Organizer', {
    body: d.body || '', tag: d.tag || 'wl', renotify: true, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', data: { url: d.url || '/' }
  }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) {
    for (var i = 0; i < cs.length; i++) { var c = cs[i]; if (c.url.split('#')[0] === url.split('#')[0] && 'focus' in c) { return c.navigate ? c.navigate(url).then(function (w) { return (w || c).focus(); }) : c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
