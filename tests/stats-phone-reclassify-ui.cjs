const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {JSDOM}=require('jsdom');
// Statistiques : résultats saisis, appels du standard et fiches traitées côte à côte.
// Service qualité : changer la qualification d'une fiche sans le droit d'appeler.
const tick=()=>new Promise(r=>setTimeout(r,80));
const statuses=[{key:'nouveau',label:'Nouveau',color:'#888888',active:true},{key:'non',label:'Non éligible',color:'#888888',result:true,active:true,reason:true,reason_options:['CDD']}];
function app(can){
 const dom=new JSDOM('<head></head><body><div id="callcrm" data-api="/api"></div></body>',{url:'http://localhost/',pretendToBeVisual:true,runScripts:'outside-only'}),w=dom.window,posts=[];
 const reply=(url,o)=>{
  const path=url.replace('/api','').split('?')[0];
  if(o.method==='POST'&&path.endsWith('/reclassify')){posts.push(JSON.parse(o.body));return {ok:true};}
  if(path==='/me')return {uid:'u',role:'superviseur',can:{view:true,all:true,...can},statuses,fields:[],commerciaux:[{uid:'ali',name:'Ali'},{uid:'sara',name:'Sara'}],groups:[],options:{c2:[]},prefs:{}};
  if(path==='/stats/phone')return {total:99,agents:{ali:96,sara:3}};
  if(path==='/stats')return {status:[],calls:[{user_id:'ali',result:'non',n:'80'}],cases:{ali:74},today:{},reasons:[],times:[],users:[],sources:[]};
  if(path==='/prospects/5')return {prospect:{id:5,firstname:'Ali',lastname:'B',status:'nouveau',phone:'05',extra:{},created_at:1},calls:[],edit_revision:'r'};
  return /prospects$|journal$/.test(path)?{rows:[],total:0}:[];
 };
 Object.assign(w,{fetch:async(url,o={})=>({ok:true,status:200,json:async()=>structuredClone(reply(String(url),o))}),setInterval:()=>0,alert:()=>{},confirm:()=>true,scrollTo:()=>{}});
 vm.runInContext(fs.readFileSync('callcrm/js/app.js','utf8').replace('async function detail(id) {','window.__detail=id=>detail(id);window.__stats=()=>stats();\nasync function detail(id) {'),dom.getInternalVMContext());
 return {w,posts};
}
test('callcrm: statistiques, trois compteurs',async()=>{
 const {w}=app({}); await tick(); await w.__stats(); await tick();
 const kpi=t=>[...w.document.querySelectorAll('.stats-kpi')].find(k=>k.querySelector('span').textContent===t)?.querySelector('strong').textContent;
 assert.deepEqual([kpi('Résultats saisis'),kpi('Appels téléphoniques'),kpi('Fiches traitées')],['80','99','74']);
 const table=[...w.document.querySelectorAll('table')].find(t=>/Fiches traitées/.test(t.tHead?.textContent||''));
 assert.ok(table,'tableau par commercial');
 const row=name=>[...table.tBodies[0].rows].find(r=>r.textContent.includes(name)).textContent;
 assert.match(row('Ali'),/80.*96.*74/); assert.ok(row('Sara').includes('3'),'appels sans résultat saisi affichés');
 w.close();
});
test('callcrm: le service qualité change la qualification sans appeler',async()=>{
 const {w,posts}=app({reclassify:true}); await tick(); await w.__detail(5); await tick();
 const card=w.document.querySelector('.crm-reclassify'),[status,reason]=card.querySelectorAll('select'),send=card.querySelector('button[type=submit]');
 assert.equal(w.document.querySelector('.crm-outcome'),null); assert.equal(send.disabled,true);
 status.value='non'; status.dispatchEvent(new w.Event('change')); assert.equal(reason.hidden,false); assert.equal(reason.required,true);
 reason.value='CDD'; card.querySelector('form').dispatchEvent(new w.Event('submit',{cancelable:true,bubbles:true})); await tick();
 assert.deepEqual(posts,[{from:'nouveau',status:'non',reason:'CDD',note:'',callback_at:null}]); w.close();
 const plain=app({}); await tick(); await plain.w.__detail(5); await tick();
 assert.equal(plain.w.document.querySelector('.crm-reclassify'),null,'sans le droit : consultation seule'); plain.w.close();
});
