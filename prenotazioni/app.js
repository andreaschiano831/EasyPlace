/* ═══════════════════════════════════════════════════════════════════
   SALA PRO — modulo PRENOTAZIONI E OSPITI
   Agenda      due settimane a colpo d'occhio; il giorno diviso in pranzo e cena; «Adesso» (in arrivo e in ritardo)
               con Chiama, WhatsApp e No show; arrivi per fascia di 30′ contro la capienza della cucina;
               conferme di domani con il messaggio pronto; cerca ovunque; prenotazioni da foto o testo (AI)
   Attesa      lista d'attesa e walk-in sui tavoli liberi, con la stima di quando si libera il primo tavolo adatto
   Ospiti      le schede: contatti, allergie, preferenze, etichette, affidabilità, cosa prendono di solito,
               il tavolo preferito, visite e spesa (contate dal Servizio); compleanni in arrivo
   Database: prenotazioni/supabase/schema.sql (pr_stato, pr_arrivo, pr_ospite_storia, pr_cerca).
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var I = function (d, w) { return '<svg viewBox="0 0 24 24" width="' + (w || 22) + '" height="' + (w || 22) + '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
  var K = SPKit({ mod: 'prenotazioni', prefix: 'pr_', cache: true, tabs: ['agenda', 'attesa', 'ospiti'], titles: { agenda: 'Prenotazioni', attesa: 'Attesa e walk-in', ospiti: 'Ospiti' }, tabLbl: { agenda: 'Agenda', attesa: 'Attesa', ospiti: 'Ospiti' },
    icons: { tab_agenda: I('<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/><path d="M8 14h3M8 17h6"/>'), tab_attesa: I('<path d="M7 3h10M7 21h10M8 3c0 4.5 8 5.5 8 9s-8 4.5-8 9M16 3c0 4.5-8 5.5-8 9"/>'), tab_ospiti: I('<circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.5a5 5 0 0 1 5 5.5"/>'),
      cake: I('<path d="M4 20h16v-7H4z"/><path d="M4 15.5c2 1.5 4 1.5 6 0s4-1.5 6 0 3 1.5 4 .5"/><path d="M12 13V9.5"/><path d="M12 7.5c-.9 0-1.4-.7-1.4-1.4 0-.9 1.4-2.6 1.4-2.6s1.4 1.7 1.4 2.6c0 .7-.5 1.4-1.4 1.4z"/>', 16),
      wa: I('<path d="M4 20l1.3-3.9A8 8 0 1 1 8 19z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.6-2-1-1 .8a3.5 3.5 0 0 1-1.7-1.7l.8-1-1-2z"/>', 16),
      camera: I('<path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>', 18), pen: I('<path d="M4 20h4L19 9l-4-4L4 16z"/>', 18),
      spark: I('<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6"/>', 18), tag: I('<path d="M3.5 12.5V4h8.5l8.5 8.5-8 8z"/><circle cx="8" cy="8.5" r="1.4"/>', 16),
      bad: I('<circle cx="12" cy="12" r="8.5"/><path d="M8 8l8 8"/>', 16) } });
  if (K.dead) return;
  var S = K.S, esc = K.esc, IC = K.IC, q = K.q, qa = K.qa;
  S.vista = (function () { try { return localStorage.getItem('pr_vista:' + K.S.ws) || 'lista'; } catch (e) { return 'lista'; } })(); S.fil = '';
  S.giorno = K.day(); S.pren = []; S.ospiti = []; S.tavoli = []; S.zone = []; S.aperti = []; S.lib = []; S.imp = {}; S.oq = ''; S.cq = ''; S.cris = null;
  var STATI = { confermata: 'Confermata', attesa: 'In attesa', arrivata: 'Arrivati', no_show: 'No show', cancellata: 'Cancellata' };
  var CANALI = ['Telefono', 'Sito', 'Email', 'Concierge', 'Walk-in', 'Social'];
  var OCCASIONI = ['Compleanno', 'Anniversario', 'Luna di miele', 'Lavoro', 'Proposta di matrimonio', 'Prima volta'];
  var TAG = ['Abituale', 'Critico / stampa', 'Cliente dell’hotel', 'Bambini', 'Allergia grave', 'Ama la terrazza', 'Tavolo tranquillo', 'Paga sempre lui/lei', 'Arriva sempre tardi'];

  function load() {
    var dal = K.addDays(S.giorno, -1), al = K.addDays(S.giorno, 14);
    return K.rpc('pr_stato', { p_owner: S.ws, p_dal: dal < K.day() ? dal : K.day(), p_al: al > K.addDays(K.day(), 14) ? al : K.addDays(K.day(), 14) }).then(function (d) {
      S.pren = d.prenotazioni || []; S.ospiti = d.ospiti || []; S.tavoli = d.tavoli || []; S.zone = d.zone || []; S.aperti = d.aperti || []; S.lib = d.liberano || []; S.imp = d.impostazioni || {};
    });
  }
  function tav(id) { return S.tavoli.filter(function (t) { return t.id === id; })[0]; }
  function osp(id) { return S.ospiti.filter(function (o) { return o.id === id; })[0]; }
  function hm(o) { return String(o || '').slice(0, 5); }
  function min(o) { var x = hm(o).split(':'); return +x[0] * 60 + (+x[1] || 0); }
  function hhmm(m) { m = ((m % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); }
  function oraNow() { var d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
  function delGiorno(g) { return S.pren.filter(function (p) { return p.giorno === g; }); }
  function pranzo(p) { return hm(p.ora) < '16:00'; }
  function attivi(l) { return l.filter(function (p) { return p.stato === 'confermata' || p.stato === 'arrivata'; }); }
  function coperti(l) { return l.reduce(function (a, p) { return a + (+p.coperti || 0); }, 0); }
  function postiSala() { return S.tavoli.reduce(function (a, t) { return a + (+t.posti || 0); }, 0); }
  function tel(p) { var t = String(p.telefono || '').replace(/[^\d+]/g, '').replace(/^\+/, ''); if (t.length === 10 && t[0] === '3') t = '39' + t; return t; }
  function wa(p, testo) { var t = tel(p); return t ? 'https://wa.me/' + t + '?text=' + encodeURIComponent(testo) : ''; }
  // v3: i messaggi pronti si possono riscrivere (Impostazioni › Messaggi pronti); {nome} {giorno} {ora} {coperti} {locale}
  var MSG = {
    conferma: ['Conferma', 'Buongiorno {nome}, confermiamo la sua prenotazione da {locale} per {giorno} alle {ora}, {coperti}. A presto!'],
    promemoria: ['Promemoria del giorno prima', 'Buongiorno {nome}, le ricordiamo la prenotazione da {locale} {giorno} alle {ora} per {coperti}. Ci conferma con un messaggio? Grazie e a presto!'],
    aspettiamo: ['In ritardo', 'Buonasera {nome}, la aspettiamo da {locale} per la prenotazione delle {ora}. Tutto bene? Ci faccia sapere se è in arrivo, così le teniamo il tavolo.'],
    posto: ['Si è liberato un posto', 'Buone notizie {nome}: si è liberato un posto da {locale} {giorno} alle {ora}. Ve lo teniamo?'],
    grazie: ['Grazie della visita', 'Buongiorno {nome}, grazie di essere stati nostri ospiti ieri sera da {locale}. È stato un piacere: speriamo di rivedervi presto!'],
    auguri: ['Auguri di compleanno', 'Buongiorno {nome}, da tutti noi di {locale} tanti auguri di buon compleanno! Se le fa piacere festeggiarlo da noi, le teniamo il tavolo più bello.'],
    ritorno: ['Ci manchi', 'Buongiorno {nome}, è un po’ che non la vediamo da {locale}: abbiamo una carta nuova e ci farebbe piacere averla di nuovo a tavola. Le teniamo un tavolo?']
  };
  function msg(k, p) {
    var t = (S.imp.messaggi && S.imp.messaggi[k]) || MSG[k][1], g = p.giorno;
    var gg = !g ? '' : g === K.day() ? 'oggi' : g === K.addDays(K.day(), 1) ? 'domani' : K.dayLong(g);
    return t.replace(/\{nome\}/g, p.nome || '').replace(/\{locale\}/g, S.kname || '').replace(/\{giorno\}/g, gg).replace(/\{ora\}/g, p.ora ? hm(p.ora) : '').replace(/\{coperti\}/g, p.coperti ? p.coperti + (+p.coperti === 1 ? ' persona' : ' persone') : '');
  }
  function conferma(p) { return msg('conferma', p); }
  function promemoria(p) { return msg('promemoria', p); }
  function aspettiamo(p) { return msg('aspettiamo', p); }
  // durata prevista: quella scritta, o 2 ore (2h30 da 5 persone, 3 ore per gruppi ed eventi)
  function durata(p) { return +p.durata || (p.tipo === 'evento' || +p.coperti > 8 ? 180 : +p.coperti > 4 ? 150 : +S.imp.durata || 120); }
  // capienza della cucina: quanti coperti possono arrivare nella stessa mezz'ora
  function capienza() { return +S.imp.capienza || Math.max(12, Math.round((postiSala() || 48) / 3)); }

  // tavoli già presi da altre prenotazioni che si sovrappongono (con la loro durata) nello stesso giorno
  function occupati(giorno, ora, tranne, dur) {
    var me = min(ora), fine = me + (dur || 120);
    return delGiorno(giorno).filter(function (p) { if (p.id === tranne || !p.tavolo_id || (p.stato !== 'confermata' && p.stato !== 'arrivata')) return false; var a = min(p.ora), b = a + durata(p); return a < fine && me < b; }).map(function (p) { return p.tavolo_id; });
  }
  // il tavolo giusto: libero per tutta la durata, il più piccolo che basta; oggi, a breve, non uno ancora occupato
  function consigliato(d, tranne) {
    if (!S.tavoli.length) return null;
    var occ = occupati(d.giorno, d.ora, tranne, durata(d)), oggi = d.giorno === K.day(), tra = min(d.ora) - oraNow();
    var lib = function (t) { if (!oggi || S.aperti.indexOf(t.id) < 0) return true; var l = S.lib.filter(function (x) { return x.tavolo_id === t.id; })[0]; return tra > 0 && l && l.minuti + 10 <= tra; };
    var l = S.tavoli.filter(function (t) { return occ.indexOf(t.id) < 0 && +t.posti >= +d.coperti && lib(t); }).sort(function (a, b) { return (a.posti - d.coperti) - (b.posti - d.coperti) || String(a.num).localeCompare(String(b.num), 'it', { numeric: true }); });
    return l[0] || null;
  }
  // gli arrivi del giorno per fasce di 30 minuti
  function fasce(g, tranne) {
    var m = {}; attivi(delGiorno(g)).forEach(function (p) { if (p.id === tranne) return; var k = Math.floor(min(p.ora) / 30) * 30; m[k] = m[k] || { cop: 0, n: 0 }; m[k].cop += +p.coperti; m[k].n++; });
    return m;
  }
  function compleanno(o, g) {
    if (!o || !o.compleanno) return false;
    var c = o.compleanno.split('-'), d = g.split('-'), a = new Date(+d[0], +c[1] - 1, +c[2]), b = new Date(+d[0], +d[1] - 1, +d[2]);
    var diff = Math.round((a - b) / 864e5); if (diff < -180) diff += 365; if (diff > 180) diff -= 365;
    return Math.abs(diff) <= 3;
  }

  /* ══════════════ AGENDA ══════════════ */
  function viewAgenda(el) {
    var l = delGiorno(S.giorno), oggi = S.giorno === K.day();
    var html = '<div class="pr-top"><div class="srch pr-srch">' + IC.search + '<input id="cQ" placeholder="Cerca nome o telefono" aria-label="Cerca nome o telefono, anche nei giorni passati" value="' + esc(S.cq) + '" autocomplete="off" inputmode="search"></div>' +
      '<label class="chip pr-cal" title="Scegli il giorno">' + IC.cal + '<input type="date" id="gSel" value="' + S.giorno + '"></label></div>';
    if (S.cq.trim().length >= 2) { el.innerHTML = html + risultati(); bindTop(el); bindCards(el); return; }
    html += settimana();
    var cP = coperti(attivi(l.filter(pranzo))), cC = coperti(attivi(l.filter(function (p) { return !pranzo(p); }))), posti = postiSala();
    var vip = attivi(l).filter(function (p) { return p.tipo === 'vip'; }).length, al = attivi(l).filter(function (p) { return (p.allergie || []).length; }).length;
    html += '<section class="sp-hero pr-hero"><div class="sp-hero-t"><small>' + esc(K.dayLong(S.giorno)) + '</small><h2 class="fd">' + (cP + cC ? (cP + cC) + ' coperti prenotati' : 'Nessuna prenotazione') + '</h2>' +
      '<p>' + (posti ? 'Sala da ' + posti + ' posti' + (cC && posti ? ' · cena al ' + Math.round(cC / posti * 100) + '%' : '') : 'Disegna la sala nel Servizio per assegnare i tavoli') + '</p></div>' +
      '<div class="sp-kpi"><div><b>' + cP + '</b><span>a pranzo</span></div><div><b>' + cC + '</b><span>a cena</span></div><div><b>' + vip + ' · ' + al + '</b><span>VIP · con allergie</span></div></div></section>';
    html += '<div class="pr-acts"><button class="btn pri" id="nuova">' + IC.plus + 'Nuova prenotazione</button><button class="btn" id="imp" title="Da foto o testo">' + IC.camera + 'Da foto o testo</button><button class="btn icb" id="altro" aria-label="Foglio della serata, messaggi pronti, impostazioni">⋯</button></div>';
    if (oggi) html += grazieBox();
    if (oggi) html += adesso();
    html += confermeBox();
    html += piano(S.giorno);
    var st = senzaTavolo(S.giorno);
    if (l.some(function (p) { return p.stato !== 'attesa'; })) html += '<div class="pr-vbar">' + K.seg('vis', S.vista, [['lista', 'Lista'], ['tl', 'Tavoli e ore']]) + (st.length && S.tavoli.length ? '<button class="btn sm" id="assT">' + IC.spark + 'Assegna ' + st.length + (st.length === 1 ? ' tavolo' : ' tavoli') + '</button>' : '') + '</div>';
    if (S.vista === 'tl') html += timeline(S.giorno);
    else html += filtriHTML(l);
    if (S.vista !== 'tl') [['pranzo', 'Pranzo', l.filter(pranzo)], ['cena', 'Cena', l.filter(function (p) { return !pranzo(p); })]].forEach(function (g) {
      var v = g[2].filter(function (p) { return p.stato !== 'attesa' && filtra(p, S.fil); });
      if (!v.length) return;
      html += '<h3 class="h3">' + g[1] + '<small>' + coperti(attivi(v)) + ' coperti</small></h3><div class="pr-list">' + v.map(card).join('') + '</div>';
    });
    if (S.fil && S.vista !== 'tl' && !l.some(function (p) { return p.stato !== 'attesa' && filtra(p, S.fil); }) && l.some(function (p) { return p.stato !== 'attesa'; })) html += '<p class="hint c">Nessuna prenotazione con questo filtro.</p>';
    if (!l.filter(function (p) { return p.stato !== 'attesa'; }).length) html += K.empty(IC.cal, 'Agenda libera', oggi ? 'Nessuna prenotazione per oggi. Aggiungi la prima, importale da una foto o, dalla home › Locale, carica la sala demo.' : 'Nessuna prenotazione per questo giorno.');
    el.innerHTML = html;
    bindTop(el);
    qa(el, '[data-g]').forEach(function (b) { b.onclick = function () { S.giorno = b.dataset.g; K.view(); }; });
    q(el, '#nuova').onclick = function () { prenSheet(null); };
    q(el, '#imp').onclick = importa;
    q(el, '#altro').onclick = function () { strumenti(S.giorno); };
    if (q(el, '#vis')) K.bindSeg(el, 'vis', function (v) { S.vista = v; try { localStorage.setItem('pr_vista:' + S.ws, v); } catch (e) {} K.view(); });
    if (q(el, '#assT')) q(el, '#assT').onclick = function () { assegnaTutti(S.giorno); };
    qa(el, '[data-fil]').forEach(function (b) { b.onclick = function () { S.fil = S.fil === b.dataset.fil ? '' : b.dataset.fil; K.view(); }; });
    bindTimeline(el);
    bindGrazie(el);
    if (q(el, '#capE')) q(el, '#capE').onclick = capSheet;
    if (q(el, '#confB')) q(el, '#confB').onclick = function () { confermeSheet(this.dataset.g); };
    bindCards(el);
    var w = q(el, '.pr-week .on'); if (w && w.scrollIntoView) try { w.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e) {}
  }
  function bindTop(el) {
    var c = q(el, '#cQ'), t = null;
    c.oninput = function () { var v = this.value, p = this.selectionStart; S.cq = v; clearTimeout(t); if (v.trim().length < 2) { S.cris = null; K.view(); refocus(p); return; } t = setTimeout(function () { cerca(v).then(function () { K.view(); refocus(p); }); }, 280); };
    function refocus(p) { var x = K.$('cQ'); if (x) { x.focus(); try { x.setSelectionRange(p, p); } catch (e) {} } }
    q(el, '#gSel').onchange = function () { if (this.value) { S.giorno = this.value; S.cq = ''; load().then(K.view); } };
  }
  // 8) cerca ovunque: prima nelle prenotazioni caricate, poi nel database (anche il passato)
  function cerca(v) {
    return K.rpc('pr_cerca', { p_owner: S.ws, p_q: v.trim() }).then(function (r) { if (S.cq === v) S.cris = r || []; }).catch(function () { var n = v.trim().toLowerCase(); S.cris = S.pren.filter(function (p) { return (p.nome + ' ' + (p.telefono || '')).toLowerCase().indexOf(n) > -1; }); });
  }
  function risultati() {
    var r = S.cris; if (!r) return '<div class="boot sm"><span class="spin"></span></div>';
    if (!r.length) return K.empty(IC.search, 'Nessuna prenotazione', 'Niente con «' + esc(S.cq) + '». Prova con il cognome o con le ultime cifre del telefono.');
    r.forEach(function (p) { if (!S.pren.some(function (x) { return x.id === p.id; })) S.pren.push(p); });
    var by = {}; r.forEach(function (p) { (by[p.giorno] = by[p.giorno] || []).push(p); });
    return Object.keys(by).sort(function (a, b) { var t = K.day(); return (a < t) - (b < t) || (a < t ? (a < b ? 1 : -1) : (a < b ? -1 : 1)); }).map(function (g) {
      return '<h3 class="h3">' + esc(g === K.day() ? 'Oggi' : K.dayLong(g)) + '<small>' + by[g].length + '</small></h3><div class="pr-list">' + by[g].map(card).join('') + '</div>';
    }).join('');
  }
  // 9) due settimane a colpo d'occhio: barre di pranzo e cena
  function settimana() {
    var giorni = []; for (var i = -1; i < 14; i++) giorni.push(K.addDays(K.day(), i));
    var max = Math.max(postiSala() || 1, 1);
    return '<div class="pr-week" role="tablist">' + giorni.map(function (g) {
      var l = attivi(delGiorno(g)), p = coperti(l.filter(pranzo)), c = coperti(l.filter(function (x) { return !pranzo(x); }));
      var dd = g.split('-'), dt = new Date(+dd[0], +dd[1] - 1, +dd[2]), wd = dt.toLocaleDateString('it-IT', { weekday: 'short' }).replace('.', '');
      return '<button type="button" class="pr-wd' + (g === S.giorno ? ' on' : '') + (dt.getDay() === 0 || dt.getDay() === 6 ? ' we' : '') + '" data-g="' + g + '" role="tab" aria-selected="' + (g === S.giorno) + '">' +
        '<small>' + (g === K.day() ? 'oggi' : esc(wd)) + '</small><b>' + dt.getDate() + '</b>' +
        '<span class="pr-bars" aria-hidden="true"><i style="height:' + Math.min(100, Math.round(p / max * 100)) + '%"></i><i style="height:' + Math.min(100, Math.round(c / max * 100)) + '%"></i></span>' +
        '<em>' + (p + c || '') + '</em></button>';
    }).join('') + '</div>';
  }
  // 3) adesso: chi arriva nella prossima mezz'ora e chi è in ritardo
  function adesso() {
    var now = oraNow(), l = delGiorno(K.day()).filter(function (p) { return p.stato === 'confermata'; }).map(function (p) { return { p: p, d: min(p.ora) - now }; })
      .filter(function (x) { return x.d <= 30 && x.d >= -90; }).sort(function (a, b) { return a.d - b.d; });
    if (!l.length) return '';
    return '<section class="pr-now"><h3 class="h3">' + IC.clock + 'Adesso<small>' + l.length + '</small></h3>' + l.map(function (x) {
      var p = x.p, t = tav(p.tavolo_id), tardi = x.d < -10;
      return '<div class="pr-nw' + (tardi ? ' late' : '') + '"><div class="pr-nt0"><b>' + esc(p.nome) + (p.tipo === 'vip' ? ' <span class="pr-tag vip">VIP</span>' : '') + '</b><small>' + hm(p.ora) + ' · ' + p.coperti + (p.coperti === 1 ? ' persona' : ' persone') + (t ? ' · tavolo ' + esc(t.num) : '') + ' · ' +
        (tardi ? '<span class="bad">in ritardo di ' + (-x.d) + '′</span>' : x.d > 0 ? 'tra ' + x.d + '′' : 'adesso') + '</small></div><div class="pr-nb">' +
        (p.telefono ? '<a class="icb" href="tel:' + esc(p.telefono) + '" aria-label="Chiama ' + esc(p.nome) + '">' + IC.phone + '</a>' + (tardi ? '<a class="icb" href="' + esc(wa(p, aspettiamo(p))) + '" target="_blank" rel="noopener" aria-label="WhatsApp">' + IC.wa + '</a>' : '') : '') +
        (tardi && x.d < -20 ? '<button class="btn sm" data-ns="' + p.id + '">No show</button>' : '') + '<button class="btn sm pri" data-arr="' + p.id + '">Arrivati</button></div></div>';
    }).join('') + '</section>';
  }
  // 4) conferme: le prenotazioni di domani ancora da confermare dal cliente
  function confermeBox() {
    var g = S.giorno === K.day() ? K.addDays(K.day(), 1) : S.giorno;
    if (g < K.day()) return '';
    var l = delGiorno(g).filter(function (p) { return p.stato === 'confermata' && !p.confermata_il && p.canale !== 'Walk-in'; });
    if (!l.length) return '';
    return '<button type="button" class="pr-conf" id="confB" data-g="' + g + '">' + IC.wa + '<span><b>' + l.length + (l.length === 1 ? ' prenotazione da confermare' : ' prenotazioni da confermare') + '</b><small>' + (g === K.addDays(K.day(), 1) ? 'domani' : esc(K.dayLong(g))) + ' · ' + (function (n) { return n ? n + ' con il telefono: messaggio pronto' : 'segna chi ha confermato'; })(l.filter(function (p) { return p.telefono; }).length) + '</small></span>' + IC.chev + '</button>';
  }
  // 1) arrivi per fascia contro la capienza della cucina
  function piano(g) {
    var f = fasce(g), ks = Object.keys(f).map(Number).sort(function (a, b) { return a - b; }); if (!ks.length) return '';
    var cap = capienza(), max = Math.max(cap, Math.max.apply(null, ks.map(function (k) { return f[k].cop; })));
    var picchi = ks.filter(function (k) { return f[k].cop > cap; });
    return '<section class="pr-piano"><div class="pr-ph"><h3 class="h3">Arrivi</h3><button type="button" class="pill" id="capE" aria-label="Capienza della cucina: ' + cap + ' coperti ogni mezz’ora">' + IC.edit + 'cucina ' + cap + ' ogni 30′</button></div>' +
      '<div class="pr-pb">' + ks.map(function (k) { var x = f[k], h = Math.round(x.cop / max * 100); return '<div class="pr-pc' + (x.cop > cap ? ' over' : x.cop > cap * .8 ? ' near' : '') + '" title="' + x.n + (x.n === 1 ? ' tavolo' : ' tavoli') + '"><em>' + x.cop + '</em><span class="b"><i style="height:' + Math.max(6, h) + '%"></i><s style="bottom:' + Math.round(cap / max * 100) + '%"></s></span><small>' + hhmm(k) + '</small></div>'; }).join('') + '</div>' +
      (picchi.length ? '<p class="pr-warn">' + IC.warn + ' Troppi arrivi insieme alle ' + picchi.map(hhmm).join(', ') + ': prova a spostare qualcuno di un quarto d’ora.</p>' : '') + '</section>';
  }
  function capSheet() {
    var can = K.can('admin');
    K.sheet('<small class="sp-k">Impostazioni dell’agenda</small><h3 class="fd sp-h">Ritmo della cucina</h3><p class="hint">Quanti coperti possono arrivare nella stessa mezz’ora senza mettere in difficoltà la cucina. Serve a vedere i picchi e a proporre l’orario giusto.</p>' +
      '<label class="fld"><span>Coperti ogni 30 minuti</span>' + K.stepper('cCap', capienza(), 2, 200) + '</label>' +
      '<label class="fld"><span>Durata normale di un tavolo</span></label>' + K.seg('cDur', String(+S.imp.durata || 120), [['90', '1h30'], ['120', '2 ore'], ['150', '2h30'], ['180', '3 ore']]) +
      '<p class="hint">Gruppi da 5 a 8: 2h30; oltre 8 ed eventi: 3 ore. Si può cambiare su ogni prenotazione.</p>' +
      (can ? '<div class="row sp-acts"><button class="btn pri" id="cOk">Salva</button></div>' : '<p class="hint c">Lo cambiano maître e admin.</p>'),
    function (sh) {
      var dur = String(+S.imp.durata || 120);
      K.bindStepper(sh, 'cCap'); K.bindSeg(sh, 'cDur', function (v) { dur = v; });
      if (q(sh, '#cOk')) q(sh, '#cOk').onclick = function () {
        var st = Object.assign({}, S.imp, { capienza: K.stpVal(sh, 'cCap'), durata: +dur });
        K.rest('sala_moduli?on_conflict=owner_id,module_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: { owner_id: S.ws, module_id: 'prenotazioni', settings: st, updated_at: new Date().toISOString() } })
          .then(function () { S.imp = st; K.closeSheet(); K.view(); K.toast('Salvato'); }).catch(K.fail);
      };
    });
  }
  function confermeSheet(g) {
    var l = delGiorno(g).filter(function (p) { return p.stato === 'confermata' && p.canale !== 'Walk-in'; }).sort(function (a, b) { return a.ora < b.ora ? -1 : 1; });
    K.sheet('<small class="sp-k">Conferme · ' + esc(K.dayLong(g)) + '</small><h3 class="fd sp-h">Chi ha confermato?</h3><p class="hint">Manda il promemoria su WhatsApp; quando rispondono tocca «Confermato». Chi non risponde lo vedi subito.</p>' +
      '<div class="pr-cl">' + l.map(function (p) {
        return '<div class="pr-cr' + (p.confermata_il ? ' ok' : '') + '"><div><b>' + hm(p.ora) + ' · ' + esc(p.nome) + '</b><small>' + p.coperti + ' persone' + (p.telefono ? ' · ' + esc(p.telefono) : ' · senza telefono') + '</small></div>' +
          (p.confermata_il ? '<span class="pr-ok">' + IC.check + 'Confermato</span>' : (p.telefono ? '<a class="btn sm" href="' + esc(wa(p, promemoria(p))) + '" target="_blank" rel="noopener">' + IC.wa + 'Ricorda</a>' : '') + '<button class="btn sm pri" data-cf="' + p.id + '">Confermato</button>') + '</div>';
      }).join('') + '</div>',
    function (sh) {
      qa(sh, '[data-cf]').forEach(function (b) { b.onclick = function () {
        var p = S.pren.filter(function (x) { return x.id === b.dataset.cf; })[0], now = new Date().toISOString(); b.disabled = true;
        K.patch('pr_prenotazioni', p.id, { confermata_il: now }).then(function () { p.confermata_il = now; K.vib(8); var r = b.closest('.pr-cr'); r.classList.add('ok'); r.lastElementChild.outerHTML = '<span class="pr-ok">' + IC.check + 'Confermato</span>'; qa(r, 'a.btn').forEach(function (a) { a.remove(); }); K.view(); }).catch(function (e) { b.disabled = false; K.fail(e); });
      }; });
    }, { tall: l.length > 5 });
  }
  function card(p) {
    var t = tav(p.tavolo_id), o = osp(p.ospite_id), al = (p.allergie || []).length, tags = o && o.tag && o.tag.length ? o.tag : [];
    var act = p.stato === 'confermata' && p.giorno === K.day() ? '<button class="btn sm pri" data-arr="' + p.id + '">Arrivati</button>' : '';
    var badge = (compleanno(o, p.giorno) ? '<span class="pr-tag cake">' + IC.cake + 'Compleanno</span>' : '') + (p.occasione ? '<span class="pr-tag occ">' + esc(p.occasione) + '</span>' : '') + (p.confermata_il ? '<span class="pr-tag ok">' + IC.check + 'confermata</span>' : '') + (o && +o.no_show && p.stato === 'confermata' ? '<span class="pr-tag ns">' + IC.warn + o.no_show + ' no show</span>' : '');
    return '<div class="pr-card s-' + p.stato + (p.tipo === 'vip' ? ' vip' : '') + '" data-p="' + p.id + '">' +
      '<div class="pr-ora"><b>' + hm(p.ora) + '</b><small>' + p.coperti + ' ' + IC.user + '</small></div>' +
      '<div class="pr-ci"><b>' + esc(p.nome) + (p.tipo === 'vip' ? ' <span class="pr-tag vip">' + IC.star + 'VIP</span>' : p.tipo === 'evento' ? ' <span class="pr-tag">Evento</span>' : '') + '</b>' +
      '<small>' + (t ? 'Tavolo ' + esc(t.num) : '<span class="amb">tavolo da assegnare</span>') + (o && o.visite ? ' · ' + o.visite + (o.visite === 1 ? ' visita' : ' visite') : o ? ' · prima volta' : '') + (S.cq ? ' · ' + esc(STATI[p.stato]) : '') + '</small>' +
      (badge ? '<span class="pr-badges">' + badge + '</span>' : '') +
      (al ? '<small class="bad">' + IC.warn + ' ' + esc(p.allergie.join(', ')) + '</small>' : '') + (p.note ? '<small class="pr-nt">' + esc(p.note) + '</small>' : '') +
      (tags.length ? '<small class="pr-tg">' + IC.tag + esc(tags.join(' · ')) + '</small>' : '') + '</div>' +
      (p.stato !== 'confermata' ? '<span class="pr-st">' + STATI[p.stato] + '</span>' : act) + '</div>';
  }
  function bindCards(el) {
    qa(el, '[data-p]').forEach(function (c) { c.onclick = function (e) { if (e.target.closest('button,a')) return; prenSheet(S.pren.filter(function (p) { return p.id === c.dataset.p; })[0]); }; });
    qa(el, '[data-arr]').forEach(function (b) { b.onclick = function () { arrivo(S.pren.filter(function (p) { return p.id === b.dataset.arr; })[0]); }; });
    qa(el, '[data-ns]').forEach(function (b) { b.onclick = function () { var p = S.pren.filter(function (x) { return x.id === b.dataset.ns; })[0]; if (!confirm(p.nome + ' non è arrivato: segnare «no show»?')) return; K.patch('pr_prenotazioni', p.id, { stato: 'no_show' }).then(function () { p.stato = 'no_show'; K.view(); K.toast('Segnato no show'); return K.reload(); }).catch(K.fail); }; });
  }
  // arrivo: se il tavolo è assegnato e libero si apre subito, altrimenti si sceglie tra i liberi (prima quelli giusti)
  function arrivo(p) {
    if (p.tavolo_id && S.aperti.indexOf(p.tavolo_id) < 0) return apri(p, null);
    var liberi = S.tavoli.filter(function (t) { return S.aperti.indexOf(t.id) < 0; }).sort(function (a, b) { return (a.posti < p.coperti) - (b.posti < p.coperti) || Math.abs(a.posti - p.coperti) - Math.abs(b.posti - p.coperti); });
    K.sheet('<small class="sp-k">Arrivati · ' + p.coperti + ' coperti</small><h3 class="fd sp-h">' + esc(p.nome) + '</h3>' +
      (p.tavolo_id ? '<div class="notice">Il tavolo ' + esc((tav(p.tavolo_id) || {}).num) + ' è ancora occupato: scegline un altro.</div>' : '<p class="hint">Scegli il tavolo: si apre nel Servizio con coperti, nome e allergie.</p>') +
      (liberi.length ? S.zone.map(function (z) {
        var l = liberi.filter(function (t) { return t.zona_id === z.id; }); if (!l.length) return '';
        return '<h4 class="h3">' + esc(z.nome) + '</h4><div class="pills">' + l.map(function (t) { return '<button type="button" class="pill' + (t.posti >= p.coperti && t.posti - p.coperti <= 2 ? ' on' : '') + '" data-t="' + t.id + '">' + esc(t.num) + ' <small>' + t.posti + 'p' + prenotatoTra(t) + '</small></button>'; }).join('') + '</div>';
      }).join('') : '<p class="hint">Nessun tavolo libero in questo momento.</p>'),
    function (sh) { qa(sh, '[data-t]').forEach(function (b) { b.onclick = function () { apri(p, b.dataset.t); }; }); });
  }
  // un tavolo libero ora ma prenotato a breve: lo si vede prima di darlo a qualcuno
  function prossimaSu(t) {
    var now = oraNow();
    return delGiorno(K.day()).filter(function (p) { return p.tavolo_id === t.id && p.stato === 'confermata' && min(p.ora) >= now - 15; }).sort(function (a, b) { return a.ora < b.ora ? -1 : 1; })[0] || null;
  }
  function prenotatoTra(t) { var p = prossimaSu(t); return p ? ' · ' + hm(p.ora) : ''; }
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
    var tocco = !!(p && p.tavolo_id) || !!d.tavolo_id, durTocco = !!(p && p.durata);
    var ore = ['12:00', '12:30', '13:00', '13:30', '14:00', '19:00', '19:30', '20:00', '20:30', '21:00', '21:30', '22:00'];
    K.sheet('<small class="sp-k">' + (p ? STATI[p.stato] + (p.confermata_il ? ' · confermata dal cliente' : '') : 'Nuova prenotazione') + '</small><h3 class="fd sp-h">' + (p ? esc(p.nome) : 'Chi viene a cena?') + '</h3>' +
      '<div class="pr-who">' + K.fld('Nome', '<input id="pN" maxlength="80" value="' + esc(d.nome) + '" autocomplete="off" placeholder="Cognome o nome e cognome">') + '<div id="pSug" class="pr-sug"></div></div>' +
      '<div class="grid2">' + K.fld('Telefono', '<input id="pT" type="tel" maxlength="30" value="' + esc(d.telefono || '') + '">') + '<label class="fld"><span>Coperti</span>' + K.stepper('pC', d.coperti, 1, 200) + '</label></div>' +
      '<div class="grid2">' + K.fld('Giorno', '<input id="pG" type="date" value="' + d.giorno + '">') + K.fld('Ora', '<input id="pO" type="time" step="900" value="' + d.ora + '">') + '</div>' +
      '<div class="pills pr-ore" id="pOre"></div><p class="hint pr-oh" id="pOh"></p>' +
      '<label class="fld"><span>Tavolo</span></label><div id="pTav"></div>' +
      '<label class="fld"><span>Quanto restano</span></label><div id="pDur"></div>' +
      '<label class="fld"><span>Tipo</span></label>' + K.seg('pY', d.tipo, [['standard', 'Normale'], ['vip', 'VIP'], ['evento', 'Evento']]) +
      '<label class="fld"><span>Allergie e intolleranze</span></label>' + K.allergPills(d.allergie) +
      '<div class="grid2">' + K.fld('Occasione', '<input id="pOc" list="pOcL" maxlength="60" value="' + esc(d.occasione || '') + '"><datalist id="pOcL">' + OCCASIONI.map(function (x) { return '<option value="' + x + '">'; }).join('') + '</datalist>') +
      K.fld('Canale', '<select id="pCa">' + CANALI.map(function (c) { return '<option' + (c === d.canale ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select>') + '</div>' +
      K.fld('Note', '<input id="pNo" maxlength="200" value="' + esc(d.note || '') + '" placeholder="Seggiolone, tavolo vicino alla vetrata, torta portata da loro…">') +
      (!p ? '<label class="sp-chk"><input type="checkbox" id="pW"' + (d.stato === 'attesa' ? ' checked' : '') + '> In lista d’attesa (nessun posto confermato)</label>' : '') +
      '<div class="row sp-acts"><button class="btn pri" id="pOk">' + (p ? 'Salva' : 'Prenota') + '</button></div>' +
      (p ? '<div class="sp-menu pr-more">' +
        (p.stato === 'confermata' && p.giorno === K.day() ? '<button type="button" id="mArr">' + IC.table + '<span><b>Arrivati</b><small>apre il tavolo nel Servizio</small></span></button>' : '') +
        (p.stato === 'confermata' && !p.confermata_il && p.giorno >= K.day() ? '<button type="button" id="mCf">' + IC.check + '<span><b>Il cliente ha confermato</b><small>resta segnato in agenda</small></span></button>' : '') +
        (p.telefono ? '<a href="' + esc(wa(p, p.giorno > K.day() ? promemoria(p) : conferma(p))) + '" target="_blank" rel="noopener" id="mWa">' + IC.wa + '<span><b>' + (p.giorno > K.day() ? 'Promemoria su WhatsApp' : 'Conferma su WhatsApp') + '</b><small>messaggio pronto da mandare</small></span></a><a href="tel:' + esc(p.telefono) + '">' + IC.phone + '<span><b>Chiama</b><small>' + esc(p.telefono) + '</small></span></a>' : '') +
        (p.ospite_id ? '<button type="button" id="mOs">' + IC.user + '<span><b>Scheda ospite</b><small>storia, cosa prende di solito, affidabilità</small></span></button>' : '') +
        (p.stato === 'attesa' ? '<button type="button" id="mConf">' + IC.check + '<span><b>Conferma il posto</b><small>passa in agenda</small></span></button>' : '') +
        (p.stato === 'confermata' ? '<button type="button" id="mNs">' + IC.warn + '<span><b>Non si sono presentati</b><small>segna «no show»</small></span></button>' : '') +
        (p.stato !== 'cancellata' && p.stato !== 'arrivata' ? '<button type="button" id="mDel" class="bad">' + IC.trash + '<span><b>Cancella la prenotazione</b><small>resta nello storico</small></span></button>' : '') +
        (p.stato === 'cancellata' || p.stato === 'no_show' ? '<button type="button" id="mRip">' + IC.sync + '<span><b>Ripristina</b><small>torna confermata</small></span></button>' : '') +
      '</div>' : ''),
    function (sh) {
      K.bindStepper(sh, 'pC', function (v) { d.coperti = v; agg(); });
      K.bindSeg(sh, 'pY', function (v) { d.tipo = v; agg(); });
      K.bindAllerg(sh, d.allergie);
      q(sh, '#pO').onchange = function () { d.ora = this.value; agg(); };
      q(sh, '#pG').onchange = function () { d.giorno = this.value; agg(); };
      // il nome richiama la scheda ospite: telefono, allergie e VIP si compilano da soli
      q(sh, '#pN').oninput = function () {
        var n = this.value.trim().toLowerCase(), box = q(sh, '#pSug');
        if (n.length < 2) { box.innerHTML = ''; return; }
        var l = S.ospiti.filter(function (o) { return o.nome.toLowerCase().indexOf(n) > -1 || (o.telefono || '').replace(/\s/g, '').indexOf(n.replace(/\s/g, '')) > -1; }).slice(0, 4);
        box.innerHTML = l.map(function (o) { return '<button type="button" data-os="' + o.id + '">' + (o.vip ? IC.star : IC.user) + '<span><b>' + esc(o.nome) + '</b><small>' + (o.visite ? o.visite + ' visite' : 'nuovo') + (o.allergie && o.allergie.length ? ' · ' + esc(o.allergie.join(', ')) : '') + (o.tag && o.tag.length ? ' · ' + esc(o.tag.join(', ')) : '') + '</small></span></button>'; }).join('');
        qa(box, '[data-os]').forEach(function (b) { b.onclick = function () {
          var o = osp(b.dataset.os); d.ospite_id = o.id; q(sh, '#pN').value = o.nome; q(sh, '#pT').value = o.telefono || '';
          (o.allergie || []).forEach(function (a) { if (d.allergie.indexOf(a) < 0) { d.allergie.push(a); var x = q(sh, '[data-al="' + a + '"]'); if (x) { x.classList.add('on', 'warn'); } } });
          if (o.vip) { d.tipo = 'vip'; qa(sh, '#pY button').forEach(function (y) { y.classList.toggle('on', y.dataset.v === 'vip'); }); }
          if (o.preferenze && !q(sh, '#pNo').value) q(sh, '#pNo').value = o.preferenze;
          box.innerHTML = '<p class="hint">' + IC.check + ' Scheda di ' + esc(o.nome) + ' collegata</p>' + (+o.no_show ? '<p class="pr-warn">' + IC.warn + ' ' + o.no_show + (o.no_show == 1 ? ' no show' : ' no show') + ' in passato: chiedi conferma il giorno prima' + (+o.no_show >= 2 ? ' (o una carta a garanzia)' : '') + '.</p>' : '');
        }; });
      };
      // 2) disponibilità mentre prenoti: le ore con il carico, il tavolo consigliato, la durata
      function oreLoad() {
        var f = fasce(d.giorno, p && p.id), cap = capienza(), box = q(sh, '#pOre');
        box.innerHTML = ore.map(function (o) {
          var k = Math.floor(min(o) / 30) * 30, c = f[k] ? f[k].cop : 0, piena = c + +d.coperti > cap;
          return '<button type="button" class="pill' + (o === d.ora ? ' on' : '') + (piena ? ' pr-full' : c ? ' pr-some' : '') + '" data-o="' + o + '">' + o + (c ? '<small>' + c + '</small>' : '') + '</button>';
        }).join('');
        qa(box, '[data-o]').forEach(function (b) { b.onclick = function () { q(sh, '#pO').value = b.dataset.o; d.ora = b.dataset.o; agg(); }; });
        var k0 = Math.floor(min(d.ora) / 30) * 30, c0 = f[k0] ? f[k0].cop : 0, oh = q(sh, '#pOh');
        if (c0 + +d.coperti > cap) {
          var alt = [k0 - 30, k0 + 30, k0 - 15, k0 + 15, k0 + 45].filter(function (k) { var kk = Math.floor(k / 30) * 30; return (f[kk] ? f[kk].cop : 0) + +d.coperti <= cap; })[0];
          oh.innerHTML = IC.warn + ' Alle ' + hm(d.ora) + ' arrivano già ' + c0 + ' coperti (cucina: ' + cap + ' ogni 30′)' + (alt != null ? '. Meglio le <button type="button" class="lnk" data-o2="' + hhmm(alt) + '">' + hhmm(alt) + '</button>' : '') + '.';
          var b2 = q(oh, '[data-o2]'); if (b2) b2.onclick = function () { q(sh, '#pO').value = b2.dataset.o2; d.ora = b2.dataset.o2; agg(); };
        } else oh.textContent = c0 ? 'Alle ' + hm(d.ora) + ' arrivano già ' + c0 + ' coperti: va bene.' : '';
      }
      function tavoli() {
        var occ = occupati(d.giorno, d.ora, p && p.id, durata(d)), box = q(sh, '#pTav'), cons = consigliato(d, p && p.id);
        if (!tocco && !p && cons) d.tavolo_id = cons.id;
        if (!S.tavoli.length) { box.innerHTML = '<p class="hint">Nessun tavolo: disegnali nel Servizio.</p>'; return; }
        box.innerHTML = (cons ? '<p class="hint pr-cons">' + IC.spark + ' Consigliato: <b>' + esc(cons.num) + '</b>, ' + cons.posti + ' posti, libero dalle ' + hm(d.ora) + ' alle ' + hhmm(min(d.ora) + durata(d)) + (d.tavolo_id !== cons.id ? ' · <button type="button" class="lnk" data-tv="' + cons.id + '">usalo</button>' : '') + '</p>' : '<p class="hint pr-cons bad">Nessun tavolo adatto libero per tutta la durata: lascialo «Dopo» o scegline uno più piccolo da unire.</p>') +
          '<div class="pills pr-tav"><button type="button" class="pill' + (!d.tavolo_id ? ' on' : '') + '" data-tv="">Dopo</button>' + S.tavoli.slice().sort(function (a, b) { return (a.posti < d.coperti) - (b.posti < d.coperti) || a.posti - b.posti; }).map(function (t) {
          var busy = occ.indexOf(t.id) > -1, small = t.posti < d.coperti;
          return '<button type="button" class="pill' + (d.tavolo_id === t.id ? ' on' : '') + (busy ? ' pr-busy' : '') + (small ? ' pr-small' : '') + (cons && cons.id === t.id ? ' pr-best' : '') + '" data-tv="' + t.id + '"' + (busy && d.tavolo_id !== t.id ? ' disabled' : '') + '>' + esc(t.num) + ' <small>' + t.posti + 'p' + (busy ? ' · preso' : '') + '</small></button>';
        }).join('') + '</div>';
        qa(box, '[data-tv]').forEach(function (b) { b.onclick = function () { tocco = true; d.tavolo_id = b.dataset.tv || null; tavoli(); }; });
      }
      function durate() {
        var box = q(sh, '#pDur'), cur = String(durata(d));
        box.innerHTML = K.seg('pDu', cur, [['90', '1h30'], ['120', '2 ore'], ['150', '2h30'], ['180', '3 ore'], ['240', '4 ore']]);
        K.bindSeg(box, 'pDu', function (v) { durTocco = true; d.durata = +v; tavoli(); });
      }
      function agg() { if (!durTocco) d.durata = null; oreLoad(); tavoli(); durate(); }
      agg();
      q(sh, '#pOk').onclick = function () {
        var body = { nome: q(sh, '#pN').value.trim(), telefono: q(sh, '#pT').value.trim() || null, coperti: K.stpVal(sh, 'pC'), giorno: q(sh, '#pG').value, ora: q(sh, '#pO').value || '20:00',
          tipo: d.tipo, allergie: d.allergie, occasione: q(sh, '#pOc').value.trim() || null, canale: q(sh, '#pCa').value, note: q(sh, '#pNo').value.trim() || null, tavolo_id: d.tavolo_id || null, durata: durTocco ? d.durata : null };
        if (!body.nome) { q(sh, '#pN').focus(); return; }
        if (!p) { body.stato = q(sh, '#pW').checked ? 'attesa' : 'confermata'; body.id = K.uuid(); body.owner_id = S.ws; if (body.stato === 'attesa') body.tavolo_id = null; }
        this.disabled = true;
        ospite(body, d.ospite_id).then(function (oid) {
          body.ospite_id = oid;
          return p ? K.patch('pr_prenotazioni', p.id, body) : K.post('pr_prenotazioni', body);
        }).then(function () {
          if (!p) { S.pren.push(body); S.giorno = body.giorno; } else Object.assign(p, body);
          K.closeSheet(); K.view();
          var link = wa(body, conferma(body));
          K.toast(p ? 'Prenotazione aggiornata' : body.nome + ' · ' + body.coperti + ' coperti alle ' + body.ora + (body.tavolo_id && tav(body.tavolo_id) ? ' · tavolo ' + tav(body.tavolo_id).num : ''), false, !p && link && body.stato === 'confermata' ? { label: 'Conferma su WhatsApp', fn: function () { window.open(link, '_blank'); } } : null);
          return K.reload();
        }).catch(function (e) { K.fail(e); var b = q(sh, '#pOk'); if (b) b.disabled = false; });
      };
      function stato(st, msg) { return function () { K.patch('pr_prenotazioni', p.id, { stato: st }).then(function () { p.stato = st; K.closeSheet(); K.view(); K.toast(msg); return K.reload(); }).catch(K.fail); }; }
      if (q(sh, '#mArr')) q(sh, '#mArr').onclick = function () { arrivo(p); };
      if (q(sh, '#mCf')) q(sh, '#mCf').onclick = function () { var now = new Date().toISOString(); K.patch('pr_prenotazioni', p.id, { confermata_il: now }).then(function () { p.confermata_il = now; K.closeSheet(); K.view(); K.toast('Segnata come confermata dal cliente'); }).catch(K.fail); };
      if (q(sh, '#mOs')) q(sh, '#mOs').onclick = function () { ospiteSheet(osp(p.ospite_id)); };
      if (q(sh, '#mConf')) q(sh, '#mConf').onclick = stato('confermata', 'Posto confermato');
      if (q(sh, '#mNs')) q(sh, '#mNs').onclick = stato('no_show', 'Segnato no show');
      if (q(sh, '#mRip')) q(sh, '#mRip').onclick = stato('confermata', 'Prenotazione ripristinata');
      if (q(sh, '#mDel')) q(sh, '#mDel').onclick = function () {
        if (!confirm('Cancellare la prenotazione di ' + p.nome + '?')) return;
        K.patch('pr_prenotazioni', p.id, { stato: 'cancellata' }).then(function () { p.stato = 'cancellata'; K.closeSheet(); K.view(); postoLibero(p); return K.reload(); }).catch(K.fail);
      };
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

  /* ── 10) prenotazioni da foto o testo: agenda di carta, WhatsApp, email → l'AI legge → controlli → in agenda ── */
  function importa() {
    K.sheet('<small class="sp-k">Prenotazioni da foto o testo</small><h3 class="fd sp-h">Da dove le prendo?</h3>' +
      '<p class="hint">Una foto della pagina dell’agenda di carta, la schermata di un messaggio, o il testo incollato da WhatsApp o da un’email. Le leggo, tu controlli, poi vanno in agenda con la scheda ospite.</p>' +
      '<div class="pr-impb"><button class="btn pri" id="iF">' + IC.camera + 'Foto</button><input type="file" id="iFile" accept="image/*" multiple hidden></div>' +
      '<textarea id="iT" rows="6" class="pr-ta" placeholder="Oppure incolla qui: «Rossi sabato ore 21 in 4, 333 1234567, una celiaca» …"></textarea>' +
      '<div class="row sp-acts"><button class="btn" id="iGo">' + IC.spark + 'Leggi il testo</button></div>',
    function (sh) {
      var f = q(sh, '#iFile');
      q(sh, '#iF').onclick = function () { f.value = ''; f.click(); };
      f.onchange = function () { var l = Array.prototype.slice.call(f.files || [], 0, 6); if (l.length) leggi(l, q(sh, '#iT').value.trim()); };
      q(sh, '#iGo').onclick = function () { var t = q(sh, '#iT').value.trim(); if (t.length < 3) { q(sh, '#iT').focus(); return; } leggi([], t); };
    });
  }
  function leggi(files, testo) {
    var w = K.sheet('<small class="sp-k">Prenotazioni da foto o testo</small><h3 class="fd sp-h">Leggo…</h3><div class="sp-rc-wait"><span class="spin"></span><p>' + (files.length ? 'Leggo ' + (files.length === 1 ? 'la foto' : 'le ' + files.length + ' foto') + ', anche la scrittura a mano' : 'Capisco il testo') + '</p></div>');
    Promise.all(files.map(function (x) { return K.riduci(x); })).then(function (imgs) {
      var oggi = new Date();
      return K.ai({ mode: 'prenotazioni', images: imgs, text: testo, giorno: K.day(), giornoNome: oggi.toLocaleDateString('it-IT', { weekday: 'long' }), nomi: { ospiti: S.ospiti.map(function (o) { return o.nome; }) } });
    }).then(function (j) { if (!K.$('sheet')) return; revisione(j.prenotazioni || [], j.ocr || testo); })
      .catch(function (e) { if (K.$('sheet') !== w) return; q(w, '.sh-body').innerHTML = '<small class="sp-k">Prenotazioni da foto o testo</small><h3 class="fd sp-h">Non ci sono riuscito</h3><div class="notice bad">' + esc(e.message || String(e)) + '</div><p class="hint">Puoi sempre inserirle a mano con «Nuova prenotazione».</p>'; });
  }
  function revisione(raw, ocr) {
    var AL = ['glutine', 'crostacei', 'uova', 'pesce', 'arachidi', 'soia', 'latte', 'frutta a guscio', 'sedano', 'senape', 'sesamo', 'solfiti', 'lupini', 'molluschi'];
    var R = raw.filter(function (x) { return x && x.nome; }).map(function (x) {
      var g = /^\d{4}-\d{2}-\d{2}$/.test(x.giorno || '') ? x.giorno : K.day(), o = String(x.ora || '').slice(0, 5);
      var dup = S.pren.some(function (p) { return p.giorno === g && p.nome.toLowerCase() === String(x.nome).toLowerCase() && p.stato !== 'cancellata'; });
      return { nome: x.nome, giorno: g, ora: /^\d{2}:\d{2}$/.test(o) ? o : '20:00', coperti: Math.max(1, +x.coperti || 2), telefono: x.telefono || '', allergie: (x.allergie || []).filter(function (a) { return AL.indexOf(a) > -1; }), occasione: x.occasione || '', note: x.note || '', on: !dup, dup: dup };
    });
    function paint(sh) {
      q(sh, '.sh-body').innerHTML = '<small class="sp-k">Prenotazioni da foto o testo</small><h3 class="fd sp-h">' + (R.length ? R.length + (R.length === 1 ? ' prenotazione trovata' : ' prenotazioni trovate') : 'Nessuna prenotazione trovata') + '</h3>' +
        (R.length ? '<p class="hint">Controlla giorno, ora e persone; togli la spunta a quelle da non inserire.</p>' : '<p class="hint">Prova con una foto più vicina o incolla il testo.</p>') +
        R.map(function (x, i) {
          return '<div class="sp-rc-r pr-ir' + (x.dup ? ' dup' : '') + '"><input type="checkbox" data-k="' + i + '.on"' + (x.on ? ' checked' : '') + ' aria-label="Inserisci"><div class="pr-ig">' +
            '<input data-k="' + i + '.nome" value="' + esc(x.nome) + '" aria-label="Nome"><input type="date" data-k="' + i + '.giorno" value="' + x.giorno + '" aria-label="Giorno"><input type="time" data-k="' + i + '.ora" value="' + x.ora + '" aria-label="Ora"><input inputmode="numeric" data-k="' + i + '.coperti" value="' + x.coperti + '" aria-label="Persone">' +
            '<input data-k="' + i + '.telefono" value="' + esc(x.telefono) + '" placeholder="Telefono" aria-label="Telefono"><input data-k="' + i + '.note" value="' + esc([x.occasione, x.note].filter(Boolean).join(' · ')) + '" placeholder="Note" aria-label="Note">' +
            '</div>' + (x.allergie.length ? '<small class="bad">' + IC.warn + esc(x.allergie.join(', ')) + '</small>' : '') + (x.dup ? '<small class="amb">già in agenda</small>' : '') + '</div>';
        }).join('') + (ocr ? '<details class="sp-rc-ocr"><summary>Testo letto</summary><pre>' + esc(ocr) + '</pre></details>' : '');
      var f = q(sh, '.sh-foot'); f.hidden = !R.length;
      f.innerHTML = '<div class="sp-ft"><button class="btn" id="iNo">Lascia stare</button><button class="btn pri" id="iOk">' + IC.check + 'Metti in agenda</button></div>';
      q(f, '#iNo').onclick = function () { K.closeSheet(); };
      q(f, '#iOk').onclick = function () { salva(this); };
    }
    function salva(b) {
      var l = R.filter(function (x) { return x.on && String(x.nome).trim(); }); if (!l.length) { K.toast('Nessuna spuntata', true); return; }
      b.disabled = true;
      var chain = Promise.resolve(), n = 0;
      l.forEach(function (x) {
        chain = chain.then(function () {
          var body = { id: K.uuid(), owner_id: S.ws, nome: String(x.nome).trim(), telefono: String(x.telefono || '').trim() || null, coperti: Math.max(1, Math.round(+x.coperti || 2)), giorno: x.giorno, ora: x.ora || '20:00', tipo: 'standard', allergie: x.allergie, canale: 'Telefono', note: String(x.note || '').trim() || null, stato: 'confermata', tavolo_id: null };
          var c = consigliato(body); if (c) body.tavolo_id = c.id;
          return ospite(body, null).then(function (oid) { body.ospite_id = oid; return K.post('pr_prenotazioni', body); }).then(function () { S.pren.push(body); n++; });
        });
      });
      chain.then(function () { K.closeSheet(); K.view(); K.toast(n + (n === 1 ? ' prenotazione aggiunta' : ' prenotazioni aggiunte') + ', con il tavolo consigliato'); return K.reload(); }).catch(function (e) { K.fail(e); b.disabled = false; });
    }
    K.closeSheet(true);
    K.sheet('', function (sh) {
      paint(sh);
      sh.addEventListener('change', function (e) { var k = e.target && e.target.dataset && e.target.dataset.k; if (!k) return; var p = k.split('.'); R[+p[0]][p[1]] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; });
    }, { tall: true });
  }

  /* ══════════════ ATTESA E WALK-IN ══════════════ */
  // 5) quando si libera il primo tavolo adatto (stima dal Servizio: conto chiesto, uscite che mancano)
  function stimaAttesa(cop) {
    var l = S.lib.map(function (x) { var t = tav(x.tavolo_id); return t && +t.posti >= cop ? { t: t, m: +x.minuti, st: x.stato } : null; }).filter(Boolean).sort(function (a, b) { return a.m - b.m; });
    return l[0] || null;
  }
  function liberiPer(cop) {
    return S.tavoli.filter(function (t) { return S.aperti.indexOf(t.id) < 0; }).map(function (t) { var pr = prossimaSu(t), tra = pr ? min(pr.ora) - oraNow() : null; return { t: t, pr: pr, tra: tra }; })
      .sort(function (a, b) { return (a.t.posti < cop) - (b.t.posti < cop) || ((a.tra != null && a.tra < 120) - (b.tra != null && b.tra < 120)) || a.t.posti - b.t.posti; });
  }
  function viewAttesa(el) {
    var att = S.pren.filter(function (p) { return p.stato === 'attesa' && p.giorno >= K.day(); });
    var liberi = S.tavoli.filter(function (t) { return S.aperti.indexOf(t.id) < 0; }), st = stimaAttesa(2);
    var html = '<div class="pr-walk"><div><b>Senza prenotazione?</b><small>' + liberi.length + ' tavoli liberi adesso · ' + liberi.reduce(function (a, t) { return a + t.posti; }, 0) + ' posti' + (st ? ' · il prossimo si libera tra ~' + st.m + '′' : '') + '</small></div><button class="btn pri" id="walk">' + IC.plus + 'Walk-in</button></div>';
    html += '<h3 class="h3">Lista d’attesa<small>' + att.length + '</small></h3>' + (att.length ? '<div class="pr-list">' + att.map(function (p) {
      var s2 = stimaAttesa(p.coperti);
      return '<div class="pr-card s-attesa" data-p="' + p.id + '"><div class="pr-ora"><b>' + hm(p.ora) + '</b><small>' + p.coperti + ' ' + IC.user + '</small></div><div class="pr-ci"><b>' + esc(p.nome) + '</b><small>' + (p.giorno === K.day() ? 'oggi' : esc(K.dayShort(p.giorno))) + (p.telefono ? ' · ' + esc(p.telefono) : '') + (p.giorno === K.day() && s2 ? ' · tavolo tra ~' + s2.m + '′' : '') + '</small>' + (p.note ? '<small class="pr-nt">' + esc(p.note) + '</small>' : '') + '</div>' +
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
        var link = wa(p, msg('posto', p));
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
      '<label class="fld"><span>Tavolo libero</span></label><div id="wT"></div><div id="wS"></div>',
    function (sh) {
      function paint() {
        var l = liberiPer(d.coperti), adatti = l.filter(function (x) { return x.t.posti >= d.coperti; });
        q(sh, '#wT').innerHTML = l.length ? '<div class="pills">' + l.map(function (x) { var t = x.t, presto = x.tra != null && x.tra < 120; return '<button type="button" class="pill' + (t.posti < d.coperti ? ' pr-small' : '') + (presto ? ' pr-soon' : '') + '" data-t="' + t.id + '">' + esc(t.num) + ' <small>' + t.posti + 'p' + (presto ? ' · prenotato ' + hm(x.pr.ora) : '') + '</small></button>'; }).join('') + '</div>' : '<p class="hint">Nessun tavolo libero.</p>';
        var st = stimaAttesa(d.coperti);
        q(sh, '#wS').innerHTML = !adatti.length ? '<div class="pr-stima">' + IC.clock + '<span><b>' + (st ? 'Il primo tavolo da ' + d.coperti + ' si libera tra circa ' + st.m + '′' : 'Nessun tavolo da ' + d.coperti + ' in vista') + '</b><small>' + (st ? 'tavolo ' + esc(st.t.num) + (st.st === 'conto' ? ', al conto' : '') : 'mettili in lista d’attesa') + '</small></span></div><button class="btn wide" id="wA">' + IC.plus + 'Metti in lista d’attesa' + (st ? ' (~' + st.m + '′)' : '') + '</button>' :
          (l.some(function (x) { return x.tra != null && x.tra < 120 && x.t.posti >= d.coperti; }) ? '<p class="hint">' + IC.warn + ' I tavoli con l’orario sono prenotati più tardi: dalli solo se fanno in tempo.</p>' : '');
        qa(sh, '[data-t]').forEach(function (b) { b.onclick = function () {
          var p = { id: K.uuid(), owner_id: S.ws, giorno: K.day(), ora: ora, coperti: K.stpVal(sh, 'wC'), nome: q(sh, '#wN').value.trim() || 'Walk-in', canale: 'Walk-in', stato: 'confermata', tavolo_id: b.dataset.t, allergie: [] };
          K.post('pr_prenotazioni', p).then(function () { S.pren.push(p); apri(p, b.dataset.t); }).catch(K.fail);
        }; });
        if (q(sh, '#wA')) q(sh, '#wA').onclick = function () {
          var st2 = stimaAttesa(d.coperti), p = { id: K.uuid(), owner_id: S.ws, giorno: K.day(), ora: hhmm(oraNow() + (st2 ? st2.m : 20)), coperti: K.stpVal(sh, 'wC'), nome: q(sh, '#wN').value.trim() || 'Walk-in', canale: 'Walk-in', stato: 'attesa', allergie: [], note: st2 ? 'attesa stimata ' + st2.m + '′' : null };
          K.post('pr_prenotazioni', p).then(function () { S.pren.push(p); K.closeSheet(); K.go('attesa'); K.toast(p.nome + ' in lista d’attesa'); return K.reload(); }).catch(K.fail);
        };
      }
      K.bindStepper(sh, 'wC', function (v) { d.coperti = v; paint(); }); paint();
    });
  }

  /* ══════════════ OSPITI ══════════════ */
  function viewOspiti(el) {
    S.oseg = S.oseg || '';
    var n = S.oq.toLowerCase();
    var seg = S.oseg || '';
    var l = S.ospiti.filter(function (o) { return (!n || (o.nome + ' ' + (o.telefono || '') + ' ' + (o.email || '') + ' ' + (o.tag || []).join(' ')).toLowerCase().indexOf(n) > -1) && inSeg(o, seg); })
      .sort(seg === 'top' ? function (a, b) { return b.spesa - a.spesa; } : seg === 'via' ? function (a, b) { return String(a.ultima_visita).localeCompare(String(b.ultima_visita)); } : function (a, b) { return (b.vip - a.vip) || (b.visite - a.visite) || a.nome.localeCompare(b.nome); });
    var html = '<div class="srch">' + IC.search + '<input id="oQ" placeholder="Cerca per nome, telefono o etichetta" value="' + esc(S.oq) + '" autocomplete="off"></div>' +
      '<div class="pr-acts"><button class="btn pri" id="oAdd">' + IC.plus + 'Nuovo ospite</button><button class="btn" id="oMsg">' + IC.wa + 'Messaggi pronti</button></div>' +
      '<div class="chips pr-seg">' + SEG.map(function (x) { var c = S.ospiti.filter(function (o) { return inSeg(o, x[0]); }).length; return c || !x[0] || seg === x[0] ? '<button type="button" class="chip' + (seg === x[0] ? ' on' : '') + '" data-seg="' + x[0] + '" title="' + esc(x[2]) + '">' + x[1] + '<em>' + c + '</em></button>' : ''; }).join('') + '</div>' +
      (seg ? '<p class="hint pr-segh">' + esc(SEG.filter(function (x) { return x[0] === seg; })[0][2]) + '</p>' : '');
    if (!n && !seg) html += doppioniHTML();
    // 7) compleanni dei prossimi 14 giorni: un messaggio di auguri (e magari un invito)
    if (!n && !seg) {
      var oggi = K.day(), cmp = S.ospiti.filter(function (o) { return o.compleanno; }).map(function (o) {
        var c = o.compleanno.split('-'), y = +oggi.slice(0, 4), d = new Date(y, +c[1] - 1, +c[2]), t = new Date(); t.setHours(0, 0, 0, 0); if (d < t) d.setFullYear(y + 1);
        return { o: o, tra: Math.round((d - t) / 864e5), d: d };
      }).filter(function (x) { return x.tra <= 14; }).sort(function (a, b) { return a.tra - b.tra; });
      if (cmp.length) html += '<section class="pr-cmp"><h3 class="h3">' + IC.cake + 'Compleanni in arrivo<small>' + cmp.length + '</small></h3>' + cmp.map(function (x) {
        var msg1 = msg('auguri', x.o);
        return '<div class="pr-cr"><div><b>' + esc(x.o.nome) + '</b><small>' + (x.tra === 0 ? 'oggi' : x.tra === 1 ? 'domani' : x.d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })) + (x.o.visite ? ' · ' + x.o.visite + ' visite' : '') + '</small></div>' + (x.o.telefono ? '<a class="btn sm" href="' + esc(wa(x.o, msg1)) + '" target="_blank" rel="noopener">' + IC.wa + 'Auguri</a>' : '') + '</div>';
      }).join('') + '</section>';
    }
    html += l.length ? '<div class="panel sp-carta">' + l.map(function (o) {
      return '<button type="button" class="sp-ci2" data-o="' + o.id + '"><span class="pr-av">' + esc(o.nome.replace(/^(mr\.?|mrs\.?|famiglia|sig\.?r?a?)\s+/i, '').split(/[\s&]+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase()) + '</span><span class="sp-n"><b>' + esc(o.nome) + (o.vip ? ' <span class="pr-tag vip">' + IC.star + 'VIP</span>' : '') + '</b>' +
        '<small>' + (o.visite ? o.visite + (o.visite === 1 ? ' visita' : ' visite') + ' · ' + K.eur(o.spesa) : 'nessuna visita ancora') + (o.allergie && o.allergie.length ? ' · <span class="bad">' + esc(o.allergie.join(', ')) + '</span>' : '') + (o.tag && o.tag.length ? ' · ' + esc(o.tag.join(', ')) : '') + '</small></span>' + IC.chev + '</button>';
    }).join('') + '</div>' : K.empty(IC.user, 'Nessun ospite', S.oq ? 'Niente con «' + esc(S.oq) + '».' : 'Le schede si creano da sole con le prenotazioni; puoi anche aggiungerle a mano.');
    el.innerHTML = html;
    q(el, '#oQ').oninput = function () { S.oq = this.value; var p = this.selectionStart; K.view(); var x = K.$('oQ'); if (x) { x.focus(); x.setSelectionRange(p, p); } };
    q(el, '#oAdd').onclick = function () { ospiteSheet(null); };
    q(el, '#oMsg').onclick = messaggiSheet;
    qa(el, '[data-seg]').forEach(function (b) { b.onclick = function () { S.oseg = S.oseg === b.dataset.seg ? '' : b.dataset.seg; K.view(); }; });
    qa(el, '[data-unp]').forEach(function (b) { b.onclick = function () { var x = b.dataset.unp.split(','); unisciConferma(osp(x[0]), osp(x[1])); }; });
    qa(el, '[data-ritorno]').forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); }; });
    qa(el, '[data-o]').forEach(function (b) { b.onclick = function () { ospiteSheet(osp(b.dataset.o)); }; });
  }
  // 6) la scheda ospite: affidabilità, cosa prende di solito, il tavolo preferito, etichette
  function ospiteSheet(o) {
    var d = o ? Object.assign({}, o, { allergie: (o.allergie || []).slice(), tag: (o.tag || []).slice() }) : { nome: '', allergie: [], tag: [], vip: false };
    K.sheet('<small class="sp-k">Scheda ospite</small><h3 class="fd sp-h">' + (o ? esc(o.nome) : 'Nuovo ospite') + '</h3>' +
      (o ? '<div class="sp-facts"><span><b>' + o.visite + '</b> visite</span><span><b>' + K.eur(o.spesa) + '</b> spesi</span>' + (o.visite ? '<span>' + K.eur(Math.round(o.spesa / o.visite)) + ' a visita</span>' : '') + (o.ultima_visita ? '<span>ultima ' + esc(K.dayShort(o.ultima_visita)) + '</span>' : '') + '</div><div id="oSt" class="pr-st0"><div class="boot sm"><span class="spin"></span></div></div>' : '') +
      K.fld('Nome', '<input id="oN" maxlength="80" value="' + esc(d.nome) + '">') +
      '<div class="grid2">' + K.fld('Telefono', '<input id="oT" type="tel" value="' + esc(d.telefono || '') + '">') + K.fld('Email', '<input id="oE" type="email" value="' + esc(d.email || '') + '">') + '</div>' +
      '<div class="grid2">' + K.fld('Compleanno', '<input id="oB" type="date" value="' + esc(d.compleanno || '') + '">') + '<label class="sp-chk" style="align-self:end"><input type="checkbox" id="oV"' + (d.vip ? ' checked' : '') + '> VIP</label></div>' +
      '<label class="fld"><span>Etichette</span></label><div class="pills pr-tags">' + TAG.map(function (t) { return '<button type="button" class="pill' + (d.tag.indexOf(t) > -1 ? ' on' : '') + '" data-tg="' + esc(t) + '">' + esc(t) + '</button>'; }).join('') + '</div>' +
      '<label class="fld"><span>Allergie e intolleranze</span></label>' + K.allergPills(d.allergie) +
      K.fld('Preferenze', '<input id="oP" maxlength="200" value="' + esc(d.preferenze || '') + '" placeholder="Tavolo preferito, vini, acqua, cosa non ama…">') +
      K.fld('Note riservate', '<input id="oNo" maxlength="200" value="' + esc(d.note || '') + '">') +
      '<div class="row sp-acts"><button class="btn pri" id="oOk">Salva</button>' + (o ? '<button class="btn" id="oPr">' + IC.cal + (o.visite ? 'Prenota di nuovo' : 'Prenota') + '</button>' : '') + '</div>' +
      (o && o.telefono ? '<div class="pr-msgs"><small>Scrivi su WhatsApp</small>' + ['ritorno', 'grazie', 'auguri'].map(function (k) { return '<a class="pill" target="_blank" rel="noopener" href="' + esc(wa(o, msg(k, o))) + '">' + IC.wa + esc(MSG[k][0]) + '</a>'; }).join('') + '</div>' : '') +
      (o && K.can('lead') ? '<button type="button" class="lnk pr-unl" id="oUn">Questa persona ha due schede? Uniscile</button>' : '') +
      (o ? '<div id="oSto"></div>' : ''),
    function (sh) {
      K.bindAllerg(sh, d.allergie);
      qa(sh, '[data-tg]').forEach(function (b) { b.onclick = function () { var t = b.dataset.tg, i = d.tag.indexOf(t); if (i > -1) d.tag.splice(i, 1); else d.tag.push(t); b.classList.toggle('on', i < 0); }; });
      q(sh, '#oOk').onclick = function () {
        var body = { nome: q(sh, '#oN').value.trim(), telefono: q(sh, '#oT').value.trim() || null, email: q(sh, '#oE').value.trim() || null, compleanno: q(sh, '#oB').value || null, vip: q(sh, '#oV').checked, allergie: d.allergie, tag: d.tag, preferenze: q(sh, '#oP').value.trim() || null, note: q(sh, '#oNo').value.trim() || null };
        if (!body.nome) { q(sh, '#oN').focus(); return; }
        (o ? K.patch('pr_ospiti', o.id, body) : K.post('pr_ospiti', Object.assign({ id: K.uuid(), owner_id: S.ws }, body))).then(function () { if (o) Object.assign(o, body); K.closeSheet(); K.toast('Scheda salvata'); return K.reload(); }).catch(K.fail);
      };
      var sto = null;
      if (q(sh, '#oPr')) q(sh, '#oPr').onclick = function () { prenSheet(null, diNuovo(o, sto)); };
      if (q(sh, '#oUn')) q(sh, '#oUn').onclick = function () { unisciSheet(o); };
      if (o) K.rpc('pr_ospite_storia', { p_ospite: o.id }).then(function (st) { sto = st || {}; storia(sh, sto); }).catch(function () { var b = q(sh, '#oSt'); if (b) b.innerHTML = ''; });
    }, { tall: !!o });
  }
  function storia(sh, st) {
    var b = q(sh, '#oSt'); if (!b) return;
    var ns = +st.no_show || 0, ca = +st.cancellate || 0, ar = +st.arrivate || 0, tot = ns + ca + ar;
    var aff = tot ? Math.round(ar / tot * 100) : null;
    b.innerHTML = '<div class="pr-aff' + (ns >= 2 ? ' bad' : '') + '"><span><b>' + (aff == null ? '—' : aff + '%') + '</b><small>affidabilità</small></span><span><b>' + ar + '</b><small>arrivati</small></span><span><b>' + ns + '</b><small>no show</small></span><span><b>' + ca + '</b><small>cancellate</small></span></div>' +
      (ns >= 2 ? '<p class="pr-warn">' + IC.warn + ' ' + ns + ' no show: chiedi sempre conferma il giorno prima.</p>' : '') +
      ((st.piatti || []).length || (st.bevande || []).length || st.tavolo ? '<div class="pr-usu">' + (st.tavolo ? '<p><small>Tavolo preferito</small><b>' + esc(st.tavolo) + '</b></p>' : '') +
        ((st.piatti || []).length ? '<p><small>Di solito prende</small><span>' + st.piatti.map(function (x) { return '<i>' + esc(x.nome) + (x.qta > 1 ? ' ×' + x.qta : '') + '</i>'; }).join('') + '</span></p>' : '') +
        ((st.bevande || []).length ? '<p><small>Da bere</small><span>' + st.bevande.map(function (x) { return '<i>' + esc(x.nome) + '</i>'; }).join('') + '</span></p>' : '') + '</div>' : '');
    var l = st.prenotazioni || [], box = q(sh, '#oSto');
    if (box && l.length) box.innerHTML = '<h4 class="h3">Prenotazioni<small>' + l.length + '</small></h4><div class="panel sp-carta">' + l.map(function (p) { return '<div class="sp-ci2"><span class="sp-n"><b>' + esc(K.dayLong(p.giorno)) + ' · ' + hm(p.ora) + '</b><small>' + p.coperti + ' coperti · ' + STATI[p.stato] + (p.tavolo ? ' · tavolo ' + esc(p.tavolo) : '') + (p.occasione ? ' · ' + esc(p.occasione) : '') + (p.totale != null ? ' · ' + K.eur(p.totale) : '') + '</small></span></div>'; }).join('') + '</div>';
  }

  /* ══════════════ v3 ══════════════ */
  // 4) filtri rapidi dell'agenda
  var FILTRI = [['', 'Tutte'], ['vip', 'VIP'], ['all', 'Allergie'], ['conf', 'Da confermare'], ['tav', 'Senza tavolo'], ['occ', 'Occasioni'], ['ns', 'Già no show']];
  function filtra(p, f) {
    if (!f) return true;
    var o = osp(p.ospite_id);
    return f === 'vip' ? p.tipo === 'vip' || !!(o && o.vip) : f === 'all' ? !!(p.allergie || []).length : f === 'conf' ? p.stato === 'confermata' && !p.confermata_il && p.giorno >= K.day()
      : f === 'tav' ? p.stato === 'confermata' && !p.tavolo_id : f === 'occ' ? !!(p.occasione || compleanno(o, p.giorno)) : f === 'ns' ? !!(o && +o.no_show) : true;
  }
  function filtriHTML(l) {
    var v = l.filter(function (p) { return p.stato !== 'attesa'; });
    return '<div class="chips pr-fil">' + FILTRI.map(function (f) {
      var n = v.filter(function (p) { return filtra(p, f[0]); }).length;
      return n || !f[0] || S.fil === f[0] ? '<button type="button" class="chip' + (S.fil === f[0] ? ' on' : '') + '" data-fil="' + f[0] + '">' + f[1] + '<em>' + n + '</em></button>' : '';
    }).join('') + '</div>';
  }
  // 2) assegna i tavoli a tutte le prenotazioni che non ce l'hanno: prima i gruppi grandi, sempre il tavolo consigliato
  function senzaTavolo(g) { return delGiorno(g).filter(function (p) { return p.stato === 'confermata' && !p.tavolo_id; }); }
  function assegnaTutti(g) {
    var l = senzaTavolo(g).sort(function (a, b) { return b.coperti - a.coperti || min(a.ora) - min(b.ora); }), fatti = [], no = [];
    l.forEach(function (p) { var t = consigliato(p, p.id); if (t) { p.tavolo_id = t.id; fatti.push(p); } else no.push(p); });
    if (!fatti.length) { K.toast('Nessun tavolo libero adatto' + (no.length ? ' per ' + no.map(function (x) { return x.nome; }).join(', ') : ''), true); return; }
    K.vib && K.vib(10); K.view();
    Promise.all(fatti.map(function (p) { return K.patch('pr_prenotazioni', p.id, { tavolo_id: p.tavolo_id }); })).then(function () {
      K.toast(fatti.map(function (p) { return p.nome.split(' ').slice(-1)[0] + ' ' + tav(p.tavolo_id).num; }).join(' · ') + (no.length ? ' · ' + no.length + ' senza posto' : ''), false, { label: 'Annulla', fn: function () {
        fatti.forEach(function (p) { p.tavolo_id = null; }); K.view();
        Promise.all(fatti.map(function (p) { return K.patch('pr_prenotazioni', p.id, { tavolo_id: null }); })).then(function () { K.toast('Assegnazione annullata'); return K.reload(); }).catch(K.fail);
      } });
      return K.reload();
    }).catch(K.fail);
  }
  // 1) i tavoli e le ore della serata: chi siede dove e fino a quando; un tocco nel vuoto prenota quel tavolo a quell'ora
  function timeline(g) {
    var oggi = g === K.day(), srv = S.tlServ || (oggi && oraNow() < 16 * 60 ? 'pranzo' : 'cena');
    var l = delGiorno(g).filter(function (p) { return (p.stato === 'confermata' || p.stato === 'arrivata') && (srv === 'pranzo' ? pranzo(p) : !pranzo(p)); });
    var a = srv === 'pranzo' ? 12 * 60 : 19 * 60, b = srv === 'pranzo' ? 16 * 60 : 24 * 60;
    l.forEach(function (p) { a = Math.min(a, Math.floor(min(p.ora) / 60) * 60); b = Math.max(b, Math.min(26 * 60, Math.ceil((min(p.ora) + durata(p)) / 60) * 60)); });
    var span = b - a, pc = function (m) { return Math.max(0, Math.min(100, (m - a) / span * 100)).toFixed(2) + '%'; };
    var ore = []; for (var h = a; h <= b; h += 60) ore.push(h);
    var righe = S.zone.map(function (z) { return [z, S.tavoli.filter(function (t) { return t.zona_id === z.id; })]; }).concat([[null, S.tavoli.filter(function (t) { return !S.zone.some(function (z) { return z.id === t.zona_id; }); })]]).filter(function (x) { return x[1].length; });
    var nota = function (p) { return String(p.nome).replace(/^(mr\.?|mrs\.?|famiglia|sig\.?r?a?)\s+/i, '').split(' ').slice(-1)[0]; };
    var html = '<div class="pr-tlh">' + K.seg('tlS', srv, [['pranzo', 'Pranzo'], ['cena', 'Cena']]) + '<small>' + coperti(l) + ' coperti · tocca uno spazio vuoto per prenotare</small></div>' +
      '<div class="pr-tl" style="--n:' + (ore.length - 1) + '"><div class="pr-tlr pr-tlo"><b></b><div class="pr-tll">' + ore.map(function (m) { return '<i style="left:' + pc(m) + '">' + hhmm(m).slice(0, 2) + '</i>'; }).join('') + '</div></div>';
    righe.forEach(function (x) {
      if (x[0] && righe.length > 1) html += '<div class="pr-tlz">' + esc(x[0].nome) + '</div>';
      x[1].slice().sort(function (p1, p2) { return String(p1.num).localeCompare(String(p2.num), 'it', { numeric: true }); }).forEach(function (t) {
        var bars = l.filter(function (p) { return p.tavolo_id === t.id; }).sort(function (p1, p2) { return min(p1.ora) - min(p2.ora); });
        html += '<div class="pr-tlr"><b>' + esc(t.num) + '<small>' + t.posti + '</small></b><div class="pr-tll" data-tv="' + t.id + '">' + ore.slice(1, -1).map(function (m) { return '<u style="left:' + pc(m) + '"></u>'; }).join('') +
          bars.map(function (p, i) {
            var s0 = min(p.ora), e0 = s0 + durata(p), clash = bars.some(function (q2, j) { return j !== i && min(q2.ora) < e0 && s0 < min(q2.ora) + durata(q2); });
            return '<button type="button" class="pr-tlb s-' + p.stato + (p.tipo === 'vip' ? ' vip' : '') + (clash ? ' clash' : '') + (+t.posti < +p.coperti ? ' small' : '') + ((p.allergie || []).length ? ' al' : '') + '" data-tlp="' + p.id + '" style="left:' + pc(s0) + ';width:calc(' + ((e0 - s0) / span * 100).toFixed(2) + '% - 2px)" title="' + esc(hm(p.ora) + ' ' + p.nome + ', ' + p.coperti + ' persone') + '"><b>' + esc(nota(p)) + '</b><small>' + hm(p.ora) + ' · ' + p.coperti + '</small></button>';
          }).join('') + '</div></div>';
      });
    });
    if (oggi && oraNow() > a && oraNow() < b) html += '<span class="pr-tln" style="left:calc(54px + (100% - 54px) * ' + ((oraNow() - a) / span).toFixed(4) + ')"></span>';
    html += '</div>';
    var un = l.filter(function (p) { return !p.tavolo_id; });
    if (un.length) html += '<h3 class="h3">Senza tavolo<small>' + un.length + '</small></h3><div class="pr-list">' + un.map(card).join('') + '</div>';
    if (!S.tavoli.length) html += '<p class="hint">Disegna i tavoli nel Servizio per vederli qui.</p>';
    return html;
  }
  function bindTimeline(el) {
    if (q(el, '#tlS')) K.bindSeg(el, 'tlS', function (v) { S.tlServ = v; K.view(); });
    qa(el, '[data-tlp]').forEach(function (b) { b.onclick = function () { prenSheet(S.pren.filter(function (p) { return p.id === b.dataset.tlp; })[0]); }; });
    qa(el, '.pr-tll[data-tv]').forEach(function (ln) {
      ln.onclick = function (e) {
        if (e.target.closest('[data-tlp]')) return;
        var tl = q(el, '.pr-tl'), lab = tl.querySelectorAll('.pr-tlo i'), a = min(lab[0].textContent + ':00'), b = min(lab[lab.length - 1].textContent + ':00'); if (b <= a) b += 1440;
        var r = ln.getBoundingClientRect(), m = Math.round((a + (e.clientX - r.left) / r.width * (b - a)) / 15) * 15, t = tav(ln.dataset.tv);
        prenSheet(null, { giorno: S.giorno, ora: hhmm(m), tavolo_id: t.id, coperti: Math.min(+t.posti || 2, 2) });
      };
    });
  }
  // 9) grazie della visita: chi è venuto ieri, un messaggio a testa (segnato quando parte)
  function fatti9() { try { return JSON.parse(localStorage.getItem('pr_grazie:' + S.ws) || '{}'); } catch (e) { return {}; } }
  function grazieBox() {
    var ieri = K.addDays(K.day(), -1), f = fatti9(), l = delGiorno(ieri).filter(function (p) { return p.stato === 'arrivata' && tel(p) && !f[p.id]; });
    if (!l.length || f['chiuso:' + ieri]) return '';
    return '<section class="pr-grz"><div class="pr-ph"><h3 class="h3">' + IC.wa + 'Grazie della visita<small>' + l.length + '</small></h3><button type="button" class="lnk" id="grzX">Non ora</button></div><p class="hint">Chi è venuto ieri: un messaggio personale il giorno dopo fa tornare.</p>' +
      l.map(function (p) { var o = osp(p.ospite_id); return '<div class="pr-cr"><div><b>' + esc(p.nome) + '</b><small>' + p.coperti + ' coperti' + (p.occasione ? ' · ' + esc(p.occasione) : '') + (o && o.visite > 1 ? ' · ' + o.visite + ' visite' : o ? ' · prima volta' : '') + '</small></div><a class="btn sm" data-grz="' + p.id + '" target="_blank" rel="noopener" href="' + esc(wa(p, msg('grazie', p))) + '">' + IC.wa + 'Grazie</a></div>'; }).join('') + '</section>';
  }
  function bindGrazie(el) {
    qa(el, '[data-grz]').forEach(function (a) { a.addEventListener('click', function () { var f = fatti9(); f[a.dataset.grz] = 1; try { localStorage.setItem('pr_grazie:' + S.ws, JSON.stringify(f)); } catch (e) {} setTimeout(K.view, 400); }); });
    if (q(el, '#grzX')) q(el, '#grzX').onclick = function () { var f = fatti9(); f['chiuso:' + K.addDays(K.day(), -1)] = 1; try { localStorage.setItem('pr_grazie:' + S.ws, JSON.stringify(f)); } catch (e) {} K.view(); };
  }
  // ⋯ dell'agenda: foglio della serata, messaggi pronti, ritmo della cucina
  function strumenti(g) {
    K.sheet('<small class="sp-k">' + esc(K.dayLong(g)) + '</small><h3 class="fd sp-h">Strumenti dell’agenda</h3><div class="sp-menu">' +
      '<button type="button" id="sFg">' + IC.cal + '<span><b>Foglio della serata</b><small>ora, coperti, tavolo, allergie e note: da stampare o mandare</small></span></button>' +
      '<button type="button" id="sMs">' + IC.wa + '<span><b>Messaggi pronti</b><small>conferma, promemoria, grazie, auguri… con le vostre parole</small></span></button>' +
      '<button type="button" id="sCp">' + IC.edit + '<span><b>Ritmo della cucina e durata dei tavoli</b><small>' + capienza() + ' coperti ogni 30′</small></span></button></div>', function (sh) {
      q(sh, '#sFg').onclick = function () { foglio(g); };
      q(sh, '#sMs').onclick = messaggiSheet;
      q(sh, '#sCp').onclick = capSheet;
    });
  }
  // 3) il foglio della serata: per chi accoglie, per la cucina, per chi non ha l'app
  function foglio(g) {
    var l = attivi(delGiorno(g)).sort(function (a, b) { return min(a.ora) - min(b.ora); });
    var gr = [['Pranzo', l.filter(pranzo)], ['Cena', l.filter(function (p) { return !pranzo(p); })]].filter(function (x) { return x[1].length; });
    function info(p) { var o = osp(p.ospite_id); return [p.tipo === 'vip' || (o && o.vip) ? 'VIP' : '', (p.allergie || []).length ? '⚠ ' + p.allergie.join(', ') : '', p.occasione || '', compleanno(o, g) ? 'compleanno' : '', o ? (o.visite ? (o.visite + 1) + 'ª visita' : 'prima volta') : '', p.note || '', o && o.preferenze && o.preferenze !== p.note ? o.preferenze : ''].filter(Boolean); }
    var tx = (S.kname || '') + ' · PRENOTAZIONI\n' + K.dayLong(g) + '\n' + gr.map(function (x) {
      return '\n' + x[0].toUpperCase() + ' · ' + coperti(x[1]) + ' coperti, ' + x[1].length + ' tavoli\n' + x[1].map(function (p) { var t = tav(p.tavolo_id), i = info(p); return hm(p.ora) + '  ' + p.coperti + 'p  ' + (t ? t.num : '—') + '  ' + p.nome + (i.length ? '\n        ' + i.join(' · ') : ''); }).join('\n');
    }).join('\n');
    var ht = '<div class="fg"><h1>' + esc(S.kname || '') + '</h1><h2>Prenotazioni · ' + esc(K.dayLong(g)) + '</h2>' + gr.map(function (x) {
      return '<h3>' + x[0] + ' · ' + coperti(x[1]) + ' coperti, ' + x[1].length + ' tavoli</h3><table><tr><th>Ora</th><th>Pers.</th><th>Tavolo</th><th>Nome</th><th>Note</th></tr>' + x[1].map(function (p) { var t = tav(p.tavolo_id); return '<tr><td>' + hm(p.ora) + '</td><td>' + p.coperti + '</td><td>' + (t ? esc(t.num) : '—') + '</td><td><b>' + esc(p.nome) + '</b></td><td>' + esc(info(p).join(' · ')) + '</td></tr>'; }).join('') + '</table>';
    }).join('') + '</div>';
    K.sheet('<small class="sp-k">' + esc(K.dayLong(g)) + '</small><h3 class="fd sp-h">Foglio della serata</h3>' + (l.length ? '<pre class="sp-ticket">' + esc(tx) + '</pre><div class="row sp-acts"><button class="btn" id="fSt">Stampa</button><button class="btn pri" id="fSh">' + IC.wa + 'Manda</button></div>' : '<p class="hint">Nessuna prenotazione per questo giorno.</p>'), function (sh) {
      if (q(sh, '#fSt')) q(sh, '#fSt').onclick = function () { K.stampa(ht); };
      if (q(sh, '#fSh')) q(sh, '#fSh').onclick = function () { K.condividi('Prenotazioni ' + K.dayLong(g), tx); };
    });
  }
  // 8) messaggi pronti con le parole della sala
  function messaggiSheet() {
    var can = K.can('admin'), m = Object.assign({}, S.imp.messaggi || {}), es = { nome: 'Laura Conti', giorno: K.addDays(K.day(), 1), ora: '20:30', coperti: 2 };
    K.sheet('<small class="sp-k">Impostazioni</small><h3 class="fd sp-h">Messaggi pronti</h3><p class="hint">Partono da WhatsApp con un tocco. Scrivili come parlate voi; tra graffe le parti che l’app riempie: <b>{nome}</b>, <b>{giorno}</b>, <b>{ora}</b>, <b>{coperti}</b>, <b>{locale}</b>.</p>' +
      Object.keys(MSG).map(function (k) { return '<label class="fld"><span>' + MSG[k][0] + (m[k] ? ' · <button type="button" class="lnk" data-rs="' + k + '">ripristina</button>' : '') + '</span><textarea rows="3" data-mk="' + k + '"' + (can ? '' : ' readonly') + '>' + esc(m[k] || MSG[k][1]) + '</textarea><small class="fh2" data-ex="' + k + '">' + esc(msg(k, es)) + '</small></label>'; }).join('') +
      (can ? '<button class="btn pri wide" id="mOk">Salva i messaggi</button>' : '<p class="hint c">Li cambiano maître e admin.</p>'), function (sh) {
      qa(sh, '[data-mk]').forEach(function (t) { t.oninput = function () { var k = t.dataset.mk, old = S.imp.messaggi; S.imp.messaggi = Object.assign({}, old || {}); S.imp.messaggi[k] = t.value; q(sh, '[data-ex="' + k + '"]').textContent = msg(k, es); S.imp.messaggi = old; }; });
      qa(sh, '[data-rs]').forEach(function (b) { b.onclick = function (e) { e.preventDefault(); var t = q(sh, '[data-mk="' + b.dataset.rs + '"]'); t.value = MSG[b.dataset.rs][1]; t.oninput(); }; });
      if (q(sh, '#mOk')) q(sh, '#mOk').onclick = function () {
        var nuovi = {}; qa(sh, '[data-mk]').forEach(function (t) { var v = t.value.trim(); if (v && v !== MSG[t.dataset.mk][1]) nuovi[t.dataset.mk] = v.slice(0, 600); });
        var st = Object.assign({}, S.imp, { messaggi: nuovi });
        K.rest('sala_moduli?on_conflict=owner_id,module_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: { owner_id: S.ws, module_id: 'prenotazioni', settings: st, updated_at: new Date().toISOString() } })
          .then(function () { S.imp = st; K.closeSheet(); K.toast('Messaggi salvati per tutta la sala'); }).catch(K.fail);
      };
    }, { tall: true });
  }
  // 10) cancellata una prenotazione: c'è qualcuno in lista d'attesa per quel giorno? gli si dà il posto
  function postoLibero(p) {
    var w = S.pren.filter(function (x) { return x.stato === 'attesa' && x.giorno === p.giorno && +x.coperti <= +p.coperti + 1 && (pranzo(x) === pranzo(p)); }).sort(function (a, b) { return Math.abs(min(a.ora) - min(p.ora)) - Math.abs(min(b.ora) - min(p.ora)); })[0];
    if (!w) { K.toast('Prenotazione cancellata'); return; }
    K.toast('Cancellata · in attesa c’è ' + w.nome + ' (' + w.coperti + ')', false, { label: 'Dai il posto', fn: function () {
      var body = { stato: 'confermata', tavolo_id: p.tavolo_id || null };
      K.patch('pr_prenotazioni', w.id, body).then(function () {
        Object.assign(w, body); K.view();
        var link = wa(w, msg('posto', w));
        K.toast('Posto dato a ' + w.nome, false, link ? { label: 'Avvisa su WhatsApp', fn: function () { window.open(link, '_blank'); } } : null);
        return K.reload();
      }).catch(K.fail);
    } });
  }
  // prenota di nuovo: stesse persone, il loro tavolo e la loro ora di sempre
  function diNuovo(o, st) {
    var pre = { nome: o.nome, telefono: o.telefono, ospite_id: o.id, allergie: (o.allergie || []).slice(), tipo: o.vip ? 'vip' : 'standard', note: o.preferenze || '' };
    var l = ((st && st.prenotazioni) || []).filter(function (p) { return p.stato === 'arrivata' || p.stato === 'confermata'; });
    if (l.length) {
      pre.coperti = l[0].coperti;
      var ore = {}; l.forEach(function (p) { var h = hm(p.ora); ore[h] = (ore[h] || 0) + 1; });
      var oh = Object.keys(ore).sort(function (a, b) { return ore[b] - ore[a]; })[0]; if (oh) pre.ora = oh;
    }
    var t = st && st.tavolo && S.tavoli.filter(function (x) { return x.num === st.tavolo; })[0];
    if (t && +t.posti >= +(pre.coperti || 2)) pre.tavolo_id = t.id;
    return pre;
  }
  // 7) gruppi di ospiti
  var SEG = [['', 'Tutti', ''], ['vip', 'VIP', 'Gli ospiti segnati VIP.'], ['abit', 'Abituali', 'Tre visite o più.'], ['via', 'Da riconquistare', 'Venivano spesso (2 visite o più) e non tornano da oltre 3 mesi: un messaggio «ci manchi» dalla scheda.'], ['nuovi', 'Nuovi', 'Una visita sola, nell’ultimo mese: il momento di farli tornare.'], ['top', 'Spendono di più', 'Il quarto degli ospiti che ha speso di più, in ordine.'], ['al', 'Con allergie', 'Allergie e intolleranze registrate.']];
  function inSeg(o, k) {
    if (!k) return true;
    var g = o.ultima_visita ? Math.round((new Date(K.day()) - new Date(o.ultima_visita)) / 864e5) : null;
    if (k === 'top') { var sp = S.ospiti.filter(function (x) { return +x.spesa > 0; }).map(function (x) { return +x.spesa; }).sort(function (a, b) { return b - a; }); return +o.spesa > 0 && sp.length > 0 && +o.spesa >= sp[Math.max(0, Math.ceil(sp.length / 4) - 1)]; }
    return k === 'vip' ? !!o.vip : k === 'abit' ? +o.visite >= 3 : k === 'via' ? +o.visite >= 2 && g != null && g > 90 : k === 'nuovi' ? +o.visite === 1 && g != null && g <= 31 : k === 'al' ? !!(o.allergie || []).length : true;
  }
  // 6) doppioni: stesso telefono o stesso nome (anche con nome e cognome invertiti)
  function chiaveNome(n) { return String(n || '').toLowerCase().replace(/^(mr\.?|mrs\.?|famiglia|sig\.?r?a?|dott\.?(ssa)?)\s+/, '').replace(/[^a-zà-ÿ\s]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' '); }
  function doppioni() {
    var out = [], visti = {};
    S.ospiti.forEach(function (a, i) {
      S.ospiti.slice(i + 1).forEach(function (b) {
        var ta = String(a.telefono || '').replace(/\D/g, '').slice(-9), tb = String(b.telefono || '').replace(/\D/g, '').slice(-9);
        var stesso = (ta.length >= 8 && ta === tb) || (chiaveNome(a.nome).length > 3 && chiaveNome(a.nome) === chiaveNome(b.nome)) || (a.email && b.email && a.email.toLowerCase() === b.email.toLowerCase());
        if (stesso && !visti[a.id + b.id] && !(S.noDup || {})[a.id + b.id]) { visti[a.id + b.id] = 1; out.push(+a.visite >= +b.visite ? [a, b] : [b, a]); }
      });
    });
    return out;
  }
  function doppioniHTML() {
    if (!K.can('lead')) return '';
    var d = doppioni(); if (!d.length) return '';
    return '<section class="pr-dup"><h3 class="h3">' + IC.user + 'Forse la stessa persona<small>' + d.length + '</small></h3>' + d.slice(0, 6).map(function (x) {
      return '<div class="pr-cr"><div><b>' + esc(x[0].nome) + ' · ' + esc(x[1].nome) + '</b><small>' + [x[0].telefono || x[1].telefono || '', (+x[0].visite + +x[1].visite) + ' visite in tutto'].filter(Boolean).map(esc).join(' · ') + '</small></div><button class="btn sm" data-unp="' + x[0].id + ',' + x[1].id + '">Unisci</button></div>';
    }).join('') + '</section>';
  }
  function unisciSheet(o) {
    K.sheet('<small class="sp-k">' + esc(o.nome) + '</small><h3 class="fd sp-h">Unisci con un’altra scheda</h3><div class="srch">' + IC.search + '<input id="uQ" placeholder="Cerca l’altra scheda" autocomplete="off"></div><div id="uL" class="panel sp-carta"></div>', function (sh) {
      function l() {
        var n = q(sh, '#uQ').value.trim().toLowerCase();
        var x = S.ospiti.filter(function (y) { return y.id !== o.id && (!n || (y.nome + ' ' + (y.telefono || '')).toLowerCase().indexOf(n) > -1); }).slice(0, 12);
        q(sh, '#uL').innerHTML = x.map(function (y) { return '<button type="button" class="sp-ci2" data-u="' + y.id + '"><span class="sp-n"><b>' + esc(y.nome) + '</b><small>' + (y.visite || 0) + ' visite' + (y.telefono ? ' · ' + esc(y.telefono) : '') + '</small></span></button>'; }).join('') || '<p class="hint c">Nessuna scheda.</p>';
        qa(sh, '[data-u]').forEach(function (b) { b.onclick = function () { var y = osp(b.dataset.u); unisciConferma(+o.visite >= +y.visite ? o : y, +o.visite >= +y.visite ? y : o); }; });
      }
      q(sh, '#uQ').oninput = l; l();
    });
  }
  function unisciConferma(a, b) {
    if (!a || !b) return;
    K.sheet('<small class="sp-k">Unisci le schede</small><h3 class="fd sp-h">Quale resta?</h3><p class="hint">Prenotazioni, soggiorni, visite e spesa passano a quella che resta; allergie, etichette e contatti si sommano. L’altra si cancella.</p>' +
      '<div class="sp-menu">' + [a, b].map(function (x, i) { return '<button type="button" data-k="' + i + '">' + IC.user + '<span><b>Tieni «' + esc(x.nome) + '»</b><small>' + (x.visite || 0) + ' visite · ' + K.eur(x.spesa || 0) + (x.telefono ? ' · ' + esc(x.telefono) : '') + (x.email ? ' · ' + esc(x.email) : '') + '</small></span></button>'; }).join('') + '</div>' +
      '<button type="button" class="lnk" id="uNo">Sono due persone diverse</button>', function (sh) {
      qa(sh, '[data-k]').forEach(function (bt) { bt.onclick = function () {
        var t = bt.dataset.k === '0' ? a : b, v = t === a ? b : a; bt.disabled = true;
        K.rpc('pr_unisci_ospiti', { p_tieni: t.id, p_togli: v.id }).then(function () { K.closeSheet(); K.toast('Schede unite: ' + t.nome); return K.reload(); }).catch(function (e) { K.fail(e); bt.disabled = false; });
      }; });
      q(sh, '#uNo').onclick = function () { S.noDup = S.noDup || {}; S.noDup[a.id + b.id] = 1; S.noDup[b.id + a.id] = 1; K.closeSheet(); K.view(); };
    });
  }

  K.badges = function () {
    K.badge('attesa', S.pren.filter(function (p) { return p.stato === 'attesa' && p.giorno === K.day(); }).length);
    var now = oraNow(); K.badge('agenda', delGiorno(K.day()).filter(function (p) { return p.stato === 'confermata' && min(p.ora) - now < -10 && min(p.ora) - now > -90; }).length, true);
  };
  K.start({
    load: load, realtime: ['pr_prenotazioni', 'pr_ospiti', 'sv_sedute'],
    azioni: { nuova: { tab: 'agenda', fn: function () { prenSheet(null); } }, walkin: { tab: 'attesa', fn: function () { walkIn(); } }, importa: { tab: 'agenda', fn: function () { importa(); } } },
    snapshot: function () { return { pren: S.pren, ospiti: S.ospiti, tavoli: S.tavoli, zone: S.zone, aperti: S.aperti, lib: S.lib, imp: S.imp }; },
    restore: function (c) { if (!c) return; S.pren = c.pren || []; S.ospiti = c.ospiti || []; S.tavoli = c.tavoli || []; S.zone = c.zone || []; S.aperti = c.aperti || []; S.lib = c.lib || []; S.imp = c.imp || {}; },
    hasData: function () { return S.pren.length || S.ospiti.length; },
    views: { agenda: viewAgenda, attesa: viewAttesa, ospiti: viewOspiti }
  });
})();
