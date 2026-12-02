/* ═══════════════════════════════════════════════════════════════════
   SALA PRO — avvisi in tempo reale, uguali in ogni modulo e nella home
   Il database scrive gli eventi (supabase/eventi.sql); qui arrivano su tutti i telefoni della brigata:
   «Tavolo 5 chiede il conto», «Nuova prenotazione per stasera», «Finito il Barolo», «Briefing pubblicato».
   Un tocco porta al modulo giusto. Gli eventi solo informativi non disturbano: finiscono nel diario della home.
   Uso: SPAvvisi.attach(clienteSupabase, sala, utente)   ·   ogni evento arriva anche come window 'sp-evento'
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  if (window.SPAvvisi) return;
  var DOVE = { servizio: '/servizio/', prenotazioni: '/prenotazioni/', cantina: '/cantina/', briefing: '/briefing/', bar: '/bar/', ospitalita: '/ospitalita/' };
  var TAB = { conto: '#comande', nuova: '#agenda', attesa: '#attesa', cancellata: '#agenda', finito: '#cantina', scorta: '#cantina', briefing: '#briefing', room: '#room', checkin: '#oggi', partenza: '#camere' };
  var CSS = '.sp-av{position:fixed;z-index:150;left:50%;top:calc(10px + env(safe-area-inset-top,0px));transform:translate(-50%,-140%);width:min(460px,calc(100vw - 20px));display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:18px;' +
    'background:rgba(var(--dock,21,25,20),.96);color:var(--on-dark,#fff);box-shadow:0 18px 40px -16px rgba(0,0,0,.55);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);transition:transform .38s cubic-bezier(.2,.8,.2,1);cursor:pointer;font-family:var(--sans,system-ui)}' +
    '.sp-av.on{transform:translate(-50%,0)}.sp-av i{flex:none;width:38px;height:38px;border-radius:12px;display:grid;place-items:center;background:rgba(255,255,255,.1);font-style:normal;font-size:18px}' +
    '.sp-av.urgente i,.sp-av.avviso i{background:var(--caramel,#C78B3B)}.sp-av span{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}.sp-av b{font-size:.95rem;font-weight:600}.sp-av small{font-size:.78rem;opacity:.72;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.sp-av em{font-style:normal;font-size:.74rem;font-weight:700;color:var(--lime2,#A3CC45);white-space:nowrap}@media(prefers-reduced-motion:reduce){.sp-av{transition:none}}';
  var ICO = { conto: '€', nuova: '✦', attesa: '⌛', cancellata: '✕', finito: '◍', scorta: '◍', briefing: '✎', arrivo: '➜', aperto: '◎', chiuso: '✓', marcia: '🔥', room: '🛎', checkin: '🔑', partenza: '🧳' };
  var coda = [], vis = null, att = {};
  function mostra(e) {
    if (!document.getElementById('spAvCss')) { var st = document.createElement('style'); st.id = 'spAvCss'; st.textContent = CSS; document.head.appendChild(st); }
    if (vis) { coda.push(e); return; }
    var path = DOVE[e.modulo], qui = path && location.pathname.indexOf(path) === 0;
    var el = document.createElement('div'); el.className = 'sp-av ' + e.livello; el.setAttribute('role', 'status');
    el.innerHTML = '<i aria-hidden="true">' + (ICO[e.tipo] || '•') + '</i><span><b></b><small></small></span>' + (path && !qui ? '<em>Apri</em>' : '');
    el.querySelector('b').textContent = e.titolo; el.querySelector('small').textContent = e.testo || '';
    document.body.appendChild(el); vis = el;
    requestAnimationFrame(function () { el.classList.add('on'); });
    try { navigator.vibrate && navigator.vibrate(e.livello === 'urgente' ? [40, 60, 40] : 20); } catch (x) {}
    var t = setTimeout(chiudi, e.livello === 'urgente' ? 12000 : 7000);
    function chiudi() { clearTimeout(t); el.classList.remove('on'); setTimeout(function () { el.remove(); vis = null; if (coda.length) mostra(coda.shift()); }, 380); }
    el.onclick = function () { chiudi(); if (path && !qui) location.href = path + (TAB[e.tipo] || ''); else if (TAB[e.tipo] && location.hash !== TAB[e.tipo]) location.hash = TAB[e.tipo]; };
  }
  function attach(sb, ws, uid) {
    if (!sb || !ws || att[ws]) return; att[ws] = true;
    try {
      sb.channel('avvisi-' + ws).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'sala_eventi', filter: 'owner_id=eq.' + ws }, function (p) {
        var e = p && p.new; if (!e) return;
        try { window.dispatchEvent(new CustomEvent('sp-evento', { detail: e })); } catch (x) {}
        if (e.livello === 'info' || e.by_user === uid) return;
        mostra(e);
      }).subscribe();
    } catch (x) {}
  }
  window.SPAvvisi = { attach: attach, mostra: mostra };
})();
