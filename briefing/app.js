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
  function load() {
    return K.rpc('br_oggi', { p_owner: S.ws, p_giorno: S.giorno, p_servizio: S.serv }).then(function (d) {
      S.d = d || {};
      // v3: i drink proposti dal Bar, con quanti ne sono usciti
      if (K.modOn('bar')) return K.rpc('br_drink_oggi', { p_owner: S.ws, p_giorno: S.giorno, p_servizio: S.serv }).then(function (x) { S.d.drinkP = x || []; }).catch(function () { S.d.drinkP = []; });
    });
  }
  function persona(uid) { return (S.d.persone || []).filter(function (p) { return p.user_id === uid; })[0]; }
  function nome(uid) { var p = persona(uid); return p ? String(p.name).split(' ')[0] : (uid === S.uid ? S.myName : '—'); }

  /* ══════════════ BRIEFING ══════════════ */
  var RANGHI = [['Rango 1', '#2A4FA5'], ['Rango 2', '#8B1E2F'], ['Rango 3', '#3D7A4A'], ['Rango 4', '#7A5A1E'], ['Bar', '#8B4A1E'], ['Cantina', '#6A2A4A'], ['Accoglienza', '#555555']];
  var ROLI = { owner: 'Titolare', admin: 'Admin', maitre: 'Maître', sommelier: 'Sommelier', chef_de_rang: 'Chef de rang', demi_chef_de_rang: 'Demi chef', commis: 'Commis', barman: 'Barman', hostess: 'Accoglienza', runner: 'Runner' };
  var AL = ['glutine', 'crostacei', 'uova', 'pesce', 'arachidi', 'soia', 'latte', 'frutta a guscio', 'sedano', 'senape', 'sesamo', 'solfiti', 'lupini', 'molluschi'];
  var I2 = function (d, w) { return '<svg viewBox="0 0 24 24" width="' + (w || 16) + '" height="' + (w || 16) + '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
  var IX = { team: I2('<circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.5a5 5 0 0 1 5 5.5"/>'), dish: I2('<path d="M3 15h18M5 15a7 7 0 0 1 14 0M12 8V6M4 19h16"/>'), wine: I2('<path d="M8 3h8l-.6 5.2a3.4 3.4 0 0 1-6.8 0z"/><path d="M12 11.6V19"/><path d="M8.5 21h7"/>'),
    copy: I2('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>'), clock: I2('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'), crack: I2('<path d="M6 3h12l-2 18H8z"/><path d="M11 3l2 5-3 3 3 4"/>'), note: I2('<path d="M5 4h14v16H5z"/><path d="M9 9h6M9 13h6"/>') };
  IX.screen = I2('<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4"/>');
  var GG = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];
  var CAT_D = [['ospiti', 'Ospiti'], ['sala', 'Sala'], ['cucina', 'Cucina'], ['attrezzatura', 'Attrezzatura'], ['personale', 'Personale'], ['altro', 'Altro']];
  var AB = { glutine: 'Glu', crostacei: 'Cro', uova: 'Uov', pesce: 'Pes', arachidi: 'Ara', soia: 'Soi', latte: 'Lat', 'frutta a guscio': 'F.g', sedano: 'Sed', senape: 'Sen', sesamo: 'Ses', solfiti: 'Sol', lupini: 'Lup', molluschi: 'Mol' };
  function rangoCol(r) { var x = RANGHI.filter(function (p) { return p[0] === r; })[0]; return x ? x[1] : '#777'; }
  function rangoDi(uid) { var r = (S.d.ranghi || []).filter(function (x) { return x.user_id === uid; })[0]; return r ? r.rango : ''; }
  function tavRango(num) { var t = (S.d.tavoli || []).filter(function (x) { return x.num === num; })[0]; return t ? t.rango : ''; }
  function eur0(n) { return n == null || n === '' ? '' : K.eur(+n); }
  function viewBriefing(el) {
    var b = S.d.briefing, pr = S.d.prenotazioni, carta = S.d.carta || [], lead = K.can('lead');
    var es = b ? b.esauriti || [] : [];
    var html = '<div class="br-top"><div class="chips">' + [[K.day(), 'Oggi'], [K.addDays(K.day(), 1), 'Domani']].map(function (g) { return '<button type="button" class="chip' + (S.giorno === g[0] ? ' on' : '') + '" data-g="' + g[0] + '">' + g[1] + '</button>'; }).join('') + '</div>' + K.seg('bS', S.serv, [['pranzo', 'Pranzo'], ['cena', 'Cena']]) + '</div>' +
      '<div class="br-tools"><button type="button" class="btn sm" id="tRiu">' + IX.screen + 'Riunione</button><button type="button" class="btn sm" id="tAll">' + IC.warn + 'Allergeni della carta</button><button type="button" class="btn sm" id="tSt">' + IC.print + 'Stampa</button></div>';
    html += ieriHTML();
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
    html += spingiHTML(b);
    // 1) la squadra della serata: chi copre quale rango, e quanto lavoro ha ogni rango
    html += squadra(pr || []);
    html += settimanaHTML();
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
    html += diarioHTML();
    if (!pr && K.modOn('prenotazioni')) html += '<p class="hint">Con il modulo Prenotazioni qui compaiono coperti, VIP e allergie della serata.</p>';
    el.innerHTML = html;
    qa(el, '[data-g]').forEach(function (x) { x.onclick = function () { S.giorno = x.dataset.g; load().then(K.view).catch(K.fail); }; });
    K.bindSeg(el, 'bS', function (v) { S.serv = v; load().then(K.view).catch(K.fail); });
    bindSquadra(el);
    bindV3(el);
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
          '<p>' + (chi.length ? chi.map(function (p) { var o = orario(p.user_id); return '<span>' + esc(String(p.name).split(' ')[0]) + (o && o.in ? ' <small>' + esc(o.in) + '</small>' : '') + (o && o.chiude ? ' <small class="ch">chiude</small>' : '') + '</span>'; }).join('') : '<span class="vuoto">scoperto</span>') + '</p></div>';
      }).join('') + '</div>' +
      (Object.keys(orari()).length ? '<p class="br-orl">' + IX.clock + pers.filter(function (p) { return orario(p.user_id); }).sort(function (a, b) { return String(orario(a.user_id).in || '99').localeCompare(String(orario(b.user_id).in || '99')); }).map(function (p) { var o = orario(p.user_id); return '<span><b>' + esc(String(p.name).split(' ')[0]) + '</b> ' + esc(o.in || '') + (o.chiude ? ' <i>chiude</i>' : '') + '</span>'; }).join('') + '</p>' : '') +
      (K.can('lead') ? '<button type="button" class="btn sm br-orb" id="orB">' + IX.clock + 'Orari della squadra' + (Object.keys(orari()).length ? ' · ' + Object.keys(orari()).length + ' dati' : '') + '</button>' : '') +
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

  /* ══════════════ v3 ══════════════ */
  function dowDi(g) { var d = String(g).split('-'); return (new Date(+d[0], +d[1] - 1, +d[2]).getDay() + 6) % 7 + 1; }
  function giorniTxt(l) { return l.slice().sort().map(function (x) { return GG[x - 1].toLowerCase(); }).join(', '); }
  function orari() { return (S.d.briefing && S.d.briefing.orari) || {}; }
  function orario(uid) { return orari()[uid] || null; }
  // dal diario del servizio prima: quello che è successo e serve sapere
  function ieriHTML() {
    if (S.giorno !== K.day()) return '';
    var l = (S.d.diario || []).filter(function (x) { return x.giorno < S.giorno; }); if (!l.length) return '';
    var g = l[0].giorno, x = l.filter(function (y) { return y.giorno === g; });
    return '<section class="br-ieri"><h4>' + IC.list + 'Dal diario di ' + (g === K.addDays(K.day(), -1) ? 'ieri' : esc(K.dayLong(g))) + '</h4>' + x.map(function (y) { return '<p><i class="dc-' + y.categoria + '">' + esc((CAT_D.filter(function (c) { return c[0] === y.categoria; })[0] || [0, ''])[1]) + '</i>' + esc(y.testo) + '</p>'; }).join('') + '</section>';
  }
  // 3) da spingere stasera: piatti del giorno e vini da proporre, con quanti ne sono già usciti
  function venduti(id, vino) { return (S.d.venduti || []).reduce(function (a, x) { return a + ((vino ? x.vino_id === id : x.carta_id === id) ? +x.qta : 0); }, 0); }
  function spingiHTML(b) {
    if (!b) return '';
    var pi = (b.piatti || []).filter(function (x) { return x.carta_id; }), vv = (S.d.vini || []).filter(function (v) { return (b.vini || []).indexOf(v.id) > -1; }), dp = S.d.drinkP || [];
    if (!pi.length && !vv.length && !dp.length) return '';
    var it = pi.map(function (x) { return { n: x.nome, k: venduti(x.carta_id), ic: IX.dish }; }).concat(vv.map(function (v) { return { n: v.nome + (v.annata ? ' ' + v.annata : ''), k: venduti(v.id, true), ic: IX.wine }; })).concat(dp.map(function (x) { return { n: x.nome, k: +x.venduti || 0, ic: IC.glass || IX.wine }; }));
    return '<section class="br-sp"><h3 class="h3">Da spingere' + (S.giorno === K.day() ? ' adesso' : '') + '<small>' + it.reduce(function (a, x) { return a + x.k; }, 0) + ' usciti</small></h3><div class="br-spl">' +
      it.map(function (x) { return '<div class="br-spi' + (x.k ? ' on' : '') + '">' + x.ic + '<span>' + esc(x.n) + '</span><b>' + x.k + '</b></div>'; }).join('') + '</div></section>';
  }
  // 9) la settimana in vista: gruppi, eventi e VIP dei prossimi giorni, per organizzarsi prima
  function settimanaHTML() {
    if (S.giorno !== K.day() || !K.modOn('prenotazioni') || !K.can('lead')) return '';
    if (!S.sett) { S.sett = 'load'; K.rpc('pr_stato', { p_owner: S.ws, p_dal: K.addDays(K.day(), 1), p_al: K.addDays(K.day(), 7) }).then(function (d) { S.sett = (d && d.prenotazioni) || []; K.soft(); }).catch(function () { S.sett = []; }); }
    if (!Array.isArray(S.sett)) return '';
    var gg = []; for (var i = 1; i <= 7; i++) gg.push(K.addDays(K.day(), i));
    var righe = gg.map(function (g) {
      var l = S.sett.filter(function (p) { return p.giorno === g && (p.stato === 'confermata' || p.stato === 'arrivata'); }); if (!l.length) return '';
      var cP = l.filter(function (p) { return String(p.ora) < '16:00'; }).reduce(function (a, p) { return a + p.coperti; }, 0), cC = l.reduce(function (a, p) { return a + p.coperti; }, 0) - cP;
      var big = l.filter(function (p) { return p.tipo === 'evento' || p.coperti >= 6; }), vip = l.filter(function (p) { return p.tipo === 'vip'; }), al = l.filter(function (p) { return (p.allergie || []).length; });
      return '<div class="br-wk' + (big.length ? ' big' : '') + '"><b>' + esc(K.dayShort(g)) + '</b><span>' + (cP ? cP + ' a pranzo · ' : '') + cC + ' a cena' + (big.length ? '<small>' + big.map(function (p) { return esc(p.nome) + ' ' + p.coperti + (p.occasione ? ' (' + esc(p.occasione) + ')' : ''); }).join(' · ') + '</small>' : '') + '</span>' + (vip.length ? '<i class="vip">' + vip.length + ' VIP</i>' : '') + (al.length ? '<i class="al">' + IC.warn + al.length + '</i>' : '') + '</div>';
    }).filter(Boolean);
    return righe.length ? '<h3 class="h3">' + IC.cal + 'La settimana in vista<small>7 giorni</small></h3><div class="panel br-wkl">' + righe.join('') + '</div>' : '';
  }
  // 4) il diario del servizio: cosa è successo, per chi viene dopo
  function diarioHTML() {
    var l = (S.d.diario || []).filter(function (x) { return x.giorno === S.giorno && x.servizio === S.serv; });
    return '<h3 class="h3">' + IC.list + 'Diario del servizio<small>' + l.length + '</small></h3><div class="panel br-dia">' +
      l.map(function (x) { return '<div class="br-dr"><i class="dc-' + x.categoria + '">' + esc((CAT_D.filter(function (c) { return c[0] === x.categoria; })[0] || [0, ''])[1]) + '</i><p>' + esc(x.testo) + '<small>' + esc(nome(x.by_user)) + ' · ' + K.hhmm(x.at) + '</small></p>' + (x.by_user === S.uid || K.can('lead') ? '<button type="button" class="icb" data-ddel="' + x.id + '" aria-label="Togli">' + IC.trash + '</button>' : '') + '</div>'; }).join('') +
      '<div class="br-dn"><div class="pills" id="dCat">' + CAT_D.map(function (c, i) { return '<button type="button" class="pill' + (i === 0 ? ' on' : '') + '" data-dc="' + c[0] + '">' + c[1] + '</button>'; }).join('') + '</div>' +
      '<div class="row"><input id="dTx" maxlength="500" placeholder="Un tavolo scontento, un fornitore in ritardo, la lavastoviglie…"><button type="button" class="btn pri" id="dOk">Scrivi</button></div></div></div>';
  }
  function bindV3(el) {
    if (q(el, '#tAll')) q(el, '#tAll').onclick = allergeniSheet;
    if (q(el, '#tSt')) q(el, '#tSt').onclick = stampaBriefing;
    if (q(el, '#tRiu')) q(el, '#tRiu').onclick = riunione;
    if (q(el, '#orB')) q(el, '#orB').onclick = orariSheet;
    var cat = 'ospiti';
    qa(el, '[data-dc]').forEach(function (b) { b.onclick = function () { cat = b.dataset.dc; qa(el, '[data-dc]').forEach(function (y) { y.classList.toggle('on', y === b); }); }; });
    if (q(el, '#dOk')) q(el, '#dOk').onclick = function () {
      var t = q(el, '#dTx').value.trim(); if (!t) { q(el, '#dTx').focus(); return; }
      var x = { id: K.uuid(), owner_id: S.ws, giorno: S.giorno, servizio: S.serv, categoria: cat, testo: t.slice(0, 500), by_user: S.uid, at: new Date().toISOString() };
      S.d.diario = [x].concat(S.d.diario || []); K.view();
      K.post('br_diario', x).then(function () { K.toast('Scritto nel diario'); }).catch(function (e) { K.fail(e); K.reload(); });
    };
    qa(el, '[data-ddel]').forEach(function (b) { b.onclick = function () { if (!confirm('Togliere questa nota dal diario?')) return; K.del('br_diario', b.dataset.ddel).then(function () { S.d.diario = (S.d.diario || []).filter(function (x) { return x.id !== b.dataset.ddel; }); K.view(); }).catch(K.fail); }; });
  }
  // 8) gli orari della squadra per questo servizio
  function orariSheet() {
    var pers = S.d.persone || [], o = JSON.parse(JSON.stringify(orari()));
    K.sheet('<small class="sp-k">' + esc(K.dayLong(S.giorno)) + ' · ' + S.serv + '</small><h3 class="fd sp-h">Orari della squadra</h3><p class="hint">L’ora d’ingresso e chi chiude: compaiono nella squadra e nel briefing di tutti.</p>' +
      pers.map(function (p) { var x = o[p.user_id] || {}; return '<div class="ca-or br-orr"><span><b>' + esc(p.name) + '</b><small>' + esc(ROLI[p.role] || p.role || '') + (rangoDi(p.user_id) ? ' · ' + esc(rangoDi(p.user_id)) : '') + '</small></span><input type="time" step="900" data-oi="' + p.user_id + '" value="' + esc(x.in || '') + '" aria-label="Ingresso"><label class="br-ch"><input type="checkbox" data-oc="' + p.user_id + '"' + (x.chiude ? ' checked' : '') + '> chiude</label></div>'; }).join('') +
      '<button class="btn pri wide" id="oOk">Salva gli orari</button>', function (sh) {
      q(sh, '#oOk').onclick = function () {
        var n = {}; pers.forEach(function (p) { var i = q(sh, '[data-oi="' + p.user_id + '"]').value, c = q(sh, '[data-oc="' + p.user_id + '"]').checked; if (i || c) n[p.user_id] = { in: i || null, chiude: c }; });
        K.rpc('br_orari', { p_owner: S.ws, p_giorno: S.giorno, p_servizio: S.serv, p_orari: n }).then(function () { K.closeSheet(); K.toast('Orari salvati'); return load().then(K.view); }).catch(K.fail);
      };
    }, { tall: pers.length > 5 });
  }
  // 1) gli allergeni di tutta la carta, piatto per piatto (quelli dei tavoli di stasera in evidenza)
  function allergeniSheet() {
    var c = (S.d.carta || []).filter(function (x) { return x.attivo !== false; }), st = {};
    (S.d.prenotazioni || []).forEach(function (p) { (p.allergie || []).forEach(function (a) { st[a] = 1; }); });
    var cols = AL.filter(function (a) { return c.some(function (x) { return (x.allergeni || []).indexOf(a) > -1; }) || st[a]; });
    var tab = '<table class="br-mx"><thead><tr><th>Piatto</th>' + cols.map(function (a) { return '<th class="' + (st[a] ? 'st' : '') + '" title="' + esc(a) + '"><span>' + esc(a) + '</span></th>'; }).join('') + '</tr></thead><tbody>' +
      c.map(function (x) { return '<tr><td>' + esc(x.nome) + '</td>' + cols.map(function (a) { var on = (x.allergeni || []).indexOf(a) > -1; return '<td class="' + (on ? 'on' : '') + (st[a] ? ' st' : '') + '">' + (on ? '●' : '') + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>';
    K.sheet('<small class="sp-k">Carta · ' + c.length + ' piatti</small><h3 class="fd sp-h">Allergeni della carta</h3><p class="hint">' + (Object.keys(st).length ? 'In evidenza gli allergeni dei tavoli di ' + (S.serv === 'pranzo' ? 'oggi a pranzo' : 'stasera') + ': ' + esc(Object.keys(st).join(', ')) + '. ' : '') + 'Vini e bevande contengono solfiti dove indicato in carta.</p><div class="br-mxw">' + tab + '</div><button class="btn wide" id="aSt">' + IC.print + 'Stampa la tabella</button>', function (sh) {
      q(sh, '#aSt').onclick = function () { K.stampa('<div class="fg"><h1>' + esc(S.kname) + '</h1><h2>Allergeni della carta · ' + esc(K.dayLong(S.giorno)) + '</h2>' + tab + '<p style="font-size:8.5pt;margin-top:4mm">Regolamento UE 1169/2011. Per tracce e contaminazioni chiedere sempre alla cucina.</p></div>'); };
    }, { tall: true });
  }
  // 2) il briefing su un foglio
  function stampaBriefing() {
    var b = S.d.briefing || {}, pr = S.d.prenotazioni || [], es = (S.d.carta || []).filter(function (c) { return (b.esauriti || []).indexOf(c.id) > -1; }), vv = (S.d.vini || []).filter(function (v) { return (b.vini || []).indexOf(v.id) > -1; });
    var al = pr.filter(function (p) { return (p.allergie || []).length; }), sp = pr.filter(function (p) { return p.tipo === 'vip' || p.occasione; });
    var h = '<div class="fg"><h1>Briefing · ' + esc(S.serv) + '</h1><h2>' + esc(S.kname) + ' · ' + esc(K.dayLong(S.giorno)) + (pr.length ? ' · ' + pr.reduce(function (a, p) { return a + p.coperti; }, 0) + ' coperti, ' + pr.length + ' tavoli' : '') + '</h2>' +
      (b.obiettivo ? '<h3>Obiettivo</h3><p>' + esc(b.obiettivo) + '</p>' : '') +
      (al.length ? '<h3>⚠ Allergie</h3><table>' + al.map(function (p) { return '<tr><td>' + esc(p.tavolo || String(p.ora).slice(0, 5)) + '</td><td><b>' + esc(p.nome) + '</b></td><td>' + esc(p.allergie.join(', ')) + '</td></tr>'; }).join('') + '</table>' : '') +
      (sp.length ? '<h3>VIP e occasioni</h3><table>' + sp.map(function (p) { return '<tr><td>' + esc(p.tavolo || String(p.ora).slice(0, 5)) + '</td><td><b>' + esc(p.nome) + '</b></td><td>' + esc([p.tipo === 'vip' ? 'VIP' : '', p.occasione || '', p.preferenze || '', p.note || ''].filter(Boolean).join(' · ')) + '</td></tr>'; }).join('') + '</table>' : '') +
      (pr.length ? '<h3>Arrivi</h3><table><tr><th>Ora</th><th>Tavolo</th><th>Nome</th><th>Pers.</th></tr>' + pr.map(function (p) { return '<tr><td>' + String(p.ora).slice(0, 5) + '</td><td>' + esc(p.tavolo || '—') + '</td><td>' + esc(p.nome) + '</td><td>' + p.coperti + '</td></tr>'; }).join('') + '</table>' : '') +
      ((b.piatti || []).length ? '<h3>Piatti del giorno</h3><table>' + b.piatti.map(function (x) { return '<tr><td><b>' + esc(x.nome) + '</b>' + (x.descrizione ? '<br>' + esc(x.descrizione) : '') + '</td><td>' + esc((x.allergeni || []).join(', ')) + '</td><td>' + eur0(x.prezzo) + '</td></tr>'; }).join('') + '</table>' : '') +
      (vv.length ? '<h3>Vini da proporre</h3><p>' + vv.map(function (v) { return esc(v.nome + (v.annata ? ' ' + v.annata : '')); }).join(' · ') + '</p>' : '') +
      (es.length ? '<h3>Esauriti</h3><p>' + es.map(function (c) { return esc(c.nome); }).join(', ') + '</p>' : '') +
      (b.fuori_carta ? '<h3>Fuori carta</h3><p>' + esc(b.fuori_carta) + '</p>' : '') + (b.note_sala ? '<h3>Sala</h3><p>' + esc(b.note_sala) + '</p>' : '') + (b.note_cucina ? '<h3>Cucina</h3><p>' + esc(b.note_cucina) + '</p>' : '') +
      (Object.keys(orari()).length ? '<h3>Squadra</h3><p>' + (S.d.persone || []).filter(function (p) { return orario(p.user_id); }).map(function (p) { var o = orario(p.user_id); return esc(String(p.name).split(' ')[0]) + (o.in ? ' ' + esc(o.in) : '') + (o.chiude ? ' (chiude)' : ''); }).join(' · ') + '</p>' : '') + '</div>';
    K.stampa(h);
  }
  // 10) la riunione prima del servizio: il briefing a schermo intero, una cosa alla volta
  function riunione() {
    var b = S.d.briefing || {}, pr = S.d.prenotazioni || [], cop = pr.reduce(function (a, p) { return a + p.coperti; }, 0), sl = [];
    sl.push(['', '<small>' + esc(K.dayLong(S.giorno)) + ' · ' + esc(S.serv) + '</small><h1>' + (cop ? cop + ' coperti' : 'Servizio') + '</h1><p>' + (pr.length ? pr.length + ' tavoli · primo arrivo alle ' + String(pr[0].ora).slice(0, 5) : 'senza prenotazioni: walk-in') + '</p>' + (b.obiettivo ? '<p class="ob">' + esc(b.obiettivo) + '</p>' : '')]);
    var al = pr.filter(function (p) { return (p.allergie || []).length; });
    if (al.length) sl.push(['al', '<h2>⚠ Allergie</h2>' + al.map(function (p) { return '<p><b>' + esc(p.tavolo || String(p.ora).slice(0, 5)) + '</b> ' + esc(p.nome) + ' — ' + esc(p.allergie.join(', ')) + '</p>'; }).join('')]);
    var sp = pr.filter(function (p) { return p.tipo === 'vip' || p.occasione; });
    if (sp.length) sl.push(['', '<h2>Ospiti speciali</h2>' + sp.map(function (p) { return '<p><b>' + esc(p.tavolo || String(p.ora).slice(0, 5)) + '</b> ' + esc(p.nome) + (p.tipo === 'vip' ? ' · VIP' : '') + (p.occasione ? ' · ' + esc(p.occasione) : '') + (p.preferenze ? '<small>' + esc(p.preferenze) + '</small>' : '') + '</p>'; }).join('')]);
    if ((b.piatti || []).length) sl.push(['', '<h2>Piatti del giorno</h2>' + b.piatti.map(function (x) { return '<p><b>' + esc(x.nome) + '</b>' + (x.prezzo != null ? ' · ' + eur0(x.prezzo) : '') + (x.descrizione ? '<small>' + esc(x.descrizione) + '</small>' : '') + ((x.allergeni || []).length ? '<small class="al">' + esc(x.allergeni.join(', ')) + '</small>' : '') + '</p>'; }).join('')]);
    var vv = (S.d.vini || []).filter(function (v) { return (b.vini || []).indexOf(v.id) > -1; });
    if (vv.length) sl.push(['', '<h2>Vini da proporre</h2>' + vv.map(function (v) { return '<p><b>' + esc(v.nome + (v.annata ? ' ' + v.annata : '')) + '</b>' + (v.racconto ? '<small>' + esc(v.racconto) + '</small>' : '') + '</p>'; }).join('')]);
    var es = (S.d.carta || []).filter(function (c) { return (b.esauriti || []).indexOf(c.id) > -1; });
    if (es.length || b.note_sala || b.note_cucina) sl.push(['', (es.length ? '<h2>Esauriti</h2><p>' + es.map(function (c) { return esc(c.nome); }).join(', ') + '</p>' : '') + (b.note_sala ? '<h2>Sala</h2><p>' + esc(b.note_sala).replace(/\n/g, '<br>') + '</p>' : '') + (b.note_cucina ? '<h2>Cucina</h2><p>' + esc(b.note_cucina).replace(/\n/g, '<br>') + '</p>' : '')]);
    var i = 0, w = document.createElement('div'); w.className = 'br-riu'; w.id = 'riu';
    function paint() { w.innerHTML = '<div class="br-rs ' + sl[i][0] + '">' + sl[i][1] + '</div><div class="br-rn"><button type="button" data-r="-1"' + (i ? '' : ' disabled') + '>‹</button><span>' + (i + 1) + ' / ' + sl.length + '</span><button type="button" data-r="1">' + (i < sl.length - 1 ? '›' : '✓') + '</button></div><button type="button" class="br-rx" aria-label="Chiudi">✕</button>'; bind(); }
    function vai(d) { if (i + d >= sl.length) return chiudi(); i = Math.max(0, i + d); paint(); }
    function chiudi() { w.remove(); document.removeEventListener('keydown', key); }
    function key(e) { if (e.key === 'ArrowRight' || e.key === ' ') vai(1); else if (e.key === 'ArrowLeft') vai(-1); else if (e.key === 'Escape') chiudi(); }
    function bind() { qa(w, '[data-r]').forEach(function (b2) { b2.onclick = function (e) { e.stopPropagation(); vai(+b2.dataset.r); }; }); q(w, '.br-rx').onclick = function (e) { e.stopPropagation(); chiudi(); }; q(w, '.br-rs').onclick = function (e) { vai(e.clientX < innerWidth / 3 ? -1 : 1); }; }
    document.addEventListener('keydown', key); document.body.appendChild(w); paint();
  }
  // 6) checklist pronte da aggiungere
  var MODELLI = [
    ['apertura', 'Apertura sala', ['Accendere luci, musica e climatizzazione', 'Controllare la temperatura dei frigo vini', 'Lucidare bicchieri e posate dei tavoli', 'Apparecchiare secondo la mappa della serata', 'Ripassare allergie e VIP del briefing', 'Pane, burro e olio pronti in office', 'Carta dei vini e carta aggiornate con gli esauriti', 'Bagni controllati e profumati']],
    ['chiusura', 'Chiusura sala', ['Sparecchiare e riapparecchiare per domani', 'Tovagliato sporco contato e in lavanderia', 'Bottiglie aperte tappate, datate e in frigo', 'Spegnere macchina del caffè e lavabicchieri', 'Cassa chiusa e foglio di recap scritto', 'Porte, luci e allarme']],
    ['settimanale', 'Settimanale', ['Argenteria lucidata', 'Inventario cantina e bar', 'Pulizia profonda dei frigo vini', 'Controllo candele, fiori e decorazioni', 'Ordine del tovagliato']],
    ['apertura', 'Bar', ['Ghiaccio pronto e contenitori pieni', 'Agrumi tagliati e garnish', 'Sciroppi e succhi freschi datati', 'Bottiglie aperte al loro posto', 'Bicchieri da cocktail in freezer']]
  ];
  function modelliSheet() {
    K.sheet('<small class="sp-k">Checklist</small><h3 class="fd sp-h">Aggiungi da un modello</h3><p class="hint">Le voci si aggiungono alla checklist giusta; dopo le cambi come vuoi. Quelle già presenti non si doppiano.</p><div class="sp-menu">' +
      MODELLI.map(function (m, i) { return '<button type="button" data-mo="' + i + '">' + IC.list + '<span><b>' + esc(m[1]) + '</b><small>' + m[2].length + ' voci · ' + m[0] + '</small></span></button>'; }).join('') + '</div>', function (sh) {
      qa(sh, '[data-mo]').forEach(function (b) { b.onclick = function () {
        var m = MODELLI[+b.dataset.mo], ci = (S.d.voci || []).filter(function (v) { return v.momento === m[0]; }), gia = ci.map(function (v) { return v.voce.toLowerCase(); });
        var nuove = m[2].filter(function (x) { return gia.indexOf(x.toLowerCase()) < 0; }).map(function (x, k) { return { id: K.uuid(), owner_id: S.ws, momento: m[0], voce: x, ordine: ci.length + k + 1 }; });
        if (!nuove.length) { K.toast('Ci sono già tutte'); return; }
        K.post('br_check_voci', nuove).then(function () { K.closeSheet(); S.mom = m[0]; K.toast(nuove.length + ' voci aggiunte a ' + m[0]); return load().then(K.view); }).catch(K.fail);
      }; });
    });
  }
  // 7) riordino della dotazione: quanto serve per tornare sopra il minimo, pronto da mandare
  function riordinoSheet(l) {
    var qt = {}; l.forEach(function (x) { qt[x.id] = Math.max(x.minimo - x.quantita, Math.ceil(x.minimo * 1.25) - x.quantita); });
    function testo() { return 'Riordino dotazione · ' + S.kname + '\n' + l.filter(function (x) { return qt[x.id] > 0; }).map(function (x) { return '· ' + qt[x.id] + ' ' + x.nome + ' (' + x.categoria + ')'; }).join('\n') + '\nGrazie!'; }
    K.sheet('<small class="sp-k">Dotazione</small><h3 class="fd sp-h">Riordino</h3><p class="hint">Quanto serve per tornare un po’ sopra il minimo. Correggi e manda.</p>' +
      l.map(function (x) { return '<div class="ca-or"><span><b>' + esc(x.nome) + '</b><small>ne avete ' + x.quantita + ' · minimo ' + x.minimo + (x.costo != null ? ' · ' + K.eur(x.costo) + '/pz' : '') + '</small></span>' + K.stepper('rq' + x.id.replace(/-/g, ''), qt[x.id], 0, 9999) + '</div>'; }).join('') +
      '<p class="hint c" id="rTot"></p><button class="btn pri wide" id="rSh">' + IC.share + 'Manda il riordino</button>', function (sh) {
      function tot() { var e = l.reduce(function (a, x) { return a + qt[x.id] * (+x.costo || 0); }, 0); q(sh, '#rTot').textContent = e ? 'Circa ' + K.eur(Math.round(e)) : ''; }
      l.forEach(function (x) { K.bindStepper(sh, 'rq' + x.id.replace(/-/g, ''), function (v) { qt[x.id] = v; tot(); }); });
      q(sh, '#rSh').onclick = function () { K.condividi('Riordino dotazione', testo()); };
      tot();
    });
  }

  /* ══════════════ CHECKLIST ══════════════ */
  function oraM(t) { var x = String(t || '').split(':'); return +x[0] * 60 + (+x[1] || 0); }
  function viewChecklist(el) {
    var dow = dowDi(S.giorno), tutteAll = (S.d.voci || []).filter(function (v) { return v.momento === S.mom; }), fatti = S.d.fatti || [], adm = K.can('admin');
    var tutte = tutteAll.filter(function (v) { return !v.giorni || !v.giorni.length || v.giorni.indexOf(dow) > -1; });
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
        (f ? '<small>' + esc(f.nome || nome(f.fatto_da)) + ' · ' + K.hhmm(f.fatto_il) + (f.nota ? ' · «' + esc(f.nota) + '»' : '') + '</small>' : (v.entro || v.ruolo ? '<small>' + (v.giorni && v.giorni.length ? 'solo ' + giorniTxt(v.giorni) + (v.entro || v.ruolo ? ' · ' : '') : '') + (v.entro ? 'entro le ' + String(v.entro).slice(0, 5) : '') + (v.entro && v.ruolo ? ' · ' : '') + (v.ruolo ? esc(ROLI[v.ruolo] || v.ruolo) : '') + '</small>' : '')) + '</span></button>';
    }).join('') + '</div>' : K.empty(IC.list, 'Checklist vuota', adm ? 'Parti dalla checklist di base (apertura, chiusura, settimanale) e cambiala come vuoi.' : 'Il maître la preparerà presto.', adm ? '<button class="btn pri" id="base">Usa la checklist di base</button>' : '');
    if (tutteAll.length > tutte.length) html += '<p class="hint">' + (tutteAll.length - tutte.length) + (tutteAll.length - tutte.length === 1 ? ' voce è' : ' voci sono') + ' di altri giorni della settimana.</p>';
    if (adm && tutteAll.length) html += '<div class="sp-gbtns"><button class="btn" id="cAdd">' + IC.plus + 'Aggiungi una voce</button><button class="btn ghost" id="cEd">' + IC.edit + 'Orari, ruoli e voci</button></div>';
    if (adm) html += '<button class="btn wide ghost br-mod" id="cMod">' + IX.copy + 'Aggiungi da un modello</button>';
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
    if (K.$('cAdd')) K.$('cAdd').onclick = function () { voceSheet(null, tutteAll.length); };
    if (K.$('cMod')) K.$('cMod').onclick = modelliSheet;
    if (K.$('cEd')) K.$('cEd').onclick = function () {
      K.sheet('<small class="sp-k">Checklist · ' + S.mom + '</small><h3 class="fd sp-h">Orari, ruoli e voci</h3><p class="hint">Tocca una voce per darle un orario («entro le 19:00») e un ruolo: chi è in ritardo si vede subito.</p><div class="panel sp-carta">' + tutteAll.map(function (v) { return '<button type="button" class="sp-ci2" data-ve="' + v.id + '"><span class="sp-n"><b>' + esc(v.voce) + '</b><small>' + (v.entro ? 'entro le ' + String(v.entro).slice(0, 5) : 'senza orario') + ' · ' + (v.ruolo ? esc(ROLI[v.ruolo] || v.ruolo) : 'tutti') + '</small></span>' + IC.chev + '</button>'; }).join('') + '</div>',
        function (sh) { qa(sh, '[data-ve]').forEach(function (b2) { b2.onclick = function () { voceSheet(tutteAll.filter(function (v) { return v.id === b2.dataset.ve; })[0]); }; }); }, { tall: tutteAll.length > 6 });
    };
  }
  // 7) la voce: testo, entro che ora, di quale ruolo
  function voceSheet(v, n) {
    K.sheet('<small class="sp-k">Checklist · ' + S.mom + '</small><h3 class="fd sp-h">' + (v ? 'La voce' : 'Nuova voce') + '</h3>' +
      K.fld('Cosa', '<input id="vT" maxlength="120" value="' + esc(v ? v.voce : '') + '">') +
      '<div class="grid2">' + K.fld('Entro le', '<input id="vE" type="time" value="' + (v && v.entro ? String(v.entro).slice(0, 5) : '') + '">') + K.fld('Di chi', '<select id="vR"><option value="">Tutti</option>' + Object.keys(ROLI).filter(function (k) { return k !== 'owner' && k !== 'admin'; }).map(function (k) { return '<option value="' + k + '"' + (v && v.ruolo === k ? ' selected' : '') + '>' + ROLI[k] + '</option>'; }).join('') + '</select>') + '</div>' +
      '<label class="fld"><span>Quali giorni <small class="hint">(nessuno = tutti i giorni)</small></span></label><div class="pills br-gg">' + GG.map(function (g, i) { return '<button type="button" class="pill' + (v && (v.giorni || []).indexOf(i + 1) > -1 ? ' on' : '') + '" data-gg="' + (i + 1) + '">' + g + '</button>'; }).join('') + '</div>' +
      '<div class="row sp-acts"><button class="btn pri" id="vOk">Salva</button>' + (v ? '<button class="btn danger" id="vDel">' + IC.trash + 'Togli</button>' : '') + '</div>',
    function (sh) {
      var gs = v && v.giorni ? v.giorni.slice() : [];
      qa(sh, '[data-gg]').forEach(function (b) { b.onclick = function () { var g = +b.dataset.gg, i = gs.indexOf(g); if (i > -1) gs.splice(i, 1); else gs.push(g); b.classList.toggle('on', i < 0); }; });
      q(sh, '#vOk').onclick = function () {
        var body = { voce: q(sh, '#vT').value.trim().slice(0, 120), entro: q(sh, '#vE').value || null, ruolo: q(sh, '#vR').value || null }; if (!body.voce) { q(sh, '#vT').focus(); return; }
        if (gs.length || (v && 'giorni' in v)) body.giorni = gs.length && gs.length < 7 ? gs.sort() : null;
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
    if (sotto.length && adm) html += '<button type="button" class="btn wide br-rio" id="dRio">' + IC.share + 'Riordina ' + sotto.length + (sotto.length === 1 ? ' articolo' : ' articoli') + '</button>';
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
    if (K.$('dRio')) K.$('dRio').onclick = function () { riordinoSheet(sotto); };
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
