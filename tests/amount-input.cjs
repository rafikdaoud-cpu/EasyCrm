const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {JSDOM}=require('jsdom');
// Montants : séparateurs de milliers à l'affichage, valeur brute pour le code et l'envoi ; âge, durée et % non touchés.
test('amount inputs show thousands separators and keep raw values',async()=>{
 const dom=new JSDOM('<body><form><input type="number" name="price" step="0.01" min="1" value="10000"><input type="number" name="age" min="18" max="99" value="36"><input type="number" name="qty" step="1"></form></body>',{runScripts:'outside-only'});
 const w=dom.window,doc=w.document;
 w.eval(fs.readFileSync('callcrm/js/amount-input.js','utf8'));
 const [price,age]=doc.querySelectorAll('input'),shown=el=>Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value').get.call(el);
 assert.equal(price.type,'text');assert.equal(age.type,'number','âge : champ inchangé');
 assert.equal(shown(price),'10 000,00');assert.equal(price.value,'10000.00');assert.equal(price.valueAsNumber,10000);
 Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value').set.call(price,'1250000,5');price.dispatchEvent(new w.Event('input'));
 assert.equal(shown(price),'1 250 000,5');assert.equal(price.valueAsNumber,1250000.5);
 price.dispatchEvent(new w.Event('blur'));assert.equal(shown(price),'1 250 000,50');
 price.value=0;assert.equal(price.validity.valid,false,'minimum respecté');price.value='45 000';assert.equal(price.validity.valid,true);
 const form=doc.querySelector('form');form.dispatchEvent(new w.Event('submit',{cancelable:true,bubbles:true}));
 assert.equal(new w.FormData(form).get('price'),'45000.00','envoi classique : valeur brute');assert.equal(new w.FormData(form).get('age'),'36');
 const added=doc.createElement('input');added.type='number';added.step='1';doc.body.append(added);await new Promise(r=>setTimeout(r,0));
 added.value=2500000;assert.equal(shown(added),'2 500 000');assert.equal(added.value,'2500000');
 const id=doc.createElement('input');id.type='number';id.placeholder='Identifiant du dossier';doc.body.append(id);await new Promise(r=>setTimeout(r,0));assert.equal(id.type,'number','identifiant non formaté');
 assert.equal(w.amountInput.norm('10.000,00'),'10000.00');assert.equal(w.amountInput.norm('1.250.000'),'1250000');assert.equal(w.amountInput.norm('12.5'),'12.5');
});
