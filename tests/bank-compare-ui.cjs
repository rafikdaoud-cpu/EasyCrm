const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {JSDOM}=require('jsdom');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
// Comparateur bancaire : banques réglées par l'administrateur, calcul automatique, tri par mensualité totale, éligibles d'abord.
test('callcrm: bank comparator ranks banks with their own conditions',async()=>{
 const source=fs.readFileSync('callcrm/js/app.js','utf8'),dom=new JSDOM('<body><main></main></body>');
 const banks=[{id:'agb',name:'AGB',rate:9.8,ttc:1.19,debt:30,minSalary:0,minMonths:12,maxMonths:60,fees:0,filePercent:1.19,fileMin:3570,fileMax:17850,guarantee:2.2,insurance:0.027,accountYearly:0},
  {id:'bea',name:'BEA',rate:7.5,ttc:1.19,debt:30,minSalary:0,minMonths:12,maxMonths:60,fees:0,filePercent:0,fileMin:0,fileMax:0,guarantee:0,insurance:0,accountYearly:0},
  {id:'bna',name:'BNA',rate:8.25,ttc:1.19,debt:30,minSalary:0,minMonths:12,maxMonths:36,fees:4760,filePercent:0,fileMin:0,fileMax:0,guarantee:0,insurance:0,accountYearly:0}];
 const main=dom.window.document.querySelector('main');
 const ctx=vm.createContext({document:dom.window.document,window:dom.window,Node:dom.window.Node,Intl,setTimeout,clearTimeout,Date,
  show:(...nodes)=>main.replaceChildren(...nodes.filter(Boolean)),api:async path=>{assert.equal(path,'/bank-loan/banks');return{banks};}});
 vm.runInContext(source.slice(source.indexOf('const h ='),source.indexOf('async function api('))+source.slice(source.indexOf('const BANK_LOAN_TERMS'),source.indexOf('function bankLoanPage(')),ctx);
 vm.runInContext('bankComparePage()',ctx);await wait(0);
 const doc=dom.window.document,set=(label,value)=>{const input=[...doc.querySelectorAll('label')].find(l=>l.textContent.startsWith(label)).querySelector('input,select');input.value=value;input.dispatchEvent(new dom.window.Event('input',{bubbles:true}));};
 assert.match(main.textContent,/Remplissez le formulaire/);
 set('Prix du bien','300000');set('Âge','36');set('Revenu net mensuel','60000');set('Durée souhaitée','60');
 await wait(400);
 const rows=[...doc.querySelectorAll('tbody tr')].map(tr=>[...tr.children].map(td=>td.textContent));
 assert.deepEqual(rows.map(r=>r[0]),['BEA','AGB','BNA'],'éligibles triées par mensualité, BNA (36 mois max) en dernier');
 assert.match(rows[2][7],/Durée maximale de la banque : 36 mois/);
 assert.match(rows[1][3],/10[\s ]170,00 DA/,'frais au départ AGB : dossier 3 570 + garantie 6 600');
 assert.match(rows[0][7],/Dans les conditions/);
 assert.match(rows[0][8],/Âge : 19 ans minimum, 70 ans maximum/,'colonne Conditions (âge par défaut)');
 banks[1].maxAmount=200000;banks[1].minAge=40;banks[1].other='CDI exigé';set('Prix du bien','300001');await wait(400);
 const bea=[...doc.querySelectorAll('tbody tr')].map(tr=>[...tr.children].map(td=>td.textContent)).find(r=>r[0]==='BEA');
 assert.match(bea[7],/Âge minimum de 40 ans/);assert.match(bea[7],/Montant financé maximum : 200[\s\u202f ]000 DA/);assert.match(bea[8],/CDI exigé/);
 dom.window.close();
});
test('callcrm: client fiche values are reused by the bank simulator',()=>{
 const source=fs.readFileSync('callcrm/js/app.js','utf8');
 const ctx=vm.createContext({Date,me:{fields:[{key:'c4',label:'Salaire',builtin:true},{key:'xa',label:'Age',builtin:false},{key:'xb',label:'Revenu du co-emprunteur',builtin:false},
  {key:'xc',label:'Charges mensuelles en cours',builtin:false},{key:'xd',label:'Apport personnel',builtin:false},{key:'c3',label:'Type d’emploi',builtin:true}]}});
 vm.runInContext(source.slice(source.indexOf('const fval ='),source.indexOf('\n',source.indexOf('const fval ='))),ctx);
 vm.runInContext(source.slice(source.indexOf('function clientLoanInputs('),source.indexOf('function bankLoanPage(')),ctx);
 ctx.p={c4:'45 000 DA',c3:'CDI',extra:{xa:'41',xb:'30000',xc:'',xd:'20 000,50'}};
 const got=vm.runInContext('clientLoanInputs(p)',ctx);
 assert.deepEqual({...got},{income:45000,age:41,coIncome:30000,down:20000.5});
 ctx.p={c4:'',extra:{}};assert.deepEqual({...vm.runInContext('clientLoanInputs(p)',ctx)},{});
});
