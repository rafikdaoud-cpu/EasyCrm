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
 set('Prix du bien','300000');set('Date de naissance','1990-01-01');set('Revenu net mensuel','60000');set('Durée souhaitée','60');
 await wait(400);
 const rows=[...doc.querySelectorAll('tbody tr')].map(tr=>[...tr.children].map(td=>td.textContent));
 assert.deepEqual(rows.map(r=>r[0]),['BEA','AGB','BNA'],'éligibles triées par mensualité, BNA (36 mois max) en dernier');
 assert.match(rows[2][7],/Durée maximale de la banque : 36 mois/);
 assert.match(rows[1][3],/10[\s ]170,00 DA/,'frais au départ AGB : dossier 3 570 + garantie 6 600');
 assert.match(rows[0][7],/Dans les conditions/);
 dom.window.close();
});
