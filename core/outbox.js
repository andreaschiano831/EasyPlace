/* Sala Pro — lavorare senza rete.
   Le scritture (aggiungi, modifica, elimina) fatte senza connessione vengono salvate sul telefono
   e inviate in ordine appena torna la rete. Le letture usano la copia locale del modulo.
   Le operazioni sul database che devono rispondere subito (smistamento, fatture: «rpc/…») non si mettono in coda.
   Uso: rest = WLOutbox.wrap('preparazioni:' + ws, rawRest, { onChange: n => …, onError: msg => … }) */
(function () {
  function uuid() { try { return crypto.randomUUID(); } catch (e) { return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, function () { return (Math.random() * 16 | 0).toString(16); }); } }
  function netErr(e) { return e && !e.status && (e instanceof TypeError || /Failed to fetch|NetworkError|Load failed|network/i.test(e.message || '')); }
  function wrap(key, raw, hooks) {
    hooks = hooks || {};
    var K = 'wl_outbox:' + key, busy = false;
    function load() { try { return JSON.parse(localStorage.getItem(K) || '[]'); } catch (e) { return []; } }
    function save(q) { try { localStorage.setItem(K, JSON.stringify(q)); } catch (e) {} if (hooks.onChange) hooks.onChange(q.length); }
    function queue(path, opt) {
      var o = JSON.parse(JSON.stringify(opt || {})), m = o.method || 'GET', now = new Date().toISOString();
      if (m === 'POST' && !/on_conflict=/.test(path)) {
        var arr = Array.isArray(o.body) ? o.body : [o.body];
        arr.forEach(function (b) { if (b && !b.id) b.id = uuid(); });
      }
      var q = load(); q.push({ path: path, opt: o, at: now }); save(q);
      if (hooks.onQueued) hooks.onQueued(q.length);
      if (m === 'POST') { var rows = (Array.isArray(o.body) ? o.body : [o.body]).map(function (b) { return Object.assign({ created_at: now, updated_at: now, _offline: true }, b); }); return Promise.resolve(rows); }
      if (m === 'PATCH') return Promise.resolve([Object.assign({ updated_at: now, _offline: true }, o.body)]);
      return Promise.resolve(null);
    }
    function flush() {
      if (busy || !navigator.onLine) return Promise.resolve(0);
      var q = load(); if (!q.length) return Promise.resolve(0);
      busy = true; var sent = 0;
      function next() {
        var q2 = load(); if (!q2.length) return Promise.resolve();
        var it = q2[0];
        return raw(it.path, it.opt).then(function () { sent++; q2.shift(); save(q2); return next(); }, function (e) {
          if (netErr(e)) return;                                   // ancora senza rete: riprovo dopo
          if (e && e.status === 409) { q2.shift(); save(q2); return next(); }   // già arrivata (doppio invio)
          q2.shift(); save(q2);                                    // rifiutata dal database: la scarto e avviso
          if (hooks.onError) hooks.onError((e && e.message) || 'modifica non salvata');
          return next();
        });
      }
      return next().then(function () { busy = false; if (sent && hooks.onFlushed) hooks.onFlushed(sent); return sent; }, function () { busy = false; return sent; });
    }
    addEventListener('online', function () { setTimeout(flush, 800); });
    setInterval(function () { if (load().length) flush(); }, 30000);
    // id scelto dal telefono già al primo invio: se la risposta si perde e si riprova, il database riconosce
    // la stessa riga (409) invece di crearne una doppia
    function conId(path, opt) {
      var o = JSON.parse(JSON.stringify(opt)), arr = Array.isArray(o.body) ? o.body : [o.body];
      arr.forEach(function (b) { if (b && typeof b === 'object' && !b.id) b.id = uuid(); });
      return o;
    }
    function rest(path, opt) {
      var m = (opt && opt.method) || 'GET', write = m !== 'GET', canQ = write && !/^rpc\//.test(path);
      if (canQ && m === 'POST' && !/on_conflict=/.test(path) && opt.body && !(opt.headers && /resolution=/.test(opt.headers.Prefer || ''))) opt = conId(path, opt);
      if (canQ && (!navigator.onLine || load().length)) {
        // senza rete, o con altre modifiche ancora in coda: resta in ordine
        if (navigator.onLine) { var p = queue(path, opt); flush(); return p; }
        return queue(path, opt);
      }
      return raw(path, opt).catch(function (e) {
        if (canQ && netErr(e)) return queue(path, opt);
        if (write && netErr(e)) { var er = new Error('Senza rete: questa operazione serve la connessione, riprova appena torna'); er.offline = true; throw er; }
        throw e;
      });
    }
    rest.flush = flush; rest.pending = function () { return load().length; };
    if (hooks.onChange) setTimeout(function () { hooks.onChange(load().length); }, 0);
    return rest;
  }
  window.WLOutbox = { wrap: wrap };
})();
