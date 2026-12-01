// Supabase finto in memoria per le prove automatiche (tests/smoke.mjs): dati in sessionStorage «__mockdb».
// Imita le tabelle e le funzioni di supabase/core.sql e servizio/supabase/schema.sql quanto basta per l'interfaccia.
(function(){
  var U='https://mock.supabase.co', OWN='u1';
  window.WL_CONFIG={supabaseUrl:U,supabaseAnonKey:'anon'};
  var sess={access_token:'t',user:{id:OWN,email:'a@b.c',user_metadata:{full_name:'Andrea Schiano'}}};
  localStorage.setItem('wl_auth',JSON.stringify(sess));
  if(!localStorage.getItem('wl_ws:'+OWN))localStorage.setItem('wl_ws:'+OWN,JSON.stringify({ws:OWN,role:'owner'}));
  window.supabase={createClient:function(){return {auth:{getSession:function(){return Promise.resolve({data:{session:sess}})},onAuthStateChange:function(){return {data:{subscription:{unsubscribe:function(){}}}}},signOut:function(){return Promise.resolve()},signInWithOAuth:function(){return Promise.resolve()}},channel:function(){var c={on:function(){return c},subscribe:function(cb){setTimeout(function(){cb&&cb('SUBSCRIBED')},10);return c}};return c}}}};
  function uid(){return 'id'+Math.random().toString(36).slice(2,10)}
  function ago(m){return new Date(Date.now()-m*60000).toISOString()}
  var DB=JSON.parse(sessionStorage.getItem('__mockdb')||'null');
  if(!DB){DB={user_settings:[{user_id:OWN,brand_name:'Un Piano nel Cielo',brand_sub:'Sala · Casa Angelina'}],brigata:[],sala_moduli:[],sala_ranghi:[],sv_zone:[],sv_tavoli:[],sv_carta:[],sv_sedute:[],sv_righe:[]};}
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
      return res({zone:DB.sv_zone,tavoli:DB.sv_tavoli,carta:DB.sv_carta,sedute:ap,righe:DB.sv_righe.filter(function(r){return ids.indexOf(r.seduta_id)>-1}),oggi:{tavoli:ch.length,coperti:ch.reduce(function(a,s){return a+s.coperti},0),incasso:ch.reduce(function(a,s){return a+(+s.totale||0)},0)}})}
    if(t==='rpc/sv_apri'){var tv=tav(body.p_tavolo);if(DB.sv_sedute.some(function(s){return s.tavolo_id===tv.id&&s.stato!=='chiuso'}))return err('Il tavolo '+tv.num+' è già aperto');var s={id:uid(),owner_id:tv.owner_id,tavolo_id:tv.id,tavolo_num:tv.num,coperti:body.p_coperti,nome:body.p_nome||null,note:body.p_note||null,allergie:body.p_allergie||[],stato:'seduto',portata_marcia:0,aperta_il:new Date().toISOString()};DB.sv_sedute.push(s);tv.da_riapparecchiare=false;persist();return res(s)}
    if(t==='rpc/sv_marcia'){var n=0;DB.sv_righe.forEach(function(r){if(r.seduta_id===body.p_seduta&&r.stato==='attesa'&&r.portata<=body.p_portata){r.stato='marcia';r.marcia_il=new Date().toISOString();n++}});var s=sed(body.p_seduta);s.portata_marcia=Math.max(s.portata_marcia,body.p_portata);window.__MARCIA=(window.__MARCIA||[]).concat([body]);persist();return res(n)}
    if(t==='rpc/sv_servito'){var n=0;DB.sv_righe.forEach(function(r){if(r.seduta_id===body.p_seduta&&r.portata===body.p_portata&&r.stato!=='servito'){r.stato='servito';r.servito_il=new Date().toISOString();n++}});persist();return res(n)}
    if(t==='rpc/sv_conto'){var s=sed(body.p_seduta),tot=DB.sv_righe.filter(function(r){return r.seduta_id===s.id}).reduce(function(a,r){return a+r.qta*(+r.prezzo||0)},0);if(body.p_chiudi){s.stato='chiuso';s.chiusa_il=new Date().toISOString();s.totale=body.p_totale!=null?body.p_totale:tot;tav(s.tavolo_id).da_riapparecchiare=true}else{s.stato='conto';s.conto_il=new Date().toISOString();s.totale=tot}persist();return res(s)}
    if(t==='rpc/sv_riapri'){var s=sed(body.p_seduta);s.stato='seduto';s.conto_il=null;persist();return res(s)}
    if(t==='rpc/sv_sposta'){var s=sed(body.p_seduta),to=tav(body.p_tavolo);if(DB.sv_sedute.some(function(x){return x.tavolo_id===to.id&&x.stato!=='chiuso'}))return err('Il tavolo '+to.num+' è occupato');tav(s.tavolo_id).da_riapparecchiare=true;s.tavolo_id=to.id;s.tavolo_num=to.num;to.da_riapparecchiare=false;persist();return res(s)}
    if(t==='rpc/sv_riapparecchia'){tav(body.p_tavolo).da_riapparecchiare=!!body.p_da_fare;persist();return res(true)}
    if(t==='rpc/sv_posiziona'){(body.p_pos||[]).forEach(function(p){var x=tav(p.id);if(x){x.x=p.x;x.y=p.y}});window.__POS=(window.__POS||[]).concat(body.p_pos);persist();return res((body.p_pos||[]).length)}
    var T=DB[t];if(!T)return err('relation "'+t+'" does not exist',404);
    if(m==='GET')return res(T.filter(function(r){return match(r,qs)}));
    if(m==='POST'){var oc=u.searchParams.get('on_conflict');var rows=(Array.isArray(body)?body:[body]).map(function(r){
        if(t==='sv_righe'){var s=sed(r.seduta_id);if(!s||s.stato==='chiuso')throw new Error('Il tavolo è già chiuso');if(T.some(function(x){return x.id===r.id}))return null}
        if(t==='sv_tavoli'&&T.some(function(x){return x.num===r.num}))throw new Error('duplicate key value violates unique constraint');
        if(oc){var ks=oc.split(','),ex=T.filter(function(x){return ks.every(function(k){return x[k]===r[k]})})[0];if(ex){Object.assign(ex,r);return ex}}
        var n=Object.assign({id:uid(),created_at:new Date().toISOString()},t==='sv_righe'?{stato:'attesa'}:{},t==='sv_carta'?{attivo:true,allergeni:[]}:{},t==='sv_tavoli'?{da_riapparecchiare:false,verticale:false}:{},r);T.push(n);return n}).filter(Boolean);persist();return res(rows,201)}
    if(m==='PATCH'){var out=T.filter(function(r){return match(r,qs)});out.forEach(function(r){Object.assign(r,body)});persist();return res(out)}
    if(m==='DELETE'){DB[t]=T.filter(function(r){return !match(r,qs)});if(t==='sv_zone'){var z=DB.sv_zone.map(function(x){return x.id});DB.sv_tavoli=DB.sv_tavoli.filter(function(x){return !x.zona_id||z.indexOf(x.zona_id)>-1})}persist();return res(null,204)}
    }catch(e){return err(e.message)}
    return err('?');
  };
})();
