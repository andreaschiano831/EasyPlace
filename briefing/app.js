/* ═══════════════════════════════════════════════════════════════════
   SALA PRO — modulo BRIEFING E MISE EN PLACE
   Briefing    il servizio in una pagina: coperti, VIP, allergie e occasioni dalle Prenotazioni,
               fuori carta, esauriti (spariscono dalla carta del Servizio), note per sala e cucina, chi l'ha letto
   Checklist   apertura, chiusura e settimanale: chi ha spuntato cosa e quando
   Dotazione   posate, tovagliato, cristalli e porcellane: conta veloce e sotto scorta
   Database: briefing/supabase/schema.sql (br_oggi, br_salva, br_letto, br_base).
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var I = function (d) { return '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
  var K = SPKit({ mod: 'briefing', prefix: 'br_', cache: true, tabs: ['briefing', 'checklist', 'dotazione'], titles: { briefing: 'Briefing', checklist: 'Checklist', dotazione: 'Dotazione' },
    icons: { tab_briefing: I('<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>'), tab_checklist: I('<path d="M9 4h6v3H9z"/><path d="M7 5.5H5.5v15h13v-15H17"/><path d="M8.5 12l2 2 4-4"/><path d="M8.5 17h7"/>'), tab_dotazione: I('<path d="M7 3v8a2 2 0 0 0 2 2v8M5 3v5M9 3v5"/><path d="M17 21V3c-2 1-3 3.5-3 7h3"/>') } });
  if (K.dead) return;
  var S = K.S, esc = K.esc, IC = K.IC, q = K.q, qa = K.qa;
  S.giorno = K.day(); S.serv = K.serviceNow(); S.mom = new Date().getHours() >= 22 || new Date().getHours() < 5 ? 'chiusura' : 'apertura'; S.d = {};
  function load() { return K.rpc('br_oggi', { p_owner: S.ws, p_giorno: S.giorno, p_servizio: S.serv }).then(function (d) { S.d = d || {}; }); }
  function persona(uid) { return (S.d.persone || []).filter(function (p) { return p.user_id === uid; })[0]; }
  function nome(uid) { var p = persona(uid); return p ? String(p.name).split(' ')[0] : (uid === S.uid ? S.myName : '—'); }

  /* ══════════════ BRIEFING ══════════════ */
  function viewBriefing(el) {
    var b = S.d.briefing, pr = S.d.prenotazioni, carta = S.d.carta || [], lead = K.can('lead');
    var es = b ? b.esauriti || [] : [];
    var html = '<div class="br-top"><div class="chips">' + [[K.day(), 'Oggi'], [K.addDays(K.day(), 1), 'Domani']].map(function (g) { return '<button type="button" class="chip' + (S.giorno === g[0] ? ' on' : '') + '" data-g="' + g[0] + '">' + g[1] + '</button>'; }).join('') + '</div>' + K.seg('bS', S.serv, [['pranzo', 'Pranzo'], ['cena', 'Cena']]) + '</div>';
    // dalle prenotazioni
    if (pr) {
      var cop = pr.reduce(function (a, p) { return a + p.coperti; }, 0), vip = pr.filter(function (p) { return p.tipo === 'vip'; }), al = pr.filter(function (p) { return (p.allergie || []).length; }), occ = pr.filter(function (p) { return p.occasione; });
      html += '<section class="sp-hero br-hero"><div class="sp-hero-t"><small>' + esc(K.dayLong(S.giorno)) + ' · ' + (S.serv === 'pranzo' ? 'pranzo' : 'cena') + '</small><h2 class="fd">' + (cop ? cop + ' coperti, ' + pr.length + ' tavoli' : 'Nessuna prenotazione') + '</h2>' +
        '<p>' + (pr.length ? 'Primo arrivo alle ' + String(pr[0].ora).slice(0, 5) + ', ultimo alle ' + String(pr[pr.length - 1].ora).slice(0, 5) : 'Il servizio si riempirà con i walk-in') + '</p></div>' +
        '<div class="sp-kpi"><div><b>' + vip.length + '</b><span>VIP</span></div><div><b>' + al.length + '</b><span>tavoli con allergie</span></div><div><b>' + occ.length + '</b><span>occasioni da festeggiare</span></div></div></section>';
      if (vip.length || al.length || occ.length) html += '<div class="br-blocks">' +
        (al.length ? '<div class="br-b bad"><h4>' + IC.warn + 'Allergie</h4>' + al.map(function (p) { return '<p><b>' + esc(p.tavolo || String(p.ora).slice(0, 5)) + '</b> ' + esc(p.nome) + ' — ' + esc(p.allergie.join(', ')) + '</p>'; }).join('') + '</div>' : '') +
        (vip.length ? '<div class="br-b vip"><h4>' + IC.star + 'VIP e abituali</h4>' + vip.map(function (p) { return '<p><b>' + esc(p.tavolo || String(p.ora).slice(0, 5)) + '</b> ' + esc(p.nome) + (p.visite ? ' · ' + p.visite + ' visite' : '') + (p.preferenze ? ' — ' + esc(p.preferenze) : '') + '</p>'; }).join('') + '</div>' : '') +
        (occ.length ? '<div class="br-b"><h4>' + IC.cal + 'Occasioni</h4>' + occ.map(function (p) { return '<p><b>' + esc(p.tavolo || String(p.ora).slice(0, 5)) + '</b> ' + esc(p.nome) + ' — ' + esc(p.occasione) + (p.note ? ': ' + esc(p.note) : '') + '</p>'; }).join('') + '</div>' : '') + '</div>';
    }
    // il briefing scritto
    if (b || lead) {
      html += '<h3 class="h3">Dal maître' + (b ? '<small>' + esc(nome(b.updated_by)) + ' · ' + K.hhmm(b.updated_at) + '</small>' : '') + '</h3>';
      if (lead) {
        html += '<div class="panel br-form">' + K.fld('Fuori carta e piatti del giorno', '<textarea id="fC" rows="2" placeholder="Crudo di ricciola con agrumi — 26 €">' + esc(b ? b.fuori_carta || '' : '') + '</textarea>') +
          K.fld('Per la sala', '<textarea id="fS" rows="3" placeholder="Tavoli, ranghi, cosa proporre, attenzioni particolari">' + esc(b ? b.note_sala || '' : '') + '</textarea>') +
          K.fld('Da passare alla cucina', '<textarea id="fK" rows="2" placeholder="Orari, torte, menu degustazione, uscite speciali">' + esc(b ? b.note_cucina || '' : '') + '</textarea>') +
          K.fld('Obiettivo della serata', '<input id="fO" maxlength="140" value="' + esc(b ? b.obiettivo || '' : '') + '" placeholder="Es. proporre il calice in abbinamento al secondo">') +
          '<label class="fld"><span>Esauriti <small class="hint">(spariscono dalla carta del Servizio)</small></span></label><div class="pills br-es">' + carta.map(function (c) { return '<button type="button" class="pill' + (es.indexOf(c.id) > -1 ? ' on warn' : '') + '" data-es="' + c.id + '">' + esc(c.nome) + '</button>'; }).join('') + (carta.length ? '' : '<span class="hint">La carta del Servizio è vuota.</span>') + '</div>' +
          '<div class="row sp-acts"><button class="btn pri" id="bOk">' + IC.check + 'Salva e condividi</button>' + (b ? '<button class="btn" id="bSh">' + IC.share + 'Invia</button>' : '') + '</div></div>';
      } else if (b) html += briefLettura(b, carta);
      if (b) html += '<p class="hint br-letto">' + IC.check + ' Letto da ' + (b.letto_da || []).map(nome).join(', ') + '</p>' + ((b.letto_da || []).indexOf(S.uid) < 0 ? '<button class="btn pri wide" id="bRead">' + IC.check + 'Ho letto</button>' : '');
    } else html += K.empty(IC.list, 'Briefing non ancora scritto', 'Il maître lo pubblica prima del servizio: lo trovi qui.');
    if (!pr && K.modOn('prenotazioni')) html += '<p class="hint">Con il modulo Prenotazioni qui compaiono coperti, VIP e allergie della serata.</p>';
    el.innerHTML = html;
    qa(el, '[data-g]').forEach(function (x) { x.onclick = function () { S.giorno = x.dataset.g; load().then(K.view).catch(K.fail); }; });
    K.bindSeg(el, 'bS', function (v) { S.serv = v; load().then(K.view).catch(K.fail); });
    var sel = es.slice();
    qa(el, '[data-es]').forEach(function (x) { x.onclick = function () { var i = sel.indexOf(x.dataset.es); if (i > -1) sel.splice(i, 1); else sel.push(x.dataset.es); x.classList.toggle('on', i < 0); x.classList.toggle('warn', i < 0); }; });
    if (K.$('bOk')) K.$('bOk').onclick = function () {
      var btn = this; btn.disabled = true;
      var dati = { fuori_carta: q(el, '#fC').value.trim(), note_sala: q(el, '#fS').value.trim(), note_cucina: q(el, '#fK').value.trim(), obiettivo: q(el, '#fO').value.trim(), esauriti: sel };
      K.rpc('br_salva', { p_owner: S.ws, p_giorno: S.giorno, p_servizio: S.serv, p_dati: dati }).then(function () {
        K.vib(12); K.toast('Briefing pubblicato' + (sel.length ? ' · ' + sel.length + ' esauriti tolti dalla carta' : ''), false, { label: 'Invia', fn: condividi });
        return load().then(K.view);
      }).catch(function (e) { K.fail(e); btn.disabled = false; });
    };
    if (K.$('bSh')) K.$('bSh').onclick = condividi;
    if (K.$('bRead')) K.$('bRead').onclick = function () { K.rpc('br_letto', { p_owner: S.ws, p_giorno: S.giorno, p_servizio: S.serv }).then(function () { K.toast('Segnato come letto'); return load().then(K.view); }).catch(K.fail); };
  }
  function briefLettura(b, carta) {
    var es = carta.filter(function (c) { return (b.esauriti || []).indexOf(c.id) > -1; });
    return '<div class="panel br-read">' + (b.obiettivo ? '<p class="br-ob">' + esc(b.obiettivo) + '</p>' : '') +
      (b.fuori_carta ? '<h4>Fuori carta</h4><p>' + esc(b.fuori_carta).replace(/\n/g, '<br>') + '</p>' : '') +
      (b.note_sala ? '<h4>Per la sala</h4><p>' + esc(b.note_sala).replace(/\n/g, '<br>') + '</p>' : '') +
      (b.note_cucina ? '<h4>Con la cucina</h4><p>' + esc(b.note_cucina).replace(/\n/g, '<br>') + '</p>' : '') +
      (es.length ? '<h4>Esauriti</h4><p class="bad">' + es.map(function (c) { return esc(c.nome); }).join(', ') + '</p>' : '') + '</div>';
  }
  // il briefing come testo, da mandare nel gruppo della brigata o alla cucina
  function condividi() {
    var b = S.d.briefing; if (!b) return;
    var pr = S.d.prenotazioni || [], es = (S.d.carta || []).filter(function (c) { return (b.esauriti || []).indexOf(c.id) > -1; });
    var t = 'BRIEFING · ' + K.dayLong(S.giorno) + ' · ' + S.serv + '\n';
    if (pr.length) t += pr.reduce(function (a, p) { return a + p.coperti; }, 0) + ' coperti, ' + pr.length + ' tavoli\n';
    var al = pr.filter(function (p) { return (p.allergie || []).length; }); if (al.length) t += '\n⚠ ALLERGIE\n' + al.map(function (p) { return '· ' + (p.tavolo || String(p.ora).slice(0, 5)) + ' ' + p.nome + ': ' + p.allergie.join(', '); }).join('\n') + '\n';
    if (b.obiettivo) t += '\nObiettivo: ' + b.obiettivo + '\n';
    if (b.fuori_carta) t += '\nFuori carta: ' + b.fuori_carta + '\n';
    if (es.length) t += '\nEsauriti: ' + es.map(function (c) { return c.nome; }).join(', ') + '\n';
    if (b.note_sala) t += '\nSala: ' + b.note_sala + '\n';
    if (b.note_cucina) t += '\nCucina: ' + b.note_cucina + '\n';
    if (navigator.share) { navigator.share({ title: 'Briefing', text: t }).catch(function () {}); return; }
    if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { K.toast('Briefing copiato: incollalo nel gruppo'); }, function () { prompt('Copia il briefing', t); });
    else prompt('Copia il briefing', t);
  }

  /* ══════════════ CHECKLIST ══════════════ */
  function viewChecklist(el) {
    var voci = (S.d.voci || []).filter(function (v) { return v.momento === S.mom; }), fatti = S.d.fatti || [], adm = K.can('admin');
    function fatto(v) { return fatti.filter(function (f) { return f.voce_id === v.id; })[0]; }
    var n = voci.filter(fatto).length, pct = voci.length ? Math.round(n / voci.length * 100) : 0;
    var html = K.seg('mM', S.mom, [['apertura', 'Apertura'], ['chiusura', 'Chiusura'], ['settimanale', 'Settimanale']]);
    if (S.giorno !== K.day()) html += '<div class="notice">Stai guardando ' + esc(K.dayLong(S.giorno)) + '. <button class="btn sm" id="toOggi">Torna a oggi</button></div>';
    html += '<section class="br-prog"><div class="sp-ring" style="--p:' + pct + '"><span>' + n + '<small>/' + voci.length + '</small></span></div><div><b class="fd">' + (pct === 100 ? 'Tutto fatto' : voci.length - n + ' da fare') + '</b><small>' + (pct === 100 ? 'La sala è pronta.' : 'Tocca una voce quando è fatta: resta il tuo nome e l’ora.') + '</small></div></section>';
    html += voci.length ? '<div class="br-list">' + voci.map(function (v) {
      var f = fatto(v);
      return '<button type="button" class="br-c' + (f ? ' on' : '') + '" data-c="' + v.id + '"><i>' + IC.check + '</i><span><b>' + esc(v.voce) + '</b>' + (f ? '<small>' + esc(f.nome || nome(f.fatto_da)) + ' · ' + K.hhmm(f.fatto_il) + '</small>' : '') + '</span></button>';
    }).join('') + '</div>' : K.empty(IC.list, 'Checklist vuota', adm ? 'Parti dalla checklist di base (apertura, chiusura, settimanale) e cambiala come vuoi.' : 'Il maître la preparerà presto.', adm ? '<button class="btn pri" id="base">Usa la checklist di base</button>' : '');
    if (adm && voci.length) html += '<div class="row" style="margin-top:12px"><button class="btn" id="cAdd">' + IC.plus + 'Aggiungi una voce</button><button class="btn ghost" id="cEd">' + IC.edit + 'Modifica</button></div>';
    el.innerHTML = html;
    K.bindSeg(el, 'mM', function (v) { S.mom = v; K.view(); });
    if (K.$('toOggi')) K.$('toOggi').onclick = function () { S.giorno = K.day(); load().then(K.view); };
    qa(el, '[data-c]').forEach(function (x) { x.onclick = function () {
      var v = voci.filter(function (y) { return y.id === x.dataset.c; })[0], f = fatto(v);
      K.vib(f ? 6 : 12);
      if (f) { S.d.fatti = fatti.filter(function (y) { return y !== f; }); K.view(); K.rest('br_check_fatti?id=eq.' + f.id, { method: 'DELETE' }).then(K.reload).catch(K.fail); return; }
      var nf = { id: K.uuid(), owner_id: S.ws, voce_id: v.id, giorno: S.giorno, fatto_da: S.uid, nome: S.myName, fatto_il: new Date().toISOString() };
      S.d.fatti = fatti.concat([nf]); K.view();
      K.post('br_check_fatti', nf).then(function () { if (S.d.fatti.filter(function (y) { return voci.some(function (z) { return z.id === y.voce_id; }); }).length === voci.length) K.toast('Checklist completata'); }).catch(function (e) { K.fail(e); K.reload(); });
    }; });
    if (K.$('base')) K.$('base').onclick = function () { K.rpc('br_base', { p_owner: S.ws }).then(function () { K.toast('Checklist e dotazione di base pronte'); return load().then(K.view); }).catch(K.fail); };
    if (K.$('cAdd')) K.$('cAdd').onclick = function () {
      var t = prompt('Nuova voce per la checklist di ' + S.mom); if (!t || !t.trim()) return;
      K.post('br_check_voci', { id: K.uuid(), owner_id: S.ws, momento: S.mom, voce: t.trim().slice(0, 120), ordine: voci.length + 1 }).then(function () { return load().then(K.view); }).catch(K.fail);
    };
    if (K.$('cEd')) K.$('cEd').onclick = function () {
      K.sheet('<small class="sp-k">Checklist · ' + S.mom + '</small><h3 class="fd sp-h">Modifica le voci</h3><div class="panel sp-carta">' + voci.map(function (v) { return '<div class="sp-ci2"><span class="sp-n"><b>' + esc(v.voce) + '</b></span><button type="button" class="btn sm danger" data-del="' + v.id + '">' + IC.trash + '</button></div>'; }).join('') + '</div>',
        function (sh) { qa(sh, '[data-del]').forEach(function (b2) { b2.onclick = function () { K.rawRest('br_check_voci?id=eq.' + b2.dataset.del, { method: 'DELETE' }).then(function () { b2.closest('.sp-ci2').remove(); return load().then(K.view); }).catch(K.fail); }; }); });
    };
  }

  /* ══════════════ DOTAZIONE ══════════════ */
  function viewDotazione(el) {
    var l = S.d.dotazione || [], adm = K.can('admin'), cats = [];
    l.forEach(function (x) { if (cats.indexOf(x.categoria) < 0) cats.push(x.categoria); });
    var sotto = l.filter(function (x) { return x.minimo != null && x.quantita < x.minimo; });
    var html = sotto.length ? '<div class="sp-alw">' + IC.warn + '<span><b>Sotto scorta:</b> ' + sotto.map(function (x) { return esc(x.nome) + ' (' + x.quantita + '/' + x.minimo + ')'; }).join(', ') + '</span></div>' : (l.length ? '<p class="hint">' + IC.check + ' Tutto sopra la scorta minima.</p>' : '');
    html += cats.map(function (c) {
      return '<h3 class="h3">' + esc(c) + '<small>' + l.filter(function (x) { return x.categoria === c; }).reduce(function (a, x) { return a + x.quantita; }, 0) + ' pz</small></h3><div class="panel sp-carta">' + l.filter(function (x) { return x.categoria === c; }).map(function (x) {
        var low = x.minimo != null && x.quantita < x.minimo;
        return '<div class="sp-ci2 br-d' + (low ? ' low' : '') + '"><span class="sp-n"><b>' + esc(x.nome) + '</b><small>' + (x.minimo != null ? 'minimo ' + x.minimo : '') + (x.contato_il ? ' · contati ' + esc(K.dayShort(K.day(new Date(x.contato_il)))) : '') + '</small></span>' + K.stepper('q' + x.id.replace(/-/g, ''), x.quantita, 0, 99999) + '</div>';
      }).join('') + '</div>';
    }).join('');
    if (!l.length) html += K.empty(IC.box, 'Dotazione vuota', adm ? 'Parti dalla dotazione di base (posate, tovagliato, cristalli, porcellane) e adattala.' : 'Il maître la preparerà presto.', adm ? '<button class="btn pri" id="base">Usa la dotazione di base</button>' : '');
    if (adm && l.length) html += '<button class="btn wide" id="dAdd">' + IC.plus + 'Aggiungi un articolo</button>';
    el.innerHTML = html;
    l.forEach(function (x) {
      var t = null;
      K.bindStepper(el, 'q' + x.id.replace(/-/g, ''), function (v) {
        x.quantita = v; clearTimeout(t);
        t = setTimeout(function () { K.patch('br_dotazione', x.id, { quantita: v, contato_il: new Date().toISOString() }).then(function () { if (x.minimo != null && v < x.minimo) K.toast(x.nome + ' sotto scorta', true); }).catch(K.fail); }, 600);
      });
    });
    if (K.$('base')) K.$('base').onclick = function () { K.rpc('br_base', { p_owner: S.ws }).then(function () { K.toast('Checklist e dotazione di base pronte'); return load().then(K.view); }).catch(K.fail); };
    if (K.$('dAdd')) K.$('dAdd').onclick = function () {
      K.sheet('<small class="sp-k">Dotazione</small><h3 class="fd sp-h">Nuovo articolo</h3>' + K.fld('Nome', '<input id="aN" maxlength="80" placeholder="Es. Calici da degustazione">') +
        '<div class="grid2">' + K.fld('Categoria', '<input id="aC" list="aCl" value="' + esc(cats[0] || 'Posate') + '"><datalist id="aCl">' + ['Posate', 'Tovagliato', 'Cristalli', 'Porcellane', 'Altro'].map(function (c) { return '<option value="' + c + '">'; }).join('') + '</datalist>') + K.fld('Scorta minima', '<input id="aM" inputmode="numeric">') + '</div>' +
        '<label class="fld"><span>Quanti ce ne sono</span>' + K.stepper('aQ', 0, 0, 99999) + '</label><button class="btn pri wide" id="aOk">Aggiungi</button>',
        function (sh) {
          K.bindStepper(sh, 'aQ');
          q(sh, '#aOk').onclick = function () {
            var n = q(sh, '#aN').value.trim(); if (!n) { q(sh, '#aN').focus(); return; }
            var mi = parseInt(q(sh, '#aM').value, 10);
            K.post('br_dotazione', { id: K.uuid(), owner_id: S.ws, nome: n, categoria: q(sh, '#aC').value.trim() || 'Altro', quantita: K.stpVal(sh, 'aQ'), minimo: isNaN(mi) ? null : mi }).then(function () { K.closeSheet(); return load().then(K.view); }).catch(K.fail);
          };
        });
    };
  }

  K.badges = function () {
    var b = S.d.briefing; K.badge('briefing', b && (b.letto_da || []).indexOf(S.uid) < 0 ? 1 : 0, true);
    K.badge('dotazione', (S.d.dotazione || []).filter(function (x) { return x.minimo != null && x.quantita < x.minimo; }).length);
  };
  K.start({
    load: load, realtime: ['br_briefing', 'br_check_fatti', 'br_dotazione'],
    snapshot: function () { return S.giorno === K.day() ? { d: S.d, serv: S.serv } : null; },
    restore: function (c) { if (c && c.d && c.serv === S.serv) S.d = c.d; },
    hasData: function () { return !!(S.d && S.d.voci); },
    views: { briefing: viewBriefing, checklist: viewChecklist, dotazione: viewDotazione }
  });
})();
