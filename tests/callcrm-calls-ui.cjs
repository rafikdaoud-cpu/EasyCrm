const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {JSDOM}=require('jsdom');
const source=fs.readFileSync('callcrm/js/app.js','utf8');
const part=(from,to)=>source.slice(source.indexOf(from),source.indexOf(to));
const tick=()=>new Promise(r=>setTimeout(r,20));

test('answered inbound call opens the known file, offers a new file for an unknown number, never discards edits',async()=>{
 const dom=new JSDOM('<main></main>',{url:'https://cloud.example.test'}),document=dom.window.document,root=document.querySelector('main');
 const opened=[],created=[];let rows=[];
 const ctx=vm.createContext({document,window:dom.window,Node:dom.window.Node,root,setTimeout,fmt:String,dirtyChecks:new Map(),callBusy:{pid:null,until:0},
  me:{can:{create:true}},callGuide:async()=>{},detail:id=>opened.push(id),addForm:(preset,note)=>created.push([preset,note]),alert:()=>{},
  api:async path=>{if(path==='/yeastar/runtime')return{enabled:true,extension:'1029',linkus_url:''};if(path.startsWith('/yeastar/incoming'))return{rows};throw new Error(path);}});
 vm.runInContext(part('const h =','async function api(')+part('let yeastarRuntime=','function yeastarSettingsCard()'),ctx);
 await vm.runInContext('refreshYeastarRuntime()',ctx);
 const poll=()=>vm.runInContext('pollYeastar()',ctx);
 rows=[{id:1,call_id:'k',phone:'0770000001',direction:'inbound',state:'RING',prospect_id:42,known:true}];await poll();assert.deepEqual(opened,[]);
 rows=[{id:2,call_id:'k',phone:'0770000001',direction:'inbound',state:'ANSWER',prospect_id:42,known:true}];await poll();assert.deepEqual(opened,[42]);
 assert.equal(vm.runInContext('callBusy.pid',ctx),'42');
 rows=[{id:3,call_id:'k',phone:'0770000001',direction:'inbound',state:'ANSWERED',prospect_id:42,known:true}];await poll();assert.deepEqual(opened,[42],'opened once per call');
 rows=[{id:4,call_id:'u',phone:'0770000002',direction:'inbound',state:'ANSWER',prospect_id:null,known:false}];await poll();
 assert.equal(created.length,1);assert.equal(created[0][0].phone,'0770000002');assert.match(created[0][1],/inconnu/);
 rows=[{id:5,call_id:'h',phone:'0770000003',direction:'inbound',state:'ANSWER',prospect_id:null,known:true}];await poll();
 assert.equal(created.length,1,'a number owned by another file is never duplicated');assert.deepEqual(opened,[42]);
 ctx.dirtyChecks.set('call',{label:'x',check:()=>true});
 rows=[{id:6,call_id:'d',phone:'0770000004',direction:'inbound',state:'ANSWER',prospect_id:7,known:true}];await poll();
 assert.deepEqual(opened,[42],'unsaved edits keep the notification button instead of navigating');
 assert.ok([...document.querySelectorAll('.crm-yeastar-popup')].some(p=>/Ouvrir la fiche/.test(p.textContent)));
 rows=[{id:7,call_id:'o',phone:'0770000005',direction:'outbound',state:'ANSWER',prospect_id:9,known:true}];ctx.dirtyChecks.clear();await poll();
 assert.deepEqual(opened,[42],'outbound calls do not navigate');
});

test('callback reminder popup is disabled: no window and no request, even when a callback is due and nothing is open',async()=>{
 const dom=new JSDOM('<main></main>',{url:'https://cloud.example.test'}),document=dom.window.document,root=document.querySelector('main');
 const due={id:9,assigned_to:'alice',callback_at:1,phone:'0770000009',lastname:'Client'};let calls=0;
 const ctx=vm.createContext({document,window:dom.window,Node:dom.window.Node,root,setTimeout:()=>{},fmt:String,nm:p=>p.lastname,waNum:String,waOf:p=>String(p.phone),saveSnooze:()=>{},snooze:{},popup:false,myPresence:null,
  dirtyChecks:new Map(),yeastarPopups:new Map(),pbxState:s=>s==='BYE'?'Terminé':s,detail:()=>{},me:{uid:'alice',can:{call:true}},callBusy:{pid:null,until:0},api:async()=>{calls++;return [due];}});
 vm.runInContext(part('const h =','async function api(')+source.slice(source.indexOf('function callDone()'),source.lastIndexOf('(async () => {')),ctx);
 await vm.runInContext('checkReminders()',ctx);await tick();
 assert.equal(document.querySelectorAll('.ccp-bg').length,0);
 assert.equal(calls,0);
});

test('recordings tab groups calls by number, opens a number, and still offers the detailed list',async()=>{
 const dom=new JSDOM('<main></main>',{url:'https://cloud.example.test'}),document=dom.window.document,root=document.querySelector('main');
 const requests=[],opened=[];const ev=n=>new dom.window.Event(n);
 const rows=[{id:1,phone:'0770000001',extension:'1007',user_id:'alice',direction:'inbound',call_status:'ANSWERED',started_at:'2026-11-17 10:00:00',talk_duration:'42',state:'ready',prospect_id:42,client:'<b>Dupont</b>',created_at:1},
  {id:2,phone:'0770000002',extension:'6200',user_id:'',direction:'inbound',call_status:'NO ANSWER',started_at:'2026-11-17 10:05:00',talk_duration:'0',state:'no_recording',prospect_id:null,client:'',created_at:2}];
 const groups=[{phone:'0770000001',calls:3,inbound:2,outbound:1,answered:1,audios:1,last_at:Math.floor(Date.now()/1000)-600,first_at:1,prospect_id:42,client:'<b>Dupont</b>'},
  {phone:'0770000002',calls:1,inbound:1,outbound:0,answered:0,audios:0,last_at:Math.floor(Date.now()/1000)-60,first_at:1,prospect_id:null,client:''}];
 const ctx=vm.createContext({document,window:dom.window,Node:dom.window.Node,root,setTimeout,clearTimeout,URLSearchParams,API:'/apps/callcrm/api',fmt:String,confirm:()=>true,
  agoTxt:t=>'il y a '+Math.round((Date.now()/1000-t)/60)+' min',
  me:{commerciaux:[{uid:'alice',name:'Alice'}]},detail:id=>opened.push(id),show:(...n)=>root.replaceChildren(...n.flat()),
  api:async(path,opt)=>{requests.push([path,opt]);if(!path.startsWith('/yeastar/recordings/all'))return{ok:true};const q=new URLSearchParams(path.split('?')[1]);
   if(q.get('group')==='1')return{rows:groups,has_more:true};if(q.get('phone'))return{rows:rows.filter(r=>r.phone===q.get('phone')),has_more:false};return{rows,has_more:true};}});
 vm.runInContext(part('const h =','async function api(')+part('function recordingsPage()','function yeastarSettingsCard()'),ctx);
 vm.runInContext('recordingsPage()',ctx);await tick();
 let q=new URLSearchParams(requests[0][0].split('?')[1]);assert.equal(q.get('group'),'1');assert.equal(q.get('audio'),'');assert.match(q.get('from'),/^\d{4}-\d{2}-\d{2}$/);
 const g=document.querySelectorAll('.crm-group');assert.equal(g.length,2);
 assert.match(g[0].querySelector('summary').textContent,/3appels.*2 entrants.*1 sortant.*1 sans réponse.*🎧 1/);
 assert.equal(document.querySelector('.crm-group b'),null,'client name is text');
 g[0].open=true;g[0].dispatchEvent(ev('toggle'));await tick();
 assert.equal(new URLSearchParams(requests.at(-1)[0].split('?')[1]).get('phone'),'0770000001');
 assert.equal(g[0].querySelectorAll('.crm-recording').length,1);assert.equal(g[0].querySelector('audio').getAttribute('src'),'/apps/callcrm/api/yeastar/recordings/1/audio');
 assert.equal(g[0].querySelector('audio').getAttribute('controlslist'),'nodownload','non-admin : pas de téléchargement');assert.ok(![...g[0].querySelectorAll('a')].some(x=>/Télécharger/.test(x.textContent)));
 const n=requests.length;g[0].open=false;g[0].dispatchEvent(ev('toggle'));g[0].open=true;g[0].dispatchEvent(ev('toggle'));await tick();assert.equal(requests.length,n,'loaded once');
 [...document.querySelectorAll('button')].find(b=>b.textContent==='Afficher les numéros suivants').click();await tick();
 assert.equal(new URLSearchParams(requests.at(-1)[0].split('?')[1]).get('offset'),'50');
 const grp=[...document.querySelectorAll('label')].find(l=>/Regrouper par numéro/.test(l.textContent)).querySelector('input');grp.checked=false;grp.dispatchEvent(ev('change'));await tick();
 q=new URLSearchParams(requests.at(-1)[0].split('?')[1]);assert.equal(q.get('group'),'');
 assert.equal(document.querySelectorAll('.crm-recording').length,2);
 document.querySelector('.crm-recording a[href="#"]').click();assert.deepEqual(opened,[42]);
 const second=document.querySelectorAll('.crm-recording')[1];second.querySelector('input').value='42';
 [...second.querySelectorAll('button')].find(b=>b.textContent==='Rattacher au dossier').click();await tick();
 assert.equal(JSON.stringify(requests.find(([p])=>p==='/yeastar/recordings/2/attach')[1].body),'{"prospect_id":42}');
});

test('call history sends filters and sorts, and only managers get the commercial column', async () => {
  for (const role of ['commercial', 'superviseur', 'lecture']) {  // lecture : profil Qualité
    const dom = new JSDOM('<main></main>', {url:'https://cloud.example.test'});
    const document = dom.window.document;
    const main = document.querySelector('main');
    const requests = [], downloads = [];
    const xlsx = require('../callcrm/js/xlsx.js');
    const manager = role!=='commercial';
    const ctx = vm.createContext({
      document, Node:dom.window.Node, URLSearchParams,
      window:{XLSX:{...xlsx,writeFile:(book,name)=>downloads.push([book,name])}},
      me:{role,can:{export:true,mask:role==='lecture'}, commerciaux:[{uid:'a', name:'Jeanne'}]}, detail:()=>{},
      show:box=>main.replaceChildren(box),
      api:async path=>{
        const query=new URLSearchParams(path.split('?')[1]);requests.push(query);
        if(query.get('export')==='1')return {export_phone:manager,rows:Array.from({length:55},()=>({
          started_at:'2026-11-23 14:00:00',user_id:'a',lastname:'Client',phone:'0550123456',
          direction:'inbound',history_status:'ANSWERED',talk_duration:32
        }))};
        return {rows:[{started_at:'2026-11-23 14:00:00',user_id:'a',lastname:'Client',
          prospect_id:12,phone:'0550123456',direction:'inbound',call_status:'ANSWERED',talk_duration:32},
          {started_at:'2026-11-23 14:05:00',user_id:'',phone:'0550000010',direction:'inbound',
            call_status:'ANSWERED',history_status:'SYSTEM_ANSWER',talk_duration:3}],has_more:true};
      }
    });
    vm.runInContext(part('const h =','async function api(')+part('function callHistoryPage()','function recordingsPage()'),ctx);
    vm.runInContext('callHistoryPage()',ctx);
    await tick();
    assert.equal(!!document.querySelector('[aria-label=Commercial]'),manager);
    assert.equal([...document.querySelectorAll('th')].some(th=>/^Commercial( [↑↓])?$/.test(th.textContent)),manager);
    document.querySelector('[aria-label=Client]').value='Client Exemple';
    const number=document.querySelector('[aria-label="Numéro de téléphone"]');
    assert.equal(!number,role==='lecture');  // numéros masqués : pas de recherche par numéro
    if(number)number.value='0550';
    if(manager)document.querySelector('[aria-label=Commercial]').value='a';
    document.querySelector('form').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));
    await tick();
    assert.equal(requests.at(-1).get('client'),'Client Exemple');
    assert.equal(requests.at(-1).get('number'),number?'0550':'');
    assert.equal(requests.at(-1).get('user'),manager?'a':'');
    [...document.querySelectorAll('th button')].find(button=>button.textContent==='Durée parlée').click();
    await tick();
    assert.equal(requests.at(-1).get('sort'),'duration');
    assert.equal(requests.at(-1).get('dir'),'asc');
    assert.match(main.textContent,/Répondu/);
    const standard=[...main.querySelectorAll('tbody tr')].find(row=>row.textContent.includes('0550000010'));
    assert.match(standard.textContent,/Standard \/ décroché commercial non confirmé/);
    assert.doesNotMatch(standard.textContent,/Répondu/);
    [...main.querySelectorAll('button')].find(button=>button.textContent==='Exporter Excel').click();
    await tick();
    assert.equal(requests.at(-1).get('export'),'1');
    assert.equal(requests.at(-1).get('client'),'Client Exemple');
    assert.equal(requests.at(-1).get('sort'),'duration');
    const [[file,name]]=downloads;
    assert.match(name,/\.xlsx$/);
    const sheet=file.Sheets['Détail des appels'];
    const records=xlsx.utils.sheet_to_json(sheet,{header:1});
    assert.equal(records.length,56);
    assert.equal(records[0].includes('Téléphone'),manager);
    for(const label of ['Type de demande','Qualification','Note de l’appel','Qualité','Évalué par'])assert.ok(records[0].includes(label),label);
    const dateCell=sheet['A2'];
    assert.equal(dateCell.t,'n');  // date Excel (nombre au format date), pas du texte
    assert.equal(dateCell.z,'dd/mm/yyyy hh:mm:ss');
    assert.equal(xlsx.SSF.format(dateCell.z,dateCell.v),'23/11/2026 14:00:00');
    assert.equal(!!file.Sheets['Résumé par commercial'],manager);
    if(manager){const sum=xlsx.utils.sheet_to_json(file.Sheets['Résumé par commercial'],{header:1});assert.equal(sum[1][0],'Jeanne');assert.equal(sum[1][1],55);}
    if(manager)assert.equal(records[1][records[0].indexOf('Téléphone')],'0550123456');
    dom.window.close();
  }
});

test('commercial can open and save the real new-client form manually and after an incoming call', async () => {
  const dom = new JSDOM('<main></main>', {url:'https://cloud.example.test'});
  const {document} = dom.window;
  const root = document.querySelector('main');
  const created = [], opened = [];
  let rows = [];
  const ctx = vm.createContext({
    document, Node:dom.window.Node, root, setTimeout, tab:'nouveaux', callGuide:async()=>{},
    dirtyChecks:new Map(), me:{can:{create:true,assign:false},fields:[
      {key:'lastname',label:'Nom',builtin:true,required:true},
      {key:'phone',label:'Téléphone',type:'tel',builtin:true}
    ]},
    show:(...children)=>root.replaceChildren(...children),
    detail:id=>opened.push(id),
    api:async (path, options)=>{
      if(path==='/yeastar/runtime')return {enabled:true,extension:'1029'};
      if(path.startsWith('/yeastar/incoming'))return {rows};
      if(path==='/prospects' && options.method==='POST'){
        created.push({...options.body});
        return {id:created.length};
      }
      throw new Error(path);
    }
  });
  vm.runInContext(part('const h =','async function api(')+part('const fval =','// Agenda, client chronicle')+
    part('let yeastarRuntime=','function yeastarRecordingsCard(')+part('async function addForm(','const skel'),ctx);
  await vm.runInContext('addForm()',ctx);
  assert.equal(root.querySelector('[data-k="phone"]').value,'');
  root.querySelector('[data-k="lastname"]').value='Création manuelle';
  root.querySelector('.crm-new-client button').click();
  await tick();
  assert.deepEqual(created[0],{lastname:'Création manuelle',phone:''});
  assert.deepEqual(opened,[1]);
  root.replaceChildren();

  await vm.runInContext('refreshYeastarRuntime()',ctx);
  rows=[{id:1,call_id:'new-client',phone:'0550123456',direction:'inbound',state:'RING',known:false}];
  await vm.runInContext('pollYeastar()',ctx);
  assert.equal(root.querySelector('.crm-new-client'),null);
  rows=[{...rows[0],id:2,state:'ANSWERED'}];
  await vm.runInContext('pollYeastar()',ctx);
  assert.equal(root.querySelector('[data-k="phone"]').value,'0550123456');
  root.querySelector('[data-k="lastname"]').value='Client appelant';
  root.querySelector('.crm-new-client button').click();
  await tick();
  assert.deepEqual(created[1],{lastname:'Client appelant',phone:'0550123456',origin:'appel'});
  assert.deepEqual(opened,[1,2]);
  dom.window.close();
});

test('editing an existing client submits only the changed fields and the current revision', async () => {
  const dom = new JSDOM('<main></main>');
  const {document} = dom.window;
  const requests = [];
  const ctx = vm.createContext({
    document, Node:dom.window.Node, CustomEvent:dom.window.CustomEvent, fmt:String, ro:false, id:42,
    me:{can:{assign:false},fields:[
      {key:'lastname',label:'Nom',builtin:true}, {key:'firstname',label:'Prénom',builtin:true}
    ]},
    p:{lastname:'Ancien',firstname:'Jeanne',remarque:'',created_at:1},
    d:{edit_revision:'initial'},
    api:async (path, options)=>{
      requests.push([path,{...options.body}]);
      return {edit_revision:'updated'};
    }
  });
  vm.runInContext(part('const h =','async function api(')+part('const fval =','// Agenda, client chronicle')+
    part("  const imsg = h('div', {class:'err'});",'  // Navigation dans la dernière liste affichée')+
    '\ndocument.querySelector("main").append(info);',ctx);
  document.querySelector('[data-k="lastname"]').value='Nouveau';
  [...document.querySelectorAll('button')].find(b=>b.textContent==='Enregistrer les informations').click();
  await tick();
  assert.deepEqual(requests,[['/prospects/42/update',{lastname:'Nouveau',_base_note:'',_edit_revision:'initial'}]]);
  assert.equal(vm.runInContext('d.edit_revision',ctx),'updated');
  dom.window.close();
});

test('pilotage refreshes at the chosen interval, remembers it and can be disabled',async()=>{
 const dom=new JSDOM('<main></main>',{url:'https://cloud.example.test',pretendToBeVisual:true}),document=dom.window.document,root=document.querySelector('main');
 let now=0,calls=0,timer;
 const ctx=vm.createContext({document,window:dom.window,Node:dom.window.Node,URLSearchParams,localStorage:dom.window.localStorage,Date:class extends Date{static now(){return now;}},
  setInterval:f=>{timer=f;return 1;},clearInterval:()=>{},me:{uid:'m',scope_teams:true,can:{}},show:p=>root.replaceChildren(p),api:async()=>{calls++;throw new Error('x');}});
 vm.runInContext(part('const h =','async function api(')+part('function pilotagePage()','function dashboardPeriodFilter('),ctx);
 vm.runInContext('pilotagePage()',ctx);await tick();
 assert.match(root.querySelector('h2').textContent,/Mes équipes seulement/);
 const at=async minutes=>{now=minutes*60000;timer();await tick();return calls;};
 assert.equal(calls,1);assert.equal(await at(4),1);assert.equal(await at(5),2);
 const every=root.querySelector('[aria-label="Actualisation automatique"]');
 every.value='30';every.onchange();assert.equal(await at(20),2);assert.equal(await at(35),3);
 every.value='0';every.onchange();assert.equal(await at(500),3);
 vm.runInContext('pilotagePage()',ctx);assert.equal(root.querySelector('[aria-label="Actualisation automatique"]').value,'0');
});

test('pilotage exports summary, workload and the full open list to Excel', async () => {
  const dom=new JSDOM('<main></main>');
  const {document,Node}=dom.window, root=document.querySelector('main');
  const queries=[], sheets={};
  const XLSX={utils:{book_new:()=>({}),aoa_to_sheet:rows=>rows,book_append_sheet:(book,rows,name)=>{sheets[name]=rows;}},
    writeFile:(book,name)=>{sheets.file=name;}};
  const rows=[{uid:'a',name:'Alice',status:'online',incoming:2,outgoing:5,outgoing_answered:3,outgoing_no_answer:1,pending:3,processed:4,late:2}];
  const ctx=vm.createContext({document,Node,URLSearchParams,setInterval:()=>0,clearInterval:()=>{},window:{XLSX},
    me:{uid:'manager',can:{export:true,pilotage_details:true}},show:page=>root.replaceChildren(page),fmt:String,ST:{},detail:()=>{},
    api:async path=>{
      const query=new URLSearchParams(path.split('?')[1]);queries.push(query);
      if(query.has('detail')) return {rows:Array.from({length:query.get('export')?60:1},(_, i)=>({at:i+1,phone:'0550',total_seconds:3,
        outcome:'outgoing_answered',client:'',caller:'X'})),total:60,range:{from:'2026-11-01',to:'2026-11-26'},export_phone:false};
      return {answered:1,missed:0,inbound:1,outbound:60,outgoing_answered:60,outgoing_no_answer:0,outgoing_other:0,
        series:[],timezone:'Africa/Algiers',objective:{current:0,target:0,previous:0},range:{from:'2026-11-01',to:'2026-11-26'},
        teams:[],agents:rows,rows};
    }
  });
  vm.runInContext(part('const h =','async function api(')+part('function pilotagePage()','function dashboardPeriodFilter('),ctx);
  vm.runInContext('pilotagePage()',ctx);
  await tick();
  [...root.querySelectorAll('.pilotage-kpis button')].find(button=>button.textContent.startsWith('Sortants aboutis')).click();
  await tick();
  [...root.querySelectorAll('button')].find(button=>button.textContent==='Exporter Excel').click();
  await tick();
  assert.equal(queries.at(-1).get('export'),'1');
  assert.equal(queries.at(-1).get('detail'),'outgoing_answered');
  const same=(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b));
  same(sheets['Synthèse'].find(row=>row[0]==='Sortants aboutis'),['Sortants aboutis',60]);
  same(sheets['Par commercial'][1],['Alice','Connecté au CRM',2,5,3,1,0,3,4,2]);
  const list=sheets['Sortants aboutis'];
  assert.equal(list.length,61);
  assert.ok(!list[0].includes('Numéro'));
  same(list[0],['Date','Durée totale (s)','Résultat','Dossier','Appelant']);
  same(list[1],['1',3,'Abouti','','X']);
  assert.equal(sheets.file,'callcrm_pilotage_2026-11-01_2026-11-26.xlsx');
  dom.window.close();
});

test('pilotage renders calls, progress and a sortable workload with team and period filters', async () => {
  const dom=new JSDOM('<main></main>');
  const {document,Node,Event}=dom.window, root=document.querySelector('main');
  const queries=[];
  const rows=[{uid:'a',name:'Alice',status:'online',incoming:2,outgoing:5,pending:3,processed:4,late:2},
    {uid:'b',name:'Brahim',status:'pause',incoming:5,outgoing:2,pending:7,processed:6,late:1}];
  const ctx=vm.createContext({document,Node,URLSearchParams,setInterval:()=>0,clearInterval:()=>{},
    me:{uid:'manager',can:{pilotage_details:true}},show:page=>root.replaceChildren(page),fmt:String,ST:{interesse:'Intéressé'},detail:()=>root.replaceChildren(),
    api:async path=>{
      const query=new URLSearchParams(path.split('?')[1]);queries.push(query);
      if(query.has('detail')) {
        const rows=query.get('detail')==='processed' ? [{at:200,client:'Dossier de test',agent:'Brahim',result:'interesse',prospect_id:7}]
          : [{at:100,phone:'0550000000',ring_seconds:query.get('detail')==='missed'?4:2,total_seconds:12,
            callback_state:'attempted',agent:'Brahim',client:'Dossier à rappeler',prospect_id:12,caller:'Appelant de test',reason:'short_ring',
            answered_by:query.get('detail')==='inbound'?'Brahim':'',
            outcome:{inbound:'answered',outbound:'outgoing_other',outgoing_answered:'outgoing_answered',
              outgoing_no_answer:'outgoing_no_answer',outgoing_other:'outgoing_other'}[query.get('detail')]}];
        const range=query.get('detail')==='closure_window' ? {label:'19/11/2026 16:30 → 22/11/2026 08:30'}
          : {from:'2026-11-01',to:'2026-11-03'};
        return {rows,total:1,range};
      }
      return {answered:7,missed:3,inbound:11,outbound:8,outgoing_answered:4,outgoing_no_answer:2,outgoing_other:2,series:[{slot:1763899200,label:'09',answered:7,missed:3,lost:1}],timezone:'Africa/Algiers',
        closure_window:{count:1,range:{label:'19/11/2026 16:30 → 22/11/2026 08:30'}},
        objective:{current:12,target:20,previous:9},range:{from:'2026-11-23',to:'2026-11-23'},
        teams:[{id:'e1',label:'Équipe 1'}],agents:rows,rows};
    }
  });
  vm.runInContext(part('const h =','async function api(')+part('function pilotagePage()','function dashboardPeriodFilter('),ctx);
  vm.runInContext('pilotagePage()',ctx);
  await tick();
  assert.match(root.textContent,/70 %/);
  assert.match(root.querySelector('.pilotage-kpis').textContent,/Sortants aboutis4.*Sortants sans réponse2/);
  assert.match(root.textContent,/12 \/ 20 appels consignés/);
  [...root.querySelectorAll('.pilotage-kpis button')].find(button=>button.textContent.startsWith('Hors horaires')).click();
  await tick();
  assert.equal(queries.at(-1).get('detail'),'closure_window');
  assert.match(root.querySelector('.crm-pilotage-details').textContent,/19\/11\/2026 16:30 → 22\/11\/2026 08:30/);
  const sort=[...root.querySelectorAll('thead button')].find(button=>button.textContent==='Rappels en retard');
  sort.click();
  assert.equal(root.querySelector('tbody th').textContent,'Brahim');
  const team=root.querySelector('[aria-label="Équipe"]');
  team.value='e1';team.dispatchEvent(new Event('change'));
  await tick();
  assert.equal(queries.at(-1).get('team'),'e1');
  const agent=root.querySelector('[aria-label="Commercial"]');
  agent.value='b';agent.dispatchEvent(new Event('change'));
  await tick();
  assert.equal(queries.at(-1).get('agent'),'b');
  const period=root.querySelector('[aria-label="Période"]');
  period.value='custom';period.dispatchEvent(new Event('change'));
  const dates=root.querySelectorAll('input[type="date"]');
  dates[0].value='2026-11-01';dates[1].value='2026-11-03';
  root.querySelector('form').dispatchEvent(new Event('submit',{cancelable:true}));
  await tick();
  assert.equal(queries.at(-1).get('from'),'2026-11-01');
  assert.equal(queries.at(-1).get('to'),'2026-11-03');
  assert.ok([...root.querySelectorAll('.pilotage-kpis .pilotage-metric')].some(card=>card.textContent.startsWith('Total des appels')),'total des appels affiché');
  assert.ok([...root.querySelectorAll('.crm-pilotage-filters option')].some(o=>o.value==='yesterday'&&o.textContent==='Hier'),'filtre Hier');
  for(const [label,kind,expected] of [
    ['Appels manqués','missed','4 s'],['Appels perdus','lost','2 s'],['Dossiers traités','processed','Dossier de test'],
    ['Appels reçus','inbound','Décroché'],['Appels sortants','outbound','Occupé ou échec'],
    ['Sortants aboutis','outgoing_answered','Abouti'],['Sortants sans réponse','outgoing_no_answer','Sans réponse'],
    ['Sortants occupés ou en échec','outgoing_other','Occupé ou échec']
  ]) {
    [...root.querySelectorAll('.pilotage-kpis button')].find(button=>button.textContent.startsWith(label)).click();
    await tick();
    const query=queries.at(-1);
    assert.equal(query.get('detail'),kind);
    assert.equal(query.get('period'),'custom');
    assert.equal(query.get('team'),'e1');
    assert.equal(query.get('agent'),'b');
    assert.equal(query.get('from'),'2026-11-01');
    assert.equal(query.get('to'),'2026-11-03');
    const panel=root.querySelector('.crm-pilotage-details');
    assert.equal(panel.hidden,false);
    assert.equal(panel.querySelector('h3').textContent,label);
    assert.ok(panel.querySelector('tbody').textContent.includes(expected));
    if(kind==='missed')assert.match(panel.textContent,/Dossier à rappeler.*Brahim.*Rappel tenté/);
    if(kind==='lost')assert.match(panel.textContent,/Sonnerie de moins de 4 s/);
    if(['inbound','outbound'].includes(kind)){
      assert.match(panel.querySelector('thead').textContent,/DossierAppelant/);
      assert.match(panel.querySelector('tbody').textContent,/Appelant de test/);
      assert.ok([...panel.querySelectorAll('tbody button')].some(button=>button.textContent==='0550000000'));
    }
    if(kind==='inbound'){
      const responder=[...panel.querySelectorAll('thead button')].find(button=>button.textContent==='Répondu par');
      assert.match(panel.querySelector('tbody').textContent,/Brahim/);
      responder.click();
      await tick();
      assert.equal(queries.at(-1).get('sort'),'answered_by');
    }
    panel.querySelector('button').click();
    assert.equal(panel.hidden,true);
  }
  root.querySelector('.pilotage-bars button.missed').click();
  await tick();
  assert.equal(queries.at(-1).get('slot'),'1763899200');
  assert.equal(queries.at(-1).get('detail'),'missed');
  assert.match(root.querySelector('.crm-pilotage-details h3').textContent,/09 h – 10 h/);
  [...root.querySelectorAll('.crm-pilotage-details thead button')].find(button=>button.textContent==='Durée totale').click();
  await tick();
  assert.equal(queries.at(-1).get('sort'),'total_seconds');
  assert.equal(queries.at(-1).get('dir'),'asc');
  assert.equal(queries.at(-1).get('slot'),'1763899200');
  assert.equal(queries.at(-1).get('offset'),'0');
  root.querySelector('.crm-pilotage-details th[aria-sort="ascending"] button').click();
  await tick();
  assert.equal(queries.at(-1).get('dir'),'desc');
  const beforeRefresh=queries.length;
  dates[0].value='';
  [...root.querySelectorAll('button')].find(button=>button.textContent==='Actualiser').click();
  await tick();
  assert.equal(queries.length,beforeRefresh+2);
  assert.equal(queries[beforeRefresh].get('from'),'2026-11-01');
  assert.equal(queries[beforeRefresh].get('team'),'e1');
  assert.equal(queries[beforeRefresh].get('agent'),'b');
  assert.equal(queries.at(-1).get('slot'),'1763899200');
  assert.equal(queries.at(-1).get('sort'),'total_seconds');
  assert.equal(root.querySelector('.crm-pilotage-details').hidden,false);
  [...root.querySelectorAll('.crm-pilotage-details button')].find(button=>button.textContent==='Dossier à rappeler').click();
  vm.runInContext('pilotagePage()',ctx);
  await tick();
  assert.equal(queries.at(-1).get('slot'),'1763899200');
  assert.equal(queries.at(-1).get('sort'),'total_seconds');
  assert.equal(queries.at(-1).get('dir'),'desc');
  assert.equal(queries.at(-1).get('team'),'e1');
  assert.equal(queries.at(-1).get('agent'),'b');
  assert.equal(root.querySelector('[aria-label="Période"]').value,'custom');
  assert.equal(root.querySelector('[aria-label="Équipe"]').value,'e1');
  assert.equal(root.querySelector('[aria-label="Commercial"]').value,'b');
  assert.equal(root.querySelector('.crm-pilotage-details').hidden,false);
  dom.window.close();
});

test('server-paged journal keeps one column toolbar across repeated sorts', async () => {
  const dom=new JSDOM('<main><div style="overflow-x:auto"><div id="journal"></div></div></main>');
  const {document,Node,MutationObserver}=dom.window,root=document.querySelector('main');
  const ctx=vm.createContext({document,Node,MutationObserver,root,
    tblStore:{get:(_key,defaults)=>defaults,set:()=>{}}});
  vm.runInContext(part('const h =','async function api(')+source.slice(source.indexOf('const tableCleanup ='),source.lastIndexOf('})();')),ctx);
  vm.runInContext(`
    const journal=document.querySelector('#journal');
    let desc=false;
    function render() {
      journal.replaceChildren(h('table',{'data-server-paged':'1'},
        h('thead',{},h('tr',{},h('th',{onclick:()=>{desc=!desc;render();}},'Date '+(desc?'▼':'▲')),h('th',{},'Client'))),
        h('tbody',{},h('tr',{},h('td',{},desc?'20':'10'),h('td',{},'Test')))));
    }
    render();
  `,ctx);
  await tick();
  for(let i=0;i<4;i++){
    root.querySelector('th').click();
    await tick();
    assert.equal(root.querySelectorAll('.crm-tbl-tools').length,1);
    assert.equal(root.querySelectorAll('.crm-tbl-pager').length,1);
    assert.equal(root.querySelector('tbody td').textContent,i%2===0?'20':'10');
  }
  root.querySelector('#journal').replaceChildren(document.createElement('p'));
  await tick();
  assert.equal(root.querySelectorAll('.crm-tbl-tools,.crm-tbl-pager').length,0);
  dom.window.close();
});

test('journal displays verified call direction and opens the client once', async () => {
  const dom=new JSDOM('<main></main>',{url:'https://cloud.example.test'});
  const {document,Node,localStorage}=dom.window;
  const box=document.querySelector('main'), opened=[];
  const ctx=vm.createContext({document,Node,localStorage,URLSearchParams,box,fmt:String,nm:r=>r.lastname,
    td:(...children)=>{const cell=document.createElement('td');cell.append(...children);return cell;},
    badge:String,detail:id=>opened.push(id),api:async()=>({total:3,rows:[
      {prospect_id:1,lastname:'Client entrant',call_direction:'inbound',created_at:1},
      {prospect_id:2,lastname:'Client sortant',call_direction:'outbound',created_at:2},
      {prospect_id:3,lastname:'Client ancien',call_direction:null,created_at:3}
    ].map(r=>({...r,user_name:'Agent',phone:'0550123456',result:'interesse'}))})});
  vm.runInContext(part('const h =','async function api(')+part('  let jp = null','  let jt;'),ctx);
  await vm.runInContext('jp=new URLSearchParams();jload()',ctx);
  assert.ok([...box.querySelectorAll('th')].some(th=>th.textContent.startsWith('Sens')));
  assert.deepEqual([...box.querySelectorAll('tbody tr')].map(r=>r.cells[1].textContent),['Entrant','Sortant','Indéterminé']);
  [...box.querySelectorAll('tbody button')].find(button=>button.textContent==='Client entrant').click();
  assert.deepEqual(opened,[1]);
  dom.window.close();
});

test('client workspace opens on Suivi and preserves editing, classification and audio across tabs', async () => {
  const dom=new JSDOM('<main></main>',{url:'https://crm.example.test'});
  const {document,Node,CustomEvent}=dom.window, root=document.querySelector('main');
  const prospect={id:7,lastname:'Test',phone:'0550123456',status:'interesse',created_at:1};
  const requests=[], rated=[], financing=[];
  const ctx=vm.createContext({
    document,Node,CustomEvent,window:dom.window,root,Date,API:'/api',
    me:{role:'commercial',can:{call:true},sms:{enabled:true},fields:[{key:'lastname',label:'Nom',builtin:true},{key:'remarque',label:'Commentaire',builtin:true,type:'textarea'}]},
    ST:{interesse:'Intéressé',rappel:'À rappeler'},STD:{rappel:{callback:true}},RES:['interesse','rappel'],STC:{},
    ficheList:{ids:[]},KINDS:{},tab:'nouveaux',callBusy:{pid:null,until:0},ficheKeys:null,dirtyChecks:new Map(),
    qualityEval:r=>rated.push(r.id),bankLoanPage:p=>financing.push(p.id),fmt:String,inkOn:()=>'',nm:p=>p.lastname,srcBadge:()=>'',badge:k=>document.createTextNode(k),
    canLeave:()=>true,sessionBar:()=>'',waCanContact:()=>true,waCanSend:()=>true,waOf:()=>null,
    show:(...nodes)=>root.replaceChildren(...nodes),watchEdits:()=>{},callDone:()=>{},
    chronology:()=>document.createElement('details'),clientNextAppointment:()=>'',attemptsBox:()=>'',
    yeastarRecordingsCard:()=>{const d=document.createElement('details');d.append(document.createElement('summary'));return d;},
    prospectProductsCard:()=>document.createTextNode('Catalogue'),collectCard:()=>document.createTextNode('Demander des pièces'),
    documentsCard:()=>document.createTextNode('Pièces reçues'),
    api:async (path,options)=>{
      if(path==='/prospects/7')return {prospect,calls:[{result:'interesse',created_at:2,note:'Note précédente'}]};
      if(path.endsWith('/timeline?kind=note'))return {rows:[]};
      if(path.endsWith('/yeastar-recordings'))return {rows:[{id:22,state:'ready',can_evaluate:true,started_at:'30 nov.',user_name:'Lina'}]};
      if(path.endsWith('/call')){requests.push(options.body);prospect.status=options.body.result;return {};}
      throw new Error(path);
    }
  });
  vm.runInContext(part('const h =','async function api(')+part('const fval =','// Agenda, client chronicle')+
    part('const canUseBankLoan =','const bankLoanFactor =')+part('function clientWorkspace(','function agenda(')+part('async function detail(','/* ───────── Appels manqués'),ctx);
  await vm.runInContext('detail(7)',ctx);
  const tabs=[...root.querySelectorAll('[role=tab]')],panels=[...root.querySelectorAll('[role=tabpanel]')];
  assert.deepEqual(tabs.map(tab=>tab.textContent),['Suivi','Produits','Documents']);
  assert.deepEqual(panels.map(panel=>panel.hidden),[false,true,true]);
  const info=root.querySelector('.crm-client-strip');
  assert.ok(info.previousElementSibling.classList.contains('crm-outcome'));
  [...root.querySelectorAll('.crm-hero-actions button')].find(b=>b.textContent==='Simulateur bancaire').click();
  assert.deepEqual(financing,[7]);
  assert.equal(info.nextElementSibling.getAttribute('role'),'tablist');
  assert.equal(root.querySelector('.crm-info-edit').hidden,false);
  assert.equal(info.querySelector('.crm-info-toggle'),null);
  assert.ok(info.querySelector('.crm-client-edit-grid > label.full:last-child textarea[data-k=remarque]'));
  assert.equal(info.querySelector('.crm-card-head button').textContent,'Enregistrer les informations');
  const name=root.querySelector('[data-k=lastname]');name.value='Saisie en cours';
  const collapse=info.querySelector('[aria-controls=client-info-body]');
  collapse.click();assert.equal(name.closest('.crm-info-edit').hidden,true);
  assert.equal(collapse.getAttribute('aria-expanded'),'false');
  collapse.click();assert.equal(name.closest('.crm-info-edit').hidden,false);
  assert.equal(name.value,'Saisie en cours');

  tabs[2].click();assert.match(panels[2].textContent,/Pièces reçues/);
  tabs[1].click();assert.equal(panels[1].textContent,'Catalogue');
  assert.equal(info.hidden,false);
  assert.equal(info.closest('[role=tabpanel]'),null);
  assert.equal(root.querySelector('.crm-client-products-panel:not([hidden])'),panels[1]);
  assert.equal(name.value,'Saisie en cours');
  assert.equal(root.querySelector('audio').getAttribute('src'),'/api/yeastar/recordings/22/audio');
  assert.ok(root.querySelector('.crm-btn-sms:not([hidden])'));
  [...root.querySelectorAll('button')].find(b=>b.textContent==='Noter l’appel').click();
  assert.deepEqual(rated,[22]);
  tabs[0].click();assert.equal(panels[1].hidden,true);
  [...root.querySelectorAll('button')].find(b=>b.textContent==='Voir tous les enregistrements').click();
  assert.equal(root.querySelectorAll('.crm-client-tab-panel details[open]').length,1);
  [...root.querySelectorAll('button')].find(b=>b.textContent==='Planifier un rappel').click();
  assert.ok(root.querySelector('.crm-outcome-form input[type=datetime-local]').value);
  [...root.querySelectorAll('.crm-outcome-form button')].find(b=>b.textContent==='Enregistrer').click();
  await tick();
  assert.equal(requests[0].result,'rappel');
  assert.ok(requests[0].callback_at);
  assert.equal(root.querySelector('.crm-hero h2').textContent,'Test');
  dom.window.close();
});

test('dossier tabs combine filters with their status and reset them',async()=>{
  const dom=new JSDOM('<main></main>'),w=dom.window,root=w.document.querySelector('main');
  const queries=[],exportQueries=[],archiveRequests=[];
  const ctx=vm.createContext({document:w.document,Node:w.Node,Event:w.Event,URLSearchParams,
    API:'/api',tok:()=>'',fetch:async path=>{exportQueries.push(new URL(path,'https://example.test'));return {ok:false,status:413,json:async()=>({error:'Affinez les filtres.'})};},
    me:{can:{all:true,export:true,archive:true},sms:{bulk:true},commerciaux:[],groups:[],options:{c2:['Motos'],c3:['Salarié'],c5:['Alger']}},
    KINDS:{archives:{all:true,archived:true,t:'Archivés'},tous:{all:true,t:'Tous'},st_interesse:{status:'interesse',t:'Intéressé'},rappels:{rappels:1,t:'À rappeler'}},SOURCES:{import:'Import Excel'},ST:{rappel:'À rappeler'},STD:{rappel:{callback:true}},
    filt:{},sel:new Set(),sortBy:{k:'',d:'desc'},pageSize:10,ficheList:{},window:w,
    skel:()=>'',rowHead:()=>w.document.createElement('header'),dossierTabs:()=>'',listGridColumns:()=>'',
    show:(...nodes)=>root.replaceChildren(...nodes),smsDialog:()=>{},
    confirm:()=>true,row:()=>w.document.createElement('div'),
    api:async (path,options)=>{
      if(path==='/prospects/archive'){archiveRequests.push(JSON.parse(JSON.stringify(options.body)));return {changed:2,ignored:0};}
      queries.push(new URLSearchParams(path.split('?')[1]));return {rows:[{id:1},{id:2}],total:2};
    }});
  vm.runInContext(part('const h =','/** Origine du prospect')+part('function multi(','function statusChart(')+part('async function list(','/** Liste des dossiers (grille)'),ctx);
  await vm.runInContext("list('tous')",ctx);
  root.querySelector('[aria-label=Wilayas] input').click();
  root.querySelector('[aria-label="Types d’emploi"] input').click();
  const change=(label,value)=>{const el=root.querySelector('[aria-label="'+label+'"]');el.value=value;el.dispatchEvent(new w.Event('change'));};
  change('Échéance du rappel','late');change('Traitement','done');change('Produit renseigné','yes');
  const start=root.querySelector('input[type=date]');start.value='2026-11-24';start.dispatchEvent(new w.Event('change'));
  await tick();
  assert.equal(queries.at(-1).get('wilaya'),'Alger');
  assert.equal(queries.at(-1).get('emploi'),'Salarié');
  assert.equal(queries.at(-1).get('recall'),'late');
  assert.ok(Number(queries.at(-1).get('reg_from'))>0);
  await vm.runInContext("list('st_interesse')",ctx);
  assert.equal(queries.at(-1).get('status'),'interesse');
  assert.equal(queries.at(-1).get('wilaya'),'Alger');
  assert.equal(queries.at(-1).get('follow'),'done');
  assert.equal(queries.at(-1).get('product_state'),'yes');
  [...root.querySelectorAll('button')].find(b=>b.textContent==='Exporter Excel').click();
  await tick();
  assert.equal(exportQueries[0].pathname,'/api/prospects/export');
  assert.equal(exportQueries[0].searchParams.get('status'),'interesse');
  assert.equal(exportQueries[0].searchParams.get('wilaya'),'Alger');
  assert.equal(exportQueries[0].searchParams.get('dir'),'desc');
  assert.equal(exportQueries[0].searchParams.has('limit'),false);
  assert.match(root.textContent,/Affinez les filtres/);
  await vm.runInContext("list('rappels')",ctx);
  assert.equal(queries.at(-1).get('rappels'),'1');
  assert.equal(queries.at(-1).get('recall'),'late');
  assert.equal(root.querySelector('[aria-label="Échéance du rappel"] option[value=none]'),null);
  [...root.querySelectorAll('button')].find(b=>b.textContent==='Réinitialiser les filtres').click();
  await tick();
  for(const key of ['wilaya','emploi','recall','follow','product_state','reg_from'])assert.equal(queries.at(-1).get(key),'');
  root.querySelector('input[title="Tout cocher (page)"]').click();
  [...root.querySelectorAll('button')].find(b=>b.textContent==='Archiver la sélection').click();
  await tick();
  assert.deepEqual(archiveRequests[0],{ids:[1,2],archived:true});
  await vm.runInContext("list('archives')",ctx);
  assert.equal(queries.at(-1).get('archived'),'1');
  root.querySelector('input[title="Tout cocher (page)"]').click();
  [...root.querySelectorAll('button')].find(b=>b.textContent==='Réactiver la sélection').click();
  await tick();
  assert.deepEqual(archiveRequests[1],{ids:[1,2],archived:false});
  dom.window.close();
});
