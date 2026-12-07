/* ═══════════════════════════════════════════════════════════════════
   SALA PRO — modulo CANTINA E CARTA DEI VINI
   Cantina     le etichette per tipologia: bottiglie, bottiglia aperta al calice (e da quando), sotto scorta, valore;
               rotazione (finisce tra… / fermo da…), ricarico e margine, filtri e ordinamento; ordine al fornitore;
               inventario veloce per posizione; carico dalla foto della fattura o del DDT (AI); scheda di servizio
   Carta       la carta dei vini come la vede l'ospite, da stampare o condividere; va nel Servizio con un tocco
   Movimenti   carichi, vendite (anche dalle comande del Servizio), calici, rotture, inventari; i più venduti
   Database: cantina/supabase/schema.sql (ca_stato, ca_muovi, ca_sync_carta).
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var I = function (d) { return '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
  var K = SPKit({ mod: 'cantina', prefix: 'ca_', cache: true, tabs: ['cantina', 'carta', 'movimenti'], titles: { cantina: 'Cantina', carta: 'Carta dei vini', movimenti: 'Movimenti' }, tabLbl: { cantina: 'Cantina', carta: 'Carta', movimenti: 'Movimenti' },
    icons: { tab_cantina: I('<path d="M10 2.5h4M10.5 2.5v4.5L8.5 10v10.5h7V10l-2-3V2.5"/><path d="M8.5 14h7"/>'), tab_carta: I('<path d="M8 3h8l-.6 5.2a3.4 3.4 0 0 1-6.8 0z"/><path d="M12 11.6V19"/><path d="M8.5 21h7"/>'), tab_movimenti: I('<path d="M4 7h13l-3-3M20 17H7l3 3"/>') } });
  if (K.dead) return;
  var S = K.S, esc = K.esc, IC = K.IC, q = K.q, qa = K.qa;
  S.vini = []; S.mov = []; S.rot = {}; S.q = ''; S.f = ''; S.ord = K.lsGet('ca_ord') || 'tipo';
  // dopo quanti giorni una bottiglia aperta al calice va finita o tolta
  var TENUTA = { bollicine: 1, bianco: 3, rosato: 3, rosso: 4, dolce: 10, altro: 4 };
  var I2 = function (d, w) { return '<svg viewBox="0 0 24 24" width="' + (w || 16) + '" height="' + (w || 16) + '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
  var IX = { truck: I2('<path d="M3 6h11v10H3zM14 9h4l3 3v4h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>', 18), camera: I2('<path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>', 18),
    count: I2('<path d="M5 4h14v16H5z"/><path d="M9 8h6M9 12h6M9 16h3"/>', 18), therm: I2('<path d="M10 14V5a2 2 0 1 1 4 0v9a4 4 0 1 1-4 0z"/><path d="M12 9v7"/>'), hour: I2('<path d="M7 3h10M7 21h10M8 3c0 4.5 8 5.5 8 9s-8 4.5-8 9M16 3c0 4.5-8 5.5-8 9"/>'),
    up: I2('<path d="M4 17l6-6 4 4 6-7"/><path d="M14 8h6v6"/>'), wa: I2('<path d="M4 20l1.3-3.9A8 8 0 1 1 8 19z"/>') };
  var TIPI = [['bollicine', 'Bollicine'], ['bianco', 'Bianchi'], ['rosato', 'Rosati'], ['rosso', 'Rossi'], ['dolce', 'Dolci'], ['altro', 'Altro']];
  var TCOL = { bollicine: '#C9B458', bianco: '#D8C46A', rosato: '#E39A9A', rosso: '#8B1E2F', dolce: '#C98A2B', altro: '#7C8A78' };
  var MOV = { carico: 'Carico', vendita: 'Vendita', calice: 'Calici', rottura: 'Rottura', omaggio: 'Omaggio', inventario: 'Inventario', costo: 'Costo' };
  S.costi = []; S.ordini = []; S.imp = {};
  function load() { return K.rpc('ca_stato', { p_owner: S.ws }).then(function (d) { S.vini = d.vini || []; S.mov = d.movimenti || []; S.rot = {}; (d.rotazione || []).forEach(function (r) { S.rot[r.vino_id] = r; }); S.costi = d.costi || []; S.ordini = d.ordini || []; S.imp = d.impostazioni || {}; }); }
  /* ── v3: costi, ricarico che si vuole tenere, ordini in arrivo, finestra di beva ── */
  var ANNO = new Date().getFullYear();
  function obRic() { return +S.imp.ricarico || 3; }
  function tondo(x) { return x < 30 ? Math.round(x) : x < 100 ? Math.round(x / 2) * 2 : Math.round(x / 5) * 5; }
  // il prezzo che rispetta il ricarico scelto; il calice un po' sopra la bottiglia divisa (si paga il servizio e il rischio)
  function consigliato(v) { if (!(+v.costo > 0)) return null; var b = tondo(v.costo * obRic()); return { b: b, c: Math.round(b / (v.calici_bottiglia || 6) * 1.2 * 2) / 2 }; }
  function inArrivo(v) { return S.ordini.filter(function (o) { return o.stato === 'inviato'; }).reduce(function (a, o) { return a + (o.righe || []).reduce(function (b, r) { return b + (r.vino_id === v.id ? +r.qta || 0 : 0); }, 0); }, 0); }
  function beva(v) { if (!v.bere_entro) return null; var d = +v.bere_entro - ANNO; return d < 0 ? 'oltre' : d <= 1 ? 'ora' : null; }
  function costiSaliti() {
    var ult = {}; S.costi.forEach(function (c) { if (!ult[c.vino_id]) ult[c.vino_id] = c; });
    return Object.keys(ult).map(function (k) { return ult[k]; }).filter(function (c) { var v = vino(c.vino_id); return v && +c.costo_dopo > +c.costo_prima && Date.now() - new Date(c.at).getTime() < 90 * 864e5 && v.prezzo != null && ricarico(v) != null && ricarico(v) < obRic() - .05; });
  }
  // rotazione: quante bottiglie al giorno escono (ultimi 30 giorni) e tra quanti giorni finisce
  function rot(v) { return S.rot[v.id] || { b30: 0, b90: 0, ultima: null }; }
  function giorniFine(v) { var r = +rot(v).b30; return r > 0 && v.bottiglie > 0 ? Math.round(v.bottiglie / (r / 30)) : null; }
  function fermo(v) { if (v.bottiglie <= 0) return null; var r = rot(v), u = r.ultima || v.created_at; var g = u ? Math.floor((Date.now() - new Date(u).getTime()) / 864e5) : null; return g != null && g >= 60 && !(+r.b90 > 0 && g < 90) ? g : null; }
  // ricarico (prezzo / costo) e margine a bottiglia e al calice
  function ricarico(v) { return v.costo > 0 && v.prezzo > 0 ? Math.round(v.prezzo / v.costo * 10) / 10 : null; }
  function margine(v) { return v.costo != null && v.prezzo != null ? Math.round((v.prezzo - v.costo) * 100) / 100 : null; }
  function margineCalice(v) { return v.al_calice && v.prezzo_calice != null && v.costo != null ? Math.round((v.prezzo_calice * v.calici_bottiglia - v.costo) * 100) / 100 : null; }
  function apertaDa(v) { return v.calici_aperti > 0 && v.aperta_il ? Math.floor((Date.now() - new Date(v.aperta_il).getTime()) / 864e5) : null; }
  function stanca(v) { var g = apertaDa(v); return g != null && g >= (TENUTA[v.tipologia] || 4); }
  function daOrdinare(v) { var ob = v.obiettivo != null ? +v.obiettivo : v.minimo != null ? Math.max(+v.minimo * 2, +v.minimo + 6) : null, ha = Math.max(0, v.bottiglie) + inArrivo(v); return ob != null && ha < ob && (sotto(v) || (giorniFine(v) != null && giorniFine(v) <= 14)) ? ob - ha : 0; }
  function vino(id) { return S.vini.filter(function (v) { return v.id === id; })[0]; }
  function sotto(v) { return v.minimo != null && v.bottiglie <= v.minimo; }
  function titolo(v) { return v.nome + (v.annata ? ' ' + v.annata : ''); }
  function sub(v) { return [v.produttore, v.denominazione, v.regione].filter(Boolean).join(' · '); }
  function cercaIn(v) { return (titolo(v) + ' ' + sub(v) + ' ' + (v.vitigno || '') + ' ' + (v.posizione || '') + ' ' + (v.fornitore || '')).toLowerCase(); }

  /* ══════════════ CANTINA ══════════════ */
  function viewCantina(el) {
    var can = K.can('edit'), n = S.q.toLowerCase();
    var tot = S.vini.reduce(function (a, v) { return a + Math.max(0, v.bottiglie); }, 0), val = S.vini.reduce(function (a, v) { return a + Math.max(0, v.bottiglie) * (+v.costo || 0); }, 0);
    var valCarta = S.vini.reduce(function (a, v) { return a + Math.max(0, v.bottiglie) * (+v.prezzo || 0); }, 0);
    var sc = S.vini.filter(sotto), b30 = S.vini.reduce(function (a, v) { return a + (+rot(v).b30 || 0); }, 0);
    var ap = S.vini.filter(function (v) { return v.calici_aperti > 0; }), ord = S.vini.filter(function (v) { return daOrdinare(v) > 0; });
    var html = '<section class="sp-hero ca-hero"><div class="sp-hero-t"><small>La cantina</small><h2 class="fd">' + tot + ' bottiglie</h2><p>' + S.vini.length + ' etichette · a costo ' + K.eur(Math.round(val)) + (valCarta ? ' · in carta ' + K.eur(Math.round(valCarta)) : '') + '</p></div>' +
      '<div class="sp-kpi"><button type="button" data-f="sotto"><b>' + sc.length + '</b><span>sotto scorta</span></button><button type="button" data-f="aperte"><b>' + ap.length + '</b><span>aperte al calice</span></button><div><b>' + (Math.round(b30 * 10) / 10) + '</b><span>bottiglie in 30 giorni</span></div></div></section>';
    // le bottiglie aperte: quanti calici restano e da quanto sono aperte
    if (ap.length && !n && !S.f) html += '<section class="ca-ap"><h3 class="h3">' + IC.glass.replace(/width="22" height="22"/, 'width="15" height="15"') + 'Aperte al calice<small>' + ap.length + '</small></h3><div class="ca-apl">' + ap.map(function (v) {
      var g = apertaDa(v), st = stanca(v);
      return '<div class="ca-apc' + (st ? ' stanca' : '') + '" style="--c:' + TCOL[v.tipologia] + '"><button type="button" class="ca-apn" data-v2="' + v.id + '"><b>' + esc(v.nome) + '</b><small>' + v.calici_aperti + (v.calici_aperti === 1 ? ' calice' : ' calici') + (g != null ? ' · ' + (g === 0 ? 'aperta oggi' : 'aperta da ' + g + (g === 1 ? ' giorno' : ' giorni')) : '') + '</small></button>' +
        '<span class="ca-apg" aria-hidden="true">' + Array.apply(null, Array(Math.min(v.calici_bottiglia, 12))).map(function (_, i) { return '<i' + (i < v.calici_aperti ? ' class="on"' : '') + '></i>'; }).join('') + '</span>' +
        '<div class="ca-apb"><button type="button" class="btn sm" data-cal="' + v.id + '">' + IC.minus + '1 calice</button>' + (st && K.can('lead') && K.modOn('briefing') ? '<button type="button" class="btn sm" data-spi="' + v.id + '" title="Tra i vini da proporre nel briefing">Proponila</button>' : '') + (st ? '<button type="button" class="btn sm danger" data-svu="' + v.id + '">Svuota</button>' : '') + '</div></div>';
    }).join('') + '</div></section>';
    // v3: ordini in arrivo e costi saliti
    var arr = S.ordini.filter(function (o) { return o.stato === 'inviato'; });
    if (arr.length && !n && !S.f) html += '<section class="ca-arr"><h3 class="h3">' + IX.truck + 'In arrivo<small>' + arr.length + '</small></h3>' + arr.map(function (o) {
      var bt = (o.righe || []).reduce(function (a, r) { return a + (+r.qta || 0); }, 0), gg = Math.floor((Date.now() - new Date(o.created_at).getTime()) / 864e5);
      return '<div class="pr-cr"><div><b>' + esc(o.fornitore || 'Fornitore') + '</b><small>' + bt + ' bottiglie · ' + (o.righe || []).map(function (r) { return r.qta + ' ' + esc(r.nome); }).join(', ') + ' · ordinato ' + (gg === 0 ? 'oggi' : gg === 1 ? 'ieri' : gg + ' giorni fa') + '</small></div>' + (can ? '<button class="btn sm pri" data-ric="' + o.id + '">Arrivato</button>' : '') + '</div>';
    }).join('') + '</section>';
    var cs = can ? costiSaliti() : [];
    if (cs.length && !n && !S.f) html += '<section class="ca-cs"><h3 class="h3">' + IX.up + 'Costi saliti<small>' + cs.length + '</small></h3><p class="hint">Il ricarico è sceso sotto ×' + String(obRic()).replace('.', ',') + ': ecco il prezzo per tornarci.</p>' + cs.map(function (c) {
      var v = vino(c.vino_id), cg = consigliato(v), pct = Math.round((c.costo_dopo / c.costo_prima - 1) * 100);
      return '<div class="pr-cr"><div><b>' + esc(titolo(v)) + '</b><small>costo ' + K.eur(c.costo_prima) + ' → ' + K.eur(c.costo_dopo) + ' (+' + pct + '%) · in carta ' + K.eur(v.prezzo) + ', ×' + String(ricarico(v)).replace('.', ',') + (c.nota ? ' · ' + esc(c.nota) : '') + '</small></div><button class="btn sm" data-prz="' + v.id + '">' + K.eur(cg.b) + '</button></div>';
    }).join('') + '</section>';
    // da riordinare: un tocco e l'ordine è pronto per ogni fornitore
    if (ord.length && !n && !S.f && can) html += '<button type="button" class="ca-ordb" id="ordB">' + IX.truck + '<span><b>' + ord.length + (ord.length === 1 ? ' vino da riordinare' : ' vini da riordinare') + '</b><small>' + ord.reduce(function (a, v) { return a + daOrdinare(v); }, 0) + ' bottiglie per tornare alla scorta ideale · ordine pronto per fornitore</small></span>' + IC.chev + '</button>';
    html += '<div class="srch">' + IC.search + '<input id="cQ" placeholder="Cerca etichetta, produttore, vitigno, regione" value="' + esc(S.q) + '" autocomplete="off"></div>' +
      '<div class="chips ca-f"><button type="button" class="chip' + (!S.f ? ' on' : '') + '" data-f="">Tutti</button>' + TIPI.map(function (t) { var c = S.vini.filter(function (v) { return v.tipologia === t[0]; }).length; return c ? '<button type="button" class="chip' + (S.f === t[0] ? ' on' : '') + '" data-f="' + t[0] + '">' + t[1] + '<em>' + c + '</em></button>' : ''; }).join('') +
      [['sotto', 'Sotto scorta', sc.length], ['aperte', 'Aperte', ap.length], ['presto', 'Finisce presto', S.vini.filter(function (v) { var g = giorniFine(v); return g != null && g <= 14; }).length], ['fermi', 'Fermi', S.vini.filter(function (v) { return fermo(v) != null; }).length], ['bere', 'Da bere', S.vini.filter(function (v) { return v.bottiglie > 0 && beva(v); }).length], ['margine', 'Ricarico basso', S.vini.filter(function (v) { var r = ricarico(v); return r != null && r < 2.5; }).length], ['prezzo', 'Senza prezzo', S.vini.filter(function (v) { return v.in_carta && v.prezzo == null; }).length]]
        .map(function (f) { return f[2] ? '<button type="button" class="chip' + (S.f === f[0] ? ' on' : '') + '" data-f="' + f[0] + '">' + f[1] + '<em>' + f[2] + '</em></button>' : ''; }).join('') + '</div>' +
      '<div class="ca-tools">' + (can ? '<button class="btn pri" id="vAdd">' + IC.plus + 'Etichetta</button><button class="btn" id="vDoc">' + IX.camera + 'Carico da foto</button><button class="btn" id="vInvB">' + IX.count + 'Inventario</button><button class="btn" id="vPrz">' + IC.euro + 'Prezzi</button>' : '') +
      '<label class="ca-sort">Ordina<select id="vOrd"><option value="tipo"' + (S.ord === 'tipo' ? ' selected' : '') + '>per tipologia</option><option value="giacenza"' + (S.ord === 'giacenza' ? ' selected' : '') + '>per giacenza</option><option value="rotazione"' + (S.ord === 'rotazione' ? ' selected' : '') + '>più venduti</option><option value="margine"' + (S.ord === 'margine' ? ' selected' : '') + '>margine</option><option value="posizione"' + (S.ord === 'posizione' ? ' selected' : '') + '>posizione</option></select></label></div>';
    var l = S.vini.filter(function (v) {
      var ok = !S.f || v.tipologia === S.f || (S.f === 'sotto' && sotto(v)) || (S.f === 'calice' && v.al_calice) || (S.f === 'aperte' && v.calici_aperti > 0) || (S.f === 'presto' && giorniFine(v) != null && giorniFine(v) <= 14) || (S.f === 'fermi' && fermo(v) != null) || (S.f === 'bere' && v.bottiglie > 0 && !!beva(v)) || (S.f === 'margine' && ricarico(v) != null && ricarico(v) < 2.5) || (S.f === 'prezzo' && v.in_carta && v.prezzo == null);
      return ok && (!n || cercaIn(v).indexOf(n) > -1);
    });
    if (S.ord === 'tipo') TIPI.forEach(function (t) {
      var g = l.filter(function (v) { return v.tipologia === t[0]; }); if (!g.length) return;
      html += '<h3 class="h3">' + t[1] + '<small>' + g.reduce(function (a, v) { return a + Math.max(0, v.bottiglie); }, 0) + ' bt</small></h3><div class="ca-list">' + g.map(card).join('') + '</div>';
    });
    else if (S.ord === 'posizione') {
      var pos = {}; l.forEach(function (v) { (pos[v.posizione || 'Senza posizione'] = pos[v.posizione || 'Senza posizione'] || []).push(v); });
      Object.keys(pos).sort().forEach(function (k) { html += '<h3 class="h3">' + esc(k) + '<small>' + pos[k].length + '</small></h3><div class="ca-list">' + pos[k].map(card).join('') + '</div>'; });
    } else {
      var key = { giacenza: function (v) { return v.bottiglie; }, rotazione: function (v) { return -(+rot(v).b30 || 0); }, margine: function (v) { return -(margine(v) || -1e6); } }[S.ord];
      html += '<div class="ca-list">' + l.slice().sort(function (a, b) { return key(a) - key(b) || a.nome.localeCompare(b.nome); }).map(card).join('') + '</div>';
    }
    if (!S.vini.length) html += K.empty(IC.bottle, 'Cantina vuota', can ? 'Aggiungi le etichette una per una, incolla la lista dei vini o fotografa la fattura del fornitore. Dalla home › Locale puoi caricare la sala demo con una cantina di prova.' : 'Il sommelier la compilerà presto.');
    else if (!l.length) html += '<p class="hint c">Nessun vino con questi filtri.</p>';
    if (can && S.vini.length) html += '<div class="row" style="margin:14px 0 0"><button class="btn" id="vImp">Incolla una lista</button></div>';
    el.innerHTML = html;
    q(el, '#cQ').oninput = function () { S.q = this.value; var p = this.selectionStart; K.view(); var x = K.$('cQ'); if (x) { x.focus(); x.setSelectionRange(p, p); } };
    qa(el, '[data-f]').forEach(function (b) { b.onclick = function () { S.f = S.f === b.dataset.f && b.dataset.f ? '' : b.dataset.f; K.view(); }; });
    qa(el, '[data-v]').forEach(function (c) { c.onclick = function (e) { if (e.target.closest('button')) return; vinoSheet(vino(c.dataset.v)); }; });
    qa(el, '[data-v2]').forEach(function (c) { c.onclick = function () { vinoSheet(vino(c.dataset.v2)); }; });
    qa(el, '[data-out]').forEach(function (b) { b.onclick = function () { uscita(vino(b.dataset.out)); }; });
    qa(el, '[data-in]').forEach(function (b) { b.onclick = function () { carico(vino(b.dataset.in)); }; });
    qa(el, '[data-cal]').forEach(function (b) { b.onclick = function () { var v = vino(b.dataset.cal); b.disabled = true; muovi(v, 'calice', 0, 1, 'Calice', 'Un calice di ' + v.nome); }; });
    qa(el, '[data-svu]').forEach(function (b) { b.onclick = function () { var v = vino(b.dataset.svu); if (!confirm('Svuotare la bottiglia aperta di ' + v.nome + ' (' + v.calici_aperti + ' calici)?')) return; muovi(v, 'rottura', 0, v.calici_aperti, 'Bottiglia aperta da troppo, svuotata', 'Bottiglia svuotata'); }; });
    q(el, '#vOrd').onchange = function () { S.ord = this.value; K.lsSet('ca_ord', S.ord); K.view(); };
    if (K.$('vAdd')) K.$('vAdd').onclick = function () { formSheet(null); };
    if (K.$('vImp')) K.$('vImp').onclick = importSheet;
    if (K.$('vDoc')) K.$('vDoc').onclick = docCarico;
    if (K.$('vInvB')) K.$('vInvB').onclick = inventario;
    if (K.$('vPrz')) K.$('vPrz').onclick = prezziSheet;
    qa(el, '[data-ric]').forEach(function (b) { b.onclick = function () { riceviSheet(S.ordini.filter(function (o) { return o.id === b.dataset.ric; })[0]); }; });
    qa(el, '[data-prz]').forEach(function (b) { b.onclick = function () { var v = vino(b.dataset.prz), cg = consigliato(v); K.patch('ca_vini', v.id, { prezzo: cg.b }).then(function () { K.toast(titolo(v) + ' a ' + K.eur(cg.b) + ' (×' + String(Math.round(cg.b / v.costo * 10) / 10).replace('.', ',') + ')'); return K.rpc('ca_sync_carta', { p_owner: S.ws }).catch(function () {}); }).then(K.reload).catch(K.fail); }; });
    qa(el, '[data-spi]').forEach(function (b) { b.onclick = function () { var v = vino(b.dataset.spi), sv = K.serviceNow(); b.disabled = true; K.rpc('br_spingi', { p_owner: S.ws, p_giorno: K.day(), p_servizio: sv, p_vino: v.id }).then(function () { K.toast(v.nome + ' tra i vini da proporre ' + (sv === 'pranzo' ? 'a pranzo' : 'stasera')); }).catch(function (e) { b.disabled = false; K.fail(e); }); }; });
    if (K.$('ordB')) K.$('ordB').onclick = ordineSheet;
  }
  function card(v) {
    var pct = v.calici_aperti ? Math.round(v.calici_aperti / v.calici_bottiglia * 100) : 0, gf = giorniFine(v), fe = fermo(v), ri = ricarico(v);
    return '<div class="ca-v' + (sotto(v) ? ' low' : '') + (v.bottiglie <= 0 ? ' out' : '') + '" data-v="' + v.id + '" style="--c:' + TCOL[v.tipologia] + '">' +
      '<div class="ca-b"><svg viewBox="0 0 24 40" aria-hidden="true"><path d="M9 1h6v9l3 5v23H6V15l3-5z" fill="var(--c)" opacity=".9"/><rect x="7" y="22" width="10" height="9" rx="1" fill="var(--card)" opacity=".85"/></svg></div>' +
      '<div class="ca-ci"><b>' + esc(titolo(v)) + '</b><small>' + esc(sub(v) || v.formato) + '</small>' +
      '<div class="ca-tags">' + (v.prezzo != null ? '<span>' + K.eur(v.prezzo) + (ri ? ' · ×' + String(ri).replace('.', ',') : '') + '</span>' : (v.in_carta ? '<span class="warn">senza prezzo</span>' : '')) + (v.al_calice ? '<span class="cal">' + IC.glass.replace(/width="22" height="22"/, 'width="12" height="12"') + (v.prezzo_calice != null ? K.eur(v.prezzo_calice) : 'calice') + (v.calici_aperti ? ' · ' + v.calici_aperti + ' nel collo' : '') + '</span>' : '') +
        (gf != null && gf <= 14 ? '<span class="warn">' + IX.hour + 'finisce in ~' + gf + (gf === 1 ? ' giorno' : ' giorni') + '</span>' : '') + (fe != null ? '<span class="still">ferma da ' + fe + ' giorni</span>' : '') + (v.bottiglie > 0 && beva(v) ? '<span class="warn">' + (beva(v) === 'oltre' ? 'oltre la finestra (' + v.bere_entro + ')' : 'da bere entro il ' + v.bere_entro) + '</span>' : '') + (inArrivo(v) ? '<span class="cal">' + IX.truck + inArrivo(v) + ' in arrivo</span>' : '') + (v.posizione ? '<span>' + esc(v.posizione) + '</span>' : '') + '</div>' +
      (pct ? '<i class="ca-open" style="--p:' + pct + '%"></i>' : '') + '</div>' +
      '<div class="ca-q"><b>' + v.bottiglie + '</b><small>' + (sotto(v) ? 'min ' + v.minimo : 'bt') + '</small></div>' +
      '<div class="ca-act"><button type="button" data-out="' + v.id + '" aria-label="Una bottiglia in meno">' + IC.minus + '</button>' + (K.can('edit') ? '<button type="button" data-in="' + v.id + '" aria-label="Carica">' + IC.plus + '</button>' : '') + '</div></div>';
  }
  // 1) l'ordine al fornitore: quanto serve per tornare alla scorta ideale, raggruppato per fornitore
  function ordineSheet() {
    var l = S.vini.filter(function (v) { return daOrdinare(v) > 0; }), by = {};
    l.forEach(function (v) { (by[v.fornitore || 'Fornitore da indicare'] = by[v.fornitore || 'Fornitore da indicare'] || []).push(v); });
    var qt = {}; l.forEach(function (v) { qt[v.id] = daOrdinare(v); });
    function testo(f) { return 'Buongiorno, ordine per ' + S.kname + ':\n' + by[f].map(function (v) { return '· ' + qt[v.id] + ' bt ' + titolo(v) + (v.produttore ? ' (' + v.produttore + ')' : '') + (v.formato && v.formato !== '0,75 l' ? ' ' + v.formato : ''); }).join('\n') + '\nGrazie!'; }
    K.sheet('<small class="sp-k">Da riordinare</small><h3 class="fd sp-h">Ordine ai fornitori</h3><p class="hint">Quantità per tornare alla scorta ideale (o al doppio del minimo). Correggile, poi manda il messaggio al fornitore.</p>' +
      Object.keys(by).sort().map(function (f) {
        return '<section class="ca-of"><h4 class="h3">' + esc(f) + '<small>' + by[f].length + '</small></h4>' + by[f].map(function (v) {
          return '<div class="ca-or"><span><b>' + esc(titolo(v)) + '</b><small>' + v.bottiglie + ' in cantina' + (v.minimo != null ? ' · min ' + v.minimo : '') + (giorniFine(v) != null ? ' · finisce in ~' + giorniFine(v) + ' gg' : '') + (v.costo != null ? ' · ' + K.eur(v.costo) + '/bt' : '') + '</small></span>' + K.stepper('oq' + v.id.slice(0, 8), qt[v.id], 0, 999) + '</div>';
        }).join('') + '<div class="row sp-acts"><button class="btn" data-cp="' + esc(f) + '">' + IC.share + 'Manda l’ordine</button></div></section>';
      }).join(''),
    function (sh) {
      l.forEach(function (v) { K.bindStepper(sh, 'oq' + v.id.slice(0, 8), function (x) { qt[v.id] = x; }); });
      qa(sh, '[data-cp]').forEach(function (b) { b.onclick = function () { var t = testo(b.dataset.cp); segnaOrdine(b.dataset.cp, by[b.dataset.cp], qt); if (navigator.share) navigator.share({ title: 'Ordine vini', text: t }).catch(function () {}); else if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { K.toast('Ordine copiato: incollalo nel messaggio al fornitore'); }); else prompt('Ordine', t); }; });
    }, { tall: l.length > 4 });
  }
  // 5) inventario veloce: tutte le etichette per posizione, si salva solo quello che cambia
  function inventario() {
    var pos = {}; S.vini.forEach(function (v) { (pos[v.posizione || 'Senza posizione'] = pos[v.posizione || 'Senza posizione'] || []).push(v); });
    K.sheet('<small class="sp-k">Inventario</small><h3 class="fd sp-h">Conta la cantina</h3><p class="hint">Scorri cella per cella e correggi solo dove il numero non torna. Si salvano solo le differenze, come movimenti «inventario».</p>' +
      Object.keys(pos).sort().map(function (k) {
        return '<h4 class="h3">' + esc(k) + '</h4>' + pos[k].map(function (v) { return '<div class="ca-or ca-ir" data-iv="' + v.id + '"><span><b>' + esc(titolo(v)) + '</b><small>' + esc(v.produttore || '') + '</small></span>' + K.stepper('iv' + v.id.slice(0, 8), v.bottiglie, 0, 9999) + '</div>'; }).join('');
      }).join(''),
    function (sh) {
      var diff = {}, foot = q(sh, '.sh-foot');
      function paint() { var n = Object.keys(diff).length; foot.hidden = false; foot.innerHTML = '<div class="sp-ft"><button class="btn pri" id="ivOk"' + (n ? '' : ' disabled') + '>' + IC.check + (n ? 'Salva ' + n + (n === 1 ? ' differenza' : ' differenze') : 'Nessuna differenza') + '</button></div>'; q(foot, '#ivOk').onclick = salva; }
      S.vini.forEach(function (v) { K.bindStepper(sh, 'iv' + v.id.slice(0, 8), function (x) { if (x !== v.bottiglie) diff[v.id] = x; else delete diff[v.id]; var r = q(sh, '[data-iv="' + v.id + '"]'); if (r) r.classList.toggle('chg', x !== v.bottiglie); paint(); }); });
      function salva() {
        var ids = Object.keys(diff); this.disabled = true;
        ids.reduce(function (p, id) { return p.then(function () { return K.rpc('ca_muovi', { p_vino: id, p_tipo: 'inventario', p_bottiglie: diff[id], p_nota: 'Inventario' }); }); }, Promise.resolve())
          .then(function () {
            var bt = ids.reduce(function (a, id) { return a + diff[id] - vino(id).bottiglie; }, 0), eu = ids.reduce(function (a, id) { return a + (diff[id] - vino(id).bottiglie) * (+vino(id).costo || 0); }, 0);
            K.closeSheet(); K.toast('Inventario salvato · scostamento ' + (bt > 0 ? '+' : '') + bt + ' bt' + (eu ? ' (' + (eu > 0 ? '+' : '−') + K.eur(Math.abs(Math.round(eu))) + ')' : '')); return K.reload();
          }).catch(K.fail);
      }
      paint();
    }, { tall: true });
  }
  // 7) carico dalla foto della fattura o del DDT: l'AI legge, abbini ai vini, il carico parte con il costo giusto
  function docCarico() {
    K.sheet('<small class="sp-k">Carico</small><h3 class="fd sp-h">Dalla fattura o dal DDT</h3><p class="hint">Fotografa il documento del fornitore (anche più pagine): leggo vini, bottiglie e costo, tu controlli gli abbinamenti, poi carico tutto insieme.</p>' +
      '<div class="pr-impb"><button class="btn pri" id="dF">' + IX.camera + 'Fotografa il documento</button><input type="file" id="dFile" accept="image/*" multiple hidden></div>',
    function (sh) {
      var f = q(sh, '#dFile');
      q(sh, '#dF').onclick = function () { f.value = ''; f.click(); };
      f.onchange = function () { var l = Array.prototype.slice.call(f.files || [], 0, 6); if (l.length) leggiDoc(l); };
    });
  }
  function norm(x) { return String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
  function trovaVino(r) {
    var n = norm(r.nome), p = norm(r.produttore), best = null, bs = 0;
    S.vini.forEach(function (v) {
      var m = norm(v.nome), sc = m === n ? 90 : (m.indexOf(n) > -1 || n.indexOf(m) > -1) ? 70 : 0;
      if (!sc) { var a = n.split(' ').filter(function (w) { return w.length > 2; }), b = m.split(' ').filter(function (w) { return w.length > 2; }), k = a.filter(function (w) { return b.indexOf(w) > -1; }).length; if (k) sc = Math.round(k / Math.max(a.length, b.length) * 70); }
      if (sc && p && norm(v.produttore) && (norm(v.produttore).indexOf(p) > -1 || p.indexOf(norm(v.produttore)) > -1)) sc += 15;
      if (sc && r.annata && v.annata && +r.annata === +v.annata) sc += 10;
      if (sc > bs) { bs = sc; best = v; }
    });
    return bs >= 45 ? best : null;
  }
  function leggiDoc(files) {
    var w = K.sheet('<small class="sp-k">Carico</small><h3 class="fd sp-h">Leggo il documento…</h3><div class="sp-rc-wait"><span class="spin"></span><p>Vini, bottiglie e costi: qualche secondo</p></div>');
    Promise.all(files.map(function (x) { return K.riduci(x); })).then(function (imgs) { return K.ai({ mode: 'vini', images: imgs, nomi: { vini: S.vini.map(function (v) { return v.nome; }) } }); })
      .then(function (j) { if (!K.$('sheet')) return; revisioneDoc(j.documento || {}, j.ocr || ''); })
      .catch(function (e) { if (K.$('sheet') !== w) return; q(w, '.sh-body').innerHTML = '<small class="sp-k">Carico</small><h3 class="fd sp-h">Non ci sono riuscito</h3><div class="notice bad">' + esc(e.message || String(e)) + '</div>'; });
  }
  function revisioneDoc(d, ocr) {
    var R = (d.righe || []).filter(function (r) { return r && r.nome; }).map(function (r) { var v = trovaVino(r); return { nome: r.nome, produttore: r.produttore || '', annata: r.annata || null, formato: r.formato || '0,75 l', qta: Math.max(0, Math.round(+r.qta || 0)), costo: r.prezzo != null ? +r.prezzo : null, vino_id: v ? v.id : 'nuovo', on: +r.qta > 0 }; });
    var nota = [d.numero ? 'Doc. ' + d.numero : '', d.fornitore || ''].filter(Boolean).join(' — ');
    K.closeSheet(true);
    K.sheet('', function (sh) {
      q(sh, '.sh-body').innerHTML = '<small class="sp-k">Carico' + (d.data ? ' · ' + esc(d.data) : '') + '</small><h3 class="fd sp-h">' + esc(d.fornitore || 'Documento letto') + '</h3>' +
        '<p class="hint">' + (R.length ? 'Controlla l’abbinamento di ogni riga (o «nuovo vino»), le bottiglie e il costo.' : 'Nessuna riga di vino trovata: rifai la foto più vicina.') + '</p>' +
        R.map(function (r, i) {
          return '<div class="sp-rc-r ca-dr"><input type="checkbox" data-k="' + i + '.on"' + (r.on ? ' checked' : '') + ' aria-label="Carica"><div class="sp-rc-m"><small>Letto: ' + esc([r.nome, r.produttore, r.annata, r.formato !== '0,75 l' ? r.formato : ''].filter(Boolean).join(' · ')) + '</small>' +
            '<select data-k="' + i + '.vino_id"><option value="nuovo"' + (r.vino_id === 'nuovo' ? ' selected' : '') + '>+ nuovo vino in cantina</option>' + S.vini.map(function (v) { return '<option value="' + v.id + '"' + (v.id === r.vino_id ? ' selected' : '') + '>' + esc(titolo(v)) + '</option>'; }).join('') + '</select></div>' +
            '<label class="sp-rc-n"><input inputmode="numeric" data-k="' + i + '.qta" value="' + r.qta + '"><small>bt</small></label><label class="sp-rc-n"><input inputmode="decimal" data-k="' + i + '.costo" value="' + (r.costo != null ? String(r.costo).replace('.', ',') : '') + '"><small>€/bt</small></label></div>';
        }).join('') + (ocr ? '<details class="sp-rc-ocr"><summary>Testo letto</summary><pre>' + esc(ocr) + '</pre></details>' : '');
      var foot = q(sh, '.sh-foot'); foot.hidden = !R.length;
      foot.innerHTML = '<div class="sp-ft"><button class="btn" id="dNo">Lascia stare</button><button class="btn pri" id="dOk">' + IC.plus + 'Carica in cantina</button></div>';
      q(foot, '#dNo').onclick = function () { K.closeSheet(); };
      sh.addEventListener('change', function (e) { var k = e.target && e.target.dataset && e.target.dataset.k; if (!k) return; var p = k.split('.'); R[+p[0]][p[1]] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; });
      q(foot, '#dOk').onclick = function () {
        var l = R.filter(function (r) { return r.on && Math.round(+r.qta) > 0; }); if (!l.length) { K.toast('Nessuna riga da caricare', true); return; }
        this.disabled = true; var nn = 0, bt = 0;
        l.reduce(function (p, r) {
          return p.then(function () {
            var c = K.num(r.costo), qn = Math.round(+r.qta);
            if (r.vino_id === 'nuovo') {
              var body = { id: K.uuid(), owner_id: S.ws, nome: r.nome, produttore: r.produttore || null, annata: parseInt(r.annata, 10) || null, formato: r.formato || '0,75 l', costo: c, fornitore: d.fornitore || null, in_carta: false, tipologia: 'rosso' };
              return K.rawRest('ca_vini', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: body }).then(function () { return K.rpc('ca_muovi', { p_vino: body.id, p_tipo: 'carico', p_bottiglie: qn, p_nota: nota || 'Carico da documento' }); });
            }
            var v = vino(r.vino_id), patch = {};
            if (c != null && c !== +v.costo) patch.costo = c;
            if (d.fornitore && !v.fornitore) patch.fornitore = d.fornitore;
            return (Object.keys(patch).length ? K.rawRest('ca_vini?id=eq.' + v.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: patch }) : Promise.resolve())
              .then(function () { return K.rpc('ca_muovi', { p_vino: v.id, p_tipo: 'carico', p_bottiglie: qn, p_nota: nota || 'Carico da documento' }); });
          }).then(function () { nn++; bt += Math.round(+r.qta); });
        }, Promise.resolve()).then(function () { return K.rpc('ca_sync_carta', { p_owner: S.ws }).catch(function () {}); })
          .then(function () { K.closeSheet(); K.toast('Caricate ' + bt + ' bottiglie (' + nn + (nn === 1 ? ' vino)' : ' vini)') + (l.some(function (r) { return r.vino_id === 'nuovo'; }) ? ': completa tipologia e prezzo dei vini nuovi' : '')); return K.reload(); })
          .catch(function (e) { K.fail(e); q(foot, '#dOk').disabled = false; });
      };
    }, { tall: true });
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
    var mv = S.mov.filter(function (m) { return m.vino_id === v.id; }).slice(0, 12), can = K.can('edit'), r = rot(v), gf = giorniFine(v), fe = fermo(v), ri = ricarico(v), mg = margine(v), mc = margineCalice(v), ga = apertaDa(v);
    var serv = [v.temperatura ? IX.therm + esc(v.temperatura) : '', v.bicchiere ? IC.glass.replace(/width="22" height="22"/, 'width="16" height="16"') + esc(v.bicchiere) : '', v.decantare ? IX.hour + 'da decantare' : ''].filter(Boolean);
    K.sheet('<small class="sp-k">' + esc((TIPI.filter(function (t) { return t[0] === v.tipologia; })[0] || [])[1] || '') + (v.posizione ? ' · ' + esc(v.posizione) : '') + '</small><h3 class="fd sp-h">' + esc(titolo(v)) + '</h3><p class="hint">' + esc(sub(v)) + (v.vitigno ? ' · ' + esc(v.vitigno) : '') + ' · ' + esc(v.formato) + (v.fornitore ? ' · da ' + esc(v.fornitore) : '') + (v.bere_entro ? ' · <b class="' + (beva(v) ? 'bad' : '') + '">da bere entro il ' + v.bere_entro + '</b>' : '') + '</p>' +
      '<div class="sp-facts"><span><b>' + v.bottiglie + '</b> bottiglie</span>' + (v.calici_aperti ? '<span><b>' + v.calici_aperti + '</b> calici aperti' + (ga != null ? ' da ' + ga + ' gg' : '') + '</span>' : '') + (v.costo != null ? '<span>costo <b>' + K.eur(v.costo) + '</b></span>' : '') + (v.prezzo != null ? '<span>carta <b>' + K.eur(v.prezzo) + '</b></span>' : '') + (v.al_calice && v.prezzo_calice != null ? '<span>calice <b>' + K.eur(v.prezzo_calice) + '</b></span>' : '') + '</div>' + consHTML(v) + costiHTML(v) +
      // numeri del sommelier: ricarico, margine, rotazione
      '<div class="ca-num"><span><small>ricarico</small><b class="' + (ri != null && ri < 2.5 ? 'bad' : '') + '">' + (ri != null ? '×' + String(ri).replace('.', ',') : '—') + '</b></span><span><small>margine a bottiglia</small><b>' + (mg != null ? K.eur(mg) : '—') + '</b></span>' + (mc != null ? '<span><small>margine al calice (bottiglia)</small><b>' + K.eur(mc) + '</b></span>' : '') +
        '<span><small>uscite in 30 giorni</small><b>' + (Math.round((+r.b30 || 0) * 10) / 10) + ' bt</b></span><span><small>' + (fe != null ? 'ferma da' : 'finisce in') + '</small><b class="' + (fe != null || (gf != null && gf <= 14) ? 'bad' : '') + '">' + (fe != null ? fe + ' gg' : gf != null ? '~' + gf + ' gg' : '—') + '</b></span></div>' +
      (serv.length || v.racconto ? '<div class="ca-serv"><h4 class="h3">Come si serve</h4>' + (serv.length ? '<p class="ca-sv">' + serv.map(function (x) { return '<span>' + x + '</span>'; }).join('') + '</p>' : '') + (v.racconto ? '<p class="ca-rac">' + esc(v.racconto) + '</p>' : '') + '</div>' : '') +
      '<div class="sp-ft"><button class="btn" id="vOut">' + IC.minus + 'Esce</button>' + (can ? '<button class="btn pri" id="vIn">' + IC.plus + 'Carico</button>' : '') + '</div>' +
      (can ? '<div class="sp-menu" style="margin-top:12px"><button type="button" id="vEd">' + IC.edit + '<span><b>Modifica l’etichetta</b><small>prezzi, calice, carta, fornitore, come si serve</small></span></button><button type="button" id="vInv">' + IC.list + '<span><b>Inventario</b><small>scrivi quante ce ne sono davvero</small></span></button><button type="button" id="vAnn">' + IC.plus + '<span><b>Nuova annata</b><small>' + (v.annata ? 'il ' + (+v.annata + 1) + ' ' : '') + 'eredita prezzi, servizio e racconto</small></span></button></div>' : '') +
      (mv.length ? '<h4 class="h3">Ultimi movimenti</h4><div class="panel sp-carta">' + mv.map(movRow).join('') + '</div>' : '') +
      (v.note ? '<p class="sp-note" style="margin-top:12px">' + esc(v.note) + '</p>' : ''),
    function (sh) {
      q(sh, '#vOut').onclick = function () { uscita(v); };
      if (q(sh, '#vIn')) q(sh, '#vIn').onclick = function () { carico(v); };
      if (q(sh, '#vEd')) q(sh, '#vEd').onclick = function () { formSheet(v); };
      if (q(sh, '#vAnn')) q(sh, '#vAnn').onclick = function () { var c = Object.assign({}, v); ['id', 'created_at', 'aperta_il'].forEach(function (k) { delete c[k]; }); c.annata = v.annata ? +v.annata + 1 : null; c.calici_aperti = 0; c.bere_entro = v.bere_entro ? +v.bere_entro + 1 : null; formSheet(null, c, v); };
      qa(sh, '[data-usa]').forEach(function (b) { b.onclick = function () { var cg = consigliato(v), body = b.dataset.usa === 'c' ? { prezzo_calice: cg.c } : { prezzo: cg.b }; K.patch('ca_vini', v.id, body).then(function () { Object.assign(v, body); K.closeSheet(); K.toast('Prezzo aggiornato'); return K.rpc('ca_sync_carta', { p_owner: S.ws }).catch(function () {}); }).then(K.reload).catch(K.fail); }; });
      if (q(sh, '#vInv')) q(sh, '#vInv').onclick = function () {
        K.sheet('<small class="sp-k">Inventario</small><h3 class="fd sp-h">' + esc(titolo(v)) + '</h3><div class="grid2"><label class="fld"><span>Bottiglie chiuse</span>' + K.stepper('iB', v.bottiglie, 0, 9999) + '</label><label class="fld"><span>Calici nella aperta</span>' + K.stepper('iC', v.calici_aperti, 0, v.calici_bottiglia) + '</label></div><button class="btn pri wide" id="iOk">Salva il conto</button>',
          function (s2) { K.bindStepper(s2, 'iB'); K.bindStepper(s2, 'iC'); q(s2, '#iOk').onclick = function () { muovi(v, 'inventario', K.stpVal(s2, 'iB'), K.stpVal(s2, 'iC'), 'Inventario', 'Inventario salvato'); }; });
      };
    }, { tall: mv.length > 3 });
  }
  function movRow(m) {
    if (m.tipo === 'costo') { var vv = vino(m.vino_id); return '<div class="sp-ci2 ca-m t-costo"><span class="sp-n"><b>Costo' + (S.tab === 'movimenti' && vv ? ' · ' + esc(titolo(vv)) : '') + '</b><small>' + esc(K.dayShort(K.day(new Date(m.at)))) + (m.nota ? ' · ' + esc(m.nota) : '') + '</small></span><span class="sp-p ' + (+m.costo_dopo > +m.costo_prima ? 'bad' : 'ok') + '">' + K.eur(m.costo_prima) + ' → ' + K.eur(m.costo_dopo) + '</span></div>'; }
    var v = vino(m.vino_id), d = m.bottiglie ? (m.bottiglie > 0 ? '+' : '') + m.bottiglie + ' bt' : '', c = m.calici ? (m.calici > 0 ? '+' : '') + m.calici + ' cal' : '';
    return '<div class="sp-ci2 ca-m t-' + m.tipo + '"><span class="sp-n"><b>' + MOV[m.tipo] + (S.tab === 'movimenti' && v ? ' · ' + esc(titolo(v)) : '') + '</b><small>' + esc(K.dayShort(K.day(new Date(m.at)))) + ' ' + K.hhmm(m.at) + (m.nota ? ' · ' + esc(m.nota) : '') + '</small></span><span class="sp-p">' + [d, c].filter(Boolean).join(' ') + '</span></div>';
  }
  function formSheet(v, preset, vecchia) {
    var d = v ? Object.assign({}, v) : preset ? Object.assign({}, preset) : { tipologia: S.f && S.f.length > 5 && S.f !== 'calice' ? S.f : 'rosso', formato: '0,75 l', calici_bottiglia: 6, in_carta: true, al_calice: false, bottiglie: 0 };
    function nf(k) { return d[k] != null ? String(d[k]).replace('.', ',') : ''; }
    K.sheet('<small class="sp-k">' + (v ? 'Etichetta' : 'Nuova etichetta') + '</small><h3 class="fd sp-h">' + (v ? esc(titolo(v)) : 'Un vino in più') + '</h3>' +
      K.fld('Nome del vino', '<input id="fN" maxlength="100" value="' + esc(d.nome || '') + '" placeholder="Es. Fiorduva">') +
      '<div class="grid2">' + K.fld('Produttore', '<input id="fP" maxlength="80" value="' + esc(d.produttore || '') + '">') + K.fld('Annata', '<input id="fA" inputmode="numeric" maxlength="4" value="' + esc(d.annata || '') + '" placeholder="s.a.">') + '</div>' +
      '<div class="grid2">' + K.fld('Denominazione', '<input id="fD" maxlength="80" value="' + esc(d.denominazione || '') + '" placeholder="DOC, DOCG…">') + K.fld('Regione', '<input id="fR" maxlength="40" value="' + esc(d.regione || '') + '">') + '</div>' +
      '<div class="grid2">' + K.fld('Vitigno', '<input id="fVi" maxlength="120" value="' + esc(d.vitigno || '') + '" placeholder="Aglianico, Fiano…">') + K.fld('Da bere entro', '<input id="fBe" inputmode="numeric" maxlength="4" value="' + esc(d.bere_entro || '') + '" placeholder="anno">') + '</div>' +
      '<label class="fld"><span>Tipologia</span></label>' + K.seg('fT', d.tipologia, TIPI.slice(0, 5)) +
      '<div class="grid2">' + K.fld('Formato', '<input id="fF" maxlength="20" value="' + esc(d.formato) + '">') + K.fld('Posizione', '<input id="fPo" maxlength="40" value="' + esc(d.posizione || '') + '" placeholder="Cella B2, frigo calici…">') + '</div>' +
      (!v ? '<label class="fld"><span>Bottiglie in cantina adesso</span>' + K.stepper('fB', 6, 0, 9999) + '</label>' : '') +
      '<div class="grid2">' + K.fld('Costo', '<input id="fC" inputmode="decimal" value="' + nf('costo') + '" placeholder="€">') + K.fld('Prezzo in carta', '<input id="fPr" inputmode="decimal" value="' + nf('prezzo') + '" placeholder="€">') + '</div>' +
      '<div class="grid2">' + K.fld('Scorta minima', '<input id="fM" inputmode="numeric" value="' + nf('minimo') + '" placeholder="bottiglie">') + K.fld('Scorta ideale', '<input id="fOb" inputmode="numeric" value="' + nf('obiettivo') + '" placeholder="per gli ordini">') + '</div>' +
      '<div class="grid2">' + K.fld('Fornitore', '<input id="fFo" maxlength="80" value="' + esc(d.fornitore || '') + '" list="fFoL"><datalist id="fFoL">' + S.vini.map(function (x) { return x.fornitore; }).filter(function (x, i, a) { return x && a.indexOf(x) === i; }).map(function (x) { return '<option value="' + esc(x) + '">'; }).join('') + '</datalist>') + '<label class="sp-chk" style="align-self:end"><input type="checkbox" id="fIc"' + (d.in_carta ? ' checked' : '') + '> In carta</label></div>' +
      '<label class="sp-chk"><input type="checkbox" id="fAc"' + (d.al_calice ? ' checked' : '') + '> Anche al calice</label>' +
      '<div class="grid2" id="fCal"' + (d.al_calice ? '' : ' hidden') + '>' + K.fld('Prezzo al calice', '<input id="fPc" inputmode="decimal" value="' + nf('prezzo_calice') + '" placeholder="€">') + K.fld('Calici a bottiglia', '<input id="fCb" inputmode="numeric" value="' + nf('calici_bottiglia') + '">') + '</div>' +
      '<h4 class="h3">Come si serve</h4><div class="grid2">' + K.fld('Temperatura', '<input id="fTe" maxlength="20" value="' + esc(d.temperatura || '') + '" placeholder="16-18 °C">') + K.fld('Bicchiere', '<input id="fBi" maxlength="40" value="' + esc(d.bicchiere || '') + '" placeholder="Borgogna, tulipano…">') + '</div>' +
      '<label class="sp-chk"><input type="checkbox" id="fDe"' + (d.decantare ? ' checked' : '') + '> Da decantare</label>' +
      K.fld('Come raccontarlo all’ospite', '<textarea id="fRa" rows="3" maxlength="500" placeholder="Il vigneto, il vitigno, una storia breve, con cosa lo proponi">' + esc(d.racconto || '') + '</textarea>') +
      K.fld('Note di degustazione', '<input id="fNo" maxlength="200" value="' + esc(d.note || '') + '">') +
      '<div class="row sp-acts"><button class="btn pri" id="fOk">' + (v ? 'Salva' : 'Aggiungi in cantina') + '</button>' + (v ? '<button class="btn danger" id="fDel">' + IC.trash + 'Elimina</button>' : '') + '</div>',
    function (sh) {
      K.bindSeg(sh, 'fT', function (x) { d.tipologia = x; });
      if (!v) K.bindStepper(sh, 'fB');
      q(sh, '#fAc').onchange = function () { q(sh, '#fCal').hidden = !this.checked; };
      q(sh, '#fOk').onclick = function () {
        var body = { nome: q(sh, '#fN').value.trim(), produttore: q(sh, '#fP').value.trim() || null, annata: parseInt(q(sh, '#fA').value, 10) || null, denominazione: q(sh, '#fD').value.trim() || null, regione: q(sh, '#fR').value.trim() || null,
          tipologia: d.tipologia, formato: q(sh, '#fF').value.trim() || '0,75 l', posizione: q(sh, '#fPo').value.trim() || null, costo: K.num(q(sh, '#fC').value), prezzo: K.num(q(sh, '#fPr').value), minimo: parseInt(q(sh, '#fM').value, 10),
          in_carta: q(sh, '#fIc').checked, al_calice: q(sh, '#fAc').checked, prezzo_calice: K.num(q(sh, '#fPc').value), calici_bottiglia: parseInt(q(sh, '#fCb').value, 10) || 6, note: q(sh, '#fNo').value.trim() || null,
          obiettivo: parseInt(q(sh, '#fOb').value, 10), vitigno: q(sh, '#fVi').value.trim() || null, bere_entro: parseInt(q(sh, '#fBe').value, 10) || null, fornitore: q(sh, '#fFo').value.trim() || null, temperatura: q(sh, '#fTe').value.trim() || null, bicchiere: q(sh, '#fBi').value.trim() || null, decantare: q(sh, '#fDe').checked, racconto: q(sh, '#fRa').value.trim() || null };
        if (isNaN(body.obiettivo)) body.obiettivo = null;
        if (isNaN(body.minimo)) body.minimo = null;
        if (!('vitigno' in (v || S.vini[0] || {}))) { if (!body.vitigno) delete body.vitigno; if (!body.bere_entro) delete body.bere_entro; }
        if (!body.nome) { q(sh, '#fN').focus(); return; }
        this.disabled = true;
        var p;
        if (v) p = K.rawRest('ca_vini?id=eq.' + v.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: body });
        else { body.id = K.uuid(); body.owner_id = S.ws; var b0 = K.stpVal(sh, 'fB'); p = K.rawRest('ca_vini', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: body }).then(function () { if (b0 > 0) return K.rpc('ca_muovi', { p_vino: body.id, p_tipo: 'carico', p_bottiglie: b0, p_nota: 'Prima giacenza' }); }); }
        p.then(function () { return K.rpc('ca_sync_carta', { p_owner: S.ws }).catch(function () {}); })
          .then(function () { if (vecchia && vecchia.bottiglie <= 0 && !vecchia.calici_aperti) return K.patch('ca_vini', vecchia.id, { in_carta: false, al_calice: false }).then(function () { return K.rpc('ca_sync_carta', { p_owner: S.ws }).catch(function () {}); }); })
          .then(function () { K.closeSheet(); K.toast(v ? 'Etichetta salvata' : vecchia ? 'Annata ' + (body.annata || '') + ' in cantina' + (vecchia.bottiglie <= 0 ? ', la vecchia esce dalla carta' : '; la vecchia resta finché non finisce') : body.nome + ' in cantina'); return K.reload(); })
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
    var nasc = !!K.lsGet('ca_nascondi'), op = K.lsGet('ca_carta_opz') || {};
    var l = S.vini.filter(function (v) { return (v.in_carta || v.al_calice) && (!nasc || v.bottiglie > 0 || v.calici_aperti > 0) && (!op.calici || v.al_calice); });
    var html = '<div class="ca-tools">' + (K.can('edit') ? '<button class="btn pri" id="sync">' + IC.sync + 'Aggiorna nel Servizio</button>' : '') + '<button class="btn" id="stampa">' + IC.print + 'Stampa</button><button class="btn" id="cShare">' + IC.share + 'Condividi</button></div>' +
      '<label class="sp-chk"><input type="checkbox" id="cNasc"' + (nasc ? ' checked' : '') + '> Nascondi i vini finiti</label>' +
      '<div class="chips ca-opz">' + [['calici', 'Solo al calice'], ['prezzi', 'Senza prezzi'], ['vitigno', 'Con il vitigno'], ['tipo', 'Per tipologia, non per regione']].map(function (x) { return '<button type="button" class="chip' + (op[x[0]] ? ' on' : '') + '" data-opz="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<p class="lead">Così la vede l’ospite. Le bottiglie finite spariscono dalla carta del Servizio da sole e tornano col carico.</p>';
    var cal = l.filter(function (v) { return v.al_calice && v.prezzo_calice != null; });
    html += '<article class="ca-carta' + (op.prezzi ? ' np' : '') + '" id="carta"><header><small>' + esc(S.kname) + '</small><h2>Carta dei vini</h2></header>';
    if (cal.length) html += '<section><h3>Al calice</h3>' + cal.map(function (v) { return riga(v, v.prezzo_calice, v.bottiglie <= 0 && !v.calici_aperti); }).join('') + '</section>';
    TIPI.forEach(function (t) {
      var g = l.filter(function (v) { return v.in_carta && v.tipologia === t[0]; }); if (!g.length) return;
      var reg = {}; g.forEach(function (v) { var k = op.tipo ? '' : v.regione || 'Altre regioni'; (reg[k] = reg[k] || []).push(v); });
      html += '<section><h3>' + t[1] + '</h3>' + Object.keys(reg).sort().map(function (r) { return (Object.keys(reg).length > 1 ? '<h4>' + esc(r) + '</h4>' : '') + reg[r].map(function (v) { return riga(v, v.prezzo, v.bottiglie <= 0); }).join(''); }).join('') + '</section>';
    });
    html += '</article>';
    if (!l.length) html = K.empty(IC.glass, 'Carta vuota', 'I vini segnati «in carta» o «al calice» compaiono qui.');
    el.innerHTML = html;
    if (K.$('sync')) K.$('sync').onclick = function () { K.rpc('ca_sync_carta', { p_owner: S.ws }).then(function (n) { K.toast(n + ' voci aggiornate nella carta del Servizio'); }).catch(K.fail); };
    if (K.$('cNasc')) K.$('cNasc').onchange = function () { K.lsSet('ca_nascondi', this.checked); K.view(); };
    qa(el, '[data-opz]').forEach(function (b) { b.onclick = function () { op[b.dataset.opz] = !op[b.dataset.opz]; K.lsSet('ca_carta_opz', op); K.view(); }; });
    if (K.$('cShare')) K.$('cShare').onclick = function () {
      var t = 'Carta dei vini · ' + S.kname + '\n', cal2 = l.filter(function (v) { return v.al_calice && v.prezzo_calice != null; });
      if (cal2.length) t += '\nAL CALICE\n' + cal2.map(function (v) { return titolo(v) + (v.produttore ? ' — ' + v.produttore : '') + (op.vitigno && v.vitigno ? ' (' + v.vitigno + ')' : '') + (op.prezzi ? '' : ' · ' + K.eur(v.prezzo_calice)); }).join('\n') + '\n';
      TIPI.forEach(function (tp) { var g = l.filter(function (v) { return v.in_carta && v.tipologia === tp[0]; }); if (g.length) t += '\n' + tp[1].toUpperCase() + '\n' + g.map(function (v) { return titolo(v) + (v.produttore ? ' — ' + v.produttore : '') + (op.vitigno && v.vitigno ? ' (' + v.vitigno + ')' : '') + (v.prezzo != null && !op.prezzi ? ' · ' + K.eur(v.prezzo) : ''); }).join('\n') + '\n'; });
      if (navigator.share) navigator.share({ title: 'Carta dei vini', text: t }).catch(function () {}); else if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { K.toast('Carta copiata'); }); else prompt('Carta dei vini', t);
    };
    if (K.$('stampa')) K.$('stampa').onclick = function () { document.body.classList.add('ca-print'); window.print(); setTimeout(function () { document.body.classList.remove('ca-print'); }, 500); };
  }
  function riga(v, prezzo, finito) {
    return '<div class="ca-r' + (finito ? ' fin' : '') + '"><div><b>' + esc(v.nome) + (v.annata ? ' <span>' + v.annata + '</span>' : '') + '</b><small>' + esc([v.produttore, v.denominazione, (K.lsGet('ca_carta_opz') || {}).vitigno ? v.vitigno : ''].filter(Boolean).join(' · ')) + '</small></div><i></i><em>' + (prezzo != null ? K.eur(prezzo).replace('€ ', '') : '') + '</em></div>';
  }

  /* ══════════════ MOVIMENTI ══════════════ */
  function viewMov(el) {
    var gg = {}; S.mov.forEach(function (m) { var k = K.day(new Date(m.at)); (gg[k] = gg[k] || []).push(m); });
    var keys = Object.keys(gg).sort().reverse();
    var ven = S.mov.filter(function (m) { return m.tipo === 'vendita' || m.tipo === 'calice'; }), car = S.mov.filter(function (m) { return m.tipo === 'carico'; });
    var html = '<div class="sp-facts"><span><b>' + -ven.reduce(function (a, m) { return a + m.bottiglie; }, 0) + '</b> bottiglie uscite</span><span><b>' + car.reduce(function (a, m) { return a + m.bottiglie; }, 0) + '</b> caricate</span><span>ultimi 60 giorni</span></div>';
    // i più venduti degli ultimi 30 giorni (calici compresi, in bottiglie)
    var top = S.vini.filter(function (v) { return +rot(v).b30 > 0; }).sort(function (a, b) { return rot(b).b30 - rot(a).b30; }).slice(0, 6), mx = top.length ? +rot(top[0]).b30 : 1;
    if (top.length) html += '<h3 class="h3">' + IX.up + 'I più venduti<small>30 giorni</small></h3><div class="panel ca-top">' + top.map(function (v) { var b = +rot(v).b30; return '<div class="ca-tr" style="--p:' + Math.round(b / mx * 100) + '%;--c:' + TCOL[v.tipologia] + '"><span><b>' + esc(titolo(v)) + '</b><small>' + (v.prezzo != null ? '~' + K.eur(Math.round(b * v.prezzo)) + ' in carta' : '') + '</small></span><em>' + String(Math.round(b * 10) / 10).replace('.', ',') + ' bt</em></div>'; }).join('') + '</div>';
    html += analisiHTML();
    html += keys.map(function (k) { return '<h3 class="h3">' + esc(K.dayLong(k)) + '<small>' + gg[k].length + '</small></h3><div class="panel sp-carta">' + gg[k].map(movRow).join('') + '</div>'; }).join('') || K.empty(IC.list, 'Nessun movimento', 'Carichi, vendite dal Servizio, calici e rotture compaiono qui.');
    el.innerHTML = html;
  }

  /* ── v3: analisi della cantina (Movimenti) ── */
  function analisiHTML() {
    var h = '', con = S.vini.filter(function (v) { return margine(v) != null && +rot(v).b30 > 0; });
    var mg = con.reduce(function (a, v) { return a + margine(v) * rot(v).b30; }, 0);
    var red = con.slice().sort(function (a, b) { return margine(b) * rot(b).b30 - margine(a) * rot(a).b30; }).slice(0, 5);
    var fermi = S.vini.filter(function (v) { return v.bottiglie > 0 && !(+rot(v).b90 > 0) && +v.costo > 0; }).sort(function (a, b) { return b.bottiglie * b.costo - a.bottiglie * a.costo; });
    var cap = fermi.reduce(function (a, v) { return a + v.bottiglie * v.costo; }, 0);
    var inv = S.mov.filter(function (m) { return m.tipo === 'inventario'; }), conte = {};
    inv.forEach(function (m) { var k = K.day(new Date(m.at)), v = vino(m.vino_id); var c = conte[k] = conte[k] || { bt: 0, eu: 0, l: [] }; var bt = m.bottiglie + (v ? m.calici / (v.calici_bottiglia || 6) : 0); c.bt += bt; c.eu += m.valore != null ? +m.valore : v ? bt * (+v.costo || 0) : 0; if (v) c.l.push({ v: v, bt: bt }); });
    var spr = S.mov.filter(function (m) { return m.tipo === 'rottura' && m.calici < 0 && !m.bottiglie; }), sprC = spr.reduce(function (a, m) { return a - m.calici; }, 0), sprE = spr.reduce(function (a, m) { return a - (+m.valore || 0); }, 0);
    if (!con.length && !fermi.length && !inv.length && !spr.length) return '';
    h += '<h3 class="h3">' + IX.up + 'Analisi<small>30 giorni</small></h3><div class="ca-an">' +
      '<div><small>Margine generato</small><b>' + K.eur(Math.round(mg)) + '</b><span>vendite × (prezzo − costo)</span></div>' +
      '<div><small>Capitale fermo</small><b class="' + (cap > 0 ? 'bad' : '') + '">' + K.eur(Math.round(cap)) + '</b><span>' + fermi.length + (fermi.length === 1 ? ' vino mai venduto' : ' vini mai venduti') + ' in 90 giorni</span></div>' +
      (spr.length ? '<div><small>Calici buttati</small><b class="bad">' + sprC + '</b><span>' + K.eur(Math.round(sprE)) + ' al costo, 60 giorni</span></div>' : '') + '</div>';
    if (red.length) h += '<div class="panel sp-carta ca-red"><p class="ca-anh">Quelli che rendono di più</p>' + red.map(function (v) { return '<div class="sp-ci2"><span class="sp-n"><b>' + esc(titolo(v)) + '</b><small>' + (Math.round(rot(v).b30 * 10) / 10) + ' bt · ' + K.eur(margine(v)) + ' a bottiglia</small></span><span class="sp-p">' + K.eur(Math.round(margine(v) * rot(v).b30)) + '</span></div>'; }).join('') + '</div>';
    if (fermi.length) h += '<div class="panel sp-carta ca-red"><p class="ca-anh">Fermi: da proporre o da non ricomprare</p>' + fermi.slice(0, 5).map(function (v) { return '<div class="sp-ci2"><span class="sp-n"><b>' + esc(titolo(v)) + '</b><small>' + v.bottiglie + ' bt' + (fermo(v) != null ? ' · ferma da ' + fermo(v) + ' giorni' : '') + '</small></span><span class="sp-p">' + K.eur(Math.round(v.bottiglie * v.costo)) + '</span></div>'; }).join('') + '</div>';
    var ks = Object.keys(conte).sort().reverse();
    if (ks.length) h += '<div class="panel sp-carta ca-red"><p class="ca-anh">Scostamenti d’inventario: quello che le conte hanno trovato in più o in meno</p>' + ks.slice(0, 4).map(function (k) {
      var c = conte[k], bt = Math.round(c.bt * 10) / 10;
      return '<div class="sp-ci2"><span class="sp-n"><b>Conta del ' + esc(K.dayShort(k)) + '</b><small>' + c.l.filter(function (x) { return Math.abs(x.bt) >= .1; }).map(function (x) { return esc(x.v.nome) + ' ' + (x.bt > 0 ? '+' : '') + (Math.round(x.bt * 10) / 10); }).join(' · ') + '</small></span><span class="sp-p ' + (bt < 0 ? 'bad' : '') + '">' + (bt > 0 ? '+' : '') + String(bt).replace('.', ',') + ' bt' + (c.eu ? '<small>' + (c.eu > 0 ? '+' : '−') + K.eur(Math.abs(Math.round(c.eu))) + '</small>' : '') + '</span></div>';
    }).join('') + '</div>';
    return h;
  }
  /* ── v3: prezzo consigliato e storia dei costi nella scheda ── */
  function consHTML(v) {
    var cg = consigliato(v); if (!cg || !K.can('edit')) return '';
    var okB = v.prezzo != null && Math.abs(v.prezzo - cg.b) < 1, okC = !v.al_calice || (v.prezzo_calice != null && Math.abs(v.prezzo_calice - cg.c) < .5);
    if (okB && okC) return '';
    return '<div class="ca-cons">' + IC.euro + '<span>Al tuo ricarico (×' + String(obRic()).replace('.', ',') + '): <b>' + K.eur(cg.b) + '</b> la bottiglia' + (v.al_calice ? ', <b>' + K.eur(cg.c) + '</b> il calice' : '') + '</span>' +
      (!okB ? '<button type="button" class="btn sm" data-usa="b">Usa ' + K.eur(cg.b) + '</button>' : '') + (!okC ? '<button type="button" class="btn sm" data-usa="c">Calice ' + K.eur(cg.c) + '</button>' : '') + '</div>';
  }
  function costiHTML(v) {
    var l = S.costi.filter(function (c) { return c.vino_id === v.id; }); if (!l.length) return '';
    return '<div class="ca-cst"><small>Storia del costo</small>' + l.slice(0, 5).map(function (c) { return '<span><b>' + K.eur(c.costo_prima) + ' → ' + K.eur(c.costo_dopo) + '</b> ' + esc(K.dayShort(K.day(new Date(c.at)))) + (c.nota ? ' · ' + esc(c.nota) : '') + '</span>'; }).join('') + '</div>';
  }
  // i prezzi da rivedere: chi è lontano dal ricarico scelto; si sistemano tutti insieme
  function prezziSheet() {
    var r = obRic(), can = K.can('admin');
    function lista() { return S.vini.filter(function (v) { var cg = consigliato(v); return cg && v.in_carta && (v.prezzo == null || Math.abs(v.prezzo - cg.b) >= Math.max(2, cg.b * .06)); }); }
    K.sheet('<small class="sp-k">Carta dei vini</small><h3 class="fd sp-h">Prezzi da rivedere</h3><p class="hint">Il ricarico che volete tenere (prezzo ÷ costo). Il prezzo consigliato è arrotondato; il calice sta un po’ sopra la bottiglia divisa.</p>' +
      K.seg('rR', String(r), [['2.5', '×2,5'], ['3', '×3'], ['3.5', '×3,5'], ['4', '×4']]) + '<div id="rL"></div>', function (sh) {
      var sel = {};
      function paint() {
        var l = lista(); sel = {}; l.forEach(function (v) { sel[v.id] = 1; });
        q(sh, '#rL').innerHTML = l.length ? '<div class="panel sp-carta">' + l.map(function (v) { var cg = consigliato(v); return '<label class="sp-ci2 ca-rp"><input type="checkbox" data-sel="' + v.id + '" checked><span class="sp-n"><b>' + esc(titolo(v)) + '</b><small>costo ' + K.eur(v.costo) + ' · ora ' + (v.prezzo != null ? K.eur(v.prezzo) + ' (×' + String(ricarico(v)).replace('.', ',') + ')' : 'senza prezzo') + '</small></span><span class="sp-p">' + K.eur(cg.b) + '</span></label>'; }).join('') + '</div><button class="btn pri wide" id="rOk">Applica ai selezionati</button>' : '<p class="hint c">' + IC.check + ' Tutti i prezzi in carta sono in linea con ×' + String(obRic()).replace('.', ',') + '.</p>';
        qa(sh, '[data-sel]').forEach(function (c) { c.onchange = function () { if (c.checked) sel[c.dataset.sel] = 1; else delete sel[c.dataset.sel]; }; });
        if (q(sh, '#rOk')) q(sh, '#rOk').onclick = function () {
          var ids = Object.keys(sel); if (!ids.length) return; this.disabled = true;
          Promise.all(ids.map(function (id) { return K.patch('ca_vini', id, { prezzo: consigliato(vino(id)).b }); })).then(function () { return K.rpc('ca_sync_carta', { p_owner: S.ws }).catch(function () {}); })
            .then(function () { K.closeSheet(); K.toast(ids.length + (ids.length === 1 ? ' prezzo aggiornato' : ' prezzi aggiornati') + ', anche nel Servizio'); return K.reload(); }).catch(K.fail);
        };
      }
      K.bindSeg(sh, 'rR', function (x) {
        S.imp = Object.assign({}, S.imp, { ricarico: +x }); paint();
        if (can) K.rest('sala_moduli?on_conflict=owner_id,module_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: { owner_id: S.ws, module_id: 'cantina', settings: S.imp, updated_at: new Date().toISOString() } }).catch(function () {});
      });
      paint();
    }, { tall: true });
  }
  // l'ordine mandato al fornitore resta «in arrivo» finché non arriva (e non si propone di nuovo)
  function segnaOrdine(f, l, qt) {
    if (!K.can('edit')) return;
    var o = { id: K.uuid(), owner_id: S.ws, fornitore: f === 'Fornitore da indicare' ? null : f, righe: l.filter(function (v) { return qt[v.id] > 0; }).map(function (v) { return { vino_id: v.id, nome: titolo(v), qta: qt[v.id] }; }), stato: 'inviato' };
    if (!o.righe.length) return;
    K.post('ca_ordini', o).then(function () { S.ordini.unshift(Object.assign({ created_at: new Date().toISOString() }, o)); K.view(); }).catch(function () {});
  }
  function riceviSheet(o) {
    if (!o) return;
    K.sheet('<small class="sp-k">Ordine · ' + esc(o.fornitore || 'Fornitore') + '</small><h3 class="fd sp-h">È arrivato</h3><p class="hint">Correggi le quantità arrivate davvero e, se è cambiato, il costo. Le bottiglie entrano in cantina con un tocco.</p>' +
      (o.righe || []).map(function (r, i) { var v = vino(r.vino_id); return '<div class="ca-or ca-ri"><span><b>' + esc(r.nome) + '</b><small>ordinate ' + r.qta + (v && v.costo != null ? ' · costo ' + K.eur(v.costo) : '') + '</small></span><input class="ca-rc" data-rc="' + i + '" inputmode="decimal" placeholder="costo" aria-label="Costo nuovo">' + K.stepper('rq' + i, r.qta, 0, 999) + '</div>'; }).join('') +
      '<div class="row sp-acts"><button class="btn" id="oNo">Annulla l’ordine</button><button class="btn pri" id="oOk">' + IC.check + 'Carica in cantina</button></div>', function (sh) {
      (o.righe || []).forEach(function (r, i) { K.bindStepper(sh, 'rq' + i); });
      q(sh, '#oOk').onclick = function () {
        var righe = (o.righe || []).map(function (r, i) { var c = K.num(q(sh, '[data-rc="' + i + '"]').value); return Object.assign({}, r, { qta: K.stpVal(sh, 'rq' + i) }, c ? { costo: c } : {}); });
        this.disabled = true;
        K.rpc('ca_ricevi', { p_ordine: o.id, p_righe: righe }).then(function (n) { K.closeSheet(); K.toast(n + ' bottiglie caricate da ' + (o.fornitore || 'fornitore')); return K.reload(); }).catch(function (e) { K.fail(e); q(sh, '#oOk').disabled = false; });
      };
      q(sh, '#oNo').onclick = function () { if (!confirm('Annullare l’ordine a ' + (o.fornitore || 'fornitore') + '?')) return; K.patch('ca_ordini', o.id, { stato: 'annullato' }).then(function () { K.closeSheet(); K.toast('Ordine annullato'); return K.reload(); }).catch(K.fail); };
    });
  }

  K.badges = function () { K.badge('cantina', S.vini.filter(function (v) { return sotto(v) || stanca(v); }).length, true); };
  K.start({
    load: load, realtime: ['ca_vini', 'ca_movimenti', 'ca_ordini'],
    snapshot: function () { return { vini: S.vini, mov: S.mov, rot: S.rot, costi: S.costi, ordini: S.ordini, imp: S.imp }; },
    restore: function (c) { if (c) { S.vini = c.vini || []; S.mov = c.mov || []; S.rot = c.rot || {}; S.costi = c.costi || []; S.ordini = c.ordini || []; S.imp = c.imp || {}; } },
    hasData: function () { return S.vini.length; },
    views: { cantina: viewCantina, carta: viewCarta, movimenti: viewMov }
  });
})();
