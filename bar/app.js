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
  S.bt = []; S.dr = []; S.bic = []; S.mov = []; S.bmov = []; S.cons = {}; S.costi = {}; S.ven = {}; S.venB = {}; S.q = ''; S.f = ''; S.fd = '';
  var IX = { truck: I('<path d="M3 6h11v10H3zM14 9h4l3 3v4h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>', 18), count: I('<path d="M5 4h14v16H5z"/><path d="M9 8h6M9 12h6M9 16h3"/>', 18),
    up: I('<path d="M4 17l6-6 4 4 6-7"/><path d="M14 8h6v6"/>', 16), crack: I('<path d="M6.5 4h11l-1.4 15.2a1.4 1.4 0 0 1-1.4 1.3H9.3a1.4 1.4 0 0 1-1.4-1.3z"/><path d="M11 4l1.5 4-2 3 2 3"/>', 16),
    hour: I('<path d="M7 3h10M7 21h10M8 3c0 4.5 8 5.5 8 9s-8 4.5-8 9M16 3c0 4.5-8 5.5-8 9"/>', 12), shake: I('<path d="M8 8h8l-1 13H9z"/><path d="M9 8l.5-3h5l.5 3"/><path d="M10.5 5V3h3v2"/>', 16),
    ice: I('<rect x="5" y="5" width="9" height="9" rx="1.5"/><rect x="10" y="10" width="9" height="9" rx="1.5"/>', 16), camera: I('<path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>', 18),
    spark: I('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>', 18), doc: I('<path d="M6 3h9l3 3v15H6z"/><path d="M9 11h6M9 15h6M9 7h3"/>', 18), leaf: I('<path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14z"/><path d="M5 19l7-7"/>', 16) };
  var CAT = [['gin', 'Gin'], ['vodka', 'Vodka'], ['rum', 'Rum'], ['whisky', 'Whisky'], ['tequila', 'Tequila e mezcal'], ['brandy', 'Brandy e cognac'], ['aperitivo', 'Aperitivi e bitter'], ['vermouth', 'Vermouth'],
    ['amaro', 'Amari'], ['liquore', 'Liquori'], ['vino', 'Vini e bollicine'], ['birra', 'Birre'], ['bibita', 'Bibite e toniche'], ['sciroppo', 'Sciroppi'], ['preparazione', 'Fatti in casa'], ['altro', 'Altro']];
  var CCOL = { gin: '#6FA8C0', vodka: '#A9B7C6', rum: '#B06A2C', whisky: '#C68A3A', tequila: '#C9B260', brandy: '#9A4F2A', aperitivo: '#E0573A', vermouth: '#8B2A3A', amaro: '#5A4632', liquore: '#E2BE3C', vino: '#C9B458', birra: '#E1A93B', bibita: '#7FB8A3', sciroppo: '#D08AA0', altro: '#8A8F86' };
  var METODI = [['build', 'Build'], ['shake', 'Shake'], ['stir', 'Stir'], ['muddle', 'Muddle'], ['blend', 'Blend'], ['throw', 'Throw']];
  var GTIPI = [['tumbler', 'Tumbler'], ['highball', 'Highball'], ['coppa', 'Coppa'], ['martini', 'Martini'], ['calice', 'Calice'], ['flute', 'Flute'], ['tiki', 'Tiki'], ['shot', 'Shot'], ['mug', 'Mug'], ['brocca', 'Brocca'], ['attrezzo', 'Attrezzo'], ['altro', 'Altro']];
  var MOV = { carico: 'Carico', vendita: 'Versato', rottura: 'Rotta', omaggio: 'Omaggio', uso: 'Uso interno', inventario: 'Conta', costo: 'Costo' };
  var AL = ['glutine', 'crostacei', 'uova', 'pesce', 'arachidi', 'soia', 'latte', 'frutta a guscio', 'sedano', 'senape', 'sesamo', 'solfiti', 'lupini', 'molluschi'];
  function catNome(c) { return (CAT.filter(function (x) { return x[0] === c; })[0] || [0, 'Altro'])[1]; }
  function n2(x) { return String(Math.round(x * 100) / 100).replace('.', ','); }
  function load() {
    return K.rpc('ba_stato', { p_owner: S.ws }).then(function (d) {
      S.bt = d.bottiglie || []; S.dr = d.drink || []; S.bic = d.bicchieri || []; S.mov = d.movimenti || []; S.bmov = d.bic_mov || [];
      S.cons = {}; (d.consumo || []).forEach(function (c) { S.cons[c.bottiglia_id] = c; });
      S.costi = {}; (d.costi || []).forEach(function (c) { S.costi[c.bottiglia_id] = c; });
      S.ven = {}; S.venB = {}; (d.venduti || []).forEach(function (v) { if (v.drink_id) S.ven[v.drink_id] = +v.qta; if (v.bott_id) S.venB[v.bott_id] = +v.qta; });
      S.imp = d.impostazioni || {};
    });
  }
  /* ── v3: gradazione, aperte da troppo, preparazioni, costo che si vuole tenere ── */
  CCOL.preparazione = '#7FB38B';
  var TENUTA = { vermouth: 30, vino: 3, aperitivo: 180, liquore: 180, sciroppo: 30, bibita: 3 };
  var DIL = { shake: .25, stir: .2, throw: .15, build: .1, muddle: .15, blend: .3 };
  function tenuta(b) { return b.categoria === 'preparazione' ? +((b.ricetta || {}).giorni) || null : TENUTA[b.categoria] || null; }
  function apertaDa(b) { return b.aperta_il && +b.aperta > 0 ? Math.floor((Date.now() - new Date(b.aperta_il).getTime()) / 864e5) : null; }
  function troppo(b) { var t = tenuta(b), a = apertaDa(b); return t != null && a != null && a > t; }
  function gradi(d) {
    var alc = 0, vol = 0, ok = false;
    (d.ingredienti || []).forEach(function (x) { var b = x.b ? bott(x.b) : null, cl = b && b.misura === 'pz' ? (+x.pz || 1) * (+b.formato || 0) : +x.cl || 0; vol += cl; if (b && b.abv != null) { alc += cl * b.abv / 100; ok = true; } });
    if (!ok || !vol) return null;
    var tot = vol * (1 + (DIL[d.metodo] || 0));
    return { abv: Math.round(alc / tot * 1000) / 10, u: Math.round(alc * 10 * .789 / 12 * 10) / 10, ml: Math.round(tot * 10) };
  }
  function obPct() { return +S.imp.costo_pct || 22; }
  function conIng(x) { var n = String(x || '').toLowerCase(); return S.dr.filter(function (d) { return (d.ingredienti || []).some(function (i) { var b = i.b ? bott(i.b) : null; return (b ? b.nome + ' ' + (b.marca || '') + ' ' + catNome(b.categoria) : i.nome || '').toLowerCase().indexOf(n) > -1; }); }); }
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
      [['sotto', 'Sotto scorta', sc.length], ['aperte', 'Aperte', ap.length], ['vecchie', 'Aperte da troppo', S.bt.filter(troppo).length], ['carta', 'Lisci in carta', S.bt.filter(function (b) { return b.in_carta; }).length]].map(function (f) { return f[2] ? '<button type="button" class="chip' + (S.f === f[0] ? ' on' : '') + '" data-f="' + f[0] + '">' + f[1] + '<em>' + f[2] + '</em></button>' : ''; }).join('') +
      cats.map(function (c) { return '<button type="button" class="chip' + (S.f === c[0] ? ' on' : '') + '" data-f="' + c[0] + '">' + c[1] + '</button>'; }).join('') + '</div>' +
      (can ? '<div class="ca-tools"><button class="btn pri" id="bAdd">' + IC.plus + 'Bottiglia</button><button class="btn" id="bAi">' + IX.camera + 'Foto o fattura</button><button class="btn" id="bConta">' + IX.count + 'Conta il bar</button></div>' : '');
    var l = S.bt.filter(function (b) {
      var ok = !S.f || b.categoria === S.f || (S.f === 'sotto' && sotto(b)) || (S.f === 'aperte' && b.misura === 'cl' && +b.aperta > 0) || (S.f === 'vecchie' && troppo(b)) || (S.f === 'carta' && b.in_carta);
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
    if (K.$('bAi')) K.$('bAi').onclick = aiMenu;
    if (K.$('ordB')) K.$('ordB').onclick = ordineSheet;
  }
  function card(b) {
    var gf = giorniFine(b), ap = b.misura === 'cl' && +b.aperta > 0, cd = costoDose(b);
    return '<div class="ca-v ba-v' + (sotto(b) ? ' low' : '') + (tot(b) <= 0 ? ' out' : '') + '" data-b="' + b.id + '" style="--c:' + CCOL[b.categoria] + '">' +
      '<div class="ca-b ba-b">' + bottSvg(b) + '</div>' +
      '<div class="ca-ci"><b>' + esc(b.nome) + '</b><small>' + esc([b.marca && b.marca !== b.nome ? b.marca : '', b.misura === 'pz' ? 'a pezzi' : n2(+b.formato) + ' cl', b.posizione].filter(Boolean).join(' · ')) + '</small>' +
      '<div class="ca-tags">' + (b.in_carta && b.prezzo != null ? '<span class="cal">liscio ' + K.eur(b.prezzo) + '</span>' : '') + (b.misura === 'cl' ? '<span>dose ' + n2(+b.dose) + ' cl' + (cd != null ? ' · ' + K.eur(Math.round(cd * 100) / 100) : '') + '</span>' : '') +
        (gf != null && gf <= 14 ? '<span class="warn">' + IX.hour + 'finisce in ~' + gf + (gf === 1 ? ' giorno' : ' giorni') + '</span>' : '') +
        (troppo(b) ? '<span class="warn">' + (b.categoria === 'preparazione' ? 'fatto da ' : 'aperta da ') + apertaDa(b) + ' giorni</span>' : b.categoria === 'preparazione' && apertaDa(b) != null && tenuta(b) ? '<span>scade tra ' + Math.max(0, tenuta(b) - apertaDa(b)) + ' gg</span>' : '') +
        (b.abv != null && b.misura === 'cl' && b.categoria !== 'preparazione' ? '<span>' + n2(+b.abv) + '% vol</span>' : '') + '</div></div>' +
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
    var ric = cd && b.prezzo ? Math.round(+b.prezzo / cd * 10) / 10 : null, lv = Math.round((+b.aperta || 0) * 10), ad = apertaDa(b);
    K.sheet('<small class="sp-k">' + esc(catNome(b.categoria)) + (b.posizione ? ' · ' + esc(b.posizione) : '') + '</small><h3 class="fd sp-h">' + esc(b.nome) + '</h3>' +
      (ad != null && (tenuta(b) || b.categoria === 'preparazione') ? '<div class="notice' + (troppo(b) ? ' bad' : '') + '">' + (b.categoria === 'preparazione' ? 'Preparato' : 'Aperta') + ' da ' + ad + (ad === 1 ? ' giorno' : ' giorni') + (tenuta(b) ? ' · si tiene ' + tenuta(b) + ' giorni' + (troppo(b) ? ': assaggiala prima di servirla, o rifalla.' : '') : '') + (b.categoria === 'preparazione' && CAN() ? ' <button type="button" class="btn sm" id="bRif">Rifatto oggi</button>' : '') + '</div>' : '') +
      (b.ricetta && (b.ricetta.ingredienti || []).length ? '<p class="hint">Ricetta: ' + esc(b.ricetta.ingredienti.map(function (x) { return (x.cl ? n2(+x.cl) + ' cl ' : '') + x.nome; }).join(', ')) + ' · resa ' + n2(+b.ricetta.resa || 0) + ' cl</p>' : '') +
      '<div class="sp-facts"><span><b>' + (+b.piene || 0) + '</b> ' + unita(b, +b.piene) + '</span>' + (b.misura === 'cl' ? '<span>aperta <b>' + Math.round((+b.aperta || 0) * 100) + '%</b></span><span><b>' + n2(+b.formato) + '</b> cl</span>' : '') + (b.costo != null ? '<span>costo <b>' + K.eur(b.costo) + '</b>' + costoDelta(b) + '</span>' : '') + '</div>' +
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
      bindBott3(sh, b);
      q(sh, '#bOut').onclick = function () { uscita(b); };
      if (q(sh, '#bIn')) q(sh, '#bIn').onclick = function () { carico(b); };
      if (q(sh, '#bEd')) q(sh, '#bEd').onclick = function () { formSheet(b); };
      qa(sh, '[data-d]').forEach(function (x) { x.onclick = function () { drinkSheet(drink(x.dataset.d)); }; });
      qa(sh, '[data-lv]').forEach(function (x) { x.onclick = function () { var v = +x.dataset.lv / 10; qa(sh, '[data-lv]').forEach(function (y) { y.disabled = true; }); muovi(b, 'inventario', +b.piene || 0, 0, 'Livello della bottiglia aperta', b.nome + ': aperta al ' + Math.round(v * 100) + '%', v); }; });
    }, { tall: mv.length > 3 });
  }
  function bindBott3(sh, b) {
    if (q(sh, '#bRif')) q(sh, '#bRif').onclick = function () { K.patch('ba_bottiglie', b.id, { aperta: .999, aperta_il: new Date().toISOString() }).then(function () { K.closeSheet(); K.toast(b.nome + ': nuova preparazione'); return K.reload(); }).catch(K.fail); };
  }
  function movRow(m) {
    var b = bott(m.bottiglia_id), d = +m.delta, pz = b && b.misura === 'pz';
    var qt = m.tipo === 'costo' ? K.eur(m.costo_prima) + ' → ' + K.eur(m.costo_dopo) : m.cl && m.tipo !== 'carico' && m.tipo !== 'inventario' ? n2(+m.cl) + ' cl' : (d > 0 ? '+' : '') + n2(Math.round(d * 100) / 100) + (pz ? ' pz' : ' bt');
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
      '<div class="grid2">' + K.fld('Gradazione', '<input id="fAbv" inputmode="decimal" value="' + nf('abv') + '" placeholder="% vol">') + '<span></span></div>' +
      '<div id="fRic"' + (d.categoria === 'preparazione' ? '' : ' hidden') + '>' + ricettaEd(d.ricetta) + '</div>' +
      K.fld('Note', '<input id="fNo" maxlength="200" value="' + esc(d.note || '') + '">') +
      '<div class="row sp-acts"><button class="btn pri" id="fOk">' + (b ? 'Salva' : 'Aggiungi al bar') + '</button>' + (b ? '<button class="btn danger" id="fDel">' + IC.trash + 'Elimina</button>' : '') + '</div>',
    function (sh) {
      if (!b) K.bindStepper(sh, 'fB');
      bindRicetta(sh, d);
      q(sh, '#fCa').onchange = function () { q(sh, '#fRic').hidden = this.value !== 'preparazione'; };
      K.bindSeg(sh, 'fMi', function (x) { d.misura = x; q(sh, '#fClB').hidden = x === 'pz'; if (q(sh, '#fBL')) q(sh, '#fBL').textContent = x === 'pz' ? 'Pezzi adesso' : 'Bottiglie piene adesso'; });
      q(sh, '#fOk').onclick = function () {
        var body = { nome: q(sh, '#fN').value.trim(), marca: q(sh, '#fMa').value.trim() || null, categoria: q(sh, '#fCa').value, misura: d.misura, formato: d.misura === 'pz' ? (K.num(q(sh, '#fFo').value) || 33) : (K.num(q(sh, '#fFo').value) || 70),
          dose: d.misura === 'pz' ? (+d.dose || 4) : (K.num(q(sh, '#fDo').value) || 4), costo: K.num(q(sh, '#fC').value), prezzo: K.num(q(sh, '#fPr').value), in_carta: q(sh, '#fIc').checked,
          minimo: parseInt(q(sh, '#fM').value, 10), obiettivo: parseInt(q(sh, '#fOb').value, 10), fornitore: q(sh, '#fFn').value.trim() || null, posizione: q(sh, '#fPo').value.trim() || null, note: q(sh, '#fNo').value.trim() || null };
        if (isNaN(body.minimo)) body.minimo = null; if (isNaN(body.obiettivo)) body.obiettivo = null;
        var abv = K.num(q(sh, '#fAbv').value), nuove = 'abv' in (b || S.bt[0] || {});
        if (nuove || abv != null) body.abv = abv;
        if (body.categoria === 'preparazione') { var rc = leggiRicetta(sh); body.ricetta = rc.r; if (rc.costo != null) body.costo = Math.round(rc.costo / (rc.r.resa || body.formato) * body.formato * 100) / 100; }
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
    html += costiSaliti();
    html += '<div class="chips ca-f"><button type="button" class="chip' + (!S.fd ? ' on' : '') + '" data-fd="">Tutti</button>' + cats.map(function (c) { return '<button type="button" class="chip' + (S.fd === c ? ' on' : '') + '" data-fd="' + esc(c) + '">' + esc(c) + '</button>'; }).join('') + '</div>' +
      '<div class="ca-tools">' + (can ? '<button class="btn pri" id="dAdd">' + IC.plus + 'Drink</button><button class="btn" id="dAi">' + IX.spark + 'Con l’AI</button>' : '') + '<button class="btn" id="dAn">' + IX.spark + 'Analisi</button>' + (can ? '<button class="btn" id="dPrz">' + IC.euro + 'Prezzi</button>' : '') + '<button class="btn" id="dCarta">' + IC.print + 'Carta del bar</button>' + (can ? '<button class="btn" id="dSync">' + IC.sync + 'Nel Servizio</button>' : '') + '</div>';
    html += '<div class="srch">' + IC.search + '<input id="dQ" placeholder="Cerca un drink o un ingrediente (mezcal, Campari…)" value="' + esc(S.dq || '') + '" autocomplete="off"></div>';
    var dq = (S.dq || '').trim().toLowerCase(), ci = dq ? conIng(dq) : [];
    var l = S.dr.filter(function (d) { return (!S.fd || d.categoria === S.fd || (S.fd === 'fin' && d.in_carta && finiti(d).length) || (S.fd === 'alti' && alti.indexOf(d) > -1)) && (!dq || d.nome.toLowerCase().indexOf(dq) > -1 || ci.indexOf(d) > -1); });
    var gc = []; l.forEach(function (d) { if (gc.indexOf(d.categoria) < 0) gc.push(d.categoria); });
    gc.forEach(function (c) { var g = l.filter(function (d) { return d.categoria === c; }); html += '<h3 class="h3">' + esc(c) + '<small>' + g.length + '</small></h3><div class="ba-dl">' + g.map(dcard).join('') + '</div>'; });
    if (!S.dr.length) html += K.empty(IX.shake, 'Nessun drink', can ? 'Scrivi le ricette con le dosi in cl: il costo si calcola dalle bottiglie, il drink va nella carta del Servizio e ogni comanda scarica il bar.' : 'Il barman le scriverà presto.');
    else if (!l.length) html += '<p class="hint c">Nessun drink con questo filtro.</p>';
    el.innerHTML = html;
    qa(el, '[data-fd]').forEach(function (b) { b.onclick = function () { S.fd = S.fd === b.dataset.fd && b.dataset.fd ? '' : b.dataset.fd; K.view(); }; });
    qa(el, '[data-dr]').forEach(function (c) { c.onclick = function () { drinkSheet(drink(c.dataset.dr)); }; });
    if (K.$('dAdd')) K.$('dAdd').onclick = function () { drinkForm(null); };
    if (K.$('dCarta')) K.$('dCarta').onclick = cartaSheet;
    if (K.$('dAn')) K.$('dAn').onclick = analisiSheet;
    if (K.$('dPrz')) K.$('dPrz').onclick = prezziSheet;
    q(el, '#dQ').oninput = function () { S.dq = this.value; var p = this.selectionStart; K.view(); var x = K.$('dQ'); if (x) { x.focus(); x.setSelectionRange(p, p); } };
    if (K.$('dAi')) K.$('dAi').onclick = function () { aiInput('drink'); };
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
      (gradi(d) ? '<p class="ba-abv"><b>≈ ' + n2(gradi(d).abv) + '% vol</b> · ' + n2(gradi(d).u) + (gradi(d).u === 1 ? ' unità alcolica' : ' unità alcoliche') + ' · ' + gradi(d).ml + ' ml nel bicchiere' + (d.metodo && DIL[d.metodo] ? ' (con la diluizione)' : '') + '</p>' : '') +
      '<div class="ca-num"><span><small>costo</small><b>' + K.eur(c.costo) + '</b></span><span><small>prezzo</small><b>' + (d.prezzo != null ? K.eur(d.prezzo) : '—') + '</b></span>' +
        '<span><small>costo sul prezzo</small><b class="' + (pctCls(p) === 'bad' ? 'bad' : '') + '">' + (p != null ? p + '%' : '—') + '</b></span><span><small>margine</small><b>' + (mg != null ? K.eur(mg) : '—') + '</b></span>' +
        '<span><small>venduti in 30 giorni</small><b>' + (S.ven[d.id] || 0) + '</b></span></div>' +
      (c.manca.length ? '<p class="hint">Senza costo: ' + esc(c.manca.join(', ')) + ' (aggiungilo alla bottiglia).</p>' : '') +
      '<div class="ba-dtools"><button class="btn sm" id="dBa">' + IX.shake + 'Batch</button><button class="btn sm" id="dSt">' + IC.print + 'Scheda</button>' + (d.in_carta && (K.can('lead') || S.role === 'barman') && K.modOn('briefing') ? '<button class="btn sm" id="dPr">' + IX.spark + 'Proponilo stasera</button>' : '') + '</div>' +
      (can ? '<div class="sp-ft" style="margin-top:12px"><button class="btn pri" id="dEd">' + IC.edit + 'Modifica la ricetta</button></div>' : ''),
    function (sh) {
      if (q(sh, '#dEd')) q(sh, '#dEd').onclick = function () { drinkForm(d); };
      q(sh, '#dBa').onclick = function () { batchSheet(d); };
      q(sh, '#dSt').onclick = function () { schedaDrink(d); };
      if (q(sh, '#dPr')) q(sh, '#dPr').onclick = function () { var sv = K.serviceNow(); this.disabled = true; K.rpc('br_spingi_drink', { p_owner: S.ws, p_giorno: K.day(), p_servizio: sv, p_drink: d.id }).then(function () { K.toast(d.nome + ' tra i drink da proporre ' + (sv === 'pranzo' ? 'a pranzo' : 'stasera')); }).catch(K.fail); };
    });
  }
  /* ── v3: analisi della drink list (menu engineering): popolarità × margine ── */
  function analisiSheet() {
    var l = S.dr.filter(function (d) { return d.in_carta && d.prezzo > 0; });
    var tv = l.reduce(function (a, d) { return a + (S.ven[d.id] || 0); }, 0), soglia = l.length ? tv / l.length * .7 : 0;
    var mg = function (d) { return d.prezzo - costoDrink(d).costo; };
    var mm = tv ? l.reduce(function (a, d) { return a + mg(d) * (S.ven[d.id] || 0); }, 0) / tv : l.reduce(function (a, d) { return a + mg(d); }, 0) / (l.length || 1);
    var Q = [['stelle', 'Stelle', 'Si vendono e rendono: tenerle in vista, non toccarle.'], ['cavalli', 'Cavalli da lavoro', 'Si vendono ma rendono poco: alza un po’ il prezzo o abbassa il costo della ricetta.'], ['rebus', 'Rebus', 'Rendono ma si vendono poco: proponili, spostali in alto nella carta, raccontali.'], ['cani', 'Da ripensare', 'Poco venduti e poco margine: cambiali o toglili dalla carta.']];
    var cl = function (d) { var p = (S.ven[d.id] || 0) >= soglia && tv > 0, m = mg(d) >= mm; return p && m ? 'stelle' : p ? 'cavalli' : m ? 'rebus' : 'cani'; };
    K.sheet('<small class="sp-k">Drink in carta · 30 giorni</small><h3 class="fd sp-h">Analisi della drink list</h3><p class="hint">Popolare = venduto almeno il 70% della media (' + Math.round(soglia * 10) / 10 + '); margine alto = sopra il margine medio (' + K.eur(Math.round(mm * 100) / 100) + ').</p>' +
      (l.length && !tv ? '<p class="notice">Ancora nessuna vendita dal Servizio negli ultimi 30 giorni: l’analisi si riempie dopo qualche serata. Intanto, i margini: ' + l.slice().sort(function (a, b) { return mg(b) - mg(a); }).map(function (d) { return esc(d.nome) + ' ' + K.eur(Math.round(mg(d) * 100) / 100); }).join(' · ') + '.</p>' : l.length ? Q.map(function (x) { var g = l.filter(function (d) { return cl(d) === x[0]; }); return g.length ? '<section class="ba-q q-' + x[0] + '"><h4>' + x[1] + '<small>' + g.length + '</small></h4><p>' + x[2] + '</p>' + g.map(function (d) { return '<div><b>' + esc(d.nome) + '</b><span>' + (S.ven[d.id] || 0) + ' venduti · margine ' + K.eur(Math.round(mg(d) * 100) / 100) + '</span></div>'; }).join('') + '</section>' : ''; }).join('') : '<p class="hint c">Servono drink in carta con il prezzo.</p>'), function () {}, { tall: true });
  }
  // i prezzi al costo % che si vuole tenere (di solito 18–25%)
  function prezziSheet() {
    var can = K.can('admin');
    function cons(d) { var c = costoDrink(d).costo; return c > 0 ? Math.max(1, Math.round(c / (obPct() / 100) * 2) / 2) : null; }
    function lista() { return S.dr.filter(function (d) { var p = pct(d), c = cons(d); return d.in_carta && c != null && (d.prezzo == null || Math.abs(p - obPct()) > 3); }); }
    K.sheet('<small class="sp-k">Drink list</small><h3 class="fd sp-h">Prezzi da rivedere</h3><p class="hint">Il costo che volete tenere sul prezzo. Il prezzo consigliato è arrotondato ai 50 centesimi.</p>' + K.seg('pP', String(obPct()), [['18', '18%'], ['20', '20%'], ['22', '22%'], ['25', '25%']]) + '<div id="pL"></div>', function (sh) {
      var sel = {};
      function paint() {
        var l = lista(); sel = {}; l.forEach(function (d) { sel[d.id] = 1; });
        q(sh, '#pL').innerHTML = l.length ? '<div class="panel sp-carta">' + l.map(function (d) { return '<label class="sp-ci2 ca-rp"><input type="checkbox" data-sel="' + d.id + '" checked><span class="sp-n"><b>' + esc(d.nome) + '</b><small>costo ' + K.eur(costoDrink(d).costo) + ' · ora ' + (d.prezzo != null ? K.eur(d.prezzo) + ' (' + pct(d) + '%)' : 'senza prezzo') + '</small></span><span class="sp-p">' + K.eur(cons(d)) + '</span></label>'; }).join('') + '</div><button class="btn pri wide" id="pOk">Applica ai selezionati</button>' : '<p class="hint c">' + IC.check + ' Tutti i drink in carta sono intorno al ' + obPct() + '%.</p>';
        qa(sh, '[data-sel]').forEach(function (c) { c.onchange = function () { if (c.checked) sel[c.dataset.sel] = 1; else delete sel[c.dataset.sel]; }; });
        if (q(sh, '#pOk')) q(sh, '#pOk').onclick = function () {
          var ids = Object.keys(sel); if (!ids.length) return; this.disabled = true;
          Promise.all(ids.map(function (id) { return K.patch('ba_drink', id, { prezzo: cons(drink(id)) }); })).then(function () { return K.rpc('ba_sync_carta', { p_owner: S.ws }).catch(function () {}); })
            .then(function () { K.closeSheet(); K.toast(ids.length + (ids.length === 1 ? ' prezzo aggiornato' : ' prezzi aggiornati') + ', anche nel Servizio'); return K.reload(); }).catch(K.fail);
        };
      }
      K.bindSeg(sh, 'pP', function (x) {
        S.imp = Object.assign({}, S.imp, { costo_pct: +x }); paint();
        if (can) K.rest('sala_moduli?on_conflict=owner_id,module_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: { owner_id: S.ws, module_id: 'bar', settings: S.imp, updated_at: new Date().toISOString() } }).catch(function () {});
      });
      paint();
    }, { tall: true });
  }
  // il batch: la ricetta per N drink o al litro, con l'acqua della diluizione se si serve senza shaker
  function batchSheet(d) {
    var n = 10, acqua = d.metodo === 'stir' || d.metodo === 'shake';
    function vol1() { return (d.ingredienti || []).reduce(function (a, x) { var b = x.b ? bott(x.b) : null; return a + (b && b.misura === 'pz' ? 0 : +x.cl || 0); }, 0); }
    function righe(k) { return (d.ingredienti || []).map(function (x) { var b = x.b ? bott(x.b) : null; return { nome: b ? b.nome : x.nome, q: b && b.misura === 'pz' ? (+x.pz || 1) * k + ' pz' : n2(Math.round((+x.cl || 0) * k * 10) / 10) + ' cl' }; }); }
    K.sheet('<small class="sp-k">' + esc(d.nome) + '</small><h3 class="fd sp-h">Batch</h3>' + K.seg('bN', '10', [['10', '10 drink'], ['20', '20 drink'], ['50', '50 drink'], ['l', 'Un litro']]) +
      (DIL[d.metodo] ? '<label class="sp-chk"><input type="checkbox" id="bAq"' + (acqua ? ' checked' : '') + '> Aggiungi l’acqua della diluizione (si serve dal frigo, senza ghiaccio nello shaker)</label>' : '') + '<div id="bL"></div><button class="btn wide" id="bSh">' + IC.share + 'Manda la ricetta</button>', function (sh) {
      function k() { return n === 'l' ? 100 / (vol1() * (1 + (acqua && DIL[d.metodo] ? DIL[d.metodo] : 0)) || 1) : n; }
      function testo() { var kk = k(); return d.nome + ' · batch ' + (n === 'l' ? 'da un litro (' + Math.round(kk * 10) / 10 + ' drink)' : 'per ' + n) + '\n' + righe(kk).map(function (r) { return '· ' + r.q + ' ' + r.nome; }).join('\n') + (acqua && DIL[d.metodo] ? '\n· ' + n2(Math.round(vol1() * DIL[d.metodo] * kk * 10) / 10) + ' cl acqua (diluizione)' : '') + '\nPer servire: ' + n2(Math.round(vol1() * (1 + (acqua && DIL[d.metodo] ? DIL[d.metodo] : 0)) * 10) / 10) + ' cl a drink'; }
      function paint() { q(sh, '#bL').innerHTML = '<pre class="sp-ticket">' + esc(testo()) + '</pre>'; }
      K.bindSeg(sh, 'bN', function (x) { n = x === 'l' ? 'l' : +x; paint(); });
      if (q(sh, '#bAq')) q(sh, '#bAq').onchange = function () { acqua = this.checked; paint(); };
      q(sh, '#bSh').onclick = function () { K.condividi('Batch ' + d.nome, testo()); };
      paint();
    });
  }
  // la scheda tecnica da appendere al bancone
  function schedaDrink(d) {
    var g = gradi(d), c = costoDrink(d);
    K.stampa('<div class="fg"><h1>' + esc(d.nome) + '</h1><h2>' + esc(S.kname) + ' · ' + esc(d.categoria) + '</h2><table><tr><th>Dose</th><th>Ingrediente</th></tr>' + (d.ingredienti || []).map(function (x) { var b = x.b ? bott(x.b) : null; return '<tr><td>' + (dosa(x) || '—') + '</td><td>' + esc(b ? b.nome : x.nome) + '</td></tr>'; }).join('') + '</table>' +
      '<h3>Servizio</h3><p>' + esc([d.metodo ? (METODI.filter(function (m) { return m[0] === d.metodo; })[0] || [0, d.metodo])[1] : '', d.bicchiere, d.ghiaccio ? 'ghiaccio: ' + d.ghiaccio : '', d.guarnizione ? 'guarnizione: ' + d.guarnizione : ''].filter(Boolean).join(' · ')) + '</p>' +
      (d.racconto ? '<h3>Come raccontarlo</h3><p>' + esc(d.racconto) + '</p>' : '') + ((d.allergeni || []).length ? '<h3>Allergeni</h3><p>' + esc(d.allergeni.join(', ')) + '</p>' : '') +
      '<h3>Numeri</h3><p>' + [g ? '≈ ' + n2(g.abv) + '% vol, ' + n2(g.u) + ' unità alcoliche' : '', 'costo ' + K.eur(c.costo), d.prezzo != null ? 'prezzo ' + K.eur(d.prezzo) + (pct(d) != null ? ' (' + pct(d) + '%)' : '') : ''].filter(Boolean).join(' · ') + '</p></div>');
  }
  // preparazioni della casa: ingredienti (dalle bottiglie o comprati a parte), resa e tenuta; il costo si calcola
  function ricettaEd(r) {
    r = r || { ingredienti: [], resa: 50, giorni: 7 };
    var rows = (r.ingredienti || []).concat([{}]).map(function (x, i) { return ricRow(x, i); }).join('');
    return '<label class="fld"><span>Ricetta della preparazione</span></label><div id="rRows">' + rows + '</div><button type="button" class="btn sm" id="rAdd">' + IC.plus + 'Ingrediente</button>' +
      '<div class="grid2" style="margin-top:8px">' + K.fld('Resa (cl)', '<input id="rRe" inputmode="decimal" value="' + n2(+r.resa || 50) + '">') + K.fld('Si tiene (giorni)', '<input id="rGi" inputmode="numeric" value="' + (r.giorni || '') + '">') + '</div><p class="hint" id="rCo"></p>';
  }
  function ricRow(x, i) {
    return '<div class="ba-rr" data-rr="' + i + '"><select data-k="b"><option value="">Altro (comprato a parte)</option>' + S.bt.filter(function (b) { return b.misura === 'cl' && b.categoria !== 'preparazione'; }).map(function (b) { return '<option value="' + b.id + '"' + (x.b === b.id ? ' selected' : '') + '>' + esc(b.nome) + '</option>'; }).join('') + '</select>' +
      '<input data-k="nome" placeholder="Nome" value="' + esc(x.b ? '' : x.nome || '') + '"' + (x.b ? ' hidden' : '') + '><input data-k="cl" inputmode="decimal" placeholder="cl" value="' + (x.cl != null ? n2(+x.cl) : '') + '"><input data-k="costo" inputmode="decimal" placeholder="€" value="' + (x.costo != null && !x.b ? n2(+x.costo) : '') + '"' + (x.b ? ' hidden' : '') + '></div>';
  }
  function leggiRicetta(sh) {
    var ing = [], c = 0, ok = false;
    qa(sh, '.ba-rr').forEach(function (r) {
      var b = r.querySelector('[data-k="b"]').value, nome = r.querySelector('[data-k="nome"]').value.trim(), cl = K.num(r.querySelector('[data-k="cl"]').value), co = K.num(r.querySelector('[data-k="costo"]').value);
      if (b) { var bb = bott(b); ing.push({ b: b, nome: bb.nome, cl: cl || 0 }); if (bb.costo != null && cl) { c += cl / bb.formato * bb.costo; ok = true; } }
      else if (nome) { ing.push({ nome: nome, cl: cl || 0, costo: co }); if (co != null) { c += co; ok = true; } }
    });
    return { r: { ingredienti: ing, resa: K.num(q(sh, '#rRe').value) || 50, giorni: parseInt(q(sh, '#rGi').value, 10) || null }, costo: ok ? c : null };
  }
  function bindRicetta(sh, d) {
    if (!q(sh, '#rRows')) return;
    function calc() { var x = leggiRicetta(sh), f = K.num(q(sh, '#fFo').value) || 70; q(sh, '#rCo').textContent = x.costo != null ? 'Costo della preparazione ' + K.eur(Math.round(x.costo * 100) / 100) + ' per ' + n2(x.r.resa) + ' cl → ' + K.eur(Math.round(x.costo / x.r.resa * f * 100) / 100) + ' a bottiglia da ' + n2(f) + ' cl' : ''; }
    function bind() { qa(sh, '.ba-rr').forEach(function (r) { r.querySelector('[data-k="b"]').onchange = function () { var on = !!this.value; r.querySelector('[data-k="nome"]').hidden = on; r.querySelector('[data-k="costo"]').hidden = on; calc(); }; qa(r, 'input').forEach(function (i) { i.oninput = calc; }); }); }
    q(sh, '#rAdd').onclick = function () { var w = document.createElement('div'); w.innerHTML = ricRow({}, qa(sh, '.ba-rr').length); q(sh, '#rRows').appendChild(w.firstChild); bind(); };
    q(sh, '#rRe').oninput = calc; bind(); calc();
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

  /* ══════════════ COSTI ══════════════ */
  // di quanto è cambiato il costo dall'ultima volta (fattura, listino o a mano)
  function delta(c) { return c && +c.prima > 0 ? Math.round((+c.dopo - +c.prima) / +c.prima * 1000) / 10 : null; }
  function costoDelta(b) { var c = S.costi[b.id], d = delta(c); return d ? ' <em class="ba-dlt ' + (d > 0 ? 'up' : 'down') + '">' + (d > 0 ? '+' : '') + String(d).replace('.', ',') + '% dal ' + esc(K.dayShort(K.day(new Date(c.at)))) + '</em>' : ''; }
  // i costi saliti negli ultimi 60 giorni e i drink che toccano, col prezzo per tornare al 22%
  function costiSaliti() {
    var l = S.bt.filter(function (b) { var c = S.costi[b.id]; return c && delta(c) > 0 && Date.now() - new Date(c.at).getTime() < 60 * 864e5; });
    if (!l.length) return '';
    return '<section class="panel ba-up"><h4>' + IX.up + 'Costi saliti<small>ultimi 60 giorni</small></h4>' + l.map(function (b) {
      var c = S.costi[b.id], dr = S.dr.filter(function (d) { return d.in_carta && (d.ingredienti || []).some(function (x) { return x.b === b.id; }); });
      return '<div class="ba-upr"><span class="ba-uph"><b>' + esc(b.nome) + '</b><small>' + K.eur(c.prima) + ' → ' + K.eur(c.dopo) + '</small><em class="ba-dlt up">+' + String(delta(c)).replace('.', ',') + '%</em></span>' +
        (!dr.length ? '<small class="ba-upn">' + (b.in_carta ? 'liscio in carta a ' + K.eur(b.prezzo) : 'nessun drink in carta la usa') + '</small>' : '') +
        (dr.length ? '<span class="ba-upd">' + dr.map(function (d) { var p = pct(d), sug = Math.ceil(costoDrink(d).costo / 0.22); return '<button type="button" class="pill" data-dr="' + d.id + '">' + esc(d.nome) + (p != null ? ' <i class="ba-fc ' + pctCls(p) + '">' + p + '%</i>' : '') + (p > 22 && d.prezzo != null && sug > d.prezzo ? ' <small>→ ' + K.eur(sug) + '</small>' : '') + '</button>'; }).join('') + '</span>' : '') + '</div>';
    }).join('') + '</section>';
  }

  /* ══════════════ AI: fatture, conta da foto, ricette ══════════════ */
  function norm(x) { return String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\b\d+([.,]\d+)?\s*(cl|ml|lt|l)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim(); }
  function pulito(n) { return String(n || '').split(' · ')[0].replace(/\s*\([^)]*\)\s*$/, '').trim(); }
  // la bottiglia del bar che corrisponde a un nome letto (nome, marca, formato)
  function trovaB(nome, marca, formato) {
    var n = norm(pulito(nome)), m = norm(marca), best = null, bs = 0;
    if (!n) return null;
    S.bt.forEach(function (b) {
      var bn = norm(b.nome), bm = norm(b.marca), sc = bn === n ? 100 : (bn.length > 2 && n.length > 2 && (n.indexOf(bn) > -1 || bn.indexOf(n) > -1)) ? 75 : 0;
      if (!sc) { var a = n.split(' ').filter(function (w) { return w.length > 2; }), c = (bn + ' ' + bm).split(' ').filter(function (w) { return w.length > 2; }), k = a.filter(function (w) { return c.indexOf(w) > -1; }).length; if (k) sc = Math.round(k / Math.max(a.length, 1) * 70); }
      if (sc && m && bm && (bm.indexOf(m) > -1 || m.indexOf(bm) > -1)) sc += 10;
      if (sc && +formato > 0 && b.misura === 'cl') sc += Math.abs(+b.formato - +formato) < 1 ? 8 : -15;
      if (sc > bs) { bs = sc; best = b; }
    });
    return bs >= 50 ? best : null;
  }
  function nomiBar(conCome) { return S.bt.map(function (b) { return b.nome + (conCome ? ' · ' + (b.misura === 'pz' ? 'a pezzi' : n2(+b.formato) + ' cl') : ' (' + catNome(b.categoria).toLowerCase() + ')'); }); }
  function aiMenu() {
    K.sheet('<small class="sp-k">Con l’AI</small><h3 class="fd sp-h">Cosa fotografi?</h3><div class="sp-menu">' +
      '<button type="button" id="aDoc">' + IX.doc + '<span><b>Fattura, DDT o listino</b><small>carica le bottiglie arrivate e aggiorna i costi; un listino aggiorna solo i costi</small></span></button>' +
      '<button type="button" id="aCon">' + IX.camera + '<span><b>Conta da foto</b><small>lo scaffale, il bancone o il frigo, oppure il foglio della conta scritto a mano</small></span></button>' +
      '<button type="button" id="aDr">' + IX.spark + '<span><b>Ricette e drink list</b><small>dalla carta, dal ricettario o solo dai nomi: le dosi dei classici le propongo io</small></span></button></div>',
    function (sh) { q(sh, '#aDoc').onclick = function () { aiInput('bar_doc'); }; q(sh, '#aCon').onclick = function () { aiInput('bar_conta'); }; q(sh, '#aDr').onclick = function () { aiInput('drink'); }; });
  }
  var AIT = {
    bar_doc: ['Fattura, DDT o listino', 'Fotografa il documento del fornitore (anche più pagine). Leggo prodotti, bottiglie o pezzi e costo netto: tu controlli gli abbinamenti, poi carico e aggiorno i costi in un colpo.', 'Fotografa il documento', 'Oppure incolla le righe: «Gin Mare 70 cl 6 bt 27,00»…'],
    bar_conta: ['Conta da foto', 'Una foto per ripiano (scaffale, bancone, frigo) o il foglio della conta. Riconosco le bottiglie e stimo il livello di quelle aperte a decimi: controlla e correggi prima di salvare. Non fotografare due volte lo stesso ripiano: le foto si sommano.', 'Fotografa il bar', ''],
    drink: ['Ricette con l’AI', 'Fotografa la carta dei drink o il ricettario, oppure scrivi solo i nomi: per i classici propongo le dosi standard, collego gli ingredienti alle bottiglie del bar e calcolo il costo.', 'Fotografa la carta', 'Es. «Negroni, Espresso Martini, Paloma, Hugo» oppure «Spritz della casa: Aperol 6, prosecco 9, soda, 12 €»']
  };
  function aiInput(mode) {
    var t = AIT[mode];
    K.sheet('<small class="sp-k">Con l’AI</small><h3 class="fd sp-h">' + t[0] + '</h3><p class="hint">' + t[1] + '</p>' +
      '<div class="pr-impb"><button class="btn pri" id="aF">' + IX.camera + t[2] + '</button><input type="file" id="aFile" accept="image/*" multiple hidden></div>' +
      (t[3] ? '<textarea id="aT" rows="5" class="pr-ta" placeholder="' + esc(t[3]) + '"></textarea><div class="row sp-acts"><button class="btn" id="aGo">' + IX.spark + 'Leggi il testo</button></div>' : ''),
    function (sh) {
      var f = q(sh, '#aFile');
      q(sh, '#aF').onclick = function () { f.value = ''; f.click(); };
      f.onchange = function () { var l = Array.prototype.slice.call(f.files || [], 0, mode === 'bar_conta' ? 8 : 6); if (l.length) aiLeggi(mode, l, q(sh, '#aT') ? q(sh, '#aT').value.trim() : ''); };
      if (q(sh, '#aGo')) q(sh, '#aGo').onclick = function () { var x = q(sh, '#aT').value.trim(); if (x.length < 2) { q(sh, '#aT').focus(); return; } aiLeggi(mode, [], x); };
    });
  }
  function aiLeggi(mode, files, testo) {
    var t = AIT[mode], w = K.sheet('<small class="sp-k">' + t[0] + '</small><h3 class="fd sp-h">Leggo…</h3><div class="sp-rc-wait"><span class="spin"></span><p>' + (mode === 'bar_conta' ? 'Guardo le bottiglie, una foto alla volta' : mode === 'drink' ? 'Ricette, dosi e bottiglie del bar' : 'Prodotti, quantità e costi') + ': qualche secondo</p></div>');
    Promise.all(files.map(function (x) { return K.riduci(x, mode === 'bar_conta' ? 1600 : undefined); })).then(function (imgs) {
      return K.ai({ mode: mode, images: imgs, text: testo || '', nomi: { bottiglie: nomiBar(mode !== 'drink'), bicchieri: S.bic.filter(function (g) { return g.tipo !== 'attrezzo'; }).map(function (g) { return g.nome; }), drink: S.dr.map(function (d) { return d.nome; }) } });
    }).then(function (j) {
      if (!K.$('sheet')) return;
      if (mode === 'bar_doc') revDoc(j.documento || {}, j.ocr || ''); else if (mode === 'bar_conta') revConta(j.righe || []); else revDrink(j.drink || [], j.ocr || '');
    }).catch(function (e) { if (K.$('sheet') !== w) return; q(w, '.sh-body').innerHTML = '<small class="sp-k">' + t[0] + '</small><h3 class="fd sp-h">Non ci sono riuscito</h3><div class="notice bad">' + esc(e.message || String(e)) + '</div><p class="hint">Puoi sempre farlo a mano.</p>'; });
  }
  function selB(k, sel, nuova) {
    return '<select data-k="' + k + '" aria-label="Bottiglia">' + (nuova ? '<option value="nuova"' + (sel === 'nuova' ? ' selected' : '') + '>+ ' + nuova + '</option>' : '<option value="">— non è del bar —</option>') +
      CAT.map(function (c) { var g = S.bt.filter(function (b) { return b.categoria === c[0]; }); return g.length ? '<optgroup label="' + c[1] + '">' + g.map(function (b) { return '<option value="' + b.id + '"' + (b.id === sel ? ' selected' : '') + '>' + esc(b.nome) + (b.misura === 'cl' && +b.formato !== 70 ? ' · ' + n2(+b.formato) + ' cl' : '') + '</option>'; }).join('') + '</optgroup>' : ''; }).join('') + '</select>';
  }
  function bindR(sh, R, after) {
    sh.addEventListener('change', function (e) { var k = e.target && e.target.dataset && e.target.dataset.k; if (!k) return; var p = k.split('.'), o = R[+p[0]]; if (p.length === 4) o = o[p[1]][+p[2]]; o[p[p.length - 1]] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; if (after) after(p[p.length - 1], e.target, o); });
  }
  // la fattura (o il listino): righe abbinate, quantità, costo con la differenza; quanto cambiano i drink
  function revDoc(d, ocr) {
    var R = (d.righe || []).filter(function (r) { return r && r.nome; }).map(function (r) {
      var b = trovaB(r.nome, r.marca, r.formato_cl), pr = r.prezzo != null && !isNaN(+r.prezzo) ? Math.round(+r.prezzo * 100) / 100 : null;
      return { nome: pulito(r.nome), marca: r.marca || '', categoria: CCOL[r.categoria] ? r.categoria : 'altro', misura: r.misura === 'pz' ? 'pz' : 'cl', formato: +r.formato_cl || (r.misura === 'pz' ? 33 : 70), qta: r.qta == null ? '' : Math.max(0, Math.round(+r.qta)), costo: pr == null ? '' : String(pr).replace('.', ','), b: b ? b.id : 'nuova', on: true };
    });
    var modo = d.tipo === 'listino' || (R.length && R.every(function (r) { return r.qta === '' || +r.qta === 0; })) ? 'costi' : 'carica';
    var nota = [d.tipo === 'listino' ? 'Listino' : d.tipo === 'ddt' ? 'DDT' : 'Fattura', d.numero, d.fornitore ? '— ' + d.fornitore : ''].filter(Boolean).join(' ');
    K.closeSheet(true);
    K.sheet('', function (sh) {
      function impatto() {
        var cambi = {}; R.forEach(function (r) { var c = K.num(r.costo); if (r.on && r.b && r.b !== 'nuova' && c != null && bott(r.b) && c !== +bott(r.b).costo) cambi[r.b] = c; });
        var ids = Object.keys(cambi); if (!ids.length) return '';
        var old = {}; ids.forEach(function (id) { old[id] = bott(id).costo; bott(id).costo = cambi[id]; });
        var nuovi = {}; S.dr.forEach(function (x) { nuovi[x.id] = pct(x); });
        ids.forEach(function (id) { bott(id).costo = old[id]; });
        var tocca = S.dr.filter(function (x) { return x.in_carta && nuovi[x.id] != null && nuovi[x.id] !== pct(x); });
        return '<div class="ba-imp"><b>' + ids.length + (ids.length === 1 ? ' costo cambia' : ' costi cambiano') + '</b>' + (tocca.length ? '<span>' + tocca.slice(0, 6).map(function (x) { return esc(x.nome) + ' ' + pct(x) + '% → <i class="ba-fc ' + pctCls(nuovi[x.id]) + '">' + nuovi[x.id] + '%</i>'; }).join(' · ') + (tocca.length > 6 ? ' · …' : '') + '</span>' : '<span>nessun drink in carta cambia costo</span>') + '</div>';
      }
      function riga(r, i) {
        var b = r.b && r.b !== 'nuova' ? bott(r.b) : null, c = K.num(r.costo), dl = b && b.costo != null && c != null && +b.costo > 0 ? Math.round((c - b.costo) / b.costo * 1000) / 10 : null;
        return '<div class="sp-rc-r ba-dr' + (r.on ? '' : ' off') + '" data-i="' + i + '"><input type="checkbox" data-k="' + i + '.on"' + (r.on ? ' checked' : '') + ' aria-label="Usa"><div class="ba-drm"><small>Letto: ' + esc([r.nome, r.marca && r.marca !== r.nome ? r.marca : '', r.misura === 'cl' ? n2(r.formato) + ' cl' : 'a pezzi'].filter(Boolean).join(' · ')) + '</small>' +
          selB(i + '.b', r.b, 'nuova bottiglia nel bar') +
          (r.b === 'nuova' ? '<div class="ba-new"><select data-k="' + i + '.categoria">' + CAT.map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === r.categoria ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select><select data-k="' + i + '.misura"><option value="cl"' + (r.misura === 'cl' ? ' selected' : '') + '>a dosi</option><option value="pz"' + (r.misura === 'pz' ? ' selected' : '') + '>a pezzi</option></select>' + (r.misura === 'cl' ? '<label class="ba-iq"><input data-k="' + i + '.formato" inputmode="decimal" value="' + n2(r.formato) + '"><small>cl</small></label>' : '') + '</div>' : '') +
          '<div class="ba-drn">' + (modo === 'carica' ? '<label class="ba-iq"><input data-k="' + i + '.qta" inputmode="numeric" value="' + r.qta + '"><small>' + ((b ? b.misura : r.misura) === 'pz' ? 'pz' : 'bt') + '</small></label>' : '') +
          '<label class="ba-iq"><input data-k="' + i + '.costo" inputmode="decimal" value="' + esc(r.costo) + '" placeholder="€"><small>€ l’uno</small></label>' +
          (b && b.costo != null ? '<small class="ba-was">era ' + K.eur(b.costo) + (dl ? ' <em class="ba-dlt ' + (dl > 0 ? 'up' : 'down') + '">' + (dl > 0 ? '+' : '') + String(dl).replace('.', ',') + '%</em>' : '') + '</small>' : '') + '</div></div></div>';
      }
      function paint() {
        q(sh, '.sh-body').innerHTML = '<small class="sp-k">' + esc(nota || 'Documento') + (d.data ? ' · ' + esc(d.data) : '') + '</small><h3 class="fd sp-h">' + (R.length ? R.length + (R.length === 1 ? ' prodotto letto' : ' prodotti letti') : 'Nessun prodotto trovato') + '</h3>' +
          (R.length ? K.seg('aM', modo, [['carica', 'Carica e aggiorna i costi'], ['costi', 'Solo i costi']]) + '<div id="aImp">' + impatto() + '</div>' + R.map(riga).join('') : '<p class="hint">Rifai la foto più vicina e dritta, o incolla le righe.</p>') +
          (ocr ? '<details class="sp-rc-ocr"><summary>Testo letto</summary><pre>' + esc(ocr) + '</pre></details>' : '');
        if (R.length) K.bindSeg(sh, 'aM', function (v) { modo = v; paint(); });
        var f = q(sh, '.sh-foot'); f.hidden = !R.length; foot(f);
      }
      function foot(f) {
        var l = R.filter(function (r) { return r.on; }), n = l.filter(function (r) { return modo === 'costi' ? K.num(r.costo) != null : Math.round(+r.qta) > 0 || K.num(r.costo) != null; }).length;
        f.innerHTML = '<div class="sp-ft"><button class="btn" id="aNo">Lascia stare</button><button class="btn pri" id="aOk"' + (n ? '' : ' disabled') + '>' + IC.check + (modo === 'costi' ? 'Aggiorna ' + n + (n === 1 ? ' costo' : ' costi') : 'Carica ' + n + (n === 1 ? ' riga' : ' righe')) + '</button></div>';
        q(f, '#aNo').onclick = function () { K.closeSheet(); };
        q(f, '#aOk').onclick = salva;
      }
      function salva() {
        var l = R.filter(function (r) { return r.on; }), st = { nuove: 0, pezzi: 0, costi: 0, ko: [] }; this.disabled = true;
        l.reduce(function (p, r) {
          return p.then(function () {
            var c = K.num(r.costo), qn = modo === 'carica' ? Math.max(0, Math.round(+r.qta || 0)) : 0;
            if (r.b === 'nuova') {
              var body = { id: K.uuid(), owner_id: S.ws, nome: r.nome, marca: r.marca || null, categoria: r.categoria, misura: r.misura, formato: r.misura === 'pz' ? (+r.formato || 33) : (K.num(String(r.formato)) || 70), dose: r.categoria === 'vino' ? 9 : 4, costo: c, fornitore: d.fornitore || null, in_carta: false };
              return K.rawRest('ba_bottiglie', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: body }).then(function () { st.nuove++; if (qn) { st.pezzi += qn; return K.rpc('ba_muovi', { p_bott: body.id, p_tipo: 'carico', p_qta: qn, p_nota: nota }); } });
            }
            var b = bott(r.b); if (!b) return;
            var pr = Promise.resolve();
            if (c != null && c !== +b.costo) { if (b.costo == null) pr = K.patch('ba_bottiglie', b.id, { costo: c }); else pr = K.rpc('ba_costo', { p_bott: b.id, p_costo: c, p_nota: nota }); st.costi++; }
            if (!b.fornitore && d.fornitore) { var p0 = pr; pr = p0.then(function () { return K.patch('ba_bottiglie', b.id, { fornitore: d.fornitore }); }); }
            return pr.then(function () { if (qn) { st.pezzi += qn; return K.rpc('ba_muovi', { p_bott: b.id, p_tipo: 'carico', p_qta: qn, p_nota: nota }); } });
          }).catch(function (e) { st.ko.push(r.nome + ': ' + K.errText(e)); });
        }, Promise.resolve()).then(sync).then(function () {
          K.closeSheet();
          K.toast([st.pezzi ? '+' + st.pezzi + ' tra bottiglie e pezzi' : '', st.costi ? st.costi + (st.costi === 1 ? ' costo aggiornato' : ' costi aggiornati') : '', st.nuove ? st.nuove + (st.nuove === 1 ? ' bottiglia nuova' : ' bottiglie nuove') : ''].filter(Boolean).join(' · ') + (st.ko.length ? ' · da sistemare: ' + st.ko.join('; ') : '') || 'Niente da fare', !!st.ko.length);
          return K.reload();
        });
      }
      bindR(sh, R, function (k) { if (k === 'b' || k === 'misura') paint(); else if (k === 'costo' || k === 'on') { var x = q(sh, '#aImp'); if (x) x.innerHTML = impatto(); qa(sh, '.ba-dr').forEach(function (el) { var r = R[+el.dataset.i]; el.classList.toggle('off', !r.on); }); foot(q(sh, '.sh-foot')); } else foot(q(sh, '.sh-foot')); });
      paint();
    }, { tall: true });
  }
  // la conta da foto: per ogni bottiglia riconosciuta, quello che ho visto contro quello che c'è; si salvano le differenze
  function revConta(righe) {
    var R = righe.filter(function (r) { return r && r.nome; }).map(function (r) {
      var b = trovaB(r.nome); return { nome: pulito(r.nome), b: b ? b.id : '', piene: Math.max(0, Math.round(+r.piene || 0)), liv: r.livello == null ? 0 : Math.max(0, Math.min(9, Math.round(+r.livello))), cert: r.certezza || 'media', on: !!b };
    });
    K.closeSheet(true);
    K.sheet('', function (sh) {
      function diff(r) { var b = bott(r.b); return b && (+r.piene !== (+b.piene || 0) || (b.misura === 'cl' && +r.liv !== Math.round((+b.aperta || 0) * 10))); }
      function paint() {
        var visti = R.filter(function (r) { return r.b; }).length;
        q(sh, '.sh-body').innerHTML = '<small class="sp-k">Conta da foto</small><h3 class="fd sp-h">' + (R.length ? R.length + (R.length === 1 ? ' bottiglia vista' : ' bottiglie viste') : 'Non vedo bottiglie') + '</h3>' +
          (R.length ? '<p class="hint">' + visti + ' abbinate al bar. Controlla soprattutto i livelli e le righe «da controllare»; le bottiglie che non sono nelle foto restano come sono.</p>' : '<p class="hint">Fotografa un ripiano alla volta, con le etichette verso di te e una buona luce.</p>') +
          R.map(function (r, i) {
            var b = bott(r.b), cl = !b || b.misura === 'cl';
            return '<div class="sp-rc-r ba-cr' + (diff(r) ? ' chg' : '') + '"><input type="checkbox" data-k="' + i + '.on"' + (r.on ? ' checked' : '') + ' aria-label="Usa"><div class="ba-drm"><small>Visto: ' + esc(r.nome) + (r.cert === 'bassa' ? ' · <em class="amb">da controllare</em>' : '') + '</small>' + selB(i + '.b', r.b) +
              '<div class="ba-drn"><label class="ba-iq"><input data-k="' + i + '.piene" inputmode="numeric" value="' + r.piene + '"><small>' + (cl ? 'piene' : 'pz') + '</small></label>' +
              (cl ? '<select class="ba-cs" data-k="' + i + '.liv" aria-label="Aperta">' + [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (x) { return '<option value="' + x + '"' + (x === +r.liv ? ' selected' : '') + '>' + (x ? '+' + x * 10 + '%' : '+ 0') + '</option>'; }).join('') + '</select>' : '') +
              (b ? '<small class="ba-was">ora ' + (+b.piene || 0) + (b.misura === 'cl' && +b.aperta ? ' + ' + Math.round(+b.aperta * 100) + '%' : '') + '</small>' : '') + '</div></div></div>';
          }).join('');
        var f = q(sh, '.sh-foot'), n = R.filter(function (r) { return r.on && diff(r); }).length; f.hidden = !R.length;
        f.innerHTML = '<div class="sp-ft"><button class="btn" id="aNo">Lascia stare</button><button class="btn pri" id="aOk"' + (n ? '' : ' disabled') + '>' + IC.check + (n ? 'Salva ' + n + (n === 1 ? ' differenza' : ' differenze') : 'Nessuna differenza') + '</button></div>';
        q(f, '#aNo').onclick = function () { K.closeSheet(); };
        q(f, '#aOk').onclick = function () {
          var l = R.filter(function (r) { return r.on && diff(r); }); this.disabled = true;
          l.reduce(function (p, r) { return p.then(function () { return K.rpc('ba_muovi', { p_bott: r.b, p_tipo: 'inventario', p_qta: +r.piene, p_aperta: +r.liv / 10, p_nota: 'Conta da foto' }); }); }, Promise.resolve())
            .then(function () { K.closeSheet(); K.toast('Conta da foto salvata · ' + l.length + (l.length === 1 ? ' bottiglia corretta' : ' bottiglie corrette')); return K.reload(); }).catch(K.fail);
        };
      }
      bindR(sh, R, function (k, t, o) { if (k === 'b') o.on = !!o.b; paint(); });
      paint();
    }, { tall: true });
  }
  // le ricette lette o proposte: ingredienti collegati alle bottiglie, costo e costo %, nuove o aggiornate
  function revDrink(list, ocr) {
    var R = list.filter(function (x) { return x && x.nome; }).map(function (x) {
      var ex = S.dr.filter(function (d) { return norm(d.nome) === norm(x.nome); })[0];
      return { on: true, ex: ex ? ex.id : null, nome: x.nome, categoria: x.categoria || (ex ? ex.categoria : 'Cocktail'), prezzo: x.prezzo != null && !isNaN(+x.prezzo) ? String(x.prezzo).replace('.', ',') : (ex && ex.prezzo != null ? String(ex.prezzo).replace('.', ',') : ''),
        ing: (x.ingredienti || []).filter(function (i) { return i && i.nome; }).map(function (i) { var b = trovaB(i.nome); return { b: b ? b.id : '', nome: b ? b.nome : pulito(i.nome), q: b && b.misura === 'pz' ? (+i.pz || 1) : i.cl != null && !isNaN(+i.cl) ? String(+i.cl).replace('.', ',') : (+i.pz ? +i.pz : '') }; }),
        metodo: METODI.some(function (m) { return m[0] === x.metodo; }) ? x.metodo : null, bicchiere: x.bicchiere || null, ghiaccio: x.ghiaccio || null, guarnizione: x.guarnizione || null, racconto: x.racconto || null,
        allergeni: (x.allergeni || []).filter(function (a) { return AL.indexOf(a) > -1; }), proposte: !!x.dosi_proposte };
    });
    function comeDrink(r) { return { prezzo: K.num(r.prezzo), ingredienti: r.ing.map(function (i) { var b = i.b ? bott(i.b) : null, o = { b: i.b || null, nome: i.nome }; if (b && b.misura === 'pz') o.pz = K.num(String(i.q)) || 1; else o.cl = K.num(String(i.q)); return o; }) }; }
    K.closeSheet(true);
    K.sheet('', function (sh) {
      function paint() {
        q(sh, '.sh-body').innerHTML = '<small class="sp-k">Ricette con l’AI</small><h3 class="fd sp-h">' + (R.length ? R.length + (R.length === 1 ? ' drink' : ' drink') : 'Nessun drink trovato') + '</h3>' +
          (R.length ? '<p class="hint">Controlla dosi e bottiglie: gli ingredienti «senza scorta» non scaricano il bar. Le ricette con lo stesso nome di un drink che c’è già lo aggiornano.</p>' : '') +
          R.map(function (r, i) {
            var cd = comeDrink(r), c = costoDrink(cd), p = cd.prezzo > 0 && c.costo > 0 ? Math.round(c.costo / cd.prezzo * 100) : null;
            return '<div class="ba-rd' + (r.on ? '' : ' off') + '"><div class="ba-rdh"><input type="checkbox" data-k="' + i + '.on"' + (r.on ? ' checked' : '') + ' aria-label="Usa"><input class="ba-rdn" data-k="' + i + '.nome" value="' + esc(r.nome) + '" aria-label="Nome">' +
              '<label class="ba-iq"><input data-k="' + i + '.prezzo" inputmode="decimal" value="' + esc(r.prezzo) + '" placeholder="€"><small>€</small></label></div>' +
              '<div class="ca-tags"><span>' + (r.ex ? 'aggiorna la ricetta' : 'nuovo') + '</span><span>' + esc(r.categoria) + '</span>' + (r.proposte ? '<span class="warn">dosi proposte: controllale</span>' : '') + (r.bicchiere ? '<span>' + esc(r.bicchiere) + '</span>' : '') +
                '<span class="ba-fc ' + pctCls(p) + '">costo ' + K.eur(c.costo) + (p != null ? ' · ' + p + '%' : '') + '</span></div>' +
              r.ing.map(function (x, j) { var b = x.b ? bott(x.b) : null; return '<div class="ba-rdi">' + selB(i + '.ing.' + j + '.b', x.b) + (!b ? '<span class="ba-rdx">' + esc(x.nome) + ' <small>senza scorta</small></span>' : '') + '<label class="ba-iq"><input data-k="' + i + '.ing.' + j + '.q" inputmode="decimal" value="' + esc(String(x.q)) + '"><small>' + (b && b.misura === 'pz' ? 'pz' : 'cl') + '</small></label></div>'; }).join('') + '</div>';
          }).join('') + (ocr ? '<details class="sp-rc-ocr"><summary>Testo letto</summary><pre>' + esc(ocr) + '</pre></details>' : '');
        var f = q(sh, '.sh-foot'), n = R.filter(function (r) { return r.on && String(r.nome).trim(); }).length; f.hidden = !R.length;
        f.innerHTML = '<div class="sp-ft"><button class="btn" id="aNo">Lascia stare</button><button class="btn pri" id="aOk"' + (n ? '' : ' disabled') + '>' + IC.check + 'Salva ' + n + (n === 1 ? ' drink' : ' drink') + '</button></div>';
        q(f, '#aNo').onclick = function () { K.closeSheet(); };
        q(f, '#aOk').onclick = salva;
      }
      function salva() {
        var l = R.filter(function (r) { return r.on && String(r.nome).trim(); }), nn = 0, na = 0, ko = []; this.disabled = true;
        l.reduce(function (p, r) {
          return p.then(function () {
            var cd = comeDrink(r), body = { nome: String(r.nome).trim(), categoria: r.categoria, prezzo: cd.prezzo, ingredienti: cd.ingredienti, metodo: r.metodo, bicchiere: r.bicchiere, ghiaccio: r.ghiaccio, guarnizione: r.guarnizione, racconto: r.racconto, allergeni: r.allergeni };
            if (r.ex) return K.rawRest('ba_drink?id=eq.' + r.ex, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: body }).then(function () { na++; });
            return K.rawRest('ba_drink', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: Object.assign(body, { id: K.uuid(), owner_id: S.ws, in_carta: true, ordine: S.dr.length + nn + 1 }) }).then(function () { nn++; });
          }).catch(function (e) { ko.push(r.nome + ': ' + K.errText(e)); });
        }, Promise.resolve()).then(sync).then(function () {
          K.closeSheet(); K.toast([nn ? nn + (nn === 1 ? ' drink nuovo' : ' drink nuovi') : '', na ? na + (na === 1 ? ' ricetta aggiornata' : ' ricette aggiornate') : ''].filter(Boolean).join(' · ') + (ko.length ? ' · da sistemare: ' + ko.join('; ') : '') + ' · nella carta del Servizio', !!ko.length); return K.reload();
        });
      }
      bindR(sh, R, function (k) { if (k === 'b') { R.forEach(function (r) { r.ing.forEach(function (x) { var b = x.b ? bott(x.b) : null; if (b) { x.nome = b.nome; if (b.misura === 'pz' && !(+x.q >= 1)) x.q = 1; if (b.misura === 'cl' && !K.num(String(x.q))) x.q = String(+b.dose).replace('.', ','); } }); }); } paint(); });
      paint();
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
  function scostHTML() {
    var inv = S.mov.filter(function (m) { return m.tipo === 'inventario'; }); if (!inv.length) return '';
    var conte = {}; inv.forEach(function (m) { var k = K.day(new Date(m.at)), b = bott(m.bottiglia_id); var c = conte[k] = conte[k] || { cl: 0, eu: 0, l: [] }; var cl = b && b.misura === 'cl' ? +m.delta * +b.formato : 0; c.cl += cl; c.eu += m.valore != null ? +m.valore : b ? +m.delta * (+b.costo || 0) : 0; if (b) c.l.push({ b: b, d: +m.delta, cl: cl }); });
    var ver = S.mov.filter(function (m) { return (m.tipo === 'vendita' || m.tipo === 'omaggio' || m.tipo === 'uso') && Date.now() - new Date(m.at).getTime() < 30 * 864e5; }).reduce(function (a, m) { return a + (+m.cl || 0); }, 0);
    var per = Object.keys(conte).filter(function (k) { return Date.now() - new Date(k).getTime() < 31 * 864e5; }).reduce(function (a, k) { return a + conte[k].cl; }, 0);
    return '<h3 class="h3">' + IX.hour + 'Scostamenti tra le conte<small>' + Object.keys(conte).length + '</small></h3>' +
      (ver && per < 0 ? '<p class="hint">In 30 giorni le conte hanno trovato <b>' + n2(Math.round(-per)) + ' cl</b> in meno di quanto risultava: il <b>' + Math.round(-per / ver * 1000) / 10 + '%</b> di quello versato (sopra il 3–5% sono dosi abbondanti, omaggi non segnati o rotture).</p>' : '') +
      '<div class="panel sp-carta ca-red">' + Object.keys(conte).sort().reverse().slice(0, 5).map(function (k) { var c = conte[k]; return '<div class="sp-ci2"><span class="sp-n"><b>Conta del ' + esc(K.dayShort(k)) + '</b><small>' + c.l.filter(function (x) { return Math.abs(x.d) >= .01; }).map(function (x) { return esc(x.b.nome) + ' ' + (x.cl ? (x.cl > 0 ? '+' : '') + n2(Math.round(x.cl)) + ' cl' : (x.d > 0 ? '+' : '') + n2(x.d)); }).join(' · ') + '</small></span><span class="sp-p ' + (c.eu < 0 ? 'bad' : '') + '">' + (c.eu > 0 ? '+' : c.eu < 0 ? '−' : '') + K.eur(Math.abs(Math.round(c.eu * 100) / 100)) + '</span></div>'; }).join('') + '</div>';
  }
  function viewMov(el) {
    var gg = {}; S.mov.forEach(function (m) { var k = K.day(new Date(m.at)); (gg[k] = gg[k] || []).push(m); });
    var keys = Object.keys(gg).sort().reverse(), out = S.mov.filter(function (m) { return m.tipo === 'vendita' || m.tipo === 'omaggio' || m.tipo === 'uso'; });
    var cl = out.reduce(function (a, m) { return a + (+m.cl || 0); }, 0), car = S.mov.filter(function (m) { return m.tipo === 'carico'; }).length;
    var html = '<div class="sp-facts"><span><b>' + n2(Math.round(cl / 100 * 10) / 10) + '</b> litri versati</span><span><b>' + car + '</b> carichi</span><span>ultimi 60 giorni</span></div>';
    var tb = S.bt.filter(function (b) { return +cons(b).b30 > 0; }).sort(function (a, b) { return cons(b).b30 - cons(a).b30; }).slice(0, 6), mx = tb.length ? +cons(tb[0]).b30 : 1;
    html += scostHTML();
    if (tb.length) html += '<h3 class="h3">' + IX.up + 'Le più versate<small>30 giorni</small></h3><div class="panel ca-top">' + tb.map(function (b) { var x = +cons(b).b30; return '<div class="ca-tr" style="--p:' + Math.round(x / mx * 100) + '%;--c:' + CCOL[b.categoria] + '"><span><b>' + esc(b.nome) + '</b><small>' + esc(catNome(b.categoria)) + '</small></span><em>' + n2(Math.round(x * 10) / 10) + ' ' + (b.misura === 'pz' ? 'pz' : 'bt') + '</em></div>'; }).join('') + '</div>';
    var td = S.dr.filter(function (d) { return S.ven[d.id]; }).sort(function (a, b) { return S.ven[b.id] - S.ven[a.id]; }).slice(0, 6), md = td.length ? S.ven[td[0].id] : 1;
    if (td.length) html += '<h3 class="h3">' + IX.up + 'I drink più chiesti<small>30 giorni</small></h3><div class="panel ca-top">' + td.map(function (d) { return '<div class="ca-tr" style="--p:' + Math.round(S.ven[d.id] / md * 100) + '%;--c:var(--mod)"><span><b>' + esc(d.nome) + '</b><small>' + esc(d.categoria) + '</small></span><em>' + S.ven[d.id] + '</em></div>'; }).join('') + '</div>';
    html += keys.map(function (k) { return '<h3 class="h3">' + esc(K.dayLong(k)) + '<small>' + gg[k].length + '</small></h3><div class="panel sp-carta">' + gg[k].map(movRow).join('') + '</div>'; }).join('') || K.empty(IC.list, 'Nessun movimento', 'Carichi, dosi versate, rotture e conte compariranno qui.');
    el.innerHTML = html;
  }

  K.badges = function () { K.badge('bar', S.bt.filter(sotto).length, true); K.badge('bicchieri', S.bic.filter(gLow).length, true); K.badge('drink', S.dr.filter(function (d) { return d.in_carta && finiti(d).length; }).length, true); };
  K.start({
    load: load, realtime: ['ba_bottiglie', 'ba_drink', 'ba_bicchieri'],
    snapshot: function () { return { bt: S.bt, dr: S.dr, bic: S.bic, mov: S.mov, bmov: S.bmov, cons: S.cons, ven: S.ven, venB: S.venB, costi: S.costi, imp: S.imp }; },
    restore: function (c) { if (c) { S.bt = c.bt || []; S.dr = c.dr || []; S.bic = c.bic || []; S.mov = c.mov || []; S.bmov = c.bmov || []; S.cons = c.cons || {}; S.ven = c.ven || {}; S.venB = c.venB || {}; S.costi = c.costi || {}; S.imp = c.imp || {}; } },
    hasData: function () { return S.bt.length || S.dr.length; },
    views: { bar: viewBar, drink: viewDrink, bicchieri: viewBicchieri, movimenti: viewMov }
  });
})();
