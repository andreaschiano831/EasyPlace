/* ═══════════════════════════════════════════════════════════════════
   SALA PRO — modulo PRENOTAZIONI E OSPITI
   Agenda      il giorno diviso in pranzo e cena: chi arriva, a che ora, quanti, dove; «Arrivati» apre il tavolo
   Attesa      lista d'attesa e ospiti senza prenotazione (walk-in), con i tavoli liberi adesso
   Ospiti      le schede: contatti, allergie, preferenze, visite e spesa (contate dal Servizio)
   Database: prenotazioni/supabase/schema.sql (pr_stato, pr_arrivo).
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var I = function (d) { return '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
  var K = SPKit({ mod: 'prenotazioni', prefix: 'pr_', cache: true, tabs: ['agenda', 'attesa', 'ospiti'], titles: { agenda: 'Prenotazioni', attesa: 'Attesa e walk-in', ospiti: 'Ospiti' }, tabLbl: { agenda: 'Agenda', attesa: 'Attesa', ospiti: 'Ospiti' },
    icons: { tab_agenda: I('<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/><path d="M8 14h3M8 17h6"/>'), tab_attesa: I('<path d="M7 3h10M7 21h10M8 3c0 4.5 8 5.5 8 9s-8 4.5-8 9M16 3c0 4.5-8 5.5-8 9"/>'), tab_ospiti: I('<circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.5a5 5 0 0 1 5 5.5"/>') } });
  if (K.dead) return;
  var S = K.S, esc = K.esc, IC = K.IC, q = K.q, qa = K.qa;
  S.giorno = K.day(); S.pren = []; S.ospiti = []; S.tavoli = []; S.zone = []; S.aperti = []; S.oq = '';
  var STATI = { confermata: 'Confermata', attesa: 'In attesa', arrivata: 'Arrivati', no_show: 'No show', cancellata: 'Cancellata' };
  var CANALI = ['Telefono', 'Sito', 'Email', 'Concierge', 'Walk-in', 'Social'];
  var OCCASIONI = ['Compleanno', 'Anniversario', 'Luna di miele', 'Lavoro', 'Proposta di matrimonio', 'Prima volta'];

  function load() {
    var dal = K.addDays(S.giorno, -1), al = K.addDays(S.giorno, 14);
    return K.rpc('pr_stato', { p_owner: S.ws, p_dal: dal < K.day() ? dal : K.day(), p_al: al }).then(function (d) {
      S.pren = d.prenotazioni || []; S.ospiti = d.ospiti || []; S.tavoli = d.tavoli || []; S.zone = d.zone || []; S.aperti = d.aperti || [];
    });
  }
  function tav(id) { return S.tavoli.filter(function (t) { return t.id === id; })[0]; }
  function osp(id) { return S.ospiti.filter(function (o) { return o.id === id; })[0]; }
  function hm(o) { return String(o || '').slice(0, 5); }
  function delGiorno(g) { return S.pren.filter(function (p) { return p.giorno === g; }); }
  function pranzo(p) { return hm(p.ora) < '16:00'; }
  function attivi(l) { return l.filter(function (p) { return p.stato === 'confermata' || p.stato === 'arrivata'; }); }
  function coperti(l) { return l.reduce(function (a, p) { return a + (+p.coperti || 0); }, 0); }
  function wa(p, testo) { var t = String(p.telefono || '').replace(/[^\d+]/g, '').replace(/^\+/, ''); if (t.length === 10 && t[0] === '3') t = '39' + t; return t ? 'https://wa.me/' + t + '?text=' + encodeURIComponent(testo) : ''; }
  function conferma(p) { return 'Buongiorno ' + p.nome + ', confermiamo la sua prenotazione da ' + S.kname + ' per ' + K.dayLong(p.giorno) + ' alle ' + hm(p.ora) + ', ' + p.coperti + (p.coperti === 1 ? ' persona' : ' persone') + '. A presto!'; }
  // tavoli già presi da altre prenotazioni vicine (±2 ore) nello stesso giorno
  function occupati(giorno, ora, tranne) {
    var m = function (o) { var x = hm(o).split(':'); return +x[0] * 60 + +x[1]; }, me = m(ora);
    return delGiorno(giorno).filter(function (p) { return p.id !== tranne && p.tavolo_id && (p.stato === 'confermata' || p.stato === 'arrivata') && Math.abs(m(p.ora) - me) < 120; }).map(function (p) { return p.tavolo_id; });
  }

  /* ══════════════ AGENDA ══════════════ */
  function viewAgenda(el) {
    var l = delGiorno(S.giorno), oggi = S.giorno === K.day();
    var giorni = []; for (var i = -1; i < 13; i++) giorni.push(K.addDays(K.day(), i));
    var html = '<div class="chips pr-days">' + giorni.map(function (g) {
      var n = coperti(attivi(delGiorno(g)));
      return '<button type="button" class="chip' + (g === S.giorno ? ' on' : '') + '" data-g="' + g + '">' + (g === K.day() ? 'Oggi' : g === K.addDays(K.day(), 1) ? 'Domani' : esc(K.dayShort(g))) + (n ? '<em>' + n + '</em>' : '') + '</button>';
    }).join('') + '<label class="chip pr-cal">' + IC.cal + '<input type="date" id="gSel" value="' + S.giorno + '"></label></div>';
    var cP = coperti(attivi(l.filter(pranzo))), cC = coperti(attivi(l.filter(function (p) { return !pranzo(p); }))), posti = S.tavoli.reduce(function (a, t) { return a + (+t.posti || 0); }, 0);
    var vip = attivi(l).filter(function (p) { return p.tipo === 'vip'; }).length, al = attivi(l).filter(function (p) { return (p.allergie || []).length; }).length;
    html += '<section class="sp-hero pr-hero"><div class="sp-hero-t"><small>' + esc(K.dayLong(S.giorno)) + '</small><h2 class="fd">' + (cP + cC ? (cP + cC) + ' coperti prenotati' : 'Nessuna prenotazione') + '</h2>' +
      '<p>' + (posti ? 'Sala da ' + posti + ' posti' : 'Disegna la sala nel Servizio per assegnare i tavoli') + '</p></div>' +
      '<div class="sp-kpi"><div><b>' + cP + '</b><span>a pranzo</span></div><div><b>' + cC + '</b><span>a cena</span></div><div><b>' + vip + ' · ' + al + '</b><span>VIP · con allergie</span></div></div></section>';
    html += '<button class="btn pri wide pr-new" id="nuova">' + IC.plus + 'Nuova prenotazione</button>';
    [['pranzo', 'Pranzo', l.filter(pranzo)], ['cena', 'Cena', l.filter(function (p) { return !pranzo(p); })]].forEach(function (g) {
      var v = g[2].filter(function (p) { return p.stato !== 'attesa'; });
      if (!v.length) return;
      html += '<h3 class="h3">' + g[1] + '<small>' + coperti(attivi(v)) + ' coperti</small></h3><div class="pr-list">' + v.map(card).join('') + '</div>';
    });
    if (!l.filter(function (p) { return p.stato !== 'attesa'; }).length) html += K.empty(IC.cal, 'Agenda libera', oggi ? 'Nessuna prenotazione per oggi. Aggiungi la prima o, dalla home › Locale, carica la sala demo.' : 'Nessuna prenotazione per questo giorno.');
    el.innerHTML = html;
    qa(el, '[data-g]').forEach(function (b) { b.onclick = function () { S.giorno = b.dataset.g; K.view(); }; });
    q(el, '#gSel').onchange = function () { if (this.value) { S.giorno = this.value; load().then(K.view); } };
    q(el, '#nuova').onclick = function () { prenSheet(null); };
    bindCards(el);
  }
  function card(p) {
    var t = tav(p.tavolo_id), o = osp(p.ospite_id), al = (p.allergie || []).length;
    var act = p.stato === 'confermata' && p.giorno === K.day() ? '<button class="btn sm pri" data-arr="' + p.id + '">Arrivati</button>' : '';
    return '<div class="pr-card s-' + p.stato + (p.tipo === 'vip' ? ' vip' : '') + '" data-p="' + p.id + '">' +
      '<div class="pr-ora"><b>' + hm(p.ora) + '</b><small>' + p.coperti + ' ' + IC.user + '</small></div>' +
      '<div class="pr-ci"><b>' + esc(p.nome) + (p.tipo === 'vip' ? ' <span class="pr-tag vip">' + IC.star + 'VIP</span>' : p.tipo === 'evento' ? ' <span class="pr-tag">Evento</span>' : '') + '</b>' +
      '<small>' + (t ? 'Tavolo ' + esc(t.num) : '<span class="amb">tavolo da assegnare</span>') + (p.occasione ? ' · ' + esc(p.occasione) : '') + (o && o.visite ? ' · ' + o.visite + (o.visite === 1 ? ' visita' : ' visite') : o ? ' · prima volta' : '') + '</small>' +
      (al ? '<small class="bad">' + IC.warn + ' ' + esc(p.allergie.join(', ')) + '</small>' : '') + (p.note ? '<small class="pr-nt">' + esc(p.note) + '</small>' : '') + '</div>' +
      (p.stato !== 'confermata' ? '<span class="pr-st">' + STATI[p.stato] + '</span>' : act) + '</div>';
  }
  function bindCards(el) {
    qa(el, '[data-p]').forEach(function (c) { c.onclick = function (e) { if (e.target.closest('button')) return; prenSheet(S.pren.filter(function (p) { return p.id === c.dataset.p; })[0]); }; });
    qa(el, '[data-arr]').forEach(function (b) { b.onclick = function () { arrivo(S.pren.filter(function (p) { return p.id === b.dataset.arr; })[0]); }; });
  }
  // arrivo: se il tavolo è assegnato e libero si apre subito, altrimenti si sceglie tra i liberi
  function arrivo(p) {
    if (p.tavolo_id && S.aperti.indexOf(p.tavolo_id) < 0) return apri(p, null);
    var liberi = S.tavoli.filter(function (t) { return S.aperti.indexOf(t.id) < 0; }).sort(function (a, b) { return Math.abs(a.posti - p.coperti) - Math.abs(b.posti - p.coperti); });
    K.sheet('<small class="sp-k">Arrivati · ' + p.coperti + ' coperti</small><h3 class="fd sp-h">' + esc(p.nome) + '</h3>' +
      (p.tavolo_id ? '<div class="notice">Il tavolo ' + esc((tav(p.tavolo_id) || {}).num) + ' è ancora occupato: scegline un altro.</div>' : '<p class="hint">Scegli il tavolo: si apre nel Servizio con coperti, nome e allergie.</p>') +
      (liberi.length ? S.zone.map(function (z) {
        var l = liberi.filter(function (t) { return t.zona_id === z.id; }); if (!l.length) return '';
        return '<h4 class="h3">' + esc(z.nome) + '</h4><div class="pills">' + l.map(function (t) { return '<button type="button" class="pill' + (t.posti >= p.coperti && t.posti - p.coperti <= 2 ? ' on' : '') + '" data-t="' + t.id + '">' + esc(t.num) + ' <small>' + t.posti + 'p</small></button>'; }).join('') + '</div>';
      }).join('') : '<p class="hint">Nessun tavolo libero in questo momento.</p>'),
    function (sh) { qa(sh, '[data-t]').forEach(function (b) { b.onclick = function () { apri(p, b.dataset.t); }; }); });
  }
  function apri(p, tid) {
    K.vib(12);
    K.rpc('pr_arrivo', { p_id: p.id, p_tavolo: tid }).then(function (r) {
      p.stato = 'arrivata'; K.closeSheet(); K.view();
      K.toast(p.nome + ' al tavolo ' + r.tavolo, false, K.modOn('servizio') ? { label: 'Apri il tavolo', fn: function () { location.href = '/servizio/'; } } : null);
      return K.reload();
    }).catch(K.fail);
  }

  /* ── nuova prenotazione / modifica ── */
  function prenSheet(p, preset) {
    var d = p ? Object.assign({}, p, { allergie: (p.allergie || []).slice(), ora: hm(p.ora) }) : Object.assign({ giorno: S.giorno, ora: K.serviceNow() === 'pranzo' && S.giorno === K.day() ? '13:00' : '20:30', coperti: 2, nome: '', telefono: '', tipo: 'standard', allergie: [], canale: 'Telefono', stato: 'confermata' }, preset || {});
    var ore = []; ['12:00', '12:30', '13:00', '13:30', '14:00', '19:00', '19:30', '20:00', '20:30', '21:00', '21:30', '22:00'].forEach(function (o) { ore.push(o); });
    K.sheet('<small class="sp-k">' + (p ? STATI[p.stato] : 'Nuova prenotazione') + '</small><h3 class="fd sp-h">' + (p ? esc(p.nome) : 'Chi viene a cena?') + '</h3>' +
      '<div class="pr-who">' + K.fld('Nome', '<input id="pN" maxlength="80" value="' + esc(d.nome) + '" autocomplete="off" placeholder="Cognome o nome e cognome">') + '<div id="pSug" class="pr-sug"></div></div>' +
      '<div class="grid2">' + K.fld('Telefono', '<input id="pT" type="tel" maxlength="30" value="' + esc(d.telefono || '') + '">') + '<label class="fld"><span>Coperti</span>' + K.stepper('pC', d.coperti, 1, 200) + '</label></div>' +
      '<div class="grid2">' + K.fld('Giorno', '<input id="pG" type="date" value="' + d.giorno + '">') + K.fld('Ora', '<input id="pO" type="time" step="900" value="' + d.ora + '">') + '</div>' +
      '<div class="pills pr-ore">' + ore.map(function (o) { return '<button type="button" class="pill' + (o === d.ora ? ' on' : '') + '" data-o="' + o + '">' + o + '</button>'; }).join('') + '</div>' +
      '<label class="fld"><span>Tavolo</span></label><div id="pTav"></div>' +
      '<label class="fld"><span>Tipo</span></label>' + K.seg('pY', d.tipo, [['standard', 'Normale'], ['vip', 'VIP'], ['evento', 'Evento']]) +
      '<label class="fld"><span>Allergie e intolleranze</span></label>' + K.allergPills(d.allergie) +
      '<div class="grid2">' + K.fld('Occasione', '<input id="pOc" list="pOcL" maxlength="60" value="' + esc(d.occasione || '') + '"><datalist id="pOcL">' + OCCASIONI.map(function (x) { return '<option value="' + x + '">'; }).join('') + '</datalist>') +
      K.fld('Canale', '<select id="pCa">' + CANALI.map(function (c) { return '<option' + (c === d.canale ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select>') + '</div>' +
      K.fld('Note', '<input id="pNo" maxlength="200" value="' + esc(d.note || '') + '" placeholder="Seggiolone, tavolo vicino alla vetrata, torta portata da loro…">') +
      (!p ? '<label class="sp-chk"><input type="checkbox" id="pW"' + (d.stato === 'attesa' ? ' checked' : '') + '> In lista d’attesa (nessun posto confermato)</label>' : '') +
      '<div class="row sp-acts"><button class="btn pri" id="pOk">' + (p ? 'Salva' : 'Prenota') + '</button></div>' +
      (p ? '<div class="sp-menu pr-more">' +
        (p.stato === 'confermata' && p.giorno === K.day() ? '<button type="button" id="mArr">' + IC.table + '<span><b>Arrivati</b><small>apre il tavolo nel Servizio</small></span></button>' : '') +
        (p.telefono ? '<a href="' + esc(wa(p, conferma(p))) + '" target="_blank" rel="noopener" id="mWa">' + IC.phone + '<span><b>Conferma su WhatsApp</b><small>messaggio pronto da mandare</small></span></a><a href="tel:' + esc(p.telefono) + '">' + IC.phone + '<span><b>Chiama</b><small>' + esc(p.telefono) + '</small></span></a>' : '') +
        (p.stato === 'attesa' ? '<button type="button" id="mConf">' + IC.check + '<span><b>Conferma il posto</b><small>passa in agenda</small></span></button>' : '') +
        (p.stato === 'confermata' ? '<button type="button" id="mNs">' + IC.warn + '<span><b>Non si sono presentati</b><small>segna «no show»</small></span></button>' : '') +
        (p.stato !== 'cancellata' && p.stato !== 'arrivata' ? '<button type="button" id="mDel" class="bad">' + IC.trash + '<span><b>Cancella la prenotazione</b><small>resta nello storico</small></span></button>' : '') +
        (p.stato === 'cancellata' || p.stato === 'no_show' ? '<button type="button" id="mRip">' + IC.sync + '<span><b>Ripristina</b><small>torna confermata</small></span></button>' : '') +
      '</div>' : ''),
    function (sh) {
      K.bindStepper(sh, 'pC', function (v) { d.coperti = v; tavoli(); });
      K.bindSeg(sh, 'pY', function (v) { d.tipo = v; });
      K.bindAllerg(sh, d.allergie);
      qa(sh, '[data-o]').forEach(function (b) { b.onclick = function () { q(sh, '#pO').value = b.dataset.o; d.ora = b.dataset.o; qa(sh, '[data-o]').forEach(function (y) { y.classList.toggle('on', y === b); }); tavoli(); }; });
      q(sh, '#pO').onchange = function () { d.ora = this.value; tavoli(); };
      q(sh, '#pG').onchange = function () { d.giorno = this.value; tavoli(); };
      // il nome richiama la scheda ospite: telefono, allergie e VIP si compilano da soli
      q(sh, '#pN').oninput = function () {
        var n = this.value.trim().toLowerCase(), box = q(sh, '#pSug');
        if (n.length < 2) { box.innerHTML = ''; return; }
        var l = S.ospiti.filter(function (o) { return o.nome.toLowerCase().indexOf(n) > -1 || (o.telefono || '').replace(/\s/g, '').indexOf(n.replace(/\s/g, '')) > -1; }).slice(0, 4);
        box.innerHTML = l.map(function (o) { return '<button type="button" data-os="' + o.id + '">' + (o.vip ? IC.star : IC.user) + '<span><b>' + esc(o.nome) + '</b><small>' + (o.visite ? o.visite + ' visite' : 'nuovo') + (o.allergie && o.allergie.length ? ' · ' + esc(o.allergie.join(', ')) : '') + '</small></span></button>'; }).join('');
        qa(box, '[data-os]').forEach(function (b) { b.onclick = function () {
          var o = osp(b.dataset.os); d.ospite_id = o.id; q(sh, '#pN').value = o.nome; q(sh, '#pT').value = o.telefono || '';
          (o.allergie || []).forEach(function (a) { if (d.allergie.indexOf(a) < 0) { d.allergie.push(a); var x = q(sh, '[data-al="' + a + '"]'); if (x) { x.classList.add('on', 'warn'); } } });
          if (o.vip) { d.tipo = 'vip'; qa(sh, '#pY button').forEach(function (y) { y.classList.toggle('on', y.dataset.v === 'vip'); }); }
          if (o.preferenze && !q(sh, '#pNo').value) q(sh, '#pNo').value = o.preferenze;
          box.innerHTML = '<p class="hint">' + IC.check + ' Scheda di ' + esc(o.nome) + ' collegata</p>';
        }; });
      };
      function tavoli() {
        var occ = occupati(d.giorno, d.ora, p && p.id);
        var box = q(sh, '#pTav');
        if (!S.tavoli.length) { box.innerHTML = '<p class="hint">Nessun tavolo: disegnali nel Servizio.</p>'; return; }
        box.innerHTML = '<div class="pills pr-tav"><button type="button" class="pill' + (!d.tavolo_id ? ' on' : '') + '" data-tv="">Dopo</button>' + S.tavoli.slice().sort(function (a, b) { return (a.posti < d.coperti) - (b.posti < d.coperti) || a.posti - b.posti; }).map(function (t) {
          var busy = occ.indexOf(t.id) > -1, small = t.posti < d.coperti;
          return '<button type="button" class="pill' + (d.tavolo_id === t.id ? ' on' : '') + (busy ? ' pr-busy' : '') + (small ? ' pr-small' : '') + '" data-tv="' + t.id + '"' + (busy && d.tavolo_id !== t.id ? ' disabled' : '') + '>' + esc(t.num) + ' <small>' + t.posti + 'p' + (busy ? ' · preso' : '') + '</small></button>';
        }).join('') + '</div>';
        qa(box, '[data-tv]').forEach(function (b) { b.onclick = function () { d.tavolo_id = b.dataset.tv || null; tavoli(); }; });
      }
      tavoli();
      q(sh, '#pOk').onclick = function () {
        var body = { nome: q(sh, '#pN').value.trim(), telefono: q(sh, '#pT').value.trim() || null, coperti: K.stpVal(sh, 'pC'), giorno: q(sh, '#pG').value, ora: q(sh, '#pO').value || '20:00',
          tipo: d.tipo, allergie: d.allergie, occasione: q(sh, '#pOc').value.trim() || null, canale: q(sh, '#pCa').value, note: q(sh, '#pNo').value.trim() || null, tavolo_id: d.tavolo_id || null };
        if (!body.nome) { q(sh, '#pN').focus(); return; }
        if (!p) { body.stato = q(sh, '#pW').checked ? 'attesa' : 'confermata'; body.id = K.uuid(); body.owner_id = S.ws; }
        this.disabled = true;
        ospite(body, d.ospite_id).then(function (oid) {
          body.ospite_id = oid;
          return p ? K.patch('pr_prenotazioni', p.id, body) : K.post('pr_prenotazioni', body);
        }).then(function () {
          if (!p) { S.pren.push(body); S.giorno = body.giorno; }
          K.closeSheet(); K.view();
          var link = wa(body, conferma(body));
          K.toast(p ? 'Prenotazione aggiornata' : body.nome + ' · ' + body.coperti + ' coperti alle ' + body.ora, false, !p && link && body.stato === 'confermata' ? { label: 'Conferma su WhatsApp', fn: function () { window.open(link, '_blank'); } } : null);
          return K.reload();
        }).catch(function (e) { K.fail(e); var b = q(sh, '#pOk'); if (b) b.disabled = false; });
      };
      function stato(st, msg) { return function () { K.patch('pr_prenotazioni', p.id, { stato: st }).then(function () { p.stato = st; K.closeSheet(); K.view(); K.toast(msg); return K.reload(); }).catch(K.fail); }; }
      if (q(sh, '#mArr')) q(sh, '#mArr').onclick = function () { arrivo(p); };
      if (q(sh, '#mConf')) q(sh, '#mConf').onclick = stato('confermata', 'Posto confermato');
      if (q(sh, '#mNs')) q(sh, '#mNs').onclick = stato('no_show', 'Segnato no show');
      if (q(sh, '#mRip')) q(sh, '#mRip').onclick = stato('confermata', 'Prenotazione ripristinata');
      if (q(sh, '#mDel')) q(sh, '#mDel').onclick = function () { if (confirm('Cancellare la prenotazione di ' + p.nome + '?')) stato('cancellata', 'Prenotazione cancellata')(); };
      if (!p) setTimeout(function () { q(sh, '#pN').focus(); }, 300);
    }, { tall: true });
  }
  // ogni prenotazione ha la sua scheda ospite: si collega a quella esistente o se ne crea una nuova
  function ospite(b, oid) {
    if (oid) return Promise.resolve(oid);
    var n = b.nome.toLowerCase(), t = (b.telefono || '').replace(/\s/g, '');
    var ex = S.ospiti.filter(function (o) { return (t && (o.telefono || '').replace(/\s/g, '') === t) || o.nome.toLowerCase() === n; })[0];
    if (ex) return Promise.resolve(ex.id);
    var o = { id: K.uuid(), owner_id: S.ws, nome: b.nome, telefono: b.telefono, allergie: b.allergie || [], vip: b.tipo === 'vip' };
    S.ospiti.push(o);
    return K.post('pr_ospiti', o).then(function () { return o.id; });
  }

  /* ══════════════ ATTESA E WALK-IN ══════════════ */
  function viewAttesa(el) {
    var att = S.pren.filter(function (p) { return p.stato === 'attesa' && p.giorno >= K.day(); });
    var liberi = S.tavoli.filter(function (t) { return S.aperti.indexOf(t.id) < 0; });
    var html = '<div class="pr-walk"><div><b>Senza prenotazione?</b><small>' + liberi.length + ' tavoli liberi adesso · ' + liberi.reduce(function (a, t) { return a + t.posti; }, 0) + ' posti</small></div><button class="btn pri" id="walk">' + IC.plus + 'Walk-in</button></div>';
    html += '<h3 class="h3">Lista d’attesa<small>' + att.length + '</small></h3>' + (att.length ? '<div class="pr-list">' + att.map(function (p) {
      return '<div class="pr-card s-attesa" data-p="' + p.id + '"><div class="pr-ora"><b>' + hm(p.ora) + '</b><small>' + p.coperti + ' ' + IC.user + '</small></div><div class="pr-ci"><b>' + esc(p.nome) + '</b><small>' + (p.giorno === K.day() ? 'oggi' : esc(K.dayShort(p.giorno))) + (p.telefono ? ' · ' + esc(p.telefono) : '') + '</small>' + (p.note ? '<small class="pr-nt">' + esc(p.note) + '</small>' : '') + '</div>' +
        '<button class="btn sm pri" data-conf="' + p.id + '">Ha posto</button></div>';
    }).join('') + '</div>' : '<p class="hint">Nessuno in attesa. Dal tasto Nuova prenotazione spunta «In lista d’attesa».</p>');
    html += '<button class="btn wide" id="nuovaA">' + IC.plus + 'Aggiungi alla lista d’attesa</button>';
    el.innerHTML = html;
    q(el, '#walk').onclick = walkIn;
    q(el, '#nuovaA').onclick = function () { prenSheet(null, { stato: 'attesa', giorno: K.day() }); };
    bindCards(el);
    qa(el, '[data-conf]').forEach(function (b) { b.onclick = function () {
      var p = S.pren.filter(function (x) { return x.id === b.dataset.conf; })[0];
      K.patch('pr_prenotazioni', p.id, { stato: 'confermata' }).then(function () {
        p.stato = 'confermata'; K.view();
        var link = wa(p, 'Buone notizie ' + p.nome + ': si è liberato un posto da ' + S.kname + ' alle ' + hm(p.ora) + '. Ve lo teniamo?');
        K.toast('Posto confermato a ' + p.nome, false, link ? { label: 'Avvisa su WhatsApp', fn: function () { window.open(link, '_blank'); } } : null);
        return K.reload();
      }).catch(K.fail);
    }; });
  }
  function walkIn() {
    var now = new Date(), ora = String(now.getHours()).padStart(2, '0') + ':' + String(Math.floor(now.getMinutes() / 15) * 15).padStart(2, '0');
    var d = { coperti: 2 };
    K.sheet('<small class="sp-k">Walk-in · ' + ora + '</small><h3 class="fd sp-h">Senza prenotazione</h3>' +
      '<div class="grid2">' + K.fld('Nome', '<input id="wN" maxlength="80" placeholder="Facoltativo">') + '<label class="fld"><span>Coperti</span>' + K.stepper('wC', 2, 1, 40) + '</label></div>' +
      '<label class="fld"><span>Tavolo libero</span></label><div id="wT"></div>',
    function (sh) {
      function paint() {
        var liberi = S.tavoli.filter(function (t) { return S.aperti.indexOf(t.id) < 0; }).sort(function (a, b) { return (a.posti < d.coperti) - (b.posti < d.coperti) || a.posti - b.posti; });
        q(sh, '#wT').innerHTML = liberi.length ? '<div class="pills">' + liberi.map(function (t) { return '<button type="button" class="pill' + (t.posti < d.coperti ? ' pr-small' : '') + '" data-t="' + t.id + '">' + esc(t.num) + ' <small>' + t.posti + 'p</small></button>'; }).join('') + '</div>' : '<p class="hint">Nessun tavolo libero: mettili in lista d’attesa.</p>';
        qa(sh, '[data-t]').forEach(function (b) { b.onclick = function () {
          var p = { id: K.uuid(), owner_id: S.ws, giorno: K.day(), ora: ora, coperti: K.stpVal(sh, 'wC'), nome: q(sh, '#wN').value.trim() || 'Walk-in', canale: 'Walk-in', stato: 'confermata', tavolo_id: b.dataset.t, allergie: [] };
          K.post('pr_prenotazioni', p).then(function () { S.pren.push(p); apri(p, b.dataset.t); }).catch(K.fail);
        }; });
      }
      K.bindStepper(sh, 'wC', function (v) { d.coperti = v; paint(); }); paint();
    });
  }

  /* ══════════════ OSPITI ══════════════ */
  function viewOspiti(el) {
    var n = S.oq.toLowerCase();
    var l = S.ospiti.filter(function (o) { return !n || (o.nome + ' ' + (o.telefono || '') + ' ' + (o.email || '')).toLowerCase().indexOf(n) > -1; })
      .sort(function (a, b) { return (b.vip - a.vip) || (b.visite - a.visite) || a.nome.localeCompare(b.nome); });
    var html = '<div class="srch">' + IC.search + '<input id="oQ" placeholder="Cerca per nome o telefono" value="' + esc(S.oq) + '" autocomplete="off"></div>' +
      '<div class="row" style="margin:2px 0 12px"><button class="btn pri" id="oAdd">' + IC.plus + 'Nuovo ospite</button></div>';
    html += l.length ? '<div class="panel sp-carta">' + l.map(function (o) {
      return '<button type="button" class="sp-ci2" data-o="' + o.id + '"><span class="pr-av">' + esc(o.nome.split(/\s+/).slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase()) + '</span><span class="sp-n"><b>' + esc(o.nome) + (o.vip ? ' <span class="pr-tag vip">' + IC.star + 'VIP</span>' : '') + '</b>' +
        '<small>' + (o.visite ? o.visite + (o.visite === 1 ? ' visita' : ' visite') + ' · ' + K.eur(o.spesa) : 'nessuna visita ancora') + (o.allergie && o.allergie.length ? ' · <span class="bad">' + esc(o.allergie.join(', ')) + '</span>' : '') + '</small></span>' + IC.chev + '</button>';
    }).join('') + '</div>' : K.empty(IC.user, 'Nessun ospite', S.oq ? 'Niente con «' + esc(S.oq) + '».' : 'Le schede si creano da sole con le prenotazioni; puoi anche aggiungerle a mano.');
    el.innerHTML = html;
    q(el, '#oQ').oninput = function () { S.oq = this.value; var p = this.selectionStart; K.view(); var x = K.$('oQ'); if (x) { x.focus(); x.setSelectionRange(p, p); } };
    q(el, '#oAdd').onclick = function () { ospiteSheet(null); };
    qa(el, '[data-o]').forEach(function (b) { b.onclick = function () { ospiteSheet(osp(b.dataset.o)); }; });
  }
  function ospiteSheet(o) {
    var d = o ? Object.assign({}, o, { allergie: (o.allergie || []).slice() }) : { nome: '', allergie: [], vip: false };
    var storia = o ? S.pren.filter(function (p) { return p.ospite_id === o.id; }).sort(function (a, b) { return a.giorno < b.giorno ? 1 : -1; }) : [];
    K.sheet('<small class="sp-k">Scheda ospite</small><h3 class="fd sp-h">' + (o ? esc(o.nome) : 'Nuovo ospite') + '</h3>' +
      (o ? '<div class="sp-facts"><span><b>' + o.visite + '</b> visite</span><span><b>' + K.eur(o.spesa) + '</b> spesi</span>' + (o.visite ? '<span>' + K.eur(Math.round(o.spesa / o.visite)) + ' a visita</span>' : '') + (o.ultima_visita ? '<span>ultima ' + esc(K.dayShort(o.ultima_visita)) + '</span>' : '') + '</div>' : '') +
      K.fld('Nome', '<input id="oN" maxlength="80" value="' + esc(d.nome) + '">') +
      '<div class="grid2">' + K.fld('Telefono', '<input id="oT" type="tel" value="' + esc(d.telefono || '') + '">') + K.fld('Email', '<input id="oE" type="email" value="' + esc(d.email || '') + '">') + '</div>' +
      '<div class="grid2">' + K.fld('Compleanno', '<input id="oB" type="date" value="' + esc(d.compleanno || '') + '">') + '<label class="sp-chk" style="align-self:end"><input type="checkbox" id="oV"' + (d.vip ? ' checked' : '') + '> VIP</label></div>' +
      '<label class="fld"><span>Allergie e intolleranze</span></label>' + K.allergPills(d.allergie) +
      K.fld('Preferenze', '<input id="oP" maxlength="200" value="' + esc(d.preferenze || '') + '" placeholder="Tavolo preferito, vini, acqua, cosa non ama…">') +
      K.fld('Note riservate', '<input id="oNo" maxlength="200" value="' + esc(d.note || '') + '">') +
      '<div class="row sp-acts"><button class="btn pri" id="oOk">Salva</button>' + (o ? '<button class="btn" id="oPr">' + IC.cal + 'Prenota</button>' : '') + '</div>' +
      (storia.length ? '<h4 class="h3">Prenotazioni<small>' + storia.length + '</small></h4><div class="panel sp-carta">' + storia.map(function (p) { return '<div class="sp-ci2"><span class="sp-n"><b>' + esc(K.dayLong(p.giorno)) + ' · ' + hm(p.ora) + '</b><small>' + p.coperti + ' coperti · ' + STATI[p.stato] + (p.occasione ? ' · ' + esc(p.occasione) : '') + '</small></span></div>'; }).join('') + '</div>' : ''),
    function (sh) {
      K.bindAllerg(sh, d.allergie);
      q(sh, '#oOk').onclick = function () {
        var body = { nome: q(sh, '#oN').value.trim(), telefono: q(sh, '#oT').value.trim() || null, email: q(sh, '#oE').value.trim() || null, compleanno: q(sh, '#oB').value || null, vip: q(sh, '#oV').checked, allergie: d.allergie, preferenze: q(sh, '#oP').value.trim() || null, note: q(sh, '#oNo').value.trim() || null };
        if (!body.nome) { q(sh, '#oN').focus(); return; }
        (o ? K.patch('pr_ospiti', o.id, body) : K.post('pr_ospiti', Object.assign({ id: K.uuid(), owner_id: S.ws }, body))).then(function () { K.closeSheet(); K.toast('Scheda salvata'); return K.reload(); }).catch(K.fail);
      };
      if (q(sh, '#oPr')) q(sh, '#oPr').onclick = function () { prenSheet(null, { nome: o.nome, telefono: o.telefono, ospite_id: o.id, allergie: (o.allergie || []).slice(), tipo: o.vip ? 'vip' : 'standard', note: o.preferenze || '' }); };
    }, { tall: !!o });
  }

  K.badges = function () { K.badge('attesa', S.pren.filter(function (p) { return p.stato === 'attesa' && p.giorno === K.day(); }).length); };
  K.start({
    load: load, realtime: ['pr_prenotazioni', 'pr_ospiti', 'sv_sedute'],
    azioni: { nuova: { tab: 'agenda', fn: function () { prenSheet(null); } }, walkin: { tab: 'attesa', fn: function () { walkIn(); } } },
    snapshot: function () { return { pren: S.pren, ospiti: S.ospiti, tavoli: S.tavoli, zone: S.zone, aperti: S.aperti }; },
    restore: function (c) { if (!c) return; S.pren = c.pren || []; S.ospiti = c.ospiti || []; S.tavoli = c.tavoli || []; S.zone = c.zone || []; S.aperti = c.aperti || []; },
    hasData: function () { return S.pren.length || S.ospiti.length; },
    views: { agenda: viewAgenda, attesa: viewAttesa, ospiti: viewOspiti }
  });
})();
