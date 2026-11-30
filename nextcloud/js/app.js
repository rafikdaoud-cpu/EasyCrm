(() => {
const T = window.EC_T || (s => s);
const TF = (s, ...a) => T(s).replace(/\{(\d)\}/g, (_, i) => a[+i]);
const root = document.getElementById('easycrm');
const API = root.dataset.api;
const tok = () => document.head.dataset.requesttoken || (window.OC && OC.requestToken) || '';
let ST = {}, RES = [], STD = {}, STC = {}, KINDS = {}, TABS = [];
function applyStatuses() {
  const all = me.statuses || [];
  ST = {}; STD = {}; STC = {};
  all.forEach(x => { ST[x.key] = T(x.label); STD[x.key] = x; STC[x.key] = x.color; });
  RES = all.filter(x => x.result && x.active).map(x => x.key);
  const act = all.filter(x => x.result && x.active);
  KINDS = {nouveaux: {t:T('À traiter'), status:'nouveau', asc:1}};
  TABS = [['nouveaux', T('À traiter')]];
  if (act.some(x => x.callback)) { KINDS.rappels = {t:T('À rappeler'), rappels:1}; TABS.push(['rappels', T('À rappeler')]); }
  act.filter(x => !x.callback).forEach(x => { KINDS['st_' + x.key] = {t:T(x.label), status:x.key}; TABS.push(['st_' + x.key, T(x.label)]); });
  KINDS.tous = {t:T('Tous les prospects'), all:1};
}
const inkOn = c => { const n = parseInt(String(c).slice(1), 16) || 0, l = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)); return l > 160 ? '#000' : '#fff'; };
const badge = k => h('span', {class:'badge', style:'--bc:' + (STC[k] || '#888') + ';background:' + (STC[k] || '#888') + ';color:' + inkOn(STC[k] || '#888')}, ST[k] || k);
const fmtD = t => Number(t) ? new Date(t * 1000).toLocaleDateString(window.EC_LOCALE || 'fr-FR', {day:'2-digit', month:'2-digit', year:'numeric'}) : '';
const fmtS = t => t ? new Date(t * 1000).toLocaleString(window.EC_LOCALE || 'fr-FR', {day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit', second:'2-digit', hour12:false}) : '';
const fmt = t => t ? new Date(t * 1000).toLocaleString(window.EC_LOCALE || 'fr-FR', {day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit'}) : '';
const waNum = p => { const d = String(p || '').replace(/\D+/g, ''), ph = (me && me.phone) || {cc:'', trunk:''};
  if (!ph.cc) return d;
  return ph.cc + (ph.trunk && d.startsWith(ph.trunk) ? d.slice(ph.trunk.length) : d); };
const lab = k => T(((me && me.fields || []).find(f => f.key === k) || {}).label || k);
const nm = r => ((r.lastname || '') + ' ' + (r.firstname || '')).trim();
const h = (t, a = {}, ...c) => {
  const e = document.createElement(t);
  for (const [k, v] of Object.entries(a)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined && v !== false) e.setAttribute(k, v);
  }
  for (const x of c.flat()) e.append(x instanceof Node ? x : document.createTextNode(x ?? ''));
  return e;
};
async function api(path, opt = {}) {
  const o = {method: opt.method || 'GET', headers: {requesttoken: tok(), Accept: 'application/json'}};
  if (opt.body instanceof FormData) o.body = opt.body;
  else if (opt.body) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(opt.body); }
  let r;
  try { r = await fetch(API + path, o); } catch (e) { const x = new Error(T('Connexion indisponible')); x.offline = true; throw x; }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ? T(j.error) : (T('Erreur ') + r.status));
  return j;
}
// ---- file d'attente hors ligne (enregistrement d'appels différé) ----
const QK = 'easycrm_queue';
const qGet = () => { try { return JSON.parse(localStorage.getItem(QK) || '[]'); } catch (e) { return []; } };
const qSet = a => { try { localStorage.setItem(QK, JSON.stringify(a)); } catch (e) {} };
let flushing = false, lastFlushMsg = '';
const banner = h('div', {style:'position:fixed;left:0;right:0;bottom:0;z-index:9999;padding:8px 12px;text-align:center;font-size:14px;display:none;color:#fff'});
function paintBanner() {
  const n = qGet().length, off = !navigator.onLine;
  banner.style.display = (n || off || lastFlushMsg) ? '' : 'none';
  banner.style.background = off ? '#c0392b' : n ? '#e9a100' : '#2e9e55';
  if (!off && !n) banner.style.color = '#fff'; else banner.style.color = off ? '#fff' : '#000';
  banner.textContent = (off ? T('Hors ligne') : '') + (off && n ? ' — ' : '') + (n ? n + T(' appel(s) en attente d’envoi') + (off ? '' : ' …') : '') + (!off && !n ? lastFlushMsg : '');
}
const queueCall = (id, body) => { const q = qGet(); q.push({id, body, ts: Date.now()}); qSet(q); lastFlushMsg = ''; paintBanner(); };
async function flushQueue() {
  if (flushing || !navigator.onLine) return paintBanner();
  let q = qGet(); if (!q.length) return paintBanner();
  flushing = true; let sent = 0, dropped = 0;
  while (q.length) {
    const it = q[0];
    try { await api('/prospects/' + it.id + '/call', {method:'POST', body: it.body}); sent++; }
    catch (e) { if (e.offline) break; dropped++; }
    q.shift(); qSet(q);
  }
  flushing = false;
  lastFlushMsg = (sent ? sent + T(' appel(s) envoyé(s). ') : '') + (dropped ? dropped + T(' refusé(s) par le serveur (fiche supprimée ou droits).') : '');
  paintBanner();
  if (lastFlushMsg) setTimeout(() => { lastFlushMsg = ''; paintBanner(); }, 8000);
}
window.addEventListener('online', flushQueue); window.addEventListener('offline', paintBanner);
setInterval(flushQueue, 30000);
let sortBy = {k:'', d:'desc'};
const sel = new Set();
let pageSize = 10; try { const v = localStorage.getItem('easycrm_ps2'); if (v !== null && [0, 10, 20, 30].includes(Number(v))) pageSize = Number(v); } catch (e) {}
let me, tab = 'nouveaux', filt = {q:'', status:'', assigned:''}, snooze = {}, popup = false;
/** Dernière liste affichée : permet « dossier précédent / suivant » depuis la fiche. */
let ficheList = {ids:[], offset:0, total:0};
/** Raccourcis 1…9 de la fiche ouverte (résultat d'appel). */
let ficheKeys = null;
/** Appel en cours de traitement : fiche sur laquelle le commercial a lancé un appel, jusqu’à l’enregistrement du résultat (20 min au plus). */
let callBusy = {pid:null, until:0};
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k' && me && root.querySelector('.crm-sidebar')) { e.preventDefault(); go('search'); }
});
document.addEventListener('keydown', e => {
  if (!ficheKeys || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  if (e.target.closest?.('input,textarea,select,[contenteditable]')) return;
  if (document.querySelector('dialog[open], .crm-dialog-bg, .sim-bg, .ccp-bg')) return;
  if (!root.querySelector('.cols[data-pid="' + ficheKeys.pid + '"]')) { ficheKeys = null; return; }
  const n = Number(e.key);
  if (n >= 1 && n <= 9 && ficheKeys.res[n - 1]) { e.preventDefault(); ficheKeys.pick(ficheKeys.res[n - 1]); }
});
// Lien ☎ lancé depuis une fiche : les rappels attendent l’enregistrement du résultat.
document.addEventListener('click', e => { const a = e.target.closest?.('a[href^="tel:"], a[href^="sip:"], a[href^="callto:"]'); const f = a && a.closest('.cols[data-pid]'); if (f) callBusy = {pid:f.dataset.pid, until:Date.now() + 20 * 60000}; }, true);
try { snooze = JSON.parse(localStorage.getItem('easycrm_snooze') || '{}'); } catch (e) {}
const saveSnooze = () => { try { localStorage.setItem('easycrm_snooze', JSON.stringify(snooze)); } catch (e) {} };
const playRec = async (id, holder) => {
  holder.textContent = T('Chargement…');
  try {
    const r = await fetch(API + '/recordings/' + id, {headers:{requesttoken: tok()}});
    if (!r.ok) throw new Error(T('Erreur ') + r.status);
    const a = h('audio', {controls:true, autoplay:true, style:'width:100%'});
    a.src = URL.createObjectURL(await r.blob());
    holder.replaceChildren(a);
  } catch (e) { holder.textContent = e.message; }
};
const recRow = c => { const slot = h('div'); return h('div', {class:'card'}, '🎧 ', fmt(Number(c.recorded_at)), ' — ', c.user_name || '', c.phone ? ' — ' + c.phone : '',
  h('div', {class:'muted'}, T('Audio enregistré dans le CRM')), c.title && !c.prospect_id ? h('div', {class:'muted'}, c.title) : '', slot, h('button', {style:'margin-top:4px', onclick: () => playRec(c.id, slot)}, T('▶ Écouter'))); };
const fval = (p, f) => f.builtin ? (p[f.key] || '') : ((p.extra || {})[f.key] || '');
const collect = box => { const b = {}; box.querySelectorAll('[data-k]').forEach(e => {
  b[e.dataset.k] = e.dataset.multi ? Array.from(e.querySelectorAll('input:checked')).map(c => c.value).join(' | ') : e.value; }); return b; };
function fieldEl(f, val, disabled) {
  const st = 'width:100%;box-sizing:border-box', a = {'data-k': f.key, disabled, style: st};
  if (f.type === 'textarea') return h('textarea', {...a, rows: 3}, val);
  if (f.type === 'select') return h('select', a, h('option', {value:''}, '—'), (f.options || []).map(x => h('option', {value:x, selected: val === x}, x)));
  if (f.type === 'yesno') return h('select', a, h('option', {value:''}, '—'), [T('Oui'), T('Non')].map(x => h('option', {value:x, selected: val === x}, T(x))));
  if (f.type === 'multiselect') { const cur = String(val).split('|').map(x => x.trim());
    return h('div', {'data-k': f.key, 'data-multi': 1, style:'display:flex;flex-wrap:wrap;gap:4px 14px;padding:4px 0'},
      (f.options || []).map(x => h('label', {style:'display:flex;align-items:center;gap:4px'}, h('input', {type:'checkbox', value:x, checked: cur.includes(x), disabled}), x))); }
  return h('input', {...a, type: f.type === 'tel' ? 'tel' : f.type === 'date' ? 'date' : f.type === 'email' ? 'email' : 'text', inputmode: f.type === 'number' ? 'decimal' : undefined, value: val});
}
function fieldsGrid(p, disabled) {
  const vis = (me.fields || []).filter(f => !f.hidden);
  return h('div', {class:'g2'}, vis.map(f => h('label', {class: ['textarea', 'multiselect'].includes(f.type) || f.key === 'lastname' ? 'full' : '', style:'display:block;margin:5px 0'},
    h('span', {class:'muted'}, f.label + (f.required ? ' *' : '')), fieldEl(f, fval(p, f), disabled))));
}
// Agenda, client chronicle and unsaved-change protection.
const dirtyChecks = new Map();
function watchEdits(key,label,check){dirtyChecks.set(key,{label,check});}
function canLeave(action,only=null){
 const pending=[...dirtyChecks.entries()].filter(([key,v])=>(!only||only.includes(key))&&v.check());
 if(!pending.length)return true;
 if(root.querySelector('.crm-leave-warning'))return false;
 const close=()=>{overlay.remove();};
 const overlay=h('div',{class:'crm-dialog-bg crm-leave-warning'},h('section',{class:'crm-dialog',role:'dialog','aria-modal':'true','aria-label':'Modifications non enregistrées'},
 h('h2',{},'Modifications non enregistrées'),h('p',{},'Ces informations seront perdues si vous quittez cette fiche.'),h('ul',{},pending.map(([,v])=>h('li',{},v.label))),
 h('button',{class:'primary',onclick:close},'Rester sur la fiche'),h('button',{onclick:()=>{pending.forEach(([key])=>dirtyChecks.delete(key));close();action();}},'Quitter sans enregistrer')));
 root.append(overlay);overlay.querySelector('button').focus();return false;
}
window.addEventListener('beforeunload',e=>{if([...dirtyChecks.values()].some(v=>v.check())){e.preventDefault();e.returnValue='';}});
function chronology(pid){
 const box=h('details',{class:'card crm-chronology'}),items=h('div'),message=h('p',{class:'muted'});let kind='all',cursor='',sequence=0;
 const more=h('button',{onclick:()=>load(true)},'Afficher les événements précédents');
 const title={call:'Appel',note:'Commentaire modifié',sim:'Simulation enregistrée',assign:'Affectation modifiée',appointment:'Rendez-vous'};
 const render=e=>{const b=e.body||{};let body;
  if(e.kind==='call')body=[h('strong',{},ST[b.result]||b.result),b.reason?h('p',{},'Motif : '+b.reason):'',b.note?h('p',{},b.note):'',b.callback_at?h('small',{},'Rappel : '+fmt(b.callback_at)):''];
  else if(e.kind==='assign')body=[b.from+' → '+b.to];
  else if(e.kind==='sim')body=[h('strong',{},Math.round(b.total||0).toLocaleString('fr-FR')+' DA'),h('p',{},[b.in?.model,b.in?.w&&b.in?.l?b.in.w+' × '+b.in.l+' m':''].filter(Boolean).join(' · '))];
  else if(e.kind==='appointment')body=[h('strong',{},b.title),h('p',{},fmt(b.starts_at)+' · '+({open:'Prévu',done:'Terminé',cancelled:'Annulé'}[b.state]||'')),b.notes||''];
  else body=[b.note||'Commentaire effacé'];
  return h('article',{class:'crm-event','data-kind':e.kind},h('div',{class:'bar'},h('strong',{},title[e.kind]||'Événement'),h('small',{},fmt(e.created_at))),h('div',{class:'crm-event-body'},body),h('small',{},e.author));
 };
 async function load(append=false){const request=++sequence;more.disabled=true;message.textContent='Chargement…';
  try{const r=await api('/prospects/'+pid+'/timeline?'+new URLSearchParams({kind,cursor:append?cursor:''}));if(request!==sequence)return;if(!box.isConnected)return;
   if(!append)items.replaceChildren();items.append(...r.rows.map(render));cursor=r.cursor;more.hidden=!r.has_more;message.textContent=items.children.length?'':'Aucun événement pour ce filtre.';
  }catch(e){if(request===sequence)message.textContent=e.message;}finally{if(request===sequence)more.disabled=false;}}
 const filters=h('div',{class:'bar crm-timeline-filters'},[['all','Tout'],['call','Appels'],['note','Notes'],['sim','Simulations'],['assign','Affectations'],['appointment','Rendez-vous']].map(([key,label])=>h('button',{class:key==='all'?'on':'',onclick:e=>{kind=key;filters.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b===e.currentTarget));load();}},label)));
 box.append(h('summary',{},'Chronologie du client'),filters,message,items,more);
 box.addEventListener('toggle',()=>{if(box.open)load();});
 return box;
}
function appointmentEditor(pid,appointment=null,after=()=>{}){
 const zone=me.prefs?.tz||'Africa/Algiers';const local=t=>{const parts=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(t*1000));return parts.replace(' ','T');};
 const date=h('input',{type:'datetime-local',value:appointment?local(appointment.starts_at):'',required:true}),title=h('input',{value:appointment?.title||'Rendez-vous client',maxlength:120}),notes=h('textarea',{rows:3,maxlength:2000},appointment?.notes||''),msg=h('p',{class:'muted',role:'status'});
 const initial=()=>JSON.stringify([date.value,title.value,notes.value]);const baseline=initial(),key='appointment';watchEdits(key,'Rendez-vous non enregistré',()=>overlay.isConnected&&initial()!==baseline);
 const close=()=>{if(canLeave(()=>{dirtyChecks.delete(key);overlay.remove();},[key])){dirtyChecks.delete(key);overlay.remove();}};
 const submit=async state=>{buttons.querySelectorAll('button').forEach(b=>b.disabled=true);msg.textContent='Enregistrement…';try{await api('/prospects/'+pid+'/appointments',{method:'POST',body:{id:appointment?.id||0,revision:appointment?.revision||0,date:date.value,title:title.value,notes:notes.value,state}});dirtyChecks.delete(key);overlay.remove();after();}catch(e){msg.textContent=e.message;}finally{buttons.querySelectorAll('button').forEach(b=>b.disabled=false);}};
 const buttons=h('div',{class:'bar'},h('button',{class:'primary',onclick:()=>submit('open')},'Enregistrer le rendez-vous'),appointment?h('button',{onclick:()=>submit('done')},'Terminé'):'',appointment?h('button',{onclick:()=>submit('cancelled')},'Annuler le rendez-vous'):'');
 const overlay=h('div',{class:'crm-dialog-bg'},h('section',{class:'crm-dialog',role:'dialog','aria-modal':'true','aria-label':'Rendez-vous client'},h('div',{class:'bar'},h('h2',{},appointment?'Modifier le rendez-vous':'Nouveau rendez-vous'),h('button',{'aria-label':'Fermer',onclick:close},'×')),h('label',{},'Date et heure · '+zone,date),h('label',{},'Objet',title),h('label',{},'Consignes',notes),msg,buttons));root.append(overlay);date.focus();
}
function clientAppointments(p){const box=h('details',{class:'card crm-client-appointments',open:window.innerWidth>760}),rows=h('div'),out=h('p',{class:'muted'});const refresh=async()=>{try{const r=await api('/prospects/'+p.id+'/appointments');if(!box.isConnected)return;rows.replaceChildren(...r.rows.map(a=>h('div',{class:'crm-appointment'},h('strong',{},a.title),h('p',{},fmt(a.starts_at)),a.notes?h('p',{},a.notes):'',me.can.call||me.can.assign?h('button',{onclick:()=>appointmentEditor(p.id,a,refresh)},'Modifier / terminer'):'')));out.textContent=r.rows.length?'':'Aucun rendez-vous prévu.';}catch(e){out.textContent=e.message;}};
 box.append(h('summary',{},'Rendez-vous'),rows,out,me.can.call||me.can.assign?h('button',{class:'primary',onclick:()=>appointmentEditor(p.id,null,refresh)},'+ Nouveau rendez-vous'):'');setTimeout(refresh,0);return box;}
function clientWorkspace(p,info,form,note,reason,cb,getResult,saveCall){
 let baseline=JSON.stringify(collect(info));const saved=e=>{baseline=JSON.stringify(e.detail||collect(info));};
 watchEdits('client','Informations du client modifiées',()=>info.isConnected&&JSON.stringify(collect(info))!==baseline);
 watchEdits('call','Résultat d’appel non enregistré',()=>form.isConnected&&!!getResult());
 info.addEventListener('crm-saved',saved);
 const wrap=h('details',{class:'card crm-client-info'},h('summary',{},'Informations du client'));info.classList.remove('card');info.replaceWith(wrap);wrap.append(info);if(window.innerWidth>760)wrap.open=true;
 const columns=root.querySelector('.cols');if(columns){columns.classList.add('crm-client-columns');columns.children[1].append(clientAppointments(p),documentsCard(p.id));}
 const footer=h('div',{class:'crm-client-footer'},p.phone&&me.can.call?h('a',{class:'footer-call',href:'tel:'+p.phone},'☎ Appeler'):'',p.phone&&me.can.call?h('a',{class:'footer-wa',href:'https://wa.me/'+waNum(p.phone),target:'_blank',rel:'noopener noreferrer'},'WhatsApp'):'',me.can.call?h('button',{class:'primary',onclick:()=>{if(getResult())saveCall();else{wrap.open=true;info.querySelector('button')?.click();}}},'Enregistrer'):'');root.querySelector('.crm-page')?.append(footer);
}
function agenda(){
 let period='today',offset=0,sequence=0;const box=h('div'),rows=h('div'),counts=h('div',{class:'team-kpis'}),msg=h('p',{class:'muted'}),search=h('input',{type:'search',placeholder:'Rechercher un client…','aria-label':'Rechercher un client'}),type=h('select',{'aria-label':'Type'},h('option',{value:'all'},'Tous les types'),h('option',{value:'callback'},'Rappels'),h('option',{value:'appointment'},'Rendez-vous'));
 const assigned=h('select',{'aria-label':'Commercial'},h('option',{value:''},'Toute l’équipe'),(me.commerciaux||[]).map(u=>h('option',{value:u.uid},u.name)));
 const tabs=h('div',{class:'bar crm-agenda-tabs'},[['today','Aujourd’hui'],['tomorrow','Demain'],['late','En retard']].map(([k,l])=>h('button',{class:k===period?'primary':'',onclick:e=>{period=k;tabs.querySelectorAll('button').forEach(b=>b.classList.toggle('primary',b===e.currentTarget));load();}},l)));
 const more=h('button',{onclick:()=>load(true)},'Afficher les suivants');
 async function load(append=false){const request=++sequence;more.disabled=true;msg.textContent='Chargement…';if(!append)offset=0;
  try{const r=await api('/agenda?'+new URLSearchParams({period,type:type.value,assigned:me.can.all?assigned.value:'',q:search.value,offset,limit:20}));if(request!==sequence||!box.isConnected)return;counts.replaceChildren(...[['today','À faire aujourd’hui'],['late','En retard'],['tomorrow','Prévus demain']].map(([k,l])=>h('div',{class:'team-kpi'},h('strong',{},String(r.counts[k])),h('span',{},l))));
   if(!append)rows.replaceChildren();rows.append(...r.rows.map(a=>h('article',{class:'card crm-agenda-entry'+(a.late?' is-late':'')},h('div',{class:'bar'},h('strong',{},fmt(a.starts_at)),h('span',{class:'badge'},a.type==='callback'?'Rappel':'Rendez-vous'),a.late?h('span',{class:'err'},'En retard'):''),h('h3',{},a.client_name),h('p',{},a.title),h('p',{class:'muted'},a.notes),h('small',{},a.owner),h('div',{class:'bar'},h('button',{onclick:()=>detail(a.prospect_id)},'Ouvrir la fiche ↗'),a.phone&&me.can.call?h('a',{href:'tel:'+a.phone,class:'crm-agenda-call'},'☎ Appeler'):'',a.type==='appointment'&&(me.can.call||me.can.assign)?h('button',{onclick:()=>appointmentEditor(a.prospect_id,{id:a.appointment_id,starts_at:a.starts_at,title:a.title,notes:a.notes,revision:a.revision},()=>load())},'Modifier / terminer'):''))));
   offset=r.next_offset;more.hidden=!r.has_more;msg.textContent=r.rows.length?'Fuseau : '+r.timezone:'Aucun élément pour cette période.';
  }catch(e){if(request===sequence)msg.textContent=e.message;}finally{if(request===sequence)more.disabled=false;}}
 let timer;search.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(()=>load(),300);});type.addEventListener('change',()=>load());assigned.addEventListener('change',()=>load());
 box.append(counts,tabs,h('div',{class:'bar'},search,type,me.can.all?assigned:''),msg,rows,more);show(h('h2',{},'Mon agenda'),h('p',{class:'muted'},'Vos rappels et rendez-vous, au même endroit. Créez un rendez-vous depuis la fiche du client.'),box);load();
}

function discovery(mode='search',initial=''){
 const q=h('input',{type:'search',placeholder:'Nom, téléphone, commentaire ou commercial…',value:initial,'aria-label':'Recherche globale'}),days=h('input',{type:'number',min:1,max:365,value:7,'aria-label':'Jours sans suivi'}),type=h('select',{'aria-label':'Type de relance'},h('option',{value:'idle'},'Sans appel récent'),h('option',{value:'callback'},'Rappels dépassés'),h('option',{value:'estimate'},'Estimation sans suivi'));
 const dayControl=h('label',{},'Depuis plus de ',days,' jours');
 const rows=h('div'),out=h('p',{class:'muted'}),box=h('div'),more=h('button',{onclick:()=>load(true)},'Afficher les suivants');let offset=0,seq=0;
 async function load(append=false){const n=++seq;if(!append)offset=0;more.disabled=true;out.textContent='Recherche…';try{const r=await api((mode==='search'?'/search?':'/neglected?')+new URLSearchParams({q:q.value,type:type.value,days:days.value,offset}));if(n!==seq||!box.isConnected)return;if(!append)rows.replaceChildren();rows.append(...r.rows.map(p=>h('div',{class:'card'},h('h3',{},nm(p)),badge(p.status),h('p',{class:'muted'},p.owner),p.last_call_at?h('p',{},'Dernier appel : '+fmt(p.last_call_at)):'',h('div',{class:'bar'},h('button',{onclick:()=>detail(p.id)},'Ouvrir la fiche'),p.phone&&me.can.call?h('a',{href:'tel:'+p.phone,class:'crm-agenda-call'},'☎ Appeler '+p.phone):''))));offset=r.next_offset;more.hidden=!r.has_more;out.textContent=r.rows.length?'':mode==='search'&&q.value.trim().length<2?'Saisissez au moins 2 caractères.':'Aucun prospect correspondant.';}catch(e){out.textContent=e.message;}finally{more.disabled=false;}}
 let timer;q.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(()=>load(),300);});type.addEventListener('change',()=>{dayControl.hidden=type.value==='callback';load();});days.addEventListener('change',()=>load());box.append(h('div',{class:'bar'},mode==='search'?q:type,mode==='search'?'':dayControl),out,rows,more);
 show(h('h2',{},mode==='search'?'Recherche globale':'Prospects à relancer'),h('p',{class:'muted'},mode==='search'?'Recherche dans les dossiers auxquels vous avez accès.':'Repérez les dossiers sans suivi, puis appelez ou ouvrez la fiche pour les réattribuer.'),box);load();
}

function documentsCard(pid=null){
 const box=h('div',{class:'card crm-documents'}),rows=h('div'),msg=h('p',{class:'muted',role:'status'});let offset=0,sequence=0;
 const more=h('button',{onclick:()=>load(true)},'Afficher les suivantes');
 const render=d=>{const actions=h('div',{class:'bar'});if(d.has_original)actions.append(h('a',{class:'crm-agenda-call',href:API+'/documents/'+d.id+'/download',target:'_blank',rel:'noopener noreferrer'},'Télécharger l’original'));if(d.has_pdf)actions.append(h('a',{class:'crm-agenda-call',href:API+'/documents/'+d.id+'/download?format=pdf',target:'_blank',rel:'noopener noreferrer'},'PDF'));
  if(d.state==='failed'&&(me.can.call||me.can.assign))actions.append(h('button',{onclick:async()=>{try{await api('/documents/'+d.id+'/retry',{method:'POST'});load();}catch(e){msg.textContent=e.message;}}},'Réessayer la conversion'));
  const article=h('article',{class:'crm-event-body'},h('strong',{},d.name),h('p',{class:'muted'},({email:'E-mail',whatsapp:'WhatsApp',manual:'Ajout manuel'}[d.source]||d.source)+' · '+fmt(d.created_at)+' · '+Math.ceil(Number(d.size)/1024)+' Ko'),h('p',{},({queued:'Conversion PDF en attente',waiting_original:'Récupération du fichier en attente',processing:'Conversion en cours',ready:'PDF disponible',original:'Original conservé · format sans conversion PDF',failed:'Traitement à vérifier'}[d.state]||d.state)),d.error?h('p',{class:'err'},d.error):'',d.sender?h('small',{},'Expéditeur : '+(d.source==='manual'?((me.commerciaux||[]).find(u=>u.uid===d.sender)?.name||'Utilisateur CRM'):d.sender)):'',d.subject?h('p',{class:'muted'},d.subject):'',actions);
  if(pid===null){const search=h('input',{type:'search',placeholder:'Rechercher le client…','aria-label':'Rechercher le client destinataire'}),select=h('select',{'aria-label':'Client destinataire'},h('option',{value:''},'— Choisir un client —'));let seq=0,timer;
   search.addEventListener('input',()=>{clearTimeout(timer);const request=++seq;select.replaceChildren(h('option',{value:''},'— Choisir un client —'));timer=setTimeout(async()=>{try{const r=await api('/search?'+new URLSearchParams({q:search.value}));if(request!==seq)return;select.append(...r.rows.map(p=>h('option',{value:p.id},nm(p)+(p.phone?' · '+p.phone:''))));}catch(e){msg.textContent=e.message;}},300);});
   article.append(h('div',{class:'bar'},search,select,h('button',{onclick:async()=>{if(!select.value){msg.textContent='Choisissez le client destinataire.';return;}try{await api('/documents/'+d.id+'/attach',{method:'POST',body:{prospect_id:Number(select.value)}});load();}catch(e){msg.textContent=e.message;}}},'Rattacher à ce client')));
  }return article;
 };
 async function load(append=false){const request=++sequence;if(!append)offset=0;more.disabled=true;try{const r=await api(pid===null?'/documents/inbox?offset='+offset:'/prospects/'+pid+'/documents?offset='+offset);if(request!==sequence||!box.isConnected)return;if(!append)rows.replaceChildren();rows.append(...r.rows.map(render));offset=r.next_offset;more.hidden=!r.has_more;msg.textContent=rows.children.length?'Les originaux sont conservés. Conversion traitée par les tâches de fond Nextcloud.':'Aucune pièce pour le moment.';}catch(e){if(request===sequence)msg.textContent=e.message;}finally{more.disabled=false;}}
 box.append(h('h3',{},pid===null?'Pièces reçues · À rattacher':'Pièces jointes du client'),h('button',{onclick:()=>load()},'Actualiser'),msg,rows,more);
 if(pid!==null&&(me.can.call||me.can.assign)){const file=h('input',{type:'file','aria-label':'Ajouter une pièce au dossier'}),upload=h('button',{onclick:async()=>{if(!file.files.length){msg.textContent='Choisissez un fichier.';return;}if(file.files[0].size>25*1024*1024){msg.textContent='Fichier limité à 25 Mo.';return;}const fd=new FormData();fd.append('file',file.files[0]);upload.disabled=true;try{await api('/prospects/'+pid+'/documents',{method:'POST',body:fd});file.value='';load();}catch(e){msg.textContent=e.message;}finally{upload.disabled=false;}}},'Ajouter au dossier');box.append(h('div',{class:'bar'},file,upload));watchEdits('document-upload','Pièce jointe sélectionnée mais non envoyée',()=>box.isConnected&&file.files.length>0);}
 setTimeout(()=>load(),0);return box;
}
function documentSettingsCard(){
 const box=h('div',{class:'card'}),body=h('div'),message=h('p',{class:'muted',role:'status'});box.append(h('h3',{},'Réception des pièces · WhatsApp et e-mail'),body,message);
 async function load(){try{const s=await api('/documents/settings');if(!box.isConnected)return;
  const enabled=h('input',{type:'checkbox',checked:s.mail_enabled}),host=h('input',{value:s.mail_host,placeholder:'mail.exemple.dz',autocomplete:'off'}),user=h('input',{value:s.mail_user,placeholder:'documents@exemple.dz',autocomplete:'off'}),password=h('input',{type:'password',autocomplete:'new-password',placeholder:s.has_password?'Mot de passe enregistré · laisser vide pour conserver':'Mot de passe de la boîte'}),folder=h('input',{value:s.mail_folder||'INBOX'}),port=h('select',{},['993','143'].map(v=>h('option',{value:v,selected:String(s.mail_port)===v},v))),security=h('select',{},['ssl','tls'].map(v=>h('option',{value:v,selected:s.mail_security===v},v==='ssl'?'SSL / TLS':'STARTTLS')));
  const payload=()=>({mail_enabled:enabled.checked,mail_host:host.value,mail_user:user.value,password:password.value,mail_folder:folder.value,mail_port:port.value,mail_security:security.value});let baseline=JSON.stringify(payload());watchEdits('document-settings','Réglages de la boîte mail modifiés',()=>box.isConnected&&JSON.stringify(payload())!==baseline);
  const save=h('button',{class:'primary',onclick:async()=>{save.disabled=true;message.textContent='Enregistrement…';try{await api('/documents/settings',{method:'POST',body:payload()});password.value='';baseline=JSON.stringify(payload());message.textContent='Réglages enregistrés. La collecte s’effectue via le cron Nextcloud.';}catch(e){message.textContent=e.message;}finally{save.disabled=false;}}},'Enregistrer les réglages');
  body.replaceChildren(h('p',{class:'muted'},'Vous pouvez créer la boîte plus tard. Activation facultative ; le mot de passe est conservé chiffré et n’est jamais affiché.'),h('label',{},enabled,' Activer la collecte e-mail'),h('div',{class:'g2'},...[[host,'Serveur IMAP'],[user,'Adresse / utilisateur'],[password,'Mot de passe'],[folder,'Dossier à surveiller'],[port,'Port'],[security,'Chiffrement']].map(([field,label])=>h('label',{},label,field))),h('p',{class:'muted'},'Le début de collecte parcourt les messages déjà présents dans ce dossier. Les messages restent sur le serveur, sans suppression ni marquage comme lus.'),h('p',{},'Capacités serveur : IMAP '+(s.imap_available?'✓':'absent')+' · Images (GD) '+(s.gd_available?'✓':'absent')+' · Documents Office (LibreOffice) '+(s.office_available?'✓':'absent')),h('p',{class:'muted'},'Dernière relève : '+(s.last_poll?fmt(Number(s.last_poll)):'Jamais')),s.mail_error?h('p',{class:'err'},s.mail_error):'',s.wa_error?h('p',{class:'err'},s.wa_error):'',h('div',{class:'bar'},save,h('button',{onclick:async e=>{const button=e.currentTarget;button.disabled=true;try{await api('/documents/test',{method:'POST'});message.textContent='Connexion IMAP réussie avec les réglages enregistrés.';}catch(error){message.textContent=error.message;}finally{button.disabled=false;}}},'Tester la connexion enregistrée')));
 }catch(e){message.textContent=e.message;}}setTimeout(load,0);return box;
}

const show = (...n) => { dirtyChecks.clear(); root.classList.add('crm-workspace'); root.replaceChildren(nav(), h('div', {class:'crm-main'}, workspaceHeader(), h('div', {class:'crm-page'}, ...n.flat()))); paintCounters(); paintWa(); if (typeof paintMissedBadge === 'function') paintMissedBadge(); };
let CNT = {overdue:0, today:null, goal:0};
/** Badge des rappels en retard + progression de l'objectif quotidien (commerciaux). */
async function paintCounters() {
  try { CNT = await api('/counters'); } catch (e) { return; }
  const btn = root.querySelector('.dossier-states button[data-k="rappels"]');
  if (btn) { btn.querySelector('.ovd')?.remove(); if (CNT.overdue) btn.append(h('span', {class:'ovd', title:T('Rappels en retard')}, String(CNT.overdue))); }
  const g = root.querySelector('.goal');
  if (g && CNT.goal && CNT.today !== null) {
    const pc = Math.min(100, Math.round(100 * CNT.today / CNT.goal));
    g.replaceChildren(T('🎯 Aujourd’hui : ') + CNT.today + ' / ' + CNT.goal + T(' appels'), h('span', {class:'gbar'}, h('span', {style:'width:' + pc + '%'})));
  }
}
function workspaceHeader() {
  const name = (me.commerciaux || []).find(u => u.uid === me.uid)?.name || me.uid || '';
  return h('header', {class:'crm-session-header'}, h('button',{class:'crm-global-search',onclick:()=>go('search'),'aria-label':T('Recherche globale (Ctrl K)')},h('span',{},T('⌕ Rechercher un client, un numéro…')),h('kbd',{},'Ctrl K')), h('div', {class:'crm-session-who'}, h('span', {class:'crm-app-title'}, 'EasyCrm'),
    h('div', {class:'muted'}, name)),
    me.role === 'commercial' ? h('div', {class:'crm-session-actions'},
      me.prefs?.goal ? h('span', {class:'goal muted'}) : '', presenceControl()) :
      h('span', {class:'crm-role'}, me.role === 'admin' ? T('Administration') : me.role === 'superviseur' ? T('Supervision') : T('Consultation')));
}
function nav() {
  const icon = key => {
    const paths = {
      search:['M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0','m14.5 14.5 6 6'],
      neglected:['M12 3a9 9 0 1 1-9 9 9 9 0 0 1 9-9','M12 7v5l3 2'],
      documents:['m8 12 7-7a4 4 0 0 1 6 6l-9 9a6 6 0 0 1-8-8l9-9','m7 13 7-7a2 2 0 0 1 3 3l-8 8'],
      journee:['M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4','M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0'],
      agenda:['M7 3v4m10-4v4M4 10h16','M5 5h14a1 1 0 0 1 1 1v14H4V6a1 1 0 0 1 1-1Z','m8 15 2 2 5-5'],
      dossiers:['M3 7V5h6l2 2h10v13H3V7Z'],
      wa:['M20 11.5a8 8 0 0 1-11.8 7L3 20l1.5-5.2A8 8 0 1 1 20 11.5Z','M8 8c0 4 4 8 8 8l1-2-3-1-1 1-3-3 1-1-1-3-2 1Z'],
      sim:['M5 3h14v18H5Z','M8 6h8v4H8Z','M8 14h1m6 0h1m-8 3h1m6 0h1'],
      stats:['M4 3v18h17','M8 16v-4m5 4V8m5 8V5'],
      admin:['M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z','M9 3h6l.5 3 2.5 1 2.5-1 2 5-2.5 1v2l2.5 1-2 5-2.5-1-2.5 1-.5 3H9l-.5-3L6 19l-2.5 1-2-5L4 14v-2L1.5 11l2-5L6 7l2.5-1L9 3Z'],
      annonce:['M3 10v5h5l11 5V5L8 10H3Z','m8 15 2 6h3l-2-5M22 9v7'],
      manques:['M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z','m16 2 6 6m0-6-6 6'],
      commerciaux:['M9 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z','M2 21v-3a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v3','M17 4a4 4 0 0 1 0 7m2 3a5 5 0 0 1 3 4v3']
    };
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    for(const [name,value] of Object.entries({viewBox:'0 0 24 24',width:'19',height:'19',fill:'none',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false',class:'crm-nav-icon'}))svg.setAttribute(name,value);
    (paths[key]||paths.dossiers).forEach(d=>{const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',d);svg.append(p);});return svg;
  };

  const inDossiers = !!KINDS[tab], t = [];
  if (me.role === 'commercial') t.push(['journee',T('Ma journée')]);
  t.push(['agenda','Agenda'],['neglected','À relancer'],['search','Recherche']);
  t.push(['dossiers',T('Dossiers Clients')]);
  if (TEL.wa === 'api') t.push(['wa',T('WhatsApp')]);
  t.push(['stats',me.can.all ? T('Statistiques') : T('Mes statistiques')]);
  if (me.can.import) t.push(['admin',T('Administration')]);
  if (['admin','superviseur'].includes(me.role)) t.push(['manques',T('Appels manqués')],['commerciaux',T('Commerciaux')],['documents','Pièces reçues'],['annonce',T('Annonce')]);
  const SEC = {journee:T('Travail'), agenda:T('Travail'), neglected:T('Travail'), manques:T('Pilotage'), commerciaux:T('Pilotage'), search:T('Clients'), dossiers:T('Clients'), wa:T('Clients'), stats:T('Outils'), admin:T('Gestion'), documents:T('Gestion'), annonce:T('Gestion')};
  const items = []; let last = '';
  for (const [key, label] of t) { const sec = SEC[key] || T('Outils'); if (sec !== last) { items.push(h('div', {class:'crm-nav-sec'}, sec)); last = sec; }
    items.push(h('button', {class:(key === 'dossiers' ? inDossiers : tab === key) ? 'on' : '', 'data-k':key,
      'aria-current':(key === 'dossiers' ? inDossiers : tab === key) ? 'page' : null, onclick:() => go(key)}, icon(key), h('span',{class:'crm-nav-label'},label))); }
  const who = me.name || (me.commerciaux || []).find(u => u.uid === me.uid)?.name || me.uid || '';
  const role = {admin:T('Administrateur'), superviseur:T('Superviseur'), commercial:T('Commercial'), lecture:T('Consultation')}[me.role] || '';
  return h('aside', {class:'client-navigation crm-sidebar', 'aria-label':T('Navigation CRM')},
    h('div', {class:'crm-brand'}, h('span', {class:'crm-brand-mark', 'aria-hidden':'true'}, 'C'), h('strong', {}, 'EasyCrm')),
    h('div', {class:'nav', role:'navigation'}, items),
    h('div', {class:'crm-sidebar-note crm-sidebar-user'}, h('span', {class:'crm-avatar', 'aria-hidden':'true'}, (who.match(/[\p{L}\p{N}]+/gu) || ['?']).slice(0, 2).map(w => w[0]).join('').toUpperCase()),
      h('span', {}, h('strong', {}, who), h('small', {class:'muted'}, role))),
    h('div', {class:'crm-credit muted'}, T('Créé par Rafik DAOUD')));
}
/** Onglets des états de dossiers (au-dessus de la liste). */
function dossierTabs() {
  const states = TABS.slice(); if (me.can.all) states.push(['tous',T('Tous')]);
  return h('div', {class:'dossier-states crm-tabs', role:'group', 'aria-label':T('États des dossiers clients')},
    states.map(([key,label]) => h('button', {class:tab === key ? 'on' : '', 'data-k':key, 'aria-pressed':String(tab === key), onclick:() => go(key)}, label)));
}
function go(k) { if(typeof canLeave==='function'&&!canLeave(()=>go(k)))return; if (k === 'dossiers') k = 'nouveaux'; tab = k; if(k==='documents'){show(h('h2',{},'Pièces reçues'),documentsCard());return;} if(k==='search'||k==='neglected'){discovery(k);return;} if(k==='manques'){missedPage();return;} if(k==='agenda'){agenda();return;} if (k === 'journee' && me.role === 'commercial') myDay(); else if (k === 'wa') waList(); else if (k === 'stats') stats(); else if (k === 'admin') admin(); else if (k === 'annonce') show(h('h2', {}, T('Annonce')), announcementCard()); else if (k === 'commerciaux') presenceBoard(); else list(k); }
const modeOpts = none => [
  h('option', {value:'categorie'}, T('Par catégorie (groupe de chaque catégorie)')),
  h('option', {value:'auto'}, T('Équitablement (tous les commerciaux)')),
  me.groups.map(g => h('option', {value:'grp:' + g.id}, T('Tout vers le groupe ') + g.name)),
  none ? h('option', {value:''}, T('Non assignés')) : ''].flat();
async function distribute(mode, out, uids) {
  out.textContent = '…';
  try { const r = await api('/distribute', {method:'POST', body:{mode, uids: uids || []}}); out.textContent = r.assigned + T(' prospect(s) répartis.'); }
  catch (e) { out.textContent = e.message; }
}
function distButtons() {
  const out = h('span', {class:'muted'}), s = h('select', {}, modeOpts(false));
  return h('div', {class:'bar'}, s, h('button', {onclick: () => distribute(s.value, out)}, T('Répartir les non assignés')), out);
}

async function list(k) {
  const K = KINDS[k];
  sel.clear(); let rowsNow = [];
  const box = h('div', {}, T('Chargement…'));
  const q = h('input', {type:'search', placeholder:T('Nom, téléphone, commentaire…'), 'aria-label':T('Rechercher dans les dossiers'), value:filt.q});
  const bar = h('div', {class:'bar'}, q);
  let s, a;
  if (K.all) { s = h('select', {}, h('option', {value:''}, T('Tous statuts')), Object.entries(ST).map(([v, l]) => h('option', {value:v, selected: filt.status === v}, l))); bar.append(s); }
  if (me.can.all) { a = h('select', {}, h('option', {value:''}, T('Tous commerciaux')), me.commerciaux.map(u => h('option', {value:u.uid, selected: filt.assigned === u.uid}, u.name))); bar.append(a); }
  let page = 1;
  const SORTS = [['', T('Tri par défaut')], ['nom', T('Nom')], ['date', T('Date d’enregistrement')], ['statut', T('Statut')], ['wilaya', lab('c5')], ['categorie', lab('c2')], ['appel', T('Dernier appel')], ['rappel', T('Date de rappel')]];
  const so = h('select', {title:T('Trier par')}, SORTS.map(([v, l]) => h('option', {value:v, selected: sortBy.k === v}, l)));
  const sd = h('button', {title:T('Sens du tri'), onclick: () => { sortBy.d = sortBy.d === 'asc' ? 'desc' : 'asc'; syncSort(); load(); }}, sortBy.d === 'asc' ? T('↑ Croissant') : T('↓ Décroissant'));
  const syncSort = () => { so.value = sortBy.k; sd.textContent = sortBy.d === 'asc' ? T('↑ Croissant') : T('↓ Décroissant'); const nh = rowHead(!!me.can.assign, sortCol); head0?.replaceWith(nh); head0 = nh; };
  const sortCol = key => { sortBy.d = sortBy.k === key && sortBy.d === 'asc' ? 'desc' : 'asc'; sortBy.k = key; syncSort(); load(); };
  let head0 = null;
  so.addEventListener('change', () => { sortBy.k = so.value; syncSort(); load(); });
  bar.append(so, sd);
  const rf = h('input', {type:'date'}), rt = h('input', {type:'date'}), pf = h('input', {type:'date'}), pt = h('input', {type:'date'});
  const dbar = h('div', {class:'bar'}, h('label', {}, T('Inscrit du '), rf), h('label', {}, T('au '), rt), h('label', {}, T('Traité du '), pf), h('label', {}, T('au '), pt),
    h('button', {onclick: () => { [rf, rt, pf, pt].forEach(x => x.value = ''); load(); }}, T('Effacer les dates')));
  const moreFilters = h('details', {class:'crm-more-filters'}, h('summary', {}, T('Dates d’inscription et de traitement')), dbar);
  const dts = (v, add) => v ? Math.floor(new Date(v + 'T00:00:00').getTime() / 1000) + add : '';
  const selAll = h('input', {type:'checkbox', title:T('Tout cocher (page)'), onchange: e => { rowsNow.forEach(x => e.target.checked ? sel.add(x.id) : sel.delete(x.id)); box.querySelectorAll('.rsel').forEach(c => { c.checked = e.target.checked; }); refreshSel(); }});
  const selCnt = h('span', {class:'muted'}), selMsg = h('span', {class:'muted'});
  const selTo = h('select', {}, h('option', {value:''}, T('Transférer vers…')), h('option', {value:'__none'}, T('Non assigné')), me.commerciaux.map(u => h('option', {value:u.uid}, u.name)));
  const selBtn = h('button', {class:'primary', onclick: async () => {
    if (!selTo.value) { selMsg.textContent = T('Choisissez le commercial destinataire.'); return; }
    const who = (me.commerciaux.find(u => u.uid === selTo.value) || {}).name || (selTo.value === '__none' ? T('Non assigné') : selTo.value);
    if (!confirm(T('Transférer ') + sel.size + T(' prospect(s) vers « ') + who + T(' » ?'))) return;
    selMsg.textContent = '…';
    try { const r = await api('/transfer', {method:'POST', body:{ids:[...sel], to:selTo.value}}); sel.clear(); selMsg.textContent = '✔ ' + r.transferred + T(' prospect(s) transféré(s).'); load(true); }
    catch (e) { selMsg.textContent = e.message; }
  }}, T('Transférer la sélection'));
  const stTo = h('select', {}, h('option', {value:''}, T('Changer le statut en…')), Object.entries(ST).map(([v, l]) => h('option', {value:v}, l)));
  const stUn = h('label', {style:'white-space:nowrap'}, h('input', {type:'checkbox'}), T(' puis non assignés'));
  const stBtn = h('button', {onclick: async () => {
    if (!stTo.value) { selMsg.textContent = T('Choisissez le nouveau statut.'); return; }
    if (!confirm(T('Passer ') + sel.size + T(' prospect(s) en « ') + ST[stTo.value] + ' »' + (stUn.firstChild.checked ? T(' et les rendre non assignés') : '') + T(' ? Les rappels prévus et le compteur de tentatives sont remis à zéro.'))) return;
    selMsg.textContent = '…';
    try { const r = await api('/bulkstatus', {method:'POST', body:{ids:[...sel], to_status:stTo.value, assign_mode: stUn.firstChild.checked ? 'none' : 'keep'}}); sel.clear(); selMsg.textContent = '✔ ' + r.changed + T(' prospect(s) mis à jour.'); load(true); }
    catch (e) { selMsg.textContent = e.message; }
  }}, T('Appliquer le statut'));
  const selBar = me.can.assign ? h('div', {class:'bar selbar'}, h('label', {}, selAll, T(' Tout cocher (page)')), selCnt, selTo, selBtn, stTo, stUn, stBtn, selMsg) : '';
  function refreshSel() { selCnt.textContent = sel.size + T(' sélectionné(s)'); selBtn.disabled = !sel.size; stBtn.disabled = !sel.size; selAll.checked = !!rowsNow.length && rowsNow.every(x => sel.has(x.id)); }
  const pst = 'justify-content:space-between;align-items:center;margin:8px 0';
  const pager = h('div', {class:'bar', style:pst}), pagerB = h('div', {class:'bar', style:pst});
  const load = async (keep) => {
    if (keep !== true) page = 1;
    filt = {q:q.value, status: s ? s.value : '', assigned: a ? a.value : ''};
    const p = new URLSearchParams({q:filt.q, status: K.status || filt.status, assigned:filt.assigned, rappels: K.rappels ? 1 : '', asc: K.asc ? 1 : '',
      reg_from: dts(rf.value, 0), reg_to: dts(rt.value, 86400), proc_from: dts(pf.value, 0), proc_to: dts(pt.value, 86400),
      sort:sortBy.k, dir:sortBy.d, paged:1, limit:pageSize, offset:(page - 1) * pageSize});
    try {
      const r = await api('/prospects?' + p);
      const pages = pageSize ? Math.max(1, Math.ceil(r.total / pageSize)) : 1;
      if (page > pages) { page = pages; return load(true); }
      rowsNow = r.rows; ficheList = {ids: r.rows.map(x => String(x.id)), offset: (page - 1) * (pageSize || 0), total: r.total};
      box.replaceChildren(...(r.rows.length ? r.rows.map(x => row(x, me.can.assign ? refreshSel : null)) : [h('div', {class:'empty'}, h('strong', {}, T('Rien à traiter ici')), h('div', {class:'muted'}, T('Aucun prospect ne correspond à ce filtre.')))]));
      refreshSel();
      const go2 = n => { page = n; load(true); window.scrollTo(0, 0); };
      const from = r.total ? (page - 1) * (pageSize || 0) + 1 : 0, to = pageSize ? Math.min(page * pageSize, r.total) : r.total;
      const mk = () => [
        h('span', {class:'muted'}, from + '–' + to + T(' sur ') + r.total + ' ' + (r.total > 1 ? T('dossiers') : T('dossier')) + (!pageSize && r.total > 5000 ? T(' (5000 premiers affichés)') : '')),
        h('span', {class:'crm-pager'}, h('button', {'aria-label':T('Page précédente'), disabled: page <= 1, onclick: () => go2(page - 1)}, '‹'), h('span', {class:'muted'}, T('Page ') + page + ' / ' + pages),
          h('button', {'aria-label':T('Page suivante'), disabled: page >= pages, onclick: () => go2(page + 1)}, '›'), ' ',
          h('select', {onchange: e => { pageSize = Number(e.target.value); try { localStorage.setItem('easycrm_ps2', String(pageSize)); } catch (x) {} load(); }},
            [10, 20, 30, 0].map(n => h('option', {value:n, selected: n === pageSize}, n ? n + T(' par page') : T('Tout')))))];
      pager.replaceChildren(...mk()); pagerB.replaceChildren(...mk());
    } catch (e) { box.replaceChildren(h('p', {class:'err'}, e.message)); }
  };
  [q, s, a, rf, rt, pf, pt].forEach(e => e && e.addEventListener('change', () => load()));
  bar.classList.add('crm-filters');
  const head = h('div', {class:'crm-page-head'}, h('div', {}, h('h2', {}, K.t), h('p', {class:'muted'}, K.asc ? T('Du plus ancien au plus récent.') : T('Cliquez sur un client pour ouvrir sa fiche.'))),
    me.can.create ? h('div', {class:'crm-page-actions'}, h('button', {class:'primary', onclick: () => addForm()}, T('+ Nouveau client'))) : '');
  head0 = rowHead(!!me.can.assign, sortCol);
  const listCard = h('div', {class:'card crm-list'}, head0, box, pagerB);
  show(head, dossierTabs(), me.can.assign && K.all ? distButtons() : '', bar, moreFilters, selBar, listCard); load();
}
async function addForm(preset = {}, note = '') {
  const msg = h('div', {class:'err'});
  const asg = me.can.assign ? h('label', {style:'display:block;margin:5px 0'}, h('span', {class:'muted'}, T('Assigner à')),
    h('select', {'data-k':'assigned_to', style:'width:100%;box-sizing:border-box'}, h('option', {value:''}, T('Non assigné')), me.commerciaux.map(u => h('option', {value:u.uid}, u.name)))) : '';
  const box = h('div', {class:'card crm-new-client'}, h('h3', {style:'margin-top:0'}, T('Nouveau client')),
    note ? h('p', {class:'muted'}, note) : '',
    fieldsGrid(preset, false), asg,
    h('button', {class:'primary', style:'margin-top:8px', onclick: async e => {
      msg.textContent = ''; e.target.disabled = true;
      try { const r = await api('/prospects', {method:'POST', body: collect(box)}); detail(r.id); }
      catch (x) { msg.textContent = x.message; e.target.disabled = false; }
    }}, T('Enregistrer')), msg);
  const phIn = box.querySelector('[data-k="phone"]');
  if (phIn) {
    const w = h('div', {class:'err'}); phIn.after(w);
    phIn.addEventListener('change', async () => {
      w.replaceChildren();
      if (!phIn.value.trim()) return;
      try {
        const r = await api('/duplicate?phone=' + encodeURIComponent(phIn.value));
        if (r.exists) w.replaceChildren(T('⚠ Ce numéro existe déjà') + (r.name ? ' : « ' + r.name + ' »' + (r.assigned ? T(' (assigné à ') + r.assigned + ')' : T(' (non assigné)')) : T(' (fiche d’un autre commercial)')) + '. ',
          r.id ? h('a', {href:'#', onclick: e => { e.preventDefault(); detail(r.id); }}, T('Ouvrir la fiche')) : '');
      } catch (e) {}
    });
  }
  show(h('button', {onclick: () => go(tab)}, T('← Retour')), box);
}
const fieldLabel = (k, d) => (typeof lab === 'function' ? lab(k) : '') || ((me.fields || []).find(f => f.key === k) || {}).label || d;
function row(r, onSel) {
  const late = r.callback_at && Number(r.callback_at) < Date.now() / 1000 && STD[r.status] && STD[r.status].callback;
  const ck = onSel ? h('input', {type:'checkbox', class:'rsel', 'aria-label':T('Sélectionner ') + nm(r), checked: sel.has(r.id), onclick: e => { e.stopPropagation(); e.target.checked ? sel.add(r.id) : sel.delete(r.id); onSel(); }}) : '';
  const tel = r.phone && me.can.call;
  // Le lien ☎ garde son comportement (standard ou tel:) et ouvre aussi la fiche ; WhatsApp n'ouvre que WhatsApp.
  return h('div', {class:'row' + (late ? ' overdue' : ''), onclick: e => { if (e.target.closest('input, a.wa')) return; detail(r.id); }},
    ck ? h('div', {class:'cell-ck'}, ck) : '',
    h('div', {class:'cell-who'}, h('div', {class:'av'}, (nm(r).match(/[\p{L}\p{N}]+/gu) || ['?']).slice(0, 2).map(w => w[0]).join('').toUpperCase()),
      h('div', {class:'main'}, h('strong', {}, nm(r)), h('div', {class:'muted'}, r.phone || T('Sans numéro')))),
    h('div', {class:'cell cell-w'}, r.c5 || '—'),
    h('div', {class:'cell cell-c muted'}, r.c2 || '—'),
    h('div', {class:'cell cell-s side'}, badge(r.status)),
    h('div', {class:'cell cell-cb' + (late ? ' late' : '')}, r.callback_at ? (late ? T('En retard · ') : '') + fmt(Number(r.callback_at)) : '—'),
    h('div', {class:'cell cell-d muted', title: Number(r.last_call_at) ? T('Traité le ') + fmt(Number(r.last_call_at)) : T('Jamais traité')}, fmtD(r.created_at)),
    h('div', {class:'cell cell-act'},
      tel ? h('a', {class:'crm-row-btn call', href:'tel:' + r.phone, title:T('Appeler ') + r.phone, 'aria-label':T('Appeler ') + nm(r)}, '☎') : '',
      tel ? h('a', {class:'crm-row-btn wa', href:'https://wa.me/' + waNum(r.phone), target:'_blank', rel:'noopener noreferrer', title:'WhatsApp', 'aria-label':'WhatsApp ' + nm(r)}, '💬') : ''));
}
/** En-tête du tableau ; avec onSort, les titres trient la liste (2e clic : ordre inverse). */
function rowHead(withCk, onSort) {
  const col = (cls, label, key) => {
    if (!onSort || !key) return h('div', {class:cls}, label);
    const on = sortBy.k === key, arrow = on ? (sortBy.d === 'asc' ? ' ↑' : ' ↓') : '';
    return h('div', {class:cls, 'aria-sort': on ? (sortBy.d === 'asc' ? 'ascending' : 'descending') : 'none'},
      h('button', {type:'button', class:'sort-heading' + (on ? ' on' : ''), title:T('Trier par ') + String(label).toLowerCase(), onclick: () => onSort(key)}, label + arrow));
  };
  return h('div', {class:'row crm-row-head'}, withCk ? h('div', {class:'cell-ck'}) : '', col('cell-who', T('Client'), 'nom'),
    col('cell cell-w', fieldLabel('c5', T('Wilaya')), 'wilaya'), col('cell cell-c', fieldLabel('c2', T('Produit')), 'categorie'), col('cell cell-s', T('État'), 'statut'),
    col('cell cell-cb', T('Rappel'), 'rappel'), col('cell cell-d', T('Inscrit le'), 'date'), h('div', {class:'cell cell-act'}));
}

/* ───────── Appels manqués, session d'appels, objectifs (0.36) ───────── */
const agoTxt = t => { const m = Math.max(0, Math.round((Date.now() / 1000 - t) / 60)); return m < 1 ? 'à l’instant' : m < 60 ? 'il y a ' + m + ' min' : m < 1440 ? 'il y a ' + Math.round(m / 60) + ' h' : fmt(t); };
const delayTxt = s => s == null ? '—' : s < 3600 ? Math.max(1, Math.round(s / 60)) + ' min' : (s / 3600).toFixed(1).replace('.', ',') + ' h';
let missedCache = null;
/** Rappeler : le lien ☎ garde son comportement (Yeastar ou tel:), puis la fiche s'ouvre, ou le formulaire de création. */
function missedCallLink(r) {
  const open = () => r.prospect_id ? detail(r.prospect_id) : addForm({phone:r.phone}, T('Appel manqué du ') + fmt(r.last_at) + T(' : complétez la fiche pendant ou après l’appel.'));
  // Standard configuré et fiche connue : appel par le standard ; sinon lien tel: (softphone ou smartphone).
  if (TEL.pbx !== 'none' && r.prospect_id) return h('button', {class:'crm-btn crm-btn-primary', onclick: () => { pbxCall(r.prospect_id); open(); }}, T('☎ Rappeler'));
  return h('a', {class:'crm-btn crm-btn-primary', href:'tel:' + r.phone, onclick: () => setTimeout(open, 0)}, T('☎ Rappeler'));
}
function missedRow(r, opt) {
  const mine = r.assigned_to === me.uid, pool = !r.assigned_to;
  const msg = h('span', {class:'err', role:'status'});
  const how = h('select', {'aria-label':'Motif de clôture'}, h('option', {value:''}, 'Clore…'), h('option', {value:'manual_called'}, 'Déjà rappelé'),
    h('option', {value:'manual_wrong'}, 'Faux numéro / spam'), h('option', {value:'manual_other'}, 'Autre raison'));
  how.addEventListener('change', async () => { if (!how.value) return; try { await api('/missed/' + r.id + '/close', {method:'POST', body:{how:how.value}}); opt.reload(); } catch (e) { msg.textContent = e.message; how.value = ''; } });
  const actions = h('div', {class:'crm-missed-actions'});
  if (me.role === 'commercial' && pool) actions.append(h('button', {onclick: async e => { e.currentTarget.disabled = true; try { await api('/missed/' + r.id + '/take', {method:'POST'}); opt.reload(); } catch (x) { msg.textContent = x.message; opt.reload(); } }}, 'Je le prends'));
  if (mine || (opt.manager && me.can.call)) actions.append(missedCallLink(r));
  if (opt.manager) {
    const sel = h('select', {'aria-label':'Commercial'}, h('option', {value:''}, 'À prendre'), Object.entries(opt.commercials || {}).map(([uid, name]) => h('option', {value:uid, selected: uid === r.assigned_to}, name)));
    sel.addEventListener('change', async () => { try { await api('/missed/' + r.id + '/assign', {method:'POST', body:{uid:sel.value}}); opt.reload(); } catch (e) { msg.textContent = e.message; } });
    actions.append(sel);
  }
  if (mine || opt.manager) actions.append(how);
  return h('div', {class:'crm-missed-row' + (r.count > 1 ? ' is-repeat' : '')},
    h('div', {class:'crm-missed-who'}, h('strong', {}, r.name || r.phone), h('div', {class:'muted'}, (r.name ? r.phone + ' · ' : '') + (r.count > 1 ? r.count + ' appels manqués · ' : '') + 'dernier ' + agoTxt(r.last_at)
      + (r.attempts ? ' · ' + r.attempts + ' tentative' + (r.attempts > 1 ? 's' : '') : '') + (opt.manager && r.assigned_name ? ' · ' + r.assigned_name : ''))),
    actions, msg);
}
/** Carte « Appels manqués à rappeler » : les miens et ceux à prendre (commercial), ou tous (responsables). */
function missedCard({manager = false, filter = 'all', period = 'day', onStats = null} = {}) {
  const box = h('section', {class:'card crm-missed'}), body = h('div'), head = h('div', {class:'crm-card-head'});
  let busy = false;
  const reload = async () => {
    if (busy || !box.isConnected) return; busy = true;
    try {
      const r = await api('/missed?period=' + period); if (!Array.isArray(r?.rows)) throw new Error('Appels manqués indisponibles.'); missedCache = r; paintMissedBadge();
      if (onStats) onStats(r);
      let rows = r.rows;
      if (manager && filter === 'pool') rows = rows.filter(x => !x.assigned_to);
      else if (manager && filter !== 'all') rows = rows.filter(x => x.assigned_to === filter);
      const mine = rows.filter(x => x.assigned_to === me.uid), pool = rows.filter(x => !x.assigned_to);
      const opt = {manager, commercials: r.commercials, reload};
      head.replaceChildren(h('h3', {}, manager ? 'Appels manqués en attente' : 'Appels manqués à rappeler'), h('span', {class:'crm-count' + ((manager ? rows : mine).length ? ' hot' : '')}, String((manager ? rows : mine).length)));
      if (manager) body.replaceChildren(...(rows.length ? rows.map(x => missedRow(x, opt)) : [h('p', {class:'muted'}, 'Aucun appel manqué en attente.')]));
      else body.replaceChildren(...(mine.length ? mine.map(x => missedRow(x, opt)) : [h('p', {class:'muted'}, 'Aucun appel manqué à rappeler. 👍')]),
        pool.length ? h('details', {class:'crm-missed-pool'}, h('summary', {}, pool.length + ' appel' + (pool.length > 1 ? 's' : '') + ' manqué' + (pool.length > 1 ? 's' : '') + ' à prendre (sans commercial)'), pool.slice(0, 50).map(x => missedRow(x, opt))) : '');
    } catch (e) { body.replaceChildren(h('p', {class:'err'}, e.message)); }
    finally { busy = false; }
  };
  box.append(head, h('p', {class:'muted crm-missed-help'}, 'Appels entrants restés sans réponse d’une personne. Ils se ferment seuls quand le client est rappelé et répond, quand il rappelle et obtient une réponse, ou quand un résultat est saisi sur sa fiche.'), body);
  box.reload = reload; setTimeout(reload, 0);
  return box;
}
function paintMissedBadge() {
  if (!Array.isArray(missedCache?.rows)) return;
  const n = me.role === 'commercial' ? missedCache.rows.filter(x => x.assigned_to === me.uid).length : missedCache.rows.filter(x => !x.assigned_to).length;
  const b = root.querySelector('.crm-sidebar [data-k="' + (me.role === 'commercial' ? 'journee' : 'manques') + '"]');
  if (!b) return; b.querySelector('.ovd')?.remove(); if (n) b.append(h('span', {class:'ovd', title:'Appels manqués'}, String(n)));
}
/** Onglet responsables : indicateurs + liste à répartir. */
function missedPage() {
  let period = 'day', filter = 'all', card;
  const kpis = h('div', {class:'crm-kpis'});
  const paint = r => { const s = r.stats, by = s.by || {};
    kpis.replaceChildren(kpi('Numéros en appel manqué', s.missed, 'sur la période'), kpi('En attente', s.open, 'à rappeler', s.open ? 'warn' : ''),
      kpi('Clos', s.done, (by.callback || 0) + ' rappelés · ' + (by.client_recalled || 0) + ' ont rappelé · ' + (by.crm_result || 0) + ' résultat saisi'),
      kpi('Délai moyen avant rappel', delayTxt(s.avg_delay), 'médiane ' + delayTxt(s.median_delay) + ' · ' + s.attempted + ' rappel(s) mesuré(s)')); };
  const per = h('select', {'aria-label':'Période'}, [['day','Aujourd’hui'],['week','Cette semaine'],['month','Ce mois']].map(([v, l]) => h('option', {value:v}, l)));
  const who = h('select', {'aria-label':'Filtre'}, h('option', {value:'all'}, 'Tous les appels en attente'), h('option', {value:'pool'}, 'À prendre (sans commercial)'), (me.commerciaux || []).map(u => h('option', {value:u.uid}, u.name)));
  const rebuild = () => { const c = missedCard({manager:true, filter, period, onStats:paint}); card?.replaceWith(c); card = c; };
  per.addEventListener('change', () => { period = per.value; rebuild(); }); who.addEventListener('change', () => { filter = who.value; rebuild(); });
  card = missedCard({manager:true, filter, period, onStats:paint});
  show(h('div', {class:'crm-page-head'}, h('div', {}, h('h2', {}, 'Appels manqués'), h('p', {class:'muted'}, 'Appels entrants sans réponse d’une personne, regroupés par numéro. Les appels récents (4 h) sont confiés automatiquement au commercial du client ou au commercial en poste le moins chargé ; les autres sont à répartir.'))),
    h('div', {class:'bar crm-filters'}, per, who), kpis, card);
}
function kpi(label, value, hint = '', tone = '') { return h('div', {class:'crm-kpi' + (tone ? ' ' + tone : '')}, h('span', {class:'crm-kpi-label'}, label), h('strong', {}, String(value ?? '—')), hint ? h('small', {class:'muted'}, hint) : ''); }
function progress(n, goal) { const pc = goal ? Math.min(100, Math.round(100 * n / goal)) : 0; return h('span', {class:'crm-progress' + (goal && n >= goal ? ' done' : '')}, h('span', {style:'width:' + pc + '%'})); }

/** Session d'appels : enchaîne appels manqués (avec fiche), rappels en retard puis nouveaux dossiers. */
let callSession = null;
async function startSession() {
  const ids = [], add = id => { id = String(id); if (!ids.includes(id)) ids.push(id); };
  try { const m = missedCache || await api('/missed'); m.rows.filter(r => r.assigned_to === me.uid && r.prospect_id).forEach(r => add(r.prospect_id)); } catch (e) {}
  try { const now = Date.now() / 1000; (await api('/prospects?' + new URLSearchParams({rappels:1}))).filter(r => r.assigned_to === me.uid && Number(r.callback_at) && Number(r.callback_at) <= now).sort((a, b) => a.callback_at - b.callback_at).forEach(r => add(r.id)); } catch (e) {}
  try { (await api('/prospects?' + new URLSearchParams({status:'nouveau', asc:1}))).forEach(r => add(r.id)); } catch (e) {}
  if (!ids.length) { alert('Rien à appeler pour le moment : aucun rappel en retard ni nouveau dossier.'); return; }
  callSession = {ids, pos:0, done:0, started:Date.now()};
  detail(ids[0]);
}
function sessionBar(id) {
  if (!callSession) return '';
  const i = callSession.ids.indexOf(String(id)); if (i >= 0) callSession.pos = i;
  const left = callSession.ids.length - callSession.pos - 1, min = Math.round((Date.now() - callSession.started) / 60000);
  return h('div', {class:'crm-session-bar', role:'status'}, h('strong', {}, '▶ Session d’appels'),
    h('span', {}, callSession.done + ' traité' + (callSession.done > 1 ? 's' : '') + ' · ' + left + ' restant' + (left > 1 ? 's' : '') + ' · ' + min + ' min'),
    h('button', {onclick: () => sessionNext(false)}, 'Passer ce dossier'), h('button', {onclick: () => endSession()}, 'Terminer la session'));
}
function sessionNext(saved) {
  if (!callSession) return false;
  if (saved) callSession.done++;
  const nid = callSession.ids[callSession.pos + 1];
  if (!nid) { endSession(); return true; }
  callSession.pos++; detail(nid); return true;
}
function endSession() {
  if (!callSession) return;
  const s = callSession; callSession = null;
  go('journee');
  setTimeout(() => root.querySelector('.crm-page')?.prepend(h('div', {class:'card crm-session-end', role:'status'}, h('strong', {}, 'Session terminée : '),
    s.done + ' dossier' + (s.done > 1 ? 's' : '') + ' traité' + (s.done > 1 ? 's' : '') + ' en ' + Math.max(1, Math.round((Date.now() - s.started) / 60000)) + ' min.')), 300);
}

/** Objectifs par commercial (responsables). */
function goalsCard() {
  const box = h('section', {class:'card crm-goals'}), body = h('div'), msg = h('p', {class:'muted', role:'status'});
  const load = async () => {
    try {
      const r = await api('/goals');
      body.replaceChildren(h('div', {class:'crm-table-wrap'}, h('table', {class:'t crm-goals-table'}, h('thead', {}, h('tr', {}, ['Commercial', 'Aujourd’hui', 'Cette semaine', 'Objectif / jour', 'Objectif / semaine', ''].map(x => h('th', {}, x)))),
        h('tbody', {}, r.rows.map(g => {
          const day = h('input', {type:'number', min:0, max:1000, value: g.personal ? g.day : '', placeholder: String(r.default || 0), 'aria-label':'Objectif du jour de ' + g.name});
          const week = h('input', {type:'number', min:0, max:5000, value: g.week || '', placeholder:'—', 'aria-label':'Objectif de la semaine de ' + g.name});
          const save = h('button', {onclick: async () => { save.disabled = true; try { await api('/goals', {method:'POST', body:{uid:g.uid, day:Number(day.value) || 0, week:Number(week.value) || 0}}); msg.textContent = 'Objectifs de ' + g.name + ' enregistrés.'; load(); } catch (e) { msg.textContent = e.message; save.disabled = false; } }}, 'Enregistrer');
          return h('tr', {}, h('td', {}, g.name), h('td', {}, g.today + (g.day ? ' / ' + g.day : ''), g.day ? progress(g.today, g.day) : ''),
            h('td', {}, g.this_week + (g.week ? ' / ' + g.week : ''), g.week ? progress(g.this_week, g.week) : ''), h('td', {}, day), h('td', {}, week), h('td', {}, save));
        })))));
    } catch (e) { body.replaceChildren(h('p', {class:'err'}, e.message)); }
  };
  box.append(h('h3', {}, 'Objectifs d’appels'), h('p', {class:'muted'}, 'Laisser vide l’objectif du jour = objectif général (' + ((me.prefs || {}).goal || 0) + ' appels). Les appels comptés sont les résultats saisis dans le CRM.'), body, msg);
  setTimeout(load, 0); return box;
}

/** Note non modifiable : tentatives sans succès (réponses « avec date de rappel »), avec date et heure exactes. */
function attemptsBox(calls) {
  const a = (calls || []).filter(c => STD[c.result] && STD[c.result].callback).sort((x, y) => Number(x.created_at) - Number(y.created_at));
  if (!a.length) return '';
  const max = me.max_callbacks || 0;
  return h('div', {class:'card', style:'background:var(--color-background-dark,#f3f3f3);margin:8px 0', title:T('Note automatique, non modifiable')},
    h('strong', {}, T('🔒 Tentatives de rappel : ') + a.length + (max ? ' / ' + max : '')),
    ...a.map((c, i) => h('div', {}, T('Appel ') + (i + 1) + ' : ' + fmtS(Number(c.created_at)) + ' — ' + ST[c.result] + (c.reason ? ' — ' + c.reason : ''))),
    max && a.length >= max ? h('div', {class:'err'}, T('Limite atteinte.')) : '');
}
function callHistoryEntry(c) {
  return h('div', {class:'card call-history-entry'}, h('strong', {}, ST[c.result] || c.result), ' — ', fmt(Number(c.created_at)),
    c.reason ? h('div', {}, T('Motif : ') + c.reason) : '', c.note ? h('div', {class:'call-history-note'}, c.note) : '',
    c.callback_at ? h('div', {class:'muted'}, T('Rappel prévu : ') + fmt(Number(c.callback_at))) : '');
}

async function detail(id) {
  if(!canLeave(()=>detail(id)))return;
  let d;
  try {
    if (['admin','superviseur','commercial'].includes(me.role)) {
      await api('/prospects/' + id + '/recordings/reconcile', {method:'POST'}).catch(() => {});
    }
    d = await api('/prospects/' + id);
  } catch (e) { return show(h('p', {class:'err'}, e.message)); }
  const p = d.prospect;
  let sel = null;
  const note = h('textarea', {rows:2, placeholder:T('Note')});
  const cb = h('input', {type:'datetime-local'});
  const P = me.prefs || {};
  const reason = h('select', {}, h('option', {value:''}, T('— Motif (obligatoire) —')), (P.reasons || []).map(x => h('option', {value:x}, x)));
  const msg = h('div', {class:'err'});
  const form = h('div', {class:'crm-outcome-form', style:'display:none'});
  const hm = v => { const m = /^(\d{1,2}):(\d{2})$/.exec(v || ''); return m ? (+m[1]) * 60 + (+m[2]) : null; };
  const pad = n => String(n).padStart(2, '0');
  const toLocal = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  const winA = hm(P.cb_from), winB = hm(P.cb_to), gap = P.cb_gap || 0;
  /** ramène une date dans la plage de rappel autorisée */
  const fit = d => {
    if (winA === null || winB === null) return d;
    const m = d.getHours() * 60 + d.getMinutes();
    if (m < winA) d.setHours(Math.floor(winA / 60), winA % 60, 0, 0);
    else if (m > winB) { d.setDate(d.getDate() + 1); d.setHours(Math.floor(winA / 60), winA % 60, 0, 0); }
    return d;
  };
  const setCb = d => { cb.value = toLocal(fit(d)); };
  const inMin = n => setCb(new Date(Date.now() + Math.max(n, gap) * 60000));
  const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); const a = winA === null ? 540 : winA; d.setHours(Math.floor(a / 60), a % 60, 0, 0); cb.value = toLocal(d); };
  const cbHint = (winA !== null && winB !== null ? T('Plage autorisée : ') + P.cb_from + ' – ' + P.cb_to : '') + (gap ? (winA !== null ? ' · ' : '') + T('espacement minimum : ') + gap + T(' min') : '');
  const checkCb = () => {
    if (!cb.value) return T('Date et heure de rappel obligatoires');
    const t = new Date(cb.value).getTime();
    if (gap && t < Date.now() + gap * 60000 - 120000) return T('Le rappel doit être programmé au moins ') + gap + T(' min après l’appel.');
    if (winA !== null && winB !== null) { const d = new Date(t), m = d.getHours() * 60 + d.getMinutes(); if (m < winA || m > winB) return T('Rappel hors de la plage autorisée (') + P.cb_from + ' – ' + P.cb_to + ').'; }
    return '';
  };
  const pick = r => {
    sel = r;
    document.querySelectorAll('#easycrm .res button').forEach(b => b.classList.toggle('on', b.dataset.r === r));
    const needCb = !!(STD[r] && STD[r].callback);
    note.placeholder = STD[r] && STD[r].note ? T('Note (obligatoire)') : T('Note (facultatif)');
    const needRs = !!(STD[r] && STD[r].reason) || !!STD[r]?.reason_options?.length;
    reason.replaceChildren(h('option',{value:''},STD[r]?.reason?'— Motif obligatoire —':'— Motif facultatif —'),...(STD[r]?.reason_options||[]).map(x=>h('option',{value:x},x)));
    reason.hidden=true; const reasonButtons=h('div',{class:'crm-reason-options'},(STD[r]?.reason_options||[]).map(value=>h('button',{type:'button',onclick:e=>{reason.value=value;reasonButtons.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b===e.currentTarget));}},value)));
    if (needCb && !cb.value) inMin(60);
    form.replaceChildren(needRs ? h('div', {style:'margin:0 0 6px'}, reason, reasonButtons) : '', note,
      needCb ? h('p', {}, T('Date et heure de rappel :')) : '',
      needCb ? h('div', {class:'shortcuts'}, h('button', {onclick: () => inMin(60)}, T('Dans 1 h')), h('button', {onclick: () => inMin(120)}, T('Dans 2 h')), h('button', {onclick: () => inMin(240)}, T('Dans 4 h')), h('button', {onclick: tomorrow}, T('Demain'))) : '',
      needCb ? cb : '', needCb && cbHint ? h('div', {class:'muted'}, cbHint) : '',
      h('div', {class:'crm-outcome-actions'}, h('button', {class:'primary', onclick: save}, T('Enregistrer et client suivant →'))), msg);
    form.style.display = '';
  };
  const next = async () => {
    if (typeof sessionNext === 'function' && sessionNext(true)) return;
    tab = 'nouveaux';
    try {
      const rows = await api('/prospects?' + new URLSearchParams({status:'nouveau', asc:1}));
      const n = rows.find(r => String(r.id) !== String(id));
      if (n) return detail(n.id);
    } catch (e) {}
    list('nouveaux');
  };
  const save = async () => {
    msg.textContent = '';
    try {
      const needCb = !!(STD[sel] && STD[sel].callback);
      if (needCb) { const e1 = checkCb(); if (e1) { msg.textContent = e1; return; } }
      if (STD[sel] && STD[sel].reason && !reason.value) { msg.textContent = T('Un motif est obligatoire pour « ') + ST[sel] + ' ».'; return; }
      const body = {result:sel, note:note.value, reason: reason.value, at: Math.floor(Date.now() / 1000), callback_at: needCb && cb.value ? Math.floor(new Date(cb.value).getTime() / 1000) : null};
      try { const r = await api('/prospects/' + id + '/call', {method:'POST', body}); if (r && r.auto_closed) alert(T('Limite de ') + r.max + T(' tentative(s) atteinte : ce prospect est passé automatiquement en « ') + (ST.faux_numero || T('Injoignable / faux numéro')) + ' ».'); }
      catch (e) {
        if (!e.offline) throw e;
        queueCall(id, body);sel=null;dirtyChecks.delete('call');callDone();
        form.replaceChildren(h('p', {}, T('✔ Appel enregistré sur cet appareil (hors ligne). Il sera envoyé automatiquement au retour de la connexion.')),
          h('button', {class:'primary', onclick: () => go('nouveaux')}, T('Revenir à la liste')));
        return;
      }
      sel=null;dirtyChecks.delete('call');callDone();
      await next();
    } catch (e) { msg.textContent = e.offline ? T('Connexion indisponible.') : e.message; }
  };
  const ro = !me.can.call;
  const imsg = h('div', {class:'err'});
  const visF = (me.fields || []).filter(f => !f.hidden), shown = v => Array.isArray(v) ? v.join(', ') : String(v ?? '');
  const view = h('div', {class:'crm-info-view'});
  const paintView = () => {
    const pairs = visF.filter(f => f.type !== 'textarea').map(f => [f.label, shown(fval(p, f))]).filter(([, v]) => v.trim());
    const notes = visF.filter(f => f.type === 'textarea').map(f => [f.label, shown(fval(p, f))]).filter(([, v]) => v.trim());
    view.replaceChildren(h('dl', {class:'crm-dl'}, ...pairs.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]), h('dt', {}, T('Inscrit le')), h('dd', {}, fmt(Number(p.created_at)))),
      ...notes.map(([k, v]) => h('div', {class:'crm-note', title:k}, v)));
  };
  paintView();
  const edit = h('div', {class:'crm-info-edit'});
  const toggle = h('button', {type:'button', class:'crm-info-toggle', onclick: () => { edit.hidden = !edit.hidden; view.hidden = !edit.hidden; toggle.textContent = edit.hidden ? T('✎ Modifier') : T('Fermer'); }}, T('✎ Modifier'));
  const info = h('div', {class:'card'}, h('div', {class:'crm-card-head'}, h('h3', {}, T('Informations client')), ro ? '' : toggle), view, edit);
  edit.append(fieldsGrid(p, ro),
    ro ? '' : h('button', {class:'primary', style:'margin-top:8px', onclick: async () => {
      imsg.className = 'err'; imsg.textContent = '';
      try { const snapshot=collect(info); await api('/prospects/' + id + '/update', {method:'POST', body: {...snapshot,_base_note:String(p.remarque||'')}}); if('remarque' in snapshot)p.remarque=snapshot.remarque;
        for (const f of visF) if (f.key in snapshot) { if (f.builtin) p[f.key] = snapshot[f.key]; else (p.extra = p.extra || {})[f.key] = snapshot[f.key]; } paintView(); info.dispatchEvent(new CustomEvent('crm-saved',{detail:snapshot})); imsg.className = 'muted'; imsg.textContent = T('Informations enregistrées.'); }
      catch (e) { imsg.textContent = e.message; }
    }}, T('Enregistrer les informations')), imsg);
  const asg = me.can.assign ? h('select', {onchange: async e => { try { await api('/prospects/' + id + '/assign', {method:'POST', body:{uid:e.target.value}}); } catch (x) { alert(x.message); } }},
    h('option', {value:''}, T('Non assigné')), me.commerciaux.map(u => h('option', {value:u.uid, selected: p.assigned_to === u.uid}, u.name))) : '';
  edit.hidden = true;
  const pos = ficheList.ids.indexOf(String(id));
  const stepTo = dd => { const nid = ficheList.ids[pos + dd]; if (nid) detail(nid); };
  const crumb = h('div', {class:'crm-crumb'},
    h('button', {class:'crm-back', onclick: () => go(tab)}, '← ' + (KINDS[tab]?.t || T('Retour'))),
    pos >= 0 ? h('div', {class:'crm-stepper'}, h('span', {class:'muted'}, T('Dossier ') + (ficheList.offset + pos + 1) + ' / ' + ficheList.total),
      h('button', {class:'crm-icon-btn', 'aria-label':T('Dossier précédent'), disabled: pos <= 0, onclick: () => stepTo(-1)}, '‹'),
      h('button', {class:'crm-icon-btn', 'aria-label':T('Dossier suivant'), disabled: pos >= ficheList.ids.length - 1, onclick: () => stepTo(1)}, '›')) : '');
  const initials = (nm(p).match(/[\p{L}\p{N}]+/gu) || ['?']).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  const late = p.callback_at && Number(p.callback_at) < Date.now() / 1000;
  const meta = [p.phone ? h('span', {}, '☎ ' + p.phone) : h('span', {class:'muted'}, T('Aucun numéro')), p.c5 ? h('span', {}, p.c5) : '', p.c2 ? h('span', {}, shown(p.c2)) : '',
    h('span', {}, T('Inscrit le ') + fmtD(p.created_at)), h('span', {}, T('Traité le ') + (Number(p.last_call_at) ? fmt(Number(p.last_call_at)) : '—')),
    p.callback_at ? h('span', {class: late ? 'crm-late' : 'crm-callback'}, (late ? T('Rappel en retard · ') : T('Rappel ')) + fmt(Number(p.callback_at))) : ''];
  const busy = () => { callBusy = {pid:String(id), until:Date.now() + 20 * 60000}; };
  const hero = h('section', {class:'card crm-hero'},
    h('div', {class:'crm-avatar', 'aria-hidden':'true'}, initials),
    h('div', {class:'crm-hero-main'}, h('div', {class:'crm-hero-title'}, h('h2', {}, nm(p)), badge(p.status)), h('div', {class:'crm-meta'}, ...meta)),
    h('div', {class:'crm-hero-actions'},
      p.phone && me.can.call ? (TEL.wa === 'link' ? h('a', {class:'crm-btn crm-btn-wa', target:'_blank', rel:'noopener noreferrer', href:'https://wa.me/' + waNum(p.phone)}, 'WhatsApp')
        : h('button', {class:'crm-btn crm-btn-wa', onclick: () => waSend(id, p)}, T('Envoyer un WhatsApp'))) : '',
      p.phone && me.can.call ? (TEL.pbx === 'none' ? h('a', {class:'crm-btn crm-btn-primary call', href:'tel:' + p.phone}, T('☎ Appeler'))
        : h('button', {class:'crm-btn crm-btn-primary call', onclick: () => { busy(); pbxCall(id); }}, T('☎ Appeler via le standard'))) : ''));
  const outcome = me.can.call ? h('section', {class:'card crm-outcome'},
      h('div', {class:'crm-card-head'}, h('h3', {}, T('Résultat de l’appel')), h('span', {class:'muted crm-kbd-hint'}, T('Touches 1 à ') + Math.min(RES.length, 9))),
      h('div', {class:'res'}, RES.map((r, i) => h('button', {'data-r': r, style:'--sc:' + (STC[r] || '#888') + ';--si:' + inkOn(STC[r] || '#888'), onclick: () => pick(r)}, i < 9 ? h('kbd', {}, String(i + 1)) : '', ST[r]))),
      form)
    : h('p', {class:'muted'}, T('Consultation seule.'));
  ficheKeys = me.can.call ? {pid: String(id), res: RES, pick} : null;
  show(typeof sessionBar === 'function' ? sessionBar(id) : '', crumb, hero,
    h('div', {class:'cols', 'data-pid': String(id)},
      h('div', {class:'crm-col-main'},
        outcome,
        attemptsBox(d.calls.filter(c => Number(c.created_at) >= Number(p.reset_at || 0))),
        p.phone && TEL.wa === 'api' ? waOnProspect(id) : '',
        d.recordings && d.recordings.length ? h('section', {class:'card'}, h('h3', {}, T('Enregistrements')), d.recordings.map(recRow)) : '',
        chronology(id)),
      h('div', {class:'crm-col-side'}, asg ? h('label', {class:'card crm-assign'}, h('span', {class:'muted'}, T('Commercial')), asg) : '', info,
        me.can.delete ? h('button', {class:'crm-danger-link', onclick: async () => { if (confirm(T('Supprimer ce prospect ? Ses pièces jointes seront conservées dans Pièces reçues.'))) { await api('/prospects/' + id + '/delete', {method:'POST'}); go('tous'); } }}, T('Supprimer ce client')) : '')));
  clientWorkspace(p,info,form,note,reason,cb,()=>sel,save);
}

const TEL = new Proxy({}, {get: (_, k) => ((me && me.tel) || {pbx:'none', wa:'link'})[k]});
async function pbxCall(id) {
  try {
    const r = await api('/prospects/' + id + '/pbxcall', {method:'POST'});
    if (r.url) { location.href = r.url; } else { alert(T(r.message)); }
  } catch (e) { alert(e.message); }
}
async function waSend(id, p) {
  const t = prompt(T('Message WhatsApp à envoyer'), TF(T('Bonjour {0}, '), p.firstname || ''));
  if (!t) return;
  try { const r = await api('/prospects/' + id + '/wasend', {method:'POST', body:{text:t}}); alert(T(r.message)); detail(id); }
  catch (e) { alert(e.message); }
}
function multi(label, opts) {
  const boxes = opts.map(o => h('label', {style:'display:block;padding:3px 10px;white-space:nowrap'}, h('input', {type:'checkbox', value:o.v}), ' ' + o.t));
  const sum = h('summary', {style:'cursor:pointer;padding:6px 10px;border:1px solid var(--color-border);border-radius:6px'}, label);
  const el = h('details', {style:'position:relative;display:inline-block'}, sum,
    h('div', {style:'position:absolute;z-index:50;background:var(--color-main-background);border:1px solid var(--color-border);border-radius:6px;padding:4px 0;max-height:260px;overflow:auto;min-width:210px'}, boxes));
  const values = () => boxes.map(l => l.firstChild).filter(i => i.checked).map(i => i.value);
  boxes.forEach(l => l.firstChild.addEventListener('change', () => { const n = values().length; sum.textContent = n ? label + ' (' + n + ')' : label; }));
  return {el, values};
}

function statusChart(rows) {
  const cnt = {}; rows.forEach(r => { cnt[r.status] = Number(r.n); });
  const keys = Object.keys(ST), total = keys.reduce((a, k) => a + (cnt[k] || 0), 0), max = Math.max(1, ...keys.map(k => cnt[k] || 0));
  if (!total) return h('p', {class:'muted'}, T('Aucun prospect.'));
  return h('div', {class:'card'}, h('div', {class:'muted', style:'margin-bottom:6px'}, T('Total : ') + total + T(' dossier(s)')),
    keys.map(k => { const n = cnt[k] || 0;
      return h('div', {style:'display:flex;align-items:center;gap:8px;margin:5px 0'},
        h('div', {style:'width:150px;flex:none;font-size:13px'}, ST[k]),
        h('div', {style:'flex:1;background:var(--color-background-dark);border-radius:6px;height:20px;overflow:hidden'},
          h('div', {style:'height:100%;border-radius:6px;width:' + (n / max * 100) + '%;background:' + STC[k]})),
        h('div', {style:'width:90px;flex:none;text-align:right;font-size:13px'}, h('strong', {}, String(n)), ' (' + Math.round(n / total * 100) + ' %)')); }));
}
function hoursChart(hrs) {
  const max = Math.max(1, ...hrs), total = hrs.reduce((a, b) => a + b, 0);
  if (!total) return h('div', {class:'card muted'}, T('Aucun appel sur la période.'));
  const best = hrs.indexOf(Math.max(...hrs));
  return h('div', {class:'card'},
    h('div', {style:'display:flex;align-items:flex-end;gap:3px;height:160px;padding-top:18px'}, hrs.map((n, i) =>
      h('div', {title: i + 'h–' + (i + 1) + 'h : ' + n + T(' appel(s)'), style:'flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;height:100%;min-width:0'},
        h('span', {style:'font-size:10px'}, n ? String(n) : ''),
        h('div', {style:'width:100%;border-radius:4px 4px 0 0;background:#3b82f6;opacity:' + (i === best ? 1 : .65) + ';height:' + (n / max * 100 * .85) + '%;min-height:' + (n ? 2 : 0) + 'px'})))),
    h('div', {style:'display:flex;gap:3px;margin-top:4px'}, hrs.map((n, i) => h('span', {style:'flex:1;text-align:center;font-size:10px;color:var(--color-text-maxcontrast)'}, String(i)))),
    h('div', {class:'muted', style:'margin-top:6px'}, total + T(' appel(s) — heure la plus active : ') + best + 'h–' + (best + 1) + 'h (' + hrs[best] + ')'));
}
async function stats() {
  const nameOf = u => (me.commerciaux.find(c => c.uid === u) || {name:u}).name;
  const box = h('div', {}, T('Chargement…')), sum = h('div');
  const from = h('input', {type:'date'}), to = h('input', {type:'date'});
  const usr = multi(T('Commerciaux'), me.commerciaux.map(u => ({v:u.uid, t:u.name})));
  const grp = multi(T('Groupes'), me.groups.map(g => ({v:g.id, t:g.name})));
  const cat = multi(lab('c2'), me.options.c2.map(c => ({v:c, t:c})));
  const res = h('select', {}, h('option', {value:''}, T('Tous résultats')), RES.map(k => h('option', {value:k}, ST[k])));
  const td = t => h('td', {style:'padding:6px 4px;vertical-align:top'}, t);
  const params = () => {
    const day = (v, add) => v ? Math.floor(new Date(v + 'T00:00:00').getTime() / 1000) + add : '';
    return new URLSearchParams({user: me.can.all ? usr.values().join('|') : '', group: me.can.all ? grp.values().join('|') : '', cat: cat.values().join('|'),
      result: res.value, from: day(from.value, 0), to: day(to.value, 86400), tz: -new Date().getTimezoneOffset(), lang: window.EC_LANG || 'fr'});
  };
  let jp = null, jpage = 1, jsize = 10, jsort = {k:'date', d:'desc'};
  try { const v = localStorage.getItem('easycrm_jps2'); if (v !== null && [0, 10, 20, 30].includes(Number(v))) jsize = Number(v); } catch (e) {}
  const jq = h('input', {type:'search', placeholder:T('Rechercher dans le journal…')});
  const jpg = h('div', {class:'bar', style:'justify-content:space-between;align-items:center;margin:8px 0'});
  const directions = {inbound:T('Entrant'),outbound:T('Sortant'),unknown:T('Indéterminé')};
  const sense = h('select', {'aria-label':T('Sens')}, h('option',{value:''},T('Tous les sens')),
    Object.entries(directions).map(([value,label])=>h('option',{value},label)));
  const journalCounts = h('div', {class:'bar'});
  const journalStatus = h('p', {role:'status',class:'muted'});
  const jhead = [['date', T('Date et heure')], ['user', T('Commercial')], ['client', T('Client')], ['phone', T('Téléphone')], ['direction', T('Sens')], ['cat', lab('c2')], ['result', T('Résultat')], ['note', T('Note')]];
  const journalParams = () => {
    const p = new URLSearchParams(jp);
    p.set('q', jq.value); p.set('direction', sense.value); p.set('sort', jsort.k); p.set('dir', jsort.d);
    return p;
  };
  let journalRequest = 0;
  const jload = async () => {
    if (!jp) return;
    const request = ++journalRequest;
    const p = journalParams();
    p.set('limit', jsize); p.set('offset', (jpage - 1) * jsize);
    try {
      const r = await api('/journal?' + p), pages = jsize ? Math.max(1, Math.ceil(r.total / jsize)) : 1;
      if (request !== journalRequest) return;
      journalCounts.replaceChildren(...[['inbound','Appels entrants'],['outbound','Appels sortants']].map(([key,label])=>
        h('button',{type:'button','aria-pressed':String(sense.value===key),onclick:()=>{
          sense.value=sense.value===key?'':key;jpage=1;jload();
        }},T(label)+' · '+r.counts[key])));
      if (jpage > pages) { jpage = pages; return jload(); }
      const go3 = n => { jpage = n; jload(); };
      jpg.replaceChildren(h('span', {class:'muted'}, r.total + T(' appel(s) — page ') + jpage + ' / ' + pages),
        h('span', {}, h('button', {disabled: jpage <= 1, onclick: () => go3(jpage - 1)}, T('◀ Précédent')), ' ', h('button', {disabled: jpage >= pages, onclick: () => go3(jpage + 1)}, T('Suivant ▶')), ' ',
          h('select', {onchange: e => { jsize = Number(e.target.value); try { localStorage.setItem('easycrm_jps2', String(jsize)); } catch (x) {} jpage = 1; jload(); }},
            [10, 20, 30, 0].map(n => h('option', {value:n, selected: n === jsize}, n ? n + T(' par page') : T('Tout'))))));
      box.replaceChildren(r.rows.length ? h('table', {style:'width:100%;border-collapse:collapse'},
        h('thead', {}, h('tr', {}, jhead.map(([k, t]) => h('th', {style:'text-align:left;padding:4px;cursor:pointer;white-space:nowrap;user-select:none', title:T('Trier'), onclick: () => { if (jsort.k === k) jsort.d = jsort.d === 'asc' ? 'desc' : 'asc'; else { jsort.k = k; jsort.d = k === 'date' ? 'desc' : 'asc'; } jpage = 1; jload(); }},
          t + ' ', h('small', {style: jsort.k === k ? '' : 'opacity:.35'}, jsort.k === k ? (jsort.d === 'asc' ? '▲' : '▼') : '⇅'))))),
        h('tbody', {}, r.rows.map(x => h('tr', {style:'border-top:1px solid var(--color-border);cursor:pointer', onclick: () => detail(x.prospect_id)},
          td(fmt(Number(x.created_at))), td(x.user_name),
          td(h('button',{type:'button',onclick:e=>{e.stopPropagation();detail(x.prospect_id);}},nm(x))),
          td(x.phone), td(directions[x.call_direction] || directions.unknown), td(x.c2 || ''), td(badge(x.result), x.reason ? ' · ' + x.reason : ''), td(x.note || ''))))) : h('p', {class:'muted'}, T('Aucun appel.')));
    } catch (e) { if (request === journalRequest) box.replaceChildren(h('p', {class:'err'}, e.message)); }
  };
  sense.addEventListener('change',()=>{jpage=1;jload();});
  const exportButton = me.can.export ? h('button',{type:'button',onclick:async e=>{
    if (!jp) return;
    const button=e.currentTarget;
    button.disabled=true;journalStatus.textContent='';
    try {
      const p=journalParams();p.set('export','1');
      const r=await api('/journal?'+p);
      if (!window.XLSX) throw new Error(T('Lecteur Excel indisponible : rechargez la page (Ctrl+F5).'));
      const columns=jhead.filter(([key])=>r.export_phone || !['phone','note'].includes(key));
      const values=x=>({date:fmt(Number(x.created_at)),user:x.user_name,client:nm(x),phone:x.phone,
        direction:directions[x.call_direction]||directions.unknown,cat:x.c2,result:ST[x.result]||x.result,note:x.note});
      const workbook=window.XLSX.utils.book_new();
      window.XLSX.utils.book_append_sheet(workbook,window.XLSX.utils.aoa_to_sheet([
        columns.map(([,label])=>label),...r.rows.map(row=>{
          const data=values(row);return columns.map(([key])=>data[key]||'');
        })
      ]),'Journal');
      window.XLSX.writeFile(workbook,'easycrm_journal_appels.xlsx');
    } catch (error) { journalStatus.textContent=error.message; }
    finally { button.disabled=false; }
  }},T('Exporter Excel')) : '';
  let jt; jq.addEventListener('input', () => { clearTimeout(jt); jt = setTimeout(() => { jpage = 1; jload(); }, 300); });
  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const hbox = h('div');
  const setRange = (a, b) => { from.value = a ? iso(a) : ''; to.value = b ? iso(b) : ''; load(); };
  const dAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return d; };
  const presets = h('span', {style:'display:inline-flex;gap:4px;flex-wrap:wrap'},
    h('button', {onclick: () => setRange(new Date(), new Date())}, T('Aujourd’hui')),
    h('button', {onclick: () => setRange(dAgo(1), dAgo(1))}, T('Hier')),
    h('button', {onclick: () => setRange(dAgo(6), new Date())}, T('7 jours')),
    h('button', {onclick: () => { const n = new Date(); setRange(new Date(n.getFullYear(), n.getMonth(), 1), n); }}, T('Ce mois')),
    h('button', {onclick: () => setRange(null, null)}, T('Toute la période')));
  from.value = to.value = iso(new Date());
  const upd = h('span', {class:'muted'});
  const rbtn = h('button', {class:'primary', onclick: () => load()}, T('↻ Actualiser'));
  const load = async () => {
    const p = params();
    refreshPersonalTimes();
    rbtn.disabled = true; rbtn.textContent = T('↻ Actualisation…');
    try {
      jp = p; jpage = 1;
      const [, s] = await Promise.all([jload(), api('/stats?' + p)]);
      hbox.replaceChildren(hoursChart(s.hours || []));
      upd.textContent = T('Mis à jour à ') + new Date().toLocaleTimeString(window.EC_LOCALE || 'fr-FR', {hour:'2-digit', minute:'2-digit', second:'2-digit'});
      const by = {};
      s.calls.forEach(c => { (by[c.user_id] = by[c.user_id] || {})[c.result] = c.n; });
      const cbk = new Set(Object.values(STD).filter(x => x.callback).map(x => x.key)), perf = {};
      s.calls.forEach(c => { const o = perf[c.user_id] = perf[c.user_id] || {n:0, ct:0, it:0}; const n = Number(c.n); o.n += n; if (!cbk.has(c.result) && c.result !== 'faux_numero') o.ct += n; if (c.result === 'interesse') o.it += n; });
      Object.keys(s.today || {}).forEach(u => { perf[u] = perf[u] || {n:0, ct:0, it:0}; });
      const pct = (a, b) => b ? Math.round(100 * a / b) + ' %' : '—';
      const goal = Number(s.goal) || 0;
      const rsum = (s.reasons || []).reduce((a, x) => a + Number(x.n), 0);
      sum.replaceChildren(
        h('h3', {}, T('Résultats d’appels par type de réponse')),
        h('p', {class:'muted'}, T('Nombre de résultats d’appel sur la période des statistiques, y compris les rappels et les réponses personnalisées. Plusieurs appels sur un dossier sont comptés ici séparément.')),
        callResponsesTable(s.calls),
        h('h3', {}, T('Performance par commercial')),
        Object.keys(perf).length ? h('div', {style:'overflow-x:auto'}, h('table', {class:'t'},
          h('thead', {}, h('tr', {}, [T('Commercial'), goal ? T('Aujourd’hui / objectif') : T('Aujourd’hui'), T('Appels (période)'), T('Contacts'), T('Taux de contact'), T('Intéressés'), T('Taux d’intérêt')].map(x => h('th', {}, x)))),
          h('tbody', {}, Object.entries(perf).map(([u, o]) => { const t = Number((s.today || {})[u] || 0); return h('tr', {},
            h('td', {}, nameOf(u)), h('td', {}, t + (goal ? ' / ' + goal + ' ' : ''), goal ? h('span', {class:'pbar'}, h('span', {style:'width:' + Math.min(100, Math.round(100 * t / goal)) + '%'})) : ''),
            h('td', {}, o.n), h('td', {}, o.ct), h('td', {}, pct(o.ct, o.n)), h('td', {}, o.it), h('td', {}, pct(o.it, o.ct))); })))) : h('p', {class:'muted'}, T('Aucun appel sur la période.')),
        h('p', {class:'muted'}, T('Contact = appel abouti (hors « sans réponse / à rappeler » et faux numéro). Taux d’intérêt = intéressés / contacts.')),
        ...((s.reasons || []).length ? [h('h3', {}, T('Motifs de refus')), h('div', {class:'card'}, s.reasons.map(x => h('div', {}, x.reason + ' : ', h('strong', {}, x.n), ' (' + Math.round(100 * Number(x.n) / rsum) + ' %)')))] : []),
        h('h3', {}, T('Nombre d’appels par heure')),
        hbox,
        h('h3', {}, T('Nombre de dossiers par statut')),
        statusChart(s.status),
        h('h3', {}, T('Prospects par statut')),
        h('div', {class:'card'}, s.status.length ? s.status.map(r => h('div', {}, (ST[r.status] || r.status) + ' : ', h('strong', {}, r.n))) : T('Aucun prospect.')),
        h('h3', {}, me.can.all ? T('Appels par commercial') : T('Mes appels')),
        ...Object.entries(by).map(([u, r]) => h('div', {class:'card'}, h('strong', {}, nameOf(u)), RES.map(k => h('div', {}, ST[k] + ' : ' + (r[k] || 0))))));
    } catch (e) { box.replaceChildren(h('p', {class:'err'}, e.message)); }
    rbtn.disabled = false; rbtn.textContent = T('↻ Actualiser');
  };
  const xl = async () => {
    try {
      const r = await fetch(API + '/export?' + params(), {headers:{requesttoken: tok()}});
      if (!r.ok) throw new Error(T('Erreur ') + r.status);
      const blob = await r.blob();
      if (window.CRMApp && window.CRMApp.saveFile) {
        const rd = new FileReader();
        rd.onload = () => window.CRMApp.saveFile('easycrm_resultats.xlsx', String(rd.result).split(',')[1]);
        rd.readAsDataURL(blob);
        return;
      }
      const u = URL.createObjectURL(blob);
      const a = h('a', {href:u, download:'easycrm_resultats.xlsx'});
      document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(u);
    } catch (e) { alert(e.message); }
  };
  show(h('h2', {}, me.can.all ? T('Statistiques') : T('Mes statistiques')),
    me.role === 'commercial' ? personalTimesCard() : '',
    h('div', {class:'bar'}, me.can.all ? [usr.el, grp.el] : '', cat.el, res, h('label', {}, T('Du '), from), h('label', {}, T('Au '), to), presets, rbtn, me.can.export ? h('button', {onclick: xl, title: me.can.export_phone ? '' : T('Export sans numéros de téléphone')}, T('⬇ Télécharger Excel') + (me.can.export_phone ? '' : T(' (sans téléphone)'))) : '', upd),
    h('h3', {}, T('Journal des appels')), h('div', {class:'bar'}, jq, sense, exportButton), journalCounts, journalStatus, jpg,
    h('div', {style:'overflow-x:auto'}, box), sum);
  [usr.el, grp.el, cat.el, res, from, to].forEach(e => e.addEventListener('change', load));
  load();
}

/** Lit un fichier Excel (.xls/.xlsx), nettoie les lignes, supprime les doublons de numéros ; renvoie {csv, total, kept, dupInFile, empty}. */
async function excelToCsv(f) {
  if (!window.XLSX) throw new Error(T('Lecteur Excel indisponible : rechargez la page (Ctrl+F5).'));
  const wb = XLSX.read(await f.arrayBuffer(), {type:'array'});
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws) throw new Error(T('Feuille Excel vide.'));
  const rows = XLSX.utils.sheet_to_json(ws, {header:1, raw:false, defval:''}).map(r => r.map(c => String(c == null ? '' : c).replace(/\s+/g, ' ').trim()));
  const flat = v => String(v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const ph = me.phone || {cc:'', trunk:''};
  const digits = v => { let d = String(v).replace(/\D+/g, ''); if (ph.cc) { if (d.startsWith('00' + ph.cc)) d = d.slice(2 + ph.cc.length); else if (d.startsWith(ph.cc) && d.length >= ph.cc.length + 8) d = d.slice(ph.cc.length); }
    if (ph.trunk && d && !d.startsWith(ph.trunk)) d = ph.trunk + d; return d; };
  const looksPhone = v => digits(v).length >= 7;
  // en-tête : si la 1re ligne contient déjà un numéro, il n'y a pas d'en-tête
  let start = 1; const first = rows[0] || [];
  if (first.some(looksPhone) && !first.some(c => /t[eé]l|phone|nom|name/i.test(c))) start = 0;
  // colonnes : par nom d'en-tête si reconnu, sinon ordre standard
  const stdDef = [['lastname', /nom|name|client/], ['phone', /t[eé]l|phone|mobile|gsm|num/], ['c5', /wilaya|r[eé]gion|ville|province|city/], ['c2', /cat[eé]g|produit|product/], ['c3', /emploi|profession|job|poste/], ['c4', /salaire|revenu|income/], ['remarque', /comment|remarque|note|observ/]];
  const std = stdDef.map(([k, re]) => ({test: c => re.test(flat(c)) || flat(c) === flat(lab(k))}));
  const cust = (me.fields || []).filter(f => !f.builtin);
  const cmap = cust.map(f => start === 0 ? -1 : first.findIndex(c => flat(c) === flat(f.label)));
  const idx = std.map((re, i) => { if (start === 0) return i; const j = first.findIndex((c, k) => !cmap.includes(k) && re.test(c)); return j; });
  const map = idx.every(j => j >= 0) || idx[0] >= 0 && idx[1] >= 0 ? idx.map((j, i) => j >= 0 ? j : -1) : std.map((_, i) => i);
  const seen = new Map(); const out = []; let empty = 0, dup = 0;
  for (let i = start; i < rows.length; i++) {
    const r = rows[i]; if (!r.some(c => c !== '')) { empty++; continue; }
    const rec = map.map(j => j >= 0 ? (r[j] || '') : '').concat(cmap.map(j => j >= 0 ? (r[j] || '') : ''));
    const key = digits(rec[1]);
    const previous = key ? seen.get(key) : null;
    if (previous) {
      if (!previous[3]) previous[3] = rec[3];
      dup++;
      continue;
    }
    if (key) seen.set(key, rec);
    out.push(rec);
  }
  const q = v => '"' + String(v).replace(/"/g, '""') + '"';
  const head = [lab('lastname'), lab('phone'), lab('c5'), lab('c2'), lab('c3'), lab('c4'), lab('remarque'), ...cust.map(f => f.label)];
  const csv = '\uFEFF' + [head, ...out].map(r => r.map(q).join(';')).join('\r\n');
  return {csv, extras: cust.map(f => f.key), total: rows.length - start - empty, kept: out.length, dupInFile: dup, empty};
}
const TYPE_LABELS = {text:T('Texte libre'), textarea:T('Texte long'), number:T('Nombre'), date:T('Date'), email:T('E-mail'), yesno:T('Oui / Non'), select:T('Liste (un seul choix)'), multiselect:T('Liste (plusieurs choix)')};
function fieldsEditor() {
  let list = JSON.parse(JSON.stringify(me.fields || []));
  const out = h('span', {class:'muted'}), box = h('div');
  const draw = () => {
    box.replaceChildren(...list.map((f, i) => {
      const lab = h('input', {value:f.label, style:'flex:1;min-width:140px', oninput: e => { f.label = e.target.value; }});
      const typ = h('select', {disabled: f.locked, onchange: e => { f.type = e.target.value; if (['select', 'multiselect'].includes(f.type) && !(f.options || []).length) f.options = (f.defaultOptions || []).slice(); draw(); }},
        f.locked ? h('option', {}, f.key === 'phone' ? T('Téléphone') : f.key === 'c2' ? T('Liste (catégories)') : T('Texte')) : Object.entries(TYPE_LABELS).map(([v, l]) => h('option', {value:v, selected: f.type === v}, l)));
      const req = h('label', {style:'white-space:nowrap'}, h('input', {type:'checkbox', checked: f.required, disabled: f.key === 'lastname', onchange: e => { f.required = e.target.checked; }}), T(' Obligatoire'));
      const vis = f.builtin ? (['lastname', 'phone'].includes(f.key) ? '' : h('label', {style:'white-space:nowrap'}, h('input', {type:'checkbox', checked: !f.hidden, onchange: e => { f.hidden = !e.target.checked; }}), T(' Affiché'))) : '';
      const mv = (d) => () => { const j = i + d; if (j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; draw(); };
      const del = f.builtin ? '' : h('button', {title:T('Supprimer ce champ'), onclick: () => { if (confirm(T('Supprimer le champ « ') + f.label + T(' » ? Les valeurs déjà saisies ne seront plus affichées.'))) { list.splice(i, 1); draw(); } }}, '🗑');
      const opts = ['select', 'multiselect'].includes(f.type) && !(f.locked) ? h('textarea', {rows:3, placeholder:T('Un choix par ligne'), style:'width:100%;box-sizing:border-box;margin-top:4px', oninput: e => { f.options = e.target.value.split('\n'); }}, (f.options || []).join('\n')) : '';
      return h('div', {style:'border-top:1px solid var(--color-border);padding:8px 0'},
        h('div', {style:'display:flex;flex-wrap:wrap;gap:8px;align-items:center'}, lab, typ, req, vis,
          h('button', {title:T('Monter'), onclick: mv(-1)}, '↑'), h('button', {title:T('Descendre'), onclick: mv(1)}, '↓'), del), opts,
        f.key === 'lastname' ? h('div', {class:'muted'}, T('Champ obligatoire en permanence.')) : f.key === 'phone' ? h('div', {class:'muted'}, T('Numéro algérien vérifié et sans doublon ; indispensable pour appeler (WhatsApp, rappels, enregistrements).')) : f.key === 'c2' ? h('div', {class:'muted'}, T('Sert à répartir les prospects entre les équipes : le type reste une liste de catégories.')) : '');
    }));
  };
  draw();
  return h('div', {class:'card'}, h('h3', {}, T('Champs de la fiche client')),
    h('p', {class:'muted'}, T('Renommez, réordonnez, masquez ou supprimez les champs, changez leur type (texte, nombre, date, liste à un ou plusieurs choix…) et choisissez lesquels sont obligatoires. Seul « Nom et prénom » est toujours obligatoire.')),
    box,
    h('div', {style:'margin-top:8px;display:flex;gap:8px;align-items:center;flex-wrap:wrap'},
      h('button', {onclick: () => { list.push({key:'', label:T('Nouveau champ'), type:'text', required:false, builtin:false, options:[]}); draw(); }}, T('+ Ajouter un champ')),
      h('button', {class:'primary', onclick: async () => {
        out.textContent = '…';
        try { const r = await api('/fields', {method:'POST', body:{fields:list}}); me.fields = r.fields; list = JSON.parse(JSON.stringify(r.fields)); draw(); out.textContent = T('Champs enregistrés.'); }
        catch (e) { out.textContent = e.message; }
      }}, T('Enregistrer les champs')), out));
}
function statusesEditor() {
  let list = JSON.parse(JSON.stringify(me.statuses || []));
  const out = h('span', {class:'muted'}), box = h('div');
  const draw = () => {
    box.replaceChildren(...list.map((f, i) => {
      const nw = f.key === 'nouveau';
      const lab = h('input', {value:f.label, style:'flex:1;min-width:140px', oninput: e => { f.label = e.target.value; }});
      const col = h('input', {type:'color', value:f.color, title:T('Couleur'), oninput: e => { f.color = e.target.value; }});
      const cb = nw ? '' : h('label', {style:'white-space:nowrap'}, h('input', {type:'checkbox', checked: f.callback, onchange: e => { f.callback = e.target.checked; }}), T(' Date de rappel'));
      const nt = nw ? '' : h('label', {style:'white-space:nowrap'}, h('input', {type:'checkbox', checked: f.note, onchange: e => { f.note = e.target.checked; }}), T(' Note obligatoire'));
      const rs = nw ? '' : h('label', {style:'white-space:nowrap'}, h('input', {type:'checkbox', checked: f.reason, onchange: e => { f.reason = e.target.checked; }}), T(' Motif obligatoire'));
      const ac = nw ? '' : h('label', {style:'white-space:nowrap'}, h('input', {type:'checkbox', checked: f.active, onchange: e => { f.active = e.target.checked; }}), T(' Actif'));
      const mv = d => () => { const j = i + d; if (j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; draw(); };
      const del = f.builtin ? '' : h('button', {title:T('Supprimer'), onclick: () => { if (confirm(T('Supprimer la réponse « ') + f.label + T(' » ?'))) { list.splice(i, 1); draw(); } }}, '🗑');
      return h('div', {style:'border-top:1px solid var(--color-border);padding:8px 0;display:flex;flex-wrap:wrap;gap:8px;align-items:center'}, col, lab, cb, nt, rs, ac,
        h('button', {onclick: mv(-1)}, '↑'), h('button', {onclick: mv(1)}, '↓'), del, !nw ? h('label',{style:'width:100%'},'Motifs de cette réponse (un par ligne)',h('textarea',{rows:3,style:'width:100%',oninput:e=>{f.reason_options=e.target.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);}},(f.reason_options||[]).join('\n'))) : '', nw ? h('span', {class:'muted'}, T('Statut initial (pas une réponse d’appel).')) : '');
    }));
  };
  draw();
  return h('div', {class:'card'}, h('h3', {}, T('Réponses d’appel / statuts')),
    h('p', {class:'muted'}, T('Renommez, recolorez, réordonnez, désactivez ou ajoutez des réponses (intéressé, ne répond pas…). « Date de rappel » : le commercial doit fixer un rappel et le prospect apparaît dans « À rappeler ». « Motif obligatoire » : le commercial doit choisir un motif (liste modifiable dans « Réglages des appels »). Une réponse déjà utilisée ne peut pas être supprimée : désactivez-la.')),
    box,
    h('div', {style:'margin-top:8px;display:flex;gap:8px;align-items:center;flex-wrap:wrap'},
      h('button', {onclick: () => { list.push({key:'', label:T('Nouvelle réponse'), color:'#607d8b', callback:false, note:false, reason:false, active:true, builtin:false}); draw(); }}, T('+ Ajouter une réponse')),
      h('button', {class:'primary', onclick: async () => {
        out.textContent = '…';
        try { const r = await api('/statuses', {method:'POST', body:{statuses:list}}); me.statuses = r.statuses; applyStatuses(); list = JSON.parse(JSON.stringify(r.statuses)); draw(); out.textContent = T('Enregistré. Rechargez la page pour mettre à jour les onglets.'); }
        catch (e) { out.textContent = e.message; }
      }}, T('Enregistrer les réponses')), out));
}
function generalCard() {
  const A = me.admin || {}, S = me.settings || {};
  const out = h('span', {class:'muted'});
  const company = h('input', {value: S.company || '', style:'width:100%;box-sizing:border-box'});
  const country = h('select', {onchange: () => other()}, Object.entries(A.countries || {}).map(([v, l]) => h('option', {value:v, selected: S.country === v}, l)));
  const cc = h('input', {value: S.cc || '', size:5, placeholder:T('ex. 213')}), trunk = h('input', {value: S.trunk || '', size:3, placeholder:'0'});
  const ob = h('div', {style:'margin:6px 0'}, T('Indicatif pays : '), cc, T(' Préfixe national : '), trunk, h('div', {class:'muted'}, T('Les numéros doivent comporter 6 à 15 chiffres.')));
  const other = () => { ob.style.display = country.value === 'OTHER' ? '' : 'none'; };
  other();
  const roles = A.roles || {}, rin = {};
  const RL = {admin:T('Administrateurs'), superviseur:T('Superviseurs'), commercial:T('Commerciaux'), lecture:T('Lecture seule')};
  const rows = Object.keys(RL).map(r => { rin[r] = h('input', {value: roles[r] || '', style:'width:260px'}); return h('label', {style:'display:block;margin:4px 0'}, h('span', {style:'display:inline-block;width:150px'}, RL[r]), rin[r]); });
  return h('div', {class:'card'}, h('h3', {}, T('Général')),
    h('label', {}, T('Nom de l’entreprise (utilisé dans les e-mails d’invitation)'), company),
    h('div', {style:'margin:8px 0'}, T('Pays (format des téléphones et de WhatsApp) : '), country), ob,
    h('h4', {}, T('Groupes d’accès')),
    h('p', {class:'muted'}, T('Chaque rôle correspond à un groupe Nextcloud (ou un groupe de votre annuaire LDAP / AD). Indiquez un groupe existant, ou un nouvel identifiant : il sera créé. Les administrateurs de Nextcloud ont toujours le rôle administrateur.')),
    rows,
    h('div', {style:'margin-top:8px;display:flex;gap:8px;align-items:center'},
      h('button', {class:'primary', onclick: async () => {
        out.textContent = '…';
        const roles2 = {}; Object.keys(rin).forEach(r => roles2[r] = rin[r].value.trim());
        try { await api('/settings', {method:'POST', body:{settings:{company: company.value, country: country.value, cc: cc.value, trunk: trunk.value}, roles: roles2}}); out.textContent = T('Enregistré, rechargement…'); setTimeout(() => location.reload(), 700); }
        catch (e) { out.textContent = e.message; }
      }}, T('Enregistrer')), out));
}
function telephonyCard() {
  const A = (me.admin || {}).telephony;
  if (!A) return '';
  const FL = {host:T('Serveur (IP ou nom d’hôte)'), port:T('Port'), user:T('Utilisateur / identifiant API'), secret:T('Mot de passe / secret'), url:T('URL du serveur'),
    channel:T('Canal du poste appelant'), context:T('Contexte de numérotation'), dial_format:T('Format du numéro envoyé'), dial_prefix:T('Préfixe de sortie (ex. 0 ou 9)'),
    uri_scheme:T('Type de lien'), verify_ssl:T('Vérifier le certificat SSL'), http_method:T('Méthode HTTP'), http_headers:T('En-têtes HTTP (JSON)'), http_body:T('Corps de la requête'),
    phone_id:T('Phone Number ID'), token:T('Jeton d’accès / clé API'), template:T('Modèle de message (facultatif)'), language:T('Langue du modèle'),
    api_version:T('Version de l’API'), account_sid:T('Account SID'), from_number:T('Numéro expéditeur')};
  const FMT = [['national', T('National (0555…)')], ['e164', T('E.164 (+213555…)')], ['intl', T('International (213555…)')], ['intl00', T('International 00 (00213555…)')], ['raw', T('Tel quel')]];
  const HINT = {asterisk:T('Compte AMI défini dans manager.conf (FreePBX : Paramètres → Utilisateurs Asterisk Manager). Variable : {ext} = poste de l’utilisateur.'),
    yeastar:T('Utilisateur et mot de passe de l’application API créée dans Yeastar (Intégrations → API).'),
    '3cx':T('Utilisateur = Client ID, secret = Client Secret de l’application créée dans la console 3CX (Intégrations → API).'),
    http:T('Variables disponibles : {ext} (poste), {number} (numéro), {text} (message), {name} (prénom).'),
    cloud:T('Identifiants Meta for Developers → WhatsApp → Configuration de l’API. Avec un modèle, le prénom du prospect est injecté dans {{1}}.'),
    '360dialog':T('Clé API de votre canal 360dialog.'), twilio:T('Numéro expéditeur au format international (ex. 14155238886). Modèle = Content SID (HX…).')};
  const out = h('span', {class:'muted'});
  const st = {sip: JSON.parse(JSON.stringify(A.sip)), wa: JSON.parse(JSON.stringify(A.wa)), answered: A.answered || '', missed: A.missed || '', secret: A.secret || ''};
  const exts = Object.assign({}, A.ext || {});
  const box = h('div');
  const field = (cfg, f) => {
    const lab = h('label', {style:'display:block;margin:6px 0'}, h('span', {style:'display:inline-block;min-width:230px'}, FL[f] || f));
    let el;
    if (f === 'dial_format') el = h('select', {onchange: e => { cfg[f] = e.target.value; }}, FMT.map(([v, l]) => h('option', {value:v, selected: cfg[f] === v}, l)));
    else if (f === 'uri_scheme') el = h('select', {onchange: e => { cfg[f] = e.target.value; }}, ['tel', 'sip', 'callto'].map(v => h('option', {value:v, selected: cfg[f] === v}, v + ':')));
    else if (f === 'http_method') el = h('select', {onchange: e => { cfg[f] = e.target.value; }}, ['POST', 'GET', 'PUT'].map(v => h('option', {value:v, selected: cfg[f] === v}, v)));
    else if (f === 'verify_ssl') el = h('input', {type:'checkbox', checked: cfg[f] !== '0', onchange: e => { cfg[f] = e.target.checked ? '1' : '0'; }});
    else if (f === 'http_headers' || f === 'http_body') el = h('textarea', {rows:3, style:'width:100%;box-sizing:border-box;font-family:monospace', oninput: e => { cfg[f] = e.target.value; }}, cfg[f] || '');
    else el = h('input', {type: (f === 'secret' || f === 'token') ? 'password' : 'text', value: cfg[f] || '', autocomplete:'new-password', style:'width:340px;max-width:100%', oninput: e => { cfg[f] = e.target.value; }});
    lab.append(el);
    return lab;
  };
  const section = (title, cfg, presets, kind) => {
    const cur = presets.find(x => x.id === cfg.provider) || presets[0];
    const sel = h('select', {onchange: e => {
      const p = presets.find(x => x.id === e.target.value);
      for (const k of Object.keys(cfg)) delete cfg[k];
      Object.assign(cfg, {provider: p.id}, p.defaults);
      draw();
    }}, presets.map(x => h('option', {value:x.id, selected: x.id === cfg.provider}, T(x.label))));
    const hint = HINT[cfg.provider];
    const test = h('button', {onclick: async () => {
      out.textContent = '…';
      try { await api('/telephony', {method:'POST', body: payload()}); const r = await api('/telephony/test', {method:'POST', body:{kind}}); out.textContent = (r.ok ? '✅ ' : '❌ ') + T(r.message); }
      catch (e) { out.textContent = '❌ ' + e.message; }
    }}, T('Tester la connexion'));
    return h('div', {style:'border-top:1px solid var(--color-border);padding:8px 0'}, h('h4', {}, title), sel,
      hint ? h('p', {class:'muted'}, hint) : '',
      ...(presets.find(x => x.id === cfg.provider) || cur).fields.map(f => field(cfg, f)),
      cfg.provider !== presets[0].id ? test : '');
  };
  const payload = () => ({telephony: {sip: st.sip, wa: st.wa, answered: st.answered, missed: st.missed, secret: st.secret}, ext: exts});
  const results = (me.statuses || []).filter(x => x.result && x.active && !x.callback && !x.note);
  const statSel = key => h('select', {onchange: e => { st[key] = e.target.value; }}, h('option', {value:''}, T('— Ne rien changer —')), results.map(x => h('option', {value:x.key, selected: st[key] === x.key}, T(x.label))));
  const secretIn = h('input', {readonly:true, style:'width:340px;max-width:100%;font-family:monospace', onclick: e => e.target.select()});
  const urlP = h('input', {readonly:true, style:'width:100%;box-sizing:border-box;font-family:monospace', onclick: e => e.target.select()});
  const urlW = h('input', {readonly:true, style:'width:100%;box-sizing:border-box;font-family:monospace', onclick: e => e.target.select()});
  const refreshUrls = () => { secretIn.value = st.secret; urlP.value = A.url_pbx + '?token=' + st.secret; urlW.value = A.url_wa + '?token=' + st.secret; };
  const extBox = h('div', {style:'max-height:220px;overflow:auto;border:1px solid var(--color-border);border-radius:6px;padding:6px;margin:6px 0'},
    (me.commerciaux || []).map(u => h('label', {style:'display:flex;gap:8px;align-items:center;margin:3px 0'}, h('span', {style:'min-width:200px'}, u.name),
      h('input', {value: exts[u.uid] || '', size:8, placeholder:T('ex. 1001'), oninput: e => { exts[u.uid] = e.target.value; }}))));
  const draw = () => {
    box.replaceChildren(section(T('Téléphonie (standard SIP / PBX)'), st.sip, A.sip_presets, 'sip'), section(T('WhatsApp'), st.wa, A.wa_presets, 'wa'));
    refreshUrls();
  };
  draw();
  return h('div', {class:'card'}, h('h3', {}, T('Téléphonie et WhatsApp')),
    h('p', {class:'muted'}, T('Choisissez votre standard (Asterisk, FreePBX, Yeastar, 3CX…) et votre fournisseur WhatsApp : les réglages se pré-remplissent. Sans configuration, EasyCrm utilise le téléphone et le lien WhatsApp du smartphone.')),
    box,
    h('h4', {}, T('Postes des commerciaux')), h('p', {class:'muted'}, T('Numéro de poste (extension) de chaque commercial sur le standard.')), extBox,
    h('h4', {}, T('Notifications entrantes (webhooks)')),
    h('p', {class:'muted'}, T('À renseigner dans le standard (fin d’appel) et chez le fournisseur WhatsApp (messages reçus). Les appels et messages sont rattachés au prospect par les 8 derniers chiffres du numéro.')),
    h('label', {style:'display:block;margin:6px 0'}, h('span', {style:'display:inline-block;min-width:230px'}, T('Jeton secret')), secretIn, ' ',
      h('button', {onclick: async () => { if (!confirm(T('Générer un nouveau jeton ? Les anciennes URLs cesseront de fonctionner.'))) return; try { const r = await api('/telephony/secret', {method:'POST'}); st.secret = r.secret; A.secret = r.secret; refreshUrls(); } catch (e) { out.textContent = e.message; } }}, T('Générer'))),
    h('label', {style:'display:block;margin:6px 0'}, T('URL fin d’appel (standard)'), urlP),
    h('label', {style:'display:block;margin:6px 0'}, T('URL messages WhatsApp reçus'), urlW),
    h('label', {style:'display:block;margin:6px 0'}, h('span', {style:'display:inline-block;min-width:230px'}, T('Statut après un appel abouti')), statSel('answered')),
    h('label', {style:'display:block;margin:6px 0'}, h('span', {style:'display:inline-block;min-width:230px'}, T('Statut après un appel manqué')), statSel('missed')),
    h('div', {style:'margin-top:8px;display:flex;gap:8px;align-items:center'},
      h('button', {class:'primary', onclick: async () => {
        out.textContent = '…';
        try { await api('/telephony', {method:'POST', body: payload()}); out.textContent = T('Enregistré, rechargement…'); setTimeout(() => location.reload(), 700); }
        catch (e) { out.textContent = e.message; }
      }}, T('Enregistrer')), out));
}
function teamsCard() {
  const A = me.admin || {};
  let list = JSON.parse(JSON.stringify(A.teams || []));
  const out = h('span', {class:'muted'}), box = h('div');
  const extra = h('textarea', {rows:3, style:'width:100%;box-sizing:border-box', placeholder:T('Une catégorie par ligne')}, (A.extra || []).join('\n'));
  const draw = () => box.replaceChildren(...list.map((t, i) => {
    const cats = h('textarea', {rows:3, style:'width:100%;box-sizing:border-box', placeholder:T('Catégories de cette équipe, une par ligne'), oninput: e => { t.cats = e.target.value.split('\n'); }}, (t.cats || []).join('\n'));
    return h('div', {style:'border-top:1px solid var(--color-border);padding:8px 0'},
      h('div', {style:'display:flex;flex-wrap:wrap;gap:8px;align-items:center'},
        h('input', {value:t.name, placeholder:T('Nom de l’équipe'), style:'flex:1;min-width:160px', oninput: e => { t.name = e.target.value; }}),
        h('input', {value:t.gid, placeholder:T('Groupe (laisser vide = créer)'), style:'width:220px', oninput: e => { t.gid = e.target.value; }}),
        h('span', {class:'muted'}, t.gid ? ((me.teams[t.gid] || []).length + T(' commercial(aux)')) : ''),
        h('button', {title:T('Supprimer'), onclick: () => { if (confirm(T('Supprimer l’équipe « ') + t.name + T(' » ? Le groupe lui-même n’est pas supprimé.'))) { list.splice(i, 1); draw(); } }}, '🗑')), cats);
  }));
  draw();
  return h('div', {class:'card'}, h('h3', {}, T('Équipes et catégories')),
    h('p', {class:'muted'}, T('Une équipe = un groupe de commerciaux. Les catégories (produits, services…) rattachées à une équipe servent à répartir automatiquement les prospects importés. Les commerciaux doivent être membres du groupe de leur équipe en plus du groupe « Commerciaux ».')),
    box,
    h('button', {onclick: () => { list.push({name:'', gid:'', cats:[]}); draw(); }}, T('+ Ajouter une équipe')),
    h('h4', {}, T('Autres catégories (sans équipe)')), extra,
    h('div', {style:'margin-top:8px;display:flex;gap:8px;align-items:center'},
      h('button', {class:'primary', onclick: async () => {
        out.textContent = '…';
        try { await api('/teams', {method:'POST', body:{teams:list, extra: extra.value.split('\n')}}); out.textContent = T('Enregistré, rechargement…'); setTimeout(() => location.reload(), 700); }
        catch (e) { out.textContent = e.message; }
      }}, T('Enregistrer les équipes')), out));
}
function transferCard() {
  const com = me.commerciaux || [];
  const from = h('select', {}, h('option', {value:'__none'}, T('Non assignés')), com.map(u => h('option', {value:u.uid}, u.name)));
  const to = h('select', {}, h('option', {value:''}, T('— Choisir —')), h('option', {value:'__none'}, T('Non assigné')), com.map(u => h('option', {value:u.uid}, u.name)));
  const st = h('select', {}, h('option', {value:'nouveau'}, T('Nouveau (À traiter)')), h('option', {value:''}, T('Tous les statuts')),
    Object.entries(ST).filter(([v]) => v !== 'nouveau').map(([v, l]) => h('option', {value:v}, l)));
  const lim = h('input', {type:'number', min:0, placeholder:T('Tous'), style:'width:90px'});
  const out = h('div', {class:'muted', style:'margin-top:6px'});
  const body = dry => ({from:from.value, to:to.value, status:st.value, limit:lim.value ? Number(lim.value) : 0, dry});
  const prev = async () => {
    if (!to.value) { out.textContent = T('Choisissez le commercial destinataire.'); return; }
    out.textContent = '…';
    try { const r = await api('/transfer', {method:'POST', body:body(true)}); out.textContent = r.count + T(' prospect(s) seront transférés.'); }
    catch (e) { out.textContent = e.message; }
  };
  return h('div', {class:'card'}, h('h3', {}, T('Transférer des prospects entre commerciaux')),
    h('p', {class:'muted'}, T('Déplace en masse les prospects d’un commercial vers un autre ou vers Non assigné (par défaut : seulement les « Nouveau », les plus anciens d’abord). Laissez « Quantité » vide pour tout transférer, ou saisissez un nombre pour n’en transférer qu’une partie.')),
    h('div', {class:'bar'}, h('label', {}, 'De ', from), h('label', {}, T('Vers '), to)),
    h('div', {class:'bar'}, h('label', {}, T('Statut '), st), h('label', {}, T('Quantité max '), lim)),
    h('div', {class:'bar'}, h('button', {onclick: prev}, T('Compter')), h('button', {class:'primary', onclick: async () => {
      if (!to.value) { out.textContent = T('Choisissez le commercial destinataire.'); return; }
      let n; try { n = (await api('/transfer', {method:'POST', body:body(true)})).count; } catch (e) { out.textContent = e.message; return; }
      if (!n) { out.textContent = T('Aucun prospect à transférer.'); return; }
      const nm = u => (com.find(x => x.uid === u) || {name:T('Non assignés')}).name;
      if (!confirm(T('Transférer ') + n + T(' prospect(s) de « ') + nm(from.value === '__none' ? '' : from.value) + T(' » vers « ') + nm(to.value) + T(' » ?'))) return;
      out.textContent = '…';
      try { const r = await api('/transfer', {method:'POST', body:body(false)}); out.textContent = '✔ ' + r.transferred + T(' prospect(s) transféré(s).'); }
      catch (e) { out.textContent = e.message; }
    }}, T('Transférer'))), out);
}
function bulkStatusCard() {
  const com = me.commerciaux || [];
  const who = h('select', {}, h('option', {value:'__all'}, T('Tous les commerciaux')), h('option', {value:''}, T('Non assignés')), com.map(u => h('option', {value:u.uid}, u.name)));
  const chk = Object.entries(ST).map(([v, l]) => ({v, el: h('input', {type:'checkbox', value:v, checked: v === 'injoignable' || v === 'pas_interesse'})}));
  const to = h('select', {}, Object.entries(ST).map(([v, l]) => h('option', {value:v, selected: v === 'nouveau'}, l)));
  const mode = h('select', {}, h('option', {value:'keep'}, T('Garder le commercial actuel')), h('option', {value:'none'}, T('Rendre non assignés (à répartir ensuite)')), h('option', {value:'user'}, T('Affecter à un commercial…')));
  const dest = h('select', {style:'display:none'}, h('option', {value:''}, T('— Choisir —')), com.map(u => h('option', {value:u.uid}, u.name)));
  mode.addEventListener('change', () => { dest.style.display = mode.value === 'user' ? '' : 'none'; });
  const lim = h('input', {type:'number', min:0, placeholder:T('Tous'), style:'width:90px'});
  const out = h('div', {class:'muted', style:'margin-top:6px'});
  const body = dry => ({from_status: chk.filter(c => c.el.checked).map(c => c.v), assigned:who.value, to_status:to.value, assign_mode:mode.value, assign_to:dest.value, limit: lim.value ? Number(lim.value) : 0, dry});
  const prev = async () => { out.textContent = '…'; try { const r = await api('/bulkstatus', {method:'POST', body:body(true)}); out.textContent = r.count + T(' prospect(s) concernés.'); } catch (e) { out.textContent = e.message; } };
  return h('div', {class:'card'}, h('h3', {}, T('Changer le statut des prospects en masse')),
    h('p', {class:'muted'}, T('Sélectionnez les statuts d’origine (aucun coché = tous), éventuellement un commercial, puis le nouveau statut. Exemple : « Ne répond pas » et « Pas intéressé » → « Nouveau », puis répartissez-les. Les rappels prévus et le compteur de tentatives sont remis à zéro ; l’historique des appels est conservé. Pour une sélection précise, cochez les fiches dans les listes.')),
    h('div', {style:'display:flex;flex-wrap:wrap;gap:4px 14px;padding:4px 0'}, chk.map((c, i) => h('label', {style:'white-space:nowrap'}, c.el, ' ' + ST[c.v]))),
    h('div', {class:'bar'}, h('label', {}, T('Commercial '), who), h('label', {}, T('Quantité max '), lim)),
    h('div', {class:'bar'}, h('label', {}, T('Nouveau statut '), to), mode, dest),
    h('div', {class:'bar'}, h('button', {onclick: prev}, T('Compter')), h('button', {class:'primary', onclick: async () => {
      if (mode.value === 'user' && !dest.value) { out.textContent = T('Choisissez le commercial destinataire.'); return; }
      let n; try { n = (await api('/bulkstatus', {method:'POST', body:body(true)})).count; } catch (e) { out.textContent = e.message; return; }
      if (!n) { out.textContent = T('Aucun prospect concerné.'); return; }
      if (!confirm(T('Passer ') + n + T(' prospect(s) en « ') + ST[to.value] + T(' » ?'))) return;
      out.textContent = '…';
      try { const r = await api('/bulkstatus', {method:'POST', body:body(false)}); out.textContent = '✔ ' + r.changed + T(' prospect(s) mis à jour.'); }
      catch (e) { out.textContent = e.message; }
    }}, T('Appliquer'))), out);
}
function settingsCard() {
  const P = me.prefs || {};
  const num = (v, w = 70) => h('input', {type:'number', min:0, value:v || 0, style:'width:' + w + 'px'});
  const max = num(P.max_callbacks), gap = num(P.cb_gap, 80), goal = num(P.goal, 80);
  const from = h('input', {type:'time', value:P.cb_from || ''}), to = h('input', {type:'time', value:P.cb_to || ''});
  const tz = h('input', {value:P.tz || 'Africa/Algiers', style:'width:160px'});
  const rs = h('textarea', {rows:6, style:'width:100%;box-sizing:border-box'}, (P.reasons || []).join('\n'));
  const wq = h('textarea', {rows:6, style:'width:100%;box-sizing:border-box', 'aria-label':T('Réponses WhatsApp rapides')}, (P.wa_quick || []).join('\n\n'));
  const out = h('span', {class:'muted'});
  return h('div', {class:'card'}, h('h3', {}, T('Réglages des appels')),
    h('p', {class:'muted'}, T('Limite de tentatives : après ce nombre de tentatives sans succès (réponses avec date de rappel : « Ne répond pas », « À rappeler »…), le prospect passe automatiquement en « Injoignable / faux numéro ». Avec 3, la 3e tentative sans succès clôture le prospect. 0 = illimité.')),
    h('div', {class:'bar'}, h('label', {}, T('Tentatives maximum '), max)),
    h('p', {class:'muted'}, T('Plage de rappel : heures entre lesquelles un rappel peut être programmé (vider les deux champs = aucune limite). Espacement : délai minimum entre l’appel et le rappel programmé (0 = aucun).')),
    h('div', {class:'bar'}, h('label', {}, T('Plage de rappel de '), from), h('label', {}, 'à ', to), h('label', {}, T('Espacement minimum (min) '), gap), h('label', {}, T('Fuseau horaire '), tz)),
    h('p', {class:'muted'}, T('Objectif quotidien : nombre d’appels attendus par commercial et par jour (0 = pas d’objectif).')),
    h('div', {class:'bar'}, h('label', {}, T('Appels par jour '), goal)),
    h('p', {class:'muted'}, T('Motifs de refus proposés pour les réponses « Motif obligatoire » (un par ligne).')), rs,
    h('p', {class:'muted'}, T('Réponses WhatsApp rapides proposées aux commerciaux (séparées par une ligne vide ; {nom} est remplacé par le nom du client).')), wq,
    h('div', {class:'bar'}, h('button', {class:'primary', onclick: async () => {
      out.textContent = '…';
      try {
        const r = await api('/callprefs', {method:'POST', body:{max_callbacks:Number(max.value) || 0, cb_gap:Number(gap.value) || 0, goal:Number(goal.value) || 0, cb_from:from.value, cb_to:to.value, tz:tz.value, reasons:rs.value, wa_quick:wq.value}});
        me.prefs = r.prefs; me.max_callbacks = r.max_callbacks; out.textContent = T('✔ Réglages enregistrés.');
      } catch (e) { out.textContent = e.message; }
    }}, T('Enregistrer')), out));
}
/** Liste de commerciaux à cocher (affectation à l'import / à la répartition). */
function commPicker(title) {
  const all = h('input', {type:'checkbox', onchange: () => boxes.forEach(x => x.cb.checked = all.checked)});
  const boxes = (me.commerciaux || []).map(u => ({u, cb: h('input', {type:'checkbox'})}));
  return {el: h('div', {style:'margin:6px 0'}, h('strong', {}, title),
      h('div', {style:'max-height:180px;overflow:auto;border:1px solid var(--color-border);border-radius:6px;padding:6px;margin-top:4px'},
        h('label', {}, all, T(' Tout cocher / décocher')), ...boxes.map(x => h('label', {style:'display:block'}, x.cb, ' ' + x.u.name)))),
    values: () => boxes.filter(x => x.cb.checked).map(x => x.u.uid)};
}
const AUDIT = {transfer:T('Transfert'), status:T('Changement de statut'), auto_close:T('Clôture automatique'), assign:T('Affectation'), import:T('Import'), distribute:T('Répartition'), release:T('Réattribution'), delete:T('Suppression'), export:T('Export'), settings:T('Réglages')};
function auditCard() {
  const box = h('div'), out = h('div', {class:'muted'});
  const act = h('select', {}, h('option', {value:''}, T('Toutes les actions')), Object.entries(AUDIT).map(([k, l]) => h('option', {value:k}, l)));
  let page = 1; const size = 20;
  const load = async () => {
    box.textContent = '…';
    try {
      const r = await api('/audit?' + new URLSearchParams({action:act.value, limit:size, offset:(page - 1) * size}));
      const pages = Math.max(1, Math.ceil(r.total / size));
      out.replaceChildren(r.total + T(' événement(s) — page ') + page + ' / ' + pages + ' ', h('button', {disabled: page <= 1, onclick: () => { page--; load(); }}, '◀'), ' ', h('button', {disabled: page >= pages, onclick: () => { page++; load(); }}, '▶'));
      box.replaceChildren(r.rows.length ? h('div', {style:'overflow-x:auto'}, h('table', {class:'t'}, h('thead', {}, h('tr', {}, [T('Date et heure'), T('Utilisateur'), T('Action'), T('Fiche'), T('Détail')].map(x => h('th', {}, x)))),
        h('tbody', {}, r.rows.map(x => h('tr', {}, h('td', {style:'white-space:nowrap'}, fmtS(Number(x.created_at))), h('td', {}, x.user_name || '—'), h('td', {}, AUDIT[x.action] || x.action),
          h('td', {}, x.prospect_id ? h('a', {href:'#', onclick: e => { e.preventDefault(); detail(Number(x.prospect_id)); }}, '#' + x.prospect_id) : ''), h('td', {}, x.detail || '')))))) : h('p', {class:'muted'}, T('Aucun événement.')));
    } catch (e) { box.textContent = e.message; }
  };
  act.addEventListener('change', () => { page = 1; load(); });
  return h('div', {class:'card'}, h('h3', {}, T('Journal d’activité')),
    h('p', {class:'muted'}, T('Transferts, clôtures automatiques, imports, exports, suppressions : qui, quand, quoi.')),
    h('div', {class:'bar'}, act, h('button', {onclick: () => { page = 1; load(); }}, T('Afficher / actualiser'))), out, box);
}
// ---- Présence des commerciaux ----
const PRESENCE_LABELS = {online:T('En poste'), pause:T('En pause'), absent:'Absent'};
const presenceLabel = p => {
  const label = p.status === 'pause' && p.pause_kind === 'lunch' ? 'Pause déjeuner' : (PRESENCE_LABELS[p.status] || 'Absent');
  return label + (p.pause_alert === 'overdue' ? ' · délai dépassé' : p.pause_alert === 'tolerance' ? ' · tolérance' : '');
};
const presenceTone = p => p.status === 'pause' && p.pause_alert === 'overdue' ? ' pause-overdue' : p.status === 'pause' && p.pause_alert === 'tolerance' ? ' pause-tolerance' : '';

let dayBox = null, dayBusy = false;
let dayMissed = null;
function myDay() {
  if (me.role !== 'commercial') return;
  dayBox = h('div', {class:'day-content'}, 'Chargement de votre journée…');
  dayMissed = typeof missedCard === 'function' ? missedCard() : null;
  show(h('div', {class:'crm-page-head'}, h('div', {}, h('h2', {}, 'Ma journée'), h('p', {class:'muted'}, 'Vos priorités et vos résultats, au même endroit.')),
    h('div', {class:'crm-page-actions'}, h('button', {class:'primary crm-session-start', onclick:() => startSession()}, '▶ Démarrer une session d’appels'))), dayBox);
  refreshMyDay();
}
async function refreshMyDay() {
  const box = dayBox;
  if (me.role !== 'commercial' || tab !== 'journee' || !box?.isConnected || dayBusy || document.hidden) return;
  dayBusy = true;
  try {
    const [report, counters] = await Promise.all([api('/presence/mine?period=day'),api('/counters')]);
    if (box !== dayBox || !box.isConnected || tab !== 'journee') return;
    const totals = report.totals.selected, goal = counters.goal || 0, wgoal = counters.week_goal || 0;
    const tile = (cls, label, value, extra = '') => h('div', {class:'crm-kpi ' + cls}, h('span', {class:'crm-kpi-label'}, label), h('strong', {}, value), extra);
    box.replaceChildren(
      h('div', {class:'crm-kpis day-kpis'},
        h('div', {class:'crm-kpi day-session'}, h('span', {class:'crm-kpi-label'}, 'Temps en poste'), h('strong', {class:'day-work-time'}, duration(totals.online)),
          h('small', {class:'muted'}, duration(totals.pause) + ' de pause · ' + duration(totals.lunch) + ' de déjeuner')),
        tile('day-calls', 'Appels saisis aujourd’hui', String(counters.today || 0) + (goal ? ' / ' + goal : ''), goal ? progress(counters.today || 0, goal) : h('small', {class:'muted'}, 'Pas d’objectif du jour')),
        counters.week !== undefined ? tile('day-week', 'Cette semaine', String(counters.week || 0) + (wgoal ? ' / ' + wgoal : ''), wgoal ? progress(counters.week || 0, wgoal) : h('small', {class:'muted'}, 'Appels saisis depuis lundi')) : '',
        h('div', {class:'crm-kpi day-priority' + (counters.overdue ? ' warn' : '')}, h('span', {class:'crm-kpi-label'}, 'Rappels en retard'), h('strong', {}, String(counters.overdue || 0)),
          h('button', {class:'crm-link', onclick:() => go(KINDS.rappels ? 'rappels' : 'dossiers')}, 'Consulter')),
        h('div', {class:'crm-kpi day-priority'}, h('span', {class:'crm-kpi-label'}, 'Dossiers traités aujourd’hui'), h('strong', {}, String(report.processed)),
          h('button', {class:'crm-link day-start', onclick:() => go('dossiers')}, 'Ouvrir mes dossiers à traiter'))),
      h('div', {class:'day-grid'}, dayMissed || '',
        h('section', {class:'card day-results'}, h('h3', {}, 'Mes résultats du jour'), dossierResults(report.by_result,true),
          h('button', {onclick:() => go('stats')}, 'Voir mes statistiques'))),
      h('p', {class:'muted'}, 'Actualisé : ' + new Date(report.server_now * 1000).toLocaleTimeString('fr-FR') + ' · ' + report.timezone));
    dayMissed?.reload?.();
  } catch (e) {
    if (box === dayBox && box.isConnected) box.replaceChildren(h('div', {class:'card'}, h('p', {class:'err', role:'status'}, 'Impossible de charger votre journée.'), h('button', {onclick:refreshMyDay}, 'Réessayer')));
  } finally { dayBusy = false; }
}
let personalTimesBox = null, personalTimesBusy = false;
let personalPeriod = {period:'day'}, rosterPeriod = {period:'day'};
const presencePath = (base, filter) => base + '?' + new window.URLSearchParams(filter);
function presencePeriodFilter(current, apply) {
  const period = h('select', {'aria-label':T('Période')},
    [['day',T('Jour')],['week',T('Semaine')],['month',T('Mois')],['custom',T('Du / Au')]].map(([value,label]) => h('option', {value, selected:current.period === value}, label)));
  const from = h('input', {type:'date', value:current.from || '', 'aria-label':'Du'});
  const to = h('input', {type:'date', value:current.to || '', 'aria-label':'Au'});
  const error = h('span', {class:'err', role:'status'});
  const submit = () => {
    if (period.value === 'custom' && (!from.value || !to.value || from.value > to.value)) {
      error.textContent = T('Choisissez une date Du et une date Au égale ou postérieure.'); return;
    }
    error.textContent = '';
    apply(period.value === 'custom' ? {period:'custom',from:from.value,to:to.value} : {period:period.value});
  };
  const dates = h('span', {class:'presence-dates', hidden:current.period !== 'custom'},
    h('label', {}, T('Du '), from), h('label', {}, T('Au '), to), h('button', {onclick:submit}, 'Appliquer'));
  period.addEventListener('change', () => { dates.hidden = period.value !== 'custom'; error.textContent = ''; if (period.value !== 'custom') submit(); });
  return h('div', {class:'bar presence-period'}, h('label', {}, T('Période '), period), dates, error);
}
function sortableHeading(label, key, active, direction, change) {
  return h('th', {scope:'col', 'aria-sort':active === key ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'},
    h('button', {class:'sort-heading', 'data-sort-key':key, onclick:() => change(key)},
      label + ' ' + (active === key ? (direction === 'asc' ? '▲' : '▼') : '⇅')));
}
let personalResultSort = 'label', personalResultDirection = 'asc';
function responseKeys(observed = []) {
  const keys = (me.statuses || []).filter(x => x.result).map(x => x.key);
  observed.forEach(key => { if (!keys.includes(key)) keys.push(key); });
  return keys;
}
let responseSortKey = 'name', responseSortDirection = 'asc';
function callResponsesTable(calls) {
  const keys = responseKeys(calls.map(x => x.result)), byUser = {};
  calls.forEach(x => { const row = byUser[x.user_id] ||= {}; row[x.result] = (row[x.result] || 0) + Number(x.n); });
  if (me.role === 'commercial' && me.uid) byUser[me.uid] ||= {};
  const box = h('div', {class:'presence-table call-response-stats'});
  const name = uid => (me.commerciaux.find(u => u.uid === uid) || {name:uid}).name;
  const change = key => {
    responseSortDirection = responseSortKey === key && responseSortDirection === 'asc' ? 'desc' : 'asc'; responseSortKey = key; draw();
    Array.from(box.querySelectorAll('th button')).find(b => b.dataset.sortKey === key)?.focus();
  };
  const draw = () => {
    const users = Object.keys(byUser).sort((a,b) => {
      const order = responseSortKey === 'name' ? name(a).localeCompare(name(b),'fr') : Number(byUser[a][responseSortKey] || 0)-Number(byUser[b][responseSortKey] || 0);
      return (responseSortDirection === 'desc' ? -order : order) || name(a).localeCompare(name(b),'fr');
    });
    box.replaceChildren(users.length ? h('table', {class:'t'}, h('thead', {}, h('tr', {},
      sortableHeading('Commercial','name',responseSortKey,responseSortDirection,change),
      keys.map(key => sortableHeading(ST[key] || key,key,responseSortKey,responseSortDirection,change)))),
      h('tbody', {}, users.map(uid => h('tr', {}, h('td', {}, name(uid)), keys.map(key => h('td', {}, String(byUser[uid][key] || 0))))))) : h('p', {class:'muted'}, 'Aucun appel sur la période.'));
  };
  draw(); return box;
}
function dossierResults(counts, sortable = false) {
  const entries = responseKeys(Object.keys(counts || {})).map(key => [key,Number((counts || {})[key] || 0)]);
  if (!sortable) return h('div', {class:'dossier-result-counts'}, entries.length ? entries.sort(([a],[b]) => (ST[a] || a).localeCompare(ST[b] || b,'fr')).map(([key,n]) => h('span', {class:'dossier-result-count'}, badge(key), ' ', h('strong', {}, String(n)))) : h('span', {class:'muted'}, T('Aucun dossier traité sur cette période.')));
  const box = h('div', {class:'presence-table personal-results'});
  const change = key => {
    personalResultDirection = personalResultSort === key && personalResultDirection === 'asc' ? 'desc' : 'asc';
    personalResultSort = key; draw();
    Array.from(box.querySelectorAll('th button')).find(b => b.dataset.sortKey === key)?.focus();
  };
  const draw = () => {
    const sorted = entries.slice().sort(([a,n],[b,m]) => {
      const label = (ST[a] || a).localeCompare(ST[b] || b,'fr'), order = personalResultSort === 'number' ? Number(n)-Number(m) : label;
      return (personalResultDirection === 'desc' ? -order : order) || label;
    });
    box.replaceChildren(h('table', {class:'t'}, h('thead', {}, h('tr', {},
      sortableHeading(T('État'),'label',personalResultSort,personalResultDirection,change),
      sortableHeading(T('Nombre'),'number',personalResultSort,personalResultDirection,change))),
      h('tbody', {}, sorted.map(([key,n]) => h('tr', {}, h('td', {}, badge(key)), h('td', {}, String(n)))))),
      sorted.length ? '' : h('p', {class:'muted'}, T('Aucun dossier traité sur cette période.')));
  };
  draw(); return box;
}
let rosterSort = 'name', rosterDirection = 'asc', lastRosterReport = null;
function changeRosterSort(key) {
  rosterDirection = rosterSort === key && rosterDirection === 'asc' ? 'desc' : 'asc';
  rosterSort = key;
  if (lastRosterReport) renderPresenceBoard(lastRosterReport);
  Array.from(rosterBox?.querySelectorAll('th button') || []).find(b => b.dataset.sortKey === key)?.focus();
}
function sortedCommercials(rows) {
  const value = u => rosterSort === 'name' ? u.name : rosterSort === 'status' ? presenceLabel(u) : rosterSort === 'currentPause' ? (u.status === 'pause' && u.pause_since ? Math.max(0,lastRosterReport.server_now - u.pause_since) : 0) : rosterSort === 'processed' ? Number(u.processed || 0) : rosterSort.startsWith('result:') ? Number((u.by_result || {})[rosterSort.slice(7)] || 0) : Number(u.totals.selected[rosterSort] || 0);
  return rows.slice().sort((a,b) => {
    const av = value(a), bv = value(b), order = typeof av === 'string' ? av.localeCompare(bv,'fr',{numeric:true,sensitivity:'base'}) : av - bv;
    return (rosterDirection === 'desc' ? -order : order) || a.name.localeCompare(b.name,'fr') || a.uid.localeCompare(b.uid);
  });
}
function personalTimesCard() {
  personalTimesBox = h('div', {}, T('Chargement des durées…'));
  return h('section', {class:'card', 'aria-label':T('Mes temps de présence')}, h('h3', {}, T('Mon temps travaillé, mes pauses et mes dossiers traités')),
    h('p', {class:'muted'}, T('Période commune aux temps et aux dossiers traités. Un dossier est compté une seule fois, selon son dernier résultat d’appel sur cette période. Les filtres du journal des appels restent séparés.')),
    presencePeriodFilter(personalPeriod, filter => { personalPeriod = filter; personalTimesBox.replaceChildren(T('Chargement…')); refreshPersonalTimes(); }), personalTimesBox);
}
async function refreshPersonalTimes() {
  const box = personalTimesBox, filterKey = JSON.stringify(personalPeriod);
  if (me.role !== 'commercial' || tab !== 'stats' || !box?.isConnected || personalTimesBusy || document.hidden) return;
  personalTimesBusy = true;
  try {
    const report = await api(presencePath('/presence/mine',personalPeriod));
    if (box !== personalTimesBox || !box.isConnected || tab !== 'stats' || filterKey !== JSON.stringify(personalPeriod)) return;
    const selected = report.totals.selected;
    box.replaceChildren(h('p', {class:'muted'}, T('Du ') + report.range.from + ' au ' + report.range.to + ' inclus · ' + report.timezone),
      h('div', {class:'presence-totals'},
        h('div', {class:'card'}, h('strong', {}, T('Temps travaillé (en poste)')), h('p', {}, duration(selected.online))),
        h('div', {class:'card'}, h('strong', {}, T('Temps de pause')), h('p', {}, duration(selected.pause))),
        h('div', {class:'card'}, h('strong', {}, T('Pause déjeuner')), h('p', {}, duration(selected.lunch))),
        h('div', {class:'card'}, h('strong', {}, T('Dossiers traités')), h('p', {}, String(report.processed)))),
      h('h4', {}, T('État des dossiers traités')), dossierResults(report.by_result,true),
      h('p', {class:'muted'}, T('Actualisé : ') + new Date().toLocaleTimeString('fr-FR')));
  } catch (e) {
    if (box === personalTimesBox && box.isConnected && filterKey === JSON.stringify(personalPeriod)) box.replaceChildren(h('p', {class:'err', role:'status'}, T('Impossible de charger vos durées. Réessai automatique dans quelques secondes.')));
  } finally {
    personalTimesBusy = false;
    if (filterKey !== JSON.stringify(personalPeriod)) refreshPersonalTimes();
  }
}
let pauseDialog = null, pauseClock = null, presenceReceived = 0;
let myPresence = null, presenceBusy = false, presenceError = '', rosterBox = null, rosterBusy = false;
const duration = seconds => {
  const n = Math.max(0, Math.floor(Number(seconds) || 0));
  return String(Math.floor(n / 3600)).padStart(2,'0') + ':' + String(Math.floor(n / 60) % 60).padStart(2,'0') + ':' + String(n % 60).padStart(2,'0');
};
function syncPauseScreen() {
  if (!myPresence || !myPresence.paused) {
    if (pauseDialog) {
      if (typeof pauseDialog.close === 'function') pauseDialog.close();
      pauseDialog.remove(); pauseDialog = null;
      clearInterval(pauseClock); pauseClock = null;
      root.removeAttribute('inert');
    }
    return;
  }
  if (!pauseDialog) {
    const resume = h('button', {class:'primary', onclick:() => updateMyPresence(false)}, T('Reprendre le travail'));
    pauseDialog = h('dialog', {class:'pause-screen', 'aria-labelledby':'pause-title', 'aria-modal':'true',
      oncancel:e => e.preventDefault(),
      onkeydown:e => { if (e.key === 'Tab') { e.preventDefault(); resume.focus(); } }},
      h('div', {class:'pause-panel'}, h('h2', {id:'pause-title'}, T('Vous êtes en pause')),
        h('p', {}, T('Reprenez le travail pour accéder à EasyCrm.')),
        h('div', {class:'pause-timer', role:'timer', 'aria-label':T('Durée de la pause')}, '00:00:00'),
        h('p', {class:'pause-error', role:'status'}), resume));
    document.body.append(pauseDialog); root.setAttribute('inert','');
    if (typeof pauseDialog.showModal === 'function') pauseDialog.showModal(); else pauseDialog.setAttribute('open','');
    resume.focus();
    pauseClock = setInterval(paintPauseClock, 1000);
  }
  pauseDialog.querySelector('#pause-title').textContent = myPresence.pause_kind === 'lunch' ? 'Pause déjeuner — bon appétit !' : 'Vous êtes en pause';
  pauseDialog.querySelector('button').disabled = presenceBusy;
  pauseDialog.querySelector('.pause-error').textContent = presenceError;
  paintPauseClock();
}
function paintPauseClock() {
  if (!pauseDialog || !myPresence) return;
  const now = Math.min(Number(myPresence.last_seen) + 120, Number(myPresence.server_now) + (Date.now() - presenceReceived) / 1000);
  pauseDialog.querySelector('.pause-timer').textContent = duration(myPresence.pause_since ? now - Number(myPresence.pause_since) : 0);
}
let commercialMessageDialog = null;
function openCommercialMessage(user) {
  if (!['admin','superviseur'].includes(me.role) || commercialMessageDialog) return;
  const previousFocus = document.activeElement;
  let sending = false, sent = false;
  const text = h('textarea', {rows:6, maxlength:2000, 'aria-label':T('Message pour ') + user.name, placeholder:T('Votre message…')});
  const out = h('p', {role:'status'});
  const close = () => {
    if (sending) return;
    if (typeof dialog.close === 'function') dialog.close();
    dialog.remove(); commercialMessageDialog = null; root.removeAttribute('inert');
    if (previousFocus?.isConnected) previousFocus.focus();
  };
  const cancel = h('button', {onclick:close}, T('Fermer'));
  const send = h('button', {class:'primary', onclick:async () => {
    if (sending || sent) return;
    if (!text.value.trim()) { out.textContent = T('Saisissez votre message.'); text.focus(); return; }
    sending = true; send.disabled = true; cancel.disabled = true; out.textContent = T('Envoi en cours…');
    try {
      await api('/announcements', {method:'POST', body:{uids:[user.uid], body:text.value}});
      sent = true; text.disabled = true; out.textContent = T('Message envoyé à ') + user.name + '.';
    } catch (e) { out.textContent = T('Envoi impossible : ') + e.message; }
    finally { sending = false; send.disabled = sent; cancel.disabled = false; if (sent) cancel.focus(); }
  }}, T('Envoyer'));
  const dialog = h('dialog', {class:'commercial-message', 'aria-labelledby':'commercial-message-title', 'aria-modal':'true',
    oncancel:e => { e.preventDefault(); close(); },
    onkeydown:e => {
      if (e.key !== 'Tab' || typeof dialog.showModal === 'function') return;
      const targets = [text,send,cancel].filter(x => !x.disabled), i = targets.indexOf(document.activeElement);
      e.preventDefault(); targets[(i + (e.shiftKey ? -1 : 1) + targets.length) % targets.length]?.focus();
    }}, h('h2', {id:'commercial-message-title'}, T('Message à ') + user.name),
    h('p', {class:'muted'}, T('Ce commercial recevra un popup dans EasyCrm, sans possibilité de réponse.')),
    text, out, h('div', {class:'commercial-message-actions'}, send, cancel));
  commercialMessageDialog = dialog; document.body.append(dialog); root.setAttribute('inert','');
  if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open','');
  text.focus();
}
function presenceControl() {
  const label = presenceError ? T('État non confirmé') : (myPresence ? presenceLabel(myPresence) : T('Vérification…'));
  return h('div', {class:'presence-control'},
    h('span', {class:'presence-badge ' + (!presenceError && myPresence ? myPresence.status : 'unknown') + (!presenceError && myPresence ? presenceTone(myPresence) : ''), role:'status'}, label),
    h('button', {disabled:presenceBusy || !myPresence, onclick:() => updateMyPresence(!myPresence.paused)},
      myPresence && myPresence.paused ? T('Reprendre le travail') : T('Me mettre en pause')),
    h('button', {class:'lunch-break-button', disabled:presenceBusy || !myPresence || myPresence.paused || myPresence.lunch_used_today, title:myPresence?.lunch_used_today ? 'Déjeuner déjà utilisé aujourd’hui' : 'Une fois par jour · 1 h et 10 min de tolérance', onclick:() => updateMyPresence(true,'lunch')}, 'Pause déjeuner'),
    presenceError ? h('span', {class:'err', role:'status'}, presenceError) : '');
}
function paintMyPresence() {
  root.querySelector('.presence-control')?.replaceWith(presenceControl());
  syncPauseScreen();
}
async function updateMyPresence(paused, kind) {
  if (me.role !== 'commercial' || presenceBusy) return;
  presenceBusy = true; paintMyPresence();
  try {
    myPresence = await api(paused === undefined ? '/presence/heartbeat' : '/presence/pause',
      {method:'POST', ...(paused === undefined ? {} : {body:{paused, ...(kind ? {kind} : {})}})});
    presenceReceived = Date.now();
    presenceError = '';
  } catch (e) { presenceError = T('Connexion indisponible : état non confirmé.'); }
  finally { presenceBusy = false; paintMyPresence(); }
}
async function refreshPresenceBoard() {
  const box = rosterBox, filterKey = JSON.stringify(rosterPeriod);
  if (tab !== 'commerciaux' || !box || !box.isConnected || rosterBusy || document.hidden) return;
  rosterBusy = true;
  try {
    const report = await api(presencePath('/presence',rosterPeriod)), rows = report.rows;
    if (tab !== 'commerciaux' || box !== rosterBox || !box.isConnected || filterKey !== JSON.stringify(rosterPeriod)) return;
    lastRosterReport = report; renderPresenceBoard(report);
  } catch (e) {
    if (box === rosterBox && box.isConnected && filterKey === JSON.stringify(rosterPeriod)) { lastRosterReport = null; box.replaceChildren(h('p', {class:'err', role:'status'}, T('Impossible de vérifier la présence. Réessai automatique dans quelques secondes.'))); }
  } finally { rosterBusy = false; if (filterKey !== JSON.stringify(rosterPeriod)) refreshPresenceBoard(); }
}
function renderPresenceBoard(report) {
  const box = rosterBox;
  if (!box?.isConnected || tab !== 'commerciaux') return;
  const rows = sortedCommercials(report.rows);
    const states = responseKeys();
    rows.forEach(u => Object.keys(u.by_result || {}).forEach(key => { if (!states.includes(key)) states.push(key); }));
    const columns = [['name','Commercial'],['status',T('État actuel')],['currentPause',T('Pause en cours')],['online',T('Temps en poste')],['pause',T('Pause classique')],['lunch',T('Déjeuner')],['processed',T('Dossiers traités')]];
    const detailHeading = h('th', {scope:'col', class:'outcome-detail-heading', 'aria-sort':rosterSort.startsWith('result:') ? (rosterDirection === 'asc' ? 'ascending' : 'descending') : 'none'},
      'Détail des dossiers traités', h('div', {class:'outcome-sort-headings'}, states.map(key =>
        h('button', {class:'sort-heading', 'data-sort-key':'result:' + key, onclick:() => changeRosterSort('result:' + key)},
          (ST[key] || key) + ' ' + (rosterSort === 'result:' + key ? (rosterDirection === 'asc' ? '▲' : '▼') : '⇅')))));
    const header = h('tr', {}, columns.map(([key,label]) => sortableHeading(label,key,rosterSort,rosterDirection,changeRosterSort)), detailHeading);
    const body = rows.map(u => {
      const counts = Object.fromEntries(states.map(key => [key,Number((u.by_result || {})[key] || 0)]));
      return h('tr', {},
        h('td', {}, h('button', {class:'commercial-message-link', 'aria-label':'Envoyer un message à ' + u.name, onclick:() => openCommercialMessage(u)}, u.name)),
        h('td', {}, h('span', {class:'presence-badge ' + u.status + presenceTone(u)}, presenceLabel(u))),
        h('td', {}, u.status === 'pause' && u.pause_since ? duration(report.server_now - u.pause_since) : '—'),
        ['online','pause','lunch'].map(mode => h('td', {}, duration(u.totals.selected[mode]))),
        h('td', {}, String(u.processed)), h('td', {class:'commercial-outcome-detail'}, dossierResults(counts)));
    });
    const table = h('table', {class:'t'}, h('thead', {}, header), h('tbody', {}, body));
    const count = status => rows.filter(u => status === 'lunch' ? u.status === 'pause' && u.pause_kind === 'lunch' : status === 'pause' ? u.status === 'pause' && u.pause_kind !== 'lunch' : u.status === status).length;
    const totals = [['online',T('Temps en poste')],['pause',T('Pause classique')],['lunch',T('Déjeuner')]].map(([key,label]) => {
      const n = rows.reduce((sum,u) => sum + Number(key === 'processed' ? u.processed : u.totals.selected[key]),0);
      return h('div', {class:'card'}, h('strong', {}, label), h('p', {}, key === 'processed' ? String(n) : duration(n)));
    });
    const byResult = {};
    rows.forEach(u => Object.entries(u.by_result || {}).forEach(([key,n]) => { byResult[key] = (byResult[key] || 0) + Number(n); }));
    box.replaceChildren(h('p', {class:'muted'}, T('Du ') + report.range.from + ' au ' + report.range.to + ' inclus · ' + report.timezone + ' · Actualisé : ' + new Date(report.server_now * 1000).toLocaleTimeString('fr-FR')),
      h('div', {class:'team-kpis'},
        [['online','En poste maintenant'],['pause','En pause maintenant'],['lunch','Au déjeuner'],['absent','Absents'],['processed','Dossiers traités · période']].map(([key,label]) =>
          h('div', {class:'team-kpi', 'data-kpi':key}, h('strong', {}, String(key === 'processed' ? rows.reduce((n,u) => n + Number(u.processed),0) : count(key))), h('span', {}, label)))) ,
      h('div', {class:'presence-totals'}, totals), dossierResults(byResult),
      rows.length ? h('div', {class:'presence-table presence-overview'}, table) : h('p', {}, 'Aucun commercial dans le groupe configuré.'));

}
function presenceBoard() {
  if (!['admin', 'superviseur'].includes(me.role)) return;
  lastRosterReport = null;
  rosterBox = h('div', {}, T('Chargement…'));
  show(h('h2', {}, T('Commerciaux')),
    h('p', {class:'muted'}, T('État actuel actualisé toutes les 15 secondes. Temps et dossiers traités sur la période sélectionnée, hors absences. Un dossier est compté une fois par commercial, selon son dernier résultat saisi sur cette période. La présence ne mesure pas l’activité devant le PC.')),
    presencePeriodFilter(rosterPeriod, filter => { rosterPeriod = filter; lastRosterReport = null; rosterBox.replaceChildren(T('Chargement…')); refreshPresenceBoard(); }), rosterBox, typeof goalsCard === 'function' ? goalsCard() : '');
  refreshPresenceBoard();
}

function announcementCard() {
  const text = h('textarea', {rows:5, maxlength:2000, 'aria-label':T('Message aux commerciaux'), placeholder:T('Votre message…')});
  const out = h('p', {class:'muted', role:'status'});
  const choices = (me.commerciaux || []).map(u => ({u, cb:h('input', {type:'checkbox'})}));
  const all = h('input', {type:'checkbox', onchange:() => choices.forEach(x => { x.cb.checked = all.checked; })});
  const send = h('button', {onclick:async () => {
    const uids = choices.filter(x => x.cb.checked).map(x => x.u.uid);
    if (!uids.length) { out.textContent = T('Cochez au moins un commercial.'); return; }
    if (!text.value.trim()) { out.textContent = T('Saisissez votre message.'); return; }
    send.disabled = true; out.textContent = T('Envoi en cours…');
    try {
      const r = await api('/announcements', {method:'POST', body:{uids, body:text.value}});
      text.value = ''; out.textContent = T('Message envoyé à ') + r.sent + ' commercial(aux).';
    } catch (e) { out.textContent = e.message; }
    finally { send.disabled = false; }
  }}, T('Envoyer le message'));
  return h('div', {class:'card'}, h('h3', {}, T('Message popup aux commerciaux')),
    h('p', {class:'muted'}, T('Message sans réponse. Il apparaît lorsque EasyCrm est ouvert, ou à la prochaine ouverture pour les commerciaux absents.')),
    h('div', {class:'announcement-recipients'}, h('label', {}, all, ' Tous les commerciaux'),
      choices.map(x => h('label', {}, x.cb, ' ' + x.u.name))), text, send, out);
}

let checkingAnnouncements = false;
async function checkAnnouncements() {
  if (me.role !== 'commercial' || myPresence?.paused || checkingAnnouncements || popup || document.hidden) return;
  checkingAnnouncements = true;
  try {
    const rows = await api('/announcements');
    if (myPresence?.paused || popup || document.hidden || !rows.length) return;
    const message = rows[0], previousFocus = document.activeElement;
    popup = true;
    const out = h('p', {role:'status', class:'err'});
    const close = h('button', {onclick:async () => {
      close.disabled = true; out.textContent = '';
      try {
        await api('/announcements/' + message.id + '/dismiss', {method:'POST'});
        box.remove(); popup = false;
        if (previousFocus && previousFocus.isConnected) previousFocus.focus();
        checkAnnouncements();
      } catch (e) { out.textContent = T('Fermeture non enregistrée : ') + e.message; close.disabled = false; }
    }}, T('Fermer'));
    const box = h('div', {class:'ccp-bg'}, h('div', {class:'ccp announcement-popup', role:'dialog', 'aria-modal':'true', 'aria-labelledby':'announcement-title',
      onkeydown:e => { if (e.key === 'Tab') { e.preventDefault(); close.focus(); } }},
      h('h3', {id:'announcement-title'}, T('Message de ') + message.sender_name),
      h('p', {class:'muted'}, fmt(Number(message.created_at))),
      h('p', {class:'announcement-body'}, message.body), close, out));
    document.body.append(box); close.focus();
  } catch (e) { /* Le message reste en attente et sera recherché au prochain passage. */ }
  finally { checkingAnnouncements = false; }
}

function adminPanels() {
  const page = root.querySelector('.crm-page');
  if (!page) return;
  const key = 'easycrm_admin_panels_v1:' + encodeURIComponent(me.uid || '');
  let saved = {};
  try { const value = JSON.parse(localStorage.getItem(key) || '{}'); if (value && typeof value === 'object' && !Array.isArray(value)) saved = value; } catch (e) {}
  const remember = (title, open) => { saved[title] = open; try { localStorage.setItem(key, JSON.stringify(saved)); } catch (e) {} };
  page.querySelectorAll(':scope > .card').forEach(card => {
    if (card.classList.contains('crm-admin-panel')) return;
    const heading = card.querySelector(':scope > h3');
    if (!heading) return;
    const title = heading.textContent;
    const panel = h('details', {class:card.className + ' crm-admin-panel'});
    const action = h('span', {class:'crm-admin-panel-action'});
    const icon = h('span', {class:'crm-admin-panel-icon', 'aria-hidden':'true'});
    const summary = h('summary', {}, heading, h('span', {class:'crm-admin-panel-state'}, action, icon));
    card.classList.remove('card'); card.classList.add('crm-admin-panel-body');
    card.replaceWith(panel); panel.append(summary, card);
    const refresh = () => { action.textContent = panel.open ? T('Réduire') : T('Agrandir'); icon.textContent = panel.open ? '−' : '+'; };
    const setOpen = open => { panel.open = open; refresh(); remember(title, open); };
    panel.open = saved[title] !== false; refresh();
    panel.addEventListener('toggle', () => { refresh(); remember(title, panel.open); });
    panel.crmSetOpen = setOpen;
  });
  if (!page.querySelector(':scope > .crm-admin-panel-tools')) {
    const setAll = open => page.querySelectorAll(':scope > .crm-admin-panel').forEach(panel => panel.crmSetOpen(open));
    const tools = h('div', {class:'bar crm-admin-panel-tools'},
      h('button', {type:'button', onclick:() => setAll(false)}, T('Tout réduire')),
      h('button', {type:'button', onclick:() => setAll(true)}, T('Tout agrandir')));
    page.querySelector('h2')?.after(tools);
  }
}

function admin() {
  const m2 = h('div', {class:'muted'}), m3 = h('span', {class:'muted'});
  const file = h('input', {type:'file', accept:'.xlsx,.xls,.csv,.txt'});
  const asg = h('select', {}, h('option', {value:'auto'}, T('Équitablement entre les commerciaux cochés')), h('option', {value:'categorie'}, T('Par catégorie (groupe de la catégorie, parmi les cochés)')));
  const impPick = commPicker(T('Affecter les prospects importés à (obligatoire) :')), dstPick = commPicker(T('Répartir entre (obligatoire) :'));
  const dsel = h('select', {}, modeOpts(false));
  const allCb = h('input', {type:'checkbox'});
  const orph = h('div');
  const invSub = h('input', {value:T('Accès à EasyCrm')});
  const invBody = h('textarea', {rows:9}, T('Bonjour {nom},\n\nVotre accès à EasyCrm (') + ((me.settings || {}).company || '') + T(') est activé.\n\nAdresse : {url}\nIdentifiant : {identifiant}\nMot de passe : celui de votre compte habituel.\n\nSur smartphone, ouvrez la même adresse dans le navigateur ou utilisez l’application fournie par votre administrateur.\n\nCordialement,\n') + ((me.settings || {}).company || ''));
  const invOut = h('span', {class:'muted'});
  const invChecks = (me.commerciaux || []).map(u => ({u, cb: h('input', {type:'checkbox', checked:true})}));
  const invAll = h('input', {type:'checkbox', checked:true, onchange: () => invChecks.forEach(x => x.cb.checked = invAll.checked)});
  const invList = h('div', {style:'max-height:200px;overflow:auto;border:1px solid var(--color-border);border-radius:6px;padding:6px;margin:6px 0'},
    h('label', {}, invAll, T(' Tout cocher / décocher')), ...invChecks.map(x => h('label', {style:'display:block'}, x.cb, ' ' + x.u.name)));
  const invite = async test => {
    const uids = invChecks.filter(x => x.cb.checked).map(x => x.u.uid);
    if (!test && !uids.length) { invOut.textContent = T('Cochez au moins un commercial.'); return; }
    if (!test && !confirm(T('Envoyer l’invitation à ') + uids.length + T(' commercial(aux) ?'))) return;
    invOut.textContent = T('Envoi en cours…');
    try {
      const r = await api('/invite', {method:'POST', body:{uids, subject:invSub.value, body:invBody.value, test}});
      invOut.textContent = r.sent + T(' envoyé(s)') + (r.no_mail.length ? T(' — sans e-mail : ') + r.no_mail.join(', ') : '') + (r.failed.length ? T(' — échec : ') + r.failed.join(', ') : '');
    } catch (e) { invOut.textContent = e.message; }
  };
  show(h('h2', {}, T('Administration')),
    me.can.fields ? generalCard() : '',
    me.can.fields ? telephonyCard() : '',
    me.can.fields ? teamsCard() : h('div', {class:'card'}, h('h3', {}, T('Équipes')),
      me.groups.length ? me.groups.map(g => h('div', {style:'margin:6px 0'}, h('strong', {}, g.name), ' : ' + ((me.teams[g.id] || []).length) + T(' commercial(aux)'), h('div', {class:'muted'}, T('Catégories : ') + g.cats.join(', ')))) : h('p', {class:'muted'}, T('Aucune équipe configurée.'))),
    me.can.fields ? fieldsEditor() : '',
    me.can.fields ? statusesEditor() : '',
    me.can.fields ? settingsCard() : '',
    me.can.assign ? transferCard() : '',
    me.can.assign ? bulkStatusCard() : '',
    me.can.audit ? auditCard() : '',
    !me.can.invite ? '' : h('div', {class:'card'}, h('h3', {}, T('Inviter les commerciaux par e-mail')),
      h('p', {class:'muted'}, T('Envoie à chaque commercial coché son adresse d’accès et son identifiant de connexion. Variables : {nom}, {identifiant}, {url}. Prérequis : serveur e-mail configuré dans Nextcloud (Paramètres d’administration → Paramètres de base).')),
      invSub, invBody, invList,
      h('div', {class:'bar'}, h('button', {onclick: () => invite(true)}, T('M’envoyer un test')), h('button', {class:'primary', onclick: () => invite(false)}, T('Envoyer aux commerciaux cochés')), invOut)),
    h('div', {class:'card'}, h('h3', {}, T('Importer des prospects (Excel ou CSV)')),
      h('p', {class:'muted'}, T('Colonnes, dans cet ordre : ') + [lab('lastname'), lab('phone'), lab('c5'), lab('c2'), lab('c3'), lab('c4'), lab('remarque')].join(' ; ') + T('. La 1re ligne (en-tête) est ignorée. Fichiers Excel (.xlsx, .xls) acceptés directement : 1re feuille, colonnes reconnues par leur titre (y compris vos champs personnalisés), doublons de numéros supprimés. Les numéros et les valeurs de listes sont corrigés automatiquement ; ce qui n’est pas reconnu est recopié dans le commentaire.')),
      file, impPick.el, asg,
      h('button', {class:'primary', onclick: async () => {
        const f0 = file.files[0];
        if (!f0) { m2.textContent = T('Choisissez un fichier Excel ou CSV.'); return; }
        const who = impPick.values();
        if (!who.length) { m2.textContent = T('Sélectionnez au moins un commercial à qui affecter les prospects.'); return; }
        const fd = new FormData(); fd.append('assign', asg.value); fd.append('uids', JSON.stringify(who));
        m2.textContent = T('Import en cours…');
        try {
          let pre = '';
          if (/\.xlsx?$/i.test(f0.name)) {
            const c = await excelToCsv(f0);
            fd.append('file', new Blob([c.csv], {type:'text/csv'}), 'import.csv'); fd.append('extras', JSON.stringify(c.extras));
            pre = TF(T('{0} ligne(s) lue(s), {1} doublon(s) dans le fichier supprimé(s)'), c.total, c.dupInFile) + (c.empty ? TF(T(', {0} ligne(s) vide(s) ignorée(s)'), c.empty) : '') + ' — ';
          } else { fd.append('file', f0); }
          const r = await api('/import', {method:'POST', body:fd});
          m2.replaceChildren(pre + TF(T('{0} importés, {1} déjà dans la base (doublons), {2} sans nom, {3} numéros invalides'), r.imported, r.duplicates, r.skipped, r.invalid)
            + (r.updated_products ? TF(T(', dont {0} produit(s) demandé(s) complété(s) sur des fiches existantes'), r.updated_products) : '')
            + (r.unrecognized ? TF(T(', {0} avec valeur non reconnue (voir commentaire)'), r.unrecognized) : '') + (r.unassigned ? TF(T(', {0} sans commercial (groupe vide ou catégorie vide).'), r.unassigned) : '.'),
            ...r.samples.map(x => h('div', {class:'err'}, x)));
        } catch (e) { m2.textContent = e.message; }
      }}, T('Importer')), m2),
    h('div', {class:'card'}, h('h3', {}, T('Répartir les prospects non assignés')), dstPick.el, dsel,
      h('button', {onclick: () => { const w = dstPick.values(); if (!w.length) { m3.textContent = T('Sélectionnez au moins un commercial.'); return; } distribute(dsel.value, m3, w); }}, T('Répartir')), m3,
      h('hr'),
      h('p', {class:'muted'}, T('Prospects encore assignés à des personnes qui ne sont plus dans le groupe des commerciaux (superviseurs, comptes supprimés…) : les réattribuer aux commerciaux actuels, avec le mode de répartition choisi ci-dessus.')),
      h('label', {style:'display:block;margin:6px 0'}, allCb, T(' Y compris les prospects déjà appelés (sinon seulement « À traiter »)')),
      h('button', {onclick: async () => {
        if (!confirm(T('Réattribuer ces prospects aux commerciaux actuels ?'))) return;
        m3.textContent = '…';
        try { const r = await api('/release', {method:'POST', body:{mode:dsel.value, all:allCb.checked}}); m3.textContent = r.reassigned + T(' prospect(s) réattribué(s)') + (r.not_assigned ? ' — ' + r.not_assigned + T(' sans commercial disponible') : '') + '.'; }
        catch (e) { m3.textContent = e.message; }
      }}, T('Réattribuer aux commerciaux actuels'))),
    orph,
    h('p', {class:'muted'}, T('Profils : définis par les groupes (AD ou Nextcloud) associés aux rôles administrateur, superviseur, commercial et lecture seule.')));
  if(me.can.fields)root.querySelector('.crm-page')?.append(documentSettingsCard());
  if(me.can.assign)root.querySelector('.crm-page')?.append(documentsCard());
  adminPanels();
  api('/recordings').then(rows => {
    orph.replaceChildren(...(rows.length ? [h('h3', {}, T('Enregistrements non rattachés à une fiche')),
      h('p', {class:'muted'}, T('Numéro introuvable dans la base, ou appelé depuis un contact enregistré.')), ...rows.map(recRow)] : []));
  }).catch(() => {});
}

// ---- WhatsApp (boîte partagée) ----
let waBoxSel = null, waView = 0, waLast = -1;
const waTicks = m => m.dir !== 'out' ? '' : ({sent:' ✓', delivered:' ✓✓', read:' ✓✓', failed:' ⚠'}[m.status] || '');
const waUrl = id => API + '/wa/file/' + id;
/** Numéro, ou mention « nom d'utilisateur WhatsApp » quand Meta ne transmet pas le numéro */
const waWho = c => c.phone || (c.username ? T('👤 nom d’utilisateur WhatsApp (numéro masqué)') : '+' + c.wa_id);
const PREV = ['📷 Photo', '📄 Document', '🎤 Vocal', '🎬 Vidéo', '📍 Position', 'Autocollant', '[pièce jointe non enregistrée]', '[modèle ', '⚠ Non délivré : '];
const trPrev = s => { let t = String(s || ''); PREV.forEach(k => { if (t.includes(k)) t = t.split(k).join(T(k)); }); return t; };
const hhmm = t => t ? new Date(t * 1000).toLocaleTimeString('fr-FR', {hour:'2-digit', minute:'2-digit'}) : '';
function waWin(c) {
  if (!c.last_in_at) return h('span', {class:'muted'}, T('Le client n’a pas encore écrit'));
  return c.window_open ? h('span', {class:'wa-ok'}, TF('🟢 Réponse possible jusqu’à {0}', fmt(c.window_ends)))
    : h('span', {class:'wa-ko'}, T('⏳ Fenêtre de 24 h expirée'));
}
async function paintWa() {
  if (TEL.wa !== 'api') return;
  try {
    const c = await api('/wa/counters');
    const btn = root.querySelector('.nav button[data-k="wa"]');
    if (btn) { btn.querySelector('.ovd')?.remove(); const n = Number(c.unread || 0) || Number(c.queue || 0); if (n) btn.append(h('span', {class:'ovd', title: me.can.all ? T('Messages en file d’attente') : T('Messages non lus')}, String(n))); }
    const n = Number(c.unread || 0);
    if (waLast >= 0 && n > waLast && window.Notification && Notification.permission === 'granted') new Notification('WhatsApp', {body: TF('{0} nouveau(x) message(s) client', n - waLast)});
    waLast = n;
  } catch (e) {}
}
async function waList(off = 0, keep) {
  const boxes = me.can.all ? [['queue', T('File d’attente')], ['open', T('Ouvertes')], ['all', T('Toutes')], ['resolved', T('Lues')]] : [['mine', T('Mes conversations')], ['resolved', T('Lues')]];
  if (!waBoxSel || !boxes.some(b => b[0] === waBoxSel)) waBoxSel = boxes[0][0];
  const st = keep || {q:'', user:''};
  const q = h('input', {type:'search', placeholder:T('Rechercher (nom, numéro, message)…'), value: st.q});
  const u = me.can.all ? h('select', {}, h('option', {value:''}, T('Tous commerciaux')), me.commerciaux.map(x => h('option', {value:x.uid, selected: st.user === x.uid}, x.name))) : null;
  const box = h('div', {}, T('Chargement…'));
  const tabs = h('div', {class:'bar'}, boxes.map(([k, l]) => h('button', {class: waBoxSel === k ? 'primary' : '', onclick: () => { waBoxSel = k; waList(0, {q:q.value, user: u ? u.value : ''}); }}, l)));
  const load = async () => {
    try {
      const p = new URLSearchParams({box: waBoxSel, q: q.value.trim(), user: u ? u.value : '', offset: off});
      const r = await api('/wa?' + p);
      if (!r.rows.length) { box.replaceChildren(h('p', {class:'muted'}, waBoxSel === 'queue' ? T('Aucune conversation en attente d’attribution.') : T('Aucune conversation.'))); return; }
      box.replaceChildren(...r.rows.map(c => h('div', {class:'row' + (c.unread ? ' wa-unread' : ''), onclick: () => waConv(c.id, () => waList(off, {q:q.value, user: u ? u.value : ''}))},
        h('div', {style:'min-width:0;flex:1'},
          h('strong', {}, c.prospect_name || c.name || c.phone || c.wa_id), ' ', h('span', {class:'muted'}, waWho(c)),
          c.prospect_id ? '' : h('span', {class:'badge', style:'margin-left:6px;background:#e9a100;color:#000'}, T('Inconnu')),
          h('div', {class:'muted wa-prev'}, trPrev(c.preview)),
          h('div', {class:'muted'}, c.owner_name ? '👤 ' + c.owner_name : T('👥 File d’attente'), ' · ', waWin(c))),
        h('div', {style:'text-align:right;flex:none'}, h('div', {class:'muted'}, fmt(c.last_msg_at)), c.unread ? h('span', {class:'ovd'}, String(c.unread)) : '',
          c.status === 'resolu' ? h('div', {class:'muted'}, T('✔ Lue')) : ''))),
        r.total > off + r.limit ? h('button', {onclick: () => waList(off + r.limit, {q:q.value, user: u ? u.value : ''})}, T('Suivantes →')) : '',
        off > 0 ? h('button', {onclick: () => waList(Math.max(0, off - r.limit), {q:q.value, user: u ? u.value : ''})}, T('← Précédentes')) : '',
        h('div', {class:'muted'}, TF('{0} conversation(s)', r.total)));
    } catch (e) { box.replaceChildren(h('p', {class:'err'}, e.message)); }
  };
  let t; q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { off = 0; load(); }, 350); });
  if (u) u.addEventListener('change', () => { off = 0; load(); });
  show(h('h2', {}, T('💬 WhatsApp')), tabs, h('div', {class:'bar'}, q, u || ''), box);
  load(); paintWa();
  const myView = ++waView;
  const iv = setInterval(() => { if (waView !== myView || !document.body.contains(box)) return clearInterval(iv); load(); }, 20000);
}
function waMedia(m) {
  if (!m.file) return '';
  const url = waUrl(m.id), mime = m.mime || '';
  if (m.type === 'image' || m.type === 'sticker' || mime.startsWith('image/')) return h('a', {href:url, target:'_blank', rel:'noopener'}, h('img', {src:url, class:'wa-img', loading:'lazy', alt: m.file_name || T('photo')}));
  if (m.type === 'audio' || mime.startsWith('audio/')) return h('audio', {controls:true, preload:'none', src:url, style:'width:100%'});
  if (m.type === 'video' || mime.startsWith('video/')) return h('video', {controls:true, preload:'none', src:url, style:'max-width:100%'});
  return h('a', {href:url, target:'_blank', rel:'noopener', class:'wa-doc'}, '📄 ' + (m.file_name || T('Document')));
}
async function waConv(id, back) {
  let d;
  try { d = await api('/wa/' + id); } catch (e) { return show(h('p', {class:'err'}, e.message)); }
  const myView = ++waView;
  const thread = h('div', {class:'wa-thread'});
  const head = h('div');
  const paint = dd => {
    const c = dd.conv; d = dd;
    head.replaceChildren(
      h('h2', {style:'margin:6px 0'}, c.prospect_name || c.name || c.phone || c.wa_id, ' ', h('span', {class:'muted'}, waWho(c))),
      c.name && c.prospect_name && c.name !== c.prospect_name ? h('div', {class:'muted'}, T('Nom WhatsApp : ') + c.name) : '',
      h('div', {class:'muted'}, c.owner_name ? '👤 ' + c.owner_name : T('👥 File d’attente'), ' · ', waWin(c), c.status === 'resolu' ? ' · ' + T('✔ Lue') : ''),
      c.prospect_id ? h('button', {onclick: () => detail(c.prospect_id)}, T('📇 Ouvrir la fiche') + (c.prospect_status ? ' (' + (ST[c.prospect_status] || c.prospect_status) + ')' : '')) : '');
    const atBottom = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 60;
    thread.replaceChildren(...dd.messages.map(m => h('div', {class:'wa-b ' + (m.dir === 'out' ? 'out' : 'in')},
      waMedia(m), m.body ? h('div', {class:'wa-t'}, trPrev(m.body)) : '',
      h('div', {class:'wa-meta'}, (m.dir === 'out' && m.user_name ? T(m.user_name) + ' · ' : '') + fmt(m.at), h('span', {class: m.status === 'read' ? 'wa-read' : m.status === 'failed' ? 'wa-ko' : ''}, waTicks(m))))));
    if (atBottom || !thread.dataset.done) { thread.scrollTop = thread.scrollHeight; thread.dataset.done = 1; }
  };
  paint(d);
  const c0 = d.conv;
  // ---- réponse ----
  const txt = h('textarea', {rows:3, placeholder:T('Votre réponse…')});
  const quick = ((me.prefs || {}).wa_quick || []).map(q => h('button', {type:'button', class:'crm-chip', title:q, onclick: () => { const t = q.replace(/\{nom\}/g, d.conv.prospect_name || d.conv.name || ''); txt.value = txt.value.trim() ? txt.value.trimEnd() + '\n' + t : t; txt.focus(); }}, q.length > 40 ? q.slice(0, 40) + '…' : q));
  const file = h('input', {type:'file', accept:'image/jpeg,image/png,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt'});
  const msg = h('div', {class:'err'});
  const sendBtn = h('button', {class:'primary', onclick: async () => {
    msg.className = 'err'; msg.textContent = '';
    if (!txt.value.trim() && !file.files.length) { msg.textContent = T('Écrivez un message ou joignez un fichier.'); return; }
    const fd = new FormData(); fd.append('text', txt.value.trim()); if (file.files.length) fd.append('file', file.files[0]);
    sendBtn.disabled = true; sendBtn.textContent = T('Envoi…');
    try { await api('/wa/' + id + '/send', {method:'POST', body: fd}); txt.value = ''; file.value = ''; paint(await api('/wa/' + id)); }
    catch (e) { msg.textContent = T(e.message); }
    sendBtn.disabled = false; sendBtn.textContent = T('Envoyer');
  }}, T('Envoyer'));
  txt.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) sendBtn.click(); });
  const reply = !d.can.reply ? h('p', {class:'muted'}, T('Consultation seule.'))
    : (me.role === 'commercial' && c0.owner !== me.uid) ? h('p', {class:'muted'}, T('Conversation d’un autre commercial.'))
    : c0.window_open ? h('div', {class:'card'}, quick.length ? h('div', {class:'crm-chips', 'aria-label':T('Réponses rapides')}, quick) : '', txt, h('div', {class:'bar', style:'margin-top:6px;align-items:center'}, file, sendBtn), h('div', {class:'muted'}, T('Ctrl+Entrée pour envoyer · photos JPG/PNG et documents (PDF, Word, Excel) · 50 Mo max.')), msg)
    : h('div', {class:'card'}, h('p', {}, T('Le client n’a pas écrit depuis plus de 24 h : WhatsApp n’autorise plus de réponse libre depuis le CRM.')),
        c0.phone ? h('a', {class:'big', href:'tel:' + c0.phone}, T('📞 Appeler ') + c0.phone) : '',
        c0.username ? '' : h('a', {class:'big', style:'background:#25D366;color:#fff', target:'_blank', rel:'noopener noreferrer', href:'https://wa.me/' + c0.wa_id}, T('💬 Écrire depuis mon WhatsApp')));
  // ---- actions superviseur ----
  const amsg = h('span', {class:'muted'});
  const actions = h('div', {class:'bar', style:'align-items:center'});
  if (d.can.assign) {
    const asg = h('select', {}, h('option', {value:''}, T('— File d’attente —')), me.commerciaux.map(u => h('option', {value:u.uid, selected: c0.owner === u.uid}, u.name)));
    asg.addEventListener('change', async () => { amsg.textContent = '…'; try { await api('/wa/' + id + '/assign', {method:'POST', body:{uid: asg.value}}); amsg.textContent = T('Attribuée.'); paint(await api('/wa/' + id)); paintWa(); } catch (e) { amsg.textContent = T(e.message); } });
    actions.append(h('label', {}, T('Attribuer à '), asg));
    if (!c0.prospect_id) {
      const nmIn = h('input', {type:'text', value: c0.name || '', placeholder:T('Nom du client')});
      const cat = h('select', {}, h('option', {value:''}, T('Catégorie —')), (me.options.c2 || []).map(x => h('option', {value:x}, x)));
      actions.append(h('details', {class:'card', style:'width:100%'}, h('summary', {style:'cursor:pointer'}, T('➕ Créer la fiche prospect de ce numéro')),
        h('div', {class:'bar', style:'margin-top:6px'}, nmIn, cat,
          h('button', {class:'primary', onclick: async () => {
            amsg.textContent = '…';
            try { const r = await api('/wa/' + id + '/prospect', {method:'POST', body:{name: nmIn.value.trim(), c2: cat.value, uid: asg.value}}); amsg.textContent = r.existing ? T('Fiche existante rattachée.') : T('Fiche créée.'); waConv(id, back); }
            catch (e) { amsg.textContent = T(e.message); }
          }}, T('Créer la fiche'))), h('div', {class:'muted'}, T('La fiche est attribuée au commercial choisi ci-dessus (ou reste non assignée).'))));
    }
  }
  if (d.can.reply) actions.append(h('button', {onclick: async () => { try { await api('/wa/' + id + '/resolve', {method:'POST'}); waConv(id, back); } catch (e) { amsg.textContent = T(e.message); } }}, c0.status === 'resolu' ? T('↺ Marquer non lu') : T('✔ Marquer lu')));
  actions.append(amsg);
  show(h('button', {onclick: () => (back || (() => { tab = 'wa'; waList(); }))()}, T('← Retour')), head, actions, thread, reply);
  paintWa();
  const iv = setInterval(async () => {
    if (waView !== myView || !document.body.contains(thread)) return clearInterval(iv);
    try { paint(await api('/wa/' + id)); } catch (e) {}
  }, 10000);
}
/** Bloc WhatsApp de la fiche prospect */
function waOnProspect(pid) {
  const el = h('div');
  api('/wa/prospect/' + pid).then(r => {
    const c = r.conv;
    if (!c) return;
    el.replaceChildren(h('div', {class:'card'}, h('strong', {}, T('💬 Conversation WhatsApp')), c.unread ? h('span', {class:'ovd'}, String(c.unread)) : '',
      h('div', {class:'muted wa-prev'}, fmt(c.last_msg_at) + ' — ' + trPrev(c.preview)), h('div', {class:'muted'}, waWin(c)),
      h('button', {style:'margin-top:6px', onclick: () => waConv(c.id, () => detail(pid))}, T('Ouvrir la conversation'))));
  }).catch(() => {});
  return el;
}


function callDone() { callBusy = {pid:null, until:0}; setTimeout(checkReminders, 1500); }
/** Vrai tant que le commercial traite un appel : les rappels attendent la fin (contrôle toutes les 30 s). */
function busyWithCall() {
  if (callBusy.pid && Date.now() < callBusy.until && root.querySelector('.cols[data-pid="' + callBusy.pid + '"]')) return true;
  if ([...dirtyChecks.values()].some(v => v.check()) || root.querySelector('.crm-new-client')) return true;
  return !!document.querySelector('dialog[open], .crm-dialog-bg, .sim-bg, .ccp-bg');
}
async function checkReminders() {
  if (!me.can.call || popup || myPresence?.paused || busyWithCall()) return;
  try {
    const rows = await api('/prospects?rappels=1');
    if (popup || myPresence?.paused || busyWithCall()) return;
    const now = Date.now() / 1000;
    const due = rows.find(r => r.assigned_to === me.uid && Number(r.callback_at) <= now && (snooze[r.id] || 0) < now);
    if (!due) return;
    popup = true;
    const close = mins => { snooze[due.id] = Date.now() / 1000 + mins * 60; saveSnooze(); box.remove(); popup = false; };
    const box = h('div', {class:'ccp-bg'}, h('div', {class:'ccp'},
      h('h3', {}, T('⏰ Rappel client')),
      h('p', {}, h('strong', {}, nm(due)), ' — ' + due.phone),
      h('p', {class:'muted'}, T('Prévu : ') + fmt(Number(due.callback_at)) + (due.last_note ? ' — ' + due.last_note : '')),
      h('a', {href:'https://wa.me/' + waNum(due.phone), target:'_blank', rel:'noopener noreferrer', onclick: () => close(30), style:'display:block;text-align:center;padding:14px;font-size:18px;border-radius:10px;margin:10px 0;background:#25D366;color:#fff;text-decoration:none'}, T('💬 WhatsApp')),
      h('a', {href:'tel:' + due.phone, onclick: () => close(30), style:'display:block;text-align:center;padding:14px;font-size:18px;border-radius:10px;margin:10px 0;background:var(--color-primary-element);color:var(--color-primary-element-text);text-decoration:none'}, T('📞 Appeler')),
      h('button', {onclick: () => { close(30); detail(due.id); }}, T('Ouvrir la fiche')),
      h('button', {onclick: () => close(10)}, T('Plus tard (10 min)'))));
    document.body.append(box);
    if (window.Notification && Notification.permission === 'granted') new Notification(T('Rappel client'), {body: nm(due) + ' — ' + due.phone});
  } catch (e) {}
}

(async () => {
  try { me = await api('/me'); }
  catch (e) { root.textContent = e.offline ? T('Connexion indisponible : rechargez la page quand le réseau revient.') : T('Accès refusé : demandez à l’administrateur de vous ajouter à un groupe easycrm_*.'); return; }
  applyStatuses();
  document.body.append(banner); paintBanner(); flushQueue();
  if (me.role === 'commercial') {
    await updateMyPresence();
    if (!myPresence) {
      root.replaceChildren(h('p', {class:'err'}, 'Impossible de vérifier votre état de présence. Réessayez avant de reprendre EasyCrm.'),
        h('button', {onclick:() => window.location.reload()}, 'Réessayer'));
      return;
    }
  }
  go(me.role === 'commercial' ? 'journee' : 'dossiers');
  setInterval(() => updateMyPresence(), 30000);
  setInterval(refreshPresenceBoard, 15000);
  setInterval(refreshPersonalTimes, 15000);
  setInterval(refreshMyDay, 15000);
  if (['commercial','admin','superviseur'].includes(me.role)) { const pm = async () => { try { const r = await api('/missed'); if (Array.isArray(r?.rows)) { missedCache = r; paintMissedBadge(); } } catch (e) {} }; pm(); setInterval(pm, 60000); }
  window.addEventListener('online', () => { updateMyPresence(); refreshPresenceBoard(); refreshPersonalTimes(); refreshMyDay(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { updateMyPresence(); refreshPresenceBoard(); refreshPersonalTimes(); refreshMyDay(); } });
  if (window.Notification && Notification.permission === 'default') Notification.requestPermission();
  checkAnnouncements(); setInterval(checkAnnouncements, 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkAnnouncements(); });
  checkReminders(); setInterval(checkReminders, 30000);
  setInterval(paintWa, 20000);
})();
})();
