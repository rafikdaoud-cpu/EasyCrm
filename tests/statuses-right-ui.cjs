const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {JSDOM}=require('jsdom');
// Droit « Gérer les réponses d'appel (statuts) » : un profil sans l'administration complète voit seulement l'éditeur des statuts.
test('callcrm: statuses right opens the call responses editor without full administration',()=>{
 const source=fs.readFileSync('callcrm/js/app.js','utf8'),dom=new JSDOM('<body><main></main></body>'),main=dom.window.document.querySelector('main');
 const ctx=vm.createContext({document:dom.window.document,window:dom.window,Node:dom.window.Node,confirm:()=>true,
  me:{can:{statuses:true},statuses:[{key:'nouveau',label:'Nouveau',color:'#888888',builtin:true},{key:'rappel',label:'À rappeler',color:'#ff8800',callback:true,active:true}]},
  show:(...n)=>main.replaceChildren(...n.filter(Boolean)),api:async()=>({})});
 const from=s=>source.indexOf(s),next=i=>source.indexOf('\nfunction ',i+1);
 vm.runInContext(source.slice(from('const h ='),from('async function api('))+source.slice(from('function statusesEditor('),next(from('function statusesEditor(')))
  +'\n'+source.slice(from('function admin() {'),from('function admin() {')+source.slice(from('function admin() {')).indexOf('\n  const m2'))+'\n}',ctx);
 vm.runInContext('admin()',ctx);
 assert.match(main.textContent,/Administration/);
 assert.ok([...main.querySelectorAll('input')].some(i=>i.value==='À rappeler'),'éditeur des statuts affiché');
});
