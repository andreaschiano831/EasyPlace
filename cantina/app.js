/* ═══════════════════════════════════════════════════════════════════
   SALA PRO — modulo CANTINA E CARTA DEI VINI
   Cantina     le etichette per tipologia: bottiglie, bottiglia aperta al calice, sotto scorta, valore
   Carta       la carta dei vini come la vede l'ospite, da stampare; va nel Servizio con un tocco
   Movimenti   carichi, vendite (anche dalle comande del Servizio), calici, rotture, inventari
   Database: cantina/supabase/schema.sql (ca_stato, ca_muovi, ca_sync_carta).
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var I = function (d) { return '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
  var K = SPKit({ mod: 'cantina', prefix: 'ca_', cache: true, tabs: ['cantina', 'carta', 'movimenti'], titles: { cantina: 'Cantina', carta: 'Carta dei vini', movimenti: 'Movimenti' }, tabLbl: { cantina: 'Cantina', carta: 'Carta', movimenti: 'Movimenti' },
    icons: { tab_cantina: I('<path d="M10 2.5h4M10.5 2.5v4.5L8.5 10v10.5h7V10l-2-3V2.5"/><path d="M8.5 14h7"/>'), tab_carta: I('<path d="M8 3h8l-.6 5.2a3.4 3.4 0 0 1-6.8 0z"/><path d="M12 11.6V19"/><path d="M8.5 21h7"/>'), tab_movimenti: I('<path d="M4 7h13l-3-3M20 17H7l3 3"/>') } });
  if (K.dead) return;
  var S = K.S, esc = K.esc, IC = K.IC, q = K.q, qa = K.qa;
  S.vini = []; S.mov = []; S.q = ''; S.f = '';
  var TIPI = [['bollicine', 'Bollicine'], ['bianco', 'Bianchi'], ['rosato', 'Rosati'], ['rosso', 'Rossi'], ['dolce', 'Dolci'], ['altro', 'Altro']];
  var TCOL = { bollicine: '#C9B458', bianco: '#D8C46A', rosato: '#E39A9A', rosso: '#8B1E2F', dolce: '#C98A2B', altro: '#7C8A78' };
  var MOV = { carico: 'Carico', vendita: 'Vendita', calice: 'Calici', rottura: 'Rottura', omaggio: 'Omaggio', inventario: 'Inventario' };
  function load() { return K.rpc('ca_stato', { p_owner: S.ws }).then(function (d) { S.vini = d.vini || []; S.mov = d.movimenti || []; }); }
  function vino(id) { return S.vini.filter(function (v) { return v.id === id; })[0]; }
  function sotto(v) { return v.minimo != null && v.bottiglie <= v.minimo; }
  function titolo(v) { return v.nome + (v.annata ? ' ' + v.annata : ''); }
  function sub(v) { return [v.produttore, v.denominazione, v.regione].filter(Boolean).join(' · '); }

  /* ══════════════ CANTINA ══════════════ */
  function viewCantina(el) {
    var can = K.can('edit'), n = S.q.toLowerCase();
    var tot = S.vini.reduce(function (a, v) { return a + Math.max(0, v.bottiglie); }, 0), val = S.vini.reduce(function (a, v) { return a + Math.max(0, v.bottiglie) * (+v.costo || 0); }, 0);
    var sc = S.vini.filter(sotto), set = S.mov.filter(function (m) { return K.mins(m.at) < 7 * 1440 && (m.tipo === 'vendita' || m.tipo === 'calice'); });
    var bv = -set.reduce(function (a, m) { return a + m.bottiglie; }, 0);
    var html = '<section class="sp-hero ca-hero"><div class="sp-hero-t"><small>La cantina</small><h2 class="fd">' + tot + ' bottiglie</h2><p>' + S.vini.length + ' etichette · valore a costo ' + K.eur(Math.round(val)) + '</p></div>' +
      '<div class="sp-kpi"><button type="button" data-f="sotto"><b>' + sc.length + '</b><span>sotto scorta</span></button><button type="button" data-f="calice"><b>' + S.vini.filter(function (v) { return v.al_calice; }).length + '</b><span>al calice</span></button><div><b>' + bv + '</b><span>bottiglie aperte in 7 giorni</span></div></div></section>';
    html += '<div class="srch">' + IC.search + '<input id="cQ" placeholder="Cerca etichetta, produttore, regione" value="' + esc(S.q) + '" autocomplete="off"></div>' +
      '<div class="chips"><button type="button" class="chip' + (!S.f ? ' on' : '') + '" data-f="">Tutti</button>' + TIPI.map(function (t) { var c = S.vini.filter(function (v) { return v.tipologia === t[0]; }).length; return c ? '<button type="button" class="chip' + (S.f === t[0] ? ' on' : '') + '" data-f="' + t[0] + '"><i class="ca-dot" style="--c:' + TCOL[t[0]] + '"></i>' + t[1] + '<em>' + c + '</em></button>' : ''; }).join('') +
      '<button type="button" class="chip' + (S.f === 'sotto' ? ' on' : '') + '" data-f="sotto">Sotto scorta<em>' + sc.length + '</em></button></div>' +
      (can ? '<div class="row" style="margin:2px 0 12px"><button class="btn pri" id="vAdd">' + IC.plus + 'Nuova etichetta</button><button class="btn" id="vImp">Incolla una lista</button></div>' : '');
    var l = S.vini.filter(function (v) { return (!S.f || v.tipologia === S.f || (S.f === 'sotto' && sotto(v)) || (S.f === 'calice' && v.al_calice)) && (!n || (titolo(v) + ' ' + sub(v)).toLowerCase().indexOf(n) > -1); });
    TIPI.forEach(function (t) {
      var g = l.filter(function (v) { return v.tipologia === t[0]; }); if (!g.length) return;
      html += '<h3 class="h3">' + t[1] + '<small>' + g.reduce(function (a, v) { return a + Math.max(0, v.bottiglie); }, 0) + ' bt</small></h3><div class="ca-list">' + g.map(function (v) {
        var pct = v.calici_aperti ? Math.round(v.calici_aperti / v.calici_bottiglia * 100) : 0;
        return '<div class="ca-v' + (sotto(v) ? ' low' : '') + (v.bottiglie <= 0 ? ' out' : '') + '" data-v="' + v.id + '" style="--c:' + TCOL[v.tipologia] + '">' +
          '<div class="ca-b"><svg viewBox="0 0 24 40" aria-hidden="true"><path d="M9 1h6v9l3 5v23H6V15l3-5z" fill="var(--c)" opacity=".9"/><rect x="7" y="22" width="10" height="9" rx="1" fill="var(--card)" opacity=".85"/></svg></div>' +
          '<div class="ca-ci"><b>' + esc(titolo(v)) + '</b><small>' + esc(sub(v) || v.formato) + '</small>' +
          '<div class="ca-tags">' + (v.prezzo != null ? '<span>' + K.eur(v.prezzo) + '</span>' : '') + (v.al_calice ? '<span class="cal">' + IC.glass.replace(/width="22" height="22"/, 'width="12" height="12"') + (v.prezzo_calice != null ? K.eur(v.prezzo_calice) : 'calice') + (v.calici_aperti ? ' · ' + v.calici_aperti + ' nel collo' : '') + '</span>' : '') + (!v.in_carta ? '<span class="off">fuori carta</span>' : '') + (v.posizione ? '<span>' + esc(v.posizione) + '</span>' : '') + '</div>' +
          (pct ? '<i class="ca-open" style="--p:' + pct + '%"></i>' : '') + '</div>' +
          '<div class="ca-q"><b>' + v.bottiglie + '</b><small>' + (sotto(v) ? 'min ' + v.minimo : 'bt') + '</small></div>' +
          '<div class="ca-act"><button type="button" data-out="' + v.id + '" aria-label="Una bottiglia in meno">' + IC.minus + '</button>' + (can ? '<button type="button" data-in="' + v.id + '" aria-label="Carica">' + IC.plus + '</button>' : '') + '</div></div>';
      }).join('') + '</div>';
    });
    if (!S.vini.length) html += K.empty(IC.bottle, 'Cantina vuota', can ? 'Aggiungi le etichette una per una o incolla la lista dei vini. Dalla home › Locale puoi caricare la sala demo con una cantina di prova.' : 'Il sommelier la compilerà presto.');
    else if (!l.length) html += '<p class="hint c">Nessun vino con questi filtri.</p>';
    el.innerHTML = html;
    q(el, '#cQ').oninput = function () { S.q = this.value; var p = this.selectionStart; K.view(); var x = K.$('cQ'); if (x) { x.focus(); x.setSelectionRange(p, p); } };
    qa(el, '[data-f]').forEach(function (b) { b.onclick = function () { S.f = S.f === b.dataset.f && b.dataset.f ? '' : b.dataset.f; K.view(); }; });
    qa(el, '[data-v]').forEach(function (c) { c.onclick = function (e) { if (e.target.closest('button')) return; vinoSheet(vino(c.dataset.v)); }; });
    qa(el, '[data-out]').forEach(function (b) { b.onclick = function () { uscita(vino(b.dataset.out)); }; });
    qa(el, '[data-in]').forEach(function (b) { b.onclick = function () { carico(vino(b.dataset.in)); }; });
    if (K.$('vAdd')) K.$('vAdd').onclick = function () { formSheet(null); };
    if (K.$('vImp')) K.$('vImp').onclick = importSheet;
  }
  function muovi(v, tipo, bt, cal, nota, msg) {
    K.vib(10);
    return K.rpc('ca_muovi', { p_vino: v.id, p_tipo: tipo, p_bottiglie: bt || 0, p_calici: cal || 0, p_nota: nota || null }).then(function (nv) {
      Object.assign(v, nv); K.closeSheet(); K.view(); K.toast(msg || MOV[tipo]); return K.reload();
    }).catch(K.fail);
  }
  // una bottiglia esce: venduta fuori dal Servizio, rotta o omaggiata; oppure calici dalla bottiglia aperta
  function uscita(v) {
    var d = { tipo: 'vendita' };
    K.sheet('<small class="sp-k">Esce dalla cantina</small><h3 class="fd sp-h">' + esc(titolo(v)) + '</h3><p class="hint">' + v.bottiglie + ' bottiglie' + (v.calici_aperti ? ' · ' + v.calici_aperti + ' calici nella bottiglia aperta' : '') + '. Le vendite dal Servizio si scaricano da sole.</p>' +
      K.seg('uT', 'vendita', [['vendita', 'Venduta'], ['calice', 'Calici'], ['rottura', 'Rotta'], ['omaggio', 'Omaggio']]) +
      '<label class="fld"><span id="uL">Bottiglie</span>' + K.stepper('uQ', 1, 1, 99) + '</label>' + K.fld('Nota', '<input id="uN" maxlength="120" placeholder="Facoltativa">') +
      '<button class="btn pri wide" id="uOk">Registra</button>',
    function (sh) {
      K.bindStepper(sh, 'uQ');
      K.bindSeg(sh, 'uT', function (v2) { d.tipo = v2; q(sh, '#uL').textContent = v2 === 'calice' ? 'Calici' : 'Bottiglie'; });
      q(sh, '#uOk').onclick = function () { var n = K.stpVal(sh, 'uQ'); this.disabled = true; muovi(v, d.tipo, d.tipo === 'calice' ? 0 : n, d.tipo === 'calice' ? n : 0, q(sh, '#uN').value, MOV[d.tipo] + ' · ' + titolo(v)); };
    });
  }
  function carico(v) {
    K.sheet('<small class="sp-k">Carico</small><h3 class="fd sp-h">' + esc(titolo(v)) + '</h3>' +
      '<div class="grid2"><label class="fld"><span>Bottiglie arrivate</span>' + K.stepper('kQ', 6, 1, 999) + '</label>' + K.fld('Costo a bottiglia', '<input id="kC" inputmode="decimal" value="' + (v.costo != null ? String(v.costo).replace('.', ',') : '') + '" placeholder="€">') + '</div>' +
      K.fld('Fornitore o documento', '<input id="kN" maxlength="120" placeholder="Es. DDT 112 — Enoteca Rossi">') + '<button class="btn pri wide" id="kOk">' + IC.plus + 'Carica</button>',
    function (sh) {
      K.bindStepper(sh, 'kQ');
      q(sh, '#kOk').onclick = function () {
        var c = K.num(q(sh, '#kC').value), n = K.stpVal(sh, 'kQ'); this.disabled = true;
        (c != null && c !== +v.costo ? K.patch('ca_vini', v.id, { costo: c }) : Promise.resolve()).then(function () { return muovi(v, 'carico', n, 0, q(sh, '#kN').value, '+' + n + ' ' + titolo(v)); }).catch(K.fail);
      };
    });
  }
  function vinoSheet(v) {
    var mv = S.mov.filter(function (m) { return m.vino_id === v.id; }).slice(0, 12), can = K.can('edit');
    K.sheet('<small class="sp-k">' + esc((TIPI.filter(function (t) { return t[0] === v.tipologia; })[0] || [])[1] || '') + (v.posizione ? ' · ' + esc(v.posizione) : '') + '</small><h3 class="fd sp-h">' + esc(titolo(v)) + '</h3><p class="hint">' + esc(sub(v)) + ' · ' + esc(v.formato) + '</p>' +
      '<div class="sp-facts"><span><b>' + v.bottiglie + '</b> bottiglie</span>' + (v.calici_aperti ? '<span><b>' + v.calici_aperti + '</b> calici aperti</span>' : '') + (v.costo != null ? '<span>costo <b>' + K.eur(v.costo) + '</b></span>' : '') + (v.prezzo != null ? '<span>carta <b>' + K.eur(v.prezzo) + '</b></span>' : '') + (v.costo && v.prezzo ? '<span>×' + (v.prezzo / v.costo).toFixed(1).replace('.', ',') + '</span>' : '') + '</div>' +
      '<div class="sp-ft"><button class="btn" id="vOut">' + IC.minus + 'Esce</button>' + (can ? '<button class="btn pri" id="vIn">' + IC.plus + 'Carico</button>' : '') + '</div>' +
      (can ? '<div class="sp-menu" style="margin-top:12px"><button type="button" id="vEd">' + IC.edit + '<span><b>Modifica l’etichetta</b><small>prezzi, calice, carta, posizione</small></span></button><button type="button" id="vInv">' + IC.list + '<span><b>Inventario</b><small>scrivi quante ce ne sono davvero</small></span></button></div>' : '') +
      (mv.length ? '<h4 class="h3">Ultimi movimenti</h4><div class="panel sp-carta">' + mv.map(movRow).join('') + '</div>' : '') +
      (v.note ? '<p class="sp-note" style="margin-top:12px">' + esc(v.note) + '</p>' : ''),
    function (sh) {
      q(sh, '#vOut').onclick = function () { uscita(v); };
      if (q(sh, '#vIn')) q(sh, '#vIn').onclick = function () { carico(v); };
      if (q(sh, '#vEd')) q(sh, '#vEd').onclick = function () { formSheet(v); };
      if (q(sh, '#vInv')) q(sh, '#vInv').onclick = function () {
        K.sheet('<small class="sp-k">Inventario</small><h3 class="fd sp-h">' + esc(titolo(v)) + '</h3><div class="grid2"><label class="fld"><span>Bottiglie chiuse</span>' + K.stepper('iB', v.bottiglie, 0, 9999) + '</label><label class="fld"><span>Calici nella aperta</span>' + K.stepper('iC', v.calici_aperti, 0, v.calici_bottiglia) + '</label></div><button class="btn pri wide" id="iOk">Salva il conto</button>',
          function (s2) { K.bindStepper(s2, 'iB'); K.bindStepper(s2, 'iC'); q(s2, '#iOk').onclick = function () { muovi(v, 'inventario', K.stpVal(s2, 'iB'), K.stpVal(s2, 'iC'), 'Inventario', 'Inventario salvato'); }; });
      };
    }, { tall: mv.length > 3 });
  }
  function movRow(m) {
    var v = vino(m.vino_id), d = m.bottiglie ? (m.bottiglie > 0 ? '+' : '') + m.bottiglie + ' bt' : '', c = m.calici ? (m.calici > 0 ? '+' : '') + m.calici + ' cal' : '';
    return '<div class="sp-ci2 ca-m t-' + m.tipo + '"><span class="sp-n"><b>' + MOV[m.tipo] + (S.tab === 'movimenti' && v ? ' · ' + esc(titolo(v)) : '') + '</b><small>' + esc(K.dayShort(K.day(new Date(m.at)))) + ' ' + K.hhmm(m.at) + (m.nota ? ' · ' + esc(m.nota) : '') + '</small></span><span class="sp-p">' + [d, c].filter(Boolean).join(' ') + '</span></div>';
  }
  function formSheet(v) {
    var d = v ? Object.assign({}, v) : { tipologia: S.f && S.f.length > 5 && S.f !== 'calice' ? S.f : 'rosso', formato: '0,75 l', calici_bottiglia: 6, in_carta: true, al_calice: false, bottiglie: 0 };
    function nf(k) { return d[k] != null ? String(d[k]).replace('.', ',') : ''; }
    K.sheet('<small class="sp-k">' + (v ? 'Etichetta' : 'Nuova etichetta') + '</small><h3 class="fd sp-h">' + (v ? esc(titolo(v)) : 'Un vino in più') + '</h3>' +
      K.fld('Nome del vino', '<input id="fN" maxlength="100" value="' + esc(d.nome || '') + '" placeholder="Es. Fiorduva">') +
      '<div class="grid2">' + K.fld('Produttore', '<input id="fP" maxlength="80" value="' + esc(d.produttore || '') + '">') + K.fld('Annata', '<input id="fA" inputmode="numeric" maxlength="4" value="' + esc(d.annata || '') + '" placeholder="s.a.">') + '</div>' +
      '<div class="grid2">' + K.fld('Denominazione', '<input id="fD" maxlength="80" value="' + esc(d.denominazione || '') + '" placeholder="DOC, DOCG…">') + K.fld('Regione', '<input id="fR" maxlength="40" value="' + esc(d.regione || '') + '">') + '</div>' +
      '<label class="fld"><span>Tipologia</span></label>' + K.seg('fT', d.tipologia, TIPI.slice(0, 5)) +
      '<div class="grid2">' + K.fld('Formato', '<input id="fF" maxlength="20" value="' + esc(d.formato) + '">') + K.fld('Posizione', '<input id="fPo" maxlength="40" value="' + esc(d.posizione || '') + '" placeholder="Cella B2, frigo calici…">') + '</div>' +
      (!v ? '<label class="fld"><span>Bottiglie in cantina adesso</span>' + K.stepper('fB', 6, 0, 9999) + '</label>' : '') +
      '<div class="grid2">' + K.fld('Costo', '<input id="fC" inputmode="decimal" value="' + nf('costo') + '" placeholder="€">') + K.fld('Prezzo in carta', '<input id="fPr" inputmode="decimal" value="' + nf('prezzo') + '" placeholder="€">') + '</div>' +
      '<div class="grid2">' + K.fld('Scorta minima', '<input id="fM" inputmode="numeric" value="' + nf('minimo') + '" placeholder="bottiglie">') + '<label class="sp-chk" style="align-self:end"><input type="checkbox" id="fIc"' + (d.in_carta ? ' checked' : '') + '> In carta</label></div>' +
      '<label class="sp-chk"><input type="checkbox" id="fAc"' + (d.al_calice ? ' checked' : '') + '> Anche al calice</label>' +
      '<div class="grid2" id="fCal"' + (d.al_calice ? '' : ' hidden') + '>' + K.fld('Prezzo al calice', '<input id="fPc" inputmode="decimal" value="' + nf('prezzo_calice') + '" placeholder="€">') + K.fld('Calici a bottiglia', '<input id="fCb" inputmode="numeric" value="' + nf('calici_bottiglia') + '">') + '</div>' +
      K.fld('Note di degustazione', '<input id="fNo" maxlength="200" value="' + esc(d.note || '') + '">') +
      '<div class="row sp-acts"><button class="btn pri" id="fOk">' + (v ? 'Salva' : 'Aggiungi in cantina') + '</button>' + (v ? '<button class="btn danger" id="fDel">' + IC.trash + 'Elimina</button>' : '') + '</div>',
    function (sh) {
      K.bindSeg(sh, 'fT', function (x) { d.tipologia = x; });
      if (!v) K.bindStepper(sh, 'fB');
      q(sh, '#fAc').onchange = function () { q(sh, '#fCal').hidden = !this.checked; };
      q(sh, '#fOk').onclick = function () {
        var body = { nome: q(sh, '#fN').value.trim(), produttore: q(sh, '#fP').value.trim() || null, annata: parseInt(q(sh, '#fA').value, 10) || null, denominazione: q(sh, '#fD').value.trim() || null, regione: q(sh, '#fR').value.trim() || null,
          tipologia: d.tipologia, formato: q(sh, '#fF').value.trim() || '0,75 l', posizione: q(sh, '#fPo').value.trim() || null, costo: K.num(q(sh, '#fC').value), prezzo: K.num(q(sh, '#fPr').value), minimo: parseInt(q(sh, '#fM').value, 10),
          in_carta: q(sh, '#fIc').checked, al_calice: q(sh, '#fAc').checked, prezzo_calice: K.num(q(sh, '#fPc').value), calici_bottiglia: parseInt(q(sh, '#fCb').value, 10) || 6, note: q(sh, '#fNo').value.trim() || null };
        if (isNaN(body.minimo)) body.minimo = null;
        if (!body.nome) { q(sh, '#fN').focus(); return; }
        this.disabled = true;
        var p;
        if (v) p = K.rawRest('ca_vini?id=eq.' + v.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: body });
        else { body.id = K.uuid(); body.owner_id = S.ws; var b0 = K.stpVal(sh, 'fB'); p = K.rawRest('ca_vini', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: body }).then(function () { if (b0 > 0) return K.rpc('ca_muovi', { p_vino: body.id, p_tipo: 'carico', p_bottiglie: b0, p_nota: 'Prima giacenza' }); }); }
        p.then(function () { return K.rpc('ca_sync_carta', { p_owner: S.ws }).catch(function () {}); })
          .then(function () { K.closeSheet(); K.toast(v ? 'Etichetta salvata' : body.nome + ' in cantina'); return K.reload(); })
          .catch(function (e) { K.fail(e); var b = q(sh, '#fOk'); if (b) b.disabled = false; });
      };
      if (q(sh, '#fDel')) q(sh, '#fDel').onclick = function () {
        if (!confirm('Eliminare ' + titolo(v) + ' e i suoi movimenti? Esce anche dalla carta del Servizio.')) return;
        K.rawRest('ca_vini?id=eq.' + v.id, { method: 'DELETE' }).then(function () { K.closeSheet(); return K.reload(); }).catch(K.fail);
      };
    }, { tall: true });
  }
  // «Fiorduva, Marisa Cuomo 2022 - 140» per riga; «Rossi:» come titolo di tipologia; «12 bt» per le bottiglie
  function parseLista(txt) {
    var tipo = 'rosso', out = [], map = { bollicine: 'bollicine', spumanti: 'bollicine', champagne: 'bollicine', bianchi: 'bianco', bianco: 'bianco', rosati: 'rosato', rosato: 'rosato', rossi: 'rosso', rosso: 'rosso', dolci: 'dolce', passiti: 'dolce', dolce: 'dolce' };
    txt.split(/\n+/).forEach(function (l) {
      l = l.trim(); if (!l) return;
      var h = l.toLowerCase().replace(/[#:]/g, '').trim(); if (map[h] || map[h.replace(/^vini\s+/, '')]) { tipo = map[h] || map[h.replace(/^vini\s+/, '')]; return; }
      var bt = null, mb = l.match(/(\d+)\s*(bt|bott\w*)\b/i); if (mb) { bt = +mb[1]; l = l.replace(mb[0], ''); }
      var m = l.match(/^(.*?)[\s.·…\-–—:]*(?:€\s*)?(\d+(?:[.,]\d{1,2})?)\s*(?:€|eur[o]?)?\s*$/i), testo = (m ? m[1] : l).replace(/[\s.·…\-–—:,]+$/, '').trim();
      if (!testo) return;
      var an = testo.match(/\b(19|20)\d{2}\b/), annata = an ? +an[0] : null; if (an) testo = testo.replace(an[0], '').replace(/\s{2,}/g, ' ').replace(/[\s,]+$/, '').trim();
      var parti = testo.split(/\s*[,–—]\s*|\s+-\s+/);
      out.push({ nome: parti[0].slice(0, 100), produttore: parti[1] || null, annata: annata, tipologia: tipo, prezzo: m ? K.num(m[2]) : null, bottiglie: bt });
    });
    return out;
  }
  function importSheet() {
    K.sheet('<small class="sp-k">Cantina</small><h3 class="fd sp-h">Incolla la lista dei vini</h3><p class="hint">Una tipologia come titolo («Bianchi:»), poi un vino per riga: nome, produttore, annata, prezzo in carta in fondo. «12 bt» per le bottiglie.</p>' +
      '<label class="fld"><textarea id="iT" rows="9" placeholder="Bianchi:&#10;Fiorduva, Marisa Cuomo 2022 — 140 — 4 bt&#10;Fiano di Avellino, Picariello 2022 52&#10;Rossi:&#10;Taurasi Radici, Mastroberardino 2016 € 98"></textarea></label><div id="iP"></div><button class="btn pri wide" id="iOk" disabled>Aggiungi in cantina</button>',
    function (sh) {
      var rows = [];
      q(sh, '#iT').oninput = function () {
        rows = parseLista(this.value);
        q(sh, '#iP').innerHTML = rows.length ? '<div class="panel sp-carta">' + rows.map(function (r) { return '<div class="sp-ci2"><span class="sp-n"><b>' + esc(r.nome + (r.annata ? ' ' + r.annata : '')) + '</b><small>' + esc([r.produttore, (TIPI.filter(function (t) { return t[0] === r.tipologia; })[0] || [])[1], r.bottiglie != null ? r.bottiglie + ' bt' : ''].filter(Boolean).join(' · ')) + '</small></span><span class="sp-p">' + (r.prezzo != null ? K.eur(r.prezzo) : '—') + '</span></div>'; }).join('') + '</div>' : '';
        var b = q(sh, '#iOk'); b.disabled = !rows.length; b.textContent = rows.length ? 'Aggiungi ' + rows.length + (rows.length === 1 ? ' vino' : ' vini') : 'Aggiungi in cantina';
      };
      q(sh, '#iOk').onclick = function () {
        this.disabled = true;
        var body = rows.map(function (r) { return { id: K.uuid(), owner_id: S.ws, nome: r.nome, produttore: r.produttore, annata: r.annata, tipologia: r.tipologia, prezzo: r.prezzo, in_carta: true }; });
        K.rawRest('ca_vini', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: body })
          .then(function () { return Promise.all(rows.map(function (r, i) { return r.bottiglie ? K.rpc('ca_muovi', { p_vino: body[i].id, p_tipo: 'carico', p_bottiglie: r.bottiglie, p_nota: 'Prima giacenza' }) : null; })); })
          .then(function () { return K.rpc('ca_sync_carta', { p_owner: S.ws }).catch(function () {}); })
          .then(function () { K.closeSheet(); K.toast(rows.length + ' vini in cantina'); return K.reload(); }).catch(function (e) { K.fail(e); q(sh, '#iOk').disabled = false; });
      };
    });
  }

  /* ══════════════ CARTA DEI VINI ══════════════ */
  function viewCarta(el) {
    var l = S.vini.filter(function (v) { return v.in_carta || v.al_calice; });
    var html = '<div class="row" style="margin:0 0 14px">' + (K.can('edit') ? '<button class="btn pri" id="sync">' + IC.sync + 'Aggiorna nel Servizio</button>' : '') + '<button class="btn" id="stampa">' + IC.print + 'Stampa</button></div>' +
      '<p class="lead">Così la vede l’ospite. Le bottiglie finite spariscono dalla carta del Servizio da sole e tornano col carico.</p>';
    var cal = l.filter(function (v) { return v.al_calice && v.prezzo_calice != null; });
    html += '<article class="ca-carta" id="carta"><header><small>' + esc(S.kname) + '</small><h2>Carta dei vini</h2></header>';
    if (cal.length) html += '<section><h3>Al calice</h3>' + cal.map(function (v) { return riga(v, v.prezzo_calice, v.bottiglie <= 0 && !v.calici_aperti); }).join('') + '</section>';
    TIPI.forEach(function (t) {
      var g = l.filter(function (v) { return v.in_carta && v.tipologia === t[0]; }); if (!g.length) return;
      var reg = {}; g.forEach(function (v) { (reg[v.regione || 'Altre regioni'] = reg[v.regione || 'Altre regioni'] || []).push(v); });
      html += '<section><h3>' + t[1] + '</h3>' + Object.keys(reg).sort().map(function (r) { return (Object.keys(reg).length > 1 ? '<h4>' + esc(r) + '</h4>' : '') + reg[r].map(function (v) { return riga(v, v.prezzo, v.bottiglie <= 0); }).join(''); }).join('') + '</section>';
    });
    html += '</article>';
    if (!l.length) html = K.empty(IC.glass, 'Carta vuota', 'I vini segnati «in carta» o «al calice» compaiono qui.');
    el.innerHTML = html;
    if (K.$('sync')) K.$('sync').onclick = function () { K.rpc('ca_sync_carta', { p_owner: S.ws }).then(function (n) { K.toast(n + ' voci aggiornate nella carta del Servizio'); }).catch(K.fail); };
    if (K.$('stampa')) K.$('stampa').onclick = function () { document.body.classList.add('ca-print'); window.print(); setTimeout(function () { document.body.classList.remove('ca-print'); }, 500); };
  }
  function riga(v, prezzo, finito) {
    return '<div class="ca-r' + (finito ? ' fin' : '') + '"><div><b>' + esc(v.nome) + (v.annata ? ' <span>' + v.annata + '</span>' : '') + '</b><small>' + esc([v.produttore, v.denominazione].filter(Boolean).join(' · ')) + '</small></div><i></i><em>' + (prezzo != null ? K.eur(prezzo).replace('€ ', '') : '') + '</em></div>';
  }

  /* ══════════════ MOVIMENTI ══════════════ */
  function viewMov(el) {
    var gg = {}; S.mov.forEach(function (m) { var k = K.day(new Date(m.at)); (gg[k] = gg[k] || []).push(m); });
    var keys = Object.keys(gg).sort().reverse();
    var ven = S.mov.filter(function (m) { return m.tipo === 'vendita' || m.tipo === 'calice'; }), car = S.mov.filter(function (m) { return m.tipo === 'carico'; });
    var html = '<div class="sp-facts"><span><b>' + -ven.reduce(function (a, m) { return a + m.bottiglie; }, 0) + '</b> bottiglie uscite</span><span><b>' + car.reduce(function (a, m) { return a + m.bottiglie; }, 0) + '</b> caricate</span><span>ultimi 60 giorni</span></div>';
    html += keys.map(function (k) { return '<h3 class="h3">' + esc(K.dayLong(k)) + '<small>' + gg[k].length + '</small></h3><div class="panel sp-carta">' + gg[k].map(movRow).join('') + '</div>'; }).join('') || K.empty(IC.list, 'Nessun movimento', 'Carichi, vendite dal Servizio, calici e rotture compaiono qui.');
    el.innerHTML = html;
  }

  K.badges = function () { K.badge('cantina', S.vini.filter(sotto).length, true); };
  K.start({
    load: load, realtime: ['ca_vini', 'ca_movimenti'],
    snapshot: function () { return { vini: S.vini, mov: S.mov }; },
    restore: function (c) { if (c) { S.vini = c.vini || []; S.mov = c.mov || []; } },
    hasData: function () { return S.vini.length; },
    views: { cantina: viewCantina, carta: viewCarta, movimenti: viewMov }
  });
})();
