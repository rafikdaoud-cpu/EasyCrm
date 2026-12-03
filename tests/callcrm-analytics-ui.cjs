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
 charts:['bar','stacked','line','area','pie','donut','table','kpi','heatmap'].map(k=>({key:k,label:k})),saved:[],shared:[],board:[]};
function setup(can=true,view='build',cat=catalog){
 const dom=new JSDOM('<main id="r"></main>',{url:'https://cloud.example.test'}),document=dom.window.document,root=document.getElementById('r');
 const calls=[],files=[];
 const ctx=vm.createContext({document,window:dom.window,Node:dom.window.Node,root,setTimeout,clearTimeout,URLSearchParams,confirm:()=>true,
  me:{can:{analytics:can}},window:Object.assign(dom.window,{XLSX:{utils:{book_new:()=>({}),aoa_to_sheet:a=>a,book_append_sheet:(b,s)=>{b.s=s;}},write:b=>JSON.stringify(b.s)},CRMApp:{saveFile:(u,n)=>files.push([n,u])}}),skel:()=>document.createElement('div'),go:()=>{},show:(...n)=>root.replaceChildren(...n.flat()),
  api:async(path,opt={})=>{calls.push([path,opt]);if(path==='/analytics')return cat;if(path==='/analytics/board')return{board:opt.body.cards};
   if(path==='/analytics/saved')return{analysis:{id:'abcdef123456',name:opt.body.name,config:opt.body.config}};
   const b=opt.body;return{x:['Ali','Sara'],series:b.series?[{key:'a',label:'Import',unit:'',data:[3,1]},{key:'b',label:'Appel',unit:'',data:[2,4]}]:b.measures.map((m,i)=>({key:m,label:m,unit:m.endsWith('rate')?'%':'',data:[10+i,20+i]})),
    totals:b.measures.map(m=>({key:m,label:m,unit:'',value:30})),rows:42,truncated:false};}});
 vm.runInContext(code,ctx);vm.runInContext(`analysesPage('${view}')`,ctx);return{document,calls,files};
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
 [...d.querySelectorAll('.crm-ana-charts button')].find(b=>b.textContent==='bar').click();
 const bar=d.querySelector('.crm-ana-out rect[data-tip]');assert.ok(bar,'barre avec infobulle');
 bar.dispatchEvent(new d.defaultView.MouseEvent('pointermove',{bubbles:true}));
 const bubble=d.querySelector('.crm-ana-tip');assert.equal(bubble.hidden,false);assert.equal(bubble.textContent,'calls_n · Ali : 10','série, catégorie et valeur');
 d.querySelector('.crm-ana-tipwrap').dispatchEvent(new d.defaultView.MouseEvent('pointerleave'));assert.equal(bubble.hidden,true);
 chip(d,'Source').click();[...d.querySelectorAll('.crm-ana-menu button')].find(b=>b.textContent==='Couleur').click();await tick();
 assert.equal(t.calls.at(-1)[1].body.series,'source');
 chip(d,'Appels entrants reçus').click();await tick();
 assert.deepEqual([...t.calls.at(-1)[1].body.measures],['in_received'],'changer de source remplace les mesures');
 assert.equal(t.calls.at(-1)[1].body.x,'','axe incompatible retiré');
 d.querySelector('input[aria-label="Nom de l’analyse"]').value='Entrants';
 [...d.querySelectorAll('button')].find(b=>b.textContent==='Enregistrer').click();await tick();
 assert.equal(t.calls.at(-1)[0],'/analytics/saved');assert.ok(d.querySelector('.crm-ana-list').textContent.includes('Entrants'));
});
test('export Excel et tableau de bord : affichage, déplacement, taille, retrait',async()=>{
 const t=setup();await tick();const d=t.document;
 chip(d,'Appels saisis').click();await tick();
 [...d.querySelectorAll('.crm-ana-export button')].find(b=>b.textContent.includes('Excel')).click();await tick();
 assert.equal(t.files.length,1);assert.match(t.files[0][0],/\.xlsx$/);
 const cfg={measures:['calls_n'],x:'user',series:'',filters:{},chart:'bar',period:'month'};
 const b=setup(true,'board',Object.assign({},catalog,{saved:[{id:'aaaaaaaaaaaa',name:'Un',config:cfg},{id:'bbbbbbbbbbbb',name:'Deux',config:Object.assign({},cfg,{chart:'kpi'})}],
  shared:[{id:'cccccccccccc',name:'Trois',owner:'sara',owner_name:'Sara',config:Object.assign({},cfg,{chart:'pie'})}],board:[{id:'aaaaaaaaaaaa',size:'half'},{id:'cccccccccccc',size:'half'},{id:'bbbbbbbbbbbb',size:'half'}]}));
 await tick();const bd=b.document;
 assert.equal(bd.querySelectorAll('.crm-ana-card').length,3);assert.ok(bd.querySelector('.crm-ana-card svg'),'graphique rendu');
 assert.ok(bd.querySelector('.crm-ana-card header').textContent.includes('Un'));
 bd.querySelector('button[aria-label="Déplacer après"]').click();await tick();
 assert.deepEqual(b.calls.at(-1)[1].body.cards.map(c=>c.id),['cccccccccccc','aaaaaaaaaaaa','bbbbbbbbbbbb'],'ordre enregistré');
 bd.querySelector('button[aria-label="Changer la taille"]').click();await tick();
 assert.equal(b.calls.at(-1)[1].body.cards[0].size,'full');assert.ok(bd.querySelector('.crm-ana-card.is-full'));
 bd.querySelector('button[aria-label="Retirer du tableau de bord"]').click();await tick();
 assert.equal(bd.querySelectorAll('.crm-ana-card').length,2);
});
test('tableau de bord : période et filtres modifiables sur le graphique',async()=>{
 const cfg={measures:['calls_n'],x:'user',series:'',filters:{source:['import']},chart:'bar',period:'month'};
 const b=setup(true,'board',Object.assign({},catalog,{saved:[{id:'aaaaaaaaaaaa',name:'Un',config:cfg}],board:[{id:'aaaaaaaaaaaa',size:'half'}]}));
 await tick();const d=b.document;
 const card=d.querySelector('.crm-ana-card');assert.ok(card.querySelector('.crm-ana-card-filters'),'barre de filtres');
 const per=card.querySelector('select[aria-label^="Période"]');assert.equal(per.value,'month');
 per.value='30';per.dispatchEvent(new d.defaultView.Event('change'));await tick();
 const saved=b.calls.filter(c=>c[0]==='/analytics/board').at(-1)[1].body.cards[0];assert.equal(saved.period,'30');
 assert.equal(b.calls.filter(c=>c[0]==='/analytics/query').at(-1)[1].body.from.length,10,'graphique recalculé');
 d.querySelector('button[aria-label="Retirer le filtre Source"]').click();await tick();
 assert.deepEqual({...b.calls.filter(c=>c[0]==='/analytics/board').at(-1)[1].body.cards[0].filters},{},'filtre retiré sur le tableau de bord');
 assert.deepEqual([...cfg.filters.source],['import'],'analyse d’origine inchangée');
 [...d.querySelectorAll('button')].find(x=>x.textContent.includes('Revenir aux réglages')).click();await tick();
 const back=b.calls.filter(c=>c[0]==='/analytics/board').at(-1)[1].body.cards[0];assert.equal(back.period,undefined);assert.equal(back.filters,undefined);
});
test('sans le droit : accès refusé',async()=>{const t=setup(false);await tick();assert.ok(t.document.querySelector('.err').textContent.includes('Accès refusé'));});
