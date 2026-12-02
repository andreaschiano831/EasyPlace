/* ═══════════════════════════════════════════════════════════════════
   SALA PRO — modulo BRIEFING E MISE EN PLACE
   Briefing    il servizio in una pagina: coperti, VIP, allergie e occasioni dalle Prenotazioni, arrivi in ordine con
               il rango, la squadra (chi copre quale rango e quanto lavoro ha), piatti del giorno che vanno in carta
               con gli allergeni, vini da proporre dalla Cantina, esauriti, note per sala e cucina, chi l'ha letto e chi no
   Checklist   apertura, chiusura e settimanale: chi ha spuntato cosa e quando, entro che ora e di quale ruolo,
               una nota sulla voce fatta, gli ultimi 7 giorni
   Dotazione   posate, tovagliato, cristalli e porcellane: conta veloce, rotture e perdite con il costo, sotto scorta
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
  var RANGHI = [['Rango 1', '#2A4FA5'], ['Rango 2', '#8B1E2F'], ['Rango 3', '#3D7A4A'], ['Rango 4', '#7A5A1E'], ['Bar', '#8B4A1E'], ['Cantina', '#6A2A4A'], ['Accoglienza', '#555555']];
  var ROLI = { owner: 'Titolare', admin: 'Admin', maitre: 'Maître', sommelier: 'Sommelier', chef_de_rang: 'Chef de rang', demi_chef_de_rang: 'Demi chef', commis: 'Commis', barman: 'Barman', hostess: 'Accoglienza', runner: 'Runner' };
  var AL = ['glutine', 'crostacei', 'uova', 'pesce', 'arachidi', 'soia', 'latte', 'frutta a guscio', 'sedano', 'senape', 'sesamo', 'solfiti', 'lupini', 'molluschi'];
  var I2 = function (d, w) { return '<svg viewBox="0 0 24 24" width="' + (w || 16) + '" height="' + (w || 16) + '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
  var IX = { team: I2('<circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.5a5 5 0 0 1 5 5.5"/>'), dish: I2('<path d="M3 15h18M5 15a7 7 0 0 1 14 0M12 8V6M4 19h16"/>'), wine: I2('<path d="M8 3h8l-.6 5.2a3.4 3.4 0 0 1-6.8 0z"/><path d="M12 11.6V19"/><path d="M8.5 21h7"/>'),
    copy: I2('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>'), clock: I2('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'), crack: I2('<path d="M6 3h12l-2 18H8z"/><path d="M11 3l2 5-3 3 3 4"/>'), note: I2('<path d="M5 4h14v16H5z"/><path d="M9 9h6M9 13h6"/>') };
  function rangoCol(r) { var x = RANGHI.filter(function (p) { return p[0] === r; })[0]; return x ? x[1] : '#777'; }
  function rangoDi(uid) { var r = (S.d.ranghi || []).filter(function (x) { return x.user_id === uid; })[0]; return r ? r.rango : ''; }
  function tavRango(num) { var t = (S.d.tavoli || []).filter(function (x) { return x.num === num; })[0]; return t ? t.rango : ''; }
  function eur0(n) { return n == null || n === '' ? '' : K.eur(+n); }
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
      // 6) gli arrivi in ordine, con tavolo e rango: chi accoglie chi
      if (pr.length) html += '<h3 class="h3">' + IX.clock + 'Arrivi<small>' + pr.length + '</small></h3><div class="br-arr">' + pr.map(function (p) {
        var rg = p.tavolo ? tavRango(p.tavolo) : '';
        return '<div class="br-ar"><b>' + String(p.ora).slice(0, 5) + '</b><span>' + esc(p.nome) + ' <small>' + p.coperti + ' p.' + (p.tavolo ? ' · ' + esc(p.tavolo) : ' · tavolo da dare') + '</small></span>' +
          (p.tipo === 'vip' ? '<i class="vip">VIP</i>' : '') + ((p.allergie || []).length ? '<i class="al" title="' + esc(p.allergie.join(', ')) + '">' + IC.warn + '</i>' : '') + (rg ? '<em style="--rc:' + rangoCol(rg) + '">' + esc(rg) + '</em>' : '') + '</div>';
      }).join('') + '</div>';
    }
    // 1) la squadra della serata: chi copre quale rango, e quanto lavoro ha ogni rango
    html += squadra(pr || []);
    // il briefing scritto
    if (b || lead) {
      html += '<h3 class="h3">Dal maître' + (b ? '<small>' + esc(nome(b.updated_by)) + ' · ' + K.hhmm(b.updated_at) + '</small>' : '') + '</h3>';
      if (lead) {
        var piatti = (b && b.piatti) || [], vini = (b && b.vini) || [];
        S.form = { piatti: piatti.map(function (x) { return Object.assign({ allergeni: [] }, x); }), vini: vini.slice() };
        html += '<div class="panel br-form">' + (S.d.ieri && (!b || !b.updated_at) ? '<button type="button" class="br-copy" id="bCopy">' + IX.copy + '<span><b>Riparti dal servizio precedente</b><small>' + esc(K.dayLong(S.d.ieri.giorno)) + ' · ' + esc(S.d.ieri.servizio) + ': fuori carta, note e obiettivo</small></span></button>' : '') +
          K.fld('Obiettivo della serata', '<input id="fO" maxlength="140" value="' + esc(b ? b.obiettivo || '' : '') + '" placeholder="Es. proporre il calice in abbinamento al secondo">') +
          '<label class="fld"><span>' + IX.dish + ' Piatti del giorno <small class="hint">(vanno nella carta del Servizio, con gli allergeni)</small></span></label><div id="fP"></div>' +
          K.fld('Altro fuori carta', '<textarea id="fC" rows="2" placeholder="Note libere: varianti, prodotti del giorno…">' + esc(b ? b.fuori_carta || '' : '') + '</textarea>') +
          '<label class="fld"><span>' + IX.wine + ' Vini da proporre stasera</span></label><div id="fV"></div>' +
          K.fld('Per la sala', '<textarea id="fS" rows="3" placeholder="Tavoli, ranghi, cosa proporre, attenzioni particolari">' + esc(b ? b.note_sala || '' : '') + '</textarea>') +
          K.fld('Da passare alla cucina', '<textarea id="fK" rows="2" placeholder="Orari, torte, menu degustazione, uscite speciali">' + esc(b ? b.note_cucina || '' : '') + '</textarea>') +
          '<label class="fld"><span>Esauriti <small class="hint">(spariscono dalla carta del Servizio)</small></span></label><div class="pills br-es">' + carta.filter(function (c) { return c.categoria !== 'Fuori carta'; }).map(function (c) { return '<button type="button" class="pill' + (es.indexOf(c.id) > -1 ? ' on warn' : '') + '" data-es="' + c.id + '">' + esc(c.nome) + '</button>'; }).join('') + (carta.length ? '' : '<span class="hint">La carta del Servizio è vuota.</span>') + '</div>' +
          '<div class="row sp-acts"><button class="btn pri" id="bOk">' + IC.check + 'Salva e condividi</button>' + (b ? '<button class="btn" id="bSh">' + IC.share + 'Invia</button>' : '') + '</div></div>';
      } else if (b) html += briefLettura(b, carta);
      if (b) {
        // 5) chi deve ancora leggerlo
        var lett = b.letto_da || [], manca = (S.d.persone || []).filter(function (p) { return lett.indexOf(p.user_id) < 0; });
        html += '<div class="br-lt"><p>' + IC.check + ' Letto da ' + (lett.map(nome).join(', ') || 'nessuno') + '</p>' + (manca.length ? '<p class="bad">Manca: ' + manca.map(function (p) { return esc(String(p.name).split(' ')[0]); }).join(', ') + (lead ? ' <button type="button" class="lnk" id="bRic">ricorda nel gruppo</button>' : '') + '</p>' : '<p class="ok">Tutta la brigata l’ha letto.</p>') + '</div>' +
          (lett.indexOf(S.uid) < 0 ? '<button class="btn pri wide" id="bRead">' + IC.check + 'Ho letto</button>' : '');
      }
    } else html += K.empty(IC.list, 'Briefing non ancora scritto', 'Il maître lo pubblica prima del servizio: lo trovi qui.');
    if (!pr && K.modOn('prenotazioni')) html += '<p class="hint">Con il modulo Prenotazioni qui compaiono coperti, VIP e allergie della serata.</p>';
    el.innerHTML = html;
    qa(el, '[data-g]').forEach(function (x) { x.onclick = function () { S.giorno = x.dataset.g; load().then(K.view).catch(K.fail); }; });
    K.bindSeg(el, 'bS', function (v) { S.serv = v; load().then(K.view).catch(K.fail); });
    bindSquadra(el);
    var sel = es.slice();
    qa(el, '[data-es]').forEach(function (x) { x.onclick = function () { var i = sel.indexOf(x.dataset.es); if (i > -1) sel.splice(i, 1); else sel.push(x.dataset.es); x.classList.toggle('on', i < 0); x.classList.toggle('warn', i < 0); }; });
    if (q(el, '#fP')) { piattiEd(q(el, '#fP')); viniEd(q(el, '#fV')); }
    if (K.$('bCopy')) K.$('bCopy').onclick = function () {
      var y = S.d.ieri; q(el, '#fO').value = y.obiettivo || ''; q(el, '#fC').value = y.fuori_carta || ''; q(el, '#fS').value = y.note_sala || ''; q(el, '#fK').value = y.note_cucina || '';
      S.form.piatti = (y.piatti || []).map(function (x) { var z = Object.assign({ allergeni: [] }, x); delete z.carta_id; return z; }); S.form.vini = (y.vini || []).slice();
      piattiEd(q(el, '#fP')); viniEd(q(el, '#fV')); this.remove(); K.toast('Ripreso dal servizio precedente: controlla e salva');
    };
    if (K.$('bOk')) K.$('bOk').onclick = function () {
      var btn = this; btn.disabled = true;
      var dati = { fuori_carta: q(el, '#fC').value.trim(), note_sala: q(el, '#fS').value.trim(), note_cucina: q(el, '#fK').value.trim(), obiettivo: q(el, '#fO').value.trim(), esauriti: sel,
        piatti: S.form.piatti.filter(function (x) { return String(x.nome || '').trim(); }).map(function (x) { return { nome: String(x.nome).trim(), prezzo: K.num(x.prezzo), portata: +x.portata || 1, allergeni: x.allergeni || [], descrizione: x.descrizione || '', carta_id: x.carta_id || null }; }), vini: S.form.vini };
      K.rpc('br_salva', { p_owner: S.ws, p_giorno: S.giorno, p_servizio: S.serv, p_dati: dati }).then(function () {
        K.vib(12); K.toast('Briefing pubblicato' + (dati.piatti.length ? ' · ' + dati.piatti.length + ' piatti del giorno in carta' : '') + (sel.length ? ' · ' + sel.length + ' esauriti tolti' : ''), false, { label: 'Invia', fn: condividi });
        return load().then(K.view);
      }).catch(function (e) { K.fail(e); btn.disabled = false; });
    };
    if (K.$('bSh')) K.$('bSh').onclick = condividi;
    if (K.$('bRic')) K.$('bRic').onclick = function () { var b2 = S.d.briefing, manca = (S.d.persone || []).filter(function (p) { return (b2.letto_da || []).indexOf(p.user_id) < 0; }); invia('Briefing di ' + (S.serv === 'pranzo' ? 'pranzo' : 'stasera') + ' pubblicato su Sala Pro: ' + manca.map(function (p) { return String(p.name).split(' ')[0]; }).join(', ') + ', leggetelo e toccate «Ho letto». Grazie!'); };
    if (K.$('bRead')) K.$('bRead').onclick = function () { K.rpc('br_letto', { p_owner: S.ws, p_giorno: S.giorno, p_servizio: S.serv }).then(function () { K.toast('Segnato come letto'); return load().then(K.view); }).catch(K.fail); };
  }
  function squadra(pr) {
    var pers = S.d.persone || []; if (!pers.length && !(S.d.tavoli || []).length) return '';
    var adm = K.can('admin'), per = {};
    pr.forEach(function (p) { var rg = p.tavolo ? tavRango(p.tavolo) : ''; if (!rg) return; var x = per[rg] = per[rg] || { t: 0, c: 0, v: 0, a: 0 }; x.t++; x.c += p.coperti; if (p.tipo === 'vip') x.v++; if ((p.allergie || []).length) x.a++; });
    var usati = RANGHI.filter(function (r) { return per[r[0]] || pers.some(function (p) { return rangoDi(p.user_id) === r[0]; }) || (S.d.tavoli || []).some(function (t) { return t.rango === r[0]; }); });
    return '<h3 class="h3">' + IX.team + 'La squadra<small>' + pers.length + '</small></h3><div class="br-sq">' +
      usati.map(function (r) {
        var x = per[r[0]] || { t: 0, c: 0, v: 0, a: 0 }, chi = pers.filter(function (p) { return rangoDi(p.user_id) === r[0]; });
        return '<div class="br-rg" style="--rc:' + r[1] + '"><div class="br-rh"><b>' + esc(r[0]) + '</b><small>' + (x.t ? x.t + (x.t === 1 ? ' tavolo' : ' tavoli') + ' · ' + x.c + ' coperti' + (x.v ? ' · ' + x.v + ' VIP' : '') + (x.a ? ' · ' + x.a + ' allergie' : '') : 'nessuna prenotazione') + '</small></div>' +
          '<p>' + (chi.length ? chi.map(function (p) { return '<span>' + esc(String(p.name).split(' ')[0]) + '</span>'; }).join('') : '<span class="vuoto">scoperto</span>') + '</p></div>';
      }).join('') + '</div>' +
      (adm ? '<details class="br-asg"><summary>Assegna i ranghi</summary>' + pers.map(function (p) { return '<label class="br-pr"><span><b>' + esc(p.name) + '</b><small>' + esc(ROLI[p.role] || p.role || '') + '</small></span><select data-rg="' + p.user_id + '"><option value="">— libero —</option>' + RANGHI.map(function (r) { return '<option' + (rangoDi(p.user_id) === r[0] ? ' selected' : '') + '>' + r[0] + '</option>'; }).join('') + '</select></label>'; }).join('') + '</details>' : '');
  }
  function bindSquadra(el) {
    qa(el, '[data-rg]').forEach(function (s2) {
      s2.onchange = function () {
        var uid = s2.dataset.rg, v = s2.value || null;
        S.d.ranghi = (S.d.ranghi || []).filter(function (x) { return x.user_id !== uid; }).concat(v ? [{ user_id: uid, rango: v }] : []);
        K.rest('sala_ranghi?on_conflict=owner_id,user_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: { owner_id: S.ws, user_id: uid, rango: v, updated_at: new Date().toISOString() } })
          .then(function () { K.view(); K.toast('Rango assegnato'); }).catch(K.fail);
      };
    });
  }
  // 2) i piatti del giorno: nome, prezzo, uscita, allergeni → nella carta del Servizio
  function piattiEd(box) {
    var l = S.form.piatti;
    box.innerHTML = l.map(function (x, i) {
      return '<div class="br-pd"><div class="br-pg"><input data-pk="' + i + '.nome" value="' + esc(x.nome || '') + '" placeholder="Crudo di ricciola con agrumi" aria-label="Piatto"><input data-pk="' + i + '.prezzo" inputmode="decimal" value="' + (x.prezzo != null ? String(x.prezzo).replace('.', ',') : '') + '" placeholder="€" aria-label="Prezzo">' +
        '<select data-pk="' + i + '.portata" aria-label="Uscita">' + [1, 2, 3, 4].map(function (n) { return '<option value="' + n + '"' + (+x.portata === n || (!x.portata && n === 1) ? ' selected' : '') + '>' + n + 'ª</option>'; }).join('') + '</select><button type="button" class="icb" data-pdel="' + i + '" aria-label="Togli">' + IC.trash + '</button></div>' +
        '<input class="br-pdd" data-pk="' + i + '.descrizione" value="' + esc(x.descrizione || '') + '" placeholder="Come raccontarlo (facoltativo)" aria-label="Descrizione">' +
        '<div class="pills br-pal">' + AL.map(function (a) { return '<button type="button" class="pill' + ((x.allergeni || []).indexOf(a) > -1 ? ' on warn' : '') + '" data-pal="' + i + '" data-a="' + a + '">' + a + '</button>'; }).join('') + '</div></div>';
    }).join('') + '<button type="button" class="btn sm" id="pAdd">' + IC.plus + 'Piatto del giorno</button>';
    qa(box, '[data-pk]').forEach(function (inp) { inp.oninput = inp.onchange = function () { var k = inp.dataset.pk.split('.'); l[+k[0]][k[1]] = inp.value; }; });
    qa(box, '[data-pdel]').forEach(function (b) { b.onclick = function () { l.splice(+b.dataset.pdel, 1); piattiEd(box); }; });
    qa(box, '[data-pal]').forEach(function (b) { b.onclick = function () { var x = l[+b.dataset.pal], a = b.dataset.a; x.allergeni = x.allergeni || []; var j = x.allergeni.indexOf(a); if (j > -1) x.allergeni.splice(j, 1); else x.allergeni.push(a); b.classList.toggle('on', j < 0); b.classList.toggle('warn', j < 0); }; });
    q(box, '#pAdd').onclick = function () { l.push({ nome: '', prezzo: null, portata: 1, allergeni: [] }); piattiEd(box); var x = qa(box, '[data-pk$=".nome"]').pop(); if (x) x.focus(); };
  }
  // 3) i vini da proporre: i consigliati (alto margine, fermi da un po') in cima, con il racconto della Cantina
  function viniEd(box) {
    var vv = S.d.vini; if (!vv) { box.innerHTML = '<p class="hint">Con il modulo Cantina qui scegli i vini da proporre.</p>'; return; }
    var now = Date.now(), cons = vv.slice().sort(function (a, b) { var fa = a.ultima ? (now - new Date(a.ultima)) / 864e5 : 120, fb = b.ultima ? (now - new Date(b.ultima)) / 864e5 : 120; return ((+b.margine || 0) + fb * 1.2) - ((+a.margine || 0) + fa * 1.2); }).slice(0, 8);
    box.innerHTML = '<div class="pills br-vi">' + cons.map(function (v) { return '<button type="button" class="pill' + (S.form.vini.indexOf(v.id) > -1 ? ' on' : '') + '" data-vi="' + v.id + '">' + esc(v.nome + (v.annata ? ' ' + v.annata : '')) + (v.al_calice && v.prezzo_calice != null ? ' <small>calice ' + eur0(v.prezzo_calice) + '</small>' : v.prezzo != null ? ' <small>' + eur0(v.prezzo) + '</small>' : '') + '</button>'; }).join('') + '</div>' +
      '<p class="hint">In cima i vini con più margine e quelli fermi da più tempo.</p>';
    qa(box, '[data-vi]').forEach(function (b) { b.onclick = function () { var i = S.form.vini.indexOf(b.dataset.vi); if (i > -1) S.form.vini.splice(i, 1); else if (S.form.vini.length < 3) S.form.vini.push(b.dataset.vi); else { K.toast('Al massimo tre: meglio pochi e raccontati bene'); return; } b.classList.toggle('on', i < 0); }; });
  }
  function briefLettura(b, carta) {
    var es = carta.filter(function (c) { return (b.esauriti || []).indexOf(c.id) > -1; }), vv = (S.d.vini || []).filter(function (v) { return (b.vini || []).indexOf(v.id) > -1; });
    return '<div class="panel br-read">' + (b.obiettivo ? '<p class="br-ob">' + esc(b.obiettivo) + '</p>' : '') +
      ((b.piatti || []).length ? '<h4>Piatti del giorno</h4>' + b.piatti.map(function (x) { return '<div class="br-pl"><b>' + esc(x.nome) + '</b>' + (x.prezzo != null ? '<em>' + eur0(x.prezzo) + '</em>' : '') + (x.descrizione ? '<small>' + esc(x.descrizione) + '</small>' : '') + ((x.allergeni || []).length ? '<small class="bad">' + IC.warn + ' ' + esc(x.allergeni.join(', ')) + '</small>' : '') + '</div>'; }).join('') : '') +
      (b.fuori_carta ? '<h4>Fuori carta</h4><p>' + esc(b.fuori_carta).replace(/\n/g, '<br>') + '</p>' : '') +
      (vv.length ? '<h4>Vini da proporre</h4>' + vv.map(function (v) { return '<div class="br-pl"><b>' + esc(v.nome + (v.annata ? ' ' + v.annata : '')) + '</b>' + (v.al_calice && v.prezzo_calice != null ? '<em>calice ' + eur0(v.prezzo_calice) + '</em>' : v.prezzo != null ? '<em>' + eur0(v.prezzo) + '</em>' : '') + (v.racconto ? '<small class="br-rac">' + esc(v.racconto) + '</small>' : v.produttore ? '<small>' + esc(v.produttore) + '</small>' : '') + '</div>'; }).join('') : '') +
      (b.note_sala ? '<h4>Per la sala</h4><p>' + esc(b.note_sala).replace(/\n/g, '<br>') + '</p>' : '') +
      (b.note_cucina ? '<h4>Con la cucina</h4><p>' + esc(b.note_cucina).replace(/\n/g, '<br>') + '</p>' : '') +
      (es.length ? '<h4>Esauriti</h4><p class="bad">' + es.map(function (c) { return esc(c.nome); }).join(', ') + '</p>' : '') + '</div>';
  }
  function invia(t) {
    if (navigator.share) { navigator.share({ title: 'Briefing', text: t }).catch(function () {}); return; }
    if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { K.toast('Copiato: incollalo nel gruppo'); }, function () { prompt('Copia', t); });
    else prompt('Copia', t);
  }
  // il briefing come testo, da mandare nel gruppo della brigata o alla cucina
  function condividi() {
    var b = S.d.briefing; if (!b) return;
    var pr = S.d.prenotazioni || [], es = (S.d.carta || []).filter(function (c) { return (b.esauriti || []).indexOf(c.id) > -1; }), vv = (S.d.vini || []).filter(function (v) { return (b.vini || []).indexOf(v.id) > -1; });
    var t = 'BRIEFING · ' + K.dayLong(S.giorno) + ' · ' + S.serv + '\n';
    if (pr.length) t += pr.reduce(function (a, p) { return a + p.coperti; }, 0) + ' coperti, ' + pr.length + ' tavoli\n';
    var al = pr.filter(function (p) { return (p.allergie || []).length; }); if (al.length) t += '\n⚠ ALLERGIE\n' + al.map(function (p) { return '· ' + (p.tavolo || String(p.ora).slice(0, 5)) + ' ' + p.nome + ': ' + p.allergie.join(', '); }).join('\n') + '\n';
    if (b.obiettivo) t += '\nObiettivo: ' + b.obiettivo + '\n';
    if ((b.piatti || []).length) t += '\nPiatti del giorno:\n' + b.piatti.map(function (x) { return '· ' + x.nome + (x.prezzo != null ? ' ' + eur0(x.prezzo) : '') + ((x.allergeni || []).length ? ' (' + x.allergeni.join(', ') + ')' : ''); }).join('\n') + '\n';
    if (b.fuori_carta) t += '\nFuori carta: ' + b.fuori_carta + '\n';
    if (vv.length) t += '\nVini da proporre: ' + vv.map(function (v) { return v.nome + (v.annata ? ' ' + v.annata : ''); }).join(', ') + '\n';
    if (es.length) t += '\nEsauriti: ' + es.map(function (c) { return c.nome; }).join(', ') + '\n';
    if (b.note_sala) t += '\nSala: ' + b.note_sala + '\n';
    if (b.note_cucina) t += '\nCucina: ' + b.note_cucina + '\n';
    invia(t);
  }

  /* ══════════════ CHECKLIST ══════════════ */
  function oraM(t) { var x = String(t || '').split(':'); return +x[0] * 60 + (+x[1] || 0); }
  function viewChecklist(el) {
    var tutte = (S.d.voci || []).filter(function (v) { return v.momento === S.mom; }), fatti = S.d.fatti || [], adm = K.can('admin');
    var mie = !!K.lsGet('br_mie'), mioRuolo = S.role;
    var voci = mie ? tutte.filter(function (v) { return !v.ruolo || v.ruolo === mioRuolo; }) : tutte;
    function fatto(v) { return fatti.filter(function (f) { return f.voce_id === v.id; })[0]; }
    var now = new Date(), nm = now.getHours() * 60 + now.getMinutes(), oggi = S.giorno === K.day();
    var n = voci.filter(fatto).length, pct = voci.length ? Math.round(n / voci.length * 100) : 0, tardi = oggi ? voci.filter(function (v) { return v.entro && !fatto(v) && oraM(v.entro) < nm; }).length : 0;
    var html = K.seg('mM', S.mom, [['apertura', 'Apertura'], ['chiusura', 'Chiusura'], ['settimanale', 'Settimanale']]);
    if (S.giorno !== K.day()) html += '<div class="notice">Stai guardando ' + esc(K.dayLong(S.giorno)) + '. <button class="btn sm" id="toOggi">Torna a oggi</button></div>';
    html += '<section class="br-prog"><div class="sp-ring" style="--p:' + pct + '"><span>' + n + '<small>/' + voci.length + '</small></span></div><div><b class="fd">' + (pct === 100 ? 'Tutto fatto' : voci.length - n + ' da fare') + '</b><small>' + (tardi ? '<span class="bad">' + tardi + (tardi === 1 ? ' in ritardo' : ' in ritardo') + '</span> · ' : '') + (pct === 100 ? 'La sala è pronta.' : 'Tocca una voce quando è fatta: resta il tuo nome e l’ora.') + '</small></div></section>';
    // 9) gli ultimi 7 giorni
    var st = (S.d.storia || []).filter(function (x) { return x.momento === S.mom; });
    if (st.length && S.mom !== 'settimanale') html += '<div class="br-st" aria-label="Ultimi 7 giorni">' + st.map(function (x) { var p = x.voci ? Math.round(x.fatti / x.voci * 100) : 0, dd = String(x.giorno).split('-'), dt = new Date(+dd[0], +dd[1] - 1, +dd[2]); return '<span class="' + (p === 100 ? 'ok' : p >= 70 ? 'mid' : 'low') + '"><i style="height:' + Math.max(6, p) + '%"></i><small>' + dt.toLocaleDateString('it-IT', { weekday: 'narrow' }) + '</small></span>'; }).join('') + '<em>ultimi 7 giorni</em></div>';
    html += '<label class="sp-chk"><input type="checkbox" id="cMie"' + (mie ? ' checked' : '') + '> Solo le voci del mio ruolo (' + esc(ROLI[mioRuolo] || mioRuolo) + ')</label>';
    html += voci.length ? '<div class="br-list">' + voci.slice().sort(function (a, b) { return (a.entro ? oraM(a.entro) : 9999) - (b.entro ? oraM(b.entro) : 9999) || a.ordine - b.ordine; }).map(function (v) {
      var f = fatto(v), late = oggi && v.entro && !f && oraM(v.entro) < nm;
      return '<button type="button" class="br-c' + (f ? ' on' : '') + (late ? ' late' : '') + '" data-c="' + v.id + '"><i>' + IC.check + '</i><span><b>' + esc(v.voce) + '</b>' +
        (f ? '<small>' + esc(f.nome || nome(f.fatto_da)) + ' · ' + K.hhmm(f.fatto_il) + (f.nota ? ' · «' + esc(f.nota) + '»' : '') + '</small>' : (v.entro || v.ruolo ? '<small>' + (v.entro ? 'entro le ' + String(v.entro).slice(0, 5) : '') + (v.entro && v.ruolo ? ' · ' : '') + (v.ruolo ? esc(ROLI[v.ruolo] || v.ruolo) : '') + '</small>' : '')) + '</span></button>';
    }).join('') + '</div>' : K.empty(IC.list, 'Checklist vuota', adm ? 'Parti dalla checklist di base (apertura, chiusura, settimanale) e cambiala come vuoi.' : 'Il maître la preparerà presto.', adm ? '<button class="btn pri" id="base">Usa la checklist di base</button>' : '');
    if (adm && tutte.length) html += '<div class="sp-gbtns"><button class="btn" id="cAdd">' + IC.plus + 'Aggiungi una voce</button><button class="btn ghost" id="cEd">' + IC.edit + 'Orari, ruoli e voci</button></div>';
    el.innerHTML = html;
    K.bindSeg(el, 'mM', function (v) { S.mom = v; K.view(); });
    q(el, '#cMie').onchange = function () { K.lsSet('br_mie', this.checked); K.view(); };
    if (K.$('toOggi')) K.$('toOggi').onclick = function () { S.giorno = K.day(); load().then(K.view); };
    qa(el, '[data-c]').forEach(function (x) { x.onclick = function () {
      var v = voci.filter(function (y) { return y.id === x.dataset.c; })[0], f = fatto(v);
      if (f) { notaSheet(v, f); return; }
      K.vib(12);
      var nf = { id: K.uuid(), owner_id: S.ws, voce_id: v.id, giorno: S.giorno, fatto_da: S.uid, nome: S.myName, fatto_il: new Date().toISOString() };
      S.d.fatti = fatti.concat([nf]); K.view();
      K.post('br_check_fatti', nf).then(function () { if (S.d.fatti.filter(function (y) { return voci.some(function (z) { return z.id === y.voce_id; }); }).length === voci.length) K.toast('Checklist completata'); }).catch(function (e) { K.fail(e); K.reload(); });
    }; });
    if (K.$('base')) K.$('base').onclick = function () { K.rpc('br_base', { p_owner: S.ws }).then(function () { K.toast('Checklist e dotazione di base pronte'); return load().then(K.view); }).catch(K.fail); };
    if (K.$('cAdd')) K.$('cAdd').onclick = function () { voceSheet(null, tutte.length); };
    if (K.$('cEd')) K.$('cEd').onclick = function () {
      K.sheet('<small class="sp-k">Checklist · ' + S.mom + '</small><h3 class="fd sp-h">Orari, ruoli e voci</h3><p class="hint">Tocca una voce per darle un orario («entro le 19:00») e un ruolo: chi è in ritardo si vede subito.</p><div class="panel sp-carta">' + tutte.map(function (v) { return '<button type="button" class="sp-ci2" data-ve="' + v.id + '"><span class="sp-n"><b>' + esc(v.voce) + '</b><small>' + (v.entro ? 'entro le ' + String(v.entro).slice(0, 5) : 'senza orario') + ' · ' + (v.ruolo ? esc(ROLI[v.ruolo] || v.ruolo) : 'tutti') + '</small></span>' + IC.chev + '</button>'; }).join('') + '</div>',
        function (sh) { qa(sh, '[data-ve]').forEach(function (b2) { b2.onclick = function () { voceSheet(tutte.filter(function (v) { return v.id === b2.dataset.ve; })[0]); }; }); }, { tall: tutte.length > 6 });
    };
  }
  // 7) la voce: testo, entro che ora, di quale ruolo
  function voceSheet(v, n) {
    K.sheet('<small class="sp-k">Checklist · ' + S.mom + '</small><h3 class="fd sp-h">' + (v ? 'La voce' : 'Nuova voce') + '</h3>' +
      K.fld('Cosa', '<input id="vT" maxlength="120" value="' + esc(v ? v.voce : '') + '">') +
      '<div class="grid2">' + K.fld('Entro le', '<input id="vE" type="time" value="' + (v && v.entro ? String(v.entro).slice(0, 5) : '') + '">') + K.fld('Di chi', '<select id="vR"><option value="">Tutti</option>' + Object.keys(ROLI).filter(function (k) { return k !== 'owner' && k !== 'admin'; }).map(function (k) { return '<option value="' + k + '"' + (v && v.ruolo === k ? ' selected' : '') + '>' + ROLI[k] + '</option>'; }).join('') + '</select>') + '</div>' +
      '<div class="row sp-acts"><button class="btn pri" id="vOk">Salva</button>' + (v ? '<button class="btn danger" id="vDel">' + IC.trash + 'Togli</button>' : '') + '</div>',
    function (sh) {
      q(sh, '#vOk').onclick = function () {
        var body = { voce: q(sh, '#vT').value.trim().slice(0, 120), entro: q(sh, '#vE').value || null, ruolo: q(sh, '#vR').value || null }; if (!body.voce) { q(sh, '#vT').focus(); return; }
        (v ? K.rest('br_check_voci?id=eq.' + v.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: body }) : K.post('br_check_voci', Object.assign({ id: K.uuid(), owner_id: S.ws, momento: S.mom, ordine: (n || 0) + 1 }, body)))
          .then(function () { K.closeSheet(); return load().then(K.view); }).catch(K.fail);
      };
      if (q(sh, '#vDel')) q(sh, '#vDel').onclick = function () { if (!confirm('Togliere «' + v.voce + '» dalla checklist?')) return; K.rawRest('br_check_voci?id=eq.' + v.id, { method: 'DELETE' }).then(function () { K.closeSheet(); return load().then(K.view); }).catch(K.fail); };
    });
  }
  // 8) la voce fatta: una nota (es. «frigo vini a 12 °C», «manca una tovaglia») o annullare
  function notaSheet(v, f) {
    var mia = f.fatto_da === S.uid || K.can('lead');
    K.sheet('<small class="sp-k">Fatto da ' + esc(f.nome || nome(f.fatto_da)) + ' alle ' + K.hhmm(f.fatto_il) + '</small><h3 class="fd sp-h">' + esc(v.voce) + '</h3>' +
      (f.nota ? '<p class="sp-note">«' + esc(f.nota) + '»</p>' : '') +
      (mia ? K.fld('Nota', '<input id="nT" maxlength="140" value="' + esc(f.nota || '') + '" placeholder="Es. frigo vini a 12 °C, manca una tovaglia…">') + '<div class="row sp-acts"><button class="btn pri" id="nOk">Salva la nota</button><button class="btn" id="nUn">Non è fatta</button></div>' : ''),
    function (sh) {
      if (q(sh, '#nOk')) q(sh, '#nOk').onclick = function () {
        var nt = q(sh, '#nT').value.trim() || null;
        K.rest('br_check_fatti?id=eq.' + f.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { nota: nt } })
          .then(function () { f.nota = nt; K.closeSheet(); K.view(); K.toast('Nota salvata'); }).catch(K.fail);
      };
      if (q(sh, '#nUn')) q(sh, '#nUn').onclick = function () { S.d.fatti = (S.d.fatti || []).filter(function (y) { return y !== f; }); K.closeSheet(); K.view(); K.rest('br_check_fatti?id=eq.' + f.id, { method: 'DELETE' }).then(K.reload).catch(K.fail); };
    });
  }

  /* ══════════════ DOTAZIONE ══════════════ */
  function viewDotazione(el) {
    var l = S.d.dotazione || [], adm = K.can('admin'), cats = [];
    l.forEach(function (x) { if (cats.indexOf(x.categoria) < 0) cats.push(x.categoria); });
    var sotto = l.filter(function (x) { return x.minimo != null && x.quantita < x.minimo; }), rot = S.d.rotture || [];
    var euro = rot.reduce(function (a, r) { return a + (+r.euro || 0); }, 0), pezzi = rot.reduce(function (a, r) { return a + (+r.pezzi || 0); }, 0);
    var html = '';
    // 10) rotture e perdite del mese, e cosa riordinare
    if (l.length) html += '<section class="sp-hero br-dh"><div class="sp-hero-t"><small>Questo mese</small><h2 class="fd">' + (pezzi ? pezzi + (pezzi === 1 ? ' pezzo rotto o perso' : ' pezzi rotti o persi') : 'Niente rotto') + '</h2><p>' + (euro ? 'circa ' + K.eur(Math.round(euro)) + ' da ricomprare' : pezzi ? 'aggiungi il costo agli articoli per vedere quanto vale' : 'Segna le rotture con un tocco: si vede dove si perde di più.') + '</p></div>' +
      '<div class="sp-kpi"><div><b>' + sotto.length + '</b><span>sotto scorta</span></div><div><b>' + (rot[0] ? esc(rot[0].nome.split(' ')[0]) : '—') + '</b><span>si rompe di più</span></div><div><b>' + l.length + '</b><span>articoli</span></div></div></section>';
    html += sotto.length ? '<div class="sp-alw">' + IC.warn + '<span><b>Da riordinare:</b> ' + sotto.map(function (x) { return esc(x.nome) + ' (' + x.quantita + '/' + x.minimo + (x.costo != null ? ', ~' + K.eur(Math.round((x.minimo - x.quantita) * x.costo)) : '') + ')'; }).join(', ') + '</span></div>' : (l.length ? '<p class="hint">' + IC.check + ' Tutto sopra la scorta minima.</p>' : '');
    html += cats.map(function (c) {
      return '<h3 class="h3">' + esc(c) + '<small>' + l.filter(function (x) { return x.categoria === c; }).reduce(function (a, x) { return a + x.quantita; }, 0) + ' pz</small></h3><div class="panel sp-carta">' + l.filter(function (x) { return x.categoria === c; }).map(function (x) {
        var low = x.minimo != null && x.quantita < x.minimo, r = rot.filter(function (y) { return y.dotazione_id === x.id; })[0];
        return '<div class="sp-ci2 br-d' + (low ? ' low' : '') + '"><span class="sp-n"><b>' + esc(x.nome) + '</b><small>' + (x.minimo != null ? 'minimo ' + x.minimo : '') + (x.costo != null ? ' · ' + K.eur(x.costo) + '/pz' : '') + (r ? ' · <span class="bad">' + r.pezzi + ' rotti nel mese</span>' : '') + (x.contato_il ? ' · contati ' + esc(K.dayShort(K.day(new Date(x.contato_il)))) : '') + '</small></span>' +
          '<button type="button" class="icb br-rot" data-rot="' + x.id + '" aria-label="Rotto o perso">' + IX.crack + '</button>' + K.stepper('q' + x.id.replace(/-/g, ''), x.quantita, 0, 99999) + '</div>';
      }).join('') + '</div>';
    }).join('');
    if (!l.length) html += K.empty(IC.box, 'Dotazione vuota', adm ? 'Parti dalla dotazione di base (posate, tovagliato, cristalli, porcellane) e adattala.' : 'Il maître la preparerà presto.', adm ? '<button class="btn pri" id="base">Usa la dotazione di base</button>' : '');
    if (adm && l.length) html += '<button class="btn wide" id="dAdd">' + IC.plus + 'Aggiungi un articolo</button>';
    el.innerHTML = html;
    l.forEach(function (x) {
      var t = null, prima = x.quantita;
      K.bindStepper(el, 'q' + x.id.replace(/-/g, ''), function (v) {
        x.quantita = v; clearTimeout(t);
        t = setTimeout(function () { var dl = v - prima; prima = v; if (!dl) return; K.rpc('br_dot_muovi', { p_id: x.id, p_delta: dl, p_motivo: 'conta' }).then(function () { if (x.minimo != null && v < x.minimo) K.toast(x.nome + ' sotto scorta', true); }).catch(K.fail); }, 600);
      });
    });
    qa(el, '[data-rot]').forEach(function (b) { b.onclick = function () { rotturaSheet(l.filter(function (x) { return x.id === b.dataset.rot; })[0]); }; });
    if (K.$('base')) K.$('base').onclick = function () { K.rpc('br_base', { p_owner: S.ws }).then(function () { K.toast('Checklist e dotazione di base pronte'); return load().then(K.view); }).catch(K.fail); };
    if (K.$('dAdd')) K.$('dAdd').onclick = function () {
      K.sheet('<small class="sp-k">Dotazione</small><h3 class="fd sp-h">Nuovo articolo</h3>' + K.fld('Nome', '<input id="aN" maxlength="80" placeholder="Es. Calici da degustazione">') +
        '<div class="grid2">' + K.fld('Categoria', '<input id="aC" list="aCl" value="' + esc(cats[0] || 'Posate') + '"><datalist id="aCl">' + ['Posate', 'Tovagliato', 'Cristalli', 'Porcellane', 'Altro'].map(function (c) { return '<option value="' + c + '">'; }).join('') + '</datalist>') + K.fld('Scorta minima', '<input id="aM" inputmode="numeric">') + '</div>' +
        '<div class="grid2"><label class="fld"><span>Quanti ce ne sono</span>' + K.stepper('aQ', 0, 0, 99999) + '</label>' + K.fld('Costo a pezzo', '<input id="aP" inputmode="decimal" placeholder="€">') + '</div><button class="btn pri wide" id="aOk">Aggiungi</button>',
        function (sh) {
          K.bindStepper(sh, 'aQ');
          q(sh, '#aOk').onclick = function () {
            var n = q(sh, '#aN').value.trim(); if (!n) { q(sh, '#aN').focus(); return; }
            var mi = parseInt(q(sh, '#aM').value, 10);
            K.post('br_dotazione', { id: K.uuid(), owner_id: S.ws, nome: n, categoria: q(sh, '#aC').value.trim() || 'Altro', quantita: K.stpVal(sh, 'aQ'), minimo: isNaN(mi) ? null : mi, costo: K.num(q(sh, '#aP').value) }).then(function () { K.closeSheet(); return load().then(K.view); }).catch(K.fail);
          };
        });
    };
  }
  function rotturaSheet(x) {
    var d = { m: 'rottura' }, adm = K.can('admin');
    K.sheet('<small class="sp-k">' + esc(x.categoria) + ' · ' + x.quantita + ' pz</small><h3 class="fd sp-h">' + esc(x.nome) + '</h3>' +
      K.seg('rM', 'rottura', [['rottura', 'Rotti'], ['perso', 'Persi'], ['carico', 'Arrivati']]) +
      '<label class="fld"><span>Quanti</span>' + K.stepper('rQ', 1, 1, 9999) + '</label>' +
      (adm ? '<div class="grid2">' + K.fld('Costo a pezzo', '<input id="rC" inputmode="decimal" value="' + (x.costo != null ? String(x.costo).replace('.', ',') : '') + '" placeholder="€">') + K.fld('Scorta minima', '<input id="rMi" inputmode="numeric" value="' + (x.minimo != null ? x.minimo : '') + '">') + '</div>' : '') +
      '<button class="btn pri wide" id="rOk">Registra</button>',
    function (sh) {
      K.bindStepper(sh, 'rQ'); K.bindSeg(sh, 'rM', function (v) { d.m = v; });
      q(sh, '#rOk').onclick = function () {
        var n = K.stpVal(sh, 'rQ'), b = this, patch = null; b.disabled = true;
        if (adm) { var c = K.num(q(sh, '#rC').value), mi = parseInt(q(sh, '#rMi').value, 10); if (c !== (x.costo == null ? null : +x.costo) || (isNaN(mi) ? null : mi) !== x.minimo) patch = { costo: c, minimo: isNaN(mi) ? null : mi }; }
        (patch ? K.patch('br_dotazione', x.id, patch) : Promise.resolve()).then(function () { return K.rpc('br_dot_muovi', { p_id: x.id, p_delta: n, p_motivo: d.m }); })
          .then(function () { K.vib(10); K.closeSheet(); K.toast((d.m === 'carico' ? '+' : '−') + n + ' ' + x.nome); return load().then(K.view); }).catch(function (e) { K.fail(e); b.disabled = false; });
      };
    });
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
