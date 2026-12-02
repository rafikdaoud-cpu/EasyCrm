const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {JSDOM}=require('jsdom');
// Statistiques : clients d'un statut (Qualifié par défaut) par source et par source × commercial.
test('callcrm: source statistics default to Qualifié and split by commercial',()=>{
 const source=fs.readFileSync('callcrm/js/app.js','utf8'),dom=new JSDOM('<body></body>');
 const ctx=vm.createContext({document:dom.window.document,window:dom.window,Node:dom.window.Node,
  ST:{interesse:'Intéressé',s2a0d20:'Qualifié',pas_interesse:'Pas intéressé'},STD:{interesse:{active:true},s2a0d20:{active:true},pas_interesse:{active:true}}});
 const from=s=>source.indexOf(s);
 vm.runInContext(source.slice(from('const h ='),from('async function api('))+source.slice(from('const SOURCE_LABELS'),from('async function stats() {')),ctx);
 ctx.rows=[{source:'import',assigned_to:'ali',status:'s2a0d20',n:'3'},{source:'formulaire',assigned_to:'ali',status:'s2a0d20',n:'1'},{source:'formulaire',assigned_to:'sara',status:'s2a0d20',n:'2'},
  {source:'formulaire',assigned_to:'sara',status:'pas_interesse',n:'7'},{source:'import',assigned_to:'',status:'interesse',n:'5'}];
 const box=vm.runInContext("sourceStats(rows,u=>({ali:'Ali',sara:'Sara'})[u]||u)",ctx);
 dom.window.document.body.append(box);
 assert.equal(box.querySelector('select').value,'s2a0d20','Qualifié par défaut');
 const [bySource,byAgent]=box.querySelectorAll('table');
 const rows=t=>[...t.querySelectorAll('tbody tr')].map(tr=>[...tr.children].map(td=>td.textContent));
 assert.deepEqual(rows(bySource),[['Import','3','50 %','38 %'],['Formulaire du site','3','50 %','30 %']]);
 assert.deepEqual(rows(byAgent),[['Ali','3','1','4'],['Sara','0','2','2']]);
 const pick=box.querySelector('select');pick.value='interesse';pick.dispatchEvent(new dom.window.Event('change'));
 assert.deepEqual(rows(box.querySelectorAll('table')[1]),[['Non attribué','5','5']]);
});
