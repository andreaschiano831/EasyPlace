/* ═══════════════════════════════════════════════════════════════════
   SALA PRO — REGISTRO DEI MODULI
   Per aggiungere un modulo: crea la sua cartella (es. /cantina/), il suo
   SQL (es. cantina/supabase/schema.sql) e aggiungi qui una voce.

   Campi:
     id         nome tecnico (minuscolo), usato nel database (sala_moduli)
     nome       nome mostrato
     desc       descrizione breve
     path       indirizzo del modulo
     stato      'pronto' | 'in-arrivo'
     predef     acceso di base nelle sale nuove
     ruoli      (facoltativo) ruoli che possono aprirlo; vuoto = tutti
     breve      (facoltativo) nome corto per il biglietto d'accesso
     icona      icona SVG (24×24, tratto)
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  var I = function (d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
  // versioni degli SQL che servono a questa versione dell'app (ogni file le scrive in sala_schema)
  window.SALA_SCHEMA = { core: 2, servizio: 3, prenotazioni: 3, cantina: 2, briefing: 2, bar: 2, ospitalita: 1, eventi: 1, giornata: 4, recap: 1, prestazioni: 1 };
  window.MODULI = [
    {
      id: 'servizio', nome: 'Servizio e tavoli', breve: 'Servizio', path: '/servizio/', stato: 'pronto', predef: true,
      desc: 'Mappa della sala, tavoli aperti, comande per portata con la marcia, conto e tavoli da riapparecchiare.',
      icona: I('<circle cx="12" cy="12" r="4.5"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/>')
    },
    {
      id: 'prenotazioni', nome: 'Prenotazioni e ospiti', breve: 'Prenotazioni', path: '/prenotazioni/', stato: 'pronto', predef: true,
      desc: 'Agenda delle prenotazioni, lista d’attesa, schede ospite con allergie, preferenze e visite.',
      icona: I('<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/><path d="M8 14h3M8 17h6"/>')
    },
    {
      id: 'cantina', nome: 'Cantina e carta dei vini', breve: 'Cantina', path: '/cantina/', stato: 'pronto', predef: true,
      desc: 'Etichette, giacenza in bottiglie, carta dei vini, abbinamenti e vendite al calice.',
      icona: I('<path d="M8 3h8l-.6 5.2a3.4 3.4 0 0 1-6.8 0z"/><path d="M12 11.6V19"/><path d="M8.5 21h7"/>')
    },
    {
      id: 'briefing', nome: 'Briefing e mise en place', breve: 'Briefing', path: '/briefing/', stato: 'pronto', predef: true,
      desc: 'Briefing della serata con la cucina, checklist di apertura e chiusura, giacenze di posate, tovagliato e cristalli.',
      icona: I('<path d="M9 4h6v3H9z"/><path d="M7 5.5H5.5v15h13v-15H17"/><path d="M8.5 12l2 2 4-4"/><path d="M8.5 17h7"/>')
    },
    {
      id: 'bar', nome: 'Bar e drink list', breve: 'Bar', path: '/bar/', stato: 'pronto', predef: false,
      desc: 'Bottiglie con il livello di quella aperta, ricette con costo e prezzo, bicchieri e rotture; i drink scaricano il bar da soli.',
      icona: I('<path d="M5 4h14l-7 8z"/><path d="M12 12v7.5M8.5 20.5h7"/><path d="M15.5 4l2.5-2"/>')
    },
    {
      id: 'ospitalita', nome: 'Ospitalità e camere', breve: 'Ospitalità', path: '/ospitalita/', stato: 'pronto', predef: false,
      desc: 'Arrivi, partenze e ospiti in casa, camere e pulizie, pacchetti con i servizi inclusi, room dining e conto della camera.',
      icona: I('<path d="M3 19.5V8l9-4.5L21 8v11.5"/><path d="M3 19.5h18"/><path d="M7 19.5v-5h4v5"/><path d="M14 12.5h3.5v3H14z"/>')
    }
  ];
})();
