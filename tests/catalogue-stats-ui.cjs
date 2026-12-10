const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {JSDOM}=require('jsdom');
test('callcrm: page Catalogues (super administrateur) affiche totaux, catalogues, jours et produits',async()=>{
 const source=fs.readFileSync('callcrm/js/app.js','utf8');
 const dom=new JSDOM('<body><main id="app"></main></body>',{url:'https://example.test'}),doc=dom.window.document;
 const data={generated_at:'2026-12-11T01:00',since:'2026-12-10',total:{vues:121,visiteurs:78,whatsapp:3,exclus_personnel:88},
  catalogues:[{catalogue:'motos',vues:67,visiteurs:54,whatsapp:2},{catalogue:'packs',vues:12,visiteurs:10,whatsapp:1}],
  jours:[{jour:'2026-12-11',vues:35,visiteurs:26,electromenager:5,electronique:1,meubles:2,motos:25,packs:2}],
  sources:[{source:'Facebook',vues:56},{source:'Lien direct (WhatsApp, SMS, favori)',vues:50}],appareils:[{appareil:'Mobile',vues:3}],langues:[{langue:'Arabe',vues:3}],
  heures:Array.from({length:24},(_,h)=>({heure:h,vues:h===20?7:0})),produits:[{catalogue:'motos',produit:'CUXI 1',vues:4,whatsapp:2}]};
 const ctx=vm.createContext({document:doc,window:dom.window,Node:dom.window.Node,tab:'catalogues',api:async u=>{assert.equal(u,'/catalogue-stats');return data;},
  show:(...n)=>doc.querySelector('main').replaceChildren(...n)});
 vm.runInContext(source.slice(source.indexOf('const h ='),source.indexOf('async function api('))+source.slice(source.indexOf('const fmt ='),source.indexOf('\n',source.indexOf('const fmt =')))
  +source.slice(source.indexOf('function priorityCards('),source.indexOf('function priorityTable('))
  +source.slice(source.indexOf('const CATALOGUES='),source.indexOf("/** Rapport d'activité")),ctx);
 await vm.runInContext('catalogueStatsPage()',ctx);
 const text=doc.querySelector('main').textContent;
 for(const s of ['Pages vues','121','Motos et quads','CUXI 1','Facebook','53 %','20 h']) assert.ok(text.includes(s),s);
 const rows=[...doc.querySelectorAll('table')][0].querySelectorAll('tbody tr');assert.equal(rows.length,2);
 assert.equal(rows[0].children[1].dataset.sort,'67','tri numérique');
 assert.equal([...doc.querySelectorAll('table')].at(-1).querySelectorAll('tbody tr').length,1,'heures sans visite masquées');
 ctx.api=async()=>{throw Error('Réservé au super administrateur.');};await vm.runInContext('catalogueStatsPage()',ctx);
 assert.ok(doc.querySelector('.err').textContent.includes('super administrateur'));
});
