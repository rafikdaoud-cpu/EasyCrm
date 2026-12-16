const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {JSDOM}=require('jsdom');
// Commercial : ses dossiers d'abord, ceux des collègues à part et signalés ; « À rappeler » sans dossiers de collègues.
const tick=()=>new Promise(r=>setTimeout(r,80));
test('callcrm: mes dossiers et dossiers de collègues',async()=>{
 const dom=new JSDOM('<head></head><body><div id="callcrm" data-api="/api"></div></body>',{url:'http://localhost/',pretendToBeVisual:true,runScripts:'outside-only'}),w=dom.window,asked=[];
 const mine={id:1,firstname:'A',lastname:'Moi',status:'nouveau',assigned_to:'u',created_at:1},other={id:2,firstname:'B',lastname:'Autre',status:'nouveau',assigned_to:'sara',assigned_to_name:'Sara',created_at:1,shared_at:1797340000};
 const reply=url=>{
  const [path,query]=url.replace('/api','').split('?'),p=new URLSearchParams(query);
  if(path==='/me')return {uid:'u',role:'commercial',can:{view:true,call:true},statuses:[{key:'nouveau',label:'Nouveau',color:'#888888',active:true},{key:'rappel',label:'À rappeler',color:'#888888',result:true,active:true,callback:true}],fields:[],commerciaux:[],groups:[],options:{},prefs:{}};
  if(path==='/presence/heartbeat')return {paused:false};
  if(path==='/prospects'){asked.push(p);const rows={mine:[mine],shared:[other],all:[mine,other]}[p.get('own')]||[];return {rows,total:rows.length,limit:10,own:p.get('rappels')?null:{mine:1,shared:1}};}
  if(path==='/prospects/2')return {prospect:{...other,extra:{}},shared:{owner:'Sara',at:1797340000},calls:[],edit_revision:'r'};
  return [];
 };
 Object.assign(w,{fetch:async url=>({ok:true,status:200,json:async()=>structuredClone(reply(String(url)))}),setInterval:()=>0,alert:()=>{},confirm:()=>true,scrollTo:()=>{}});
 vm.runInContext(fs.readFileSync('callcrm/js/app.js','utf8').replace('async function detail(id) {','window.__detail=id=>detail(id);window.__list=k=>list(k);\nasync function detail(id) {'),dom.getInternalVMContext());
 await tick(); asked.length=0; await w.__list('nouveaux'); await tick();
 const buttons=()=>[...w.document.querySelectorAll('[aria-label="Dossiers affichés"] button')];
 assert.equal(asked[0].get('own'),'mine','la liste s’ouvre sur ses dossiers');
 assert.deepEqual(buttons().map(b=>b.textContent),['Mes dossiers (1)','Dossiers de collègues (1)','Tous (2)']);
 assert.equal(w.document.querySelector('.crm-colleague'),null);
 buttons()[1].click(); await tick();
 assert.equal(asked.at(-1).get('own'),'shared'); assert.match(w.document.querySelector('.crm-colleague').textContent,/Dossier de Sara · vous avez répondu le/);
 await w.__list('rappels'); await tick(); assert.equal(buttons().length,0); assert.equal(asked.at(-1).get('own'),'');
 await w.__detail(2); await tick(); assert.match(w.document.querySelector('.crm-colleague-note').textContent,/suivi par Sara.*« À rappeler » de Sara/);
 w.close();
});
