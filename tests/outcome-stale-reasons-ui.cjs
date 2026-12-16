const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {JSDOM}=require('jsdom');
// Motifs modifiés pendant que la fiche est ouverte : liste rechargée après le refus, note conservée, second envoi accepté.
// « Enregistrer les informations » : un seul envoi malgré des clics répétés, aucun si rien n'a changé.
const status=reasons=>[{key:'nouveau',label:'Nouveau',color:'#888888',active:true},{key:'non',label:'Pas intéressé',color:'#888888',result:true,active:true,note:true,reason:true,reason_options:reasons}];
const tick=()=>new Promise(r=>setTimeout(r,60));
test('callcrm: fiche ouverte avec des motifs périmés',async()=>{
 const dom=new JSDOM('<head></head><body><div id="callcrm" data-api="/api"></div></body>',{url:'http://localhost/',pretendToBeVisual:true,runScripts:'outside-only'}),w=dom.window,posts=[];
 let live=status(['Ancien']);
 const field={key:'firstname',label:'Prénom',type:'text',builtin:true,hidden:false};
 const reply=(url,o)=>{
  const path=url.replace('/api','').split('?')[0];
  if(o.method==='POST'&&/\/(call|update)$/.test(path)){const body=JSON.parse(o.body);posts.push([path,body]);
   if(path.endsWith('/call')&&!live[1].reason_options.includes(body.reason))return [400,{error:'Choisissez un motif valide'}];
   return [200,{ok:true,edit_revision:'r'}];}
  if(path==='/me')return [200,{uid:'u',role:'admin',can:{view:true,call:true},statuses:live,fields:[field],commerciaux:[],options:{},prefs:{}}];
  if(path==='/prospects/5')return [200,{prospect:{id:5,firstname:'Ali',lastname:'B',status:'nouveau',extra:{},created_at:1},calls:[],edit_revision:'r'}];
  return [200,/prospects$/.test(path)?{rows:[],total:0}:[]];
 };
 Object.assign(w,{fetch:async(url,o={})=>{const [s,j]=reply(String(url),o);return {ok:s<400,status:s,json:async()=>structuredClone(j)};},setInterval:()=>0,alert:()=>{},confirm:()=>true,scrollTo:()=>{}});
 const source=fs.readFileSync('callcrm/js/app.js','utf8').replace('async function detail(id) {','window.__detail=id=>detail(id);\nasync function detail(id) {');
 vm.runInContext(source,dom.getInternalVMContext()); await tick();
 await w.__detail(5); await tick();
 const $=s=>w.document.querySelector(s),button=t=>[...w.document.querySelectorAll('button')].find(b=>b.textContent===t);
 const info=button('Enregistrer les informations'); assert.ok(info,'fiche affichée');
 info.click(); await tick(); assert.equal(posts.length,0,'rien à enregistrer : aucun envoi');
 const name=$('.crm-info-edit input'); name.value='Amine'; for(let i=0;i<20;i++)info.click(); await tick();
 assert.equal(posts.length,1,'un seul envoi'); assert.equal(info.disabled,false);
 $('.res button').click(); $('.crm-outcome-form textarea').value='ma note'; button('Ancien').click();
 live=status(['Nouveau motif']); button('Enregistrer').click(); await tick();
 assert.match($('.crm-outcome-form .err').textContent,/choisissez de nouveau le motif/);
 assert.equal($('.crm-outcome-form textarea').value,'ma note'); assert.equal(button('Ancien'),undefined);
 button('Nouveau motif').click(); button('Enregistrer').click(); await tick();
 assert.deepEqual([posts.at(-1)[1].reason,posts.at(-1)[1].note],['Nouveau motif','ma note']);
 w.close();
});
