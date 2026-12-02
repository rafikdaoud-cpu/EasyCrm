const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {JSDOM}=require('jsdom');
// Transcription sous un enregistrement : chargée à l'ouverture, pistes nommées Client / Commercial selon le sens de l'appel.
test('callcrm: transcript names speakers from channel and call direction',async()=>{
 const source=fs.readFileSync('callcrm/js/app.js','utf8'),dom=new JSDOM('<body></body>');
 let direction='inbound',calls=0;
 const ctx=vm.createContext({document:dom.window.document,window:dom.window,Node:dom.window.Node,me:{role:'superviseur'},
  api:async path=>{calls++;assert.equal(path,'/yeastar/recordings/7/transcript');return{direction,transcript:{model:'large-v3',text:'',segments:[{ch:0,start:0,end:2,text:'Salam'},{ch:1,start:65,end:66,text:'Bonjour'}]}};}});
 vm.runInContext(source.slice(source.indexOf('const h ='),source.indexOf('async function api(')),ctx);
 const open=async()=>{const box=vm.runInContext('recTranscript(7)',ctx);dom.window.document.body.replaceChildren(box);box.open=true;box.dispatchEvent(new dom.window.Event('toggle'));await new Promise(r=>setTimeout(r,0));return box;};
 let box=await open();const lines=[...box.querySelectorAll('.crm-transcript-body p')].map(p=>p.textContent);
 assert.equal(lines[0],'0:00 Client : Salam');assert.equal(lines[1],'1:05 Commercial : Bonjour');assert.match(lines[2],/large-v3/);
 direction='outbound';box=await open();assert.match(box.textContent,/Commercial : Salam.*Client : Bonjour/);
 box.dispatchEvent(new dom.window.Event('toggle'));await new Promise(r=>setTimeout(r,0));assert.equal(calls,2,'chargé une seule fois par ouverture');
 assert.equal(vm.runInContext("recAudio({}).getAttribute('controlslist')",ctx),'nodownload');
});
