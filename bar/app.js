/* ═══════════════════════════════════════════════════════════════════
   SALA PRO — modulo BAR
   Bottiglie   distillati, aperitivi, vermouth, liquori, birre e bibite: bottiglie piene e livello di quella aperta
               (a decimi), sotto scorta, finisce tra…, ordine al fornitore, conta veloce, uscite e carichi
   Drink       la drink list con le ricette in cl: costo, costo % sul prezzo, margine, venduti; scheda per il barman
               (metodo, bicchiere, ghiaccio, guarnizione, racconto); carta del bar da stampare; va nel Servizio da sola
   Bicchieri   bicchieri e attrezzi: quantità, rotture con il costo, conta
   Movimenti   carichi, dosi versate (anche dalle comande e dal room dining), rotture, conte; i più versati
   Database: bar/supabase/schema.sql (ba_stato, ba_muovi, ba_sync_carta, ba_bic_muovi).
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var I = function (d, w) { return '<svg viewBox="0 0 24 24" width="' + (w || 22) + '" height="' + (w || 22) + '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
  var K = SPKit({ mod: 'bar', prefix: 'ba_', cache: true, tabs: ['bar', 'drink', 'bicchieri', 'movimenti'],
    titles: { bar: 'Bar', drink: 'Drink list', bicchieri: 'Bicchieri', movimenti: 'Movimenti' }, tabLbl: { bar: 'Bottiglie', drink: 'Drink', bicchieri: 'Bicchieri', movimenti: 'Movimenti' },
    icons: { tab_bar: I('<path d="M10 2.5h4M10.5 2.5v4.5L8.5 10v10.5h7V10l-2-3V2.5"/><path d="M8.5 14h7"/>'), tab_drink: I('<path d="M5 4h14l-7 8z"/><path d="M12 12v7.5M8.5 20.5h7"/><path d="M15.5 4l2.5-2"/>'),
      tab_bicchieri: I('<path d="M6.5 4h11l-1.4 15.2a1.4 1.4 0 0 1-1.4 1.3H9.3a1.4 1.4 0 0 1-1.4-1.3z"/><path d="M7.2 10h9.6"/>'), tab_movimenti: I('<path d="M4 7h13l-3-3M20 17H7l3 3"/>') } });
  if (K.dead) return;
  var S = K.S, esc = K.esc, IC = K.IC, q = K.q, qa = K.qa;
  S.bt = []; S.dr = []; S.bic = []; S.mov = []; S.bmov = []; S.cons = {}; S.ven = {}; S.venB = {}; S.q = ''; S.f = ''; S.fd = '';
  var IX = { truck: I('<path d="M3 6h11v10H3zM14 9h4l3 3v4h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>', 18), count: I('<path d="M5 4h14v16H5z"/><path d="M9 8h6M9 12h6M9 16h3"/>', 18),
    up: I('<path d="M4 17l6-6 4 4 6-7"/><path d="M14 8h6v6"/>', 16), crack: I('<path d="M6.5 4h11l-1.4 15.2a1.4 1.4 0 0 1-1.4 1.3H9.3a1.4 1.4 0 0 1-1.4-1.3z"/><path d="M11 4l1.5 4-2 3 2 3"/>', 16),
    hour: I('<path d="M7 3h10M7 21h10M8 3c0 4.5 8 5.5 8 9s-8 4.5-8 9M16 3c0 4.5-8 5.5-8 9"/>', 12), shake: I('<path d="M8 8h8l-1 13H9z"/><path d="M9 8l.5-3h5l.5 3"/><path d="M10.5 5V3h3v2"/>', 16),
    ice: I('<rect x="5" y="5" width="9" height="9" rx="1.5"/><rect x="10" y="10" width="9" height="9" rx="1.5"/>', 16), leaf: I('<path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14z"/><path d="M5 19l7-7"/>', 16) };
  var CAT = [['gin', 'Gin'], ['vodka', 'Vodka'], ['rum', 'Rum'], ['whisky', 'Whisky'], ['tequila', 'Tequila e mezcal'], ['brandy', 'Brandy e cognac'], ['aperitivo', 'Aperitivi e bitter'], ['vermouth', 'Vermouth'],
    ['amaro', 'Amari'], ['liquore', 'Liquori'], ['vino', 'Vini e bollicine'], ['birra', 'Birre'], ['bibita', 'Bibite e toniche'], ['sciroppo', 'Sciroppi'], ['altro', 'Altro']];
  var CCOL = { gin: '#6FA8C0', vodka: '#A9B7C6', rum: '#B06A2C', whisky: '#C68A3A', tequila: '#C9B260', brandy: '#9A4F2A', aperitivo: '#E0573A', vermouth: '#8B2A3A', amaro: '#5A4632', liquore: '#E2BE3C', vino: '#C9B458', birra: '#E1A93B', bibita: '#7FB8A3', sciroppo: '#D08AA0', altro: '#8A8F86' };
  var METODI = [['build', 'Build'], ['shake', 'Shake'], ['stir', 'Stir'], ['muddle', 'Muddle'], ['blend', 'Blend'], ['throw', 'Throw']];
  var GTIPI = [['tumbler', 'Tumbler'], ['highball', 'Highball'], ['coppa', 'Coppa'], ['martini', 'Martini'], ['calice', 'Calice'], ['flute', 'Flute'], ['tiki', 'Tiki'], ['shot', 'Shot'], ['mug', 'Mug'], ['brocca', 'Brocca'], ['attrezzo', 'Attrezzo'], ['altro', 'Altro']];
  var MOV = { carico: 'Carico', vendita: 'Versato', rottura: 'Rotta', omaggio: 'Omaggio', uso: 'Uso interno', inventario: 'Conta' };
  function catNome(c) { return (CAT.filter(function (x) { return x[0] === c; })[0] || [0, 'Altro'])[1]; }
  function n2(x) { return String(Math.round(x * 100) / 100).replace('.', ','); }
  function load() {
    return K.rpc('ba_stato', { p_owner: S.ws }).then(function (d) {
      S.bt = d.bottiglie || []; S.dr = d.drink || []; S.bic = d.bicchieri || []; S.mov = d.movimenti || []; S.bmov = d.bic_mov || [];
      S.cons = {}; (d.consumo || []).forEach(function (c) { S.cons[c.bottiglia_id] = c; });
      S.ven = {}; S.venB = {}; (d.venduti || []).forEach(function (v) { if (v.drink_id) S.ven[v.drink_id] = +v.qta; if (v.bott_id) S.venB[v.bott_id] = +v.qta; });
    });
  }
  function bott(id) { return S.bt.filter(function (b) { return b.id === id; })[0]; }
  function drink(id) { return S.dr.filter(function (d) { return d.id === id; })[0]; }
  function bic(id) { return S.bic.filter(function (g) { return g.id === id; })[0]; }
  function tot(b) { return (+b.piene || 0) + (+b.aperta || 0); }
  function sotto(b) { return b.minimo != null && tot(b) <= +b.minimo; }
  function cons(b) { return S.cons[b.id] || { b30: 0, b90: 0, ultima: null }; }
  function giorniFine(b) { var r = +cons(b).b30; return r > 0 && tot(b) > 0 ? Math.round(tot(b) / (r / 30)) : null; }
  function daOrdinare(b) { var ob = b.obiettivo != null ? +b.obiettivo : b.minimo != null ? Math.max(+b.minimo * 2, +b.minimo + 2) : null; var gf = giorniFine(b); return ob != null && tot(b) < ob && (sotto(b) || (gf != null && gf <= 10)) ? Math.ceil(ob - tot(b)) : 0; }
  function unita(b, n) { return b.misura === 'pz' ? (n === 1 ? 'pezzo' : 'pezzi') : (n === 1 ? 'bottiglia' : 'bottiglie'); }
  // costo di una dose (o di un pezzo) e ricarico del liscio
  function costoDose(b) { return b.costo == null ? null : b.misura === 'pz' ? +b.costo : +b.costo / +b.formato * +b.dose; }
  // il costo di un drink dalle bottiglie (e dagli ingredienti senza bottiglia, col loro costo)
  function costoDrink(d) {
    var c = 0, manca = [];
    (d.ingredienti || []).forEach(function (x) {
      var b = x.b ? bott(x.b) : null;
      if (b) { if (b.costo == null) { manca.push(b.nome); return; } c += b.misura === 'pz' ? (+x.pz || 1) * +b.costo : (+x.cl || +b.dose) / +b.formato * +b.costo; }
      else if (x.costo != null) c += +x.costo;
    });
    return { costo: Math.round(c * 100) / 100, manca: manca };
  }
  function pct(d) { var c = costoDrink(d).costo; return d.prezzo > 0 && c > 0 ? Math.round(c / d.prezzo * 100) : null; }
  function pctCls(p) { return p == null ? '' : p <= 20 ? 'ok' : p <= 28 ? 'mid' : 'bad'; }
  function finiti(d) { return (d.ingredienti || []).map(function (x) { return x.b ? bott(x.b) : null; }).filter(function (b) { return b && tot(b) <= 0; }); }
  function dosa(x) { var b = x.b ? bott(x.b) : null; return b && b.misura === 'pz' ? (+x.pz || 1) + ' pz' : x.cl ? n2(+x.cl) + ' cl' : ''; }
  function ingLine(d) { return (d.ingredienti || []).map(function (x) { var b = x.b ? bott(x.b) : null; return (b ? b.nome : x.nome) + (dosa(x) ? ' ' + dosa(x) : ''); }).join(' · '); }
  function sync() { return K.can('edit') || S.role === 'barman' ? K.rpc('ba_sync_carta', { p_owner: S.ws }).catch(function () {}) : Promise.resolve(); }
  var CAN = function () { return K.can('edit') || S.role === 'barman'; };
  // la bottiglia disegnata, piena fino al livello della bottiglia aperta
  function bottSvg(b) {
    var liv = b.misura === 'pz' ? (tot(b) > 0 ? 1 : 0) : (+b.aperta > 0 ? +b.aperta : tot(b) > 0 ? 1 : 0), id = 'bk' + b.id.replace(/[^a-z0-9]/gi, '').slice(0, 10), y = 39 - 25 * liv;
    return '<svg viewBox="0 0 24 40" aria-hidden="true"><defs><clipPath id="' + id + '"><path d="M9 1h6v9l3 5v23H6V15l3-5z"/></clipPath></defs><path d="M9 1h6v9l3 5v23H6V15l3-5z" fill="var(--c)" opacity=".16"/>' +
      '<rect x="0" y="' + y.toFixed(1) + '" width="24" height="40" fill="var(--c)" clip-path="url(#' + id + ')"/><path d="M9 1h6v9l3 5v23H6V15l3-5z" fill="none" stroke="var(--c)" stroke-width="1.2"/></svg>';
  }

  /* ══════════════ BOTTIGLIE ══════════════ */
  function viewBar(el) {
    var can = CAN(), n = S.q.toLowerCase();
    var cl = S.bt.filter(function (b) { return b.misura === 'cl'; }), pz = S.bt.filter(function (b) { return b.misura === 'pz'; });
    var nb = cl.reduce(function (a, b) { return a + tot(b); }, 0), np = pz.reduce(function (a, b) { return a + tot(b); }, 0);
    var val = S.bt.reduce(function (a, b) { return a + tot(b) * (+b.costo || 0); }, 0), sc = S.bt.filter(sotto), ap = cl.filter(function (b) { return +b.aperta > 0; });
    var c30 = cl.reduce(function (a, b) { return a + (+cons(b).b30 || 0); }, 0), ord = S.bt.filter(function (b) { return daOrdinare(b) > 0; });
    var html = '<section class="sp-hero ba-hero"><div class="sp-hero-t"><small>Il bar</small><h2 class="fd">' + n2(Math.round(nb * 10) / 10) + ' bottiglie</h2><p>' + S.bt.length + ' etichette' + (np ? ' · ' + np + ' pezzi tra birre e bibite' : '') + ' · a costo ' + K.eur(Math.round(val)) + '</p></div>' +
      '<div class="sp-kpi"><button type="button" data-f="sotto"><b>' + sc.length + '</b><span>sotto scorta</span></button><button type="button" data-f="aperte"><b>' + ap.length + '</b><span>bottiglie aperte</span></button><div><b>' + n2(Math.round(c30 * 10) / 10) + '</b><span>bottiglie versate in 30 giorni</span></div></div></section>';
    if (ord.length && !n && !S.f && can) html += '<button type="button" class="ca-ordb" id="ordB">' + IX.truck + '<span><b>' + ord.length + (ord.length === 1 ? ' bottiglia da riordinare' : ' bottiglie da riordinare') + '</b><small>ordine già pronto per fornitore, da mandare su WhatsApp</small></span>' + IC.chev + '</button>';
    var cats = CAT.filter(function (c) { return S.bt.some(function (b) { return b.categoria === c[0]; }); });
    html += '<div class="srch">' + IC.search + '<input id="cQ" placeholder="Cerca bottiglia, marca, posizione" value="' + esc(S.q) + '" autocomplete="off"></div>' +
      '<div class="chips ca-f"><button type="button" class="chip' + (!S.f ? ' on' : '') + '" data-f="">Tutte</button>' +
      [['sotto', 'Sotto scorta', sc.length], ['aperte', 'Aperte', ap.length], ['carta', 'Lisci in carta', S.bt.filter(function (b) { return b.in_carta; }).length]].map(function (f) { return f[2] ? '<button type="button" class="chip' + (S.f === f[0] ? ' on' : '') + '" data-f="' + f[0] + '">' + f[1] + '<em>' + f[2] + '</em></button>' : ''; }).join('') +
      cats.map(function (c) { return '<button type="button" class="chip' + (S.f === c[0] ? ' on' : '') + '" data-f="' + c[0] + '">' + c[1] + '</button>'; }).join('') + '</div>' +
      (can ? '<div class="ca-tools"><button class="btn pri" id="bAdd">' + IC.plus + 'Bottiglia</button><button class="btn" id="bConta">' + IX.count + 'Conta il bar</button></div>' : '');
    var l = S.bt.filter(function (b) {
      var ok = !S.f || b.categoria === S.f || (S.f === 'sotto' && sotto(b)) || (S.f === 'aperte' && b.misura === 'cl' && +b.aperta > 0) || (S.f === 'carta' && b.in_carta);
      return ok && (!n || (b.nome + ' ' + (b.marca || '') + ' ' + (b.posizione || '') + ' ' + (b.fornitore || '') + ' ' + catNome(b.categoria)).toLowerCase().indexOf(n) > -1);
    });
    CAT.forEach(function (c) {
      var g = l.filter(function (b) { return b.categoria === c[0]; }); if (!g.length) return;
      html += '<h3 class="h3">' + c[1] + '<small>' + g.length + '</small></h3><div class="ca-list">' + g.map(card).join('') + '</div>';
    });
    if (!S.bt.length) html += K.empty(IC.bottle, 'Il bar è vuoto', can ? 'Aggiungi le bottiglie del bar: distillati, aperitivi, vermouth, birre e bibite. Dalla home › Locale puoi caricare la sala demo con un bar di prova.' : 'Il barman lo compilerà presto.');
    else if (!l.length) html += '<p class="hint c">Nessuna bottiglia con questi filtri.</p>';
    el.innerHTML = html;
    q(el, '#cQ').oninput = function () { S.q = this.value; var p = this.selectionStart; K.view(); var x = K.$('cQ'); if (x) { x.focus(); x.setSelectionRange(p, p); } };
    qa(el, '[data-f]').forEach(function (b) { b.onclick = function () { S.f = S.f === b.dataset.f && b.dataset.f ? '' : b.dataset.f; K.view(); }; });
    qa(el, '[data-b]').forEach(function (c) { c.onclick = function (e) { if (e.target.closest('button')) return; bottSheet(bott(c.dataset.b)); }; });
    qa(el, '[data-out]').forEach(function (b) { b.onclick = function () { uscita(bott(b.dataset.out)); }; });
    qa(el, '[data-in]').forEach(function (b) { b.onclick = function () { carico(bott(b.dataset.in)); }; });
    if (K.$('bAdd')) K.$('bAdd').onclick = function () { formSheet(null); };
    if (K.$('bConta')) K.$('bConta').onclick = contaSheet;
    if (K.$('ordB')) K.$('ordB').onclick = ordineSheet;
  }
  function card(b) {
    var gf = giorniFine(b), ap = b.misura === 'cl' && +b.aperta > 0, cd = costoDose(b);
    return '<div class="ca-v ba-v' + (sotto(b) ? ' low' : '') + (tot(b) <= 0 ? ' out' : '') + '" data-b="' + b.id + '" style="--c:' + CCOL[b.categoria] + '">' +
      '<div class="ca-b ba-b">' + bottSvg(b) + '</div>' +
      '<div class="ca-ci"><b>' + esc(b.nome) + '</b><small>' + esc([b.marca && b.marca !== b.nome ? b.marca : '', b.misura === 'pz' ? 'a pezzi' : n2(+b.formato) + ' cl', b.posizione].filter(Boolean).join(' · ')) + '</small>' +
      '<div class="ca-tags">' + (b.in_carta && b.prezzo != null ? '<span class="cal">liscio ' + K.eur(b.prezzo) + '</span>' : '') + (b.misura === 'cl' ? '<span>dose ' + n2(+b.dose) + ' cl' + (cd != null ? ' · ' + K.eur(Math.round(cd * 100) / 100) : '') + '</span>' : '') +
        (gf != null && gf <= 14 ? '<span class="warn">' + IX.hour + 'finisce in ~' + gf + (gf === 1 ? ' giorno' : ' giorni') + '</span>' : '') + '</div></div>' +
      '<div class="ca-q"><b>' + (+b.piene || 0) + '</b><small>' + (ap ? '+ ' + Math.round(+b.aperta * 100) + '%' : sotto(b) ? 'min ' + b.minimo : b.misura === 'pz' ? 'pz' : 'bt') + '</small></div>' +
      '<div class="ca-act"><button type="button" data-out="' + b.id + '" aria-label="Esce">' + IC.minus + '</button>' + (CAN() ? '<button type="button" data-in="' + b.id + '" aria-label="Carico">' + IC.plus + '</button>' : '') + '</div></div>';
  }
  function muovi(b, tipo, qta, cl, nota, msg, aperta) {
    K.vib(10);
    return K.rpc('ba_muovi', { p_bott: b.id, p_tipo: tipo, p_qta: qta || 0, p_cl: cl || 0, p_nota: nota || null, p_aperta: aperta == null ? null : aperta }).then(function (nb) {
      Object.assign(b, nb); K.closeSheet(); K.view(); K.toast(msg || MOV[tipo]); return K.reload();
    }).catch(K.fail);
  }
  // esce dal bar fuori dal Servizio: dosi versate, omaggi, uso interno (sciroppi, cucina), bottiglia rotta
  function uscita(b) {
    var d = { tipo: 'vendita' }, pz = b.misura === 'pz';
    K.sheet('<small class="sp-k">Esce dal bar</small><h3 class="fd sp-h">' + esc(b.nome) + '</h3><p class="hint">' + (+b.piene || 0) + ' ' + unita(b, +b.piene) + (b.misura === 'cl' && +b.aperta ? ' + la aperta al ' + Math.round(+b.aperta * 100) + '%' : '') + '. I drink del Servizio e del room dining scaricano da soli: qui il resto.</p>' +
      K.seg('uT', 'vendita', [['vendita', 'Venduto'], ['omaggio', 'Omaggio'], ['uso', 'Uso interno'], ['rottura', 'Rotta']]) +
      '<label class="fld"><span id="uL">' + (pz ? 'Pezzi' : 'Dosi da ' + n2(+b.dose) + ' cl') + '</span>' + K.stepper('uQ', 1, 1, 99) + '</label>' + K.fld('Nota', '<input id="uN" maxlength="120" placeholder="Facoltativa">') +
      '<button class="btn pri wide" id="uOk">Registra</button>',
    function (sh) {
      K.bindStepper(sh, 'uQ');
      K.bindSeg(sh, 'uT', function (v) { d.tipo = v; q(sh, '#uL').textContent = pz ? 'Pezzi' : v === 'rottura' ? 'Bottiglie' : 'Dosi da ' + n2(+b.dose) + ' cl'; });
      q(sh, '#uOk').onclick = function () {
        var n = K.stpVal(sh, 'uQ'); this.disabled = true;
        if (pz || d.tipo === 'rottura') muovi(b, d.tipo, n, 0, q(sh, '#uN').value, MOV[d.tipo] + ' · ' + b.nome);
        else muovi(b, d.tipo, 0, n * +b.dose, q(sh, '#uN').value, MOV[d.tipo] + ' · ' + n + (n === 1 ? ' dose' : ' dosi') + ' di ' + b.nome);
      };
    });
  }
  function carico(b) {
    K.sheet('<small class="sp-k">Carico</small><h3 class="fd sp-h">' + esc(b.nome) + '</h3>' +
      '<div class="grid2"><label class="fld"><span>' + (b.misura === 'pz' ? 'Pezzi arrivati' : 'Bottiglie arrivate') + '</span>' + K.stepper('kQ', b.misura === 'pz' ? 24 : 3, 1, 999) + '</label>' + K.fld('Costo ' + (b.misura === 'pz' ? 'a pezzo' : 'a bottiglia'), '<input id="kC" inputmode="decimal" value="' + (b.costo != null ? String(b.costo).replace('.', ',') : '') + '" placeholder="€">') + '</div>' +
      K.fld('Fornitore o documento', '<input id="kN" maxlength="120" placeholder="Es. DDT 88 — ' + esc(b.fornitore || 'Cash & Carry') + '">') + '<button class="btn pri wide" id="kOk">' + IC.plus + 'Carica</button>',
    function (sh) {
      K.bindStepper(sh, 'kQ');
      q(sh, '#kOk').onclick = function () {
        var c = K.num(q(sh, '#kC').value), n = K.stpVal(sh, 'kQ'); this.disabled = true;
        (c != null && c !== +b.costo ? K.patch('ba_bottiglie', b.id, { costo: c }) : Promise.resolve()).then(function () { return muovi(b, 'carico', n, 0, q(sh, '#kN').value, '+' + n + ' ' + b.nome); }).catch(K.fail);
      };
    });
  }
  function bottSheet(b) {
    var mv = S.mov.filter(function (m) { return m.bottiglia_id === b.id; }).slice(0, 10), can = CAN(), c = cons(b), gf = giorniFine(b), cd = costoDose(b);
    var usa = S.dr.filter(function (d) { return (d.ingredienti || []).some(function (x) { return x.b === b.id; }); });
    var ric = cd && b.prezzo ? Math.round(+b.prezzo / cd * 10) / 10 : null, lv = Math.round((+b.aperta || 0) * 10);
    K.sheet('<small class="sp-k">' + esc(catNome(b.categoria)) + (b.posizione ? ' · ' + esc(b.posizione) : '') + '</small><h3 class="fd sp-h">' + esc(b.nome) + '</h3>' +
      '<div class="sp-facts"><span><b>' + (+b.piene || 0) + '</b> ' + unita(b, +b.piene) + '</span>' + (b.misura === 'cl' ? '<span>aperta <b>' + Math.round((+b.aperta || 0) * 100) + '%</b></span><span><b>' + n2(+b.formato) + '</b> cl</span>' : '') + (b.costo != null ? '<span>costo <b>' + K.eur(b.costo) + '</b></span>' : '') + '</div>' +
      (b.misura === 'cl' && can ? '<h4 class="h3">Livello della bottiglia aperta</h4><div class="ba-lv" id="lv">' + [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (i) { return '<button type="button" data-lv="' + i + '" class="' + (i === lv ? 'on' : '') + (i <= lv && lv ? ' fill' : '') + '" aria-label="' + (i * 10) + '%"><i style="--h:' + (i * 10 + 6) + '%"></i><small>' + (i ? i * 10 + '%' : 'vuota') + '</small></button>'; }).join('') + '</div><p class="hint">Un tocco e la conta è fatta: le piene restano ' + (+b.piene || 0) + '.</p>' : '') +
      '<div class="ca-num"><span><small>' + (b.misura === 'pz' ? 'costo a pezzo' : 'costo a dose') + '</small><b>' + (cd != null ? K.eur(Math.round(cd * 100) / 100) : '—') + '</b></span>' +
        '<span><small>' + (b.in_carta ? 'liscio in carta' : 'prezzo liscio') + '</small><b>' + (b.prezzo != null ? K.eur(b.prezzo) + (ric ? ' · ×' + String(ric).replace('.', ',') : '') : '—') + '</b></span>' +
        '<span><small>versate in 30 giorni</small><b>' + n2(Math.round((+c.b30 || 0) * 10) / 10) + ' ' + (b.misura === 'pz' ? 'pz' : 'bt') + '</b></span>' +
        '<span><small>finisce in</small><b class="' + (gf != null && gf <= 10 ? 'bad' : '') + '">' + (gf != null ? '~' + gf + ' gg' : '—') + '</b></span></div>' +
      (usa.length ? '<h4 class="h3">Nei drink</h4><div class="ba-usa">' + usa.map(function (d) { return '<button type="button" class="pill" data-d="' + d.id + '">' + esc(d.nome) + '</button>'; }).join('') + '</div>' : '') +
      '<div class="sp-ft" style="margin-top:12px"><button class="btn" id="bOut">' + IC.minus + 'Esce</button>' + (can ? '<button class="btn pri" id="bIn">' + IC.plus + 'Carico</button>' : '') + '</div>' +
      (can ? '<div class="sp-menu" style="margin-top:12px"><button type="button" id="bEd">' + IC.edit + '<span><b>Modifica la bottiglia</b><small>formato, dose, costo, liscio in carta, scorta, fornitore</small></span></button></div>' : '') +
      (mv.length ? '<h4 class="h3">Ultimi movimenti</h4><div class="panel sp-carta">' + mv.map(movRow).join('') + '</div>' : '') +
      (b.note ? '<p class="sp-note" style="margin-top:12px">' + esc(b.note) + '</p>' : ''),
    function (sh) {
      q(sh, '#bOut').onclick = function () { uscita(b); };
      if (q(sh, '#bIn')) q(sh, '#bIn').onclick = function () { carico(b); };
      if (q(sh, '#bEd')) q(sh, '#bEd').onclick = function () { formSheet(b); };
      qa(sh, '[data-d]').forEach(function (x) { x.onclick = function () { drinkSheet(drink(x.dataset.d)); }; });
      qa(sh, '[data-lv]').forEach(function (x) { x.onclick = function () { var v = +x.dataset.lv / 10; qa(sh, '[data-lv]').forEach(function (y) { y.disabled = true; }); muovi(b, 'inventario', +b.piene || 0, 0, 'Livello della bottiglia aperta', b.nome + ': aperta al ' + Math.round(v * 100) + '%', v); }; });
    }, { tall: mv.length > 3 });
  }
  function movRow(m) {
    var b = bott(m.bottiglia_id), d = +m.delta, pz = b && b.misura === 'pz';
    var qt = m.cl && m.tipo !== 'carico' && m.tipo !== 'inventario' ? n2(+m.cl) + ' cl' : (d > 0 ? '+' : '') + n2(Math.round(d * 100) / 100) + (pz ? ' pz' : ' bt');
    return '<div class="sp-ci2 ca-m t-' + m.tipo + '"><span class="sp-n"><b>' + MOV[m.tipo] + (S.tab === 'movimenti' && b ? ' · ' + esc(b.nome) : '') + (m.drink && (!b || m.drink !== b.nome) ? ' · ' + esc(m.drink) : '') + '</b><small>' + esc(K.dayShort(K.day(new Date(m.at)))) + ' ' + K.hhmm(m.at) + (m.nota ? ' · ' + esc(m.nota) : '') + '</small></span><span class="sp-p">' + qt + '</span></div>';
  }
  function formSheet(b) {
    var d = b ? Object.assign({}, b) : { categoria: S.f && CCOL[S.f] ? S.f : 'gin', misura: 'cl', formato: 70, dose: 4, in_carta: false };
    function nf(k) { return d[k] != null ? String(d[k]).replace('.', ',') : ''; }
    var forn = S.bt.map(function (x) { return x.fornitore; }).filter(function (x, i, a) { return x && a.indexOf(x) === i; }), pos = S.bt.map(function (x) { return x.posizione; }).filter(function (x, i, a) { return x && a.indexOf(x) === i; });
    K.sheet('<small class="sp-k">' + (b ? 'Bottiglia' : 'Nuova bottiglia') + '</small><h3 class="fd sp-h">' + (b ? esc(b.nome) : 'Una bottiglia in più') + '</h3>' +
      K.fld('Nome', '<input id="fN" maxlength="80" value="' + esc(d.nome || '') + '" placeholder="Es. Gin Mare">') +
      '<div class="grid2">' + K.fld('Marca', '<input id="fMa" maxlength="60" value="' + esc(d.marca || '') + '">') + K.fld('Tipo', '<select id="fCa">' + CAT.map(function (c) { return '<option value="' + c[0] + '"' + (c[0] === d.categoria ? ' selected' : '') + '>' + c[1] + '</option>'; }).join('') + '</select>') + '</div>' +
      '<label class="fld"><span>Si serve</span></label>' + K.seg('fMi', d.misura, [['cl', 'A dosi (cl)'], ['pz', 'A pezzi']]) +
      '<div class="grid2" id="fClB"' + (d.misura === 'pz' ? ' hidden' : '') + '>' + K.fld('Formato (cl)', '<input id="fFo" inputmode="decimal" value="' + nf('formato') + '">') + K.fld('Dose (cl)', '<input id="fDo" inputmode="decimal" value="' + nf('dose') + '">', 'liscio e versate a mano') + '</div>' +
      (!b ? '<label class="fld"><span id="fBL">' + (d.misura === 'pz' ? 'Pezzi adesso' : 'Bottiglie piene adesso') + '</span>' + K.stepper('fB', d.misura === 'pz' ? 24 : 2, 0, 9999) + '</label>' : '') +
      '<div class="grid2">' + K.fld('Costo', '<input id="fC" inputmode="decimal" value="' + nf('costo') + '" placeholder="€ a bottiglia o pezzo">') + K.fld('Prezzo liscio', '<input id="fPr" inputmode="decimal" value="' + nf('prezzo') + '" placeholder="€ a dose o pezzo">') + '</div>' +
      '<label class="sp-chk"><input type="checkbox" id="fIc"' + (d.in_carta ? ' checked' : '') + '> In carta: si ordina liscia (o al pezzo) nel Servizio e nel room dining</label>' +
      '<div class="grid2">' + K.fld('Scorta minima', '<input id="fM" inputmode="numeric" value="' + nf('minimo') + '" placeholder="bottiglie o pezzi">') + K.fld('Scorta ideale', '<input id="fOb" inputmode="numeric" value="' + nf('obiettivo') + '" placeholder="per gli ordini">') + '</div>' +
      '<div class="grid2">' + K.fld('Fornitore', '<input id="fFn" maxlength="80" value="' + esc(d.fornitore || '') + '" list="fFnL"><datalist id="fFnL">' + forn.map(function (x) { return '<option value="' + esc(x) + '">'; }).join('') + '</datalist>') +
        K.fld('Posizione', '<input id="fPo" maxlength="40" value="' + esc(d.posizione || '') + '" list="fPoL" placeholder="Bancone, retro, frigo bar…"><datalist id="fPoL">' + pos.map(function (x) { return '<option value="' + esc(x) + '">'; }).join('') + '</datalist>') + '</div>' +
      K.fld('Note', '<input id="fNo" maxlength="200" value="' + esc(d.note || '') + '">') +
      '<div class="row sp-acts"><button class="btn pri" id="fOk">' + (b ? 'Salva' : 'Aggiungi al bar') + '</button>' + (b ? '<button class="btn danger" id="fDel">' + IC.trash + 'Elimina</button>' : '') + '</div>',
    function (sh) {
      if (!b) K.bindStepper(sh, 'fB');
      K.bindSeg(sh, 'fMi', function (x) { d.misura = x; q(sh, '#fClB').hidden = x === 'pz'; if (q(sh, '#fBL')) q(sh, '#fBL').textContent = x === 'pz' ? 'Pezzi adesso' : 'Bottiglie piene adesso'; });
      q(sh, '#fOk').onclick = function () {
        var body = { nome: q(sh, '#fN').value.trim(), marca: q(sh, '#fMa').value.trim() || null, categoria: q(sh, '#fCa').value, misura: d.misura, formato: d.misura === 'pz' ? (K.num(q(sh, '#fFo').value) || 33) : (K.num(q(sh, '#fFo').value) || 70),
          dose: d.misura === 'pz' ? (+d.dose || 4) : (K.num(q(sh, '#fDo').value) || 4), costo: K.num(q(sh, '#fC').value), prezzo: K.num(q(sh, '#fPr').value), in_carta: q(sh, '#fIc').checked,
          minimo: parseInt(q(sh, '#fM').value, 10), obiettivo: parseInt(q(sh, '#fOb').value, 10), fornitore: q(sh, '#fFn').value.trim() || null, posizione: q(sh, '#fPo').value.trim() || null, note: q(sh, '#fNo').value.trim() || null };
        if (isNaN(body.minimo)) body.minimo = null; if (isNaN(body.obiettivo)) body.obiettivo = null;
        if (!body.nome) { q(sh, '#fN').focus(); return; }
        if (body.dose > 50) body.dose = 50;
        this.disabled = true;
        var p;
        if (b) p = K.rawRest('ba_bottiglie?id=eq.' + b.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: body });
        else { body.id = K.uuid(); body.owner_id = S.ws; var n0 = K.stpVal(sh, 'fB'); p = K.rawRest('ba_bottiglie', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: body }).then(function () { if (n0 > 0) return K.rpc('ba_muovi', { p_bott: body.id, p_tipo: 'carico', p_qta: n0, p_nota: 'Prima giacenza' }); }); }
        p.then(sync).then(function () { K.closeSheet(); K.toast(b ? 'Bottiglia salvata' : body.nome + ' nel bar'); return K.reload(); })
          .catch(function (e) { K.fail(e); var x = q(sh, '#fOk'); if (x) x.disabled = false; });
      };
      if (q(sh, '#fDel')) q(sh, '#fDel').onclick = function () {
        var usa = S.dr.filter(function (x) { return (x.ingredienti || []).some(function (i) { return i.b === b.id; }); });
        if (!confirm('Eliminare ' + b.nome + ' e i suoi movimenti?' + (usa.length ? ' È nei drink: ' + usa.map(function (x) { return x.nome; }).join(', ') + ' (restano, senza scarico).' : ''))) return;
        K.rawRest('ba_bottiglie?id=eq.' + b.id, { method: 'DELETE' }).then(function () { K.closeSheet(); return K.reload(); }).catch(K.fail);
      };
    }, { tall: true });
  }
  // conta del bar: per posizione, bottiglie piene e livello di quella aperta (a decimi); si salvano solo le differenze
  function contaSheet() {
    var pos = {}; S.bt.forEach(function (b) { (pos[b.posizione || 'Senza posizione'] = pos[b.posizione || 'Senza posizione'] || []).push(b); });
    var lv = function (b, id) { var v = Math.round((+b.aperta || 0) * 10); return '<select class="ba-cs" data-lvs="' + id + '" aria-label="Aperta">' + [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (i) { return '<option value="' + i + '"' + (i === v ? ' selected' : '') + '>' + (i ? '+' + i * 10 + '%' : '+ 0') + '</option>'; }).join('') + '</select>'; };
    K.sheet('<small class="sp-k">Conta</small><h3 class="fd sp-h">Conta il bar</h3><p class="hint">Posizione per posizione: bottiglie piene e, a destra, quanto resta di quella aperta. Si salvano solo le differenze.</p>' +
      Object.keys(pos).sort().map(function (k) {
        return '<h4 class="h3">' + esc(k) + '</h4>' + pos[k].map(function (b) { var id = b.id.slice(0, 8); return '<div class="ca-or ca-ir" data-iv="' + b.id + '"><span><b>' + esc(b.nome) + '</b><small>' + (b.misura === 'pz' ? 'pezzi' : 'piene + aperta') + '</small></span>' + K.stepper('iv' + id, +b.piene || 0, 0, 9999) + (b.misura === 'cl' ? lv(b, b.id) : '') + '</div>'; }).join('');
      }).join(''),
    function (sh) {
      var diff = {}, foot = q(sh, '.sh-foot');
      function seg(b) { var r = q(sh, '[data-iv="' + b.id + '"]'), p = K.stpVal(sh, 'iv' + b.id.slice(0, 8)), s = q(sh, '[data-lvs="' + b.id + '"]'), a = s ? +s.value / 10 : 0;
        if (p !== (+b.piene || 0) || (b.misura === 'cl' && Math.round(a * 10) !== Math.round((+b.aperta || 0) * 10))) diff[b.id] = { p: p, a: a }; else delete diff[b.id]; if (r) r.classList.toggle('chg', !!diff[b.id]); paint(); }
      function paint() { var n = Object.keys(diff).length; foot.hidden = false; foot.innerHTML = '<div class="sp-ft"><button class="btn pri" id="ivOk"' + (n ? '' : ' disabled') + '>' + IC.check + (n ? 'Salva ' + n + (n === 1 ? ' differenza' : ' differenze') : 'Nessuna differenza') + '</button></div>'; q(foot, '#ivOk').onclick = salva; }
      S.bt.forEach(function (b) { K.bindStepper(sh, 'iv' + b.id.slice(0, 8), function () { seg(b); }); var s = q(sh, '[data-lvs="' + b.id + '"]'); if (s) s.onchange = function () { seg(b); }; });
      function salva() {
        var ids = Object.keys(diff); this.disabled = true;
        ids.reduce(function (p, id) { return p.then(function () { return K.rpc('ba_muovi', { p_bott: id, p_tipo: 'inventario', p_qta: diff[id].p, p_aperta: diff[id].a, p_nota: 'Conta del bar' }); }); }, Promise.resolve())
          .then(function () { K.closeSheet(); K.toast('Conta salvata · ' + ids.length + (ids.length === 1 ? ' bottiglia corretta' : ' bottiglie corrette')); return K.reload(); }).catch(K.fail);
      }
      paint();
    }, { tall: true });
  }
  function ordineSheet() {
    var l = S.bt.filter(function (b) { return daOrdinare(b) > 0; }), by = {}, qt = {};
    l.forEach(function (b) { (by[b.fornitore || 'Fornitore da indicare'] = by[b.fornitore || 'Fornitore da indicare'] || []).push(b); qt[b.id] = daOrdinare(b); });
    function testo(f) { return 'Buongiorno, ordine per il bar di ' + S.kname + ':\n' + by[f].map(function (b) { return '· ' + qt[b.id] + ' ' + (b.misura === 'pz' ? 'pz' : 'bt') + ' ' + b.nome + (b.misura === 'cl' && +b.formato !== 70 ? ' ' + n2(+b.formato) + ' cl' : ''); }).join('\n') + '\nGrazie!'; }
    K.sheet('<small class="sp-k">Da riordinare</small><h3 class="fd sp-h">Ordine ai fornitori</h3><p class="hint">Quantità per tornare alla scorta ideale (o al doppio del minimo). Correggile, poi manda il messaggio.</p>' +
      Object.keys(by).sort().map(function (f) {
        return '<section class="ca-of"><h4 class="h3">' + esc(f) + '<small>' + by[f].length + '</small></h4>' + by[f].map(function (b) {
          return '<div class="ca-or"><span><b>' + esc(b.nome) + '</b><small>' + n2(Math.round(tot(b) * 10) / 10) + ' al bar' + (b.minimo != null ? ' · min ' + b.minimo : '') + (giorniFine(b) != null ? ' · finisce in ~' + giorniFine(b) + ' gg' : '') + '</small></span>' + K.stepper('oq' + b.id.slice(0, 8), qt[b.id], 1, 999) + '</div>';
        }).join('') + '<div class="row sp-acts"><button class="btn" data-cp="' + esc(f) + '">' + IC.share + 'Manda l’ordine</button></div></section>';
      }).join(''),
    function (sh) {
      l.forEach(function (b) { K.bindStepper(sh, 'oq' + b.id.slice(0, 8), function (x) { qt[b.id] = x; }); });
      qa(sh, '[data-cp]').forEach(function (x) { x.onclick = function () { var t = testo(x.dataset.cp); if (navigator.share) navigator.share({ title: 'Ordine bar', text: t }).catch(function () {}); else if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { K.toast('Ordine copiato: incollalo nel messaggio al fornitore'); }); else prompt('Ordine', t); }; });
    }, { tall: l.length > 4 });
  }

  /* ══════════════ DRINK ══════════════ */
  function viewDrink(el) {
    var can = CAN(), cats = [];
    S.dr.forEach(function (d) { if (cats.indexOf(d.categoria) < 0) cats.push(d.categoria); });
    var inc = S.dr.filter(function (d) { return d.in_carta; }), fin = S.dr.filter(function (d) { return d.in_carta && finiti(d).length; });
    var pp = inc.map(pct).filter(function (x) { return x != null; }), med = pp.length ? Math.round(pp.reduce(function (a, x) { return a + x; }, 0) / pp.length) : null;
    var alti = S.dr.filter(function (d) { var p = pct(d); return (p != null && p > 28) || (d.in_carta && d.prezzo == null); });
    var top = S.dr.slice().sort(function (a, b) { return (S.ven[b.id] || 0) - (S.ven[a.id] || 0); })[0];
    var html = '<section class="sp-hero ba-hero"><div class="sp-hero-t"><small>La drink list</small><h2 class="fd">' + inc.length + (inc.length === 1 ? ' drink in carta' : ' drink in carta') + '</h2><p>' + (med != null ? 'costo medio ' + med + '% del prezzo' : 'aggiungi i costi alle bottiglie per il costo dei drink') + (top && S.ven[top.id] ? ' · il più chiesto: ' + esc(top.nome) + ' (' + S.ven[top.id] + ')' : '') + '</p></div>' +
      '<div class="sp-kpi"><button type="button" data-fd=""><b>' + S.dr.length + '</b><span>ricette</span></button><button type="button" data-fd="fin"><b>' + fin.length + '</b><span>non si possono fare</span></button><button type="button" data-fd="alti"><b>' + alti.length + '</b><span>costo alto o senza prezzo</span></button></div></section>';
    html += '<div class="chips ca-f"><button type="button" class="chip' + (!S.fd ? ' on' : '') + '" data-fd="">Tutti</button>' + cats.map(function (c) { return '<button type="button" class="chip' + (S.fd === c ? ' on' : '') + '" data-fd="' + esc(c) + '">' + esc(c) + '</button>'; }).join('') + '</div>' +
      '<div class="ca-tools">' + (can ? '<button class="btn pri" id="dAdd">' + IC.plus + 'Drink</button>' : '') + '<button class="btn" id="dCarta">' + IC.print + 'Carta del bar</button>' + (can ? '<button class="btn" id="dSync">' + IC.sync + 'Nel Servizio</button>' : '') + '</div>';
    var l = S.dr.filter(function (d) { return !S.fd || d.categoria === S.fd || (S.fd === 'fin' && d.in_carta && finiti(d).length) || (S.fd === 'alti' && alti.indexOf(d) > -1); });
    var gc = []; l.forEach(function (d) { if (gc.indexOf(d.categoria) < 0) gc.push(d.categoria); });
    gc.forEach(function (c) { var g = l.filter(function (d) { return d.categoria === c; }); html += '<h3 class="h3">' + esc(c) + '<small>' + g.length + '</small></h3><div class="ba-dl">' + g.map(dcard).join('') + '</div>'; });
    if (!S.dr.length) html += K.empty(IX.shake, 'Nessun drink', can ? 'Scrivi le ricette con le dosi in cl: il costo si calcola dalle bottiglie, il drink va nella carta del Servizio e ogni comanda scarica il bar.' : 'Il barman le scriverà presto.');
    else if (!l.length) html += '<p class="hint c">Nessun drink con questo filtro.</p>';
    el.innerHTML = html;
    qa(el, '[data-fd]').forEach(function (b) { b.onclick = function () { S.fd = S.fd === b.dataset.fd && b.dataset.fd ? '' : b.dataset.fd; K.view(); }; });
    qa(el, '[data-dr]').forEach(function (c) { c.onclick = function () { drinkSheet(drink(c.dataset.dr)); }; });
    if (K.$('dAdd')) K.$('dAdd').onclick = function () { drinkForm(null); };
    if (K.$('dCarta')) K.$('dCarta').onclick = cartaSheet;
    if (K.$('dSync')) K.$('dSync').onclick = function () { K.rpc('ba_sync_carta', { p_owner: S.ws }).then(function (n) { K.toast(n + ' voci del bar aggiornate nella carta del Servizio'); }).catch(K.fail); };
  }
  function dcard(d) {
    var c = costoDrink(d), p = pct(d), f = finiti(d), v = S.ven[d.id] || 0;
    return '<button type="button" class="ba-d' + (f.length && d.in_carta ? ' off' : '') + (!d.in_carta ? ' fuori' : '') + '" data-dr="' + d.id + '"><span class="ba-dn"><b>' + esc(d.nome) + '</b><small>' + esc(ingLine(d)) + '</small>' +
      '<span class="ca-tags">' + (d.bicchiere ? '<span>' + esc(d.bicchiere) + '</span>' : '') + (d.metodo ? '<span>' + esc((METODI.filter(function (m) { return m[0] === d.metodo; })[0] || [0, d.metodo])[1]) + '</span>' : '') +
        (f.length && d.in_carta ? '<span class="warn">finito: ' + esc(f.map(function (b) { return b.nome; }).join(', ')) + '</span>' : '') + (!d.in_carta ? '<span class="still">non in carta</span>' : '') + (v ? '<span>' + v + ' in 30 gg</span>' : '') + '</span></span>' +
      '<span class="ba-dp"><b>' + (d.prezzo != null ? K.eur(d.prezzo) : '—') + '</b><small class="ba-fc ' + pctCls(p) + '">' + (p != null ? 'costo ' + p + '%' : c.costo ? K.eur(c.costo) : 'costo ?') + '</small></span></button>';
  }
  // la scheda del drink: la ricetta per il barman e i numeri per chi fa i prezzi
  function drinkSheet(d) {
    var c = costoDrink(d), p = pct(d), can = CAN(), mg = d.prezzo != null ? Math.round((d.prezzo - c.costo) * 100) / 100 : null, f = finiti(d);
    var sv = [d.metodo ? IX.shake + esc((METODI.filter(function (m) { return m[0] === d.metodo; })[0] || [0, d.metodo])[1]) : '', d.bicchiere ? IC.glass.replace(/width="22" height="22"/, 'width="16" height="16"') + esc(d.bicchiere) : '', d.ghiaccio ? IX.ice + esc(d.ghiaccio) : '', d.guarnizione ? IX.leaf + esc(d.guarnizione) : ''].filter(Boolean);
    K.sheet('<small class="sp-k">' + esc(d.categoria) + (d.in_carta ? ' · in carta' : ' · non in carta') + '</small><h3 class="fd sp-h">' + esc(d.nome) + '</h3>' +
      (f.length ? '<div class="notice bad">Finito: ' + esc(f.map(function (b) { return b.nome; }).join(', ')) + '. Nel Servizio non si può ordinare finché non si ricarica.</div>' : '') +
      '<div class="ba-ric">' + (d.ingredienti || []).map(function (x) { var b = x.b ? bott(x.b) : null; return '<div class="ba-ri"><b>' + (dosa(x) || '—') + '</b><span>' + esc(b ? b.nome : x.nome) + (b ? '' : ' <small>senza scorta</small>') + '</span></div>'; }).join('') + '</div>' +
      (sv.length ? '<p class="ca-sv" style="margin:10px 0">' + sv.map(function (x) { return '<span>' + x + '</span>'; }).join('') + '</p>' : '') +
      (d.racconto ? '<p class="ca-rac">' + esc(d.racconto) + '</p>' : '') +
      ((d.allergeni || []).length ? '<p class="hint">Allergeni: <b>' + esc(d.allergeni.join(', ')) + '</b></p>' : '') +
      '<div class="ca-num"><span><small>costo</small><b>' + K.eur(c.costo) + '</b></span><span><small>prezzo</small><b>' + (d.prezzo != null ? K.eur(d.prezzo) : '—') + '</b></span>' +
        '<span><small>costo sul prezzo</small><b class="' + (pctCls(p) === 'bad' ? 'bad' : '') + '">' + (p != null ? p + '%' : '—') + '</b></span><span><small>margine</small><b>' + (mg != null ? K.eur(mg) : '—') + '</b></span>' +
        '<span><small>venduti in 30 giorni</small><b>' + (S.ven[d.id] || 0) + '</b></span></div>' +
      (c.manca.length ? '<p class="hint">Senza costo: ' + esc(c.manca.join(', ')) + ' (aggiungilo alla bottiglia).</p>' : '') +
      (can ? '<div class="sp-ft" style="margin-top:12px"><button class="btn pri" id="dEd">' + IC.edit + 'Modifica la ricetta</button></div>' : ''),
    function (sh) { if (q(sh, '#dEd')) q(sh, '#dEd').onclick = function () { drinkForm(d); }; });
  }
  function drinkForm(d0) {
    var d = d0 ? JSON.parse(JSON.stringify(d0)) : { categoria: S.fd && S.fd !== 'fin' && S.fd !== 'alti' ? S.fd : 'Cocktail', ingredienti: [{ b: null, cl: null }], allergeni: [], in_carta: true, metodo: 'build' };
    var cats = ['Cocktail', 'Signature', 'Analcolici', 'Spritz', 'After dinner']; S.dr.forEach(function (x) { if (cats.indexOf(x.categoria) < 0) cats.push(x.categoria); });
    var bics = S.bic.filter(function (g) { return g.tipo !== 'attrezzo'; }).map(function (g) { return g.nome; });
    function opz(sel) { return '<option value="">— altro ingrediente —</option>' + CAT.map(function (c) { var g = S.bt.filter(function (b) { return b.categoria === c[0]; }); return g.length ? '<optgroup label="' + c[1] + '">' + g.map(function (b) { return '<option value="' + b.id + '"' + (b.id === sel ? ' selected' : '') + '>' + esc(b.nome) + '</option>'; }).join('') + '</optgroup>' : ''; }).join(''); }
    K.sheet('<small class="sp-k">' + (d0 ? 'Ricetta' : 'Nuovo drink') + '</small><h3 class="fd sp-h">' + (d0 ? esc(d0.nome) : 'Un drink in più') + '</h3>' +
      K.fld('Nome', '<input id="dN" maxlength="80" value="' + esc(d.nome || '') + '" placeholder="Es. Negroni">') +
      '<div class="grid2">' + K.fld('Sezione della carta', '<input id="dC" maxlength="40" value="' + esc(d.categoria) + '" list="dCL"><datalist id="dCL">' + cats.map(function (x) { return '<option value="' + esc(x) + '">'; }).join('') + '</datalist>') + K.fld('Prezzo', '<input id="dP" inputmode="decimal" value="' + (d.prezzo != null ? String(d.prezzo).replace('.', ',') : '') + '" placeholder="€">') + '</div>' +
      '<h4 class="h3">Ingredienti</h4><div id="dIng"></div><button type="button" class="btn sm" id="dIAdd">' + IC.plus + 'Ingrediente</button><div class="ba-cost" id="dCost"></div>' +
      '<label class="fld"><span>Metodo</span></label>' + K.seg('dM', d.metodo || '', METODI) +
      '<div class="grid2">' + K.fld('Bicchiere', '<input id="dB" maxlength="40" value="' + esc(d.bicchiere || '') + '" list="dBL"><datalist id="dBL">' + bics.map(function (x) { return '<option value="' + esc(x) + '">'; }).join('') + '</datalist>') +
        K.fld('Ghiaccio', '<input id="dG" maxlength="30" value="' + esc(d.ghiaccio || '') + '" list="dGL"><datalist id="dGL"><option value="Cubetti"><option value="Cubo grande"><option value="Tritato"><option value="Senza"></datalist>') + '</div>' +
      K.fld('Guarnizione', '<input id="dGu" maxlength="60" value="' + esc(d.guarnizione || '') + '" placeholder="Scorza d’arancia, rosmarino…">') +
      K.fld('Come raccontarlo', '<textarea id="dR" rows="2" maxlength="400" placeholder="Una riga per la sala e per la carta">' + esc(d.racconto || '') + '</textarea>') +
      '<label class="fld"><span>Allergeni</span></label>' + K.allergPills(d.allergeni || []) +
      '<label class="sp-chk"><input type="checkbox" id="dIc"' + (d.in_carta ? ' checked' : '') + '> In carta: si ordina nel Servizio e nel room dining, e scarica le bottiglie</label>' +
      '<div class="row sp-acts"><button class="btn pri" id="dOk">' + (d0 ? 'Salva' : 'Aggiungi alla drink list') + '</button>' + (d0 ? '<button class="btn danger" id="dDel">' + IC.trash + 'Elimina</button>' : '') + '</div>',
    function (sh) {
      K.bindSeg(sh, 'dM', function (x) { d.metodo = x; });
      K.bindAllerg(sh, d.allergeni);
      function costo() {
        var c = costoDrink(d), pr = K.num(q(sh, '#dP').value), p = pr > 0 && c.costo > 0 ? Math.round(c.costo / pr * 100) : null, sug = c.costo > 0 ? Math.ceil(c.costo / 0.22) : null;
        q(sh, '#dCost').innerHTML = '<span>costo <b>' + K.eur(c.costo) + '</b></span>' + (p != null ? '<span class="ba-fc ' + pctCls(p) + '">' + p + '% del prezzo</span>' : '') + (sug ? '<span>prezzo per stare al 22%: <b>' + K.eur(sug) + '</b></span>' : '') + (c.manca.length ? '<small>senza costo: ' + esc(c.manca.join(', ')) + '</small>' : '');
      }
      function ing() {
        var box = q(sh, '#dIng');
        box.innerHTML = d.ingredienti.map(function (x, i) {
          var b = x.b ? bott(x.b) : null, pz = b && b.misura === 'pz';
          return '<div class="ba-ie"><select data-ib="' + i + '" aria-label="Bottiglia">' + opz(x.b) + '</select>' +
            (!b ? '<input data-in="' + i + '" maxlength="40" value="' + esc(x.nome || '') + '" placeholder="Lime, menta, albume…">' : '') +
            '<label class="ba-iq"><input data-iq="' + i + '" inputmode="decimal" value="' + (pz ? (x.pz || 1) : x.cl != null ? String(x.cl).replace('.', ',') : '') + '"><small>' + (pz ? 'pz' : 'cl') + '</small></label>' +
            (!b ? '<label class="ba-iq"><input data-ic="' + i + '" inputmode="decimal" value="' + (x.costo != null ? String(x.costo).replace('.', ',') : '') + '" placeholder="€"><small>€</small></label>' : '') +
            '<button type="button" class="icb" data-idel="' + i + '" aria-label="Togli">' + IC.trash + '</button></div>';
        }).join('');
        qa(box, '[data-ib]').forEach(function (s) { s.onchange = function () { var x = d.ingredienti[+s.dataset.ib], b = bott(s.value); x.b = s.value || null; if (b) { x.nome = b.nome; if (b.misura === 'pz') { x.pz = 1; delete x.cl; } else { x.cl = x.cl || +b.dose; delete x.pz; } delete x.costo; } ing(); }; });
        qa(box, '[data-in]').forEach(function (s) { s.oninput = function () { d.ingredienti[+s.dataset.in].nome = s.value; }; });
        qa(box, '[data-iq]').forEach(function (s) { s.oninput = function () { var x = d.ingredienti[+s.dataset.iq], b = x.b ? bott(x.b) : null; if (b && b.misura === 'pz') x.pz = K.num(s.value) || 1; else x.cl = K.num(s.value); costo(); }; });
        qa(box, '[data-ic]').forEach(function (s) { s.oninput = function () { d.ingredienti[+s.dataset.ic].costo = K.num(s.value); costo(); }; });
        qa(box, '[data-idel]').forEach(function (s) { s.onclick = function () { d.ingredienti.splice(+s.dataset.idel, 1); ing(); }; });
        costo();
      }
      q(sh, '#dIAdd').onclick = function () { d.ingredienti.push({ b: null, cl: null }); ing(); };
      q(sh, '#dP').oninput = costo;
      ing();
      q(sh, '#dOk').onclick = function () {
        var ings = d.ingredienti.filter(function (x) { return x.b || (x.nome || '').trim(); }).map(function (x) { var b = x.b ? bott(x.b) : null, o = { nome: b ? b.nome : x.nome.trim() }; if (b) o.b = b.id; if (b && b.misura === 'pz') o.pz = +x.pz || 1; else if (x.cl != null) o.cl = +x.cl; if (!b && x.costo != null) o.costo = +x.costo; return o; });
        var body = { nome: q(sh, '#dN').value.trim(), categoria: q(sh, '#dC').value.trim() || 'Cocktail', prezzo: K.num(q(sh, '#dP').value), ingredienti: ings, metodo: d.metodo || null, bicchiere: q(sh, '#dB').value.trim() || null,
          ghiaccio: q(sh, '#dG').value.trim() || null, guarnizione: q(sh, '#dGu').value.trim() || null, racconto: q(sh, '#dR').value.trim() || null, allergeni: d.allergeni, in_carta: q(sh, '#dIc').checked };
        if (!body.nome) { q(sh, '#dN').focus(); return; }
        this.disabled = true;
        var p = d0 ? K.rawRest('ba_drink?id=eq.' + d0.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: body })
          : K.rawRest('ba_drink', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: Object.assign(body, { id: K.uuid(), owner_id: S.ws, ordine: S.dr.length + 1 }) });
        p.then(sync).then(function () { K.closeSheet(); K.toast(d0 ? 'Ricetta salvata' : body.nome + ' nella drink list' + (body.in_carta ? ' e nel Servizio' : '')); return K.reload(); })
          .catch(function (e) { K.fail(e); var x = q(sh, '#dOk'); if (x) x.disabled = false; });
      };
      if (q(sh, '#dDel')) q(sh, '#dDel').onclick = function () {
        if (!confirm('Eliminare ' + d0.nome + '? Esce anche dalla carta del Servizio.')) return;
        K.rawRest('ba_drink?id=eq.' + d0.id, { method: 'DELETE' }).then(function () { K.closeSheet(); return K.reload(); }).catch(K.fail);
      };
    }, { tall: true });
  }
  // la carta del bar come la vede l'ospite: drink per sezione e lisci in carta; stampa o condividi
  function cartaSheet() {
    var dl = S.dr.filter(function (d) { return d.in_carta && d.prezzo != null; }), gc = [];
    dl.forEach(function (d) { if (gc.indexOf(d.categoria) < 0) gc.push(d.categoria); });
    var li = S.bt.filter(function (b) { return b.in_carta && b.prezzo != null; });
    var html = '<article class="ca-carta ba-carta" id="carta"><header><small>' + esc(S.kname) + '</small><h2>Bar</h2></header>' +
      gc.map(function (c) { return '<section><h3>' + esc(c) + '</h3>' + dl.filter(function (d) { return d.categoria === c; }).map(function (d) { return '<div class="ca-r' + (finiti(d).length ? ' fin' : '') + '"><div><b>' + esc(d.nome) + '</b><small>' + esc(d.racconto || (d.ingredienti || []).map(function (x) { return x.nome; }).join(', ')) + '</small></div><i></i><em>' + K.eur(d.prezzo) + '</em></div>'; }).join('') + '</section>'; }).join('') +
      (li.length ? '<section><h3>Distillati e lisci</h3>' + li.map(function (b) { return '<div class="ca-r' + (tot(b) <= 0 ? ' fin' : '') + '"><div><b>' + esc(b.nome) + '</b><small>' + esc([catNome(b.categoria), b.misura === 'cl' ? n2(+b.dose) + ' cl' : ''].filter(Boolean).join(' · ')) + '</small></div><i></i><em>' + K.eur(b.prezzo) + '</em></div>'; }).join('') + '</section>' : '') + '</article>';
    K.sheet('<small class="sp-k">Carta del bar</small><h3 class="fd sp-h">Così la vede l’ospite</h3><div class="row sp-acts" style="margin:0 0 12px"><button class="btn" id="cSt">' + IC.print + 'Stampa</button><button class="btn" id="cSh">' + IC.share + 'Condividi</button></div>' + (dl.length || li.length ? html : '<p class="hint">Nessun drink in carta con il prezzo.</p>'),
    function (sh) {
      q(sh, '#cSt').onclick = function () { document.body.classList.add('ca-print'); window.print(); setTimeout(function () { document.body.classList.remove('ca-print'); }, 500); };
      q(sh, '#cSh').onclick = function () {
        var t = 'Bar · ' + S.kname + '\n' + gc.map(function (c) { return '\n' + c.toUpperCase() + '\n' + dl.filter(function (d) { return d.categoria === c; }).map(function (d) { return d.nome + ' · ' + K.eur(d.prezzo); }).join('\n'); }).join('\n') + (li.length ? '\n\nDISTILLATI E LISCI\n' + li.map(function (b) { return b.nome + ' · ' + K.eur(b.prezzo); }).join('\n') : '');
        if (navigator.share) navigator.share({ title: 'Carta del bar', text: t }).catch(function () {}); else if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { K.toast('Carta copiata'); }); else prompt('Carta del bar', t);
      };
    }, { tall: true });
  }

  /* ══════════════ BICCHIERI ══════════════ */
  var GSVG = {
    tumbler: '<path d="M6 7h12l-1 12H7z"/>', highball: '<path d="M8 3h8l-.6 18H8.6z"/>', coppa: '<path d="M4 6h16c0 4-3.6 6-8 6s-8-2-8-6z"/><path d="M12 12v8M8.5 20.5h7"/>', martini: '<path d="M4 5h16l-8 8z"/><path d="M12 13v7M8.5 20.5h7"/>',
    calice: '<path d="M7 3h10c0 5-2 8-5 8S7 8 7 3z"/><path d="M12 11v9M8.5 20.5h7"/>', flute: '<path d="M9.5 2h5l-.6 10a1.9 1.9 0 0 1-3.8 0z"/><path d="M12 14v6.5M9 20.5h6"/>', tiki: '<path d="M7 3h10l-1 18H8z"/><path d="M9.5 8h5M9.5 12h5"/>',
    shot: '<path d="M8 9h8l-1 10H9z"/>', mug: '<path d="M6 5h10v14H6z"/><path d="M16 8h2.5v7H16"/>', brocca: '<path d="M7 4h9l-1 2 2 3v11H7V9z"/><path d="M17 9h2v6h-2"/>', attrezzo: '<path d="M8 4h8l-1 6H9z"/><path d="M9 14h6l1 6H8z"/>', altro: '<path d="M6.5 4h11l-1.4 15.2a1.4 1.4 0 0 1-1.4 1.3H9.3a1.4 1.4 0 0 1-1.4-1.3z"/>' };
  function gIco(t) { return '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (GSVG[t] || GSVG.altro) + '</svg>'; }
  function gLow(g) { return g.minimo != null && g.quantita < g.minimo; }
  function viewBicchieri(el) {
    var can = CAN(), gl = S.bic.filter(function (g) { return g.tipo !== 'attrezzo'; }), att = S.bic.filter(function (g) { return g.tipo === 'attrezzo'; });
    var tg = gl.reduce(function (a, g) { return a + g.quantita; }, 0), val = S.bic.reduce(function (a, g) { return a + g.quantita * (+g.costo || 0); }, 0);
    var m30 = S.bmov.filter(function (m) { return (m.motivo === 'rottura' || m.motivo === 'perso') && Date.now() - new Date(m.at).getTime() < 30 * 864e5; });
    var rq = -m30.reduce(function (a, m) { return a + m.delta; }, 0), rc = m30.reduce(function (a, m) { return a + (+m.costo || 0); }, 0);
    var html = '<section class="sp-hero ba-hero"><div class="sp-hero-t"><small>Bicchieri e attrezzi</small><h2 class="fd">' + tg + ' bicchieri</h2><p>' + gl.length + ' tipi' + (att.length ? ' · ' + att.length + ' attrezzi' : '') + ' · valore ' + K.eur(Math.round(val)) + '</p></div>' +
      '<div class="sp-kpi"><div><b>' + S.bic.filter(gLow).length + '</b><span>sotto il minimo</span></div><div><b>' + rq + '</b><span>rotti in 30 giorni</span></div><div><b>' + K.eur(Math.round(rc)) + '</b><span>costo delle rotture</span></div></div></section>' +
      (can ? '<div class="ca-tools"><button class="btn pri" id="gAdd">' + IC.plus + 'Bicchiere o attrezzo</button></div>' : '');
    [['Bicchieri', gl], ['Attrezzi', att]].forEach(function (s) {
      if (!s[1].length) return;
      html += '<h3 class="h3">' + s[0] + '<small>' + s[1].length + '</small></h3><div class="ba-gl">' + s[1].map(function (g) {
        var usa = S.dr.filter(function (d) { return d.bicchiere && d.bicchiere.toLowerCase() === g.nome.toLowerCase(); }).length;
        return '<div class="ba-g' + (gLow(g) ? ' low' : '') + '" data-g="' + g.id + '"><span class="ba-gi">' + gIco(g.tipo) + '</span><span class="ba-gn"><b>' + esc(g.nome) + '</b><small>' + esc([g.posizione, usa ? 'per ' + usa + (usa === 1 ? ' drink' : ' drink') : '', g.costo != null ? K.eur(g.costo) + ' l’uno' : ''].filter(Boolean).join(' · ')) + '</small></span>' +
          '<span class="ba-gq"><b>' + g.quantita + '</b><small>' + (gLow(g) ? 'min ' + g.minimo : 'pz') + '</small></span><button type="button" class="btn sm" data-rot="' + g.id + '">' + IX.crack + 'Rotto</button></div>';
      }).join('') + '</div>';
    });
    if (m30.length) html += '<h3 class="h3">Rotture del mese<small>' + K.eur(Math.round(rc)) + '</small></h3><div class="panel sp-carta">' + m30.map(function (m) { var g = bic(m.bicchiere_id); return '<div class="sp-ci2"><span class="sp-n"><b>' + (-m.delta) + ' × ' + esc(g ? g.nome : '?') + '</b><small>' + esc(K.dayShort(K.day(new Date(m.at)))) + (m.nota ? ' · ' + esc(m.nota) : '') + '</small></span><span class="sp-p">' + (m.costo != null ? K.eur(m.costo) : '') + '</span></div>'; }).join('') + '</div>';
    if (!S.bic.length) html += K.empty(IX.crack, 'Nessun bicchiere', can ? 'Aggiungi i bicchieri del bar con quantità, minimo e costo: le rotture si segnano con un tocco.' : 'Il barman li aggiungerà presto.');
    el.innerHTML = html;
    qa(el, '[data-g]').forEach(function (c) { c.onclick = function (e) { if (e.target.closest('button')) return; bicSheet(bic(c.dataset.g)); }; });
    qa(el, '[data-rot]').forEach(function (b) { b.onclick = function () { rotturaSheet(bic(b.dataset.rot)); }; });
    if (K.$('gAdd')) K.$('gAdd').onclick = function () { bicForm(null); };
  }
  function bicMuovi(g, delta, motivo, nota, msg) {
    K.vib(10);
    return K.rpc('ba_bic_muovi', { p_id: g.id, p_delta: delta, p_motivo: motivo, p_nota: nota || null }).then(function (ng) { Object.assign(g, ng); K.closeSheet(); K.view(); K.toast(msg); return K.reload(); }).catch(K.fail);
  }
  function rotturaSheet(g) {
    var mot = 'rottura';
    K.sheet('<small class="sp-k">Rottura</small><h3 class="fd sp-h">' + esc(g.nome) + '</h3><p class="hint">' + g.quantita + ' al bar' + (g.costo != null ? ' · ' + K.eur(g.costo) + ' l’uno' : '') + '. Resta nella storia, con il costo.</p>' +
      K.seg('rM', 'rottura', [['rottura', 'Rotto'], ['perso', 'Perso']]) + '<label class="fld"><span>Quanti</span>' + K.stepper('rQ', 1, 1, 99) + '</label>' + K.fld('Come', '<input id="rN" maxlength="120" placeholder="Lavastoviglie, vassoio, ospite…">') +
      '<button class="btn pri wide" id="rOk">Segna</button>',
    function (sh) {
      K.bindSeg(sh, 'rM', function (x) { mot = x; }); K.bindStepper(sh, 'rQ');
      q(sh, '#rOk').onclick = function () { var n = K.stpVal(sh, 'rQ'); this.disabled = true; bicMuovi(g, n, mot, q(sh, '#rN').value, n + ' × ' + g.nome + (mot === 'perso' ? ' perso' : ' rotto') + (g.costo != null ? ' · ' + K.eur(n * g.costo) : '')); };
    });
  }
  function bicSheet(g) {
    var can = CAN(), mv = S.bmov.filter(function (m) { return m.bicchiere_id === g.id; }).slice(0, 8), usa = S.dr.filter(function (d) { return d.bicchiere && d.bicchiere.toLowerCase() === g.nome.toLowerCase(); });
    K.sheet('<small class="sp-k">' + esc((GTIPI.filter(function (t) { return t[0] === g.tipo; })[0] || [0, ''])[1]) + (g.posizione ? ' · ' + esc(g.posizione) : '') + '</small><h3 class="fd sp-h">' + esc(g.nome) + '</h3>' +
      '<div class="sp-facts"><span><b>' + g.quantita + '</b> pezzi</span>' + (g.minimo != null ? '<span>minimo <b>' + g.minimo + '</b></span>' : '') + (g.costo != null ? '<span>costo <b>' + K.eur(g.costo) + '</b></span>' : '') + (g.contato_il ? '<span>contati ' + esc(K.dayShort(K.day(new Date(g.contato_il)))) + '</span>' : '') + '</div>' +
      (usa.length ? '<p class="hint">Per: ' + esc(usa.map(function (d) { return d.nome; }).join(', ')) + '</p>' : '') +
      (can ? '<label class="fld"><span>Contati adesso</span>' + K.stepper('gC', g.quantita, 0, 9999) + '</label><div class="sp-ft"><button class="btn" id="gRot">' + IX.crack + 'Rotto</button><button class="btn" id="gCar">' + IC.plus + 'Arrivati</button><button class="btn pri" id="gOk">' + IC.check + 'Salva la conta</button></div>' +
        '<div class="sp-menu" style="margin-top:12px"><button type="button" id="gEd">' + IC.edit + '<span><b>Modifica</b><small>nome, tipo, minimo, costo, posizione</small></span></button></div>' : '<div class="sp-ft"><button class="btn pri" id="gRot">' + IX.crack + 'Rotto</button></div>') +
      (mv.length ? '<h4 class="h3">Storia</h4><div class="panel sp-carta">' + mv.map(function (m) { return '<div class="sp-ci2"><span class="sp-n"><b>' + ({ rottura: 'Rotti', perso: 'Persi', carico: 'Arrivati', conta: 'Conta' })[m.motivo] + '</b><small>' + esc(K.dayShort(K.day(new Date(m.at)))) + ' ' + K.hhmm(m.at) + (m.nota ? ' · ' + esc(m.nota) : '') + '</small></span><span class="sp-p">' + (m.delta > 0 ? '+' : '') + m.delta + '</span></div>'; }).join('') + '</div>' : ''),
    function (sh) {
      if (q(sh, '#gC')) K.bindStepper(sh, 'gC');
      q(sh, '#gRot').onclick = function () { rotturaSheet(g); };
      if (q(sh, '#gCar')) q(sh, '#gCar').onclick = function () {
        K.sheet('<small class="sp-k">Arrivati</small><h3 class="fd sp-h">' + esc(g.nome) + '</h3><label class="fld"><span>Quanti</span>' + K.stepper('gA', 6, 1, 999) + '</label>' + K.fld('Fornitore o nota', '<input id="gAN" maxlength="120">') + '<button class="btn pri wide" id="gAOk">' + IC.plus + 'Aggiungi</button>',
          function (s2) { K.bindStepper(s2, 'gA'); q(s2, '#gAOk').onclick = function () { var n = K.stpVal(s2, 'gA'); this.disabled = true; bicMuovi(g, n, 'carico', q(s2, '#gAN').value, '+' + n + ' ' + g.nome); }; });
      };
      if (q(sh, '#gOk')) q(sh, '#gOk').onclick = function () { var n = K.stpVal(sh, 'gC'); bicMuovi(g, n - g.quantita, 'conta', null, 'Conta salvata: ' + n + ' ' + g.nome); };
      if (q(sh, '#gEd')) q(sh, '#gEd').onclick = function () { bicForm(g); };
    });
  }
  function bicForm(g) {
    var d = g ? Object.assign({}, g) : { tipo: 'tumbler', quantita: 24 };
    K.sheet('<small class="sp-k">' + (g ? 'Bicchiere' : 'Nuovo') + '</small><h3 class="fd sp-h">' + (g ? esc(g.nome) : 'Bicchiere o attrezzo') + '</h3>' +
      K.fld('Nome', '<input id="gN" maxlength="60" value="' + esc(d.nome || '') + '" placeholder="Es. Tumbler basso">') +
      '<label class="fld"><span>Tipo</span></label><div class="pills ba-gt">' + GTIPI.map(function (t) { return '<button type="button" class="pill' + (t[0] === d.tipo ? ' on' : '') + '" data-gt="' + t[0] + '">' + gIco(t[0]).replace(/width="22" height="22"/, 'width="16" height="16"') + t[1] + '</button>'; }).join('') + '</div>' +
      (!g ? '<label class="fld"><span>Quanti adesso</span>' + K.stepper('gQ', 24, 0, 9999) + '</label>' : '') +
      '<div class="grid2">' + K.fld('Minimo', '<input id="gM" inputmode="numeric" value="' + (d.minimo != null ? d.minimo : '') + '">') + K.fld('Costo l’uno', '<input id="gCo" inputmode="decimal" value="' + (d.costo != null ? String(d.costo).replace('.', ',') : '') + '" placeholder="€">') + '</div>' +
      K.fld('Posizione', '<input id="gP" maxlength="40" value="' + esc(d.posizione || '') + '" placeholder="Bancone, retro…">') +
      '<div class="row sp-acts"><button class="btn pri" id="gSv">' + (g ? 'Salva' : 'Aggiungi') + '</button>' + (g ? '<button class="btn danger" id="gDel">' + IC.trash + 'Elimina</button>' : '') + '</div>',
    function (sh) {
      if (!g) K.bindStepper(sh, 'gQ');
      qa(sh, '[data-gt]').forEach(function (b) { b.onclick = function () { d.tipo = b.dataset.gt; qa(sh, '[data-gt]').forEach(function (y) { y.classList.toggle('on', y === b); }); }; });
      q(sh, '#gSv').onclick = function () {
        var body = { nome: q(sh, '#gN').value.trim(), tipo: d.tipo, minimo: parseInt(q(sh, '#gM').value, 10), costo: K.num(q(sh, '#gCo').value), posizione: q(sh, '#gP').value.trim() || null };
        if (isNaN(body.minimo)) body.minimo = null; if (!body.nome) { q(sh, '#gN').focus(); return; }
        this.disabled = true;
        var p = g ? K.rawRest('ba_bicchieri?id=eq.' + g.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: body }) : K.rawRest('ba_bicchieri', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: Object.assign(body, { owner_id: S.ws, quantita: K.stpVal(sh, 'gQ'), contato_il: new Date().toISOString() }) });
        p.then(function () { K.closeSheet(); K.toast(g ? 'Salvato' : body.nome + ' aggiunto'); return K.reload(); }).catch(function (e) { K.fail(e); q(sh, '#gSv').disabled = false; });
      };
      if (q(sh, '#gDel')) q(sh, '#gDel').onclick = function () { if (!confirm('Eliminare ' + g.nome + '?')) return; K.rawRest('ba_bicchieri?id=eq.' + g.id, { method: 'DELETE' }).then(function () { K.closeSheet(); return K.reload(); }).catch(K.fail); };
    });
  }

  /* ══════════════ MOVIMENTI ══════════════ */
  function viewMov(el) {
    var gg = {}; S.mov.forEach(function (m) { var k = K.day(new Date(m.at)); (gg[k] = gg[k] || []).push(m); });
    var keys = Object.keys(gg).sort().reverse(), out = S.mov.filter(function (m) { return m.tipo === 'vendita' || m.tipo === 'omaggio' || m.tipo === 'uso'; });
    var cl = out.reduce(function (a, m) { return a + (+m.cl || 0); }, 0), car = S.mov.filter(function (m) { return m.tipo === 'carico'; }).length;
    var html = '<div class="sp-facts"><span><b>' + n2(Math.round(cl / 100 * 10) / 10) + '</b> litri versati</span><span><b>' + car + '</b> carichi</span><span>ultimi 60 giorni</span></div>';
    var tb = S.bt.filter(function (b) { return +cons(b).b30 > 0; }).sort(function (a, b) { return cons(b).b30 - cons(a).b30; }).slice(0, 6), mx = tb.length ? +cons(tb[0]).b30 : 1;
    if (tb.length) html += '<h3 class="h3">' + IX.up + 'Le più versate<small>30 giorni</small></h3><div class="panel ca-top">' + tb.map(function (b) { var x = +cons(b).b30; return '<div class="ca-tr" style="--p:' + Math.round(x / mx * 100) + '%;--c:' + CCOL[b.categoria] + '"><span><b>' + esc(b.nome) + '</b><small>' + esc(catNome(b.categoria)) + '</small></span><em>' + n2(Math.round(x * 10) / 10) + ' ' + (b.misura === 'pz' ? 'pz' : 'bt') + '</em></div>'; }).join('') + '</div>';
    var td = S.dr.filter(function (d) { return S.ven[d.id]; }).sort(function (a, b) { return S.ven[b.id] - S.ven[a.id]; }).slice(0, 6), md = td.length ? S.ven[td[0].id] : 1;
    if (td.length) html += '<h3 class="h3">' + IX.up + 'I drink più chiesti<small>30 giorni</small></h3><div class="panel ca-top">' + td.map(function (d) { return '<div class="ca-tr" style="--p:' + Math.round(S.ven[d.id] / md * 100) + '%;--c:var(--mod)"><span><b>' + esc(d.nome) + '</b><small>' + esc(d.categoria) + '</small></span><em>' + S.ven[d.id] + '</em></div>'; }).join('') + '</div>';
    html += keys.map(function (k) { return '<h3 class="h3">' + esc(K.dayLong(k)) + '<small>' + gg[k].length + '</small></h3><div class="panel sp-carta">' + gg[k].map(movRow).join('') + '</div>'; }).join('') || K.empty(IC.list, 'Nessun movimento', 'Carichi, dosi versate, rotture e conte compariranno qui.');
    el.innerHTML = html;
  }

  K.badges = function () { K.badge('bar', S.bt.filter(sotto).length, true); K.badge('bicchieri', S.bic.filter(gLow).length, true); K.badge('drink', S.dr.filter(function (d) { return d.in_carta && finiti(d).length; }).length, true); };
  K.start({
    load: load, realtime: ['ba_bottiglie', 'ba_drink', 'ba_bicchieri'],
    snapshot: function () { return { bt: S.bt, dr: S.dr, bic: S.bic, mov: S.mov, bmov: S.bmov, cons: S.cons, ven: S.ven, venB: S.venB }; },
    restore: function (c) { if (c) { S.bt = c.bt || []; S.dr = c.dr || []; S.bic = c.bic || []; S.mov = c.mov || []; S.bmov = c.bmov || []; S.cons = c.cons || {}; S.ven = c.ven || {}; S.venB = c.venB || {}; } },
    hasData: function () { return S.bt.length || S.dr.length; },
    views: { bar: viewBar, drink: viewDrink, bicchieri: viewBicchieri, movimenti: viewMov }
  });
})();
