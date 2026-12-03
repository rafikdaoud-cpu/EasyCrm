// Mes analyses : champs ajoutés au clic (équivalent du glisser-déposer), 9 graphiques, enregistrement, droit requis.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {JSDOM}=require('jsdom');
const src=fs.readFileSync('callcrm/js/app.js','utf8');
const part=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
const code=part('const h =','async function api(')+part('function sortableHeading(','let personalResultSort')+part('/* ---- Statistiques → Mes analyses','/** Rapport d\'activité : période au choix');
const tick=()=>new Promise(r=>setTimeout(r,250));
const catalog={dims:[{key:'user',label:'Commercial'},{key:'day',label:'Jour',time:true},{key:'source',label:'Source'},{key:'outcome',label:'Issue de l’appel entrant'}],
 measures:[{key:'calls_n',label:'Appels saisis',dataset:'calls',unit:''},{key:'calls_contact_rate',label:'Taux de contact',dataset:'calls',unit:'%'},{key:'in_received',label:'Appels entrants reçus',dataset:'inbound',unit:''}],
 datasets:[{key:'calls',label:'Appels saisis dans le CRM',dims:['user','day','source']},{key:'inbound',label:'Standard : appels entrants reçus',dims:['day','outcome']}],
 charts:['bar','stacked','line','area','pie','donut','table','kpi','heatmap'].map(k=>({key:k,label:k})),saved:[]};
function setup(can=true){
 const dom=new JSDOM('<main id="r"></main>',{url:'https://cloud.example.test'}),document=dom.window.document,root=document.getElementById('r');
 const calls=[];
 const ctx=vm.createContext({document,window:dom.window,Node:dom.window.Node,root,setTimeout,clearTimeout,URLSearchParams,confirm:()=>true,
  me:{can:{analytics:can}},skel:()=>document.createElement('div'),go:()=>{},show:(...n)=>root.replaceChildren(...n.flat()),
  api:async(path,opt={})=>{calls.push([path,opt]);if(path==='/analytics')return catalog;
   if(path==='/analytics/saved')return{analysis:{id:'abcdef123456',name:opt.body.name,config:opt.body.config}};
   const b=opt.body;return{x:['Ali','Sara'],series:b.series?[{key:'a',label:'Import',unit:'',data:[3,1]},{key:'b',label:'Appel',unit:'',data:[2,4]}]:b.measures.map((m,i)=>({key:m,label:m,unit:m.endsWith('rate')?'%':'',data:[10+i,20+i]})),
    totals:b.measures.map(m=>({key:m,label:m,unit:'',value:30})),rows:42,truncated:false};}});
 vm.runInContext(code,ctx);vm.runInContext('analysesPage()',ctx);return{document,calls};
}
const chip=(d,label)=>[...d.querySelectorAll('.crm-ana-chip')].find(b=>b.textContent===label);
test('constructeur : mesure, axe, couleur, 9 graphiques, enregistrement',async()=>{
 const t=setup();await tick();const d=t.document;
 assert.ok(d.querySelector('.crm-ana-zones'),'zones de dépôt');
 chip(d,'Appels saisis').click();await tick();
 assert.equal(t.calls.at(-1)[0],'/analytics/query');assert.deepEqual([...t.calls.at(-1)[1].body.measures],['calls_n']);
 assert.ok(chip(d,'Issue de l’appel entrant').classList.contains('is-off'),'dimension d’une autre source grisée');
 chip(d,'Commercial').click();[...d.querySelectorAll('.crm-ana-menu button')].find(b=>b.textContent==='Axe').click();await tick();
 assert.equal(t.calls.at(-1)[1].body.x,'user');
 for(const type of ['bar','stacked','line','area','pie','donut','table','kpi','heatmap']){
  [...d.querySelectorAll('.crm-ana-charts button')].find(b=>b.textContent===type).click();
  const out=d.querySelector('.crm-ana-out');
  assert.ok(out.querySelector(type==='table'?'table':type==='kpi'?'.crm-ana-kpi':'svg'),'rendu '+type);
 }
 chip(d,'Source').click();[...d.querySelectorAll('.crm-ana-menu button')].find(b=>b.textContent==='Couleur').click();await tick();
 assert.equal(t.calls.at(-1)[1].body.series,'source');
 chip(d,'Appels entrants reçus').click();await tick();
 assert.deepEqual([...t.calls.at(-1)[1].body.measures],['in_received'],'changer de source remplace les mesures');
 assert.equal(t.calls.at(-1)[1].body.x,'','axe incompatible retiré');
 d.querySelector('input[aria-label="Nom de l’analyse"]').value='Entrants';
 [...d.querySelectorAll('button')].find(b=>b.textContent==='Enregistrer').click();await tick();
 assert.equal(t.calls.at(-1)[0],'/analytics/saved');assert.ok(d.querySelector('.crm-ana-list').textContent.includes('Entrants'));
});
test('sans le droit : accès refusé',async()=>{const t=setup(false);await tick();assert.ok(t.document.querySelector('.err').textContent.includes('Accès refusé'));});
