/* ═══════════════════════════════════════════════════════════════════
   SALA PRO — modulo OSPITALITÀ (camere, soggiorni, pacchetti, room dining)
   Oggi        arrivi (camera pronta? amenity da preparare), partenze con il conto della camera, ospiti in casa
               con i servizi inclusi di oggi (colazione segnata, cena da prenotare o prenotata), prossimi arrivi;
               arrivi da foto o testo (lista del gestionale, email di agenzia) con l'AI
   Camere      la mappa delle camere per piano: libere, occupate, in arrivo, in partenza; pulizie con un tocco
   Room dining gli ordini dalla carta del Servizio alla camera, con lo stato della consegna; inclusi nel pacchetto
               o addebitati in camera; scaricano cantina e bar
   Pacchetti   i pacchetti salvati con i servizi inclusi: si cambiano una volta e valgono per tutti i soggiorni
   La scheda ospite è quella delle Prenotazioni: allergie, preferenze e VIP valgono anche per ristorante e bar.
   Database: ospitalita/supabase/schema.sql (os_stato, os_soggiorno_salva, os_soggiorno_stato, os_ordina…).
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var I = function (d, w) { return '<svg viewBox="0 0 24 24" width="' + (w || 22) + '" height="' + (w || 22) + '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
  var K = SPKit({ mod: 'ospitalita', prefix: 'os_', cache: true, tabs: ['oggi', 'camere', 'room', 'pacchetti'],
    titles: { oggi: 'Ospitalità', camere: 'Camere', room: 'Room dining', pacchetti: 'Pacchetti' }, tabLbl: { oggi: 'Oggi', camere: 'Camere', room: 'Room dining', pacchetti: 'Pacchetti' },
    icons: { tab_oggi: I('<path d="M3 19.5V8l9-4.5L21 8v11.5"/><path d="M3 19.5h18"/><path d="M8 19.5v-5h3v5"/><path d="M14 12.5h3.5v3H14z"/>'), tab_camere: I('<path d="M3 18v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6"/><path d="M3 15h18M3 18v2M21 18v2"/><path d="M6 10V7a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 12 7v3"/>'),
      tab_room: I('<path d="M4 17h16"/><path d="M5.5 17a6.5 6.5 0 0 1 13 0"/><path d="M12 8.5V7M10.5 7h3"/><path d="M3 20h18"/>'), tab_pacchetti: I('<path d="M4 8.5h16v4H4z"/><path d="M5.5 12.5v8h13v-8"/><path d="M12 8.5v12"/><path d="M12 8.5C9 8.5 7.5 3.5 10 3.5c1.5 0 2 2.5 2 5 0-2.5.5-5 2-5 2.5 0 1 5-2 5z"/>') } });
  if (K.dead) return;
  var S = K.S, esc = K.esc, IC = K.IC, q = K.q, qa = K.qa;
  S.ric = []; S.imp = {}; S.cam = []; S.pac = []; S.sog = []; S.uso = []; S.add = []; S.ord = []; S.cene = []; S.carta = []; S.osp = []; S.oggi = K.day(); S.g = S.oggi; S.cf = ''; S.rf = 'fare';
  var IX = { key: I('<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l2.5 2.5M14 9l2 2"/>', 16), bag: I('<rect x="4" y="7" width="16" height="13" rx="2"/><path d="M9 7V4.5h6V7"/><path d="M4 12h16"/>', 16), bell: I('<path d="M4 17h16"/><path d="M5.5 17a6.5 6.5 0 0 1 13 0"/><path d="M12 8.5V7M10.5 7h3"/>', 16),
    camera: I('<path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>', 18), spark: I('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>', 18), wa: I('<path d="M4 20l1.3-3.9A8 8 0 1 1 8 19z"/>', 16),
    euro: I('<path d="M17 6.5A6.5 6.5 0 1 0 17 17.5"/><path d="M4 10.5h9M4 13.5h9"/>', 16), broom: I('<path d="M14 4l-4 8"/><path d="M6 13h8l2 7H4z"/><path d="M8 16v4M11 16v4"/>', 16), moon: I('<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z"/>', 14) };
  var VT = { colazione: ['Colazione', '☕'], pranzo: ['Pranzo', '🍝'], cena: ['Cena', '🍽'], room_dining: ['Room dining', '🛎'], bevanda: ['Bevande', '🥂'], amenity: ['Amenity in camera', '🎁'], spa: ['Spa e benessere', '💆'], transfer: ['Transfer', '🚘'], escursione: ['Escursione', '⛵'], credito: ['Credito', '€'], altro: ['Altro', '✦'] };
  var QU = { ogni_giorno: 'ogni giorno', arrivo: 'all’arrivo', una_volta: 'una volta', partenza: 'alla partenza' };
  var CS = { pronta: ['Pronta', 'ok'], da_rifare: ['Da rifare', 'warn'], in_pulizia: ['In pulizia', 'mid'], fuori_servizio: ['Fuori servizio', 'bad'] };
  var COLORI = ['#2A4FA5', '#3D7A4A', '#B0485E', '#C98A2B', '#1D6B73', '#7C8A78'];
  var LINGUE = ['Italiano', 'Inglese', 'Tedesco', 'Francese', 'Spagnolo', 'Olandese', 'Portoghese', 'Russo', 'Cinese', 'Giapponese', 'Arabo'];
  var MODELLI = {
    bb: ['Bed & Breakfast', 'Camera e colazione', [['colazione', 'Colazione', 'ogni_giorno', 1, true]]],
    hb: ['Mezza pensione', 'Colazione e cena (bevande escluse)', [['colazione', 'Colazione', 'ogni_giorno', 1, true], ['cena', 'Cena al ristorante', 'ogni_giorno', 1, true]]],
    fb: ['Pensione completa', 'Colazione, pranzo e cena', [['colazione', 'Colazione', 'ogni_giorno', 1, true], ['pranzo', 'Pranzo', 'ogni_giorno', 1, true], ['cena', 'Cena al ristorante', 'ogni_giorno', 1, true]]],
    rom: ['Romantico', 'Bollicine in camera, colazione in camera, una cena degustazione', [['room_dining', 'Colazione in camera', 'ogni_giorno', 1, true], ['amenity', 'Bollicine e fragole in camera', 'arrivo', 1, false], ['cena', 'Cena degustazione', 'una_volta', 1, true], ['altro', 'Late check-out', 'partenza', 1, false]]],
    wel: ['Benessere', 'Colazione, massaggio e credito al bar', [['colazione', 'Colazione', 'ogni_giorno', 1, true], ['spa', 'Massaggio 50′', 'una_volta', 1, true], ['credito', 'Credito bar', 'una_volta', 1, false, 40]]]
  };
  function chiave() { return 'k' + Math.random().toString(36).slice(2, 8); }
  function canOs() { return ['owner', 'admin', 'maitre', 'hostess', 'chef_de_rang'].indexOf(S.role) > -1; }
  function load() {
    return K.rpc('os_stato', { p_owner: S.ws, p_giorno: K.day() }).then(function (d) {
      S.cam = d.camere || []; S.pac = d.pacchetti || []; S.sog = d.soggiorni || []; S.uso = d.uso || []; S.add = d.addebiti || []; S.ord = d.ordini || []; S.cene = d.cene || []; S.carta = d.carta || []; S.osp = d.ospiti || []; S.oggi = K.day(); S.ric = d.richieste || []; S.imp = d.impostazioni || {};
    });
  }
  function cam(id) { return S.cam.filter(function (c) { return c.id === id; })[0]; }
  function pac(id) { return S.pac.filter(function (p) { return p.id === id; })[0]; }
  function sog(id) { return S.sog.filter(function (s) { return s.id === id; })[0]; }
  function osp(id) { return S.osp.filter(function (o) { return o.id === id; })[0]; }
  function num(s) { var c = cam(s.camera_id); return c ? c.num : null; }
  function notti(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 864e5); }
  function pers(s) { return (+s.adulti || 0) + (+s.bambini || 0); }
  function voci(s) { var p = pac(s.pacchetto_id); return ((p && p.voci) || []).concat(s.extra || []); }
  function usi(s, k) { return S.uso.filter(function (u) { return u.soggiorno_id === s.id && u.voce === k; }); }
  // i giorni in cui un servizio è dovuto: la colazione è la mattina dopo ogni notte, il resto ogni sera del soggiorno
  function giorni(v, s) {
    var out = [], a = s.arrivo, b = s.partenza, colaz = v.tipo === 'colazione' || (v.tipo === 'room_dining' && /colaz/i.test(v.nome || ''));
    if (v.quando === 'arrivo') return [a];
    if (v.quando === 'partenza') return [b];
    if (v.quando === 'una_volta') return null;
    for (var d = colaz ? K.addDays(a, 1) : a; colaz ? d <= b : d < b; d = K.addDays(d, 1)) out.push(d);
    return out;
  }
  function qtaV(v, s) { return (+v.qta || 1) * (v.persona ? pers(s) : 1); }
  // com'è un servizio in un giorno: dovuto, già goduto, prenotato (la cena)
  function statoV(v, s, g) {
    var u = usi(s, v.k), gg = giorni(v, s);
    if (!gg) { var fatto = u[0]; return { oggi: !fatto && g >= s.arrivo && g <= s.partenza, fatto: !!fatto, quando: fatto ? fatto.giorno : null, tot: 1, usati: fatto ? 1 : 0 }; }
    var ok = gg.indexOf(g) > -1, uOggi = u.filter(function (x) { return x.giorno === g; })[0];
    return { oggi: ok, fatto: !!uOggi, tot: gg.length, usati: gg.filter(function (d) { return u.some(function (x) { return x.giorno === d; }); }).length, giorni: gg };
  }
  function cenaDi(s, g) { return S.cene.filter(function (c) { return c.soggiorno_id === s.id && c.giorno === g && c.stato !== 'cancellata' && c.stato !== 'no_show'; })[0]; }
  function conto(s) { var l = S.add.filter(function (a) { return a.soggiorno_id === s.id; }); return { righe: l, tot: l.filter(function (a) { return !a.incluso; }).reduce(function (x, a) { return x + (+a.importo || 0); }, 0), inc: l.filter(function (a) { return a.incluso; }).reduce(function (x, a) { return x + (+a.importo || 0); }, 0) }; }
  function profilo(s) { return s.ospite_id ? osp(s.ospite_id) : null; }
  function allergie(s) { var o = profilo(s), a = (s.allergie || []).slice(); ((o && o.allergie) || []).forEach(function (x) { if (a.indexOf(x) < 0) a.push(x); }); return a; }
  function chi(s) { return s.adulti + (s.adulti === 1 ? ' adulto' : ' adulti') + (s.bambini ? ' · ' + s.bambini + (s.bambini === 1 ? ' bambino' : ' bambini') : ''); }
  function dateTxt(s) { var n = notti(s.arrivo, s.partenza); return 'dal ' + K.dayShort(s.arrivo) + ' al ' + K.dayShort(s.partenza) + ' · ' + n + (n === 1 ? ' notte' : ' notti'); }
  function pacChip(s) { var p = pac(s.pacchetto_id); return p ? '<span class="os-pk" style="--pc:' + esc(p.colore || '#7C8A78') + '">' + esc(p.nome) + '</span>' : ''; }
  function allChips(a) { return a.length ? '<span class="os-al">' + IC.warn + esc(a.join(', ')) + '</span>' : ''; }
  // camere: chi c'è in un giorno
  function occupante(c, g) {
    return S.sog.filter(function (s) { return s.camera_id === c.id && (s.stato === 'arrivato' || (s.stato === 'prenotato' && s.arrivo <= g && s.partenza > g)); })
      .sort(function (a, b) { return a.stato === 'arrivato' ? -1 : 1; })[0] || null;
  }
  function arrivoIn(c, g) { return S.sog.filter(function (s) { return s.camera_id === c.id && s.stato === 'prenotato' && s.arrivo === g; })[0] || null; }
  function statoCam(c, g) {
    var o = occupante(c, g), a = arrivoIn(c, g);
    if (c.stato === 'fuori_servizio') return 'fuori';
    if (o && o.stato === 'arrivato' && o.partenza <= g) return 'parte';
    if (o && o.stato === 'arrivato') return 'occupata';
    if (a) return 'arriva';
    return 'libera';
  }
  function liberaPer(c, a, b, escl) { return !S.sog.some(function (s) { return s.camera_id === c.id && s.id !== escl && (s.stato === 'prenotato' || s.stato === 'arrivato') && s.arrivo < b && s.partenza > a; }); }

  /* ══════════════ OGGI ══════════════ */
  function viewOggi(el) {
    var g = S.g, can = canOs();
    var arr = S.sog.filter(function (s) { return s.stato === 'prenotato' && s.arrivo <= g && s.partenza > g; }).sort(function (a, b) { return (a.ora_arrivo || '99') < (b.ora_arrivo || '99') ? -1 : 1; });
    var par = S.sog.filter(function (s) { return s.stato === 'arrivato' && s.partenza <= g; });
    var casa = S.sog.filter(function (s) { return s.stato === 'arrivato' && s.partenza > g; }).sort(function (a, b) { return (num(a) || '').localeCompare(num(b) || '', 'it', { numeric: true }); });
    var pros = S.sog.filter(function (s) { return s.stato === 'prenotato' && s.arrivo > g && s.arrivo <= K.addDays(g, 7); });
    var occ = S.cam.filter(function (c) { var x = statoCam(c, g); return x === 'occupata' || x === 'parte'; }).length, tot = S.cam.filter(function (c) { return c.stato !== 'fuori_servizio'; }).length;
    var dr = S.cam.filter(function (c) { return c.stato === 'da_rifare' || c.stato === 'in_pulizia'; }).length, ospiti = casa.concat(par).reduce(function (a, s) { return a + pers(s); }, 0);
    var html = '<div class="seg os-day" id="gDay">' + [[S.oggi, 'Oggi'], [K.addDays(S.oggi, 1), 'Domani']].map(function (x) { return '<button type="button" data-v="' + x[0] + '" class="' + (x[0] === g ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<section class="sp-hero os-hero"><div class="sp-hero-t"><small>' + esc(K.dayLong(g)) + '</small><h2 class="fd">' + ospiti + (ospiti === 1 ? ' ospite in casa' : ' ospiti in casa') + '</h2><p>' + occ + ' camere occupate su ' + tot + (tot ? ' · ' + Math.round(occ / tot * 100) + '%' : '') + '</p></div>' +
      '<div class="sp-kpi"><div><b>' + arr.length + '</b><span>arrivi</span></div><div><b>' + par.length + '</b><span>partenze</span></div><button type="button" id="kDr"><b>' + dr + '</b><span>camere da rifare</span></button></div></section>' +
      '<div class="ca-tools">' + (can ? '<button class="btn pri" id="sAdd">' + IC.plus + 'Soggiorno</button><button class="btn" id="sImp">' + IX.camera + 'Da foto o testo</button>' : '') + '<button class="btn" id="oAdd">' + IX.bell + 'Room dining</button><button class="btn" id="dLib">' + IX.key + 'Camere libere</button><button class="btn" id="rAdd">' + IC.plus + 'Richiesta</button></div>';
    html += kpiHTML(g) + richiesteHTML(g);
    if (arr.length) html += '<h3 class="h3">' + IX.key + 'Arrivi<small>' + arr.length + '</small></h3><div class="os-l">' + arr.map(function (s) { return cardArrivo(s, g); }).join('') + '</div>';
    if (par.length) html += '<h3 class="h3">' + IX.bag + 'Partenze<small>' + par.length + '</small></h3><div class="os-l">' + par.map(function (s) { return cardPartenza(s); }).join('') + '</div>';
    if (casa.length) html += '<h3 class="h3">In casa<small>' + casa.length + '</small></h3><div class="os-l">' + casa.map(function (s) { return cardCasa(s, g); }).join('') + '</div>';
    if (pros.length) html += '<h3 class="h3">Prossimi arrivi<small>7 giorni</small></h3><div class="panel sp-carta">' + pros.map(function (s) {
      return '<button type="button" class="sp-ci2" data-s="' + s.id + '"><span class="sp-n"><b>' + esc(s.nome) + (s.vip ? ' ★' : '') + '</b><small>' + esc(K.dayShort(s.arrivo)) + ' · ' + notti(s.arrivo, s.partenza) + ' notti · ' + esc(chi(s)) + (pac(s.pacchetto_id) ? ' · ' + esc(pac(s.pacchetto_id).nome) : '') + '</small></span><span class="sp-p">' + (num(s) ? 'Cam. ' + esc(num(s)) : '<em class="os-da">da assegnare</em>') + '</span></button>';
    }).join('') + '</div>';
    if (!S.sog.length && !S.cam.length) html += K.empty(IX.key, 'Nessun ospite', can ? 'Aggiungi le camere (scheda Camere) e i pacchetti, poi i soggiorni: a mano o dalla foto della lista degli arrivi. Dalla home › Locale puoi caricare la sala demo con un piccolo albergo di prova.' : 'L’accoglienza inserirà presto i soggiorni.');
    else if (!arr.length && !par.length && !casa.length) html += '<p class="hint c">Nessun ospite in casa ' + (g === S.oggi ? 'oggi' : 'domani') + '.</p>';
    el.innerHTML = html;
    K.bindSeg(el, 'gDay', function (v) { S.g = v; K.view(); });
    if (K.$('kDr')) K.$('kDr').onclick = function () { S.cf = 'rifare'; K.go('camere'); };
    if (K.$('sAdd')) K.$('sAdd').onclick = function () { formSoggiorno(null); };
    if (K.$('sImp')) K.$('sImp').onclick = importa;
    K.$('oAdd').onclick = function () { ordineSheet(null); };
    K.$('dLib').onclick = disponibilita;
    K.$('rAdd').onclick = function () { richiestaSheet(null); };
    bindRic(el);
    bindCards(el);
  }
  function bindCards(el) {
    qa(el, '[data-s]').forEach(function (c) { c.onclick = function (e) { if (e.target.closest('[data-act]') || e.target.closest('a')) return; soggiornoSheet(sog(c.dataset.s)); }; });
    qa(el, '[data-act]').forEach(function (b) {
      b.onclick = function (e) {
        e.stopPropagation();
        var s = sog(b.dataset.id), a = b.dataset.act;
        if (a === 'in') checkIn(s);
        else if (a === 'out') checkOut(s);
        else if (a === 'cam') assegna(s);
        else if (a === 'cena') prenotaCena(s);
        else if (a === 'uso') segnaUso(s, b.dataset.k, b.dataset.g, !b.classList.contains('on'), b);
      };
    });
  }
  function cardArrivo(s, g) {
    var c = cam(s.camera_id), am = voci(s).filter(function (v) { return v.quando === 'arrivo'; }), al = allergie(s), late = s.arrivo < g;
    var cst = c ? CS[c.stato] || CS.pronta : null;
    return '<div class="os-card os-arr" data-s="' + s.id + '"><div class="os-h"><span class="os-t">' + (s.ora_arrivo ? esc(s.ora_arrivo) : '—') + '</span><span class="os-n"><b>' + esc(s.nome) + (s.vip ? ' <i class="os-vip">VIP</i>' : '') + '</b><small>' + esc(chi(s)) + ' · ' + notti(s.arrivo, s.partenza) + ' notti' + (late ? ' · <em class="os-late">doveva arrivare ' + esc(K.dayShort(s.arrivo)) + '</em>' : '') + '</small></span>' + pacChip(s) + '</div>' +
      '<div class="os-row">' + (c ? '<span class="os-cm ' + cst[1] + '"><b>' + esc(c.num) + '</b>' + esc(cst[0].toLowerCase()) + '</span>' : (canOs() ? '<button type="button" class="btn sm" data-act="cam" data-id="' + s.id + '">Assegna la camera</button>' : '<span class="os-cm warn">camera da assegnare</span>')) +
        allChips(al) + (s.occasione ? '<span class="os-oc">' + esc(s.occasione) + '</span>' : '') + '</div>' +
      (am.length ? '<div class="os-inc">' + am.map(function (v) { var st = statoV(v, s, s.arrivo); return '<button type="button" class="os-v' + (st.fatto ? ' on' : '') + '" data-act="uso" data-id="' + s.id + '" data-k="' + esc(v.k) + '" data-g="' + s.arrivo + '"><i>' + (st.fatto ? '✓' : VT[v.tipo] ? VT[v.tipo][1] : '✦') + '</i>' + esc(v.nome) + (st.fatto ? ' · pronto' : ' · da preparare') + '</button>'; }).join('') + '</div>' : '') +
      (canOs() && g === S.oggi ? '<div class="os-acts"><button type="button" class="btn pri sm" data-act="in" data-id="' + s.id + '">' + IX.key + 'Arrivato</button></div>' : '') + '</div>';
  }
  function cardPartenza(s) {
    var k = conto(s);
    return '<div class="os-card os-par" data-s="' + s.id + '"><div class="os-h"><span class="os-cn">' + esc(num(s) || '—') + '</span><span class="os-n"><b>' + esc(s.nome) + '</b><small>' + esc(dateTxt(s)) + (s.late_checkout ? ' · <b class="os-late">late check-out ' + esc(s.late_checkout) + '</b>' : '') + '</small></span>' + pacChip(s) + '</div>' +
      '<div class="os-row"><span class="os-ct">' + IX.euro + 'Conto camera <b>' + K.eur(k.tot) + '</b>' + (k.inc ? '<small> · incluso ' + K.eur(k.inc) + '</small>' : '') + '</span></div>' +
      (canOs() ? '<div class="os-acts"><button type="button" class="btn pri sm" data-act="out" data-id="' + s.id + '">' + IX.bag + 'Partito</button></div>' : '') + '</div>';
  }
  function cardCasa(s, g) {
    var n = notti(s.arrivo, s.partenza), i = Math.min(n, notti(s.arrivo, g) + 1), al = allergie(s);
    var oggi = voci(s).filter(function (v) { var st = statoV(v, s, g); return st.oggi || (st.fatto && st.quando === g); });
    return '<div class="os-card" data-s="' + s.id + '"><div class="os-h"><span class="os-cn">' + esc(num(s) || '—') + '</span><span class="os-n"><b>' + esc(s.nome) + (s.vip ? ' <i class="os-vip">VIP</i>' : '') + '</b><small>notte ' + i + ' di ' + n + ' · ' + esc(chi(s)) + (s.partenza === K.addDays(g, 1) ? ' · parte domani' : '') + '</small></span>' + pacChip(s) + '</div>' +
      (al.length || s.occasione ? '<div class="os-row">' + allChips(al) + (s.occasione ? '<span class="os-oc">' + esc(s.occasione) + '</span>' : '') + '</div>' : '') +
      (oggi.length ? '<div class="os-inc">' + oggi.map(function (v) { return chipV(v, s, g); }).join('') + '</div>' : '') + '</div>';
  }
  // un servizio di oggi: la colazione si segna, la cena si prenota (e si vede prenotata), il resto si segna fatto
  function chipV(v, s, g) {
    var st = statoV(v, s, g), ic = VT[v.tipo] ? VT[v.tipo][1] : '✦', q2 = qtaV(v, s);
    if ((v.tipo === 'cena' || v.tipo === 'pranzo') && !st.fatto) {
      var c = cenaDi(s, g);
      if (c) return '<span class="os-v pren"><i>' + ic + '</i>' + esc(v.nome) + ' · prenotata ' + esc(String(c.ora).slice(0, 5)) + '</span>';
      return '<button type="button" class="os-v due" data-act="cena" data-id="' + s.id + '"><i>' + ic + '</i>' + esc(v.nome) + ' · prenota</button>';
    }
    return '<button type="button" class="os-v' + (st.fatto ? ' on' : '') + '" data-act="uso" data-id="' + s.id + '" data-k="' + esc(v.k) + '" data-g="' + g + '"><i>' + (st.fatto ? '✓' : ic) + '</i>' + esc(v.nome) + (q2 > 1 && v.tipo !== 'credito' ? ' ×' + q2 : '') + (v.tipo === 'credito' && v.valore ? ' ' + K.eur(v.valore) : '') + '</button>';
  }
  function segnaUso(s, k, g, on, b) {
    var v = voci(s).filter(function (x) { return x.k === k; })[0]; if (!v) return;
    if (b) b.disabled = true; K.vib(8);
    K.rpc('os_uso_segna', { p_soggiorno: s.id, p_voce: k, p_giorno: g, p_on: on, p_qta: qtaV(v, s) }).then(function () {
      if (on) S.uso.push({ id: K.uuid(), soggiorno_id: s.id, voce: k, giorno: g, qta: qtaV(v, s) }); else S.uso = S.uso.filter(function (u) { return !(u.soggiorno_id === s.id && u.voce === k && u.giorno === g && !u.rif); });
      K.soft(); K.toast(v.nome + (on ? ' segnata' : ' tolta') + ' · ' + (num(s) ? 'camera ' + num(s) : s.nome)); return K.reload();
    }).catch(function (e) { K.fail(e); if (b) b.disabled = false; });
  }
  function checkIn(s) {
    if (!s.camera_id) { assegna(s, true); return; }
    var c = cam(s.camera_id);
    var go = function () { K.rpc('os_soggiorno_stato', { p_id: s.id, p_stato: 'arrivato' }).then(function () { K.closeSheet(); K.toast(s.nome + ' è arrivato · camera ' + c.num); return K.reload(); }).catch(K.fail); };
    if (c && c.stato !== 'pronta' && !confirm('La camera ' + c.num + ' risulta «' + CS[c.stato][0].toLowerCase() + '». Fare comunque il check-in?')) return;
    go();
  }
  function checkOut(s) {
    var k = conto(s), da = k.righe.filter(function (a) { return !a.incluso; });
    K.sheet('<small class="sp-k">Partenza · camera ' + esc(num(s) || '—') + '</small><h3 class="fd sp-h">' + esc(s.nome) + '</h3>' +
      '<div class="sp-bill"><span>Conto della camera</span><b>' + K.eur(k.tot) + '</b></div>' +
      (da.length ? '<div class="panel sp-carta">' + da.map(function (a) { return '<div class="sp-ci2"><span class="sp-n"><b>' + esc(a.descrizione) + '</b><small>' + esc(K.dayShort(K.day(new Date(a.at)))) + '</small></span><span class="sp-p">' + K.eur(a.importo) + '</span></div>'; }).join('') + '</div>' : '<p class="hint">Nessun extra da pagare.</p>') +
      (k.inc ? '<p class="hint">Incluso nel pacchetto: ' + K.eur(k.inc) + ' (non si paga).</p>' : '') +
      '<p class="hint">La camera passa «da rifare».</p><button class="btn pri wide" id="pOk">' + IX.bag + 'Partito</button>',
    function (sh) { q(sh, '#pOk').onclick = function () { this.disabled = true; K.rpc('os_soggiorno_stato', { p_id: s.id, p_stato: 'partito' }).then(function () { K.closeSheet(); K.toast(s.nome + ' partito · camera ' + (num(s) || '') + ' da rifare'); return K.reload(); }).catch(K.fail); }; });
  }
  // la camera per un soggiorno: solo quelle libere in quelle notti (e prima quelle pronte)
  function assegna(s, poiArrivo) {
    var l = S.cam.filter(function (c) { return c.stato !== 'fuori_servizio' && liberaPer(c, s.arrivo, s.partenza, s.id); }).sort(function (a, b) { return (a.stato === 'pronta' ? 0 : 1) - (b.stato === 'pronta' ? 0 : 1) || (a.posti >= pers(s) ? 0 : 1) - (b.posti >= pers(s) ? 0 : 1); });
    K.sheet('<small class="sp-k">' + esc(s.nome) + ' · ' + esc(chi(s)) + '</small><h3 class="fd sp-h">Quale camera?</h3><p class="hint">Libere dal ' + esc(K.dayShort(s.arrivo)) + ' al ' + esc(K.dayShort(s.partenza)) + '. Prima quelle pronte.</p>' +
      (l.length ? '<div class="os-cg">' + l.map(function (c) { var st = CS[c.stato] || CS.pronta; return '<button type="button" class="os-cs ' + st[1] + (c.posti < pers(s) ? ' small' : '') + '" data-c="' + c.id + '"><b>' + esc(c.num) + '</b><small>' + esc(c.tipo || '') + '</small><em>' + st[0] + (c.posti < pers(s) ? ' · ' + c.posti + ' posti' : '') + '</em></button>'; }).join('') + '</div>' : '<p class="hint">Nessuna camera libera in quelle notti.</p>'),
    function (sh) {
      qa(sh, '[data-c]').forEach(function (b) {
        b.onclick = function () {
          var c = cam(b.dataset.c); qa(sh, '[data-c]').forEach(function (x) { x.disabled = true; });
          var p = poiArrivo ? K.rpc('os_soggiorno_stato', { p_id: s.id, p_stato: 'arrivato', p_camera: c.id }) : K.rpc('os_soggiorno_salva', { p_owner: S.ws, p_id: s.id, p_dati: datiDi(s, { camera_id: c.id }) });
          p.then(function () { K.closeSheet(); K.toast(poiArrivo ? s.nome + ' è arrivato · camera ' + c.num : 'Camera ' + c.num + ' a ' + s.nome); return K.reload(); }).catch(function (e) { K.fail(e); qa(sh, '[data-c]').forEach(function (x) { x.disabled = false; }); });
        };
      });
    });
  }
  function datiDi(s, cambi) { var d = { nome: s.nome, telefono: s.telefono, email: s.email, lingua: s.lingua, arrivo: s.arrivo, partenza: s.partenza, adulti: s.adulti, bambini: s.bambini, camera_id: s.camera_id, pacchetto_id: s.pacchetto_id, extra: s.extra || [], ora_arrivo: s.ora_arrivo, vip: s.vip, occasione: s.occasione, allergie: s.allergie || [], preferenze: s.preferenze, note: s.note, ospite_id: s.ospite_id }; return Object.assign(d, cambi || {}); }
  // la cena (o il pranzo) nelle Prenotazioni, con camera, pacchetto e allergie
  function prenotaCena(s, g0) {
    var g = g0 || S.g, pr = (new Date().getHours() < 15 && g === S.oggi) ? 'pranzo' : 'cena', ora = pr === 'pranzo' ? '13:00' : '20:00';
    K.sheet('<small class="sp-k">Camera ' + esc(num(s) || '—') + ' · ' + esc(s.nome) + '</small><h3 class="fd sp-h">Prenota al ristorante</h3>' +
      '<label class="fld"><span>Giorno</span><input type="date" id="cG" value="' + g + '" min="' + s.arrivo + '" max="' + s.partenza + '"></label>' +
      '<label class="fld"><span>Ora</span></label>' + K.seg('cO', ora, [['13:00', '13:00'], ['19:30', '19:30'], ['20:00', '20:00'], ['20:30', '20:30'], ['21:00', '21:00']]) +
      '<div class="grid2"><label class="fld"><span>Persone</span>' + K.stepper('cP', pers(s), 1, 20) + '</label>' + K.fld('Altra ora', '<input type="time" id="cOx" step="900">') + '</div>' +
      K.fld('Nota per la sala', '<input id="cN" maxlength="120" placeholder="Tavolo in terrazza, seggiolone…">') +
      (allergie(s).length ? '<p class="hint">Le allergie (' + esc(allergie(s).join(', ')) + ') vanno con la prenotazione.</p>' : '') +
      '<button class="btn pri wide" id="cOk">' + IC.cal + 'Prenota</button>',
    function (sh) {
      K.bindSeg(sh, 'cO', function (v) { ora = v; q(sh, '#cOx').value = ''; }); K.bindStepper(sh, 'cP');
      q(sh, '#cOk').onclick = function () {
        var o = q(sh, '#cOx').value || ora, gg = q(sh, '#cG').value || g; this.disabled = true;
        K.rpc('os_prenota_cena', { p_soggiorno: s.id, p_giorno: gg, p_ora: o, p_coperti: K.stpVal(sh, 'cP'), p_note: q(sh, '#cN').value || null }).then(function () {
          S.cene.push({ id: K.uuid(), soggiorno_id: s.id, giorno: gg, ora: o + ':00', stato: 'confermata' });
          K.closeSheet(); K.soft(); K.toast('Prenotato alle ' + o + ' · è nelle Prenotazioni'); return K.reload();
        }).catch(function (e) { K.fail(e); q(sh, '#cOk').disabled = false; });
      };
    });
  }

  /* ── la scheda del soggiorno ── */
  function soggiornoSheet(s) {
    if (!s) return;
    var c = cam(s.camera_id), o = profilo(s), al = allergie(s), k = conto(s), g = S.g < s.arrivo ? s.arrivo : S.g > s.partenza ? s.partenza : S.g, can = canOs();
    var tel = (s.telefono || (o && o.telefono) || '').replace(/[^\d+]/g, '');
    var vv = voci(s);
    K.sheet('<small class="sp-k">' + (c ? 'Camera ' + esc(c.num) + (c.tipo ? ' · ' + esc(c.tipo) : '') : 'Camera da assegnare') + ' · ' + ({ prenotato: 'in arrivo', arrivato: 'in casa', partito: 'partito', annullato: 'annullato' })[s.stato] + '</small>' +
      '<h3 class="fd sp-h">' + esc(s.nome) + (s.vip ? ' <i class="os-vip">VIP</i>' : '') + '</h3><p class="hint">' + esc(dateTxt(s)) + ' · ' + esc(chi(s)) + (s.ora_arrivo && s.stato === 'prenotato' ? ' · arrivo ' + esc(s.ora_arrivo) : '') + '</p>' +
      '<div class="os-row">' + pacChip(s) + allChips(al) + (s.occasione ? '<span class="os-oc">' + esc(s.occasione) + '</span>' : '') + (s.lingua ? '<span class="os-oc">' + esc(s.lingua) + '</span>' : '') + '</div>' +
      (s.preferenze || (o && o.visite) ? '<p class="sp-note">' + (s.preferenze ? esc(s.preferenze) : '') + (o && o.visite ? (s.preferenze ? ' · ' : '') + o.visite + (o.visite === 1 ? ' visita' : ' visite') + ' al ristorante' : '') + '</p>' : '') +
      (s.stato === 'arrivato' && can ? '<div class="os-lc"><small>Late check-out</small><div class="pills">' + ['', '12:00', '13:00', '14:00', '16:00'].map(function (h) { return '<button type="button" class="pill' + ((s.late_checkout || '') === h ? ' on' : '') + '" data-lc="' + h + '">' + (h || 'No') + '</button>'; }).join('') + '</div></div>' : '') +
      (tel ? msgOsp(s, tel) : '') +
      (tel ? '<div class="row os-tel"><a class="btn sm" href="tel:' + esc(tel) + '">' + IC.phone + 'Chiama</a><a class="btn sm" href="https://wa.me/' + esc(tel.replace(/^\+/, '').replace(/^(?!39)(3\d{8,9})$/, '39$1')) + '" target="_blank" rel="noopener">' + IX.wa + 'WhatsApp</a></div>' : '') +
      (vv.length ? '<h4 class="h3">Servizi inclusi</h4><div class="os-vl">' + vv.map(function (v) {
        var st = statoV(v, s, g), ic = VT[v.tipo] ? VT[v.tipo][1] : '✦';
        var dots = st.giorni && st.giorni.length > 1 ? '<span class="os-dots">' + st.giorni.map(function (d) { var u = usi(s, v.k).some(function (x) { return x.giorno === d; }); return '<i class="' + (u ? 'on' : '') + (d === g ? ' now' : '') + '" title="' + esc(K.dayShort(d)) + '"></i>'; }).join('') + '</span>' : '';
        return '<div class="os-vr"><span class="os-vi">' + ic + '</span><span class="os-vn"><b>' + esc(v.nome) + '</b><small>' + QU[v.quando] + (v.persona ? ' · a persona (' + qtaV(v, s) + ')' : '') + (v.valore ? ' · ' + K.eur(v.valore) : '') + ' · ' + st.usati + '/' + st.tot + (st.quando ? ' · fatto ' + esc(K.dayShort(st.quando)) : '') + '</small>' + dots + '</span>' +
          (s.stato !== 'partito' && s.stato !== 'annullato' && (st.oggi || st.fatto) ? chipV(v, s, g) : '') + '</div>';
      }).join('') + '</div>' : '<p class="hint">Nessun servizio incluso.</p>') +
      '<h4 class="h3">Conto della camera<small>' + K.eur(k.tot) + '</small></h4>' +
      (k.righe.length ? '<div class="panel sp-carta">' + k.righe.map(function (a) { return '<div class="sp-ci2' + (a.incluso ? ' off' : '') + '"><span class="sp-n"><b>' + esc(a.descrizione) + '</b><small>' + esc(K.dayShort(K.day(new Date(a.at)))) + ' ' + K.hhmm(a.at) + (a.incluso ? ' · incluso nel pacchetto' : '') + '</small></span><span class="sp-p">' + K.eur(a.importo) + '</span>' + (can && !a.incluso ? '<button type="button" class="icb os-x" data-xa="' + a.id + '" aria-label="Togli">' + IC.close + '</button>' : '') + '</div>'; }).join('') + '</div>' : '<p class="hint">Ancora niente.</p>') +
      '<div class="ca-tools" style="margin-top:10px">' + (s.stato === 'arrivato' ? '<button class="btn" id="zMb">' + IX.bell + 'Minibar</button>' : '') + (k.righe.length ? '<button class="btn" id="zCo">' + IC.print + 'Conto</button>' : '') + (s.stato !== 'partito' && s.stato !== 'annullato' ? '<button class="btn" id="zAdd">' + IX.euro + 'Addebito</button><button class="btn" id="zRd">' + IX.bell + 'Room dining</button><button class="btn" id="zCe">' + IC.cal + 'Prenota al ristorante</button>' : '') + '</div>' +
      (can ? '<div class="sp-menu" style="margin-top:6px">' +
        (s.stato === 'prenotato' ? '<button type="button" id="zIn">' + IX.key + '<span><b>Arrivato</b><small>' + (c ? 'camera ' + esc(c.num) : 'scegli la camera') + '</small></span></button><button type="button" id="zCam">' + IC.edit + '<span><b>' + (c ? 'Cambia camera' : 'Assegna la camera') + '</b><small>solo quelle libere in quelle notti</small></span></button>' : '') +
        (s.stato === 'arrivato' ? '<button type="button" id="zOut">' + IX.bag + '<span><b>Partito</b><small>conto ' + K.eur(k.tot) + ' · la camera passa «da rifare»</small></span></button>' : '') +
        '<button type="button" id="zEd">' + IC.edit + '<span><b>Modifica il soggiorno</b><small>date, persone, pacchetto, servizi in più, allergie</small></span></button>' +
        (s.stato === 'prenotato' ? '<button type="button" id="zAnn">' + IC.trash + '<span><b>Annulla il soggiorno</b><small>anche le cene prenotate</small></span></button>' : '') +
        (s.stato === 'arrivato' ? '<button type="button" id="zBack">' + IC.back + '<span><b>Non è ancora arrivato</b><small>torna «in arrivo»</small></span></button>' : '') + '</div>' : '') +
      (s.note ? '<p class="sp-note" style="margin-top:12px">' + esc(s.note) + '</p>' : '') +
      (s.ospite_id ? '<div id="zSt"></div>' : ''),
    function (sh) {
      bindCards(sh);
      qa(sh, '[data-lc]').forEach(function (b) { b.onclick = function () { var v = b.dataset.lc || null; K.patch('os_soggiorni', s.id, { late_checkout: v }).then(function () { s.late_checkout = v; K.toast(v ? 'Late check-out alle ' + v : 'Partenza all’orario solito'); soggiornoSheet(s); K.view(); }).catch(K.fail); }; });
      if (q(sh, '#zMb')) q(sh, '#zMb').onclick = function () { minibarSheet(s); };
      if (q(sh, '#zCo')) q(sh, '#zCo').onclick = function () { contoCamera(s); };
      if (s.ospite_id) K.rpc('os_storia', { p_ospite: s.ospite_id }).then(function (l) { var b = q(sh, '#zSt'); l = (l || []).filter(function (x) { return x.id !== s.id; }); if (b && l.length) b.innerHTML = '<h4 class="h3">Soggiorni precedenti<small>' + l.length + '</small></h4><div class="panel sp-carta">' + l.slice(0, 6).map(function (x) { return '<div class="sp-ci2"><span class="sp-n"><b>' + esc(new Date(x.arrivo).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })) + ' · ' + notti(x.arrivo, x.partenza) + ' notti</b><small>' + esc([x.camera ? 'camera ' + x.camera : '', x.pacchetto, x.occasione].filter(Boolean).join(' · ')) + '</small></span><span class="sp-p">' + (+x.speso ? K.eur(x.speso) : '') + '</span></div>'; }).join('') + '</div>'; }).catch(function () {});
      qa(sh, '[data-xa]').forEach(function (b) { b.onclick = function () { if (!confirm('Togliere questo addebito?')) return; K.rpc('os_addebito_togli', { p_id: b.dataset.xa }).then(function () { S.add = S.add.filter(function (a) { return a.id !== b.dataset.xa; }); soggiornoSheet(s); return K.reload(); }).catch(K.fail); }; });
      var on = function (id, fn) { var x = q(sh, '#' + id); if (x) x.onclick = fn; };
      on('zAdd', function () { addebitoSheet(s); });
      on('zRd', function () { ordineSheet(s); });
      on('zCe', function () { prenotaCena(s, g); });
      on('zIn', function () { checkIn(s); });
      on('zCam', function () { assegna(s); });
      on('zOut', function () { checkOut(s); });
      on('zEd', function () { formSoggiorno(s); });
      on('zAnn', function () { if (!confirm('Annullare il soggiorno di ' + s.nome + '?')) return; K.rpc('os_soggiorno_stato', { p_id: s.id, p_stato: 'annullato' }).then(function () { K.closeSheet(); K.toast('Soggiorno annullato'); return K.reload(); }).catch(K.fail); });
      on('zBack', function () { K.rpc('os_soggiorno_stato', { p_id: s.id, p_stato: 'prenotato' }).then(function () { K.closeSheet(); K.toast(s.nome + ': di nuovo in arrivo'); return K.reload(); }).catch(K.fail); });
    }, { tall: true });
    K.sheetRefresh = function () { var x = sog(s.id); if (x) soggiornoSheet(x); };
  }
  function addebitoSheet(s) {
    var f = 'minibar';
    K.sheet('<small class="sp-k">Camera ' + esc(num(s) || '—') + ' · ' + esc(s.nome) + '</small><h3 class="fd sp-h">Addebito in camera</h3>' +
      K.seg('aF', 'minibar', [['minibar', 'Minibar'], ['bar', 'Bar'], ['servizio', 'Servizi'], ['extra', 'Extra']]) +
      K.fld('Cosa', '<input id="aD" maxlength="120" placeholder="2 acque e un succo, lavanderia, transfer…">') + K.fld('Importo', '<input id="aI" inputmode="decimal" placeholder="€">') +
      '<button class="btn pri wide" id="aOk">' + IX.euro + 'Addebita</button>',
    function (sh) {
      K.bindSeg(sh, 'aF', function (v) { f = v; });
      q(sh, '#aOk').onclick = function () {
        var imp = K.num(q(sh, '#aI').value), d = q(sh, '#aD').value.trim() || ({ minibar: 'Minibar', bar: 'Bar', servizio: 'Servizi', extra: 'Extra' })[f];
        if (imp == null) { q(sh, '#aI').focus(); return; }
        this.disabled = true;
        K.rpc('os_addebita', { p_soggiorno: s.id, p_descrizione: d, p_importo: imp, p_fonte: f }).then(function (a) { S.add.push(a); K.toast(K.eur(imp) + ' sul conto della camera ' + (num(s) || '')); soggiornoSheet(s); return K.reload(); }).catch(function (e) { K.fail(e); q(sh, '#aOk').disabled = false; });
      };
    });
  }

  /* ── nuovo soggiorno o modifica ── */
  function vociEd(box, l, onChange) {
    box.innerHTML = l.map(function (v, i) {
      return '<div class="os-ve"><select data-vt="' + i + '" aria-label="Tipo">' + Object.keys(VT).map(function (t) { return '<option value="' + t + '"' + (t === v.tipo ? ' selected' : '') + '>' + VT[t][1] + ' ' + VT[t][0] + '</option>'; }).join('') + '</select>' +
        '<input data-vn="' + i + '" maxlength="60" value="' + esc(v.nome || '') + '" placeholder="Come si chiama">' +
        '<select data-vq="' + i + '" aria-label="Quando">' + Object.keys(QU).map(function (x) { return '<option value="' + x + '"' + (x === v.quando ? ' selected' : '') + '>' + QU[x] + '</option>'; }).join('') + '</select>' +
        '<label class="os-vp"><input type="checkbox" data-vp="' + i + '"' + (v.persona ? ' checked' : '') + '> a persona</label>' +
        '<label class="ba-iq"><input data-vv="' + i + '" inputmode="decimal" value="' + (v.valore ? String(v.valore).replace('.', ',') : '') + '" placeholder="€"><small>valore</small></label>' +
        '<button type="button" class="icb" data-vx="' + i + '" aria-label="Togli">' + IC.trash + '</button></div>';
    }).join('');
    qa(box, '[data-vt]').forEach(function (x) { x.onchange = function () { var v = l[+x.dataset.vt]; v.tipo = x.value; if (!v.nome) { v.nome = VT[x.value][0]; q(box, '[data-vn="' + x.dataset.vt + '"]').value = v.nome; } if (onChange) onChange(); }; });
    qa(box, '[data-vn]').forEach(function (x) { x.oninput = function () { l[+x.dataset.vn].nome = x.value; }; });
    qa(box, '[data-vq]').forEach(function (x) { x.onchange = function () { l[+x.dataset.vq].quando = x.value; }; });
    qa(box, '[data-vp]').forEach(function (x) { x.onchange = function () { l[+x.dataset.vp].persona = x.checked; }; });
    qa(box, '[data-vv]').forEach(function (x) { x.oninput = function () { var n = K.num(x.value); l[+x.dataset.vv].valore = n || 0; }; });
    qa(box, '[data-vx]').forEach(function (x) { x.onclick = function () { l.splice(+x.dataset.vx, 1); vociEd(box, l, onChange); if (onChange) onChange(); }; });
  }
  function pulisciVoci(l) { return l.filter(function (v) { return (v.nome || '').trim(); }).map(function (v) { var o = { k: v.k || chiave(), tipo: v.tipo || 'altro', nome: v.nome.trim(), quando: v.quando || 'una_volta', qta: +v.qta || 1 }; if (v.persona) o.persona = true; if (v.valore) o.valore = +v.valore; return o; }); }
  function formSoggiorno(s0, pre) {
    var d = s0 ? datiDi(s0) : Object.assign({ arrivo: S.g, partenza: K.addDays(S.g, 2), adulti: 2, bambini: 0, allergie: [], extra: [], pacchetto_id: (S.pac.filter(function (p) { return p.attivo; })[0] || {}).id || null }, pre || {});
    d.allergie = (d.allergie || []).slice(); d.extra = JSON.parse(JSON.stringify(d.extra || []));
    var pacs = S.pac.filter(function (p) { return p.attivo || p.id === d.pacchetto_id; });
    K.sheet('<small class="sp-k">' + (s0 ? 'Soggiorno' : 'Nuovo soggiorno') + '</small><h3 class="fd sp-h">' + (s0 ? esc(s0.nome) : 'Chi arriva') + '</h3>' +
      K.fld('Nome', '<input id="sN" maxlength="80" value="' + esc(d.nome || '') + '" list="sNL" placeholder="Es. Mr. & Mrs. Taylor" autocomplete="off"><datalist id="sNL">' + S.osp.map(function (o) { return '<option value="' + esc(o.nome) + '">'; }).join('') + '</datalist>') + '<div id="sOsp"></div>' +
      '<div class="grid2">' + K.fld('Telefono', '<input id="sT" inputmode="tel" maxlength="30" value="' + esc(d.telefono || '') + '">') + K.fld('Lingua', '<input id="sL" maxlength="30" value="' + esc(d.lingua || '') + '" list="sLL"><datalist id="sLL">' + LINGUE.map(function (x) { return '<option value="' + x + '">'; }).join('') + '</datalist>') + '</div>' +
      '<div class="grid2">' + K.fld('Arrivo', '<input type="date" id="sA" value="' + d.arrivo + '">') + '<label class="fld"><span>Notti</span>' + K.stepper('sNo', Math.max(1, notti(d.arrivo, d.partenza)), 1, 90) + '</label></div><p class="hint" id="sPar"></p>' +
      '<div class="grid2"><label class="fld"><span>Adulti</span>' + K.stepper('sAd', d.adulti, 1, 20) + '</label><label class="fld"><span>Bambini</span>' + K.stepper('sBa', d.bambini || 0, 0, 20) + '</label></div>' +
      '<label class="fld"><span>Pacchetto</span></label><div class="pills os-pks" id="sPk"><button type="button" class="pill' + (!d.pacchetto_id ? ' on' : '') + '" data-pk="">Solo camera</button>' + pacs.map(function (p) { return '<button type="button" class="pill' + (p.id === d.pacchetto_id ? ' on' : '') + '" data-pk="' + p.id + '" style="--pc:' + esc(p.colore || '#7C8A78') + '">' + esc(p.nome) + '</button>'; }).join('') + '</div><p class="hint" id="sPkD"></p>' +
      '<label class="fld"><span>Camera</span><select id="sC"></select></label>' +
      '<div class="grid2">' + K.fld('Ora di arrivo', '<input type="time" id="sO" value="' + esc(d.ora_arrivo || '') + '">') + K.fld('Occasione', '<input id="sOc" maxlength="60" value="' + esc(d.occasione || '') + '" placeholder="Luna di miele, compleanno…">') + '</div>' +
      '<label class="sp-chk"><input type="checkbox" id="sV"' + (d.vip ? ' checked' : '') + '> VIP</label>' +
      '<label class="fld"><span>Allergie e intolleranze</span></label>' + K.allergPills(d.allergie) +
      K.fld('Preferenze', '<textarea id="sP" rows="2" maxlength="300" placeholder="Cuscino alto, tavolo in terrazza, ama i bianchi campani…">' + esc(d.preferenze || '') + '</textarea>', 'vanno nella scheda ospite: le vede anche il ristorante') +
      '<h4 class="h3">Servizi in più<small>solo per questo soggiorno</small></h4><div id="sX"></div><button type="button" class="btn sm" id="sXAdd">' + IC.plus + 'Servizio</button>' +
      K.fld('Note', '<textarea id="sNt" rows="2" maxlength="400">' + esc(d.note || '') + '</textarea>') +
      '<div class="row sp-acts"><button class="btn pri" id="sOk">' + (s0 ? 'Salva' : 'Aggiungi il soggiorno') + '</button></div>',
    function (sh) {
      var nn = Math.max(1, notti(d.arrivo, d.partenza));
      function par() { d.arrivo = q(sh, '#sA').value || d.arrivo; d.partenza = K.addDays(d.arrivo, nn); q(sh, '#sPar').textContent = 'Partenza ' + K.dayLong(d.partenza); camere(); }
      function camere() {
        var p = d.adulti + d.bambini;
        q(sh, '#sC').innerHTML = '<option value="">Da assegnare</option>' + S.cam.map(function (c) {
          var lib = c.stato !== 'fuori_servizio' && liberaPer(c, d.arrivo, d.partenza, s0 && s0.id);
          return '<option value="' + c.id + '"' + (c.id === d.camera_id ? ' selected' : '') + (lib || c.id === d.camera_id ? '' : ' disabled') + '>' + esc(c.num + (c.tipo ? ' · ' + c.tipo : '') + ' · ' + c.posti + ' posti') + (lib ? (c.posti < p ? ' (piccola)' : '') : ' — occupata') + '</option>';
        }).join('');
      }
      function pk() { var p = pac(d.pacchetto_id); q(sh, '#sPkD').textContent = p ? (p.voci || []).map(function (v) { return v.nome + ' ' + QU[v.quando]; }).join(' · ') + (p.prezzo ? ' · ' + K.eur(p.prezzo) + ' a notte' : '') : 'Nessun servizio incluso.'; }
      var pre = null;   // quello che la scheda ospite ha riempito: se il nome cambia, si toglie
      function disfa() {
        if (!pre) return;
        if (q(sh, '#sT').value === pre.tel) q(sh, '#sT').value = '';
        if (q(sh, '#sP').value === pre.pref) q(sh, '#sP').value = '';
        if (pre.vip) q(sh, '#sV').checked = false;
        pre.al.forEach(function (a) { var i = d.allergie.indexOf(a); if (i > -1) d.allergie.splice(i, 1); var b = q(sh, '[data-al="' + a + '"]'); if (b) { b.classList.remove('on'); b.classList.remove('warn'); } });
        pre = null;
      }
      function riconosci() {
        var n = q(sh, '#sN').value.trim().toLowerCase(), o = S.osp.filter(function (x) { return x.nome.toLowerCase() === n; })[0], box = q(sh, '#sOsp');
        if (pre && (!o || o.id !== pre.id)) disfa();
        if (!o || (s0 && s0.ospite_id === o.id)) { box.innerHTML = ''; d.ospite_id = s0 ? s0.ospite_id : null; return; }
        if (pre && pre.id === o.id) return;
        pre = { id: o.id, tel: '', pref: '', vip: false, al: [] };
        box.innerHTML = '<p class="os-ric">' + IC.user + '<span>Scheda ospite trovata' + (o.visite ? ': ' + o.visite + (o.visite === 1 ? ' visita' : ' visite') + ' al ristorante' : '') + (o.allergie && o.allergie.length ? ' · allergie ' + esc(o.allergie.join(', ')) : '') + (o.vip ? ' · VIP' : '') + '</span></p>';
        d.ospite_id = o.id;
        if (!q(sh, '#sT').value && o.telefono) q(sh, '#sT').value = pre.tel = o.telefono;
        if (!q(sh, '#sP').value && o.preferenze) q(sh, '#sP').value = pre.pref = o.preferenze;
        if (o.vip && !q(sh, '#sV').checked) { q(sh, '#sV').checked = true; pre.vip = true; }
        (o.allergie || []).forEach(function (a) { if (d.allergie.indexOf(a) < 0) { d.allergie.push(a); pre.al.push(a); var b = q(sh, '[data-al="' + a + '"]'); if (b) { b.classList.add('on'); b.classList.add('warn'); } } });
      }
      K.bindStepper(sh, 'sNo', function (v) { nn = v; par(); });
      K.bindStepper(sh, 'sAd', function (v) { d.adulti = v; camere(); }); K.bindStepper(sh, 'sBa', function (v) { d.bambini = v; camere(); });
      q(sh, '#sA').onchange = par;
      q(sh, '#sC').onchange = function () { d.camera_id = this.value || null; };
      q(sh, '#sN').onchange = riconosci;
      qa(sh, '[data-pk]').forEach(function (b) { b.onclick = function () { d.pacchetto_id = b.dataset.pk || null; qa(sh, '[data-pk]').forEach(function (y) { y.classList.toggle('on', y === b); }); pk(); }; });
      K.bindAllerg(sh, d.allergie);
      var xb = q(sh, '#sX'); vociEd(xb, d.extra);
      q(sh, '#sXAdd').onclick = function () { d.extra.push({ k: chiave(), tipo: 'altro', nome: '', quando: 'una_volta', qta: 1 }); vociEd(xb, d.extra); };
      par(); pk();
      q(sh, '#sOk').onclick = function () {
        var dati = Object.assign({}, d, { nome: q(sh, '#sN').value.trim(), telefono: q(sh, '#sT').value.trim() || null, lingua: q(sh, '#sL').value.trim() || null, ora_arrivo: q(sh, '#sO').value || null, occasione: q(sh, '#sOc').value.trim() || null,
          vip: q(sh, '#sV').checked, preferenze: q(sh, '#sP').value.trim() || null, note: q(sh, '#sNt').value.trim() || null, extra: pulisciVoci(d.extra) });
        if (!dati.nome) { q(sh, '#sN').focus(); return; }
        this.disabled = true;
        K.rpc('os_soggiorno_salva', { p_owner: S.ws, p_id: s0 ? s0.id : null, p_dati: dati }).then(function (r) {
          K.closeSheet(); K.toast(s0 ? 'Soggiorno salvato' : dati.nome + ' · ' + K.dayShort(dati.arrivo) + (dati.camera_id ? ' · camera ' + cam(dati.camera_id).num : '')); return K.reload();
        }).catch(function (e) { K.fail(e); q(sh, '#sOk').disabled = false; });
      };
      if (!s0) setTimeout(function () { var x = q(sh, '#sN'); if (x) x.focus(); }, 300);
    }, { tall: true });
  }

  /* ── arrivi da foto o testo (lista del gestionale, email dell'agenzia, foglio a mano) ── */
  function importa() {
    K.sheet('<small class="sp-k">Arrivi da foto o testo</small><h3 class="fd sp-h">Da dove li prendo?</h3>' +
      '<p class="hint">Una foto della lista degli arrivi del gestionale, l’email di un’agenzia o di Booking, un foglio a mano. Li leggo, tu controlli camera e pacchetto, poi entrano con la scheda ospite.</p>' +
      '<div class="pr-impb"><button class="btn pri" id="iF">' + IX.camera + 'Foto</button><input type="file" id="iFile" accept="image/*" multiple hidden></div>' +
      '<textarea id="iT" rows="6" class="pr-ta" placeholder="Oppure incolla: «Müller 2+2 dal 12 al 17, HB, camera 105, bimba allergica alla frutta secca»…"></textarea>' +
      '<div class="row sp-acts"><button class="btn" id="iGo">' + IX.spark + 'Leggi il testo</button></div>',
    function (sh) {
      var f = q(sh, '#iFile');
      q(sh, '#iF').onclick = function () { f.value = ''; f.click(); };
      f.onchange = function () { var l = Array.prototype.slice.call(f.files || [], 0, 6); if (l.length) leggi(l, q(sh, '#iT').value.trim()); };
      q(sh, '#iGo').onclick = function () { var t = q(sh, '#iT').value.trim(); if (t.length < 3) { q(sh, '#iT').focus(); return; } leggi([], t); };
    });
  }
  function leggi(files, testo) {
    var w = K.sheet('<small class="sp-k">Arrivi da foto o testo</small><h3 class="fd sp-h">Leggo…</h3><div class="sp-rc-wait"><span class="spin"></span><p>Nomi, date, persone, camere e pacchetti: qualche secondo</p></div>');
    Promise.all(files.map(function (x) { return K.riduci(x); })).then(function (imgs) {
      return K.ai({ mode: 'arrivi', images: imgs, text: testo, giorno: K.day(), giornoNome: new Date().toLocaleDateString('it-IT', { weekday: 'long' }), nomi: { camere: S.cam.map(function (c) { return c.num; }), pacchetti: S.pac.map(function (p) { return p.nome; }), ospiti: S.osp.map(function (o) { return o.nome; }) } });
    }).then(function (j) { if (!K.$('sheet')) return; revisione(j.arrivi || [], j.ocr || testo); })
      .catch(function (e) { if (K.$('sheet') !== w) return; q(w, '.sh-body').innerHTML = '<small class="sp-k">Arrivi da foto o testo</small><h3 class="fd sp-h">Non ci sono riuscito</h3><div class="notice bad">' + esc(e.message || String(e)) + '</div><p class="hint">Puoi sempre inserirli a mano con «Soggiorno».</p>'; });
  }
  function trovaPac(n) {
    var x = String(n || '').toLowerCase().replace(/[^a-z0-9&]+/g, ' ').trim(); if (!x) return null;
    var al = { bb: 'b&b', 'b b': 'b&b', hb: 'mezza', fb: 'completa', ro: '' };
    return S.pac.filter(function (p) { var m = p.nome.toLowerCase(); return m === x || m.indexOf(x) > -1 || x.indexOf(m) > -1 || (al[x] && m.indexOf(al[x]) > -1) || (/bed|b&b/.test(x) && /b&b|breakfast/.test(m)); })[0] || null;
  }
  function revisione(raw, ocr) {
    var AL = ['glutine', 'crostacei', 'uova', 'pesce', 'arachidi', 'soia', 'latte', 'frutta a guscio', 'sedano', 'senape', 'sesamo', 'solfiti', 'lupini', 'molluschi'];
    var R = raw.filter(function (x) { return x && x.nome; }).map(function (x) {
      var a = /^\d{4}-\d{2}-\d{2}$/.test(x.arrivo || '') ? x.arrivo : K.day(), p = /^\d{4}-\d{2}-\d{2}$/.test(x.partenza || '') && x.partenza > a ? x.partenza : K.addDays(a, Math.max(1, +x.notti || 1));
      var c = S.cam.filter(function (y) { return String(y.num).toLowerCase() === String(x.camera || '').toLowerCase(); })[0], pk = trovaPac(x.pacchetto);
      var dup = S.sog.some(function (s) { return s.arrivo === a && s.nome.toLowerCase() === String(x.nome).toLowerCase() && s.stato !== 'annullato'; });
      return { nome: x.nome, arrivo: a, partenza: p, adulti: Math.max(1, +x.adulti || 2), bambini: Math.max(0, +x.bambini || 0), camera_id: c && liberaPer(c, a, p) ? c.id : '', pacchetto_id: pk ? pk.id : '', telefono: x.telefono || '', lingua: x.lingua || '', ora_arrivo: /^\d{2}:\d{2}$/.test(String(x.ora || '').slice(0, 5)) ? String(x.ora).slice(0, 5) : '',
        allergie: (x.allergie || []).filter(function (y) { return AL.indexOf(y) > -1; }), occasione: x.occasione || '', vip: !!x.vip, note: x.note || '', on: !dup, dup: dup, letto: [x.camera ? 'cam. ' + x.camera : '', x.pacchetto || ''].filter(Boolean).join(' · ') };
    });
    function paint(sh) {
      q(sh, '.sh-body').innerHTML = '<small class="sp-k">Arrivi da foto o testo</small><h3 class="fd sp-h">' + (R.length ? R.length + (R.length === 1 ? ' soggiorno trovato' : ' soggiorni trovati') : 'Nessun soggiorno trovato') + '</h3>' +
        (R.length ? '<p class="hint">Controlla date, persone, camera e pacchetto; togli la spunta a quelli da non inserire.</p>' : '<p class="hint">Prova con una foto più vicina o incolla il testo.</p>') +
        R.map(function (x, i) {
          return '<div class="sp-rc-r os-ir' + (x.dup ? ' dup' : '') + '"><input type="checkbox" data-k="' + i + '.on"' + (x.on ? ' checked' : '') + ' aria-label="Inserisci"><div class="os-ig">' +
            '<input data-k="' + i + '.nome" value="' + esc(x.nome) + '" aria-label="Nome"><input type="date" data-k="' + i + '.arrivo" value="' + x.arrivo + '" aria-label="Arrivo"><input type="date" data-k="' + i + '.partenza" value="' + x.partenza + '" aria-label="Partenza">' +
            '<input inputmode="numeric" data-k="' + i + '.adulti" value="' + x.adulti + '" aria-label="Adulti"><input inputmode="numeric" data-k="' + i + '.bambini" value="' + x.bambini + '" aria-label="Bambini">' +
            '<select data-k="' + i + '.camera_id" aria-label="Camera"><option value="">camera da assegnare</option>' + S.cam.map(function (c) { return '<option value="' + c.id + '"' + (c.id === x.camera_id ? ' selected' : '') + '>Camera ' + esc(c.num) + '</option>'; }).join('') + '</select>' +
            '<select data-k="' + i + '.pacchetto_id" aria-label="Pacchetto"><option value="">solo camera</option>' + S.pac.map(function (p) { return '<option value="' + p.id + '"' + (p.id === x.pacchetto_id ? ' selected' : '') + '>' + esc(p.nome) + '</option>'; }).join('') + '</select>' +
            '</div>' + (x.letto ? '<small>letto: ' + esc(x.letto) + '</small>' : '') + (x.allergie.length ? '<small class="bad">' + IC.warn + esc(x.allergie.join(', ')) + '</small>' : '') + (x.dup ? '<small class="amb">già inserito</small>' : '') + '</div>';
        }).join('') + (ocr ? '<details class="sp-rc-ocr"><summary>Testo letto</summary><pre>' + esc(ocr) + '</pre></details>' : '');
      var f = q(sh, '.sh-foot'); f.hidden = !R.length;
      f.innerHTML = '<div class="sp-ft"><button class="btn" id="iNo">Lascia stare</button><button class="btn pri" id="iOk">' + IC.check + 'Inserisci</button></div>';
      q(f, '#iNo').onclick = function () { K.closeSheet(); };
      q(f, '#iOk').onclick = function () { salva(this); };
    }
    function salva(b) {
      var l = R.filter(function (x) { return x.on && String(x.nome).trim(); }); if (!l.length) { K.toast('Nessuno spuntato', true); return; }
      b.disabled = true; var n = 0, ko = [];
      l.reduce(function (p, x) {
        return p.then(function () {
          var dati = { nome: String(x.nome).trim(), arrivo: x.arrivo, partenza: x.partenza, adulti: Math.max(1, Math.round(+x.adulti || 2)), bambini: Math.max(0, Math.round(+x.bambini || 0)), camera_id: x.camera_id || null, pacchetto_id: x.pacchetto_id || null,
            telefono: x.telefono || null, lingua: x.lingua || null, ora_arrivo: x.ora_arrivo || null, allergie: x.allergie, occasione: x.occasione || null, vip: x.vip, note: x.note || null, extra: [] };
          return K.rpc('os_soggiorno_salva', { p_owner: S.ws, p_id: null, p_dati: dati }).then(function () { n++; }, function (e) { ko.push(dati.nome + ': ' + K.errText(e)); });
        });
      }, Promise.resolve()).then(function () { K.closeSheet(); K.toast(n + (n === 1 ? ' soggiorno inserito' : ' soggiorni inseriti') + (ko.length ? ' · da sistemare: ' + ko.join('; ') : ''), !!ko.length); return K.reload(); });
    }
    K.closeSheet(true);
    K.sheet('', function (sh) {
      paint(sh);
      sh.addEventListener('change', function (e) { var k = e.target && e.target.dataset && e.target.dataset.k; if (!k) return; var p = k.split('.'); R[+p[0]][p[1]] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; });
    }, { tall: true });
  }

  /* ══════════════ CAMERE ══════════════ */
  var SC = { libera: ['Libere', 'ok'], occupata: ['Occupate', 'occ'], arriva: ['In arrivo', 'arr'], parte: ['In partenza', 'par'], fuori: ['Fuori servizio', 'bad'] };
  /* ══════════════ v2 ══════════════ */
  // 8) occupazione, prezzo medio e ricavo per camera (dai pacchetti con il prezzo a notte)
  function kpiHTML(g) {
    var tot = S.cam.filter(function (c) { return c.stato !== 'fuori_servizio'; }).length; if (!tot) return '';
    var gg = []; for (var i = 0; i < 7; i++) gg.push(K.addDays(g, i));
    var occ = gg.map(function (d) { return S.sog.filter(function (s) { return s.stato !== 'annullato' && s.stato !== 'partito' && s.arrivo <= d && s.partenza > d && s.camera_id; }).length; });
    var oggi = S.sog.filter(function (s) { return (s.stato === 'arrivato' || s.stato === 'prenotato') && s.arrivo <= g && s.partenza > g; }), pr = oggi.map(function (s) { var p = pac(s.pacchetto_id); return p && p.prezzo != null ? +p.prezzo : null; }).filter(function (x) { return x != null; });
    var ric = pr.reduce(function (a, x) { return a + x; }, 0), adr = pr.length ? ric / pr.length : null;
    return '<div class="os-kpi"><div class="os-kb">' + gg.map(function (d, i) { var p = Math.round(occ[i] / tot * 100); return '<span title="' + esc(K.dayShort(d)) + ': ' + occ[i] + ' camere"><i style="height:' + Math.max(4, p) + '%" class="' + (p >= 90 ? 'full' : '') + '"></i><small>' + esc(K.dayShort(d).split(' ')[0].slice(0, 2)) + '</small></span>'; }).join('') + '</div>' +
      '<div class="os-kn"><span><b>' + Math.round(occ[0] / tot * 100) + '%</b><small>occupazione oggi</small></span>' + (adr != null ? '<span><b>' + K.eur(Math.round(adr)) + '</b><small>prezzo medio a notte</small></span><span><b>' + K.eur(Math.round(ric / tot)) + '</b><small>ricavo per camera disponibile</small></span>' : '<span><small>Il prezzo medio compare quando i pacchetti hanno il prezzo a notte.</small></span>') + '</div></div>';
  }
  // 4) richieste, guasti, sveglie e transfer
  var RT = { richiesta: ['Richiesta', '🛎'], guasto: ['Guasto', '🔧'], sveglia: ['Sveglia', '⏰'], transfer: ['Transfer', '🚕'] };
  function ricRow(r) {
    var c = cam(r.camera_id);
    return '<div class="os-ric' + (r.stato === 'fatta' ? ' fatta' : '') + (r.tipo === 'guasto' ? ' gu' : '') + '"><span class="os-ri">' + RT[r.tipo][1] + '</span><span class="os-rn"><b>' + (c ? 'Camera ' + esc(c.num) + ' · ' : '') + esc(r.testo) + '</b><small>' + RT[r.tipo][0] + (r.giorno !== S.oggi ? ' · ' + esc(K.dayShort(r.giorno)) : '') + (r.ora ? ' alle ' + esc(r.ora) : '') + (r.stato === 'fatta' ? ' · fatta' : '') + '</small></span>' +
      (r.stato === 'aperta' ? '<button type="button" class="btn sm" data-rf="' + r.id + '">' + IC.check + 'Fatta</button>' : '') + '</div>';
  }
  function richiesteHTML(g) {
    var l = S.ric.filter(function (r) { return r.stato === 'aperta' && r.giorno <= K.addDays(g, 1); }); if (!l.length) return '';
    return '<h3 class="h3">' + IX.bell + 'Richieste e guasti<small>' + l.length + '</small></h3><div class="os-rl">' + l.map(ricRow).join('') + '</div>';
  }
  function bindRic(el) {
    qa(el, '[data-rf]').forEach(function (b) { b.onclick = function () { var r = S.ric.filter(function (x) { return x.id === b.dataset.rf; })[0]; b.disabled = true; K.patch('os_richieste', r.id, { stato: 'fatta', fatta_il: new Date().toISOString(), fatta_da: S.uid }).then(function () { r.stato = 'fatta'; K.toast('Fatto: ' + r.testo); K.view(); if (K.sheetRefresh) K.sheetRefresh(); }).catch(K.fail); }; });
  }
  function richiestaSheet(c0) {
    var tipo = 'richiesta', dom = false, occ = S.cam.filter(function (c) { return occupante(c, S.oggi); });
    K.sheet('<small class="sp-k">Accoglienza</small><h3 class="fd sp-h">Nuova richiesta</h3>' + K.seg('rT', tipo, Object.keys(RT).map(function (k) { return [k, RT[k][0]]; })) +
      K.fld('Camera', '<select id="rC"><option value="">—</option>' + S.cam.map(function (c) { var o = occupante(c, S.oggi); return '<option value="' + c.id + '"' + ((c0 && c0.id === c.id) || (!c0 && occ[0] && occ[0].id === c.id && false) ? ' selected' : '') + '>' + esc(c.num) + (o ? ' · ' + esc(o.nome) : '') + '</option>'; }).join('') + '</select>') +
      K.fld('Cosa', '<input id="rX" maxlength="200" placeholder="Asciugamani in più, la luce del bagno, taxi per il porto…">') +
      '<div class="grid2" id="rW">' + K.fld('Quando', K.seg('rG', 'oggi', [['oggi', 'Oggi'], ['domani', 'Domani']])) + K.fld('Ora', '<input type="time" id="rO">') + '</div>' +
      '<label class="sp-chk" id="rFsL" hidden><input type="checkbox" id="rFs"> Metti la camera fuori servizio finché non è riparata</label>' +
      '<button class="btn pri wide" id="rOk">Segna la richiesta</button>', function (sh) {
      K.bindSeg(sh, 'rT', function (v) { tipo = v; q(sh, '#rFsL').hidden = v !== 'guasto'; });
      K.bindSeg(sh, 'rG', function (v) { dom = v === 'domani'; });
      q(sh, '#rOk').onclick = function () {
        var x = q(sh, '#rX').value.trim(); if (!x) { q(sh, '#rX').focus(); return; }
        var cid = q(sh, '#rC').value || null, o = cid ? occupante(cam(cid), S.oggi) : null;
        var r = { id: K.uuid(), owner_id: S.ws, camera_id: cid, soggiorno_id: o && o.stato === 'arrivato' ? o.id : null, tipo: tipo, testo: x.slice(0, 200), giorno: dom ? K.addDays(S.oggi, 1) : S.oggi, ora: q(sh, '#rO').value || null, created_by: S.uid };
        this.disabled = true;
        K.post('os_richieste', r).then(function () { S.ric.push(Object.assign({ stato: 'aperta' }, r)); if (tipo === 'guasto' && cid && q(sh, '#rFs').checked) return K.rpc('os_camera_stato', { p_id: cid, p_stato: 'fuori_servizio', p_note: x }); })
          .then(function () { K.closeSheet(); K.toast(RT[tipo][0] + ' segnata'); return K.reload(); }).catch(function (e) { K.fail(e); q(sh, '#rOk').disabled = false; });
      };
    });
  }
  // 2) camere libere per date e persone, e prenota in un tocco
  function libere(a, p, n) { return S.cam.filter(function (c) { return c.stato !== 'fuori_servizio' && +c.posti >= n && !S.sog.some(function (s) { return s.camera_id === c.id && s.stato !== 'annullato' && s.stato !== 'partito' && s.arrivo < p && a < s.partenza; }); }); }
  function disponibilita() {
    var a = S.g, nt = 2, n = 2;
    K.sheet('<small class="sp-k">Accoglienza</small><h3 class="fd sp-h">Camere libere</h3><div class="grid2">' + K.fld('Arrivo', '<input type="date" id="dA" value="' + a + '">') + K.fld('Notti', K.stepper('dN', nt, 1, 30)) + '</div>' + K.fld('Persone', K.stepper('dP', n, 1, 12)) + '<div id="dL"></div>', function (sh) {
      function paint() {
        a = q(sh, '#dA').value || S.g; var p = K.addDays(a, nt), l = libere(a, p, n);
        q(sh, '#dL').innerHTML = '<p class="hint">' + esc(K.dayShort(a)) + ' → ' + esc(K.dayShort(p)) + ' · ' + nt + (nt === 1 ? ' notte' : ' notti') + ' · ' + n + (n === 1 ? ' persona' : ' persone') + '</p>' +
          (l.length ? '<div class="panel sp-carta">' + l.map(function (c) { return '<button type="button" class="sp-ci2" data-lb="' + c.id + '"><span class="sp-n"><b>Camera ' + esc(c.num) + '</b><small>' + esc([c.tipo, c.piano ? 'piano ' + c.piano : '', c.posti + ' posti'].filter(Boolean).join(' · ')) + '</small></span><span class="sp-p">Prenota ›</span></button>'; }).join('') + '</div>' : '<p class="notice bad">Nessuna camera libera per tutte le notti. Prova a spostare le date o a dividere il gruppo.</p>');
        qa(sh, '[data-lb]').forEach(function (b) { b.onclick = function () { formSoggiorno(null, { camera_id: b.dataset.lb, arrivo: a, partenza: p, adulti: n }); }; });
      }
      K.bindStepper(sh, 'dN', function (v) { nt = v; paint(); }); K.bindStepper(sh, 'dP', function (v) { n = v; paint(); }); q(sh, '#dA').onchange = paint; paint();
    });
  }
  // 1) il planning: camere × 14 giorni, i soggiorni come barre; un tocco nel vuoto prenota quella camera da quel giorno
  function planning() {
    var g0 = S.oggi, gg = []; for (var i = 0; i < 14; i++) gg.push(K.addDays(g0, i));
    var w = 100 / 14, html = '<div class="os-pl"><div class="os-plr os-plh"><b></b><div>' + gg.map(function (d) { var x = new Date(d); return '<i class="' + (x.getDay() === 0 || x.getDay() === 6 ? 'we' : '') + '"><small>' + esc(x.toLocaleDateString('it-IT', { weekday: 'narrow' })) + '</small>' + x.getDate() + '</i>'; }).join('') + '</div></div>';
    S.cam.slice().sort(function (a, b) { return String(a.num).localeCompare(String(b.num), 'it', { numeric: true }); }).forEach(function (c) {
      var l = S.sog.filter(function (s) { return s.camera_id === c.id && s.stato !== 'annullato' && s.partenza > g0 && s.arrivo < K.addDays(g0, 14); });
      html += '<div class="os-plr' + (c.stato === 'fuori_servizio' ? ' fs' : '') + '"><b>' + esc(c.num) + '<small>' + c.posti + '</small></b><div class="os-pll" data-pc="' + c.id + '">' + gg.map(function (d, i) { return '<u style="left:' + (i * w) + '%;width:' + w + '%" data-pd="' + d + '"></u>'; }).join('') +
        l.map(function (s) { var a = Math.max(0, gg.indexOf(s.arrivo) < 0 ? (s.arrivo < g0 ? 0 : 14) : gg.indexOf(s.arrivo)), e = gg.indexOf(s.partenza) < 0 ? 14 : gg.indexOf(s.partenza), k = pac(s.pacchetto_id);
          return '<button type="button" class="os-plb s-' + s.stato + (s.vip ? ' vip' : '') + '" data-ps="' + s.id + '" style="left:calc(' + (a * w + (s.arrivo >= g0 ? w / 2 : 0)) + '% + 1px);width:calc(' + ((e - a) * w - (s.arrivo >= g0 ? w / 2 : 0) + (e < 14 ? w / 2 : 0)) + '% - 2px);--pc:' + ((k && k.colore) || 'var(--m-osp)') + '">' + esc(String(s.nome).split(' ').slice(-1)[0]) + '</button>'; }).join('') + '</div></div>';
    });
    return html + '</div><p class="hint">Le barre vanno dal pomeriggio d’arrivo alla mattina di partenza. Tocca un giorno libero per prenotare quella camera.</p>';
  }
  function bindPlanning(el) {
    qa(el, '[data-ps]').forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); soggiornoSheet(sog(b.dataset.ps)); }; });
    qa(el, '.os-pll u').forEach(function (u) { u.onclick = function () { if (!canOs()) return; var c = u.parentNode.dataset.pc, d = u.dataset.pd; formSoggiorno(null, { camera_id: c, arrivo: d, partenza: K.addDays(d, 2), adulti: Math.min(2, +cam(c).posti) }); }; });
  }
  // 3) il giro pulizie: prima le camere che aspettano un arrivo, poi le partenze, poi le fermate; «non disturbare» in fondo
  function giroSheet() {
    var g = S.oggi, l = [];
    S.cam.forEach(function (c) {
      if (c.stato === 'fuori_servizio') return;
      var o = occupante(c, g), a = arrivoIn(c, g), parte = o && o.stato === 'arrivato' && o.partenza <= g, ferma = o && o.stato === 'arrivato' && o.partenza > g;
      var x = null;
      if (a && a.stato === 'prenotato' && c.stato !== 'pronta' && !parte) x = { p: 1, t: 'Completa', w: 'arriva ' + esc(a.nome) + (a.ora_arrivo ? ' alle ' + esc(a.ora_arrivo) : ' oggi'), o: a.ora_arrivo || '15:00' };
      else if (parte) x = { p: a ? 1 : 2, t: 'Completa', w: 'parte ' + esc(o.nome) + (o.late_checkout ? ', late check-out alle ' + esc(o.late_checkout) : '') + (a ? ' · poi arriva ' + esc(a.nome) : ''), o: o.late_checkout || '11:00' };
      else if (c.stato === 'da_rifare' || c.stato === 'in_pulizia') x = { p: 2, t: 'Completa', w: 'da rifare', o: '12:00' };
      else if (ferma) x = { p: 3, t: 'Riassetto', w: esc(o.nome) + ' resta fino al ' + esc(K.dayShort(o.partenza)), o: '10:00' };
      if (x) { x.c = c; if (c.nd && x.p === 3) x.p = 4; l.push(x); }
    });
    l.sort(function (a, b) { return a.p - b.p || String(a.o).localeCompare(String(b.o)) || String(a.c.num).localeCompare(String(b.c.num), 'it', { numeric: true }); });
    K.sheet('<small class="sp-k">' + esc(K.dayLong(g)) + '</small><h3 class="fd sp-h">Giro pulizie</h3><p class="hint">In ordine: prima chi aspetta un ospite, poi le partenze, poi i riassetti. «Non disturbare» in fondo.</p>' +
      (l.length ? '<div class="os-giro">' + l.map(function (x, i) { var c = x.c; return '<div class="os-gr p' + x.p + '"><span class="os-gn">' + (i + 1) + '</span><span class="os-gi"><b>Camera ' + esc(c.num) + ' · ' + x.t + (c.nd ? ' <i class="os-nd">non disturbare</i>' : '') + '</b><small>' + x.w + '</small></span>' +
        (canOs() ? (c.stato === 'in_pulizia' ? '<button class="btn sm pri" data-gp="' + c.id + '">Pronta</button>' : c.stato === 'pronta' && x.t === 'Riassetto' ? '<button class="btn sm" data-gr="' + c.id + '">Rifatta</button>' : '<button class="btn sm" data-gi="' + c.id + '">Inizio</button>') : '') + '</div>'; }).join('') + '</div>' : '<p class="hint c">' + IC.check + ' Niente da pulire adesso.</p>') +
      '<button class="btn wide" id="gSh">' + IC.share + 'Manda il giro</button>', function (sh) {
      function stato(id, st, msg) { K.rpc('os_camera_stato', { p_id: id, p_stato: st }).then(function (nc) { Object.assign(cam(id), nc); K.toast(msg); K.view(); giroSheet(); }).catch(K.fail); }
      qa(sh, '[data-gi]').forEach(function (b) { b.onclick = function () { stato(b.dataset.gi, 'in_pulizia', 'Camera ' + cam(b.dataset.gi).num + ' in pulizia'); }; });
      qa(sh, '[data-gp]').forEach(function (b) { b.onclick = function () { stato(b.dataset.gp, 'pronta', 'Camera ' + cam(b.dataset.gp).num + ' pronta'); }; });
      qa(sh, '[data-gr]').forEach(function (b) { b.onclick = function () { stato(b.dataset.gr, 'pronta', 'Riassetto fatto: camera ' + cam(b.dataset.gr).num); }; });
      q(sh, '#gSh').onclick = function () { K.condividi('Giro pulizie', 'Giro pulizie · ' + K.dayLong(g) + '\n' + l.map(function (x, i) { return (i + 1) + '. ' + x.c.num + ' · ' + x.t + (x.c.nd ? ' (non disturbare)' : '') + ' — ' + x.w.replace(/<[^>]+>/g, '').replace(/&#39;/g, '’'); }).join('\n')); };
    }, { tall: l.length > 6 });
  }
  // 6) messaggi all'ospite su WhatsApp, secondo il momento del soggiorno
  function msgOsp(s, tel) {
    var c = cam(s.camera_id), n = String(s.nome).split(' ')[0], lc = S.kname || 'noi';
    var m = s.stato === 'prenotato' ? [['Prima dell’arrivo', 'Buongiorno ' + n + ', la aspettiamo da ' + lc + ' il ' + K.dayLong(s.arrivo) + '. A che ora pensa di arrivare? Se le fa piacere le prenotiamo anche la cena.']]
      : s.stato === 'arrivato' ? [['Benvenuto', 'Benvenuti da ' + lc + '! ' + (c ? 'La vostra camera è la ' + c.num + '. ' : '') + 'Per qualsiasi cosa scriveteci qui.'], ['Cena', 'Buonasera ' + n + ', stasera vi teniamo un tavolo al ristorante? Ci dica l’ora che preferite.'], ['Partenza', 'Buongiorno ' + n + ', per la partenza di ' + (s.partenza === S.oggi ? 'oggi' : K.dayLong(s.partenza)) + ' le serve un taxi o un late check-out?']]
      : s.stato === 'partito' ? [['Grazie', 'Grazie di essere stati nostri ospiti, ' + n + '. Speriamo di rivedervi presto da ' + lc + '!']] : [];
    if (!m.length) return '';
    var t = tel.replace(/^\+/, '').replace(/^(?!39)(3\d{8,9})$/, '39$1');
    return '<div class="pr-msgs os-msgs"><small>Scrivi su WhatsApp</small>' + m.map(function (x) { return '<a class="pill" target="_blank" rel="noopener" href="https://wa.me/' + esc(t) + '?text=' + encodeURIComponent(x[1]) + '">' + esc(x[0]) + '</a>'; }).join('') + '</div>';
  }
  // 7) il minibar: prodotti salvati, si segna quello che manca e va sul conto
  var MB0 = [['Acqua minerale', 3], ['Coca-Cola', 4], ['Birra', 5], ['Succo di frutta', 4], ['Prosecco 20 cl', 12], ['Patatine', 4], ['Cioccolatini', 6]];
  function minibar() { return (S.imp.minibar && S.imp.minibar.length ? S.imp.minibar : MB0); }
  function minibarSheet(s) {
    var l = minibar(), q2 = {};
    K.sheet('<small class="sp-k">Camera ' + esc(num(s) || '') + ' · ' + esc(s.nome) + '</small><h3 class="fd sp-h">Minibar</h3><p class="hint">Segna quello che manca: va sul conto della camera.</p>' +
      l.map(function (x, i) { return '<div class="ca-or"><span><b>' + esc(x[0]) + '</b><small>' + K.eur(x[1]) + '</small></span>' + K.stepper('mb' + i, 0, 0, 20) + '</div>'; }).join('') + '<p class="hint c" id="mbT"></p><button class="btn pri wide" id="mbOk">Metti sul conto</button>' +
      (K.can('admin') ? '<details class="os-mbe"><summary>Cambia i prodotti del minibar</summary><textarea id="mbE" rows="6">' + esc(l.map(function (x) { return x[0] + ' · ' + String(x[1]).replace('.', ','); }).join('\n')) + '</textarea><p class="hint">Uno per riga: nome · prezzo</p><button class="btn wide" id="mbS">Salva i prodotti</button></details>' : ''), function (sh) {
      function tot() { var t = l.reduce(function (a, x, i) { return a + (q2[i] || 0) * x[1]; }, 0); q(sh, '#mbT').textContent = t ? 'Totale ' + K.eur(t) : ''; }
      l.forEach(function (x, i) { K.bindStepper(sh, 'mb' + i, function (v) { q2[i] = v; tot(); }); });
      q(sh, '#mbOk').onclick = function () {
        var r = l.map(function (x, i) { return { d: 'Minibar · ' + (q2[i] > 1 ? q2[i] + '× ' : '') + x[0], v: Math.round((q2[i] || 0) * x[1] * 100) / 100 }; }).filter(function (x) { return x.v > 0; });
        if (!r.length) return; this.disabled = true;
        Promise.all(r.map(function (x) { return K.rpc('os_addebita', { p_soggiorno: s.id, p_descrizione: x.d, p_importo: x.v, p_fonte: 'minibar' }); })).then(function () { K.closeSheet(); K.toast('Minibar: ' + K.eur(r.reduce(function (a, x) { return a + x.v; }, 0)) + ' sul conto della camera ' + (num(s) || '')); return K.reload(); }).catch(K.fail);
      };
      if (q(sh, '#mbS')) q(sh, '#mbS').onclick = function () {
        var nl = q(sh, '#mbE').value.split('\n').map(function (r) { var p = r.split(/·|\|/); return [String(p[0] || '').trim(), K.num(p[1] || '')]; }).filter(function (x) { return x[0] && x[1] != null; }).slice(0, 30);
        S.imp = Object.assign({}, S.imp, { minibar: nl });
        K.rest('sala_moduli?on_conflict=owner_id,module_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: { owner_id: S.ws, module_id: 'ospitalita', settings: S.imp, updated_at: new Date().toISOString() } })
          .then(function () { K.toast('Minibar aggiornato'); minibarSheet(s); }).catch(K.fail);
      };
    });
  }
  // 9) il conto della camera da stampare o mandare
  function contoCamera(s) {
    var k = conto(s), c = cam(s.camera_id);
    var tx = (S.kname || '') + ' · Conto camera' + (c ? ' ' + c.num : '') + '\n' + s.nome + ' · ' + dateTxt(s) + '\n\n' + k.righe.map(function (a) { return K.dayShort(K.day(new Date(a.at))) + '  ' + a.descrizione + '  ' + (a.incluso ? 'incluso' : K.eur(a.importo)); }).join('\n') + '\n\nTotale ' + K.eur(k.tot) + (k.inc ? ' (inclusi nel pacchetto ' + K.eur(k.inc) + ')' : '');
    var ht = '<div class="fg"><h1>' + esc(S.kname || '') + '</h1><h2>Conto camera' + (c ? ' ' + esc(c.num) : '') + ' · ' + esc(s.nome) + ' · ' + esc(dateTxt(s)) + '</h2><table><tr><th>Giorno</th><th>Descrizione</th><th style="text-align:right">Importo</th></tr>' +
      k.righe.map(function (a) { return '<tr><td>' + esc(K.dayShort(K.day(new Date(a.at)))) + '</td><td>' + esc(a.descrizione) + '</td><td style="text-align:right">' + (a.incluso ? 'incluso' : K.eur(a.importo)) + '</td></tr>'; }).join('') + '<tr><td></td><td><b>Totale</b></td><td style="text-align:right"><b>' + K.eur(k.tot) + '</b></td></tr></table></div>';
    K.sheet('<small class="sp-k">' + esc(s.nome) + '</small><h3 class="fd sp-h">Conto della camera</h3><pre class="sp-ticket">' + esc(tx) + '</pre><div class="row sp-acts"><button class="btn" id="kSt">' + IC.print + 'Stampa</button><button class="btn pri" id="kSh">' + IC.share + 'Manda</button></div>', function (sh) {
      q(sh, '#kSt').onclick = function () { K.stampa(ht); };
      q(sh, '#kSh').onclick = function () { K.condividi('Conto camera ' + (c ? c.num : ''), tx); };
    });
  }
  function viewCamere(el) {
    var g = S.g, can = canOs(), cnt = {};
    S.cam.forEach(function (c) { var x = statoCam(c, g); cnt[x] = (cnt[x] || 0) + 1; });
    var rif = S.cam.filter(function (c) { return c.stato === 'da_rifare' || c.stato === 'in_pulizia'; }).length;
    var html = '<div class="chips ca-f os-cf"><button type="button" class="chip' + (!S.cf ? ' on' : '') + '" data-cf="">Tutte<em>' + S.cam.length + '</em></button>' +
      Object.keys(SC).map(function (k) { return cnt[k] ? '<button type="button" class="chip os-sc-' + SC[k][1] + (S.cf === k ? ' on' : '') + '" data-cf="' + k + '"><i class="os-dot"></i>' + SC[k][0] + '<em>' + cnt[k] + '</em></button>' : ''; }).join('') +
      (rif ? '<button type="button" class="chip os-sc-warn' + (S.cf === 'rifare' ? ' on' : '') + '" data-cf="rifare">' + IX.broom + 'Da rifare<em>' + rif + '</em></button>' : '') + '</div>' +
      '<div class="ca-tools">' + (can ? '<button class="btn pri" id="cAdd">' + IC.plus + 'Camere</button>' : '') + '<button class="btn" id="cGiro">' + IX.broom + 'Giro pulizie</button></div>' +
      '<div class="os-vis">' + K.seg('cVis', S.cvis || 'stato', [['stato', 'Stato delle camere'], ['plan', 'Planning 14 giorni']]) + '</div>';
    if (S.cvis === 'plan') { el.innerHTML = html + planning(); bindPlanning(el); K.bindSeg(el, 'cVis', function (v) { S.cvis = v; K.view(); }); K.$('cGiro').onclick = giroSheet; if (K.$('cAdd')) K.$('cAdd').onclick = function () { cameraForm(null); }; return; }
    var l = S.cam.filter(function (c) { return !S.cf || (S.cf === 'rifare' ? c.stato === 'da_rifare' || c.stato === 'in_pulizia' : statoCam(c, g) === S.cf); });
    var pi = []; l.forEach(function (c) { var p = c.piano || '—'; if (pi.indexOf(p) < 0) pi.push(p); });
    pi.forEach(function (p) {
      var gr = l.filter(function (c) { return (c.piano || '—') === p; });
      html += '<h3 class="h3">' + (p === '—' ? 'Senza piano' : /^\d+$/.test(p) ? p + '° piano' : esc(p)) + '<small>' + gr.length + '</small></h3><div class="os-grid">' + gr.map(function (c) {
        var x = statoCam(c, g), o = occupante(c, g), a = arrivoIn(c, g), hk = CS[c.stato] || CS.pronta;
        var sub = x === 'occupata' || x === 'parte' ? esc(o.nome) + (x === 'parte' ? ' · parte' : ' · fino al ' + esc(K.dayShort(o.partenza))) : x === 'arriva' ? esc(a.nome) + (a.ora_arrivo ? ' · ' + esc(a.ora_arrivo) : ' · oggi') : x === 'fuori' ? esc(c.note || 'fuori servizio') : 'libera';
        return '<button type="button" class="os-c st-' + SC[x][1] + '" data-c="' + c.id + '"><span class="os-cn2"><b>' + esc(c.num) + '</b><small>' + esc(c.tipo || '') + '</small></span><span class="os-cs2">' + sub + '</span>' + (x !== 'fuori' ? '<span class="os-hk ' + hk[1] + '"><i></i>' + hk[0] + '</span>' : '') + '</button>';
      }).join('') + '</div>';
    });
    if (!S.cam.length) html += K.empty(IX.key, 'Nessuna camera', can ? 'Aggiungi le camere: numero, tipo e piano, anche tutte insieme (da 101 a 112).' : 'L’accoglienza le aggiungerà presto.');
    else if (!l.length) html += '<p class="hint c">Nessuna camera con questo filtro.</p>';
    el.innerHTML = html;
    qa(el, '[data-cf]').forEach(function (b) { b.onclick = function () { S.cf = S.cf === b.dataset.cf ? '' : b.dataset.cf; K.view(); }; });
    qa(el, '[data-c]').forEach(function (b) { b.onclick = function () { cameraSheet(cam(b.dataset.c)); }; });
    if (K.$('cAdd')) K.$('cAdd').onclick = function () { cameraForm(null); };
    K.$('cGiro').onclick = giroSheet;
    K.bindSeg(el, 'cVis', function (v) { S.cvis = v; K.view(); });
  }
  function cameraSheet(c) {
    var g = S.g, o = occupante(c, g), nx = S.sog.filter(function (s) { return s.camera_id === c.id && s.stato === 'prenotato' && s.arrivo >= g; }).sort(function (a, b) { return a.arrivo < b.arrivo ? -1 : 1; })[0];
    K.sheet('<small class="sp-k">' + esc(c.tipo || 'Camera') + (c.piano ? ' · piano ' + esc(c.piano) : '') + ' · ' + c.posti + ' posti</small><h3 class="fd sp-h">Camera ' + esc(c.num) + '</h3>' +
      '<label class="fld"><span>Pulizie</span></label>' + K.seg('hk', c.stato, Object.keys(CS).map(function (k) { return [k, CS[k][0]]; })) +
      K.fld('Nota', '<input id="hN" maxlength="120" value="' + esc(c.note || '') + '" placeholder="Es. perdita al bagno, manca il phon">') + '<button class="btn wide" id="hOk">' + IC.check + 'Salva</button>' +
      ('nd' in c && canOs() ? '<label class="sp-chk os-ndc"><input type="checkbox" id="hNd"' + (c.nd ? ' checked' : '') + '> Non disturbare (il giro pulizie la salta)</label>' : '') +
      (S.ric.filter(function (r) { return r.camera_id === c.id && r.stato === 'aperta'; }).length ? '<h4 class="h3">Richieste aperte</h4>' + S.ric.filter(function (r) { return r.camera_id === c.id && r.stato === 'aperta'; }).map(ricRow).join('') : '') +
      (o ? '<h4 class="h3">' + (o.stato === 'arrivato' ? 'In camera' : 'Prenotata') + '</h4><div class="panel sp-carta"><button type="button" class="sp-ci2" data-so="' + o.id + '"><span class="sp-n"><b>' + esc(o.nome) + '</b><small>' + esc(dateTxt(o)) + '</small></span>' + IC.chev + '</button></div>' : '') +
      (nx && (!o || nx.id !== o.id) ? '<h4 class="h3">Prossimo arrivo</h4><div class="panel sp-carta"><button type="button" class="sp-ci2" data-so="' + nx.id + '"><span class="sp-n"><b>' + esc(nx.nome) + '</b><small>' + esc(dateTxt(nx)) + '</small></span>' + IC.chev + '</button></div>' : '') +
      (canOs() ? '<div class="sp-menu" style="margin-top:12px"><button type="button" id="cEd">' + IC.edit + '<span><b>Modifica la camera</b><small>numero, tipo, piano, posti</small></span></button></div>' : ''),
    function (sh) {
      var st = c.stato;
      K.bindSeg(sh, 'hk', function (v) { st = v; });
      bindRic(sh);
      if (q(sh, '#hNd')) q(sh, '#hNd').onchange = function () { var v = this.checked; K.patch('os_camere', c.id, { nd: v }).then(function () { c.nd = v; K.toast('Camera ' + c.num + (v ? ': non disturbare' : ': si può entrare')); K.view(); }).catch(K.fail); };
      q(sh, '#hOk').onclick = function () { this.disabled = true; K.rpc('os_camera_stato', { p_id: c.id, p_stato: st, p_note: q(sh, '#hN').value }).then(function (nc) { Object.assign(c, nc); K.closeSheet(); K.view(); K.toast('Camera ' + c.num + ': ' + CS[st][0].toLowerCase()); return K.reload(); }).catch(K.fail); };
      qa(sh, '[data-so]').forEach(function (b) { b.onclick = function () { soggiornoSheet(sog(b.dataset.so)); }; });
      if (q(sh, '#cEd')) q(sh, '#cEd').onclick = function () { cameraForm(c); };
    });
  }
  // camere nuove anche tutte insieme: «da 101 a 112»
  function cameraForm(c) {
    var tipi = S.cam.map(function (x) { return x.tipo; }).filter(function (x, i, a) { return x && a.indexOf(x) === i; });
    K.sheet('<small class="sp-k">' + (c ? 'Camera' : 'Camere nuove') + '</small><h3 class="fd sp-h">' + (c ? 'Camera ' + esc(c.num) : 'Aggiungi le camere') + '</h3>' +
      (c ? K.fld('Numero', '<input id="cN" maxlength="12" value="' + esc(c.num) + '">') : '<div class="grid2">' + K.fld('Dal numero', '<input id="cDa" maxlength="12" placeholder="101">') + K.fld('Al numero', '<input id="cA" maxlength="12" placeholder="112 (facoltativo)">') + '</div>') +
      '<div class="grid2">' + K.fld('Tipo', '<input id="cT" maxlength="40" value="' + esc((c && c.tipo) || '') + '" list="cTL" placeholder="Deluxe vista mare"><datalist id="cTL">' + tipi.map(function (x) { return '<option value="' + esc(x) + '">'; }).join('') + '</datalist>') +
        K.fld('Piano', '<input id="cP" maxlength="12" value="' + esc((c && c.piano) || '') + '" placeholder="1">') + '</div>' +
      '<label class="fld"><span>Posti letto</span>' + K.stepper('cPo', (c && c.posti) || 2, 1, 12) + '</label>' +
      '<div class="row sp-acts"><button class="btn pri" id="cOk">' + (c ? 'Salva' : 'Aggiungi') + '</button>' + (c ? '<button class="btn danger" id="cDel">' + IC.trash + 'Elimina</button>' : '') + '</div>',
    function (sh) {
      K.bindStepper(sh, 'cPo');
      q(sh, '#cOk').onclick = function () {
        var base = { tipo: q(sh, '#cT').value.trim() || null, piano: q(sh, '#cP').value.trim() || null, posti: K.stpVal(sh, 'cPo') }, p;
        if (c) { var n = q(sh, '#cN').value.trim(); if (!n) return; p = K.rawRest('os_camere?id=eq.' + c.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: Object.assign(base, { num: n }) }); }
        else {
          var da = q(sh, '#cDa').value.trim(), a = q(sh, '#cA').value.trim(), l = [];
          if (!da) { q(sh, '#cDa').focus(); return; }
          if (a && /^\d+$/.test(da) && /^\d+$/.test(a) && +a >= +da && +a - +da < 200) { for (var i = +da; i <= +a; i++) l.push(String(i)); } else l.push(da);
          l = l.filter(function (n2) { return !S.cam.some(function (x) { return x.num === n2; }); });
          if (!l.length) { K.toast('Queste camere ci sono già', true); return; }
          p = K.rawRest('os_camere', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: l.map(function (n2, j) { return Object.assign({ owner_id: S.ws, num: n2, ordine: S.cam.length + j + 1 }, base); }) });
          base.n = l.length;
        }
        this.disabled = true;
        p.then(function () { K.closeSheet(); K.toast(c ? 'Camera salvata' : base.n + (base.n === 1 ? ' camera aggiunta' : ' camere aggiunte')); return K.reload(); }).catch(function (e) { K.fail(e); q(sh, '#cOk').disabled = false; });
      };
      if (q(sh, '#cDel')) q(sh, '#cDel').onclick = function () { if (!confirm('Eliminare la camera ' + c.num + '? I soggiorni restano, senza camera.')) return; K.rawRest('os_camere?id=eq.' + c.id, { method: 'DELETE' }).then(function () { K.closeSheet(); return K.reload(); }).catch(K.fail); };
    });
  }

  /* ══════════════ ROOM DINING ══════════════ */
  var OST = { ricevuto: ['Ricevuto', 'preparazione', 'In preparazione'], preparazione: ['In preparazione', 'in_consegna', 'In consegna'], in_consegna: ['In consegna', 'consegnato', 'Consegnato'], consegnato: ['Consegnato'], annullato: ['Annullato'] };
  function viewRoom(el) {
    var aperti = S.ord.filter(function (o) { return ['ricevuto', 'preparazione', 'in_consegna'].indexOf(o.stato) > -1; }).sort(function (a, b) { return (a.per_le || a.created_at) < (b.per_le || b.created_at) ? -1 : 1; });
    var fatti = S.ord.filter(function (o) { return o.stato === 'consegnato' && K.day(new Date(o.consegnato_il || o.created_at)) === S.oggi; });
    var inc = fatti.concat(aperti).reduce(function (a, o) { return a + (+o.totale || 0); }, 0);
    var html = '<section class="sp-hero os-hero"><div class="sp-hero-t"><small>Room dining</small><h2 class="fd">' + aperti.length + (aperti.length === 1 ? ' ordine in corso' : ' ordini in corso') + '</h2><p>' + fatti.length + ' consegnati oggi · ' + K.eur(inc) + '</p></div></section>' +
      '<div class="ca-tools"><button class="btn pri" id="oAdd">' + IC.plus + 'Ordine in camera</button></div>' +
      '<div class="seg" id="rF">' + [['fare', 'Da fare · ' + aperti.length], ['fatti', 'Consegnati · ' + fatti.length]].map(function (x) { return '<button type="button" data-v="' + x[0] + '" class="' + (S.rf === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>';
    var l = S.rf === 'fatti' ? fatti : aperti;
    html += l.length ? '<div class="os-l">' + l.map(cardOrdine).join('') + '</div>' : '<p class="hint c">' + (S.rf === 'fatti' ? 'Nessun ordine consegnato oggi.' : 'Nessun ordine da fare.') + '</p>';
    el.innerHTML = html;
    K.$('oAdd').onclick = function () { ordineSheet(null); };
    K.bindSeg(el, 'rF', function (v) { S.rf = v; K.view(); });
    qa(el, '[data-on]').forEach(function (b) { b.onclick = function () { avanza(b.dataset.on, b.dataset.st, b); }; });
    qa(el, '[data-ox]').forEach(function (b) { b.onclick = function () { if (!confirm('Annullare l’ordine? Esce dal conto della camera e tornano cantina e bar.')) return; avanza(b.dataset.ox, 'annullato', b); }; });
  }
  function cardOrdine(o) {
    var s = o.soggiorno_id ? sog(o.soggiorno_id) : null, st = OST[o.stato], m = K.mins(o.created_at), tardi = o.per_le ? (Date.parse(o.per_le) < Date.now() && o.stato !== 'consegnato') : m > 30 && o.stato !== 'consegnato';
    return '<div class="os-card os-o st-' + o.stato + (tardi ? ' late' : '') + '"><div class="os-h"><span class="os-cn">' + esc(o.camera) + '</span><span class="os-n"><b>' + esc(s ? s.nome : 'Camera ' + o.camera) + ' · ' + o.ospiti + (o.ospiti === 1 ? ' persona' : ' persone') + '</b><small>' +
        (o.per_le ? 'per le ' + K.hhmm(o.per_le) : 'da ' + K.dur(o.created_at)) + ' · ' + st[0].toLowerCase() + (o.incluso ? ' · incluso nel pacchetto' : o.soggiorno_id ? ' · in camera ' + K.eur(o.totale) : ' · ' + K.eur(o.totale)) + '</small></span></div>' +
      '<ul class="os-or">' + (o.righe || []).map(function (r) { return '<li><b>' + r.qta + '×</b> ' + esc(r.nome) + (r.note ? ' <small>' + esc(r.note) + '</small>' : '') + '</li>'; }).join('') + '</ul>' +
      ((o.allergie || []).length || o.note ? '<div class="os-row">' + allChips(o.allergie || []) + (o.note ? '<span class="os-oc">' + esc(o.note) + '</span>' : '') + '</div>' : '') +
      (st[1] ? '<div class="os-acts"><button type="button" class="btn sm os-xb" data-ox="' + o.id + '" aria-label="Annulla">' + IC.close + '</button><button type="button" class="btn pri sm" data-on="' + o.id + '" data-st="' + st[1] + '">' + IC.check + st[2] + '</button></div>' : '') + '</div>';
  }
  function avanza(id, st, b) {
    if (b) b.disabled = true; K.vib(10);
    K.rpc('os_ordine_stato', { p_id: id, p_stato: st }).then(function (o) { S.ord = S.ord.map(function (x) { return x.id === id ? o : x; }); K.view(); K.toast('Camera ' + o.camera + ': ' + OST[st][0].toLowerCase()); return K.reload(); }).catch(function (e) { K.fail(e); if (b) b.disabled = false; });
  }
  // nuovo ordine: la camera (gli ospiti in casa), quando, dalla carta del Servizio; incluso nel pacchetto se c'è
  function ordineSheet(s0) {
    var casa = S.sog.filter(function (s) { return s.stato === 'arrivato'; }).sort(function (a, b) { return (num(a) || '').localeCompare(num(b) || '', 'it', { numeric: true }); });
    var d = { s: s0 && s0.stato === 'arrivato' ? s0 : casa.length === 1 ? casa[0] : null, cam: '', altra: false, ospiti: 2, qta: {}, libere: [], per: '', inc: '', incT: false, cq: '', cat: '' };
    if (s0 && s0.stato !== 'arrivato') { d.s = null; d.altra = true; d.cam = num(s0) || ''; }
    var cats = []; S.carta.forEach(function (c) { if (cats.indexOf(c.categoria) < 0) cats.push(c.categoria); });
    K.sheet('', function (sh) {
      function inclusi() {
        if (!d.s) return [];
        return voci(d.s).filter(function (v) { if (['room_dining', 'colazione', 'credito', 'bevanda'].indexOf(v.tipo) < 0) return false; var st = statoV(v, d.s, S.oggi); return st.oggi && !st.fatto; });
      }
      function tot() { var t = 0; Object.keys(d.qta).forEach(function (id) { var c = S.carta.filter(function (x) { return x.id === id; })[0]; if (c) t += d.qta[id] * (+c.prezzo || 0); }); d.libere.forEach(function (x) { t += x.qta * (+x.prezzo || 0); }); return t; }
      function al() { return d.s ? allergie(d.s) : []; }
      function paint() {
        var inc = inclusi(), a = al(), n = q2(), cq = d.cq.toLowerCase();
        if (d.inc && !inc.some(function (v) { return v.k === d.inc; })) d.inc = '';
        if (!d.inc && !d.incT && inc.length) d.inc = inc[0].k;
        var l = S.carta.filter(function (c) { return (!d.cat || c.categoria === d.cat) && (!cq || c.nome.toLowerCase().indexOf(cq) > -1); });
        q(sh, '.sh-body').innerHTML = '<small class="sp-k">Room dining</small><h3 class="fd sp-h">Ordine in camera</h3>' +
          '<label class="fld"><span>Camera</span><select id="oS"><option value="">Scegli la camera</option>' + casa.map(function (s) { return '<option value="' + s.id + '"' + (d.s && d.s.id === s.id ? ' selected' : '') + '>' + esc((num(s) || '—') + ' · ' + s.nome) + '</option>'; }).join('') + '<option value="altra"' + (!d.s && d.altra ? ' selected' : '') + '>Altra camera…</option></select></label>' +
          (!d.s && d.altra ? K.fld('Numero della camera', '<input id="oCam" maxlength="12" value="' + esc(d.cam) + '">') : '') +
          (a.length ? '<div class="notice bad">' + IC.warn + ' Allergie: <b>' + esc(a.join(', ')) + '</b></div>' : '') +
          '<div class="grid2"><label class="fld"><span>Persone</span>' + K.stepper('oP', d.ospiti, 1, 20) + '</label>' + K.fld('Per le', '<input type="time" id="oT" value="' + esc(d.per) + '" step="900">', 'vuoto = appena pronto') + '</div>' +
          (inc.length ? '<label class="fld"><span>Incluso nel soggiorno</span></label><div class="pills os-incp"><button type="button" class="pill' + (!d.inc ? ' on' : '') + '" data-inc="">No, in camera</button>' + inc.map(function (v) { return '<button type="button" class="pill' + (d.inc === v.k ? ' on' : '') + '" data-inc="' + esc(v.k) + '">' + (VT[v.tipo] ? VT[v.tipo][1] + ' ' : '') + esc(v.nome) + (v.valore ? ' (fino a ' + K.eur(v.valore) + ')' : '') + '</button>'; }).join('') + '</div>' : '') +
          '<h4 class="h3">Dalla carta<small>' + n + '</small></h4><div class="srch">' + IC.search + '<input id="oQ" placeholder="Cerca" value="' + esc(d.cq) + '" autocomplete="off"></div>' +
          '<div class="chips ca-f"><button type="button" class="chip' + (!d.cat ? ' on' : '') + '" data-ct="">Tutto</button>' + cats.map(function (c) { return '<button type="button" class="chip' + (d.cat === c ? ' on' : '') + '" data-ct="' + esc(c) + '">' + esc(c) + '</button>'; }).join('') + '</div>' +
          '<div class="os-pick">' + l.map(function (c) {
            var x = d.qta[c.id] || 0, rischio = (c.allergeni || []).filter(function (y) { return a.indexOf(y) > -1; });
            return '<div class="os-pi' + (x ? ' on' : '') + (rischio.length ? ' risk' : '') + '"><span class="sp-n"><b>' + esc(c.nome) + '</b><small>' + esc(c.categoria) + (c.prezzo != null ? ' · ' + K.eur(c.prezzo) : '') + (rischio.length ? ' · <em>contiene ' + esc(rischio.join(', ')) + '</em>' : '') + '</small></span>' +
              (x ? '<button type="button" class="icb" data-m="' + c.id + '" aria-label="Meno">' + IC.minus + '</button><b class="os-q">' + x + '</b>' : '') + '<button type="button" class="icb" data-p="' + c.id + '" aria-label="Più">' + IC.plus + '</button></div>';
          }).join('') + (!l.length ? '<p class="hint">Niente con questo nome. Aggiungilo qui sotto.</p>' : '') + '</div>' +
          '<div class="os-lib"><input id="oLN" maxlength="80" placeholder="Fuori carta: es. frutta fresca"><input id="oLP" inputmode="decimal" placeholder="€"><button type="button" class="btn sm" id="oLA">' + IC.plus + '</button></div>' +
          (d.libere.length ? '<div class="panel sp-carta">' + d.libere.map(function (x, i) { return '<div class="sp-ci2"><span class="sp-n"><b>' + x.qta + '× ' + esc(x.nome) + '</b></span><span class="sp-p">' + K.eur(x.prezzo * x.qta) + '</span><button type="button" class="icb" data-lx="' + i + '" aria-label="Togli">' + IC.close + '</button></div>'; }).join('') + '</div>' : '') +
          K.fld('Nota per la cucina e la consegna', '<input id="oN" maxlength="200" value="' + esc(d.note || '') + '" placeholder="Senza ghiaccio, bussare piano…">');
        var f = q(sh, '.sh-foot'); f.hidden = false;
        f.innerHTML = '<div class="sp-ft"><button class="btn pri" id="oOk"' + (n ? '' : ' disabled') + '>' + IX.bell + (n ? 'Invia · ' + n + (n === 1 ? ' piatto' : ' piatti') + ' · ' + K.eur(tot()) : 'Scegli dalla carta') + '</button></div>';
        bind();
      }
      function q2() { var n = 0; Object.keys(d.qta).forEach(function (k) { n += d.qta[k]; }); d.libere.forEach(function (x) { n += x.qta; }); return n; }
      function keep() { var x; if ((x = q(sh, '#oN'))) d.note = x.value; if ((x = q(sh, '#oT'))) d.per = x.value; if ((x = q(sh, '#oCam'))) d.cam = x.value; }
      function bind() {
        q(sh, '#oS').onchange = function () { keep(); var v = this.value; d.s = v && v !== 'altra' ? sog(v) : null; d.altra = v === 'altra'; if (!d.altra) d.cam = ''; d.incT = false; d.inc = ''; if (d.s) d.ospiti = pers(d.s); paint(); if (d.altra) { var x = q(sh, '#oCam'); if (x) x.focus(); } };
        K.bindStepper(sh, 'oP', function (v) { d.ospiti = v; });
        qa(sh, '[data-inc]').forEach(function (b) { b.onclick = function () { keep(); d.inc = b.dataset.inc; d.incT = true; paint(); }; });
        q(sh, '#oQ').oninput = function () { keep(); d.cq = this.value; var p = this.selectionStart; paint(); var x = q(sh, '#oQ'); x.focus(); x.setSelectionRange(p, p); };
        qa(sh, '[data-ct]').forEach(function (b) { b.onclick = function () { keep(); d.cat = d.cat === b.dataset.ct ? '' : b.dataset.ct; paint(); }; });
        qa(sh, '[data-p]').forEach(function (b) { b.onclick = function () { keep(); K.vib(6); d.qta[b.dataset.p] = (d.qta[b.dataset.p] || 0) + 1; paint(); }; });
        qa(sh, '[data-m]').forEach(function (b) { b.onclick = function () { keep(); var k = b.dataset.m; d.qta[k] = (d.qta[k] || 0) - 1; if (d.qta[k] <= 0) delete d.qta[k]; paint(); }; });
        qa(sh, '[data-lx]').forEach(function (b) { b.onclick = function () { keep(); d.libere.splice(+b.dataset.lx, 1); paint(); }; });
        q(sh, '#oLA').onclick = function () { keep(); var n = q(sh, '#oLN').value.trim(); if (!n) { q(sh, '#oLN').focus(); return; } d.libere.push({ nome: n, prezzo: K.num(q(sh, '#oLP').value) || 0, qta: 1 }); paint(); };
        q(sh, '#oOk').onclick = function () {
          keep(); var cm = d.s ? num(d.s) : String(d.cam || '').trim();
          if (!d.s && !cm) { K.toast('Scegli la camera', true); return; }
          var righe = Object.keys(d.qta).map(function (id) { return { carta_id: id, qta: d.qta[id] }; }).concat(d.libere.map(function (x) { return { nome: x.nome, prezzo: x.prezzo, qta: x.qta }; }));
          var per = null; if (d.per) { var t = new Date(), p = d.per.split(':'); t.setHours(+p[0], +p[1], 0, 0); if (t.getTime() < Date.now() - 3600e3) t.setDate(t.getDate() + 1); per = t.toISOString(); }
          this.disabled = true;
          K.rpc('os_ordina', { p_owner: S.ws, p_dati: { soggiorno_id: d.s ? d.s.id : null, camera: cm, ospiti: d.ospiti, righe: righe, per_le: per, note: d.note || null, allergie: [], incluso_voce: d.inc || null, giorno: S.oggi } }).then(function (o) {
            S.ord.unshift(o); K.closeSheet(); S.rf = 'fare'; if (S.tab !== 'room') K.go('room'); else K.view();
            K.toast('Ordine per la camera ' + o.camera + (o.incluso ? ' · incluso nel pacchetto' : ' · ' + K.eur(o.totale))); return K.reload();
          }).catch(function (e) { K.fail(e); var x = q(sh, '#oOk'); if (x) x.disabled = false; });
        };
      }
      if (d.s) d.ospiti = pers(d.s);
      paint();
    }, { tall: true });
  }

  /* ══════════════ PACCHETTI ══════════════ */
  function viewPacchetti(el) {
    var can = canOs();
    var html = '<p class="lead">I pacchetti salvati con i servizi inclusi. Cambi qui una volta e vale subito per tutti i soggiorni che lo usano.</p>' +
      (can ? '<div class="ca-tools"><button class="btn pri" id="pAdd">' + IC.plus + 'Pacchetto</button></div>' : '');
    html += '<div class="os-pl">' + S.pac.map(function (p) {
      var n = S.sog.filter(function (s) { return s.pacchetto_id === p.id && (s.stato === 'prenotato' || s.stato === 'arrivato'); }).length;
      return '<div class="os-p' + (p.attivo ? '' : ' off') + '" style="--pc:' + esc(p.colore || '#7C8A78') + '"><div class="os-ph"><span><b>' + esc(p.nome) + '</b><small>' + esc(p.descrizione || '') + '</small></span><em>' + (p.prezzo != null ? K.eur(p.prezzo) + '<small>a notte</small>' : '') + '</em></div>' +
        '<div class="os-pv">' + (p.voci || []).map(function (v) { return '<span>' + (VT[v.tipo] ? VT[v.tipo][1] : '✦') + ' ' + esc(v.nome) + ' <small>' + QU[v.quando] + (v.persona ? ' · a persona' : '') + (v.valore ? ' · ' + K.eur(v.valore) : '') + '</small></span>'; }).join('') + '</div>' +
        '<div class="os-pf"><small>' + (n ? n + (n === 1 ? ' soggiorno lo usa' : ' soggiorni lo usano') : 'nessun soggiorno lo usa ora') + (p.attivo ? '' : ' · non si propone') + '</small>' + (can ? '<button type="button" class="btn sm" data-pd="' + p.id + '">Duplica</button><button type="button" class="btn sm" data-pe="' + p.id + '">' + IC.edit + 'Modifica</button>' : '') + '</div></div>';
    }).join('') + '</div>';
    if (!S.pac.length) html += K.empty(IC.box, 'Nessun pacchetto', can ? 'Parti da un modello (B&B, mezza pensione, romantico…) e adattalo: i servizi inclusi si vedono nei soggiorni giorno per giorno.' : 'L’accoglienza li preparerà presto.');
    el.innerHTML = html;
    if (K.$('pAdd')) K.$('pAdd').onclick = modelli;
    qa(el, '[data-pe]').forEach(function (b) { b.onclick = function () { formPacchetto(pac(b.dataset.pe)); }; });
    qa(el, '[data-pd]').forEach(function (b) { b.onclick = function () { var p = pac(b.dataset.pd); formPacchetto(null, { nome: p.nome + ' (copia)', descrizione: p.descrizione, prezzo: p.prezzo, colore: p.colore, voci: (p.voci || []).map(function (v) { return Object.assign({}, v, { k: chiave() }); }) }); }; });
  }
  function modelli() {
    K.sheet('<small class="sp-k">Nuovo pacchetto</small><h3 class="fd sp-h">Da dove parti?</h3><div class="sp-menu">' +
      '<button type="button" data-mo="">' + IC.plus + '<span><b>Vuoto</b><small>scrivi tu i servizi</small></span></button>' +
      Object.keys(MODELLI).map(function (k) { var m = MODELLI[k]; return '<button type="button" data-mo="' + k + '">' + IC.box + '<span><b>' + esc(m[0]) + '</b><small>' + esc(m[1]) + '</small></span></button>'; }).join('') + '</div>',
    function (sh) {
      qa(sh, '[data-mo]').forEach(function (b) {
        b.onclick = function () {
          var m = MODELLI[b.dataset.mo];
          formPacchetto(null, m ? { nome: m[0], descrizione: m[1], colore: COLORI[S.pac.length % COLORI.length], voci: m[2].map(function (x) { var v = { k: chiave(), tipo: x[0], nome: x[1], quando: x[2], qta: x[3] }; if (x[4]) v.persona = true; if (x[5]) v.valore = x[5]; return v; }) } : { colore: COLORI[S.pac.length % COLORI.length], voci: [] });
        };
      });
    });
  }
  function formPacchetto(p, base) {
    var d = p ? JSON.parse(JSON.stringify(p)) : Object.assign({ attivo: true, voci: [] }, base || {});
    var n = p ? S.sog.filter(function (s) { return s.pacchetto_id === p.id && (s.stato === 'prenotato' || s.stato === 'arrivato'); }).length : 0;
    K.sheet('<small class="sp-k">' + (p ? 'Pacchetto' : 'Nuovo pacchetto') + '</small><h3 class="fd sp-h">' + esc(d.nome || 'Pacchetto') + '</h3>' +
      (n ? '<p class="sp-note">Lo usano ' + n + (n === 1 ? ' soggiorno' : ' soggiorni') + ': le modifiche valgono subito anche per loro.</p>' : '') +
      K.fld('Nome', '<input id="kN" maxlength="60" value="' + esc(d.nome || '') + '" placeholder="Es. Mezza pensione">') +
      K.fld('Descrizione', '<input id="kD" maxlength="160" value="' + esc(d.descrizione || '') + '" placeholder="Una riga per l’accoglienza">') +
      '<div class="grid2">' + K.fld('Prezzo a notte', '<input id="kP" inputmode="decimal" value="' + (d.prezzo != null ? String(d.prezzo).replace('.', ',') : '') + '" placeholder="€ (facoltativo)">') +
        '<label class="fld"><span>Colore</span><div class="os-col">' + COLORI.map(function (c) { return '<button type="button" data-co="' + c + '" class="' + (c === d.colore ? 'on' : '') + '" style="background:' + c + '" aria-label="Colore"></button>'; }).join('') + '</div></label></div>' +
      '<h4 class="h3">Servizi inclusi</h4><div id="kV"></div><button type="button" class="btn sm" id="kVA">' + IC.plus + 'Servizio</button>' +
      '<label class="sp-chk"><input type="checkbox" id="kA"' + (d.attivo ? ' checked' : '') + '> Si propone nei soggiorni nuovi</label>' +
      '<div class="row sp-acts"><button class="btn pri" id="kOk">' + (p ? 'Salva' : 'Aggiungi il pacchetto') + '</button>' + (p ? '<button class="btn danger" id="kDel">' + IC.trash + 'Elimina</button>' : '') + '</div>',
    function (sh) {
      var vb = q(sh, '#kV'); vociEd(vb, d.voci);
      q(sh, '#kVA').onclick = function () { d.voci.push({ k: chiave(), tipo: 'altro', nome: '', quando: 'ogni_giorno', qta: 1 }); vociEd(vb, d.voci); var x = qa(vb, '[data-vn]').pop(); if (x) x.focus(); };
      qa(sh, '[data-co]').forEach(function (b) { b.onclick = function () { d.colore = b.dataset.co; qa(sh, '[data-co]').forEach(function (y) { y.classList.toggle('on', y === b); }); }; });
      q(sh, '#kOk').onclick = function () {
        var body = { nome: q(sh, '#kN').value.trim(), descrizione: q(sh, '#kD').value.trim() || null, prezzo: K.num(q(sh, '#kP').value), colore: d.colore || COLORI[0], voci: pulisciVoci(d.voci), attivo: q(sh, '#kA').checked, updated_at: new Date().toISOString() };
        if (!body.nome) { q(sh, '#kN').focus(); return; }
        this.disabled = true;
        var pr = p ? K.rawRest('os_pacchetti?id=eq.' + p.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: body }) : K.rawRest('os_pacchetti', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: Object.assign(body, { owner_id: S.ws, ordine: S.pac.length + 1 }) });
        pr.then(function () { K.closeSheet(); K.toast(p ? 'Pacchetto salvato' + (n ? ' · vale per ' + n + (n === 1 ? ' soggiorno' : ' soggiorni') : '') : body.nome + ' tra i pacchetti'); return K.reload(); }).catch(function (e) { K.fail(e); q(sh, '#kOk').disabled = false; });
      };
      if (q(sh, '#kDel')) q(sh, '#kDel').onclick = function () {
        if (!confirm(n ? 'Lo usano ' + n + ' soggiorni: restano senza pacchetto. Eliminare ' + p.nome + '?' : 'Eliminare ' + p.nome + '?')) return;
        K.rawRest('os_pacchetti?id=eq.' + p.id, { method: 'DELETE' }).then(function () { K.closeSheet(); return K.reload(); }).catch(K.fail);
      };
    }, { tall: true });
  }

  K.badges = function () {
    var g = S.oggi;
    K.badge('oggi', S.sog.filter(function (s) { return s.stato === 'prenotato' && s.arrivo <= g && s.partenza > g; }).length);
    K.badge('camere', S.cam.filter(function (c) { return c.stato === 'da_rifare'; }).length, true);
    K.badge('room', S.ord.filter(function (o) { return ['ricevuto', 'preparazione', 'in_consegna'].indexOf(o.stato) > -1; }).length, true);
  };
  K.start({
    load: load, realtime: ['os_camere', 'os_soggiorni', 'os_ordini', 'os_uso', 'os_addebiti', 'os_pacchetti', 'os_richieste'],
    snapshot: function () { return { cam: S.cam, pac: S.pac, sog: S.sog, uso: S.uso, add: S.add, ord: S.ord, cene: S.cene, carta: S.carta, osp: S.osp, ric: S.ric, imp: S.imp }; },
    restore: function (c) { if (c) { S.cam = c.cam || []; S.pac = c.pac || []; S.sog = c.sog || []; S.uso = c.uso || []; S.add = c.add || []; S.ord = c.ord || []; S.cene = c.cene || []; S.carta = c.carta || []; S.osp = c.osp || []; S.ric = c.ric || []; S.imp = c.imp || {}; } },
    hasData: function () { return S.sog.length || S.cam.length; },
    azioni: { nuovo: { tab: 'oggi', fn: function () { if (canOs()) formSoggiorno(null); } }, ordine: { tab: 'room', fn: function () { ordineSheet(null); } } },
    views: { oggi: viewOggi, camere: viewCamere, room: viewRoom, pacchetti: viewPacchetti }
  });
})();
