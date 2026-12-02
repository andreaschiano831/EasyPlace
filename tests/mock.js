// Supabase finto in memoria per le prove automatiche (tests/smoke.mjs): dati in sessionStorage «__mockdb».
// Imita le tabelle e le funzioni di supabase/core.sql e servizio/supabase/schema.sql quanto basta per l'interfaccia.
(function(){
  var U='https://mock.supabase.co', OWN='u1';
  window.WL_CONFIG={supabaseUrl:U,supabaseAnonKey:'anon'};
  var sess={access_token:'t',user:{id:OWN,email:'a@b.c',user_metadata:{full_name:'Andrea Schiano'}}};
  localStorage.setItem('wl_auth',JSON.stringify(sess));
  if(!localStorage.getItem('wl_ws:'+OWN))localStorage.setItem('wl_ws:'+OWN,JSON.stringify({ws:OWN,role:'owner'}));
  window.supabase={createClient:function(){return {auth:{getSession:function(){return Promise.resolve({data:{session:sess}})},onAuthStateChange:function(){return {data:{subscription:{unsubscribe:function(){}}}}},signOut:function(){return Promise.resolve()},signInWithOAuth:function(){return Promise.resolve()}},channel:function(){var c={on:function(e,f,cb){var L=(window.__live=window.__live||{});(L[f.table]=L[f.table]||[]).push(cb);return c},subscribe:function(cb){setTimeout(function(){cb&&cb('SUBSCRIBED')},10);return c}};return c}}}};
  function uid(){return 'id'+Math.random().toString(36).slice(2,10)}
  function ago(m){return new Date(Date.now()-m*60000).toISOString()}
  var DB=JSON.parse(sessionStorage.getItem('__mockdb')||'null');
  if(!DB){DB={user_settings:[{user_id:OWN,brand_name:'Un Piano nel Cielo',brand_sub:'Sala · Casa Angelina'}],brigata:[],sala_moduli:[],sala_ranghi:[],sv_zone:[],sv_tavoli:[],sv_carta:[],sv_sedute:[],sv_righe:[]};}
  ['pr_ospiti','pr_prenotazioni','ca_vini','ca_movimenti','br_briefing','br_check_voci','br_check_fatti','br_dotazione'].forEach(function(k){DB[k]=DB[k]||[]});
  function today(n){var d=new Date();d.setDate(d.getDate()+(n||0));return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
  function hm(m){var d=new Date(Date.now()+m*60000);if(d.getDate()!==new Date().getDate()){d=new Date();d.setHours(23,50,0,0)}return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')+':00'}
  function brBase(){if(DB.br_check_voci.length)return;[['apertura','Tavoli apparecchiati e allineati'],['apertura','Cristalli lucidati'],['apertura','Candele e fiori'],['apertura','Briefing con la cucina fatto'],['chiusura','Cassa chiusa'],['chiusura','Bottiglie aperte in frigo'],['settimanale','Inventario cantina']].forEach(function(v,i){DB.br_check_voci.push({id:uid(),owner_id:OWN,momento:v[0],voce:v[1],ordine:i})});
    [['Posate','Forchette da tavola',120,100],['Tovagliato','Tovaglioli',180,200],['Cristalli','Calici acqua',120,90]].forEach(function(x){DB.br_dotazione.push({id:uid(),owner_id:OWN,categoria:x[0],nome:x[1],quantita:x[2],minimo:x[3]})})}
  function syncCarta(){DB.sv_carta=DB.sv_carta.filter(function(c){return !c.vino_id});DB.ca_vini.forEach(function(v){var cat={bollicine:'Bollicine',bianco:'Vini bianchi',rosato:'Vini rosati',rosso:'Vini rossi',dolce:'Vini dolci'}[v.tipologia]||'Altri vini';
    if(v.in_carta)DB.sv_carta.push({id:'c'+v.id,owner_id:OWN,nome:v.nome+(v.annata?' '+v.annata:''),categoria:cat,portata:0,prezzo:v.prezzo,allergeni:['solfiti'],attivo:v.bottiglie>0,vino_id:v.id,calice:false,demo:v.demo});
    if(v.al_calice)DB.sv_carta.push({id:'k'+v.id,owner_id:OWN,nome:'Calice · '+v.nome,categoria:'Vini al calice',portata:0,prezzo:v.prezzo_calice,allergeni:['solfiti'],attivo:v.bottiglie>0||v.calici_aperti>0,vino_id:v.id,calice:true,demo:v.demo})});return DB.sv_carta.filter(function(c){return c.vino_id}).length}
  function muovi(v,tipo,bt,cal,nota,riga){var db=0,dc=0;if(tipo==='carico')db=bt;else if(tipo==='inventario'){db=bt-v.bottiglie;dc=cal-v.calici_aperti}else if(tipo==='calice'){for(var k=cal||1;k>0;k--){if(v.calici_aperti+dc===0){db--;dc+=v.calici_bottiglia}dc--}}else db=-(bt||1);
    v.bottiglie+=db;v.calici_aperti=Math.max(0,v.calici_aperti+dc);DB.ca_movimenti.unshift({id:uid(),owner_id:OWN,vino_id:v.id,at:new Date().toISOString(),tipo:tipo,bottiglie:db,calici:dc,nota:nota||null,riga_id:riga||null});
    DB.sv_carta.forEach(function(c){if(c.vino_id===v.id)c.attivo=c.calice?v.bottiglie>0||v.calici_aperti>0:v.bottiglie>0});return v}
  function persist(){sessionStorage.setItem('__mockdb',JSON.stringify(DB))}
  function demo(){
    var zs={id:uid(),owner_id:OWN,nome:'Sala',colore:'#2A4FA5',ordine:1,demo:true},zt={id:uid(),owner_id:OWN,nome:'Terrazza',colore:'#3D7A4A',ordine:2,demo:true};
    DB.sv_zone.push(zs,zt);
    [['D1',2,'quadrato',14,18,zs],['D2',2,'quadrato',32,18,zs],['D3',4,'tondo',52,20,zs],['D4',4,'tondo',74,20,zs],['D5',6,'rettangolo',20,52,zs],['D6',4,'tondo',48,54,zs],['D7',4,'tondo',72,54,zs],['D8',10,'lungo',46,84,zs],
     ['D11',2,'tondo',16,22,zt],['D12',2,'tondo',38,22,zt],['D13',2,'tondo',60,22,zt],['D14',4,'quadrato',82,22,zt],['D15',4,'quadrato',22,62,zt],['D16',6,'rettangolo',52,62,zt],['D17',8,'lungo',80,66,zt],['D18',2,'tondo',40,88,zt]]
      .forEach(function(t){DB.sv_tavoli.push({id:uid(),owner_id:OWN,num:t[0],posti:t[1],forma:t[2],x:t[3],y:t[4],zona_id:t[5].id,verticale:false,rango:t[5]===zs?(t[3]<60?'Rango 1':'Rango 2'):'Rango 3',da_riapparecchiare:t[0]==='D7',demo:true})});
    [['Acqua minerale','Bevande',0,4,[]],['Calice di Falanghina','Vini al calice',0,9,['solfiti']],['Fiano di Avellino DOCG','Vini in bottiglia',0,42,['solfiti']],['Crudo di gamberi rossi','Antipasti',1,28,['crostacei']],['Parmigiana di melanzane','Antipasti',1,18,['latte','glutine','uova']],
     ['Linguine alle vongole','Primi',2,26,['glutine','molluschi']],['Risotto al limone','Primi',2,24,['latte']],['Pescato all’acqua pazza','Secondi',3,34,['pesce']],['Guancia di vitello','Secondi',3,32,['sedano']],['Delizia al limone','Dolci',4,14,['latte','uova','glutine']],['Caffè','Caffetteria',5,3,[]]]
      .forEach(function(c,i){DB.sv_carta.push({id:uid(),owner_id:OWN,nome:c[0],categoria:c[1],portata:c[2],prezzo:c[3],allergeni:c[4],attivo:true,ordine:i,demo:true})});
    function T(n){return DB.sv_tavoli.filter(function(t){return t.num===n})[0]}
    function C(n){return DB.sv_carta.filter(function(c){return c.nome===n})[0]}
    var s1={id:uid(),owner_id:OWN,tavolo_id:T('D3').id,tavolo_num:'D3',coperti:4,nome:'Esposito',allergie:['crostacei'],stato:'seduto',aperta_il:ago(52),portata_marcia:2,demo:true};
    var s2={id:uid(),owner_id:OWN,tavolo_id:T('D12').id,tavolo_num:'D12',coperti:2,nome:'Rossi',note:'Anniversario: candelina col dolce',allergie:[],stato:'seduto',aperta_il:ago(8),portata_marcia:0,demo:true};
    var s3={id:uid(),owner_id:OWN,tavolo_id:T('D5').id,tavolo_num:'D5',coperti:6,nome:'Bianchi',allergie:[],stato:'conto',aperta_il:ago(100),conto_il:ago(3),totale:312,portata_marcia:4,demo:true};
    var s4={id:uid(),owner_id:OWN,tavolo_id:T('D1').id,tavolo_num:'D1',coperti:2,nome:null,allergie:[],stato:'seduto',aperta_il:ago(14),portata_marcia:0,demo:true};
    var s5={id:uid(),owner_id:OWN,tavolo_id:T('D6').id,tavolo_num:'D6',coperti:3,nome:'Martin',allergie:[],stato:'seduto',aperta_il:ago(40),portata_marcia:1,demo:true};
    DB.sv_sedute.push(s1,s2,s3,s4,s5);
    function R(s,c,q,st,m,sv){var x=C(c);DB.sv_righe.push({id:uid(),owner_id:OWN,seduta_id:s.id,carta_id:x.id,nome:x.nome,qta:q,prezzo:x.prezzo,portata:x.portata,stato:st,created_at:ago(m||30),marcia_il:st!=='attesa'?ago(m||30):null,servito_il:st==='servito'?ago(sv||20):null,created_by:OWN,demo:true})}
    R(s1,'Fiano di Avellino DOCG',1,'servito',48,47);R(s1,'Parmigiana di melanzane',2,'servito',40,26);R(s1,'Linguine alle vongole',2,'marcia',9);R(s1,'Risotto al limone',2,'marcia',9);R(s1,'Pescato all’acqua pazza',2,'attesa');
    R(s2,'Calice di Falanghina',2,'servito',5,4);R(s2,'Crudo di gamberi rossi',1,'attesa');R(s2,'Guancia di vitello',1,'attesa');
    R(s5,'Parmigiana di melanzane',3,'servito',35,15);R(s5,'Linguine alle vongole',3,'attesa');
    var o1={id:uid(),owner_id:OWN,nome:'Laura Conti',telefono:'+39 347 555 8899',allergie:[],preferenze:'Ama i bianchi campani',vip:true,visite:12,spesa:4620,demo:true},o2={id:uid(),owner_id:OWN,nome:'Mr. & Mrs. Taylor',telefono:'+44 7700 900123',allergie:['latte'],vip:false,visite:1,spesa:380,demo:true};
    DB.pr_ospiti.push(o1,o2);
    DB.pr_prenotazioni.push({id:uid(),owner_id:OWN,giorno:today(),ora:hm(30),coperti:2,nome:'Laura Conti',telefono:o1.telefono,ospite_id:o1.id,tavolo_id:T('D4').id,stato:'confermata',tipo:'vip',allergie:[],note:'Calice di benvenuto',demo:true},
      {id:uid(),owner_id:OWN,giorno:today(),ora:hm(60),coperti:2,nome:'Mr. & Mrs. Taylor',ospite_id:o2.id,tavolo_id:T('D11').id,stato:'confermata',tipo:'standard',occasione:'Luna di miele',allergie:['latte'],demo:true},
      {id:uid(),owner_id:OWN,giorno:today(),ora:hm(90),coperti:4,nome:'Greco',tavolo_id:null,stato:'confermata',tipo:'standard',allergie:['glutine'],demo:true},
      {id:uid(),owner_id:OWN,giorno:today(),ora:hm(90),coperti:2,nome:'Marino',telefono:'+39 328 777 0001',stato:'attesa',tipo:'standard',allergie:[],note:'Se si libera in terrazza',demo:true},
      {id:uid(),owner_id:OWN,giorno:today(1),ora:'20:45:00',coperti:8,nome:'Studio Ferrara',tavolo_id:T('D8').id,stato:'confermata',tipo:'evento',occasione:'Cena aziendale',allergie:[],demo:true});
    [['Franciacorta Satèn','Ca’ del Bosco','bollicine','Lombardia',2019,9,0,6,34,85,null,false],['Falanghina','Feudi di San Gregorio','bianco','Campania',2023,24,3,12,9,38,9,true],['Furore Bianco Fiorduva','Marisa Cuomo','bianco','Campania',2022,4,0,6,48,140,null,false],['Aglianico','Villa Matilde','rosso','Campania',2020,14,5,6,11,42,10,true],['Taurasi Radici','Mastroberardino','rosso','Campania',2016,6,0,4,32,98,null,false],['Barolo Bricco Boschis','Cavallotto','rosso','Piemonte',2017,2,0,3,55,150,null,false]]
      .forEach(function(w){DB.ca_vini.push({id:uid(),owner_id:OWN,nome:w[0],produttore:w[1],tipologia:w[2],regione:w[3],annata:w[4],bottiglie:w[5],calici_aperti:w[6],minimo:w[7],costo:w[8],prezzo:w[9],prezzo_calice:w[10],al_calice:w[11],in_carta:true,calici_bottiglia:6,formato:'0,75 l',demo:true})});
    DB.sv_carta=DB.sv_carta.filter(function(c){return !/^Vini|Calice|Fiano/.test(c.categoria+c.nome)});syncCarta();
    brBase();DB.br_briefing.push({owner_id:OWN,giorno:today(),servizio:new Date().getHours()<16?'pranzo':'cena',fuori_carta:'Crudo di ricciola con agrumi — 26 €',note_sala:'Tavolo Conti: calice di benvenuto.',note_cucina:'Romano compleanno: torta alle 21:30.',obiettivo:'Proporre il Fiorduva col pescato',esauriti:[],letto_da:[],updated_by:OWN,updated_at:new Date().toISOString(),demo:true});
    persist();
    return {tavoli:16,carta:11,aperti:5,righe:30};
  }
  window.__demo=demo;
  if(window.__SEED&&!DB.sv_tavoli.length)demo();
  function res(d,s){return Promise.resolve(new Response(d==null?null:JSON.stringify(d),{status:s||200,headers:{'Content-Type':'application/json'}}))}
  function err(m,s){return res({message:m},s||400)}
  function match(r,qs){for(var k in qs){var v=qs[k];if(k==='select'||k==='order'||k==='on_conflict'||k==='limit')continue;var m=v.match(/^(eq|neq|in)\.(.*)$/);if(!m)continue;var x=r[k];if(m[1]==='eq'&&String(x)!==m[2])return false;if(m[1]==='neq'&&String(x)===m[2])return false;}return true}
  var of=window.fetch;
  window.fetch=function(url,o){
    url=String(url);if(url.indexOf(U)!==0)return of.apply(this,arguments);
    o=o||{};var u=new URL(url),t=u.pathname.replace('/rest/v1/',''),m=(o.method||'GET').toUpperCase(),body=o.body?JSON.parse(o.body):null,qs={};
    u.searchParams.forEach(function(v,k){qs[k]=v});
    window.__REQ=(window.__REQ||[]).concat([m+' '+t]);
    if(window.__OFFLINE&&m!=='GET')return Promise.reject(new TypeError('Failed to fetch'));
    function sed(id){return DB.sv_sedute.filter(function(s){return s.id===id})[0]}
    function tav(id){return DB.sv_tavoli.filter(function(x){return x.id===id})[0]}
    try{
    if(t==='rpc/brigata_mine'||t==='rpc/brigata_join')return res([]);
    if(t==='rpc/get_branding')return res([]);
    if(t==='rpc/sala_demo_stato')return res({caricati:DB.sv_tavoli.filter(function(x){return x.demo}).length});
    if(t==='rpc/sala_demo_carica'){var r=demo();return res(r)}
    if(t==='rpc/sala_demo_togli'){var n=0;['sv_zone','sv_tavoli','sv_carta','sv_sedute','sv_righe'].forEach(function(k){var a=DB[k].length;DB[k]=DB[k].filter(function(x){return !x.demo});n+=a-DB[k].length});persist();return res({tolti:n})}
    if(t==='rpc/sv_stato'){window.__STATO=(window.__STATO||0)+1;var ap=DB.sv_sedute.filter(function(s){return s.stato!=='chiuso'}),ids=ap.map(function(s){return s.id});var ch=DB.sv_sedute.filter(function(s){return s.stato==='chiuso'});
      return res({zone:DB.sv_zone,tavoli:DB.sv_tavoli,carta:DB.sv_carta,sedute:ap,righe:DB.sv_righe.filter(function(r){return ids.indexOf(r.seduta_id)>-1}),oggi:{tavoli:ch.length,coperti:ch.reduce(function(a,s){return a+s.coperti},0),incasso:ch.reduce(function(a,s){return a+(+s.totale||0)},0),tra_uscite:window.__RITMO||null}})}
    if(t==='rpc/sv_apri'){var tv=tav(body.p_tavolo);if(DB.sv_sedute.some(function(s){return s.tavolo_id===tv.id&&s.stato!=='chiuso'}))return err('Il tavolo '+tv.num+' è già aperto');var s={id:uid(),owner_id:tv.owner_id,tavolo_id:tv.id,tavolo_num:tv.num,coperti:body.p_coperti,nome:body.p_nome||null,note:body.p_note||null,allergie:body.p_allergie||[],stato:'seduto',portata_marcia:0,aperta_il:new Date().toISOString()};DB.sv_sedute.push(s);tv.da_riapparecchiare=false;persist();return res(s)}
    if(t==='rpc/sv_marcia'){var n=0;DB.sv_righe.forEach(function(r){if(r.seduta_id===body.p_seduta&&r.stato==='attesa'&&r.portata<=body.p_portata){r.stato='marcia';r.marcia_il=new Date().toISOString();n++}});var s=sed(body.p_seduta);s.portata_marcia=Math.max(s.portata_marcia,body.p_portata);window.__MARCIA=(window.__MARCIA||[]).concat([body]);persist();return res(n)}
    if(t==='rpc/sv_servito'){var n=0;DB.sv_righe.forEach(function(r){if(r.seduta_id===body.p_seduta&&r.portata===body.p_portata&&r.stato!=='servito'){r.stato='servito';r.servito_il=new Date().toISOString();n++}});persist();return res(n)}
    if(t==='rpc/sv_conto'){var s=sed(body.p_seduta),tot=DB.sv_righe.filter(function(r){return r.seduta_id===s.id}).reduce(function(a,r){return a+r.qta*(+r.prezzo||0)},0);if(body.p_chiudi){s.stato='chiuso';s.chiusa_il=new Date().toISOString();s.totale=body.p_totale!=null?body.p_totale:tot;tav(s.tavolo_id).da_riapparecchiare=true}else{s.stato='conto';s.conto_il=new Date().toISOString();s.totale=tot}persist();return res(s)}
    if(t==='rpc/sv_paga'){var s=sed(body.p_seduta);s.sconto=body.p_sconto||null;s.mancia=body.p_mancia||null;window.__PAGA=body;var tot=DB.sv_righe.filter(function(r){return r.seduta_id===s.id}).reduce(function(a,r){return a+r.qta*(+r.prezzo||0)},0);s.stato='chiuso';s.chiusa_il=new Date().toISOString();s.totale=body.p_totale!=null?body.p_totale:tot;tav(s.tavolo_id).da_riapparecchiare=true;persist();return res(s)}
    if(t==='rpc/sv_unisci'){var da=sed(body.p_da),a2=sed(body.p_a);DB.sv_righe.forEach(function(r){if(r.seduta_id===da.id)r.seduta_id=a2.id});a2.coperti+=da.coperti;a2.allergie=(a2.allergie||[]).concat((da.allergie||[]).filter(function(x){return (a2.allergie||[]).indexOf(x)<0}));if(da.nome&&da.nome!==a2.nome)a2.nome=a2.nome?a2.nome+' + '+da.nome:da.nome;DB.sv_sedute=DB.sv_sedute.filter(function(x){return x.id!==da.id});tav(da.tavolo_id).da_riapparecchiare=true;persist();return res(a2)}
    if(t==='rpc/sv_sposta_righe'){var n=0;DB.sv_righe.forEach(function(r){if((body.p_righe||[]).indexOf(r.id)>-1&&r.seduta_id!==body.p_seduta){r.seduta_id=body.p_seduta;r.posto=null;n++}});persist();return res(n)}
    if(t==='rpc/sv_riapri'){var s=sed(body.p_seduta);s.stato='seduto';s.conto_il=null;persist();return res(s)}
    if(t==='rpc/sv_sposta'){var s=sed(body.p_seduta),to=tav(body.p_tavolo);if(DB.sv_sedute.some(function(x){return x.tavolo_id===to.id&&x.stato!=='chiuso'}))return err('Il tavolo '+to.num+' è occupato');tav(s.tavolo_id).da_riapparecchiare=true;s.tavolo_id=to.id;s.tavolo_num=to.num;to.da_riapparecchiare=false;persist();return res(s)}
    if(t==='rpc/sv_riapparecchia'){tav(body.p_tavolo).da_riapparecchiare=!!body.p_da_fare;persist();return res(true)}
    if(t==='rpc/sv_posiziona'){(body.p_pos||[]).forEach(function(p){var x=tav(p.id);if(x){x.x=p.x;x.y=p.y}});window.__POS=(window.__POS||[]).concat(body.p_pos);persist();return res((body.p_pos||[]).length)}
    if(t==='rpc/sala_salute')return res({versioni:window.__VERSIONI||window.SALA_SCHEMA||{}});
    if(t==='rpc/sala_cruscotto'){var g=today(),pr=DB.pr_prenotazioni.filter(function(x){return x.giorno===g}),cf=pr.filter(function(x){return x.stato==='confermata'}),
      ap=DB.sv_sedute.filter(function(x){return x.stato!=='chiuso'}),ch=DB.sv_sedute.filter(function(x){return x.stato==='chiuso'}),tav=function(id){var t=DB.sv_tavoli.filter(function(x){return x.id===id})[0];return t?t.num:null},
      ost=function(id){var o=DB.pr_ospiti.filter(function(x){return x.id===id})[0];return o?o.visite:0},tot=function(s){return DB.sv_righe.filter(function(r){return r.seduta_id===s.id}).reduce(function(a,r){return a+r.qta*(+r.prezzo||0)},0)};
      var b=DB.br_briefing.filter(function(x){return x.giorno===g})[0];
      return res({giorno:g,servizio:new Date().getHours()<16?'pranzo':'cena',
        prenotazioni:{totale:cf.length+pr.filter(function(x){return x.stato==='arrivata'}).length,coperti:cf.reduce(function(a,x){return a+x.coperti},0),attesa:pr.filter(function(x){return x.stato==='attesa'}).length,arrivate:pr.filter(function(x){return x.stato==='arrivata'}).length,vip:pr.filter(function(x){return x.tipo==='vip'&&x.stato!=='cancellata'}).length,no_show:pr.filter(function(x){return x.stato==='no_show'}).length},
        prossimi:cf.slice().sort(function(a,b){return a.ora<b.ora?-1:1}).slice(0,8).map(function(x){return {id:x.id,ora:x.ora,nome:x.nome,coperti:x.coperti,tipo:x.tipo,tavolo:tav(x.tavolo_id),allergie:x.allergie,occasione:x.occasione||null,note:x.note||null,visite:ost(x.ospite_id)}}),
        allergie:cf.filter(function(x){return (x.allergie||[]).length}).map(function(x){return {nome:x.nome,allergie:x.allergie,tavolo:tav(x.tavolo_id),ora:x.ora,seduti:false}}).concat(ap.filter(function(x){return (x.allergie||[]).length}).map(function(x){return {nome:x.nome||'Tavolo '+x.tavolo_num,allergie:x.allergie,tavolo:x.tavolo_num,ora:null,seduti:true}})),
        sala:{tavoli:DB.sv_tavoli.length,posti:DB.sv_tavoli.reduce(function(a,x){return a+x.posti},0),aperti:ap.length,coperti:ap.reduce(function(a,x){return a+x.coperti},0),conti:ap.filter(function(x){return x.stato==='conto'}).length,da_riapparecchiare:DB.sv_tavoli.filter(function(x){return x.da_riapparecchiare}).length,aperto:ap.reduce(function(a,x){return a+tot(x)},0)},
        incasso:{totale:ch.reduce(function(a,x){return a+(+x.totale||0)},0),coperti:ch.reduce(function(a,x){return a+x.coperti},0),tavoli:ch.length},
        cantina:{sotto:DB.ca_vini.filter(function(v){return v.minimo!=null&&v.bottiglie<=v.minimo}).length,finiti:DB.ca_vini.filter(function(v){return v.bottiglie<=0&&!v.calici_aperti}).length},
        briefing:b?{servizio:b.servizio,letto:(b.letto_da||[]).indexOf(OWN)>-1,esauriti:(b.esauriti||[]).length,obiettivo:b.obiettivo||null}:null});}
    if(t==='rpc/sala_diario')return res((DB.sala_eventi||[]).slice().reverse());
    if(t==='rpc/sala_chiavi_elenco')return res((DB.sala_chiavi||[]).filter(function(c){return !c.revocata}));
    if(t==='rpc/sala_chiave_nuova'){DB.sala_chiavi=DB.sala_chiavi||[];var k='sp_'+'ab'.repeat(32);DB.sala_chiavi.push({id:uid(),nome:body.p_nome,creata_il:new Date().toISOString(),ultimo_uso:null,usi:0});persist();return res(k)}
    if(t==='rpc/sala_chiave_revoca'){(DB.sala_chiavi||[]).forEach(function(c){if(c.id===body.p_id)c.revocata=true});persist();return res(true)}
    if(t==='rpc/sala_recap_giorno')return res((DB.sala_recap||[]).slice().reverse());
    if(t==='rpc/sala_recap_applica'){DB.sala_recap=DB.sala_recap||[];var dd=body.p_dati||{},n=0;window.__RECAP=body;
      (dd.no_show||[]).forEach(function(id){var p=DB.pr_prenotazioni.filter(function(x){return x.id===id})[0];if(p){p.stato='no_show';n++}});
      (dd.esauriti||[]).forEach(function(id){var c=DB.sv_carta.filter(function(x){return x.id===id})[0];if(c){c.attivo=false;n++}});
      (dd.rotture||[]).forEach(function(r){var o=DB.br_dotazione.filter(function(x){return x.id===r.dotazione_id})[0];if(o){o.quantita=Math.max(0,o.quantita-r.qta);n++}});
      (dd.vini||[]).forEach(function(w){var v=DB.ca_vini.filter(function(x){return x.id===w.vino_id})[0];if(v){if(w.bottiglie){muovi(v,'vendita',w.bottiglie,0,'Dal foglio di recap');n++}if(w.calici){muovi(v,'calice',0,w.calici,'Dal foglio di recap');n++}}});
      (dd.prenotazioni||[]).forEach(function(x){DB.pr_prenotazioni.push({id:uid(),owner_id:OWN,giorno:x.giorno||today(1),ora:(x.ora||'20:00')+':00',coperti:x.coperti,nome:x.nome,telefono:x.telefono||null,stato:'confermata',tipo:'standard',canale:'Telefono',allergie:[]});n++});
      var rc={id:uid(),at:new Date().toISOString(),dati:dd,effetti:n,annullato:false};DB.sala_recap.push(rc);persist();return res({id:rc.id,gia:false,effetti:n})}
    if(t==='rpc/sala_recap_annulla'){var rc=(DB.sala_recap||[]).filter(function(x){return x.id===body.p_id})[0];if(rc)rc.annullato=true;persist();return res({id:body.p_id,annullati:rc?rc.effetti:0})}
    if(t==='rpc/sala_chiusura'){var ch=DB.sv_sedute.filter(function(x){return x.stato==='chiuso'}),ids=ch.map(function(x){return x.id}),by={};DB.sv_righe.filter(function(r){return ids.indexOf(r.seduta_id)>-1}).forEach(function(r){var k=r.nome;by[k]=by[k]||{nome:r.nome,categoria:'Antipasti',portata:r.portata,qta:0,importo:0};by[k].qta+=r.qta;by[k].importo+=r.qta*(+r.prezzo||0)});
      var inc=ch.reduce(function(a,x){return a+(+x.totale||0)},0),cop=ch.reduce(function(a,x){return a+x.coperti},0);
      var rcl=(DB.sala_recap||[]).filter(function(x){return !x.annullato});return res({recap:rcl.length?{cassa:rcl[rcl.length-1].dati.cassa,venduto:rcl[rcl.length-1].dati.venduto||[]}:null,giorno:body.p_giorno,locale:'Un Piano nel Cielo',totale:{tavoli:ch.length,coperti:cop,incasso:inc,medio_coperto:cop?Math.round(inc/cop*100)/100:null,medio_tavolo:ch.length?inc/ch.length:null,minuti_medi:84},servizi:ch.length?[{servizio:'cena',tavoli:ch.length,coperti:cop,incasso:inc}]:[],venduto:Object.keys(by).map(function(k){return by[k]}),vini:[],prenotazioni:{totale:4,arrivate:1,no_show:0,cancellate:0,walk_in:0,coperti_prenotati:10},ancora_aperti:{tavoli:DB.sv_sedute.filter(function(x){return x.stato!=='chiuso'}).length,coperti:5}})}
    if(t==='rpc/pr_stato')return res({prenotazioni:DB.pr_prenotazioni.filter(function(p){return p.giorno>=body.p_dal&&p.giorno<=body.p_al}).sort(function(a,b){return (a.giorno+a.ora)<(b.giorno+b.ora)?-1:1}),ospiti:DB.pr_ospiti,tavoli:DB.sv_tavoli.map(function(x){return {id:x.id,num:x.num,posti:x.posti,zona_id:x.zona_id}}),zone:DB.sv_zone,aperti:DB.sv_sedute.filter(function(s){return s.stato!=='chiuso'}).map(function(s){return s.tavolo_id})});
    if(t==='rpc/pr_arrivo'){var p=DB.pr_prenotazioni.filter(function(x){return x.id===body.p_id})[0],tid=body.p_tavolo||p.tavolo_id;if(!tid)return err('Scegli il tavolo');var tv=tav(tid);if(DB.sv_sedute.some(function(s){return s.tavolo_id===tid&&s.stato!=='chiuso'}))return err('Il tavolo '+tv.num+' è già aperto');var s={id:uid(),owner_id:OWN,tavolo_id:tid,tavolo_num:tv.num,coperti:p.coperti,nome:p.nome,note:p.note||null,allergie:p.allergie||[],stato:'seduto',portata_marcia:0,aperta_il:new Date().toISOString()};DB.sv_sedute.push(s);p.stato='arrivata';p.seduta_id=s.id;p.tavolo_id=tid;window.__ARRIVO=(window.__ARRIVO||0)+1;persist();return res({seduta:s,tavolo:tv.num})}
    if(t==='rpc/ca_stato')return res({vini:DB.ca_vini,movimenti:DB.ca_movimenti});
    if(t==='rpc/ca_muovi'){var v=DB.ca_vini.filter(function(x){return x.id===body.p_vino})[0];muovi(v,body.p_tipo,body.p_bottiglie,body.p_calici,body.p_nota);persist();return res(v)}
    if(t==='rpc/ca_sync_carta'){var n=syncCarta();persist();return res(n)}
    if(t==='rpc/br_oggi'){var pr=DB.pr_prenotazioni.filter(function(p){return p.giorno===body.p_giorno&&(p.stato==='confermata'||p.stato==='arrivata')&&((body.p_servizio==='pranzo')===(p.ora<'16:00'))}).map(function(p){var o=DB.pr_ospiti.filter(function(x){return x.id===p.ospite_id})[0];return Object.assign({},p,{tavolo:(tav(p.tavolo_id)||{}).num||null,visite:o?o.visite:null,preferenze:o?o.preferenze:null})});
      return res({briefing:DB.br_briefing.filter(function(b){return b.giorno===body.p_giorno&&b.servizio===body.p_servizio})[0]||null,prenotazioni:pr,carta:DB.sv_carta.filter(function(c){return c.portata>0}),voci:DB.br_check_voci,fatti:DB.br_check_fatti.filter(function(f){return f.giorno===body.p_giorno}),dotazione:DB.br_dotazione,persone:[{user_id:OWN,name:'Andrea Schiano',role:'owner'}]})}
    if(t==='rpc/br_salva'){var b=DB.br_briefing.filter(function(x){return x.giorno===body.p_giorno&&x.servizio===body.p_servizio})[0];var prima=b?b.esauriti:[];if(!b){b={owner_id:OWN,giorno:body.p_giorno,servizio:body.p_servizio};DB.br_briefing.push(b)}Object.assign(b,body.p_dati,{letto_da:[OWN],updated_by:OWN,updated_at:new Date().toISOString()});
      DB.sv_carta.forEach(function(c){if(b.esauriti.indexOf(c.id)>-1)c.attivo=false;else if(prima.indexOf(c.id)>-1)c.attivo=true});persist();return res(b)}
    if(t==='rpc/br_letto'){var b=DB.br_briefing.filter(function(x){return x.giorno===body.p_giorno&&x.servizio===body.p_servizio})[0];if(b&&b.letto_da.indexOf(OWN)<0)b.letto_da.push(OWN);persist();return res(true)}
    if(t==='rpc/br_base'){brBase();persist();return res(7)}
    var T=DB[t];if(!T)return err('relation "'+t+'" does not exist',404);
    if(m==='GET')return res(T.filter(function(r){return match(r,qs)}));
    if(m==='POST'){var oc=u.searchParams.get('on_conflict');var rows=(Array.isArray(body)?body:[body]).map(function(r){
        if(t==='sv_righe'){var s=sed(r.seduta_id);if(!s||s.stato==='chiuso')throw new Error('Il tavolo è già chiuso');if(T.some(function(x){return x.id===r.id}))return null;var cc=DB.sv_carta.filter(function(c){return c.id===r.carta_id})[0];if(cc&&cc.vino_id){var vv=DB.ca_vini.filter(function(x){return x.id===cc.vino_id})[0];if(vv)muovi(vv,cc.calice?'calice':'vendita',r.qta,r.qta,'Tavolo '+s.tavolo_num,r.id)}}
        if(t==='sv_tavoli'&&T.some(function(x){return x.num===r.num}))throw new Error('duplicate key value violates unique constraint');
        if(oc){var ks=oc.split(','),ex=T.filter(function(x){return ks.every(function(k){return x[k]===r[k]})})[0];if(ex){Object.assign(ex,r);return ex}}
        var n=Object.assign({id:uid(),created_at:new Date().toISOString()},t==='sv_righe'?{stato:'attesa'}:{},t==='sv_carta'?{attivo:true,allergeni:[]}:{},t==='sv_tavoli'?{da_riapparecchiare:false,verticale:false}:{},r);T.push(n);return n}).filter(Boolean);persist();return res(rows,201)}
    if(m==='PATCH'){var out=T.filter(function(r){return match(r,qs)});out.forEach(function(r){Object.assign(r,body)});persist();return res(out)}
    if(m==='DELETE'){DB[t]=T.filter(function(r){return !match(r,qs)});if(t==='sv_zone'){var z=DB.sv_zone.map(function(x){return x.id});DB.sv_tavoli=DB.sv_tavoli.filter(function(x){return !x.zona_id||z.indexOf(x.zona_id)>-1})}persist();return res(null,204)}
    }catch(e){return err(e.message)}
    return err('?');
  };
})();
