const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {JSDOM}=require('jsdom');
// Transcription sous un enregistrement : chargée à l'ouverture, pistes nommées Client / Commercial selon le sens de l'appel.
test('callcrm: transcript names speakers from channel and call direction',async()=>{
 const source=fs.readFileSync('callcrm/js/app.js','utf8'),dom=new JSDOM('<body></body>');
 let direction='inbound',calls=0;
 const ctx=vm.createContext({document:dom.window.document,window:dom.window,Node:dom.window.Node,setTimeout,clearTimeout,me:{role:'superviseur'},
  api:async path=>{calls++;assert.equal(path,'/yeastar/recordings/7/transcript');return{direction,transcript:{model:'large-v3',text:'',segments:[{ch:0,start:0,end:2,text:'Salam'},{ch:1,start:65,end:66,text:'Bonjour'}]}};}});
 vm.runInContext(source.slice(source.indexOf('const h ='),source.indexOf('async function api(')),ctx);
 const open=async()=>{const widget=vm.runInContext('recTranscript(7)',ctx);dom.window.document.body.replaceChildren(widget);const box=widget.querySelector('details');box.open=true;box.dispatchEvent(new dom.window.Event('toggle'));await new Promise(r=>setTimeout(r,0));return box;};
 let box=await open();const lines=[...box.querySelectorAll('.crm-transcript-body p')].map(p=>p.textContent);
 assert.equal(lines[0],'0:00 Client : Salam');assert.equal(lines[1],'1:05 Commercial : Bonjour');assert.match(lines[2],/large-v3/);
 direction='outbound';box=await open();assert.match(box.textContent,/Commercial : Salam.*Client : Bonjour/);
 box.dispatchEvent(new dom.window.Event('toggle'));await new Promise(r=>setTimeout(r,0));assert.equal(calls,2,'chargé une seule fois par ouverture');
 assert.equal(vm.runInContext("recAudio({}).getAttribute('controlslist')",ctx),'nodownload');
});

test('callcrm: pilot queues only the clicked recording and refreshes to show the result',async()=>{
 const source=fs.readFileSync('callcrm/js/app.js','utf8'),dom=new JSDOM('<body></body>');
 const paths=[];
 let check, completed=false;
 const ctx=vm.createContext({document:dom.window.document,window:dom.window,Node:dom.window.Node,
  me:{uid:'Admin.csm.nextcloud',role:'admin'},setTimeout:callback=>{check=callback;},clearTimeout:()=>{},
  api:async(path,options)=>{
   paths.push([path,options?.method || 'GET']);
   if(options?.method==='POST')return{ok:true};
   return completed ? {state:'done',transcript:{model:'small',text:'Salam',segments:[]}} : {state:'queued',transcript:null};
  }});
 vm.runInContext(source.slice(source.indexOf('const h ='),source.indexOf('async function api(')),ctx);
 const selected=vm.runInContext('recTranscript(7)',ctx), other=vm.runInContext('recTranscript(8)',ctx);
 dom.window.document.body.replaceChildren(selected,other);
 const button=selected.querySelector('button');
 assert.equal(button.textContent,'Transcrire cet appel');
 button.click();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(button.disabled,true);
 assert.match(selected.textContent,/En attente du service Whisper/);
 completed=true;
 check();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(button.hidden,true);
 assert.match(selected.textContent,/Salam/);
 assert.equal(other.querySelector('button').disabled,false);
 assert.equal(paths.filter(([,method])=>method==='POST').length,1);
 assert.ok(paths.every(([path])=>path==='/yeastar/recordings/7/transcript'));
});
