const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {JSDOM}=require('jsdom');
test('callcrm: page Catalogues (super administrateur) affiche totaux, catalogues, jours et produits',async()=>{
 const source=fs.readFileSync('callcrm/js/app.js','utf8');
 const dom=new JSDOM('<body><main id="app"></main></body>',{url:'https://example.test'}),doc=dom.window.document;
 const data={generated_at:'2026-12-11T01:00',since:'2026-12-10',total:{vues:121,visiteurs:78,whatsapp:3,exclus_personnel:88},
  catalogues:[{catalogue:'motos',vues:67,visiteurs:54,whatsapp:2},{catalogue:'packs',vues:12,visiteurs:10,whatsapp:1}],
  jours:[{jour:'2026-12-11',vues:35,visiteurs:26,electromenager:5,electronique:1,meubles:2,motos:25,packs:2}],
  sources:[{source:'Facebook',vues:56},{source:'Lien direct (WhatsApp, SMS, favori)',vues:50}],appareils:[{appareil:'Mobile',vues:3}],langues:[{langue:'Arabe',vues:3}],
  heures:Array.from({length:24},(_,h)=>({heure:h,vues:h===20?7:0})),produits:[{catalogue:'motos',produit:'CUXI 1',vues:4,whatsapp:2,ecran:8}],
  recherches:[{catalogue:'electromenager',terme:'samsung',recherches:3,sans_resultat:3}],filtres:[{catalogue:'motos',filtre:'quad',clics:5}],
  profondeur:[{catalogue:'motos',visites:10,'25':2,'50':3,'75':1,'100':4}],statuts:['Intéressé','Qualifié'],
  contacts:[{catalogue:'electromenager',produit:'Frigo · VD5111BS',contacts:2,statuts:{'Intéressé':1,'Qualifié':1}}],
  campagnes:[{campagne:'fb-dec',vues:9,visiteurs:7,fiches:4,whatsapp:2,contacts:1,statuts:{'Qualifié':1}}],
  prospects:{vues:3063,visiteurs:2313,commences:4,envoyes:1,abandons:3,demandes:380,statuts:['Intéressé'],abandon_champs:[{champ:'Salaire',abandons:3}],par_categorie:[],par_source:[{nom:'Facebook',demandes:1,visites:2897,statuts:{'Intéressé':16}}],par_campagne:[],par_wilaya:[{nom:'Ghardaïa',demandes:15,statuts:{}}],jours:[{jour:'2026-12-11',vues:38,visiteurs:26,demandes:10}]},
  fiches:[{date:'2026-12-11 01:55',origine:'Formulaire',fiche:8628,nom:'Client Test',telephone:'0550',produit:'Motos',wilaya:'Blida',source:'Facebook',campagne:'facebook',commercial:'',statut:'Nouveau'},
   {date:'2026-12-10 09:00',origine:'Formulaire',fiche:8600,nom:'Autre Client',telephone:'0661',produit:'Motos',wilaya:'Alger',source:'Lien direct',campagne:'',commercial:'Amel',statut:'Intéressé'}]};
 const ctx=vm.createContext({document:doc,window:dom.window,setTimeout,Node:dom.window.Node,tab:'catalogues',api:async u=>{assert.equal(u,'/catalogue-stats');return data;},
  show:(...n)=>doc.querySelector('main').replaceChildren(...n)});
 vm.runInContext(source.slice(source.indexOf('const h ='),source.indexOf('async function api('))+source.slice(source.indexOf('const fmt ='),source.indexOf('\n',source.indexOf('const fmt =')))
  +source.slice(source.indexOf('function priorityCards('),source.indexOf('function priorityTable('))
  +source.slice(source.indexOf('const CATALOGUES='),source.indexOf("/** Rapport d'activité")),ctx);
 await vm.runInContext('catalogueStatsPage()',ctx);
 const text=doc.querySelector('main').textContent;
 for(const s of ['Pages vues','121','Motos et quads','CUXI 1','Facebook','53 %','20 h','samsung','quad','fb-dec','Frigo · VD5111BS','Qualifié','50 %','Formulaire de demande','Ghardaïa','Salaire']) assert.ok(text.includes(s),s);
 const [sel,name,link]=[...doc.querySelectorAll('main .bar')].find(b=>b.textContent.includes('Créer un lien')).querySelectorAll('select, input');name.value='FB Frigos!';name.dispatchEvent(new dom.window.Event('input'));
 assert.equal(link.value,'https://cloud.csmtaksit.dz/catalogue/electromenager/?utm_campaign=fbfrigos');
 const rows=[...doc.querySelectorAll('table')][0].querySelectorAll('tbody tr');assert.equal(rows.length,2);
 assert.equal(rows[0].children[1].dataset.sort,'67','tri numérique');
 assert.equal([...doc.querySelectorAll('table')].at(-1).querySelectorAll('tbody tr').length,1,'heures sans visite masquées');
 assert.ok([...doc.querySelectorAll('button')].some(b=>b.textContent==='Actualiser'),'bouton Actualiser');
 const fiche=[...doc.querySelectorAll('a')].find(a=>a.textContent==='Client Test');assert.ok(fiche&&fiche.getAttribute('href')==='#fiche=8628','lien vers la fiche');
 assert.ok(doc.querySelector('main').textContent.includes('Fiches créées (2)')&&doc.querySelector('main').textContent.includes('Non attribuée'));
 // clic sur un chiffre : la liste ne garde que ses fiches
 dom.window.HTMLElement.prototype.scrollIntoView=()=>{};
 const one=[...doc.querySelectorAll('a.crm-drill')].find(a=>a.closest('table')&&a.closest('tr').textContent.startsWith('Facebook'));assert.ok(one,'chiffre cliquable');one.click();
 const t=doc.querySelector('main').textContent;assert.ok(t.includes('Fiches créées (1 sur 2)')&&t.includes('Détail : Source : Facebook')&&!t.includes('Autre Client'),'liste filtrée');
 [...doc.querySelectorAll('button')].find(b=>b.textContent==='Tout afficher').click();assert.ok(doc.querySelector('main').textContent.includes('Autre Client'));
 // filtre de période : « Hier » affiche les chiffres précalculés de la veille
 data.periodes={hier:{...data,total:{...data.total,vues:4242},du:'2026-12-10',au:'2026-12-10'}};await vm.runInContext('catalogueStatsPage()',ctx);
 [...doc.querySelectorAll('button')].find(b=>b.textContent==='Hier').click();
 assert.ok(doc.querySelector('main').textContent.includes('Du 10/12/2026 au 10/12/2026'),'période affichée');
 assert.ok([...doc.querySelectorAll('button')].some(b=>b.textContent==='Appliquer'),'bouton Appliquer');
 ctx.setTimeout=(f)=>f();const calls=[];let gen='2026-12-11T02:00:00';ctx.api=async(u,o)=>{calls.push(u+(o?' '+o.method:''));return u.endsWith('/refresh')?{ok:true}:{...data,generated_at:gen};};
 vm.runInContext('Promise',ctx);await vm.runInContext('catalogueStatsPage()',ctx);gen='2026-12-11T02:01:00';
 [...doc.querySelectorAll('button')].find(b=>b.textContent==='Actualiser').click();await new Promise(r=>setTimeout(r,50));
 assert.deepEqual(calls.slice(0,3),['/catalogue-stats','/catalogue-stats/refresh POST','/catalogue-stats'],calls);
 ctx.api=async()=>{throw Error('Réservé au super administrateur.');};await vm.runInContext('catalogueStatsPage()',ctx);
 assert.ok(doc.querySelector('.err').textContent.includes('super administrateur'));
});
