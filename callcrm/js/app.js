(() => {
const root = document.getElementById('callcrm');
const tblStore = {get(k, d) { try { const v = JSON.parse(localStorage.getItem('callcrm_tbl_' + k)); return v === null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('callcrm_tbl_' + k, JSON.stringify(v)); } catch (e) {} }};
const API = root.dataset.api;
const whatsappOnly = root.dataset.whatsappOnly === "1";
const tok = () => document.head.dataset.requesttoken || (window.OC && OC.requestToken) || '';
let ST = {}, RES = [], STD = {}, STC = {}, KINDS = {}, TABS = [];
function applyStatuses() {
  const all = me.statuses || [];
  ST = {}; STD = {}; STC = {};
  all.forEach(x => { ST[x.key] = x.label; STD[x.key] = x; STC[x.key] = x.color; });
  RES = all.filter(x => x.result && x.active).map(x => x.key);
  const act = all.filter(x => x.result && x.active);
  KINDS = {nouveaux: {t:'À traiter', status:'nouveau', asc:1}};
  TABS = [['nouveaux', 'À traiter']];
  if (act.some(x => x.callback)) { KINDS.rappels = {t:'À rappeler', rappels:1}; TABS.push(['rappels', 'À rappeler']); }
  // Un onglet par statut coché « Onglet dans Dossiers clients » (par défaut : sans date de rappel), mêmes filtres et tri que les autres.
  act.filter(x => x.tab ?? !x.callback).forEach(x => { KINDS['st_' + x.key] = {t:x.label, status:x.key}; TABS.push(['st_' + x.key, x.label]); });
  KINDS.tous = {t:'Tous les prospects', all:1};
  KINDS.archives = {t:'Dossiers archivés', all:1, archived:true};
}
/** Recharge les statuts et motifs après un refus du serveur : la page a pu rester ouverte pendant leur modification. */
async function refreshStatuses() {
  try {
    const {statuses} = await api('/me');
    if (!statuses || JSON.stringify(statuses) === JSON.stringify(me.statuses)) return false;
    me.statuses = statuses; applyStatuses(); return true;
  } catch (e) { return false; }
}
const inkOn = c => { const n = parseInt(String(c).slice(1), 16) || 0, l = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)); return l > 160 ? '#000' : '#fff'; };
const badge = k => h('span', {class:'badge', style:'--bc:' + (STC[k] || '#888') + ';background:' + (STC[k] || '#888') + ';color:' + inkOn(STC[k] || '#888')}, ST[k] || k);
const fmtD = t => Number(t) ? new Date(t * 1000).toLocaleDateString('fr-FR', {day:'2-digit', month:'2-digit', year:'numeric'}) : '';
const fmtS = t => t ? new Date(t * 1000).toLocaleString('fr-FR', {day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit', second:'2-digit', hour12:false}) : '';
const fmt = t => t ? new Date(t * 1000).toLocaleString('fr-FR', {day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit'}) : '';
const waNum = p => { const d = String(p || '').replace(/\D+/g, ''); return d.startsWith('0') ? '213' + d.slice(1) : d; };
/** Numéro WhatsApp d'une fiche : champ « Numéro WhatsApp » s'il est rempli (algérien ou international), sinon le téléphone. */
const waOf = p => { const f = (me.fields || []).find(x => x.type === 'whatsapp' && !x.builtin); let ex = p && p.extra ? p.extra : {}; if (typeof ex === 'string') { try { ex = JSON.parse(ex) || {}; } catch (e) { ex = {}; } }
  const v = f && ex[f.key] ? String(ex[f.key]) : ''; return v ? v.replace(/\D+/g, '').replace(/^00/, '') : waNum(p && p.phone); };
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
/** Origine du prospect : libellés et pastille, partagés par la liste des dossiers, la fiche et « À relancer ». */
const SOURCES = {formulaire:'Formulaire réseaux sociaux', appel:'Appel téléphonique', import:'Import Excel', manuel:'Saisie manuelle', whatsapp:'WhatsApp', gsheet:'Import auto (Google Sheets)'};
const sourceOf = r => r.source || (r.c1 === 'Facebook /prospects' ? 'formulaire' : '');
// Colonnes « fiche client » ajoutables aux listes de rapports (menu « Colonnes ») ; masquées par défaut.
const FICHE_COLS = [['p_phone','Téléphone de la fiche'],['p_email','E-mail'],['p_wilaya','Wilaya'],['p_source','Source'],['p_product','Produit demandé'],
  ['p_status','Statut du dossier'],['p_employment','Type d’emploi'],['p_salary','Salaire'],['p_owner','Commercial actuel'],['p_team','Équipe'],
  ['p_created_at','Inscrit le'],['p_assigned_by','Assigné par'],['p_assigned_at','Assigné le'],['p_last_call_at','Dernier appel'],['p_callback_at','Rappel prévu']];
const ficheText = (key, row) => { const v = row[key];
  if (v === null || v === undefined || v === '') return '';
  if (/_at$/.test(key)) return fmt(v);
  if (key === 'p_status') return ST[v] || v;
  if (key === 'p_source') return SOURCES[v] || v;
  return String(v); };
// Explication de chaque indicateur, affichée au survol de sa carte.
const TIPS = {  // explication affichée au survol de chaque carte
      'Total des appels':'Appels reçus + appels sortants sur la période.',
      'Appels reçus':'Tous les appels entrants, y compris hors horaires et abandons au menu d’accueil.',
      'Taux de réponse':'Part des appels entrants (pendant l’ouverture) décrochés par un commercial.',
      'Appels manqués':'Le poste ou la file a sonné 4 secondes ou plus, puis personne n’a décroché. Le commercial avait le temps de répondre : à rappeler en priorité. Avec un commercial choisi : ceux qui ont sonné sur son poste.',
      'Manqués rappelés':'Appels manqués dont le numéro a ensuite été rappelé par un commercial (même après la période affichée).',
      'Appels perdus':'Le client a raccroché avant la sonnerie ou après moins de 4 secondes : presque pas le temps de décrocher.',
      'Perdus rappelés':'Appels perdus dont le numéro a ensuite été rappelé par un commercial.',
      'Abandons au menu d’accueil':'Le client a raccroché pendant le message d’accueil, avant d’arriver à un commercial ou à la file : aucun poste n’a sonné. Un chiffre élevé signale un menu vocal trop long ou peu clair.',
      'Hors horaires':'Appels reçus quand l’établissement est fermé (vendredi, avant l’ouverture ou après la fermeture).',
      'Appels sortants':'Tous les appels passés par les commerciaux.',
      'Sortants aboutis':'Appels sortants où le client a décroché.',
      'Sortants sans réponse':'Appels sortants où le client n’a pas décroché.',
      'Sortants occupés ou en échec':'Ligne occupée, numéro injoignable ou appel annulé.',
      'Prospects affectés':'Prospects attribués aux commerciaux sur la période. Cliquez pour voir qui a affecté quel dossier à qui.',
      'Dossiers traités':'Dossiers classés (traités) par les commerciaux sur la période.',
      'Numéros en appel manqué':'Numéros distincts qui ont appelé sans être décrochés (manqué ou perdu) sur la période.',
      'En attente':'Appels manqués pas encore rappelés ni classés : à rappeler.',
      'Clos':'Appels manqués réglés : rappelés par un commercial, client qui a rappelé, ou résultat saisi sur sa fiche.',
      'Délai moyen avant rappel':'Temps moyen entre l’appel manqué et le premier rappel d’un commercial.',
      'Résultats saisis':'Résultats enregistrés sur les fiches pendant la période. Le même résultat enregistré deux fois en moins d’une minute sur une fiche compte une seule fois.',
      'Appels téléphoniques':'Appels reçus et sortants du standard, comme dans Pilotage commercial. Masqué avec un filtre par catégorie ou par résultat, que le standard ne connaît pas.',
      'Fiches traitées':'Fiches différentes sur lesquelles un résultat a été saisi, comme « Dossiers traités » dans Pilotage commercial.',
      'Contacts':'Résultats où le client a été joint. Taux de contact = contacts ÷ résultats saisis.',
      'Intéressés':'Contacts qui se sont montrés intéressés. Taux d’intérêt = intéressés ÷ contacts.',
      'À rappeler':'Fiches dont le dernier résultat est « sans réponse » ou « à rappeler ».',
      'Faux numéros':'Appels classés « faux numéro » : numéro erroné ou qui n’appartient pas au client.',
      'Aujourd’hui':'Appels saisis dans le CRM aujourd’hui, comparés à l’objectif du jour s’il y en a un.',
      'Temps en poste':'Temps connecté au CRM aujourd’hui, hors pauses et déjeuner.',
      'Appels saisis aujourd’hui':'Appels dont le résultat a été enregistré aujourd’hui, comparés à l’objectif du jour.',
      'Cette semaine':'Appels saisis depuis lundi, comparés à l’objectif de la semaine.',
      'Rappels en retard':'Rappels programmés dont la date est dépassée : à traiter en premier.',
      'Dossiers traités aujourd’hui':'Dossiers classés (traités) aujourd’hui.',
      'Enquêtes envoyées':'Enquêtes de satisfaction envoyées aux clients sur la période.',
      'Réponses':'Enquêtes auxquelles le client a répondu.',
      'Note moyenne':'Moyenne des notes données par les clients qui ont répondu.'};
const tip = label => TIPS[label] ?? TIPS[String(label).split(' · ')[0]] ?? '';
const srcBadge = r => { const k = sourceOf(r); return k ? h('span', {class:'crm-source crm-source-' + k, title:'Source du prospect'}, SOURCES[k] || k) : ''; };
/* SMS ICOSNET : comptage identique au serveur (GSM 160/153, Unicode 70/67) et fenêtre de rédaction. */
const SMS_GSM='@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà',SMS_EXT='^{}\\[~]|€';
function smsCount(text){const chars=[...text];const gsm=chars.every(c=>SMS_GSM.includes(c)||SMS_EXT.includes(c));const n=gsm?chars.reduce((t,c)=>t+(SMS_EXT.includes(c)?2:1),0):chars.length;const [one,part]=gsm?[160,153]:[70,67];return {chars:n,segments:n===0?0:n<=one?1:Math.ceil(n/part),unicode:!gsm,limit:(n<=one?one:part*Math.max(1,Math.ceil(n/part)))};}
function smsDialog({title,intro,preview,send}){
 const text=h('textarea',{rows:6,maxlength:1000,'aria-label':'Texte du SMS',placeholder:'Votre message… Variables : {prenom}, {nom}, {commercial}'});
 const tpl=h('select',{'aria-label':'Modèle de message'},h('option',{value:''},'— Modèle de message —'),(me.sms?.templates||[]).map((t,i)=>h('option',{value:i},t.name)));
 const counter=h('small',{class:'muted crm-sms-counter','aria-live':'polite'}),msg=h('p',{class:'muted',role:'status'}),info=h('div',{class:'crm-sms-info'});
 const go=h('button',{class:'primary'},'Envoyer');
 const upd=()=>{const c=smsCount(text.value);counter.textContent=c.chars+' caractère'+(c.chars>1?'s':'')+' · '+c.segments+' SMS'+(c.unicode?' · arabe / accents spéciaux : 70 caractères par SMS':'')+(c.segments>5?' · trop long (5 SMS maximum)':'');go.disabled=!text.value.trim()||c.segments>5;};
 tpl.addEventListener('change',()=>{const t=me.sms?.templates?.[tpl.value];if(t){text.value=t.text;upd();text.focus();}});
 text.addEventListener('input',upd);upd();
 const close=()=>overlay.remove();
 go.addEventListener('click',async()=>{go.disabled=true;msg.className='muted';msg.textContent='Envoi en cours…';
  try{msg.textContent=await send(text.value.trim(),info);go.textContent='Fermer';go.disabled=false;go.onclick=close;}catch(e){msg.className='err';msg.textContent=e.message;go.disabled=false;}});
 const overlay=h('div',{class:'crm-dialog-bg'},h('section',{class:'crm-dialog crm-sms-dialog',role:'dialog','aria-modal':'true','aria-label':title},
  h('div',{class:'bar'},h('h2',{},title),h('button',{'aria-label':'Fermer',onclick:close},'×')),intro?h('p',{class:'muted'},intro):'',info,
  me.sms?.templates?.length?tpl:'',text,counter,msg,h('div',{class:'bar crm-sms-actions'},h('button',{onclick:close},'Annuler'),go)));
 overlay.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
 root.append(overlay);text.focus();if(preview)preview(info,go);
}
function clientSms(p){smsDialog({title:'SMS à '+([p.firstname,p.lastname].filter(Boolean).join(' ')||p.phone),intro:'Envoyé au '+p.phone+' avec l’expéditeur de l’entreprise. Le message est enregistré dans la chronologie du client.',
 send:async text=>{const r=await api('/prospects/'+p.id+'/sms',{method:'POST',body:{text}});return '✔ SMS envoyé ('+r.segments+' SMS facturé'+(r.segments>1?'s':'')+').';}});}
/** Relief 3D, toujours actif (clair et sombre selon le thème Nextcloud) ; remplace l'ancien effet verre. */
function setDepth() {
  root.classList.remove('crm-glass'); document.body.classList.remove('crm-glass-on');
  root.classList.add('crm-depth');
}
// Enregistrements d'appels : téléchargement réservé à l'administrateur (le serveur refuse aussi le fichier joint).
const recAudio = attrs => {
  const a = h('audio', attrs);
  if (typeof me === 'undefined' || me.role !== 'admin') { a.setAttribute('controlsList', 'nodownload'); a.addEventListener('contextmenu', e => e.preventDefault()); }
  return a;
};
// Transcription d'un appel (service Whisper) : chargée à l'ouverture ; « Commercial » / « Client » selon la piste et le sens de l'appel.
const recTranscript = id => {
  const path = '/yeastar/recordings/' + id + '/transcript';
  const body = h('div', {class:'crm-transcript-body', role:'status'}, h('p', {class:'muted'}, 'Chargement…'));
  const box = h('details', {class:'crm-transcript'}, h('summary', {}, 'Transcription'), body);
  const request = String(me.uid || '').toLowerCase() === 'admin.csm.nextcloud'
    ? h('button', {type:'button'}, 'Transcrire cet appel') : null;
  const wrapper = h('div', {}, request || '', box);
  let loaded = false, pending = false, timer, generation = 0;
  const refresh = async () => {
    const current = ++generation;
    clearTimeout(timer);
    loaded = true;
    try {
      const r = await api(path);
      if (current !== generation) return;
      const t = r.transcript;
      pending = ['queued', 'processing'].includes(r.state);
      if (request) {
        request.hidden = Boolean(t);
        request.disabled = pending;
        request.textContent = pending ? 'Transcription demandée' : r.state === 'failed' ? 'Réessayer la transcription' : 'Transcrire cet appel';
      }
      if (!t) {
        const messages = {
          queued:'En attente du service Whisper.', processing:'Transcription en cours…',
          failed:'La transcription a échoué. Réessayez ou vérifiez le terminal de Whisper.',
        };
        body.replaceChildren(h('p', {class:'muted'}, messages[r.state] || 'Pas encore de transcription pour cet appel.'));
        if (pending && box.open && wrapper.isConnected) timer = setTimeout(() => {
          if (box.open && wrapper.isConnected) refresh();
        }, 5000);
        return;
      }
      const who = ch => ch === null || ch === undefined ? '' : ((ch === 0) === (r.direction === 'inbound') ? 'Client' : 'Commercial');
      const time = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
      body.replaceChildren(...(t.segments.length ? t.segments.map(s => h('p', {}, h('small', {class:'muted'}, time(s.start) + ' '), who(s.ch) ? h('strong', {}, who(s.ch) + ' : ') : '', s.text))
        : [h('p', {}, t.text)]), h('p', {class:'muted'}, 'Transcription automatique (' + (t.model || 'Whisper') + '), à vérifier à l’écoute.'));
    } catch (e) {
      if (current !== generation) return;
      loaded = false;
      if (request) request.disabled = false;
      body.replaceChildren(h('p', {class:'err'}, e.message));
    }
  };
  box.addEventListener('toggle', () => {
    if (!box.open) { clearTimeout(timer); return; }
    if (!loaded || pending) refresh();
  });
  if (request) request.addEventListener('click', async () => {
    request.disabled = true;
    ++generation;
    clearTimeout(timer);
    try {
      await api(path, {method:'POST'});
      box.open = true;
      await refresh();
    } catch (e) {
      loaded = true;
      box.open = true;
      request.disabled = false;
      body.replaceChildren(h('p', {class:'err'}, e.message));
    }
  });
  return wrapper;
};
/** Compteurs demandés par plusieurs parties de l'écran : une seule requête, reprise pendant 3 s ou jusqu'à la prochaine écriture. */
const sharedGets = new Map();
function apiShared(path) {
  const hit = sharedGets.get(path);
  if (hit && Date.now() - hit.at < 3000) return hit.promise;
  const entry = {at: Date.now(), promise: api(path)};
  sharedGets.set(path, entry);
  entry.promise.catch(() => { if (sharedGets.get(path) === entry) sharedGets.delete(path); });
  return entry.promise;
}
/** Superviseur limité à certaines équipes : ses chiffres ne sont pas ceux de toute l’entreprise. */
const scopeNote = () => me.scope_teams ? h('small', {class:'muted'}, ' · Mes équipes seulement') : '';
async function api(path, opt = {}) {
  const o = {method: opt.method || 'GET', headers: {requesttoken: tok(), Accept: 'application/json'}};
  if (opt.body instanceof FormData) o.body = opt.body;
  else if (opt.body) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(opt.body); }
  let r;
  try { r = await fetch(API + path, o); } catch (e) { const x = new Error('Connexion indisponible'); x.offline = true; throw x; }
  if (o.method !== 'GET' || /^\/wa\/\d+/.test(path)) sharedGets.clear(); // ouvrir une conversation la marque lue
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || ('Erreur ' + r.status));
  return j;
}
// ---- file d'attente hors ligne (enregistrement d'appels différé) ----
const QK = 'callcrm_queue';
const qGet = () => { try { return JSON.parse(localStorage.getItem(QK) || '[]'); } catch (e) { return []; } };
const qSet = a => { try { localStorage.setItem(QK, JSON.stringify(a)); } catch (e) {} };
let flushing = false, lastFlushMsg = '';
const banner = h('div', {style:'position:fixed;left:0;right:0;bottom:0;z-index:9999;padding:8px 12px;text-align:center;font-size:14px;display:none;color:#fff'});
function paintBanner() {
  const n = qGet().length, off = !navigator.onLine;
  banner.style.display = (n || off || lastFlushMsg) ? '' : 'none';
  banner.style.background = off ? '#c0392b' : n ? '#e9a100' : '#2e9e55';
  if (!off && !n) banner.style.color = '#fff'; else banner.style.color = off ? '#fff' : '#000';
  banner.textContent = (off ? 'Hors ligne' : '') + (off && n ? ' — ' : '') + (n ? n + ' appel(s) en attente d’envoi' + (off ? '' : ' …') : '') + (!off && !n ? lastFlushMsg : '');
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
  lastFlushMsg = (sent ? sent + ' appel(s) envoyé(s). ' : '') + (dropped ? dropped + ' refusé(s) par le serveur (fiche supprimée, droits, ou aucun appel trouvé : classement impossible sans appel).' : '');
  paintBanner();
  if (lastFlushMsg) setTimeout(() => { lastFlushMsg = ''; paintBanner(); }, 8000);
}
window.addEventListener('online', flushQueue); window.addEventListener('offline', paintBanner);
setInterval(flushQueue, 30000);
let sortBy = {k:'', d:'desc'};
const sel = new Set();
let pageSize = 10; try { const v = localStorage.getItem('callcrm_ps2'); if (v !== null && [0, 5, 10, 20].includes(Number(v))) pageSize = Number(v); } catch (e) {}
let me, tab = 'nouveaux', filt = {q:'', status:'', assigned:'', own:'mine'}, snooze = {}, popup = false;
/** Dernière liste affichée : permet « dossier précédent / suivant » depuis la fiche. */
let ficheList = {ids:[], offset:0, total:0};
/** Raccourcis 1…9 de la fiche ouverte (résultat d'appel). */
let ficheKeys = null;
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
/** Appel en cours de traitement : fiche sur laquelle le commercial a lancé un appel, jusqu’à l’enregistrement du résultat (20 min au plus). */
let callBusy = {pid:null, until:0};
try { snooze = JSON.parse(localStorage.getItem('callcrm_snooze') || '{}'); } catch (e) {}
const saveSnooze = () => { try { localStorage.setItem('callcrm_snooze', JSON.stringify(snooze)); } catch (e) {} };
const playRec = async (id, holder) => {
  holder.textContent = 'Chargement…';
  try {
    const r = await fetch(API + '/recordings/' + id, {headers:{requesttoken: tok()}});
    if (!r.ok) throw new Error('Erreur ' + r.status);
    const a = recAudio({controls:true, autoplay:true, style:'width:100%'});
    a.src = URL.createObjectURL(await r.blob());
    holder.replaceChildren(a);
  } catch (e) { holder.textContent = e.message; }
};
const recRow = c => { const slot = h('div'); return h('div', {class:'card'}, '🎧 ', fmt(Number(c.recorded_at)), ' — ', c.user_name || c.user_id, c.phone ? ' — ' + c.phone : '',
  c.title && !c.prospect_id ? h('div', {class:'muted'}, c.title) : '', slot, h('button', {style:'margin-top:4px', onclick: () => playRec(c.id, slot)}, '▶ Écouter')); };
const fval = (p, f) => f.builtin ? (p[f.key] || '') : ((p.extra || {})[f.key] || '');
const collect = box => { const b = {}; box.querySelectorAll('[data-k]').forEach(e => {
  b[e.dataset.k] = e.dataset.multi ? Array.from(e.querySelectorAll('input:checked')).map(c => c.value).join(' | ') : e.value; }); return b; };
function fieldEl(f, val, disabled) {
  const st = 'width:100%;box-sizing:border-box', a = {'data-k': f.key, disabled, style: st};
  if (f.type === 'textarea') return h('textarea', {...a, rows: 3}, val);
  if (f.type === 'select') return h('select', a, h('option', {value:''}, '—'), (f.options || []).map(x => h('option', {value:x, selected: val === x}, x)));
  if (f.type === 'yesno') return h('select', a, h('option', {value:''}, '—'), ['Oui', 'Non'].map(x => h('option', {value:x, selected: val === x}, x)));
  if (f.type === 'multiselect') { const cur = String(val).split('|').map(x => x.trim());
    return h('div', {'data-k': f.key, 'data-multi': 1, style:'display:flex;flex-wrap:wrap;gap:4px 14px;padding:4px 0'},
      (f.options || []).map(x => h('label', {style:'display:flex;align-items:center;gap:4px'}, h('input', {type:'checkbox', value:x, checked: cur.includes(x), disabled}), x))); }
  return h('input', {...a, type: f.type === 'tel' || f.type === 'whatsapp' ? 'tel' : f.type === 'date' ? 'date' : f.type === 'email' ? 'email' : 'text', inputmode: f.type === 'number' ? 'decimal' : f.type === 'whatsapp' ? 'tel' : undefined,
    placeholder: f.type === 'whatsapp' ? '0550 12 34 56 ou +33 6 12 34 56 78' : a.placeholder, value: val});
}
function fieldsGrid(p, disabled, compact=false) {
  const vis = (me.fields || []).filter(f => !f.hidden);
  const foreignWhatsApp = p.source === 'whatsapp' && vis.some(f =>
    f.type === 'whatsapp' && /^\+(?!213)[1-9]\d{7,14}$/.test(fval(p, f)));
  const comment = compact ? vis.find(f=>f.key==='remarque') : null;
  const fields = comment ? vis.filter(f=>f!==comment) : vis;
  if(comment)fields.splice(10,0,comment);
  return h('div', {class:compact?'g2 crm-client-edit-grid':'g2'}, fields.map(f => {
    const wide = compact ? f.key==='remarque' : ['textarea','multiselect'].includes(f.type) || f.key==='lastname';
    return h('label', {class:wide?'full':'','data-field':compact?f.key:null,style:compact?null:'display:block;margin:5px 0'},
      h('span', {class:'muted'}, f.label + (f.required && !(f.key==='phone' && foreignWhatsApp) ? ' *' : '')), fieldEl(f, fval(p, f), disabled));
  }));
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
 const title={call:'Appel',note:'Note',edit:'Fiche modifiée',share:'Accès accordé après un appel entrant',sim:'Simulation enregistrée',assign:'Affectation modifiée',appointment:'Rendez-vous',documents:'Documents client',sms:'SMS envoyé',whatsapp:'WhatsApp',product:'Produit ajouté',product_archived:'Ancien produit ajouté',archive:'Archivage du dossier'};
 const render=e=>{const b=e.body||{};let body;
  if(e.kind==='call')body=[h('strong',{},ST[b.result]||b.result),b.reason?h('p',{},'Motif : '+b.reason):'',b.note?h('p',{},b.note):'',b.callback_at?h('small',{},'Rappel : '+fmt(b.callback_at)):'',e.recording?h('div',{class:'crm-event-audio'},recAudio({controls:true,preload:'none',src:API+'/yeastar/recordings/'+e.recording.id+'/audio','aria-label':'Écouter l’appel'}),h('small',{class:'muted'},'Enregistrement · '+e.recording.talk+' s de conversation')):''];
  else if(e.kind==='assign')body=[b.creation?'Attribuée à la création ('+({import:'import',manuel:'saisie manuelle',appel:'appel entrant',whatsapp:'WhatsApp'}[b.creation]||b.creation)+') : '+b.to:b.from+' → '+b.to];
  else if(e.kind==='sim')body=[h('strong',{},Math.round(b.total||0).toLocaleString('fr-FR')+' DA'),h('p',{},[b.in?.model,b.in?.w&&b.in?.l?b.in.w+' × '+b.in.l+' m':''].filter(Boolean).join(' · '))];
  else if(e.kind==='product')body=[h('strong',{},b.designation||b.reference||'Produit'),productDetails(b),h('p',{},productPayments(b))];
  else if(e.kind==='product_archived')body=[h('strong',{},b.designation||b.reference||'Produit'),b.designation&&b.reference?h('small',{},b.reference):'',productDetails(b),h('p',{class:'muted'},'Retiré de la fiche lors du vidage du catalogue.')];
  else if(e.kind==='appointment')body=[h('strong',{},b.title),h('p',{},fmt(b.starts_at)+' · '+({open:'Prévu',done:'Terminé',cancelled:'Annulé'}[b.state]||'')),b.notes||''];
  else if(e.kind==='documents')body=[b.action==='received'?'Le client a terminé l’envoi : '+b.count+' document(s)'+(b.folder?' · '+b.folder:''):b.action==='started'?'Le client a commencé à envoyer ses documents (livrés au fur et à mesure)':'Lien envoyé au client : '+b.count+' document(s) demandé(s)'+(b.expires_at?', valable jusqu’au '+fmt(b.expires_at):'')];
  else if(e.kind==='sms')body=[h('p',{class:'crm-sms-text'},b.text||''),h('small',{class:b.ok?'muted':'err'},(b.ok?'Envoyé':'Échec : '+(b.error||'refusé'))+(b.segments?' · '+b.segments+' SMS':'')+(b.batch?' · envoi groupé':''))];
  else if(e.kind==='whatsapp')body=[h('strong',{},b.direction==='in'?'⬅ Message reçu':'➡ Message envoyé'),b.text?h('p',{class:'crm-sms-text'},b.text):'',b.type!=='text'?h('small',{class:'muted'},'Pièce jointe'+(b.file?' : '+b.file:'')+' ('+b.type+')'):'',h('p',{},h('a',{href:'#wa='+b.conv_id},'Ouvrir la conversation'))];
  else if(e.kind==='archive')body=[b.archived?'Fiche archivée':'Fiche réactivée'];
  else if(e.kind==='share')body=[b.call_id ? 'Appel Yeastar '+b.call_id : ''];
  else if(e.kind==='edit')body=Object.entries(b.changes||{}).map(([key,v])=>{const say=x=>x==null||x===''?'—':key==='status'?ST[x]||x:key==='callback_at'?fmt(Number(x)):x;
    return h('p',{},h('strong',{},(me.fields||[]).find(f=>f.key===key)?.label||({status:'Statut',callback_at:'Rappel'})[key]||key),' · '+say(v.from)+' → '+say(v.to));});
  else body=[b.note||'Commentaire effacé', b.from!=null ? h('small',{},'Avant : '+b.from) : ''];
  return h('article',{class:'crm-event','data-kind':e.kind},h('div',{class:'bar'},h('strong',{},title[e.kind]||'Événement'),h('small',{},fmt(e.created_at))),h('div',{class:'crm-event-body'},body),h('small',{},e.author));
 };
 async function load(append=false){const request=++sequence;more.disabled=true;message.textContent='Chargement…';
  try{const r=await api('/prospects/'+pid+'/timeline?'+new URLSearchParams({kind,cursor:append?cursor:''}));if(request!==sequence)return;if(!box.isConnected)return;
   if(!append)items.replaceChildren();items.append(...r.rows.map(render));cursor=r.cursor;more.hidden=!r.has_more;message.textContent=items.children.length?'':'Aucun événement pour ce filtre.';
  }catch(e){if(request===sequence)message.textContent=e.message;}finally{if(request===sequence)more.disabled=false;}}
 const filters=h('div',{class:'bar crm-timeline-filters'},[['all','Tout'],['call','Appels'],['note','Notes'],['edit','Modifications'],['share','Accès partagés'],['sim','Simulations'],['assign','Affectations'],['appointment','Rendez-vous'],['product_history','Produits'],['whatsapp','WhatsApp'],...(me.sms?.enabled?[['sms','SMS']]:[])].map(([key,label])=>h('button',{class:key==='all'?'on':'',onclick:e=>{kind=key;filters.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b===e.currentTarget));load();}},label)));
 box.addEventListener('crm-product-added',()=>{if(box.open&&(kind==='all'||kind==='product_history'))load();});
 const noteForm = me.can.call ? h('form',{class:'bar crm-shared-note'},h('textarea',{rows:2,maxlength:4000,required:true,'aria-label':'Note au dossier',placeholder:'Note au dossier'}),h('button',{class:'primary',type:'submit'},'Ajouter une note'),h('span',{role:'status'})) : null;
 if(noteForm) noteForm.onsubmit=async e=>{
  e.preventDefault();
  const input=noteForm.querySelector('textarea'),button=noteForm.querySelector('button'),feedback=noteForm.querySelector('[role=status]');
  button.disabled=true;
  try {
   const inputNote=input.value.trim();
   await api('/prospects/'+pid+'/notes',{method:'POST',body:{note:inputNote}});
   input.value='';feedback.textContent='Note ajoutée.';
   box.dispatchEvent(new CustomEvent('crm-note-added',{detail:inputNote}));
   if(kind==='all'||kind==='note') await load();
  } catch(error){feedback.textContent=error.message;}
  finally{button.disabled=false;}
 };
 box.append(h('summary',{},'Chronologie du client'));
 if(noteForm)box.append(noteForm);
 box.append(filters,message,items,more);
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
function clientNextAppointment(pid){
 const content=h('div'),canEdit=me.can.assign||me.can.call;
 const load=async()=>{
  try{
   const {rows}=await api('/prospects/'+pid+'/appointments');
   const upcoming=rows.find(row=>Number(row.starts_at)>=Date.now()/1000);
   content.replaceChildren(upcoming?h('div',{class:'bar'},h('strong',{},upcoming.title),
     h('span',{},fmt(Number(upcoming.starts_at))),
     canEdit?h('button',{type:'button',onclick:()=>appointmentEditor(pid,upcoming,load)},'Modifier'):''):
     h('p',{class:'muted'},'Aucun rendez-vous à venir.'));
  }catch(error){content.textContent=error.message;}
 };
 load();
 return h('section',{class:'card'},h('h3',{},'Prochain rendez-vous'),content,
  canEdit?h('button',{type:'button',onclick:()=>appointmentEditor(pid,null,load)},'Créer un rendez-vous'):'');
}
function clientWorkspace(p,info,form,getResult,saveCall,openEditor){
 let baseline=JSON.stringify(collect(info));const saved=e=>{baseline=JSON.stringify(e.detail||collect(info));};
 watchEdits('client','Informations du client modifiées',()=>info.isConnected&&JSON.stringify(collect(info))!==baseline);
 const dossierNote=root.querySelector('.crm-shared-note textarea');
 if(dossierNote)watchEdits('dossier-note','Note au dossier non enregistrée',()=>dossierNote.isConnected&&!!dossierNote.value.trim());
 watchEdits('call','Résultat d’appel non enregistré',()=>form.isConnected&&!!getResult());
 info.addEventListener('crm-saved',saved);
 const footer=h('div',{class:'crm-client-footer'},p.phone&&me.can.call?h('a',{class:'footer-call',href:'tel:'+p.phone,'data-pid':p.id},'☎ Appeler'):'',waCanContact(p)?h('button',{type:'button',class:'footer-wa',onclick:()=>openCrmWhatsApp(p)},'WhatsApp'):'',p.phone&&me.sms?.enabled?h('button',{class:'footer-sms',onclick:()=>clientSms(p)},'✉ SMS'):'',me.can.call?h('button',{class:'footer-guide',onclick:()=>outboundGuide(p)},'📋 Guide'):'',me.can.call?h('button',{class:'primary',onclick:()=>{if(getResult())saveCall();else openEditor();}},'Enregistrer'):'');root.querySelector('.crm-page')?.append(footer);
}
function prioritiesPage() {
 const kinds={callback:'Rappels en retard',whatsapp:'Relais WhatsApp',idle:'Dossiers à relancer'};
 const descriptions={callback:'Rappel en retard',whatsapp:'WhatsApp · relais du bot',idle:'Dossier à relancer'};
 const result=h('div',{class:'card',role:'status'},'Chargement…');
 show(h('h2',{},'À traiter maintenant'),h('p',{class:'muted'},'Tes rappels, demandes WhatsApp et dossiers à relancer.'),result);
 let filter='',page=0;
 const pageSize=10;
 api('/priorities').then(({rows})=>{
  rows.sort((a,b)=>(Object.keys(kinds).indexOf(a.kind)-Object.keys(kinds).indexOf(b.kind))||a.since-b.since);
  const counts=Object.fromEntries(Object.keys(kinds).map(key=>[key,rows.filter(row=>row.kind===key).length]));
  const render=()=>{
   const filtered=filter?rows.filter(row=>row.kind===filter):rows;
   const part=filtered.slice(page*pageSize,(page+1)*pageSize);
   result.replaceChildren(priorityCards([['Total à traiter',rows.length],...Object.entries(kinds).map(([key,label])=>[label,counts[key]])]),
     h('h3',{},'Mes priorités'),
     h('div',{class:'bar'},[['','Tout'],...Object.entries(kinds)].map(([key,label])=>h('button',{type:'button',
       class:filter===key?'primary':'','aria-pressed':String(filter===key),onclick:()=>{filter=key;page=0;render();}},
       label+' · '+(key?counts[key]:rows.length)))),
     part.length?priorityTable(['Client','Motif','En attente depuis','Action'],part.map(row=>[
       row.name,descriptions[row.kind],row.since?agoTxt(row.since):'—',h('div',{class:'bar'},
        row.kind==='whatsapp'?h('button',{type:'button',onclick:()=>waConv(row.conv_id,prioritiesPage)},'Ouvrir WhatsApp'):'',
        row.prospect_id?h('button',{type:'button',onclick:()=>detail(row.prospect_id)},'Ouvrir la fiche'):'')])):h('p',{class:'muted'},'Aucune priorité pour ce filtre.'),
     h('div',{class:'bar'},page>0?h('button',{onclick:()=>{page--;render();}},'Précédent'):'',
       filtered.length>(page+1)*pageSize?h('button',{onclick:()=>{page++;render();}},'Suivant'):''));
  };
  render();
 }).catch(error=>{result.textContent=error.message;});
}

function priorityCards(values) {
 // 3e valeur facultative : action au clic (chiffre cliquable pour voir le détail).
 return h('div',{class:'team-kpis'},values.map(([label,value,click])=>h(click?'button':'div',click?{type:'button',class:'team-kpi crm-drill',onclick:click,title:'Voir le détail'}:{class:'team-kpi'},h('strong',{},String(value)),h('span',{},label))));
}
function priorityTable(headers,rows) {
 return h('div',{class:'crm-table-wrap crm-noenhance'},h('table',{class:'t'},
  h('thead',{},h('tr',{},headers.map(label=>h('th',{scope:'col'},label)))),
  h('tbody',{},rows.map(row=>h('tr',{},row.map(value=>h('td',{},value)))))));
}

function gsheetMonitorPage() {
 let source='default', sequence=0;
 const status=h('p',{role:'status',class:'muted'}), content=h('div');
 show(h('h2',{},'Suivi de l’import Google Sheets'),status,content);
 const load=async()=>{
  const request=++sequence;
  try{
   const data=await api('/gsheet/monitor?'+new URLSearchParams({source}));
   if(request!==sequence)return;
   const picker=h('select',{'aria-label':'Source Google Sheets',onchange:event=>{source=event.target.value;load();}},
     data.sources.map(item=>h('option',{value:item.id,selected:item.id===source},item.label)));
   const latest=data.history[0], success=data.last_success;
   const run=h('button',{type:'button',class:'primary',disabled:!data.enabled,onclick:async()=>{
    run.disabled=true;
    try{await api('/gsheet/run',{method:'POST',body:{source:data.source}});status.textContent='Import terminé.';}
    catch(error){status.textContent=error.message;}
    await load();
   }},'Lancer un import');
   content.replaceChildren(h('section',{class:'card'},h('div',{class:'bar'},h('h3',{},'Synchronisation'),picker,data.can_run?run:''),
     h('p',{},data.enabled?'Intervalle automatique · '+data.interval_minutes+' min':'Import automatique désactivé.'),
     h('p',{},'Dernière réussite : '+(success?fmt(success.at):'aucune enregistrée')),
     latest&&!latest.success?h('p',{class:'err'},'Le dernier import a échoué.'): ''),
    success?priorityCards([['Lignes traitées',success.imported+success.duplicates+success.invalid],['Fiches créées',success.imported],
     ['Doublons ignorés',success.duplicates],['Lignes à corriger',success.invalid]]):'',
    h('section',{class:'card'},h('h3',{},'Lignes à corriger · dernier import réussi'),
     success?.issues?.length?priorityTable(['Ligne de la feuille','Motif'],success.issues.map(issue=>[issue.line,issue.reason])):h('p',{class:'muted'},'Aucune ligne à corriger enregistrée.'),
     success?.invalid>20?h('p',{class:'muted'},'Les 20 premières lignes à corriger sont affichées.'): '',
     success?.invalid?h('p',{class:'muted'},'Après correction dans Google Sheets, le super administrateur peut relancer une lecture en réglant la date de départ avant les lignes corrigées.'): ''),
    h('section',{class:'card'},h('h3',{},'Imports par jour · toutes les sources'),
     h('div',{class:'crm-table-wrap'},h('table',{class:'t'},
      h('thead',{},h('tr',{},['Jour',...data.sources.map(item=>item.label),'Total'].map(label=>h('th',{scope:'col'},label)))),
      h('tbody',{},(data.daily||[]).map(d=>h('tr',{},
       h('td',{'data-sort':d.day},new Date(d.day+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'short',day:'2-digit',month:'2-digit'})),
       data.sources.map(item=>h('td',{class:'crm-num','data-sort':String(d.sources[item.id]??0)},String(d.sources[item.id]??0))),
       h('td',{class:'crm-num','data-sort':String(d.total)},h('strong',{},String(d.total)))))))),
     h('p',{class:'muted'},'Fiches créées dans le Call CRM, par jour de réponse au formulaire. Les doublons (numéro déjà connu) et les numéros invalides ne sont pas comptés.')),
    h('section',{class:'card'},h('h3',{},'Historique des imports'), data.history.length?
     priorityTable(['Heure','Résultat','Créées','Doublons','À corriger'],data.history.map(r=>[
       fmt(r.at),r.success?(r.invalid?'Terminé avec remarques':'Terminé'):'Échec',r.imported??'—',r.duplicates??'—',r.invalid??'—'])):
     h('p',{class:'muted'},'L’historique se remplira au prochain import.')));
  }catch(error){if(request===sequence)status.textContent=error.message;}
 };
 load();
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

/** À relancer : filtres (type, jours, commercial, groupe, produit, changement de commercial, recherche) et tableau triable. */
function neglectedView(){
 const all=me.can&&me.can.all,state={sort:'days',dir:'desc',offset:0};
 const type=h('select',{'aria-label':'Type de relance'},h('option',{value:'idle'},'Sans appel récent'),h('option',{value:'callback'},'Rappels dépassés'),h('option',{value:'estimate'},'Estimation sans suivi'));
 const days=h('input',{type:'number',min:1,max:365,value:7,inputmode:'numeric','aria-label':'Nombre de jours sans suivi'});
 const dayControl=h('label',{class:'crm-filter'},'Depuis plus de ',days,' jours');
 const status=h('select',{'aria-label':'Statut du dossier'},h('option',{value:''},'Tous les statuts'),
  Object.entries(ST).map(([key,label])=>h('option',{value:key},label)));
 const assigned=h('select',{'aria-label':'Commercial actuel'},h('option',{value:''},'Tous les commerciaux'),(me.commerciaux||[]).map(u=>h('option',{value:u.uid},u.name)));
 const team=h('select',{'aria-label':'Groupe de commerciaux'},h('option',{value:''},'Tous les groupes'),(me.groups||[]).map(g=>h('option',{value:g.id},g.name)));
 const product=h('select',{'aria-label':'Produit demandé'},h('option',{value:''},'Tous les produits'),((me.options&&me.options.c2)||[]).map(c=>h('option',{value:c},c)));
 const source=h('select',{'aria-label':'Source du prospect'},h('option',{value:''},'Toutes les sources'),Object.entries(SOURCES).map(([k,l])=>h('option',{value:k},l)));
 const changed=h('select',{'aria-label':'Changement de commercial'},h('option',{value:''},'Avec ou sans changement de commercial'),h('option',{value:'yes'},'Commercial changé depuis le dernier appel'),h('option',{value:'no'},'Même commercial qu’au dernier appel'));
 const q=h('input',{type:'search',placeholder:'Nom ou téléphone…','aria-label':'Rechercher un client',autocomplete:'off'});
 const reset=h('button',{type:'button',onclick:()=>{type.value='idle';days.value=7;assigned.value='';team.value='';product.value='';source.value='';status.value='';changed.value='';q.value='';dayControl.hidden=false;load();}},'Réinitialiser');
 const out=h('p',{class:'muted','aria-live':'polite'}),wrap=h('div',{class:'crm-table-wrap'}),more=h('button',{type:'button',onclick:()=>load(true)},'Afficher les suivants');let rows=[],seq=0;
 const COLS=[['name','Client'],['source','Source'],['product','Produit demandé'],['status','Statut'],['last_call','Dernier appel'],['days','Jours sans suivi'],['caller','Dernier commercial ayant appelé'],['owner','Commercial actuel'],['changed','Changement']];
 const change=key=>{if(state.sort===key)state.dir=state.dir==='asc'?'desc':'asc';else{state.sort=key;state.dir=['days','changed'].includes(key)?'desc':'asc';}load();};
 function render(){
  const head=h('thead',{},h('tr',{},COLS.map(([k,l])=>sortableHeading(l,k,state.sort,state.dir,change)),h('th',{scope:'col'},'Actions')));
  const body=h('tbody',{},rows.map(p=>h('tr',{class:p.changed?'crm-changed':''},
   h('td',{},h('button',{type:'button',class:'crm-link',onclick:()=>detail(p.id)},nm(p)||'Sans nom'),p.c5?h('div',{class:'muted'},p.c5):''),
   h('td',{},p.source?h('span',{class:'crm-source crm-source-'+p.source},SOURCES[p.source]||p.source):h('span',{class:'muted'},'—')),
   h('td',{},p.c2||h('span',{class:'muted'},'—')),
   h('td',{},badge(p.status)),
   h('td',{class:'crm-num'},p.last_call_at?fmt(p.last_call_at):h('span',{class:'muted'},'Jamais appelé'),p.last_result?h('div',{class:'muted'},ST[p.last_result]||p.last_result):''),
   h('td',{class:'crm-num'},p.days_idle==null?'—':String(p.days_idle)),
   h('td',{},p.last_caller_name||h('span',{class:'muted'},'—')),
   h('td',{},p.owner),
   h('td',{},p.changed?h('span',{class:'crm-flag',title:'Le dernier appel a été passé par '+p.last_caller_name+', le dossier est maintenant suivi par '+p.owner},'Changé'):h('span',{class:'muted'},p.last_caller?'Non':'—')),
   h('td',{},h('div',{class:'bar'},h('button',{type:'button',onclick:()=>detail(p.id)},'Ouvrir la fiche'),p.phone&&me.can.call?h('a',{href:'tel:'+p.phone,class:'crm-agenda-call','aria-label':'Appeler '+nm(p)},'☎ '+p.phone):'')))));
  wrap.replaceChildren(rows.length?h('table',{class:'t crm-neglected-table'},head,body):'');
 }
 async function load(append=false){
  const n=++seq;if(!append)state.offset=0;more.disabled=true;out.textContent='Recherche…';
  const uids=team.value?((me.teams||{})[team.value]||['-']):[];
  const params={type:type.value,days:days.value,offset:state.offset,sort:state.sort,dir:state.dir,q:q.value.trim(),product:product.value,source:source.value,status:status.value,changed:changed.value};
  if(all){params.assigned=assigned.value;if(uids.length)params.uids=uids.join('|');}
  try{const r=await api('/neglected?'+new URLSearchParams(params));if(n!==seq)return;
   rows=append?rows.concat(r.rows):r.rows;state.offset=r.next_offset;render();more.hidden=!r.has_more;
   out.textContent=r.total?r.total+' dossier'+(r.total>1?'s':'')+' à relancer'+(r.truncated?' (5 000 premiers dossiers seulement : affinez les filtres)':''):'Aucun prospect correspondant.';
  }catch(e){if(n===seq)out.textContent=e.message;}finally{if(n===seq)more.disabled=false;}
 }
 let timer;const later=()=>{clearTimeout(timer);timer=setTimeout(()=>load(),300);};
 q.addEventListener('input',later);days.addEventListener('input',later);
 [assigned,team,product,source,status,changed].forEach(el=>el.addEventListener('change',()=>load()));
 type.addEventListener('change',()=>{dayControl.hidden=type.value==='callback';load();});
 const filters=h('div',{class:'bar crm-filters crm-neglected-filters'},type,dayControl,all?assigned:'',all?team:'',product,source,status,changed,q,reset);
 show(h('h2',{},'Prospects à relancer'),h('p',{class:'muted'},'Repérez les dossiers sans suivi, voyez qui les a appelés en dernier et qui les suit aujourd’hui, puis appelez ou ouvrez la fiche.'),h('div',{},filters,out,wrap,more));load();
}

function discovery(mode='search',initial=''){
 if(mode!=='search')return neglectedView();
 const q=h('input',{type:'search',placeholder:'Nom, téléphone, commentaire ou commercial…',value:initial,'aria-label':'Recherche globale'}),days=h('input',{type:'number',min:1,max:365,value:7,'aria-label':'Jours sans suivi'}),type=h('select',{'aria-label':'Type de relance'},h('option',{value:'idle'},'Sans appel récent'),h('option',{value:'callback'},'Rappels dépassés'),h('option',{value:'estimate'},'Estimation sans suivi'));
 const dayControl=h('label',{},'Depuis plus de ',days,' jours');
 const rows=h('div'),out=h('p',{class:'muted'}),box=h('div'),more=h('button',{onclick:()=>load(true)},'Afficher les suivants');let offset=0,seq=0;
 async function load(append=false){const n=++seq;if(!append)offset=0;more.disabled=true;out.textContent='Recherche…';try{const r=await api((mode==='search'?'/search?':'/neglected?')+new URLSearchParams({q:q.value,type:type.value,days:days.value,offset}));if(n!==seq||!box.isConnected)return;if(!append)rows.replaceChildren();rows.append(...r.rows.map(p=>h('div',{class:'card'},h('h3',{},nm(p)),badge(p.status),h('p',{class:'muted'},me.role==='commercial'&&p.assigned_to&&p.assigned_to!==me.uid?'👥 Dossier de '+p.owner:p.owner),p.last_call_at?h('p',{},'Dernier appel : '+fmt(p.last_call_at)):'',h('div',{class:'bar'},h('button',{onclick:()=>detail(p.id)},'Ouvrir la fiche'),p.phone&&me.can.call?h('a',{href:'tel:'+p.phone,class:'crm-agenda-call'},'☎ Appeler '+p.phone):''))));offset=r.next_offset;more.hidden=!r.has_more;out.textContent=r.rows.length?'':mode==='search'&&q.value.trim().length<2?'Saisissez au moins 2 caractères.':'Aucun prospect correspondant.';}catch(e){out.textContent=e.message;}finally{more.disabled=false;}}
 let timer;q.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(()=>load(),300);});type.addEventListener('change',()=>{dayControl.hidden=type.value==='callback';load();});days.addEventListener('change',()=>load());box.append(h('div',{class:'bar'},mode==='search'?q:type,mode==='search'?'':dayControl),out,rows,more);
 show(h('h2',{},mode==='search'?'Recherche globale':'Prospects à relancer'),h('p',{class:'muted'},mode==='search'?'Recherche dans les dossiers auxquels vous avez accès.':'Repérez les dossiers sans suivi, puis appelez ou ouvrez la fiche pour les réattribuer.'),box);q.focus();load();
}

function documentsCard(pid=null){
 const box=h('div',{class:'card crm-documents'}),rows=h('div'),msg=h('p',{class:'muted',role:'status'});let offset=0,sequence=0;
 const zip=pid===null?null:h('a',{class:'crm-agenda-call crm-documents-zip',href:API+'/prospects/'+pid+'/documents/zip',
  target:'_blank',rel:'noopener noreferrer',hidden:true},'Télécharger toutes les pièces (ZIP)');
 const more=h('button',{onclick:()=>load(true)},'Afficher les suivantes');
 const render=d=>{
  const actions=h('div',{class:'bar'});
  const originalPreview=d.has_original&&['application/pdf','image/jpeg','image/png','image/gif','image/webp'].includes(d.mime);
  if(originalPreview||d.has_pdf){
   actions.append(h('a',{class:'crm-agenda-call',
    href:API+'/documents/'+d.id+'/download?preview=1'+(originalPreview?'':'&format=pdf'),
    target:'_blank',rel:'noopener noreferrer','aria-label':'Aperçu de '+d.name+' (nouvel onglet)'},'Aperçu'));
  }
  if(d.has_original)actions.append(h('a',{class:'crm-agenda-call',href:API+'/documents/'+d.id+'/download',target:'_blank',rel:'noopener noreferrer'},'Télécharger l’original'));if(d.has_pdf)actions.append(h('a',{class:'crm-agenda-call',href:API+'/documents/'+d.id+'/download?format=pdf',target:'_blank',rel:'noopener noreferrer'},'PDF'));
  if(d.state==='failed'&&(me.can.call||me.can.assign))actions.append(h('button',{onclick:async()=>{try{await api('/documents/'+d.id+'/retry',{method:'POST'});load();}catch(e){msg.textContent=e.message;}}},'Réessayer la conversion'));
  const article=h('article',{class:'crm-event-body'},h('strong',{},d.name),h('p',{class:'muted'},({email:'E-mail',whatsapp:'WhatsApp',manual:'Ajout manuel'}[d.source]||d.source)+' · '+fmt(d.created_at)+' · '+Math.ceil(Number(d.size)/1024)+' Ko'),h('p',{},({queued:'Conversion PDF en attente',waiting_original:'Récupération du fichier en attente',processing:'Conversion en cours',ready:'PDF disponible',original:'Original conservé · format sans conversion PDF',failed:'Traitement à vérifier'}[d.state]||d.state)),d.error?h('p',{class:'err'},d.error):'',d.sender?h('small',{},'Expéditeur : '+(d.source==='manual'?((me.commerciaux||[]).find(u=>u.uid===d.sender)?.name||'Utilisateur CRM'):d.sender)):'',d.subject?h('p',{class:'muted'},d.subject):'',actions);
  if(pid===null){const search=h('input',{type:'search',placeholder:'Rechercher le client…','aria-label':'Rechercher le client destinataire'}),select=h('select',{'aria-label':'Client destinataire'},h('option',{value:''},'— Choisir un client —'));let seq=0,timer;
   search.addEventListener('input',()=>{clearTimeout(timer);const request=++seq;select.replaceChildren(h('option',{value:''},'— Choisir un client —'));timer=setTimeout(async()=>{try{const r=await api('/search?'+new URLSearchParams({q:search.value}));if(request!==seq)return;select.append(...r.rows.map(p=>h('option',{value:p.id},nm(p)+(p.phone?' · '+p.phone:''))));}catch(e){msg.textContent=e.message;}},300);});
   article.append(h('div',{class:'bar'},search,select,h('button',{onclick:async()=>{if(!select.value){msg.textContent='Choisissez le client destinataire.';return;}try{await api('/documents/'+d.id+'/attach',{method:'POST',body:{prospect_id:Number(select.value)}});load();}catch(e){msg.textContent=e.message;}}},'Rattacher à ce client'),
    h('button',{class:'crm-danger-link',onclick:async()=>{if(!confirm('Supprimer définitivement cette pièce ?\n'+d.name))return;try{await api('/documents/'+d.id+'/delete',{method:'POST'});article.remove();}catch(e){msg.textContent=e.message;}}},'Supprimer')));
  }return article;
 };
 async function load(append=false){const request=++sequence;if(!append)offset=0;more.disabled=true;try{const r=await api(pid===null?'/documents/inbox?offset='+offset:'/prospects/'+pid+'/documents?offset='+offset);if(request!==sequence||!box.isConnected)return;if(!append)rows.replaceChildren();rows.append(...r.rows.map(render));if(zip)zip.hidden=!rows.children.length;offset=r.next_offset;more.hidden=!r.has_more;msg.textContent=rows.children.length?'Les originaux sont conservés. Conversion traitée par les tâches de fond Nextcloud.':'Aucune pièce pour le moment.';}catch(e){if(request===sequence)msg.textContent=e.message;}finally{more.disabled=false;}}
 box.append(h('h3',{},pid===null?'Pièces reçues · À rattacher':'Pièces jointes du client'),h('div',{class:'bar'},h('button',{onclick:()=>load()},'Actualiser'),zip||''),msg,rows,more);
 if(pid!==null&&(me.can.call||me.can.assign)){const file=h('input',{type:'file',accept:'application/pdf,image/jpeg,image/png,image/webp,image/gif','aria-label':'Ajouter une pièce au dossier'}),upload=h('button',{onclick:async()=>{if(!file.files.length){msg.textContent='Choisissez un fichier.';return;}if(file.files[0].size>25*1024*1024){msg.textContent='Fichier limité à 25 Mo.';return;}const fd=new FormData();fd.append('file',file.files[0]);upload.disabled=true;try{await api('/prospects/'+pid+'/documents',{method:'POST',body:fd});file.value='';load();}catch(e){msg.textContent=e.message;}finally{upload.disabled=false;}}},'Ajouter au dossier');box.append(h('div',{class:'bar'},file,upload));watchEdits('document-upload','Pièce jointe sélectionnée mais non envoyée',()=>box.isConnected&&file.files.length>0);}
 setTimeout(()=>load(),0);return box;
}
/** Lien de dépôt de documents envoyé au client : création (liste et durée réglables), suivi, annulation. */
/** Durée de validité d'un lien de dépôt, en jours entiers (arrondie, au moins 1). */
const collectDays=link=>Math.max(1,Math.round(((link.expires_at||0)-(link.created_at||Math.floor(Date.now()/1000)))/86400));
/** « jours » en arabe : يوم واحد، يومان، 3 إلى 10 أيام، 11 يومًا فأكثر. */
const arabicDays=n=>n===1?'يوم واحد':n===2?'يومين':n<=10?n+' أيام':n+' يومًا';
const COLLECT_DEFAULT={fr:'Bonjour {prenom}, envoyez vos documents via ce lien sécurisé, valable {jours}.',ar:'أرسلوا وثائقكم عبر هذا الرابط الآمن، صالح لمدة {jours_ar}.'};
/** Message du modèle réglé par l'administrateur : ligne française, ligne arabe, puis le lien public fourni par Nextcloud. */
function collectMessage(p,url,link,tpl){
 const n=collectDays(link),t=tpl||COLLECT_DEFAULT;
 const vars={prenom:(p.firstname||'').trim(),nom:[(p.firstname||'').trim(),(p.lastname||'').trim()].filter(Boolean).join(' '),jours:n+' jour'+(n>1?'s':''),jours_ar:arabicDays(n),commercial:(typeof me!=='undefined'&&me&&me.name)||''};
 const fill=s=>String(s||'').replace(/\{(prenom|nom|jours|jours_ar|commercial)\}/g,(_,k)=>vars[k]).replace(/ +([,.;:!?])/g,'$1').replace(/ {2,}/g,' ').trim();
 return fill(t.fr)+'\n'+fill(t.ar)+'\n'+url;
}
function collectCard(p){
 const box=h('details',{class:'card crm-collect-card',open:window.innerWidth>760}),rows=h('div'),msg=h('p',{class:'muted',role:'status'}),result=h('div');
 const canSend=me.can.call||me.can.assign;
 const STATE={open:'En cours (documents reçus au fur et à mesure)',expired:'Expiré',revoked:'Annulé / remplacé',submitted:'Documents reçus',submitting:'Envoi en cours'};
 async function load(){try{const r=await api('/prospects/'+p.id+'/collect');if(!box.isConnected)return;rows.replaceChildren(...r.map(l=>h('div',{class:'crm-collect-link','data-state':l.state},
  h('div',{class:'bar'},h('strong',{},STATE[l.state]||l.state),h('small',{},l.uploaded+' / '+l.requested+' document(s)')),
  l.documents?.length?h('ul',{class:'crm-collect-checklist'},l.documents.map(doc=>h('li',{},doc.label+' · '+(doc.uploaded?'Reçue':doc.required?'Manquante':'Facultative')))):'',
  h('small',{},'Créé le '+fmt(l.created_at)+(l.state==='open'?' · expire le '+fmt(l.expires_at):'')+(l.submitted_at?' · reçu le '+fmt(l.submitted_at):'')),
  l.uploaded&&l.folder_path?h('p',{},'Dossier Nextcloud de '+(l.owner||'')+' : ',h('a',{href:OC.generateUrl('/apps/files/?dir='+encodeURIComponent(l.folder_path)),target:'_blank',rel:'noopener noreferrer'},l.folder_path)):'',
  l.state==='open'&&canSend?h('button',{onclick:async()=>{if(!confirm('Annuler ce lien ? Le client ne pourra plus l’utiliser.'))return;try{await api('/collect/'+l.id+'/revoke',{method:'POST'});load();}catch(e){msg.textContent=e.message;}}},'Annuler le lien'):'')));
  msg.textContent=r.length?'':'Aucune demande envoyée.';}catch(e){msg.textContent=e.message;}}
 /** Liste et validité définies par l'administrateur : le commercial envoie simplement le lien. */
 async function send(btn){
  if(!confirm('Créer un lien de dépôt de documents pour ce client ? Un lien encore ouvert sera remplacé.'))return;
  btn.disabled=true;try{const r=await api('/prospects/'+p.id+'/collect',{method:'POST'});showLink(r.url,r.link,r.message);load();}catch(e){msg.textContent=e.message;}finally{btn.disabled=false;}
 }
 function showLink(url,link,tpl){
  const text=collectMessage(p,url,link,tpl);
  const c=smsCount(text),out=h('p',{class:'muted',role:'status','aria-live':'polite'}),mailOut=h('p',{class:'muted',role:'status'});
  // E-mail connu : le même message part aussi par e-mail, une seule fois, dès le premier envoi SMS ou WhatsApp.
  let mailed=false;const alsoMail=async()=>{if(mailed||!p.email)return;mailed=true;mailOut.textContent='Envoi de l’e-mail…';
   try{const r=await api('/prospects/'+p.id+'/collect/mail',{method:'POST',body:{text}});mailOut.textContent='✔ Envoyé aussi par e-mail à '+r.email+'.';}catch(e){mailed=false;mailOut.textContent='E-mail non envoyé : '+e.message;}};
  const field=h('input',{value:url,readonly:true,'aria-label':'Lien à envoyer au client',onfocus:e=>e.target.select()});
  // WhatsApp de l'entreprise : modèle validé par Meta (bouton « Documents / الوثائق »), sinon message libre si le client a écrit depuis moins de 24 h.
  const waBtn=p.phone&&['admin','superviseur','commercial'].includes(me.role)?h('button',{class:'primary',onclick:async e=>{const b=e.currentTarget;b.disabled=true;out.textContent='Envoi WhatsApp…';
   const n=collectDays(link),token=(/\/collecte\/([A-Za-z0-9_-]{20,64})$/.exec(url)||[])[1]||'';
   try{await api('/wa/prospect/'+p.id+'/send',{method:'POST',body:{template:'csm_demande_documents',language:'fr',values:{body:{1:n+' jour'+(n>1?'s':''),2:arabicDays(n)},button:{1:token}}}});
    out.textContent='✔ WhatsApp envoyé avec le bouton « Documents / الوثائق ».';b.textContent='WhatsApp envoyé';alsoMail();}
   catch(x){try{await api('/wa/prospect/'+p.id+'/send',{method:'POST',body:{text}});out.textContent='✔ WhatsApp envoyé (message libre, le client a écrit récemment).';b.textContent='WhatsApp envoyé';alsoMail();}
    catch(y){out.textContent='WhatsApp de l’entreprise : '+x.message+' Utilisez le SMS ou l’e-mail si disponible.';b.disabled=false;}}}},'Envoyer par WhatsApp'):'';
  const smsBtn=p.phone&&me.sms?.enabled?h('button',{class:'primary',onclick:async e=>{const b=e.currentTarget;b.disabled=true;out.textContent='Envoi du SMS…';
   try{const r=await api('/prospects/'+p.id+'/sms',{method:'POST',body:{text}});out.textContent='✔ SMS envoyé au '+p.phone+' ('+r.segments+' SMS).';b.textContent='SMS envoyé';alsoMail();}
   catch(x){out.textContent=x.message;b.disabled=false;}}},'✉ Envoyer par SMS'):'';
  result.replaceChildren(h('div',{class:'crm-collect-result'},h('strong',{},'Lien créé ('+link.requested+' document(s), valable '+collectDays(link)+' jour(s), jusqu’au '+fmt(link.expires_at)+') — à envoyer au client :'),
   h('pre',{class:'crm-collect-message','aria-label':'Message envoyé au client'},text),
   h('small',{class:'muted'},c.chars+' caractères · '+c.segments+' SMS'+(c.segments>5?' · trop long pour un SMS, utilisez WhatsApp':'')),
   h('div',{class:'bar'},smsBtn,waBtn,
    p.phone&&!me.sms?.enabled?h('a',{class:'crm-agenda-call',href:'sms:'+p.phone+'?body='+encodeURIComponent(text)},'SMS depuis le téléphone'):'',
    p.email?h('button',{type:'button',onclick:()=>{mailed=false;alsoMail();}},'Envoyer par e-mail'):''),
   out,mailOut,p.email?h('small',{class:'muted'},'E-mail du client connu ('+p.email+') : le message lui est aussi envoyé par e-mail avec le SMS ou le WhatsApp.'):'',field,
   h('button',{onclick:async()=>{try{await navigator.clipboard.writeText(url);out.textContent='Lien copié.';}catch(e){field.select();out.textContent='Copiez le lien sélectionné.';}}},'Copier le lien seul'),
   h('p',{class:'muted'},'Le lien ne sera plus affiché ensuite : en cas de perte, créez-en un nouveau (l’ancien est annulé). Les documents arriveront dans le dossier Nextcloud du commercial de la fiche.')));
 }
 box.append(h('summary',{},'Documents à demander au client'),rows,msg,result,canSend?h('button',{class:'primary',onclick:e=>send(e.currentTarget)},'📨 Envoyer le lien de documents au client'):'');
 setTimeout(load,0);return box;
}
/** Administration : appels des clients attribués envoyés directement au poste de leur commercial (routes entrantes tenues par le CRM). */
function yeastarRoutingCard(){
 const box=h('div',{class:'card crm-routing-settings'}),body=h('div'),out=h('p',{class:'muted',role:'status','aria-live':'polite'});
 box.append(h('h3',{},'Appels entrants · vers le commercial de la fiche'),body,out);
 const when=t=>t?new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'medium'}).format(new Date(t*1000)):'jamais';
 const paint=s=>{
  const on=h('input',{type:'checkbox',checked:s.enabled});
  const ex=new Set((s.excluded||[]).map(String)),exBoxes=(s.extensions||[]).map(x=>({x,cb:h('input',{type:'checkbox',checked:ex.has(String(x))})}));
  const qs=Object.entries(s.queues||{});const queue=h('select',{'aria-label':'File d’attente de secours'},(qs.length?qs:[['1','6400 · CSM_AR']]).map(([v,t])=>h('option',{value:v,selected:v===String(s.fallback_queue||'1')},t)));
  const state=h('p',{class:'crm-sms-state','data-on':s.enabled?'1':'0'},s.enabled?'✔ Activé : les clients attribués tombent directement sur leur commercial.':'Désactivé : tous les appels suivent le circuit habituel (SVI puis file d’attente).');
  const sum=s.summary;
  body.replaceChildren(
   h('p',{class:'muted'},'Quand un client attribué appelle, son commercial sonne directement (aux heures d’ouverture du standard). Un commercial hors ligne, indisponible dans Yeastar ou en pause dans le CRM ne reçoit rien : ses clients passent par le circuit habituel. Mise à jour automatique toutes les 2 à 5 minutes.'),
   state,
   h('label',{class:'crm-sms-check'},on,' Envoyer les appels des clients attribués directement à leur commercial'),
   h('label',{class:'crm-sms-field crm-sms-inline'},h('span',{},'Si le commercial ne répond pas (15 s) ou est déjà en ligne : '),queue),
   h('p',{class:'muted'},'Ce renvoi ne concerne que les appels venant de l’extérieur ; les appels entre collègues gardent la messagerie. Le réglage d’origine des postes est remis en place si vous désactivez l’option.'),
   exBoxes.length?h('fieldset',{class:'crm-routing-excluded'},h('legend',{},'Ne jamais router vers ces postes (ex. DSI, direction) :'),exBoxes.map(o=>h('label',{class:'crm-sms-check'},o.cb,' '+o.x+((routingNames[o.x])?' · '+routingNames[o.x]:'')))):'',
   s.enabled?h('ul',{class:'crm-routing-summary'},
    h('li',{},'Dernière mise à jour : '+when(s.last_sync)),
    sum?h('li',{},sum.commercials+' commercial(aux) joignable(s) · '+sum.numbers+' numéro(s) de clients routé(s) · '+sum.routes+' route(s) gérée(s)'):'',
    sum?.not_routed?.length?h('li',{},'Non routés en ce moment : '+sum.not_routed.join(', ')):'',
    s.last_error?h('li',{class:'err'},'Dernière erreur : '+s.last_error):''):'',
   h('div',{class:'bar crm-sms-actions'},
    h('button',{class:'primary',onclick:async e=>{e.currentTarget.disabled=true;out.textContent=on.checked?'Activation et création des routes… (jusqu’à une minute)':'Désactivation et suppression des routes…';
     try{const r=await api('/yeastar/routing',{method:'POST',body:{enabled:on.checked,fallback_queue:queue.value,excluded:exBoxes.filter(o=>o.cb.checked).map(o=>o.x)}});paint(r);out.textContent='Enregistré.';}catch(x){out.textContent=x.message;}finally{e.currentTarget.disabled=false;}}},'Enregistrer'),
    s.enabled?h('button',{onclick:async e=>{e.currentTarget.disabled=true;out.textContent='Synchronisation…';try{paint(await api('/yeastar/routing/sync',{method:'POST'}));out.textContent='Routes à jour.';}catch(x){out.textContent=x.message;}finally{e.currentTarget.disabled=false;}}},'Synchroniser maintenant'):''));
 };
 const routingNames={};
 api('/yeastar/settings').then(y=>{for(const r of y.extensions||[]){const u=(me.commerciaux||[]).find(c=>c.uid===r.uid);routingNames[r.extension]=u?u.name:(r.uid===me.uid?(me.name||''):'');}}).catch(()=>{}).finally(()=>api('/yeastar/routing').then(paint).catch(e=>{out.textContent=e.message;}));
 return box;
}
/** Administration : accès à l'API SMS ICOSNET, activation de l'option, modèles de messages. */
function smsSettingsCard(){
 const box=h('div',{class:'card crm-sms-settings'}),body=h('div'),out=h('p',{class:'muted',role:'status','aria-live':'polite'});
 box.append(h('h3',{},'SMS · ICOSNET'),body,out);
 api('/sms/settings').then(s=>{
  const field=(label,input,help)=>h('label',{class:'crm-sms-field'},h('span',{},label),input,help?h('small',{class:'muted'},help):'');
  const enabled=h('input',{type:'checkbox',checked:s.enabled}),url=h('input',{type:'url',value:s.url,placeholder:'https://smsapi.icosnet.com:8443',autocomplete:'off',spellcheck:false});
  const user=h('input',{value:s.username,autocomplete:'off',spellcheck:false}),pass=h('input',{type:'password',autocomplete:'new-password',placeholder:s.has_password?'•••••••• (enregistré, laisser vide pour garder)':''});
  const sender=h('input',{value:s.sender,maxlength:18,placeholder:'CSMTAKSIT…',spellcheck:false}),max=h('input',{type:'number',min:1,max:2000,value:s.max_bulk,style:'width:7em'});
  const comm=h('input',{type:'checkbox',checked:s.commercial_send}),dlr=h('input',{type:'checkbox',checked:s.dlr});
  const list=h('div',{class:'crm-sms-templates'});
  const line=(t={name:'',text:''})=>{const name=h('input',{value:t.name,maxlength:60,'aria-label':'Nom du modèle',placeholder:'Nom du modèle…'}),text=h('textarea',{rows:3,maxlength:1000,'aria-label':'Texte du modèle',placeholder:'Bonjour {prenom}, …'},t.text),cnt=h('small',{class:'muted'});
   const upd=()=>{const c=smsCount(text.value);cnt.textContent=c.chars+' caractères · '+c.segments+' SMS'+(c.unicode?' (Unicode)':'');};text.addEventListener('input',upd);upd();
   const row=h('div',{class:'crm-sms-template'},h('div',{class:'bar'},name,h('button',{type:'button','aria-label':'Supprimer ce modèle',onclick:()=>row.remove()},'✕')),text,cnt);return row;};
  (s.templates||[]).forEach(t=>list.append(line(t)));
  // SMS automatiques aux appelants : un modèle par cas (vide = désactivé) ; la liste suit les modèles saisis ci-dessus.
  const autoPick=(kind)=>{const sel=h('select',{'aria-label':kind});const fill=()=>{const cur=sel.value||(s.auto||{})[kind]||'';sel.replaceChildren(h('option',{value:''},'Désactivé'),...[...list.children].map(r=>r.querySelector('input').value.trim()).filter(Boolean).map(n=>h('option',{value:n,selected:n===cur},n)));};fill();sel.addEventListener('focus',fill);sel.addEventListener('mousedown',fill);return sel;};
  const autoClosed=autoPick('closed'),autoMissed=autoPick('missed');
  // Même chose par WhatsApp : modèles approuvés par Meta et sans variable (« nom|langue »).
  const waPick=(kind)=>{const cur=(s.auto_wa||{})[kind]||'';const sel=h('select',{'aria-label':'WhatsApp '+kind},h('option',{value:''},'Désactivé'),cur?h('option',{value:cur,selected:true},cur.replace('|',' · ')):'');return sel;};
  const waClosed=waPick('closed'),waMissed=waPick('missed');
  api('/wa/templates').then(r=>{for(const sel of [waClosed,waMissed]){const cur=sel.value;sel.replaceChildren(h('option',{value:''},'Désactivé'),...(r.templates||[]).filter(t=>!(t.body_params||[]).length&&!(t.header_params||[]).length&&!(t.button_params||[]).length).map(t=>{const v=t.name+'|'+t.language;return h('option',{value:v,selected:v===cur},t.name+' · '+t.language);}));if(cur&&sel.value!==cur)sel.append(h('option',{value:cur,selected:true},cur.replace('|',' · ')+' (en attente de Meta)'));}}).catch(()=>{});
  const status=h('p',{class:'crm-sms-state'});const paint=v=>{status.textContent=v?'✔ Option activée : les boutons SMS sont visibles.':'Option désactivée : aucun bouton SMS n’est affiché dans le CRM.';status.dataset.on=v?'1':'0';};paint(s.enabled);
  const save=async()=>{out.textContent='Enregistrement…';
   try{const r=await api('/sms/settings',{method:'POST',body:{enabled:enabled.checked,url:url.value.trim(),username:user.value.trim(),password:pass.value,sender:sender.value.trim(),max_bulk:Number(max.value),commercial_send:comm.checked,dlr:dlr.checked,
    templates:[...list.children].map(r=>({name:r.querySelector('input').value.trim(),text:r.querySelector('textarea').value.trim()})).filter(t=>t.name||t.text),
    auto:{closed:autoClosed.value,missed:autoMissed.value},auto_wa:{closed:waClosed.value,missed:waMissed.value}}});
    pass.value='';pass.placeholder=r.has_password?'•••••••• (enregistré, laisser vide pour garder)':'';paint(r.enabled);out.textContent='Réglages enregistrés. Rechargez la page pour voir les boutons à jour.';}
   catch(e){out.textContent=e.message;}};
  const testPhone=h('input',{type:'tel',inputmode:'tel',placeholder:'0550 12 34 56…',autocomplete:'off','aria-label':'Numéro de test',style:'width:11em'});
  body.replaceChildren(
   h('p',{class:'muted'},'Accès fournis par ICOSNET (API HTTP Notif+). L’adresse IP du serveur (197.140.142.231) doit être autorisée chez ICOSNET. Le mot de passe est enregistré chiffré et n’est jamais renvoyé au navigateur.'),
   status,h('label',{class:'crm-sms-check'},enabled,' Activer l’envoi de SMS dans le CRM'),
   h('div',{class:'crm-sms-grid'},field('Adresse du serveur API',url,'Sans /bulksms à la fin.'),field('Identifiant',user,'Respectez exactement les majuscules et minuscules (ex. CSM).'),field('Mot de passe',pass),field('Expéditeur',sender,'Nom validé par ICOSNET : 11 caractères maximum.')),
   h('label',{class:'crm-sms-check'},comm,' Les commerciaux peuvent envoyer un SMS à leurs propres clients'),
   h('label',{class:'crm-sms-check'},dlr,' Demander les accusés de réception'),
   h('label',{class:'crm-sms-field crm-sms-inline'},h('span',{},'Envoi groupé : '),max,h('span',{},' clients au maximum par envoi (administrateurs et superviseurs)')),
   h('h4',{},'Modèles de messages'),h('p',{class:'muted'},'Proposés lors de la rédaction. Variables : {prenom}, {nom}, {commercial}.'),list,
   h('button',{type:'button',onclick:()=>{list.append(line());list.lastChild.querySelector('input').focus();}},'+ Ajouter un modèle'),
   h('h4',{},'SMS automatiques aux appelants'),
   h('p',{class:'muted'},'Envoyés tout seuls au client qui a appelé, avec le modèle choisi. Un seul SMS par numéro et par 24 h ; mobiles algériens uniquement. Nécessite l’envoi de SMS activé ci-dessus. Pour un appelant sans fiche, {prenom} et {nom} restent vides et {commercial} devient « CSM Taksit ».'),
   h('div',{class:'crm-sms-grid'},field('Appel hors des horaires de travail',autoClosed,'Le client est tombé sur le message de fermeture.'),
    field('Appel manqué ou perdu',autoMissed,'Personne n’a décroché, ou le client a raccroché avant d’être servi.')),
   h('h4',{},'WhatsApp automatique aux appelants'),
   h('p',{class:'muted'},'Même règle, par WhatsApp : seuls les modèles approuvés par Meta et sans variable sont proposés (un nouveau modèle apparaît ici après validation). Un seul message par numéro et par 24 h.'),
   h('div',{class:'crm-sms-grid'},field('Appel hors des horaires de travail',waClosed),field('Appel manqué ou perdu',waMissed)),
   h('div',{class:'bar crm-sms-actions'},h('button',{class:'primary',onclick:save},'Enregistrer'),
    h('button',{onclick:async()=>{out.textContent='Lecture du crédit…';try{const r=await api('/sms/credit');out.textContent='Crédit restant : '+r.credit+' DA';}catch(e){out.textContent=e.message;}}},'Vérifier le crédit'),
    testPhone,h('button',{onclick:async()=>{if(!testPhone.value.trim()){out.textContent='Saisissez un numéro pour le test.';return;}out.textContent='Envoi du SMS de test…';try{await api('/sms/test',{method:'POST',body:{phone:testPhone.value}});out.textContent='✔ SMS de test envoyé au '+testPhone.value+'.';}catch(e){out.textContent=e.message;}}},'Envoyer un SMS de test')));
 }).catch(e=>{out.textContent=e.message;});
 return box;
}
/** Administration : liste de documents proposée par défaut et durée de validité des liens. */
function collectSettingsCard(){
 const box=h('div',{class:'card'}),body=h('div'),out=h('p',{class:'muted',role:'status'});box.append(h('h3',{},'Demande de documents au client · liste, validité et message'),body,out);
 api('/collect/settings').then(s=>{
  const list=h('div',{class:'crm-collect-docs'});
  const line=(label,required)=>{const row=h('div',{class:'bar crm-collect-doc-line'},h('input',{value:label,maxlength:120,'aria-label':'Libellé du document'}),h('label',{},h('input',{type:'checkbox',checked:required}),' Obligatoire'),h('button',{onclick:()=>row.remove(),'aria-label':'Retirer ce document'},'✕'));return row;};
  s.documents.forEach(d=>list.append(line(d.label,d.required)));
  const days=h('input',{type:'number',min:1,max:s.max_days,value:s.days,style:'width:5em'});
  const mfr=h('textarea',{rows:2,maxlength:400,'aria-label':'Message en français'},s.message?.fr||''),mar=h('textarea',{rows:2,maxlength:400,dir:'rtl',lang:'ar','aria-label':'Message en arabe'},s.message?.ar||'');
  const preview=h('pre',{class:'crm-collect-message','aria-label':'Aperçu du message'}),pc=h('small',{class:'muted'});
  const draw=()=>{const t=collectMessage({firstname:'Karim',lastname:'Benali'},'https://cloud.csmtaksit.dz/index.php/apps/callcrm/collecte/XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',{created_at:0,expires_at:Number(days.value||3)*86400},{fr:mfr.value||s.message_default.fr,ar:mar.value||s.message_default.ar});preview.textContent=t;const c=smsCount(t);pc.textContent=c.chars+' caractères · '+c.segments+' SMS (arabe : 70 caractères par SMS)';};
  [mfr,mar,days].forEach(x=>x.addEventListener('input',draw));
  body.replaceChildren(h('p',{class:'muted'},'Documents demandés dans chaque lien envoyé par les commerciaux (ils ne voient pas cette liste). '+s.max_documents+' documents au maximum.'),list,
   h('button',{onclick:()=>{list.append(line('',true));list.lastChild.querySelector('input').focus();}},'+ Ajouter un document'),
   h('label',{style:'display:block;margin:8px 0'},'Validité des liens : ',days,' jour(s)'),
   h('h4',{},'Modèle du message envoyé au client (SMS et WhatsApp)'),
   h('p',{class:'muted'},'Un seul message : la ligne en français, la ligne en arabe, puis le lien (ajouté automatiquement). Variables : {prenom}, {nom}, {jours} (« 3 jours »), {jours_ar} (« 3 أيام »), {commercial}. Laissez vide pour le texte d’origine. Le WhatsApp hors conversation récente utilise le modèle validé par Meta.'),
   h('label',{class:'crm-collect-msg'},'Français',mfr),h('label',{class:'crm-collect-msg'},'Arabe',mar),
   h('div',{class:'bar'},h('button',{type:'button',onclick:()=>{mfr.value=s.message_default.fr;mar.value=s.message_default.ar;draw();}},'Texte d’origine')),
   preview,pc,
   h('button',{class:'primary',onclick:async()=>{const documents=[...list.children].map(r=>({label:r.querySelector('input').value.trim(),required:r.querySelector('input[type=checkbox]').checked})).filter(d=>d.label);
    try{await api('/collect/settings',{method:'POST',body:{documents,days:Number(days.value),message:{fr:mfr.value,ar:mar.value}}});out.textContent='Liste, validité et message enregistrés.';}catch(e){out.textContent=e.message;}}},'Enregistrer'));
  draw();
 }).catch(e=>{out.textContent=e.message;});
 return box;
}
let yeastarRuntime={enabled:false,extension:'',linkus_url:''},yeastarAfter=0,yeastarPolling=false;
const yeastarPopups=new Map();
async function refreshYeastarRuntime(){try{yeastarRuntime=await api('/yeastar/runtime');}catch(e){}return yeastarRuntime;}
const pbxState=s=>({REQUESTED:'Appel demandé',RING:'Sonnerie',ALERT:'Appel en cours',ANSWER:'Décroché',ANSWERED:'Décroché',HOLD:'En attente',BYE:'Terminé'}[s]||s);
root.addEventListener('click',async e=>{
 const a=e.target.closest?.('a[href^="tel:"]');if(!a||!root.contains(a))return;
 const href=a.getAttribute('href');
 const fiche=a.closest('[data-pid]');
 if(fiche)callBusy={pid:fiche.dataset.pid,until:Date.now()+20*60000};
 const android=typeof window.CRMApp?.prepareLinkus==='function';
 e.preventDefault();
 if(a.dataset.dialing)return;
 a.dataset.dialing='1';
 try{
  const config=await api('/yeastar/runtime');yeastarRuntime=config;
  if(!config.enabled){
   if(android)throw new Error('La téléphonie Yeastar doit être activée pour appeler depuis CRM CSM.');
   window.location.href=href;return;
  }
  if(!config.extension)throw new Error('Aucune extension Yeastar associée à votre compte.');
  if(android&&!window.CRMApp.prepareLinkus())return;
  const r=await api('/yeastar/dial',{method:'POST',body:{phone:decodeURIComponent(href.slice(4))}});
  if(r.call_id&&r.prospect_id)callBusy={pid:String(r.prospect_id),callId:r.call_id,until:Date.now()+20*60000};
  if(r.prospect_id)api('/prospects/'+r.prospect_id).then(d=>outboundGuide(d.prospect)).catch(()=>{});
  const message=android?(r.duplicate?'Appel déjà demandé. Répondez dans Linkus Mobile.':'Appel demandé. Répondez dans Linkus Mobile.'):(r.message||'Appel demandé. Répondez dans Linkus Web.');
  const notice=h('div',{class:'crm-yeastar-toast',role:'status'},message);document.querySelector('.crm-yeastar-toast')?.remove();document.body.append(notice);setTimeout(()=>notice.remove(),4500);
  if(android)window.CRMApp.openLinkus();
 }catch(error){alert(error.message);}finally{delete a.dataset.dialing;}
});
async function pollYeastar(){
 if(yeastarPolling||!yeastarRuntime.enabled||!yeastarRuntime.extension)return;
 yeastarPolling=true;
 try{const r=await api('/yeastar/incoming?after='+yeastarAfter);
  for(const row of r.rows){yeastarAfter=Math.max(yeastarAfter,row.id);if(row.direction!=='inbound')continue;
   let popup=yeastarPopups.get(row.call_id);
   if(!popup){if(!['RING','ALERT','ANSWER','ANSWERED'].includes(row.state))continue;
    const box=h('aside',{class:'crm-yeastar-popup',role:'status'}),state=h('p'),actions=h('div',{class:'bar'});
    box.append(h('strong',{},'☎ Appel entrant'),h('p',{},row.name?row.name+' · '+row.phone:row.phone+' · Client inconnu ou fiche inaccessible'),state,actions);
    if(row.prospect_id)actions.append(h('button',{onclick:()=>detail(row.prospect_id)},'Ouvrir la fiche'));
    if(yeastarRuntime.linkus_url)actions.append(h('a',{href:yeastarRuntime.linkus_url,target:'_blank',rel:'noopener noreferrer'},'Linkus Web'));
    actions.append(h('button',{onclick:()=>box.remove(),'aria-label':'Fermer la notification'},'Fermer'));
    popup={box,state};yeastarPopups.set(row.call_id,popup);document.body.append(box);
   }popup.state.textContent=pbxState(row.state);
   if(['ANSWER','ANSWERED'].includes(row.state)&&!popup.opened){popup.opened=true;answeredInbound(row);}
  }
  if(yeastarPopups.size>100){for(const [id,p]of yeastarPopups){if(!p.box.isConnected)yeastarPopups.delete(id);}}
 }catch(e){/* Retry on next tick; no client content or API secrets are logged. */}finally{yeastarPolling=false;}
}
/** Appel entrant décroché : ouvre la fiche connue, ou propose la création d’une fiche pour un nouveau numéro. */
function answeredInbound(row){
 if(row.prospect_id)api('/prospects/'+row.prospect_id).then(d=>callGuide(d.prospect,'inbound')).catch(()=>{});else callGuide(null,'inbound');
 // Ne jamais faire perdre une saisie en cours : la notification garde alors son bouton « Ouvrir la fiche ».
 if([...dirtyChecks.values()].some(v=>v.check())||root.querySelector('.crm-new-client'))return;
 if(row.prospect_id){callBusy={pid:String(row.prospect_id),callId:row.call_id,until:Date.now()+20*60000};detail(row.prospect_id);}
 else if(!row.known&&me.can.create&&/^\+?\d{6,20}$/.test(row.phone||''))addForm({phone:row.phone},'Appel entrant d’un numéro inconnu : complétez la fiche puis enregistrez.','appel',row.call_id);
}
function yeastarRecordingsCard(pid=null){
 const box=h('details',{class:'card crm-yeastar-recordings'}),body=h('div'),message=h('p',{role:'status'});
 let offset=0,loading=false;
 const title=pid===null?'Audios Yeastar à rattacher':'Appels et enregistrements Yeastar';
 const refresh=h('button',{type:'button',onclick:()=>{offset=0;load();}},'Actualiser');
 box.append(h('summary',{},title),h('p',{class:'muted'},pid===null?'Numéro absent ou ambigu : choisissez le dossier après vérification.':'Les audios sont récupérés automatiquement après l’appel. Le traitement peut prendre quelques minutes.'),refresh,message,body);
 const load=async()=>{
  if(loading)return;loading=true;
  refresh.disabled=true;message.textContent='Chargement…';
  try{
   if(pid!==null && offset===0 && (me.can.assign||me.can.call))await api('/prospects/'+pid+'/yeastar-recordings/reconcile',{method:'POST'});
   const result=await api((pid===null?'/yeastar/recordings':'/prospects/'+pid+'/yeastar-recordings')+'?offset='+offset);
   const nodes=result.rows.map(r=>{
    const row=h('div',{class:'card'}),status={ready:'Audio enregistré dans le CRM',skipped_short:'Appel de moins de 30 s sans commercial : audio non récupéré',queued:'Récupération automatique en attente',processing:'Récupération en cours',failed:'Récupération en échec',no_recording:'Aucun audio signalé par Yeastar'};
    row.append(h('p',{},(r.started_at||fmt(Number(r.created_at)))+' · '+(r.direction==='inbound'?'Entrant':'Sortant')+' · '+r.phone),h('p',{},'Poste '+r.extension+(r.user_name?' · '+r.user_name:'')+' · Conversation : '+r.talk_duration+' s · '+r.call_status),h('p',{},status[r.state]||r.state));
    if(r.error && r.state!=='ready')row.append(h('p',{class:'muted'},r.error));
    if(r.state==='ready'){
     const url=API+'/yeastar/recordings/'+r.id+'/audio';
     row.append(recAudio({controls:true,preload:'none',src:url,'aria-label':'Écouter l’appel du '+r.started_at}),recTranscript(r.id),me.role==='admin'?h('a',{href:url+'?download=1',download:''},'Télécharger'):'');
     if(pid!==null&&r.can_evaluate)row.append(h('button',{type:'button',onclick:()=>qualityEval({id:r.id},null)},'Noter l’appel'));
    }
    if(r.state==='failed' && me.can.assign)row.append(h('button',{type:'button',onclick:async e=>{
     const button=e.currentTarget;button.disabled=true;try{await api('/yeastar/recordings/'+r.id+'/retry',{method:'POST'});offset=0;await load();}catch(error){message.textContent=error.message;button.disabled=false;}
    }},'Réessayer la récupération'));
    if(pid===null){
     const input=h('input',{type:'number',min:1,placeholder:'Identifiant du dossier','aria-label':'Identifiant du dossier client'});
     row.append(h('div',{class:'bar'},input,h('button',{type:'button',onclick:async e=>{
      const id=Number(input.value);if(!Number.isSafeInteger(id)||id<=0){message.textContent='Indiquez un identifiant de dossier valide.';return;}
      if(!confirm('Rattacher cet appel au dossier n° '+id+' ?'))return;
      const button=e.currentTarget;button.disabled=true;try{await api('/yeastar/recordings/'+r.id+'/attach',{method:'POST',body:{prospect_id:id}});offset=0;await load();}catch(error){message.textContent=error.message;button.disabled=false;}
     }},'Rattacher au dossier')));
    }
    return row;
   });
   if(offset===0)body.replaceChildren();
   body.querySelector('.crm-yeastar-more')?.remove();body.append(...nodes);
   if(result.has_more)body.append(h('button',{class:'crm-yeastar-more',type:'button',onclick:e=>{if(loading)return;e.currentTarget.disabled=true;offset+=50;load();}},'Afficher les appels précédents'));
   message.textContent=body.childElementCount?'':'Aucun appel enregistré.';
  }catch(error){message.textContent=error.message;}finally{refresh.disabled=false;loading=false;}
 };
 box.addEventListener('toggle',()=>{if(box.open){offset=0;load();}});return box;
}
/** Onglet « Enregistrements » (admin, superviseurs) : appels Yeastar regroupés par numéro ou détaillés, avec écoute, filtres et rattachement. */
function prospectJourneyPage() {
  if (!me.can.prospect_journey) return;
  const today = new Intl.DateTimeFormat('sv-SE', {
    timeZone: me.prefs?.tz || 'Africa/Algiers', year:'numeric', month:'2-digit', day:'2-digit'
  }).format(new Date());
  const from = h('input', {type:'date', value:today.slice(0, 8) + '01', required:true});
  const to = h('input', {type:'date', value:today, required:true});
  const full = h('input', {type:'checkbox', checked:true});
  const dates = h('div', {class:'bar'}, h('label', {}, 'Du ', from), h('label', {}, 'Au ', to));
  const syncDates = () => { from.disabled = to.disabled = full.checked; dates.hidden = full.checked; };
  full.addEventListener('change', syncDates);
  syncDates();
  const archived = h('input', {type:'checkbox', checked:true});
  const status = h('p', {role:'status', class:'muted'});
  const button = h('button', {type:'submit', class:'primary'}, 'Télécharger le rapport Excel');
  const form = h('form', {class:'card'},
    h('p', {}, h('label', {}, full, ' Depuis le premier jour')), dates,
    me.can.archive ? h('p', {}, h('label', {}, archived, ' Inclure les dossiers archivés')) : '',
    button, status);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (button.disabled) return;
    if (!full.checked && from.value > to.value) {
      status.textContent = 'La date de début doit précéder ou être égale à la date de fin.';
      return;
    }
    const query = new URLSearchParams(full.checked ? {full:'1'} : {from:from.value, to:to.value});
    if (me.can.archive && archived.checked) query.set('archived', '1');
    button.disabled = true;
    status.textContent = 'Préparation du rapport…';
    try {
      const response = await fetch(API + '/prospect-journey/export?' + query, {headers:{requesttoken:tok()}});
      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.error || 'Export indisponible (' + response.status + ').');
      }
      const filename = 'callcrm_parcours_prospects.xlsx';
      const blob = await response.blob();
      if (window.CRMApp?.saveFile) {
        const reader = new FileReader();
        reader.onload = () => window.CRMApp.saveFile(filename, String(reader.result).split(',')[1]);
        reader.readAsDataURL(blob);
      } else {
        const url = URL.createObjectURL(blob);
        const link = h('a', {href:url, download:filename});
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      status.textContent = 'Rapport Excel prêt.';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
  show(h('h2', {}, 'Parcours des prospects'),
    h('p', {class:'muted'}, 'Retrouvez chaque client par sa référence dans les fiches, le détail des appels et la chronologie.'),
    form);
}

function callHistoryPage() {
  const manager = me.role !== 'commercial';  // responsables et service qualité : tous les commerciaux
  const input = (label, type='text') => h('input',{type,'aria-label':label,placeholder:label});
  const from = input('Date de début','date'), to = input('Date de fin','date');
  const client = input('Client'), number = input('Numéro de téléphone','tel');
  const select = (label, options) => h('select',{'aria-label':label},
    options.map(([value,text])=>h('option',{value},text)));
  const user = select('Commercial',[['','Tous les commerciaux'],...(me.commerciaux||[]).map(u=>[u.uid,u.name])]);
  const direction = select('Sens',[['','Tous les sens'],['inbound','Entrant'],['outbound','Sortant']]);
  const statuses = {ANSWERED:'Répondu', CLOSED_IVR:'Hors horaires', SYSTEM_ANSWER:'Standard / décroché commercial non confirmé', 'NO ANSWER':'Sans réponse', BUSY:'Occupé', FAILED:'Échec', CANCEL:'Annulé'};
  const status = select('Statut',[['','Tous les statuts'],...Object.entries(statuses)]);
  const exportStatus = h('span',{role:'status'});
  const excelButton = me.can?.export ? h('button',{type:'button',onclick:exportExcel},'Exporter Excel') : '';
  const filters = h('form',{class:'bar'},
    h('label',{},'Du ',from),h('label',{},'Au ',to),manager?user:'',client,me.can?.mask?'':number,direction,status,
    h('button',{type:'submit',class:'primary'},'Filtrer'),excelButton,exportStatus);
  // Détail par appel (03/12/2026) : type de demande, qualification et note du commercial, note qualité et évaluateur ; résumé par commercial.
  const columns = [['date','Date'],...(manager?[['agent','Commercial']]:[]),['client','Client'],
    ['phone','Téléphone'],['direction','Sens'],['status','Statut'],['duration','Durée parlée'],['category','Type de demande'],
    ['result','Qualification'],['note','Note de l’appel'],['quality','Qualité'],['evaluator','Évalué par'],...FICHE_COLS];
  const quality = r => r.quality ? (r.quality.eliminated ? 'Éliminatoire' : (r.quality.score==null?'—':String(r.quality.score).replace('.',',')+' %')) : '';
  const resultLabel = r => r.result ? (ST[r.result]||r.result)+(r.reason?' · '+r.reason:'') : '';
  const talk = s => { s=Number(s)||0; const hh=Math.floor(s/3600), mm=Math.floor(s%3600/60), ss=s%60; return (hh?hh+' h ':'')+(hh||mm?mm+' min ':'')+ss+' s'; };
  const summaryBox = h('div',{class:'scroll'});
  const feedback = h('p',{role:'status'}), table = h('div',{class:'scroll'});
  const previous = h('button',{onclick:()=>load(Math.max(0,offset-50))},'Précédent');
  const next = h('button',{onclick:()=>load(offset+50)},'Suivant');
  const box = h('div',{class:'card'},h('h2',{},'Historique des appels'),filters,summaryBox,feedback,table,h('div',{class:'bar'},previous,next));
  const SUMMARY_COLS = [['name','Commercial'],['in_answered','Entrants répondus'],['in_missed','Entrants non répondus'],['out_answered','Sortants aboutis'],
    ['out_failed','Sortants non aboutis'],['talk','Temps parlé'],['talk_avg','Durée moyenne'],['qualified','Appels qualifiés'],['quality_count','Évaluations qualité'],['quality_avg','Note qualité moyenne']];
  const summaryValue = (s,k) => k==='talk'||k==='talk_avg' ? talk(s[k]) : k==='quality_avg' ? (s[k]==null?'—':String(s[k]).replace('.',',')+' %') : s[k];
  function renderSummary(data){
    summaryBox.replaceChildren();
    if(!manager)return;
    if(data.summary_error){summaryBox.append(h('p',{class:'muted'},data.summary_error));return;}
    if(!data.summary||!data.summary.length)return;
    summaryBox.append(h('h3',{},'Résumé par commercial'),h('table',{},
      h('thead',{},h('tr',{},SUMMARY_COLS.map(([,l])=>h('th',{scope:'col'},l)))),
      h('tbody',{},data.summary.map(s=>h('tr',{},SUMMARY_COLS.map(([k])=>h('td',{'data-sort':k==='name'?s.name:String(s[k]??'')},summaryValue(s,k))))))));
  }
  function summarize(rows){ // même calcul que le serveur, pour la feuille Excel « Résumé »
    const out=new Map();
    for(const r of rows){ if(!r.user_id)continue;
      const s=out.get(r.user_id)||{name:r.user_name||names.get(r.user_id)||r.user_id,in_answered:0,in_missed:0,out_answered:0,out_failed:0,talk:0,qualified:0,q:[]};
      const ok=(r.call_status||r.history_status)==='ANSWERED'; s[(r.direction==='inbound'?'in_':'out_')+(ok?'answered':(r.direction==='inbound'?'missed':'failed'))]++;
      s.talk+=Number(r.talk_duration)||0; if(r.result)s.qualified++; if(r.quality&&r.quality.score!=null)s.q.push(r.quality.eliminated?0:Number(r.quality.score));
      out.set(r.user_id,s); }
    return [...out.values()].map(s=>({...s,talk_avg:(s.in_answered+s.out_answered)?Math.round(s.talk/(s.in_answered+s.out_answered)):0,
      quality_count:s.q.length,quality_avg:s.q.length?Math.round(s.q.reduce((a,b)=>a+b,0)/s.q.length*10)/10:null})).sort((a,b)=>a.name.localeCompare(b.name));
  }
  const names = new Map((me.commerciaux||[]).map(u=>[u.uid,u.name]));
  let sort='date',dir='desc',offset=0,request=0;
  let applied={}, askForAgents=manager;
  filters.onsubmit=e=>{
    e.preventDefault();
    applied={from:from.value,to:to.value,client:client.value,number:number.value,
      direction:direction.value,status:status.value,user:manager?user.value:''};
    load(0);
  };
  function statusLabel(row) {
    const value = row.history_status || row.call_status;
    return statuses[value] || value || '';
  }
  // « 2026-12-03 10:00:00 » (heure d'Alger, celle du standard) → numéro de date Excel, sans décalage de fuseau.
  const excelDate = v => { const m=/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):?(\d{2})?/.exec(String(v||'')); return m?Date.UTC(+m[1],m[2]-1,+m[3],+m[4],+m[5],+(m[6]||0))/86400000+25569:(v||''); };
  async function exportExcel() {
    const workbookApi = window.XLSX;
    if (!workbookApi) { exportStatus.textContent='Excel indisponible. Rechargez la page.'; return; }
    excelButton.disabled=true;
    exportStatus.textContent='Préparation de l’export…';
    try {
      const data = await api('/yeastar/call-history?'+new URLSearchParams({...applied,sort,dir,export:'1'}));
      const visibleColumns=columns.filter(([key])=>!['phone','p_phone','p_email'].includes(key)||data.export_phone);
      const values=row=>({
        date:excelDate(row.started_at),agent:row.user_name||names.get(row.user_id)||row.user_id||'',
        client:[row.lastname,row.firstname].filter(Boolean).join(' '),phone:String(row.phone??''),
        direction:row.direction==='inbound'?'Entrant':'Sortant',status:statusLabel(row),
        duration:row.talk_duration==null?'':Number(row.talk_duration),category:row.c2||'',result:resultLabel(row),note:row.note||'',
        quality:quality(row),evaluator:row.quality?row.quality.evaluator:'',
        ...Object.fromEntries(FICHE_COLS.map(([key])=>[key,ficheText(key,row)]))
      });
      const sheet=workbookApi.utils.aoa_to_sheet([
        visibleColumns.map(([key,label])=>key==='duration'?label+' (s)':label),
        ...data.rows.map(row=>{const fields=values(row);return visibleColumns.map(([key])=>fields[key]);})
      ]);
      // Colonne Date : vraie date Excel (triable, filtrable), plus du texte.
      for(let r=1;r<=data.rows.length;r++){const cell=sheet[workbookApi.utils.encode_cell({r,c:0})];if(cell&&cell.t==='n')cell.z='dd/mm/yyyy hh:mm:ss';}
      const book=workbookApi.utils.book_new();
      workbookApi.utils.book_append_sheet(book,sheet,'Détail des appels');
      if(manager)workbookApi.utils.book_append_sheet(book,workbookApi.utils.aoa_to_sheet([
        SUMMARY_COLS.map(([k,l])=>k==='talk'||k==='talk_avg'?l+' (s)':l),
        ...summarize(data.rows).map(s=>SUMMARY_COLS.map(([k])=>k==='quality_avg'?(s[k]==null?'':s[k]):s[k]))]),'Résumé par commercial');
      const filename='callcrm_historique_appels.xlsx';
      if (window.CRMApp?.saveFile) {
        window.CRMApp.saveFile('data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,'+
          workbookApi.write(book,{bookType:'xlsx',type:'base64'}),filename);
      } else workbookApi.writeFile(book,filename);
      exportStatus.textContent=data.rows.length+' appel(s) exporté(s).';
    } catch(error){exportStatus.textContent=error.message;}
    finally{excelButton.disabled=false;}
  }
  async function load(page) {
    const sequence=++request;
    previous.disabled=next.disabled=true;
    feedback.textContent='Chargement…';
    table.replaceChildren();
    try {
      const data=await api('/yeastar/call-history?'+new URLSearchParams({...applied,sort,dir,offset:page,agents:askForAgents?'1':'',summary:page===0&&manager?'1':''}));
      if(sequence!==request||!box.isConnected)return;
      offset=page;
      if(page===0)renderSummary(data);
      if(data.agents){
        askForAgents=false;
        const current=user.value;
        user.replaceChildren(h('option',{value:''},'Tous les commerciaux'),
          ...data.agents.map(agent=>h('option',{value:agent.uid},agent.name)));
        user.value=current;
      }
      const header=columns.map(([key,label])=>h('th',{scope:'col','data-optional':key.startsWith('p_')?'1':null,'aria-sort':key===sort?(dir==='asc'?'ascending':'descending'):'none'},
        h('button',{onclick:()=>{dir=sort===key&&dir==='asc'?'desc':'asc';sort=key;load(0);}},label+(key===sort?(dir==='asc'?' ↑':' ↓'):''))));
      const rows=data.rows.map(r=>{
        const name=[r.lastname,r.firstname].filter(Boolean).join(' ');
        return h('tr',{},h('td',{},r.started_at||'—'),
          manager?h('td',{},r.user_name||names.get(r.user_id)||r.user_id||'—'):'',
          h('td',{},r.prospect_id?h('button',{onclick:()=>detail(r.prospect_id)},name||'Ouvrir la fiche'):'—'),
          h('td',{},r.phone),h('td',{},r.direction==='inbound'?'Entrant':'Sortant'),
          h('td',{},statusLabel(r)||'—'),h('td',{},r.talk_duration+' s'),h('td',{},r.c2||'—'),h('td',{},resultLabel(r)||'—'),
          h('td',{class:'call-history-note'},r.note||'—'),h('td',{},quality(r)||'—'),h('td',{},r.quality?r.quality.evaluator:'—'),
          FICHE_COLS.map(([key])=>h('td',{},ficheText(key,r)||'—')));
      });
      if(rows.length)table.append(h('table',{'data-server-paged':'1'},h('thead',{},h('tr',{},header)),h('tbody',{},rows)));
      feedback.textContent=rows.length?'Appels '+(page+1)+' à '+(page+rows.length)+'.':'Aucun appel sur cette page.';
      previous.disabled=page===0;next.disabled=!data.has_more;
    }catch(error){
      if(sequence!==request||!box.isConnected)return;
      feedback.textContent=error.message;
      previous.disabled=offset===0;
    }
  }
  show(box);
  load(0);
}

function recordingsPage(){
 const today=new Date(),iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
 const q=h('input',{type:'search',placeholder:'Numéro, client ou poste…','aria-label':'Rechercher un enregistrement'}),
  dir=h('select',{'aria-label':'Sens'},h('option',{value:''},'Entrants et sortants'),h('option',{value:'inbound'},'Entrants'),h('option',{value:'outbound'},'Sortants')),
  user=h('select',{'aria-label':'Commercial'},h('option',{value:''},'Tous les commerciaux'),(me.commerciaux||[]).map(u=>h('option',{value:u.uid},u.name))),
  link=h('select',{'aria-label':'Rattachement'},h('option',{value:''},'Rattachés ou non'),h('option',{value:'linked'},'Rattachés à une fiche'),h('option',{value:'unlinked'},'À rattacher')),
  from=h('input',{type:'date',value:iso(today),'aria-label':'Du'}),to=h('input',{type:'date',value:iso(today),'aria-label':'Au'}),
  group=h('input',{type:'checkbox',checked:true}),audio=h('input',{type:'checkbox',checked:false}),body=h('div',{class:'crm-recordings-list'}),message=h('p',{class:'muted',role:'status'});
 const names=Object.fromEntries((me.commerciaux||[]).map(u=>[u.uid,u.name]));
 const status={ready:'Audio disponible',skipped_short:'Moins de 30 s sans commercial : audio non récupéré',queued:'Récupération en attente',processing:'Récupération en cours',failed:'Récupération en échec',no_recording:'Pas d’audio (appel sans conversation enregistrée)'};
 const callStatus={'ANSWERED':'Répondu','NO ANSWER':'Sans réponse','BUSY':'Occupé','FAILED':'Échec'};
 let offset=0,seq=0;
 const params=extra=>new URLSearchParams({q:q.value.trim(),direction:dir.value,user:user.value,link:link.value,from:from.value,to:to.value,audio:audio.checked?'1':'',...extra});
 const clientLink=(pid,label)=>h('a',{href:'#',onclick:e=>{e.preventDefault();detail(pid);}},label+' ↗');
 const card=(x,reload)=>{
  const c=h('article',{class:'card crm-recording'});
  c.append(h('div',{class:'bar'},h('strong',{},x.started_at||fmt(Number(x.created_at))),h('span',{class:'badge'},x.direction==='inbound'?'Entrant':'Sortant'),h('span',{class:'badge'},callStatus[x.call_status]||x.call_status),h('span',{class:'muted'},'Conversation : '+x.talk_duration+' s')),
   h('p',{},x.prospect_id?clientLink(x.prospect_id,x.client||'Dossier n° '+x.prospect_id):h('span',{class:'muted'},'Aucune fiche rattachée'),' · '+x.phone),
   h('p',{class:'muted'},'Poste '+x.extension+(x.user_id?' · '+(names[x.user_id]||x.user_id):' · non associé à un commercial')+' · '+(status[x.state]||x.state)));
  if(x.state==='ready'){const url=API+'/yeastar/recordings/'+x.id+'/audio';c.append(recAudio({controls:true,preload:'none',src:url,'aria-label':'Écouter l’appel du '+x.started_at}),recTranscript(x.id),me.role==='admin'?h('a',{href:url+'?download=1',download:''},'Télécharger'):'');}
  if(x.state==='failed')c.append(h('button',{type:'button',onclick:async e=>{e.currentTarget.disabled=true;try{await api('/yeastar/recordings/'+x.id+'/retry',{method:'POST'});reload();}catch(err){message.textContent=err.message;}}},'Réessayer la récupération'));
  if(!x.prospect_id){const input=h('input',{type:'number',min:1,placeholder:'N° du dossier','aria-label':'Identifiant du dossier client'});
   c.append(h('div',{class:'bar'},input,h('button',{type:'button',onclick:async e=>{const id=Number(input.value);if(!Number.isSafeInteger(id)||id<=0){message.textContent='Indiquez un numéro de dossier valide.';return;}
    if(!confirm('Rattacher cet appel au dossier n° '+id+' ?'))return;e.currentTarget.disabled=true;try{await api('/yeastar/recordings/'+x.id+'/attach',{method:'POST',body:{prospect_id:id}});reload();}catch(err){message.textContent=err.message;e.currentTarget.disabled=false;}}},'Rattacher au dossier')));}
  return c;
 };
 /** Un numéro : résumé, puis ses appels à la demande. */
 const groupRow=x=>{
  const calls=h('div',{class:'crm-group-calls'});let loaded=false;
  const loadCalls=async()=>{calls.replaceChildren(h('p',{class:'muted'},'Chargement…'));try{const r=await api('/yeastar/recordings/all?'+params({phone:x.phone,offset:0}));calls.replaceChildren(...r.rows.map(y=>card(y,loadCalls)),r.has_more?h('p',{class:'muted'},'50 derniers appels affichés.'):'');loaded=true;}catch(e){calls.replaceChildren(h('p',{class:'err'},e.message));}};
  const missed=x.inbound-Math.min(x.inbound,x.answered);
  const box=h('details',{class:'card crm-group'},h('summary',{},
   h('div',{class:'crm-group-who'},h('strong',{},x.client||x.phone),h('span',{class:'muted'},(x.client?x.phone+' · ':'')+'dernier appel '+agoTxt(x.last_at))),
   h('div',{class:'crm-group-stats'},h('span',{class:'crm-count'},String(x.calls)),h('span',{},x.calls>1?'appels':'appel'),
    x.inbound?h('span',{class:'badge'},x.inbound+' entrant'+(x.inbound>1?'s':'')):'',x.outbound?h('span',{class:'badge'},x.outbound+' sortant'+(x.outbound>1?'s':'')):'',
    missed?h('span',{class:'badge crm-badge-bad'},missed+' sans réponse'):'',x.audios?h('span',{class:'badge'},'🎧 '+x.audios):''),
   x.prospect_id?h('span',{class:'crm-group-open'},clientLink(x.prospect_id,'Fiche')):''),calls);
  box.addEventListener('toggle',()=>{if(box.open&&!loaded)loadCalls();});
  return box;
 };
 const load=async(append=false)=>{
  const mine=++seq;if(!append)offset=0;message.textContent='Chargement…';
  try{
   const r=await api('/yeastar/recordings/all?'+params({group:group.checked?'1':'',offset}));if(mine!==seq)return;
   if(!append)body.replaceChildren();body.querySelector('.crm-yeastar-more')?.remove();
   body.append(...r.rows.map(x=>group.checked?groupRow(x):card(x,()=>load())));
   if(r.has_more)body.append(h('button',{class:'crm-yeastar-more',type:'button',onclick:()=>{offset+=50;load(true);}},group.checked?'Afficher les numéros suivants':'Afficher les appels précédents'));
   message.textContent=body.childElementCount?'':'Aucun appel pour ces critères.';
  }catch(e){if(mine===seq)message.textContent=e.message;}
 };
 let t;q.addEventListener('input',()=>{clearTimeout(t);t=setTimeout(()=>load(),350);});
 [dir,user,link,from,to,audio,group].forEach(e=>e.addEventListener('change',()=>load()));
 show(h('div',{class:'crm-page-head'},h('div',{},h('h2',{},'Enregistrements des appels'),
  h('p',{class:'muted'},'Tous les appels Yeastar reçus par le CRM, regroupés par numéro : ouvrez un numéro pour écouter ses appels. Réservé à l’administrateur et aux superviseurs. Les dates sont celles du standard.'))),
  h('div',{class:'card'},h('div',{class:'bar'},q,dir,user,link),h('div',{class:'bar'},h('label',{},'Du ',from),h('label',{},'au ',to),h('label',{},group,' Regrouper par numéro'),h('label',{},audio,' Seulement avec audio'))),
  message,body);
 load();
}
function yeastarSettingsCard(){
 const box=h('div',{class:'card crm-yeastar-settings'}),body=h('div'),message=h('p',{class:'muted',role:'status'});
 box.append(h('h3',{},'Téléphonie · Yeastar P550'),body,message);
 async function load(){try{
  const s=await api('/yeastar/settings');if(!box.isConnected)return;
  const url=h('input',{type:'url',value:s.url,placeholder:'https://erp.csmtaksit.dz:8088',autocomplete:'off'});
  const client=h('input',{value:s.client_id,autocomplete:'off'});
  const secret=h('input',{type:'password',autocomplete:'new-password',placeholder:s.has_secret?'Clé enregistrée · laisser vide pour conserver':'Clé secrète du client Yeastar'});
  const clear=h('input',{type:'checkbox'}),linkus=h('input',{type:'url',value:s.linkus_url,placeholder:'Adresse HTTPS de votre Client WEB',autocomplete:'off'});
  const enabled=h('input',{type:'checkbox',checked:s.enabled===true}),webhookSecret=h('input',{type:'password',autocomplete:'new-password',placeholder:s.has_webhook_secret?'Secret Webhook enregistré · laisser vide pour conserver':'Secret généré dans le Webhook Yeastar'});
  const selfSigned=h('input',{type:'checkbox',checked:s.allow_self_signed===true,'aria-label':'Autoriser le certificat autosigné'});
  const recordingsEnabled=h('input',{type:'checkbox',checked:s.recordings_enabled===true,'aria-label':'Récupérer automatiquement les audios'}),recordingsFolder=h('input',{value:s.recordings_folder||'yeastar-recordings',maxlength:64,'aria-label':'Dossier privé des audios'}),recordingsMax=h('input',{type:'number',min:1,max:64,value:s.recordings_max_mb||64,'aria-label':'Taille maximale audio en Mio'});
  const rows=h('div',{class:'crm-yeastar-extensions'}),associations=[];
  const addRow=(value={})=>{
   const select=h('select',{'aria-label':'Commercial'},h('option',{value:''},'— Choisir un commercial —'),...(me.commerciaux||[]).map(u=>h('option',{value:u.uid,selected:u.uid===value.uid},u.name)));
   if(value.uid&&!(me.commerciaux||[]).some(u=>u.uid===value.uid))select.append(h('option',{value:value.uid,selected:true},'Compte hors groupe : '+value.uid));
   const extension=h('input',{value:value.extension||'',inputmode:'numeric',maxlength:10,placeholder:'Ex. 1000','aria-label':'Extension Yeastar'}),row=h('div',{class:'bar'}),item={select,extension,row};
   row.append(h('label',{},'Commercial',select),h('label',{},'Extension',extension),h('button',{type:'button',onclick:()=>{associations.splice(associations.indexOf(item),1);row.remove();}},'Supprimer'));associations.push(item);rows.append(row);
  };
  (s.extensions||[]).forEach(addRow);
  const payload=()=>({url:url.value,client_id:client.value,secret:secret.value,clear_secret:clear.checked,linkus_url:linkus.value,enabled:enabled.checked,webhook_secret:webhookSecret.value,allow_self_signed:selfSigned.checked,recordings_enabled:recordingsEnabled.checked,recordings_folder:recordingsFolder.value,recordings_max_mb:Number(recordingsMax.value),extensions:associations.map(x=>({uid:x.select.value,extension:x.extension.value}))});
  let baseline=JSON.stringify(payload());watchEdits('yeastar-settings','Réglages Yeastar modifiés',()=>box.isConnected&&JSON.stringify(payload())!==baseline);
  const save=h('button',{type:'button',class:'primary',onclick:async()=>{
   save.disabled=true;message.textContent='Enregistrement…';try{
    const result=await api('/yeastar/settings',{method:'POST',body:payload()});secret.value='';webhookSecret.value='';clear.checked=false;refreshYeastarRuntime();
    secret.placeholder=result.has_secret?'Clé enregistrée · laisser vide pour conserver':'Clé secrète du client Yeastar';baseline=JSON.stringify(payload());
    message.textContent='Réglages enregistrés. '+(result.has_secret?'Clé secrète conservée chiffrée.':'Aucune clé enregistrée.');
   }catch(e){message.textContent=e.message;}finally{save.disabled=false;}
  }},'Enregistrer les réglages Yeastar');
  body.replaceChildren(h('p',{class:'muted'},'Activez Yeastar pour appeler depuis les fiches. Gardez Linkus Desktop ou Web connecté à votre extension pour répondre et utiliser votre casque.'),
   h('div',{class:'g2'},h('label',{},'Adresse HTTPS du P550',url),h('label',{},'ID du client API',client),h('label',{},'Clé secrète du client API',secret),h('label',{},'Adresse Linkus Web (facultative)',linkus)),
   h('label',{},enabled,' Activer les appels Yeastar dans Call CRM'),h('label',{},clear,' Supprimer la clé enregistrée'),
   h('p',{class:'muted'},'Utilisez l’adresse de base, sans /integration/api. Un changement d’adresse ou d’ID client efface l’ancienne clé : saisissez-la à nouveau. La clé n’est jamais renvoyée au navigateur.'),
   h('label',{},selfSigned,' Autoriser le certificat autosigné (temporaire)'),
   h('p',{class:'muted'},'Cette option désactive la vérification du certificat pour les requêtes du connecteur Yeastar uniquement. HTTPS reste obligatoire, mais l’identité du P550 ne sera plus vérifiée. Limitez le port 8088 à l’IP publique du VPS et décochez cette option après installation d’un certificat valide.'),
   h('h4',{},'Extensions des commerciaux'),rows,h('button',{type:'button',onclick:()=>addRow()},'+ Associer un commercial'),
   h('h4',{},'Récupération automatique des enregistrements'),h('label',{},recordingsEnabled,' Récupérer automatiquement les audios dans Nextcloud'),
   h('div',{class:'g2'},h('label',{},'Dossier privé des audios',recordingsFolder),h('label',{},'Taille maximale par audio (Mio, 1 à 64)',recordingsMax)),
   h('p',{class:'muted'},'La connexion API ci-dessus est réutilisée. Le serveur Nextcloud récupère les fichiers via Yeastar ; aucun accès au partage Windows n’est nécessaire. Le cron Nextcloud doit être actif.'),
   h('p',{class:'muted'},'Le dossier appartient au stockage privé de Call CRM ; écoute et téléchargement depuis les fiches clients. Un changement de dossier concerne les nouveaux appels ; les anciens audios restent accessibles. Les numéros inconnus ou ambigus sont réservés aux responsables pour rattachement.'),
   h('p',{class:'muted'},'Une extension unique par commercial, par exemple 1029.'),h('h4',{},'Appels entrants · Webhook signé'),h('label',{},'Adresse à copier dans le P550 (méthode POST)',h('input',{readonly:true,value:new URL(API+'/yeastar/webhook',window.location.origin).href})),h('label',{},'Secret du Webhook Yeastar (distinct de la clé API)',webhookSecret),h('p',{class:'muted'},'Dans le P550 : Intégrations → API → Push Webhook. Sélectionnez les événements 30011 (état des appels) et 30012 (fin d’appel et enregistrement), copiez ici le secret généré par Yeastar, puis enregistrez. Activez la surveillance des postes et trunks concernés.'),h('div',{class:'bar'},save,h('button',{type:'button',onclick:async e=>{const b=e.currentTarget;if(JSON.stringify(payload())!==baseline){message.textContent='Enregistrez vos modifications avant le test.';return;}b.disabled=true;message.textContent='Test de connexion…';try{await api('/yeastar/test',{method:'POST'});message.textContent='Authentification Yeastar réussie.';}catch(error){message.textContent=error.message;}finally{b.disabled=false;}}},'Tester la connexion Yeastar')));
 }catch(e){message.textContent=e.message;}}setTimeout(load,0);return box;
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

const show = (...n) => {
  dirtyChecks.clear();
  if (whatsappOnly) {
    root.replaceChildren(h('main',{class:'crm-wa-only-page'}, ...n.flat()));
    return;
  }
  root.classList.add('crm-workspace'); root.replaceChildren(nav(), h('div', {class:'crm-main'}, workspaceHeader(), h('div', {class:'crm-page'}, ...n.flat()))); paintCounters(); paintWa(); if (typeof paintMissedBadge === 'function') paintMissedBadge(); };
let CNT = {overdue:0, today:null, goal:0};
/** Badge des rappels en retard + progression de l'objectif quotidien (commerciaux). */
async function paintCounters() {
  try { CNT = await apiShared('/counters'); } catch (e) { return; }
  const btn = root.querySelector('.dossier-states button[data-k="rappels"]');
  if (btn) { btn.querySelector('.ovd')?.remove(); if (CNT.overdue) btn.append(h('span', {class:'ovd', title:'Rappels en retard'}, String(CNT.overdue))); }
  const g = root.querySelector('.goal');
  if (g && CNT.goal && CNT.today !== null) {
    const pc = Math.min(100, Math.round(100 * CNT.today / CNT.goal));
    g.replaceChildren('🎯 Aujourd’hui : ' + CNT.today + ' / ' + CNT.goal + ' appels', h('span', {class:'gbar'}, h('span', {style:'width:' + pc + '%'})));
  }
}
function workspaceHeader() {
  if (me.role !== 'commercial') return '';
  return h('header',{class:'crm-session-header'},h('div',{class:'crm-session-actions'},
    me.prefs?.goal?h('span',{class:'goal muted'}):'',presenceControl()));
}
function nav() {
  const icon = key => {
    const paths = {
      search:['M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0','m14.5 14.5 6 6'],
      qualite:['m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z'],
      rapport:['M4 20h16','M7 16V10','M12 16V5','M17 16v-6'],
      parcours:['M5 3h10l4 4v14H5z','M8 10h8m-8 4h8m-8 4h5'],
      evaluations:['M9 11l3 3 8-8','M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9'],
      neglected:['M12 3a9 9 0 1 1-9 9 9 9 0 0 1 9-9','M12 7v5l3 2'],
      documents:['m8 12 7-7a4 4 0 0 1 6 6l-9 9a6 6 0 0 1-8-8l9-9','m7 13 7-7a2 2 0 0 1 3 3l-8 8'],
      journee:['M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4','M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0'],
      agenda:['M7 3v4m10-4v4M4 10h16','M5 5h14a1 1 0 0 1 1 1v14H4V6a1 1 0 0 1 1-1Z','m8 15 2 2 5-5'],
      dossiers:['M3 7V5h6l2 2h10v13H3V7Z'],
      wa:['M20 11.5a8 8 0 0 1-11.8 7L3 20l1.5-5.2A8 8 0 1 1 20 11.5Z','M8 8c0 4 4 8 8 8l1-2-3-1-1 1-3-3 1-1-1-3-2 1Z'],
      sim:['M5 3h14v18H5Z','M8 6h8v4H8Z','M8 14h1m6 0h1m-8 3h1m6 0h1'],
      pilotage:['M4 3v18h17','M8 16v-4m5 4V8m5 8V5'],
      'mon-tableau':['M3 3h8v8H3z','M13 3h8v5h-8z','M13 10h8v11h-8z','M3 13h8v8H3z'],
      stats:['M4 3v18h17','M8 16v-4m5 4V8m5 8V5'],
      admin:['M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z','M9 3h6l.5 3 2.5 1 2.5-1 2 5-2.5 1v2l2.5 1-2 5-2.5-1-2.5 1-.5 3H9l-.5-3L6 19l-2.5 1-2-5L4 14v-2L1.5 11l2-5L6 7l2.5-1L9 3Z'],
      annonce:['M3 10v5h5l11 5V5L8 10H3Z','m8 15 2 6h3l-2-5M22 9v7'],
      enregistrements:['M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3Z','M5 11a7 7 0 0 0 14 0','M12 18v3'],
      manques:['M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z','m16 2 6 6m0-6-6 6'],
      commerciaux:['M9 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z','M2 21v-3a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v3','M17 4a4 4 0 0 1 0 7m2 3a5 5 0 0 1 3 4v3']
    };
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    for(const [name,value] of Object.entries({viewBox:'0 0 24 24',width:'19',height:'19',fill:'none',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false',class:'crm-nav-icon'}))svg.setAttribute(name,value);
    (paths[key]||paths.dossiers).forEach(d=>{const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',d);svg.append(p);});return svg;
  };

  const inDossiers = !!KINDS[tab], t = [];
  if (me.can.pilotage) t.push(['pilotage','Pilotage commercial']);
  if (me.can.analytics) t.push(['mon-tableau','Mon tableau de bord']);
  if (me.role === 'commercial') {
    if (!me.can.mask) t.push(['priorities','À traiter maintenant']);
    t.push(['journee','Ma journée']);
  }
  t.push(['agenda','Agenda'],['neglected','À relancer'],['search','Recherche']);
  t.push(['dossiers','Dossiers Clients']);
  if (['admin','superviseur','commercial'].includes(me.role)) t.push(['produits','Produits']);
  t.push(['wa','WhatsApp']);
  t.push(['sim','Simulateur cuisine'], ['bank-loan','Simulateur bancaire'], ['bank-compare','Comparateur bancaire']);
  t.push(['stats',me.can.all ? 'Statistiques' : 'Mes statistiques']);
  if (me.can.import || me.can.scripts || me.can.quality_grid || me.can.statuses || me.can.report_settings || me.can.duplicates) t.push(['admin','Administration']);
  if (me.can.call_history) t.push(['call-history','Historique des appels']);
  if (me.can.quality || me.can.quality_scope || me.can.satisfaction) t.push(['qualite','Qualité']);
  if (me.can.report) t.push(['rapport','Rapport']);
  if (me.can.prospect_journey) t.push(['parcours','Parcours des prospects']);
  if (me.can.ai_assistant) t.push(['assistant','Assistant IA']);
  if (me.can.catalogue_stats) t.push(['catalogues','Catalogues']);
  if (me.can.quality_mine) t.push(['evaluations','Mes évaluations']);
  if (['admin','superviseur'].includes(me.role)) t.push(['manques','Appels manqués'],['commerciaux','Commerciaux'],['documents','Pièces reçues'],['enregistrements','Enregistrements'],['annonce','Annonce']);
  if (me.role==='admin'||me.role==='superviseur'||me.can.report_settings) t.push(['gsheet-monitor','Suivi Google Sheets']);
  if (me.can.audit) t.push(['import-report','Rapport des imports']);
  const SEC = {priorities:'Travail','gsheet-monitor':'Gestion','import-report':'Gestion',pilotage:'Pilotage',catalogues:'Pilotage','mon-tableau':'Pilotage',qualite:'Pilotage',rapport:'Pilotage',parcours:'Pilotage',assistant:'Pilotage',evaluations:'Travail',journee:'Travail', agenda:'Travail', 'call-history':'Travail', neglected:'Travail', manques:'Pilotage', commerciaux:'Pilotage', search:'Clients', dossiers:'Clients', produits:'Clients', wa:'Clients', sim:'Outils', stats:'Outils', admin:'Gestion', documents:'Gestion', enregistrements:'Gestion', annonce:'Gestion'};
  const items = []; let last = '';
  for (const [key, label] of t) { const sec = SEC[key] || 'Outils'; if (sec !== last) { items.push(h('div', {class:'crm-nav-sec'}, sec)); last = sec; }
    items.push(h('button', {class:(key === 'dossiers' ? inDossiers : tab === key) ? 'on' : '', 'data-k':key,
      'aria-current':(key === 'dossiers' ? inDossiers : tab === key) ? 'page' : null, onclick:() => go(key)}, icon(key), h('span',{class:'crm-nav-label'},label))); }
  const who = me.name || (me.commerciaux || []).find(u => u.uid === me.uid)?.name || me.uid || '';
  const role = {admin:'Administrateur', superviseur:'Superviseur', commercial:'Commercial', lecture:'Consultation'}[me.role] || '';
  return h('aside', {class:'client-navigation crm-sidebar', 'aria-label':'Navigation CRM'},
    h('div', {class:'crm-brand'}, h('span', {class:'crm-brand-mark', 'aria-hidden':'true'}, window.OC&&OC.imagePath ? h('img', {src:OC.imagePath('callcrm','app.svg'), alt:'', width:22, height:22}) : 'C'), h('strong', {}, 'Call CRM')),
    h('button',{type:'button',class:'crm-global-search',onclick:()=>go('search'),
      'aria-label':'Rechercher un client ou un numéro','aria-keyshortcuts':'Control+K Meta+K'},
      h('span',{},'⌕ Recherche client'),h('kbd',{'aria-hidden':'true'},'Ctrl K')),
    h('div', {class:'nav', role:'navigation'}, items),
    h('div', {class:'crm-sidebar-note crm-sidebar-user'}, h('span', {class:'crm-avatar', 'aria-hidden':'true'}, (who.match(/[\p{L}\p{N}]+/gu) || ['?']).slice(0, 2).map(w => w[0]).join('').toUpperCase()),
      h('span', {}, h('strong', {}, who), h('small', {class:'muted'}, role))),
    h('div', {class:'crm-credit muted'}, 'By Rafik DAOUD'));
}
function go(k) { if(typeof canLeave==='function'&&!canLeave(()=>go(k)))return; if (k === 'dossiers') k = 'nouveaux'; if (k === 'sim') { openSim(null); return; } tab = k; if(k==='priorities'){prioritiesPage();return;} if(k==='gsheet-monitor'){gsheetMonitorPage();return;} if(k==='import-report'){assistantPage(true);return;} if(k==='documents'){show(h('h2',{},'Pièces reçues'),documentsCard());return;} if(k==='search'||k==='neglected'){discovery(k);return;} if(k==='call-history'){callHistoryPage();return;} if(k==='qualite'){qualityPage();return;} if(k==='rapport'){reportPage();return;} if(k==='parcours'){prospectJourneyPage();return;} if(k==='assistant'){assistantPage();return;} if(k==='catalogues'){catalogueStatsPage();return;} if(k==='analyses'){analysesPage();return;} if(k==='mon-tableau'){analysesPage('board');return;} if(k==='bank-loan'){bankLoanPage();return;} if(k==='bank-compare'){bankComparePage();return;} if(k==='produits'){show(h('h2',{},'Produits'),catalogBar(),productsCard());return;} if(k==='evaluations'){myEvaluationsPage();return;} if(k==='enregistrements'){recordingsPage();return;} if(k==='manques'){missedPage();return;} if(k==='agenda'){agenda();return;} if(k==='pilotage'){pilotagePage();return;} if (k === 'journee' && me.role === 'commercial') myDay(); else if (k === 'wa') waList(); else if (k === 'stats') stats(); else if (k === 'admin') admin(); else if (k === 'annonce') show(h('h2', {}, 'Annonce'), announcementCard()); else if (k === 'commerciaux') presenceBoard(); else list(k); }
/** Onglets des états de dossiers (au-dessus de la liste). */
function dossierTabs() {
  const states = TABS.slice(); if (me.can.all) states.push(['tous','Tous']);
  if(me.can.archive)states.push(['archives','Archivés']);
  return h('div', {class:'dossier-states crm-tabs', role:'group', 'aria-label':'États des dossiers clients'},
    states.map(([key,label]) => h('button', {class:tab === key ? 'on' : '', 'data-k':key, 'aria-pressed':String(tab === key), onclick:() => go(key)}, label)));
}
const modeOpts = none => [
  h('option', {value:'categorie'}, 'Par catégorie (groupe de chaque catégorie)'),
  h('option', {value:'auto'}, 'Équitablement (tous les commerciaux)'),
  me.groups.map(g => h('option', {value:'grp:' + g.id}, 'Tout vers le groupe ' + g.name)),
  none ? h('option', {value:''}, 'Non assignés') : ''].flat();
async function distribute(mode, out, uids) {
  out.textContent = '…';
  try { const r = await api('/distribute', {method:'POST', body:{mode, uids: uids || []}}); out.textContent = r.assigned + ' prospect(s) répartis.'; }
  catch (e) { out.textContent = e.message; }
}
function distButtons() {
  const out = h('span', {class:'muted'}), s = h('select', {}, modeOpts(false));
  return h('div', {class:'bar'}, s, h('button', {onclick: () => distribute(s.value, out)}, 'Répartir les non assignés'), out);
}

async function list(k) {
  const K = KINDS[k];
  const canSelect=me.can.assign||me.can.archive;
  sel.clear(); let rowsNow = [];
  const box = h('div', {}, skel());
  const q = h('input', {type:'search', placeholder:'Nom, téléphone, commentaire…', 'aria-label':'Rechercher dans les dossiers', value:filt.q});
  const bar = h('div', {class:'bar'}, q);
  let s, a, g, attrib;
  if (K.all || K.rappels) {
    const selectedStatus = K.rappels ? filt.callbackStatus : filt.status;
    const statuses = Object.entries(ST).filter(([key]) => !K.rappels || STD[key]?.callback);
    s = h('select', {'aria-label':'Statut du dossier'}, h('option', {value:''}, 'Tous les statuts'),
      statuses.map(([v,l]) => h('option', {value:v,selected:selectedStatus===v},l)));
    bar.append(s);
  }
  if (me.can.all) {
    a = multi('Commerciaux', me.commerciaux.map(u => ({v:u.uid, t:u.name})), (filt.user || filt.assigned || '').split('|'));
    g = multi('Groupes de commerciaux', (me.groups || []).map(group => ({v:group.id, t:group.name})), (filt.group || '').split('|'));
    attrib = h('select', {'aria-label':'Attribution'}, [['', 'Assignés et non assignés'], ['yes', 'Assignés'], ['no', 'Non assignés'], ['released', 'Remis en non assigné (déjà assignés)']]
      .map(([v, l]) => h('option', {value:v, selected: filt.attrib === v}, l)));
    bar.append(attrib, a.el, g.el);
  }
  const category = multi('Produits demandés', (me.options.c2 || []).map(c => ({v:c, t:c})), (filt.cat || '').split('|'));
  bar.append(category.el);
  const origin = multi('Sources', Object.entries(SOURCES).map(([v, t]) => ({v, t})), (filt.src || '').split('|'));
  bar.append(origin.el);
  const content = multi('Contenu', [{v:'pj', t:'Avec pièces jointes'}, {v:'wa', t:'Avec messages WhatsApp'}], (filt.has || '').split('|'));
  bar.append(content.el);
  const wilaya = multi('Wilayas',(me.options.c5||[]).map(v=>({v,t:v})),(filt.wilaya||'').split('|'));
  const emploi = multi('Types d’emploi',(me.options.c3||[]).map(v=>({v,t:v})),(filt.emploi||'').split('|'));
  const filterSelect=(label,options,value)=>h('select',{'aria-label':label},options.map(([key,text])=>
    h('option',{value:key,selected:key===value},text)));
  const recalls=filterSelect('Échéance du rappel',[
    ['',K.rappels?'Toutes les échéances':'Avec ou sans rappel'],
    ...(K.rappels?[]:[['scheduled','Rappels programmés'],['none','Sans rappel']]),
    ['late','Rappels en retard'],['future','Rappels à venir']
  ],filt.recall);
  const follow=filterSelect('Traitement',[['','Tous les traitements'],['done','Déjà traités'],['pending','Jamais traités']],filt.follow);
  const productState=filterSelect('Produit renseigné',[
    ['','Avec ou sans produit'],['yes','Produit renseigné'],['no','Produit manquant']
  ],filt.productState);
  const reasons=[...new Set(Object.values(STD).flatMap(status=>status.reason_options||[]))].sort((a,b)=>a.localeCompare(b,'fr'));
  const responseReason=filterSelect('Motifs de réponse',[
    ['','Tous les motifs de réponse'],['any','Avec un motif'],['none','Sans motif'],
    ...reasons.map(reason=>['r:'+reason,reason])
  ],filt.responseReason);
  bar.append(wilaya.el,emploi.el,recalls,follow,productState,responseReason);
  let page = 1, sequence = 0;
  // Commercial : ses dossiers, ceux des collègues dont il a décroché l'appel, ou les deux. Un rappel reste toujours chez le commercial de la fiche.
  const split = me.role === 'commercial' && !me.can.all && !K.rappels;
  const ownBar = split ? h('div', {class:'bar', role:'group', 'aria-label':'Dossiers affichés'}) : '';
  const paintOwn = c => { if (split) ownBar.replaceChildren(...[['mine','Mes dossiers', c && c.mine], ['shared','Dossiers de collègues', c && c.shared], ['all','Tous', c && c.mine + c.shared]]
    .map(([key, label, n]) => h('button', {type:'button', class: filt.own === key ? 'primary' : '', 'aria-pressed': String(filt.own === key), onclick: () => { filt.own = key; paintOwn(c); load(); }}, label + (c ? ' (' + n + ')' : '')))); };
  paintOwn(null);
  const SORTS = [['', 'Tri par défaut'], ['nom', 'Nom'], ['date', 'Date d’enregistrement'], ['modif', 'Dernière modification'], ['statut', 'Statut'], ['wilaya', 'Wilaya'], ['categorie', 'Catégorie'], ['source', 'Source'], ['appel', 'Dernier appel'], ['rappel', 'Date de rappel']];
  const so = h('select', {title:'Trier par'}, SORTS.map(([v, l]) => h('option', {value:v, selected: sortBy.k === v}, l)));
  const sd = h('button', {title:'Sens du tri', onclick: () => { sortBy.d = sortBy.d === 'asc' ? 'desc' : 'asc'; syncSort(); load(); }}, sortBy.d === 'asc' ? '↑ Croissant' : '↓ Décroissant');
  const syncSort = () => { so.value = sortBy.k; sd.textContent = sortBy.d === 'asc' ? '↑ Croissant' : '↓ Décroissant'; const nh = rowHead(!!canSelect, sortCol); head0?.replaceWith(nh); head0 = nh; };
  const sortCol = key => { sortBy.d = sortBy.k === key && sortBy.d === 'asc' ? 'desc' : 'asc'; sortBy.k = key; syncSort(); load(); };
  let head0 = null;
  so.addEventListener('change', () => { sortBy.k = so.value; syncSort(); load(); });
  bar.append(so, sd);
  const dateKeys=['registeredFrom','registeredTo','processedFrom','processedTo','recallFrom','recallTo'];
  const dates=dateKeys.map(key=>h('input',{type:'date',value:filt[key]}));
  const dateRanges=['Inscription','Traitement','Rappel'].map((label,i)=>
    h('div',{class:'bar'},h('label',{},label+' du ',dates[i*2]),h('label',{},'au ',dates[i*2+1])));
  const moreFilters=h('details',{class:'crm-more-filters',open:dates.some(input=>input.value)},
    h('summary',{},'Dates d’inscription, de traitement et de rappel'),dateRanges);
  const dts=(value,end=false)=>{
    if(!value)return '';
    const day=new Date(value+'T00:00:00');
    if(end)day.setDate(day.getDate()+1);
    return Math.floor(day.getTime()/1000);
  };
  const selAll = h('input', {type:'checkbox', title:'Tout cocher (page)', onchange: e => { rowsNow.forEach(x => e.target.checked ? sel.add(x.id) : sel.delete(x.id)); box.querySelectorAll('.rsel').forEach(c => { c.checked = e.target.checked; }); refreshSel(); }});
  const selCnt = h('span', {class:'muted'}), selMsg = h('span', {class:'muted'});
  const selTo = h('select', {}, h('option', {value:''}, 'Transférer vers…'), h('option', {value:'__none'}, 'Non assigné'), me.commerciaux.map(u => h('option', {value:u.uid}, u.name)));
  const selBtn = h('button', {class:'primary', onclick: async () => {
    if (!selTo.value) { selMsg.textContent = 'Choisissez le commercial destinataire.'; return; }
    const who = (me.commerciaux.find(u => u.uid === selTo.value) || {}).name || (selTo.value === '__none' ? 'Non assigné' : selTo.value);
    if (!confirm('Transférer ' + sel.size + ' prospect(s) vers « ' + who + ' » ?')) return;
    selMsg.textContent = '…';
    try { const r = await api('/transfer', {method:'POST', body:{ids:[...sel], to:selTo.value}}); sel.clear(); selMsg.textContent = '✔ ' + r.transferred + ' prospect(s) transféré(s).'; load(true); }
    catch (e) { selMsg.textContent = e.message; }
  }}, 'Transférer la sélection');
  const stTo = h('select', {}, h('option', {value:''}, 'Changer le statut en…'), Object.entries(ST).map(([v, l]) => h('option', {value:v}, l)));
  const stUn = h('label', {style:'white-space:nowrap'}, h('input', {type:'checkbox'}), ' puis non assignés');
  const stBtn = h('button', {onclick: async () => {
    if (!stTo.value) { selMsg.textContent = 'Choisissez le nouveau statut.'; return; }
    if (!confirm('Passer ' + sel.size + ' prospect(s) en « ' + ST[stTo.value] + ' »' + (stUn.firstChild.checked ? ' et les rendre non assignés' : '') + ' ? Les rappels prévus et le compteur de tentatives sont remis à zéro.')) return;
    selMsg.textContent = '…';
    try { const r = await api('/bulkstatus', {method:'POST', body:{ids:[...sel], to_status:stTo.value, assign_mode: stUn.firstChild.checked ? 'none' : 'keep'}}); sel.clear(); selMsg.textContent = '✔ ' + r.changed + ' prospect(s) mis à jour.'; load(true); }
    catch (e) { selMsg.textContent = e.message; }
  }}, 'Appliquer le statut');
  const archiveSelection=me.can.archive?h('button',{type:'button',disabled:true,onclick:async()=>{
    const ids=[...sel],archived=!K.archived;
    if(!ids.length||!confirm((archived?'Archiver ':'Réactiver ')+ids.length+' dossier(s) ?'))return;
    archiveSelection.disabled=true;
    try{
      const result=await api('/prospects/archive',{method:'POST',body:{ids,archived}});
      selMsg.textContent=result.changed+' dossier(s) '+(archived?'archivé(s)':'réactivé(s)')+
        (result.ignored?' · '+result.ignored+' sans changement':'')+'.';
      sel.clear();
      await load(true);
    }catch(error){selMsg.textContent=error.message;}
    finally{refreshSel();}
  }},K.archived?'Réactiver la sélection':'Archiver la sélection'):null;
  const selBar = canSelect?h('div',{class:'bar selbar'},h('label',{},selAll,' Tout cocher (page)'),selCnt,
    archiveSelection,me.can.assign&&!K.archived?[selTo,selBtn,stTo,stUn,stBtn]:[],selMsg):'';
  function refreshSel(){
    selCnt.textContent=sel.size+' sélectionné(s)';
    selBtn.disabled=!sel.size;stBtn.disabled=!sel.size;
    if(archiveSelection)archiveSelection.disabled=!sel.size;
    selAll.checked=!!rowsNow.length&&rowsNow.every(row=>sel.has(row.id));
  }
  const pst = 'justify-content:space-between;align-items:center;margin:8px 0';
  const pager = h('div', {class:'bar', style:pst}), pagerB = h('div', {class:'bar', style:pst});
  let lastQuery = null, exportQuery = null;
  const exportStatus=h('span',{class:'muted',role:'status'});
  const exportButton=me.can.export?h('button',{type:'button',disabled:true,onclick:async()=>{
    if(!exportQuery)return;
    exportButton.disabled=true;exportStatus.textContent='Préparation de l’export…';
    try{
      const response=await fetch(API+'/prospects/export?'+exportQuery,{headers:{requesttoken:tok()}});
      if(!response.ok){
        const error=await response.json().catch(()=>({}));
        throw new Error(error.error||'Export indisponible ('+response.status+').');
      }
      const blob=await response.blob();
      if(window.CRMApp?.saveFile){
        const reader=new FileReader();
        reader.onload=()=>window.CRMApp.saveFile('callcrm_dossiers.xlsx',String(reader.result).split(',')[1]);
        reader.readAsDataURL(blob);
      }else{
        const url=URL.createObjectURL(blob),link=h('a',{href:url,download:'callcrm_dossiers.xlsx'});
        document.body.append(link);link.click();link.remove();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
      }
      exportStatus.textContent='Export Excel prêt.';
    }catch(error){exportStatus.textContent=error.message;}
    finally{exportButton.disabled=!exportQuery;}
  }},'Exporter Excel'):null;
  const bulkSms = () => { if (!lastQuery) return; const query = {...lastQuery}; let expected = -1;
    smsDialog({title:'SMS aux clients de la sélection', intro:'Le même message est envoyé à tous les clients qui correspondent aux filtres affichés (toutes les pages). Les variables {prenom}, {nom} et {commercial} sont remplacées pour chacun.',
      preview: async (info, go) => { go.disabled = true; info.textContent = 'Calcul de la sélection…';
        try { const r = await api('/sms/bulk', {method:'POST', body:{...query, preview:1, text:'.'}}); expected = r.recipients;
          info.replaceChildren(h('strong', {}, r.recipients + ' destinataire' + (r.recipients > 1 ? 's' : '')), ' sur ' + r.clients + ' client(s)' + (r.invalid ? ' · ' + r.invalid + ' sans mobile valide' : '') + (r.duplicates ? ' · ' + r.duplicates + ' numéro(s) en double' : '')); }
        catch (e) { info.replaceChildren(h('span', {class:'err'}, e.message)); } },
      send: async text => { const pv = await api('/sms/bulk', {method:'POST', body:{...query, preview:1, text}});
        if (pv.recipients !== expected) throw new Error('La sélection a changé : fermez et rouvrez la fenêtre.');
        if (!confirm('Envoyer ce SMS à ' + pv.recipients + ' client(s) ? Cela représente environ ' + pv.billed + ' SMS facturés. Cette action ne peut pas être annulée.')) throw new Error('Envoi annulé.');
        const r = await api('/sms/bulk', {method:'POST', body:{...query, text, expected}});
        const fails = Object.entries(r.failed || {}).map(([k, v]) => v + ' × ' + k).join(' ; ');
        return '✔ ' + r.sent + ' SMS envoyé(s) sur ' + r.recipients + '.' + (fails ? ' Échecs : ' + fails : ''); }}); };
  const load = async (keep) => {
    const request=++sequence;
    if (keep !== true) { page = 1; sel.clear(); }
    lastQuery = null;
    exportQuery = null;
    if(exportButton)exportButton.disabled=true;
    filt = {...filt, q:q.value, status: K.all ? s.value : filt.status, callbackStatus: K.rappels ? s.value : filt.callbackStatus, attrib: attrib ? attrib.value : '', user:a ? a.values().join('|') : '', group:g ? g.values().join('|') : '', cat:category.values().join('|'), src:origin.values().join('|'), has:content.values().join('|')};
    Object.assign(filt,{wilaya:wilaya.values().join('|'),emploi:emploi.values().join('|'),follow:follow.value,productState:productState.value,responseReason:responseReason.value});
    if(!K.rappels||recalls.value||!['scheduled','none'].includes(filt.recall))filt.recall=recalls.value;
    dateKeys.forEach((key,i)=>{filt[key]=dates[i].value;});
    const p = new URLSearchParams({q:filt.q, archived:K.archived?'1':'', status: K.status || (K.rappels ? filt.callbackStatus : K.all ? filt.status : ''),
      attrib:filt.attrib,user:filt.user,group:filt.group,cat:filt.cat,src:filt.src,has:filt.has,
      own:split?filt.own:'',rappels:K.rappels?1:'',recall:recalls.value,follow:follow.value,product_state:productState.value,response_reason:filt.responseReason,
      wilaya:filt.wilaya,emploi:filt.emploi,asc:K.asc?1:'',
      reg_from:dts(dates[0].value),reg_to:dts(dates[1].value,true),
      proc_from:dts(dates[2].value),proc_to:dts(dates[3].value,true),
      cb_from:dts(dates[4].value),cb_to:dts(dates[5].value,true),
      sort:sortBy.k, dir:sortBy.d, paged:1, limit:pageSize, offset:(page - 1) * pageSize});
    try {
      const r = await api('/prospects?' + p);
      if(request!==sequence||!box.isConnected)return;
      const pages = pageSize ? Math.max(1, Math.ceil(r.total / pageSize)) : 1;
      if (page > pages) { page = pages; return load(true); }
      lastQuery = Object.fromEntries([...p].filter(([key]) => !['paged','limit','offset','sort','dir'].includes(key)));
      exportQuery = new URLSearchParams({...lastQuery,sort:p.get('sort'),dir:p.get('dir')});
      if(exportButton)exportButton.disabled=false;
      paintOwn(r.own);
      rowsNow = r.rows; ficheList = {ids: r.rows.map(x => String(x.id)), offset: (page - 1) * (pageSize || 0), total: r.total};
      box.replaceChildren(...(r.rows.length ? r.rows.map(x => row(x, canSelect ? refreshSel : null)) : [h('div', {class:'empty'}, h('strong', {}, 'Rien à traiter ici'), h('div', {class:'muted'}, 'Aucun prospect ne correspond à ce filtre.'))]));
      refreshSel();
      const go2 = n => { page = n; load(true); window.scrollTo(0, 0); };
      const from = r.total ? (page - 1) * (pageSize || 0) + 1 : 0, to = pageSize ? Math.min(page * pageSize, r.total) : r.total;
      const mk = () => [
        h('span', {class:'muted'}, from + '–' + to + ' sur ' + r.total + ' dossier' + (r.total > 1 ? 's' : '') + (!pageSize && r.total > 5000 ? ' (5000 premiers affichés)' : '')),
        h('span', {class:'crm-pager'}, h('button', {'aria-label':'Page précédente', disabled: page <= 1, onclick: () => go2(page - 1)}, '‹'), h('span', {class:'muted'}, 'Page ' + page + ' / ' + pages),
          h('button', {'aria-label':'Page suivante', disabled: page >= pages, onclick: () => go2(page + 1)}, '›'), ' ',
          h('select', {onchange: e => { pageSize = Number(e.target.value); try { localStorage.setItem('callcrm_ps2', String(pageSize)); } catch (x) {} load(); }},
            [5, 10, 20, 0].map(n => h('option', {value:n, selected: n === pageSize}, n ? n + ' par page' : 'Tout'))))];
      pager.replaceChildren(...mk()); pagerB.replaceChildren(...mk());
    } catch (e) { if(request===sequence&&box.isConnected)box.replaceChildren(h('p', {class:'err'}, e.message)); }
  };
  const selects=[q,s,attrib,recalls,follow,productState,responseReason,...dates].filter(Boolean);
  const menus=[a,g,category,origin,content,wilaya,emploi].filter(Boolean);
  [...selects,...menus.map(menu=>menu.el)].forEach(field=>field.addEventListener('change',()=>load()));
  bar.append(h('button',{type:'button',onclick:()=>{
    for(const field of selects)field.value='';
    for(const menu of menus)menu.clear();
    filt.recall='';
    load();
  }},'Réinitialiser les filtres'));
  bar.classList.add('crm-filters');
  const head = h('div', {class:'crm-page-head'}, h('div', {}, h('h2', {}, K.t), h('p', {class:'muted'}, K.asc ? 'Du plus ancien au plus récent.' : 'Cliquez sur un client pour ouvrir sa fiche.')),
    (me.can.create || me.sms?.bulk || exportButton) ? h('div', {class:'crm-page-actions'}, exportButton||'',exportButton?exportStatus:'', me.sms?.bulk && !K.archived ? h('button', {onclick: bulkSms}, '✉ SMS à la sélection') : '', me.can.create && !K.archived ? h('button', {class:'primary', onclick: () => addForm()}, '+ Nouveau client') : '') : '');
  head0 = rowHead(!!canSelect, sortCol);
  const listCard = h('div', {class:'card crm-list'}, head0, box, pagerB);
  const gridTools = listGridColumns(listCard);
  show(head, dossierTabs(), me.can.assign && K.all && !K.archived ? distButtons() : '', ownBar, bar, moreFilters, selBar, gridTools, listCard); load();
}
/** Liste des dossiers (grille) : colonnes affichables / masquables et redimensionnables, réglages gardés dans le navigateur. */
const LIST_COLS = [['cell-who', 'Client', 'minmax(200px,2.2fr)', true], ['cell-w', 'Wilaya', 'minmax(90px,1fr)'], ['cell-c', 'Produit', 'minmax(110px,1.2fr)'],
  ['cell-s', 'État', '178px'], ['cell-reason', 'Motifs de réponse', 'minmax(150px,1fr)'], ['cell-cb', 'Rappel', 'minmax(120px,1.2fr)'], ['cell-d', 'Inscrit le', '110px'],
  ['cell-m', 'Modifié le', '130px'], ['cell-t', 'Traité par', 'minmax(110px,1fr)'], ['cell-owner', 'Assigné à', 'minmax(130px,1fr)'], ['cell-ab', 'Assigné par', 'minmax(110px,1fr)'], ['cell-at', 'Assigné le', '130px'], ['cell-src', 'Source', 'minmax(110px,1fr)'], ['cell-act', 'Actions', '84px', true]];
function listGridColumns(card) {
  let st = tblStore.get('dossiers', {hidden: [], widths: {}});
  const save = () => tblStore.set('dossiers', st);
  const apply = () => {
    const cols = LIST_COLS.filter(([c]) => !st.hidden.includes(c)).map(([c, , def]) => st.widths[c] ? st.widths[c] + 'px' : def).join(' ');
    card.style.setProperty('--crm-cols', cols);
    // Largeur minimale d'une ligne (colonnes visibles + espaces + case à cocher) : au-delà de l'écran, la liste défile horizontalement.
    const vis = LIST_COLS.filter(([c]) => !st.hidden.includes(c)), px = d => Number((/(\d+)px/.exec(String(d)) || [0, 0])[1]);
    card.style.setProperty('--crm-min', (vis.reduce((a, [c, , def]) => a + (st.widths[c] || px(def)), 0) + 12 * vis.length + 24 + 32) + 'px');
    LIST_COLS.forEach(([c]) => card.classList.toggle('hide-' + c, st.hidden.includes(c)));
  };
  const menu = h('div', {class:'crm-tbl-menu'});
  LIST_COLS.forEach(([c, label, , fixed]) => { if (fixed) return;
    const box = h('input', {type:'checkbox', checked: !st.hidden.includes(c)});
    box.addEventListener('change', () => { st.hidden = box.checked ? st.hidden.filter(x => x !== c) : [...st.hidden, c]; save(); apply(); });
    menu.append(h('label', {}, box, ' ' + (c === 'cell-w' ? fieldLabel('c5', 'Wilaya') : c === 'cell-c' ? fieldLabel('c2', 'Produit') : label)));
  });
  // Poignées dans l'en-tête de la grille (recréé à chaque tri) : on les remet à chaque changement.
  const grips = () => { const head = card.querySelector('.crm-row-head'); if (!head || head.dataset.grips) return; head.dataset.grips = '1';
    LIST_COLS.forEach(([c, label]) => { const cell = head.querySelector('.' + c); if (!cell || c === 'cell-act') return;
      cell.classList.add('crm-tbl-th');
      const grip = h('span', {class:'crm-tbl-grip', role:'separator', 'aria-orientation':'vertical', tabindex:0, 'aria-label':'Largeur de la colonne ' + label});
      const start = x0 => { const w0 = cell.getBoundingClientRect().width;
        const move = ev => { const x = ev.touches ? ev.touches[0].clientX : ev.clientX; st.widths[c] = Math.max(60, Math.round(w0 + x - x0)); apply(); if (ev.cancelable) ev.preventDefault(); };
        const stop = () => { ['mousemove', 'touchmove'].forEach(e => document.removeEventListener(e, move)); ['mouseup', 'touchend'].forEach(e => document.removeEventListener(e, stop)); save(); };
        document.addEventListener('mousemove', move); document.addEventListener('touchmove', move, {passive:false}); document.addEventListener('mouseup', stop); document.addEventListener('touchend', stop); };
      grip.addEventListener('mousedown', e => { e.preventDefault(); e.stopPropagation(); start(e.clientX); });
      grip.addEventListener('touchstart', e => { e.stopPropagation(); start(e.touches[0].clientX); }, {passive:true});
      grip.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); });
      grip.addEventListener('keydown', e => { if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        st.widths[c] = Math.max(60, (st.widths[c] || Math.round(cell.getBoundingClientRect().width)) + (e.key === 'ArrowRight' ? 20 : -20)); save(); apply(); e.preventDefault(); });
      cell.append(grip);
    }); };
  new MutationObserver(grips).observe(card, {childList: true}); setTimeout(grips, 0);
  apply();
  return h('div', {class:'crm-tbl-tools'}, h('details', {class:'crm-tbl-cols'}, h('summary', {}, 'Colonnes'), menu),
    h('button', {type:'button', onclick: () => { st.widths = {}; save(); apply(); }}, 'Largeurs par défaut'));
}
async function addForm(preset = {}, note = '', origin = '', callId = '') {
  const msg = h('div', {class:'err'});
  const asg = me.can.assign ? h('label', {style:'display:block;margin:5px 0'}, h('span', {class:'muted'}, 'Assigner à'),
    h('select', {'data-k':'assigned_to', style:'width:100%;box-sizing:border-box'}, h('option', {value:''}, 'Non assigné'), me.commerciaux.map(u => h('option', {value:u.uid}, u.name)))) : '';
  const box = h('div', {class:'card crm-new-client'}, h('h3', {style:'margin-top:0'}, 'Nouveau client'),
    note ? h('p', {class:'muted'}, note) : '',
    fieldsGrid(preset, false), asg,
    h('button', {class:'primary', style:'margin-top:8px', onclick: async e => {
      msg.textContent = ''; e.target.disabled = true;
      try {
        const r = await api('/prospects', {method:'POST', body: origin ? {...collect(box), origin} : collect(box)});
        if(callId)callBusy={pid:String(r.id),callId,until:Date.now()+20*60000};
        detail(r.id);
      }
      catch (x) { msg.textContent = x.message; e.target.disabled = false; }
    }}, 'Enregistrer'), msg);
  const phIn = box.querySelector('[data-k="phone"]');
  if (phIn) {
    const w = h('div', {class:'err'}); phIn.after(w);
    phIn.addEventListener('change', async () => {
      w.replaceChildren();
      if (!phIn.value.trim()) return;
      try {
        const r = await api('/duplicate?phone=' + encodeURIComponent(phIn.value));
        if (r.exists) w.replaceChildren('⚠ Ce numéro existe déjà' + (r.name ? ' : « ' + r.name + ' »' + (r.assigned ? ' (assigné à ' + r.assigned + ')' : ' (non assigné)') : ' (fiche d’un autre commercial)') + '. ',
          r.id ? h('a', {href:'#', onclick: e => { e.preventDefault(); detail(r.id); }}, 'Ouvrir la fiche') : '');
      } catch (e) {}
    });
  }
  show(h('button', {onclick: () => go(tab)}, '← Retour'), box);
}
const skel = () => [1, 2, 3, 4].map(() => h('div', {class:'skel'}));
const fieldLabel = (k, d) => ((me.fields || []).find(f => f.key === k) || {}).label || d;
function row(r, onSel) {
  const late = !r.archived_at && r.callback_at && Number(r.callback_at) < Date.now() / 1000 && STD[r.status] && STD[r.status].callback;
  const ck = onSel ? h('input', {type:'checkbox', class:'rsel', 'aria-label':'Sélectionner ' + nm(r), checked: sel.has(r.id), onclick: e => { e.stopPropagation(); e.target.checked ? sel.add(r.id) : sel.delete(r.id); onSel(); }}) : '';
  const tel = !r.archived_at && r.phone && me.can.call;
  const owner = r.assigned_to
    ? r.assigned_to_name || (me.commerciaux || []).find(user => user.uid === r.assigned_to)?.name || (r.assigned_to === me.uid ? me.name : '') || r.assigned_to
    : 'Non assigné';
  // Le lien ☎ garde son comportement (Yeastar ou tel:) et ouvre aussi la fiche pour saisir le résultat ; WhatsApp n'ouvre que WhatsApp.
  return h('div', {class:'row' + (late ? ' overdue' : ''), onclick: e => { if (e.target.closest('input, a.wa')) return; detail(r.id); }},
    ck ? h('div', {class:'cell-ck'}, ck) : '',
    h('div', {class:'cell-who'}, h('div', {class:'av'}, (nm(r).match(/[\p{L}\p{N}]+/gu) || ['?']).slice(0, 2).map(w => w[0]).join('').toUpperCase()),
      h('div', {class:'main'}, h('strong', {}, nm(r)), h('div', {class:'muted'}, r.phone || 'Sans numéro'), r.shared_at === undefined ? '' : h('div', {class:'muted crm-colleague'}, '👥 ' + (r.assigned_to ? 'Dossier de ' + owner : 'Non attribué') + (r.shared_at ? ' · vous avez répondu le ' + fmtD(r.shared_at) : '')))),
    h('div', {class:'cell cell-w'}, r.c5 || '—'),
    h('div', {class:'cell cell-c muted'}, r.c2 || '—'),
    h('div', {class:'cell cell-s side'}, badge(r.status)),
    h('div', {class:'cell cell-reason',title:r.response_reason||''},r.response_reason||'—'),
    h('div', {class:'cell cell-cb' + (late ? ' late' : '')}, r.callback_at ? (late ? 'En retard · ' : '') + fmt(Number(r.callback_at)) : '—'),
    h('div', {class:'cell cell-d muted', title: Number(r.last_call_at) ? 'Traité le ' + fmt(Number(r.last_call_at)) : 'Jamais traité'}, fmtD(r.created_at)),
    h('div', {class:'cell cell-m muted'}, Number(r.modified_at) ? fmt(Number(r.modified_at)) : '—'),
    h('div', {class:'cell cell-t'}, r.handled_name || '—'),
    h('div', {class:'cell cell-owner', title:owner},
      h('span', {class:'crm-owner-label'}, 'Assigné à · '), owner),
    h('div', {class:'cell cell-ab'}, r.assigned_to && r.assigned_by_name || '—'),
    h('div', {class:'cell cell-at muted'}, r.assigned_to && Number(r.assigned_at) ? fmt(Number(r.assigned_at)) : '—'),
    h('div', {class:'cell cell-src'}, srcBadge(r) || '—'),
    h('div', {class:'cell cell-act'},
      tel ? h('a', {class:'crm-row-btn call', href:'tel:' + r.phone, title:'Appeler ' + r.phone, 'aria-label':'Appeler ' + nm(r)}, '☎') : '',
      tel ? h('button', {type:'button',class:'crm-row-btn wa',onclick:e=>{e.stopPropagation();openCrmWhatsApp(r,()=>go(tab));},title:'WhatsApp dans le CRM','aria-label':'WhatsApp ' + nm(r)}, '💬') : ''));
}
/** En-tête du tableau ; avec onSort, les titres trient la liste (2e clic : ordre inverse). */
function rowHead(withCk, onSort) {
  const col = (cls, label, key) => {
    if (!onSort || !key) return h('div', {class:cls}, label);
    const on = sortBy.k === key, arrow = on ? (sortBy.d === 'asc' ? ' ↑' : ' ↓') : '';
    return h('div', {class:cls, 'aria-sort': on ? (sortBy.d === 'asc' ? 'ascending' : 'descending') : 'none'},
      h('button', {type:'button', class:'sort-heading' + (on ? ' on' : ''), title:'Trier par ' + label.toLowerCase(), onclick: () => onSort(key)}, label + arrow));
  };
  return h('div', {class:'row crm-row-head'}, withCk ? h('div', {class:'cell-ck'}) : '', col('cell-who', 'Client', 'nom'),
    col('cell cell-w', fieldLabel('c5', 'Wilaya'), 'wilaya'), col('cell cell-c', fieldLabel('c2', 'Produit'), 'categorie'), col('cell cell-s', 'État', 'statut'), col('cell cell-reason', 'Motifs de réponse', 'motif'),
    col('cell cell-cb', 'Rappel', 'rappel'), col('cell cell-d', 'Inscrit le', 'date'),
    col('cell cell-m', 'Modifié le', 'modif'), col('cell cell-t', 'Traité par', 'traitepar'), col('cell cell-owner', 'Assigné à', 'titulaire'), col('cell cell-ab', 'Assigné par', 'assignepar'), col('cell cell-at', 'Assigné le', 'assigne'), col('cell cell-src', 'Source', 'source'), h('div', {class:'cell cell-act'}));
}

/** Note non modifiable : tentatives sans succès (réponses « avec date de rappel »), avec date et heure exactes. */
function attemptsBox(calls) {
  const a = (calls || []).filter(c => STD[c.result] && STD[c.result].callback).sort((x, y) => Number(x.created_at) - Number(y.created_at));
  if (!a.length) return '';
  const max = me.max_callbacks || 0;
  return h('div', {class:'card', style:'background:var(--color-background-dark,#f3f3f3);margin:8px 0', title:'Note automatique, non modifiable'},
    h('strong', {}, '🔒 Tentatives de rappel : ' + a.length + (max ? ' / ' + max : '')),
    ...a.map((c, i) => h('div', {}, 'Appel ' + (i + 1) + ' : ' + fmtS(Number(c.created_at)) + ' — ' + ST[c.result] + (c.reason ? ' — ' + c.reason : ''))),
    max && a.length >= max ? h('div', {class:'err'}, 'Limite atteinte.') : '');
}
function callHistoryEntry(c) {
  return h('div', {class:'card call-history-entry'}, h('strong', {}, ST[c.result] || c.result), ' — ', fmt(Number(c.created_at)),
    c.reason ? h('div', {}, 'Motif : ' + c.reason) : '', c.note ? h('div', {class:'call-history-note'}, c.note) : '',
    c.callback_at ? h('div', {class:'muted'}, 'Rappel prévu : ' + fmt(Number(c.callback_at))) : '');
}

async function detail(id) {
  if(!canLeave(()=>detail(id)))return;
  let d;
  try { d = await api('/prospects/' + id); } catch (e) { return show(h('p', {class:'err'}, e.message)); }
  const p = d.prospect;
  let sel = null;
  const note = h('textarea', {rows:2, placeholder:'Note'});
  const cb = h('input', {type:'datetime-local'});
  const P = me.prefs || {};
  const reason = h('select', {}, h('option', {value:''}, '— Motif (obligatoire) —'), (P.reasons || []).map(x => h('option', {value:x}, x)));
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
  const cbHint = (winA !== null && winB !== null ? 'Plage autorisée : ' + P.cb_from + ' – ' + P.cb_to : '') + (gap ? (winA !== null ? ' · ' : '') + 'espacement minimum : ' + gap + ' min' : '');
  const checkCb = () => {
    if (!cb.value) return 'Date et heure de rappel obligatoires';
    const t = new Date(cb.value).getTime();
    if (gap && t < Date.now() + gap * 60000 - 120000) return 'Le rappel doit être programmé au moins ' + gap + ' min après l’appel.';
    if (winA !== null && winB !== null) { const d = new Date(t), m = d.getHours() * 60 + d.getMinutes(); if (m < winA || m > winB) return 'Rappel hors de la plage autorisée (' + P.cb_from + ' – ' + P.cb_to + ').'; }
    return '';
  };
  const pick = r => {
    selectTab(0);
    sel = r;
    document.querySelectorAll('#callcrm .res button').forEach(b => b.classList.toggle('on', b.dataset.r === r));
    const needCb = !!(STD[r] && STD[r].callback);
    note.placeholder = STD[r] && STD[r].note ? 'Note (obligatoire)' : 'Note (facultatif)';
    const needRs = !!(STD[r] && STD[r].reason) || !!STD[r]?.reason_options?.length;
    reason.replaceChildren(h('option',{value:''},STD[r]?.reason?'— Motif obligatoire —':'— Motif facultatif —'),...(STD[r]?.reason_options||[]).map(x=>h('option',{value:x},x)));
    reason.hidden=true; const reasonButtons=h('div',{class:'crm-reason-options'},(STD[r]?.reason_options||[]).map(value=>h('button',{type:'button',onclick:e=>{reason.value=value;reasonButtons.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b===e.currentTarget));}},value)));
    if (needCb && !cb.value) inMin(60);
    form.replaceChildren(needRs ? h('div', {style:'margin:0 0 6px'}, reason, reasonButtons) : '', note,
      needCb ? h('p', {}, 'Date et heure de rappel :') : '',
      needCb ? h('div', {class:'shortcuts'}, h('button', {onclick: () => inMin(60)}, 'Dans 1 h'), h('button', {onclick: () => inMin(120)}, 'Dans 2 h'), h('button', {onclick: () => inMin(240)}, 'Dans 4 h'), h('button', {onclick: tomorrow}, 'Demain')) : '',
      needCb ? cb : '', needCb && cbHint ? h('div', {class:'muted'}, cbHint) : '',
      h('div', {class:'crm-outcome-actions'}, h('button', {class:'primary', onclick:()=>save(false)}, 'Enregistrer'),
        h('button', {onclick:()=>save(true)}, 'Enregistrer et client suivant →')), msg);
    form.style.display = '';
  };
  const next = async () => {
    if (sessionNext(true)) return;
    tab = 'nouveaux';
    try {
      const rows = await api('/prospects?' + new URLSearchParams({status:'nouveau', asc:1, own:'mine'}));
      const n = rows.find(r => String(r.id) !== String(id));
      if (n) return detail(n.id);
    } catch (e) {}
    list('nouveaux');
  };
  let savingOutcome=false;
  const save = async (advance=true) => {
    if(savingOutcome)return;
    savingOutcome=true;
    msg.textContent = '';
    try {
      const needCb = !!(STD[sel] && STD[sel].callback);
      if (needCb) { const e1 = checkCb(); if (e1) { msg.textContent = e1; return; } }
      if (STD[sel] && STD[sel].reason && !reason.value) { msg.textContent = 'Un motif est obligatoire pour « ' + ST[sel] + ' ».'; return; }
      const body = {result:sel, note:note.value, reason: reason.value, at: Math.floor(Date.now() / 1000), callback_at: needCb && cb.value ? Math.floor(new Date(cb.value).getTime() / 1000) : null};
      if(callBusy.pid===String(id)&&callBusy.callId&&Date.now()<callBusy.until)body.yeastar_call_id=callBusy.callId;
      try { const r = await api('/prospects/' + id + '/call', {method:'POST', body}); if (r && r.auto_closed) alert('Limite de ' + r.max + ' tentative(s) atteinte : ce prospect est passé automatiquement en « ' + (ST.faux_numero || 'Injoignable / faux numéro') + ' ».'); }
      catch (e) {
        if (!e.offline) throw e;
        queueCall(id, body);sel=null;dirtyChecks.delete('call');callDone();
        form.replaceChildren(h('p', {}, '✔ Appel enregistré sur cet appareil (hors ligne). Il sera envoyé automatiquement au retour de la connexion.'),
          h('button', {class:'primary', onclick: () => go('nouveaux')}, 'Revenir à la liste'));
        return;
      }
      sel=null;dirtyChecks.delete('call');callDone();
      form.style.display='none';
      if(advance)await next();else await detail(id);
    } catch (e) {
      const changed = !e.offline && await refreshStatuses();
      if (changed && RES.includes(sel)) pick(sel); // la note et la date de rappel sont conservées
      msg.textContent = e.offline ? 'Connexion indisponible.' : changed ? 'Les statuts ou les motifs ont été modifiés par un responsable : la liste est à jour, choisissez de nouveau le motif puis enregistrez.' : e.message;
    }
    finally{savingOutcome=false;}
  };
  const ro = !me.can.call;
  const imsg = h('div', {class:'err'});
  const visF = (me.fields || []).filter(f => !f.hidden), shown = v => Array.isArray(v) ? v.join(', ') : String(v ?? '');
  const view = h('div', {class:'crm-info-view'});
  const paintView = () => {
    const pairs = visF.filter(f => f.type !== 'textarea').map(f => [f.label, shown(fval(p, f))]).filter(([, v]) => v.trim());
    const notes = visF.filter(f => f.type === 'textarea').map(f => [f.label, shown(fval(p, f))]).filter(([, v]) => v.trim());
    view.replaceChildren(h('dl', {class:'crm-client-strip-fields'}, [...pairs,['Inscrit le',fmt(Number(p.created_at))]]
      .map(([label,value])=>h('div',{},h('dt',{},label),h('dd',{},value)))),
      ...notes.map(([k, v]) => h('div', {class:'crm-note', title:k}, v)));
  };
  paintView();
  const edit = h('div', {class:'crm-info-edit'});
  const infoBody=ro?view:edit;
  infoBody.id='client-info-body';
  const toggleInfo=h('button',{type:'button','aria-controls':infoBody.id,'aria-expanded':'true',
    onclick:()=>expandInfo(infoBody.hidden)},'Réduire');
  function expandInfo(expanded){
    infoBody.hidden=!expanded;
    toggleInfo.setAttribute('aria-expanded',String(expanded));
    toggleInfo.textContent=expanded?'Réduire':'Développer';
  }
  const info = h('section', {class:'card crm-client-strip','aria-labelledby':'client-info-heading'},
    h('div', {class:'crm-card-head'}, h('h3',{id:'client-info-heading'},'Informations client')),
    infoBody,ro?'':imsg);
  let savedFields;
  const saveInfo=ro?null:h('button', {type:'button',class:'primary',onclick:async () => {
      if (saveInfo.disabled) return;
      imsg.className = 'err'; imsg.textContent = '';
      const done = text => { saveInfo.textContent = text; setTimeout(() => { saveInfo.textContent = 'Enregistrer les informations'; }, 2500); };
      saveInfo.disabled = true;
      try { const current=collect(info);
        const snapshot=Object.fromEntries(Object.entries(current).filter(([key,value])=>JSON.stringify(savedFields[key])!==JSON.stringify(value)));
        if (!Object.keys(snapshot).length) { imsg.className = 'muted'; imsg.textContent = 'Aucune modification à enregistrer.'; done('Rien à enregistrer'); return; }
        const result=await api('/prospects/' + id + '/update', {method:'POST', body: {...snapshot,_base_note:String(p.remarque||''),_edit_revision:d.edit_revision}});
        d.edit_revision=result.edit_revision;savedFields=current; if('remarque' in snapshot)p.remarque=snapshot.remarque;
        for (const f of visF) if (f.key in snapshot) { if (f.builtin) p[f.key] = snapshot[f.key]; else (p.extra = p.extra || {})[f.key] = snapshot[f.key]; } paintView(); info.dispatchEvent(new CustomEvent('crm-saved',{detail:current})); imsg.className = 'muted'; imsg.textContent = 'Informations enregistrées.'; done('✓ Enregistré'); }
      catch (e) { imsg.textContent = e.message; }
      finally { saveInfo.disabled = false; }
    }}, 'Enregistrer les informations');
  if(!ro)edit.append(fieldsGrid(p,false,true));
  savedFields = collect(info);
  const asg = me.can.assign ? h('select', {onchange: async e => { try { await api('/prospects/' + id + '/assign', {method:'POST', body:{uid:e.target.value}}); } catch (x) { alert(x.message); } }},
    h('option', {value:''}, 'Non assigné'), me.commerciaux.map(u => h('option', {value:u.uid, selected: p.assigned_to === u.uid}, u.name))) : '';
  const infoHead=info.querySelector('.crm-card-head');
  if(asg)infoHead.append(h('label',{class:'crm-client-strip-assignment'},'Commercial',asg));
  if(saveInfo)infoHead.append(saveInfo);
  infoHead.append(toggleInfo);
  // Navigation dans la dernière liste affichée
  const pos = ficheList.ids.indexOf(String(id));
  const stepTo = d => { const nid = ficheList.ids[pos + d]; if (nid) detail(nid); };
  const crumb = h('div', {class:'crm-crumb'},
    h('button', {class:'crm-back', onclick: () => go(tab)}, '← ' + (KINDS[tab]?.t || 'Retour')),
    pos >= 0 ? h('div', {class:'crm-stepper'}, h('span', {class:'muted'}, 'Dossier ' + (ficheList.offset + pos + 1) + ' / ' + ficheList.total),
      h('button', {class:'crm-icon-btn', 'aria-label':'Dossier précédent', disabled: pos <= 0, onclick: () => stepTo(-1)}, '‹'),
      h('button', {class:'crm-icon-btn', 'aria-label':'Dossier suivant', disabled: pos >= ficheList.ids.length - 1, onclick: () => stepTo(1)}, '›')) : '');
  const initials = (nm(p).match(/[\p{L}\p{N}]+/gu) || ['?']).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  const late = p.callback_at && Number(p.callback_at) < Date.now() / 1000;
  const titleName=h('h2',{},nm(p));
  const phoneText=h('span',{},p.phone?'☎ '+p.phone:'Aucun numéro');
  const meta = [phoneText,
    p.callback_at ? h('span', {class: late ? 'crm-late' : 'crm-callback'}, (late ? 'Rappel en retard · ' : 'Rappel ') + fmt(Number(p.callback_at))) : ''];
  const dial = h('a',{class:'crm-btn crm-btn-primary call',href:p.phone?'tel:'+p.phone:null,
    hidden:!p.phone||!me.can.call,onclick:()=>openClientEditor()},'☎ Appeler');
  const sms = h('button',{type:'button',class:'crm-btn-ghost crm-btn-sms',hidden:!p.phone||!me.sms?.enabled,
    onclick:()=>clientSms(p)},'✉ SMS');
  const whatsapp = h('button',{type:'button',class:'crm-btn crm-btn-wa',hidden:!waCanContact(p),
    onclick:()=>openCrmWhatsApp(p)},'WhatsApp');
  // Refus de pré-qualification posé par le robot : le conseiller le confirme (la fiche passe en « Non éligible » à son nom).
  const robotOk = h('button',{type:'button',class:'crm-btn-ghost crm-robot-validate',hidden:ro||p.status!=='non_eligible_robot',
    title:'Confirmer le refus du robot : la fiche passe en « Non éligible » à votre nom',
    onclick:async e=>{e.target.disabled=true;try{await api('/prospects/'+id+'/robot-validate',{method:'POST'});detail(id);}catch(err){e.target.disabled=false;alert(err.message||'Validation impossible');}}},'✓ Valider le classement du robot');
  const hero = h('section', {class:'card crm-hero','data-pid':String(id)},
    h('div', {class:'crm-avatar', 'aria-hidden':'true'}, initials),
    h('div', {class:'crm-hero-main'}, h('div', {class:'crm-hero-title'}, titleName, badge(p.status)), h('div', {class:'crm-meta'}, ...meta,srcBadge(p))),
    h('div', {class:'crm-hero-actions'}, robotOk, dial, sms, whatsapp,
      h('button', {type:'button', class:'sim-open crm-btn-ghost', onclick: () => openSim(p)}, 'Simulateur cuisine'),
      canUseBankLoan()?h('button',{type:'button',class:'crm-btn-ghost',onclick:()=>bankLoanPage(p)},'Simulateur bancaire'):''));
  function openClientEditor(){
    if(ro)return;
    selectTab(0);
    expandInfo(true);
    info.scrollIntoView?.({block:'nearest'});
  }
  info.addEventListener('crm-saved',()=>{
    titleName.textContent=nm(p);
    phoneText.textContent=p.phone?'☎ '+p.phone:'Aucun numéro';
    dial.hidden=!p.phone||!me.can.call;
    if(p.phone)dial.href='tel:'+p.phone;else dial.removeAttribute('href');
    sms.hidden=!p.phone||!me.sms?.enabled;
    whatsapp.hidden=!waCanContact(p);
  });
  const sharedNote = d.shared ? h('div', {class:'card crm-colleague-note', role:'note'}, h('strong', {}, d.shared.owner ? '👥 Ce client est suivi par ' + d.shared.owner + '.' : '👥 Ce client n’est attribué à personne.'),
    ' Vous y avez accès car vous avez répondu à son appel' + (d.shared.at ? ' le ' + fmtD(d.shared.at) : '') + '.' + (d.shared.owner ? ' Un rappel programmé ici ira dans « À rappeler » de ' + d.shared.owner + '.' : '')) : '';
  const outcome = me.can.call ? h('section', {class:'card crm-outcome'},
      h('div', {class:'crm-card-head'}, h('h3', {}, 'Résultat de l’appel'), h('span', {class:'muted crm-kbd-hint'}, 'Touches 1 à ' + Math.min(RES.length, 9))),
      h('div', {class:'res'}, RES.map((r, i) => h('button', {'data-r': r, style:'--sc:' + (STC[r] || '#888') + ';--si:' + inkOn(STC[r] || '#888'), onclick: () => pick(r)}, i < 9 ? h('kbd', {}, String(i + 1)) : '', ST[r]))),
      form)
    : me.can.reclassify && !p.archived_at ? reclassifyCard(p) : h('p', {class:'muted'}, 'Consultation seule.');
  ficheKeys = me.can.call ? {pid: String(id), res: RES, pick} : null;
  const timeline=chronology(id);
  const hasYeastar=me.can.assign||me.can.call||me.can.quality;
  const legacyAudio=d.recordings?.length?h('section',{class:'card'},h('h3',{},'Autres enregistrements'),d.recordings.map(recRow)):'';
  const recordings=hasYeastar?yeastarRecordingsCard(id):h('details',{class:'card'},h('summary',{},'Enregistrements des appels'));
  if(legacyAudio)recordings.append(legacyAudio);
  const appointment=clientNextAppointment(id);
  const callbackResult=RES.includes('rappel')&&STD.rappel?.callback?'rappel':RES.find(key=>STD[key]?.callback);
  const latest=d.calls[0];
  const lastNote=h('p',{hidden:!(p.last_note||latest?.note)},p.last_note||latest?.note||'');
  const showLastNote=value=>{lastNote.textContent=value;lastNote.hidden=!value;};
  let noteAdded=false;
  timeline.addEventListener('crm-note-added',e=>{noteAdded=true;showLastNote(e.detail);});
  api('/prospects/'+id+'/timeline?kind=note').then(({rows})=>{
    const event=rows[0];
    if(!noteAdded&&event&&Number(event.created_at)>=Number(latest?.created_at||0))showLastNote(event.body?.note||'');
  }).catch(()=>{});
  const audio=h('div',{class:'crm-client-latest-audio'});
  if(d.recordings?.length)audio.append(recRow(d.recordings[0]));
  if(hasYeastar)api('/prospects/'+id+'/yeastar-recordings').then(result=>{
    const ready=result.rows.find(row=>row.state==='ready');
    if(!ready||!audio.isConnected)return;
    audio.replaceChildren(h('small',{class:'muted'},'Dernier audio disponible · '+(ready.started_at||fmt(Number(ready.created_at)))+
      (ready.user_name?' · '+ready.user_name:'')),
      recAudio({controls:true,preload:'none',src:API+'/yeastar/recordings/'+ready.id+'/audio','aria-label':'Écouter le dernier enregistrement disponible'}),
      ready.can_evaluate?h('button',{type:'button',onclick:()=>qualityEval({id:ready.id},null)},'Noter l’appel'):'');
  }).catch(()=>{});
  const followup=h('section',{class:'card crm-client-followup'},
    h('h3',{},'Dernier appel classé'),
    latest?h('div',{class:'bar'},badge(latest.result),h('small',{class:'muted'},fmt(Number(latest.created_at)))):h('p',{class:'muted'},'Aucun appel classé.'),
    lastNote,
    audio,
    h('div',{class:'bar'},
      me.can.call?h('button',{type:'button',onclick:()=>{timeline.open=true;timeline.querySelector('textarea')?.focus();}},'Ajouter une note'):'',
      callbackResult&&me.can.call?h('button',{type:'button',onclick:()=>{pick(callbackResult);cb.focus();}},'Planifier un rappel'):'',
      hasYeastar||legacyAudio?h('button',{type:'button',onclick:()=>{
        recordings.open=true;
        recordings.querySelector('summary').focus();
      }},'Voir tous les enregistrements'):''));
  const followPanel=h('div',{class:'crm-client-tab-panel crm-client-follow-grid'},
    h('div',{class:'crm-client-follow-stack'},followup,
      attemptsBox(d.calls.filter(c=>Number(c.created_at)>=Number(p.reset_at||0))),waOf(p)?waOnProspect(id,p):''),
    h('div',{class:'crm-client-follow-stack'},appointment,hasYeastar||legacyAudio?recordings:'',timeline));
  const panels=[followPanel];
  const labels=['Suivi'];
  if(waCanSend()&&!me.can.mask){
    labels.push('Produits');panels.push(h('div',{class:'crm-client-tab-panel crm-client-products-panel'},prospectProductsCard(p,me.can.call||me.can.assign)));
  }
  labels.push('Documents');panels.push(h('div',{class:'crm-client-tab-panel'},collectCard(p),documentsCard(p.id)));
  const tabButtons=labels.map((label,i)=>h('button',{type:'button',role:'tab',id:'client-tab-'+i,
    'aria-controls':'client-panel-'+i,onclick:()=>selectTab(i),onkeydown:e=>{
      const index={ArrowLeft:(i+labels.length-1)%labels.length,ArrowRight:(i+1)%labels.length,Home:0,End:labels.length-1}[e.key];
      if(index===undefined)return;
      e.preventDefault();selectTab(index);tabButtons[index].focus();
    }},label));
  function selectTab(index){
    panels.forEach((panel,i)=>{
      panel.hidden=i!==index;
      tabButtons[i].tabIndex=i===index?0:-1;
      tabButtons[i].setAttribute('aria-selected',String(i===index));
    });
  }
  panels.forEach((panel,i)=>{
    panel.id='client-panel-'+i;panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby','client-tab-'+i);
  });
  selectTab(0);
  const tabs=h('div',{class:'crm-client-tabs',role:'tablist','aria-label':'Sections de la fiche'},tabButtons);
  const archived=!!p.archived_at;
  const archiveButton=me.can.archive?h('button',{type:'button',onclick:archiveClient},
    archived?'Réactiver la fiche':'Archiver la fiche'):'';
  async function archiveClient(){
    if(!canLeave(archiveClient))return;
    if(!confirm(archived?'Réactiver cette fiche ?':'Archiver cette fiche ?'))return;
    archiveButton.disabled=true;
    try{
      await api('/prospects/archive',{method:'POST',body:{ids:[id],archived:!archived}});
      await detail(id);
    }catch(error){alert(error.message);}
    finally{archiveButton.disabled=false;}
  }
  if(archiveButton)infoHead.append(archiveButton);
  if(archived)hero.querySelector('.crm-hero-title').append(h('span',{class:'badge'},'Archivé'));
  const removeClient=me.can.delete?h('button',{class:'crm-danger-link',onclick:async()=>{
    if(confirm('Supprimer ce prospect ? Ses pièces jointes seront conservées dans Pièces reçues.')){
      await api('/prospects/'+id+'/delete',{method:'POST'});go('tous');
    }
  }},'Supprimer ce client'):'';
  show(sessionBar(id),crumb,h('div',{class:'crm-client-sticky'},hero),sharedNote,outcome,info,tabs,
    h('div',{class:'cols crm-client-full','data-pid':String(id)},h('div',{class:'crm-col-main'},panels)),removeClient);
  clientWorkspace(p,info,form,()=>sel,save,openClientEditor);
  if(callBusy.pid===String(id)&&Date.now()<callBusy.until)openClientEditor();
}

/* ───────── Appels manqués, session d'appels, objectifs (0.36) ───────── */
const agoTxt = t => { const m = Math.max(0, Math.round((Date.now() / 1000 - t) / 60)); return m < 1 ? 'à l’instant' : m < 60 ? 'il y a ' + m + ' min' : m < 1440 ? 'il y a ' + Math.round(m / 60) + ' h' : fmt(t); };
const delayTxt = s => s == null ? '—' : s < 3600 ? Math.max(1, Math.round(s / 60)) + ' min' : (s / 3600).toFixed(1).replace('.', ',') + ' h';
let missedCache = null;
/** Rappeler : le lien ☎ garde son comportement (Yeastar ou tel:), puis la fiche s'ouvre, ou le formulaire de création. */
function missedCallLink(r) {
  return h('a', {class:'crm-btn crm-btn-primary', href:'tel:' + r.phone, onclick: () => setTimeout(() => r.prospect_id ? detail(r.prospect_id)
    : addForm({phone:r.phone}, 'Appel manqué du ' + fmt(r.last_at) + ' : complétez la fiche pendant ou après l’appel.', 'appel'), 0)}, '☎ Rappeler');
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
  const seconds = r.last_duration;
  const elapsed = seconds == null ? 'non renseignée' : seconds < 60 ? seconds + ' s'
    : Math.floor(seconds / 60) + ' min ' + (seconds % 60) + ' s';
  return h('div', {class:'crm-missed-row' + (r.count > 1 ? ' is-repeat' : '')},
    h('div', {class:'crm-missed-who'}, h('strong', {}, r.name || r.phone), h('div', {class:'muted'}, (r.name ? r.phone + ' · ' : '') + (r.count > 1 ? r.count + ' appels manqués · ' : '') + 'dernier ' + agoTxt(r.last_at)
      + ' · Durée du dernier appel : ' + elapsed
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
      const r = await apiShared('/missed?period=' + period); if (!Array.isArray(r?.rows)) throw new Error('Appels manqués indisponibles.'); missedCache = r; paintMissedBadge();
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
function kpi(label, value, hint = '', tone = '') { return h('div', {class:'crm-kpi' + (tone ? ' ' + tone : ''), title:tip(label)}, h('span', {class:'crm-kpi-label'}, label), h('strong', {}, String(value ?? '—')), hint ? h('small', {class:'muted'}, hint) : ''); }
function progress(n, goal) { const pc = goal ? Math.min(100, Math.round(100 * n / goal)) : 0; return h('span', {class:'crm-progress' + (goal && n >= goal ? ' done' : '')}, h('span', {style:'width:' + pc + '%'})); }

/** Session d'appels : enchaîne appels manqués (avec fiche), rappels en retard puis nouveaux dossiers. */
let callSession = null;
async function startSession() {
  const ids = [], add = id => { id = String(id); if (!ids.includes(id)) ids.push(id); };
  try { const m = missedCache || await api('/missed'); m.rows.filter(r => r.assigned_to === me.uid && r.prospect_id).forEach(r => add(r.prospect_id)); } catch (e) {}
  try { const now = Date.now() / 1000; (await api('/prospects?' + new URLSearchParams({rappels:1}))).filter(r => r.assigned_to === me.uid && Number(r.callback_at) && Number(r.callback_at) <= now).sort((a, b) => a.callback_at - b.callback_at).forEach(r => add(r.id)); } catch (e) {}
  try { (await api('/prospects?' + new URLSearchParams({status:'nouveau', asc:1, own:'mine'}))).forEach(r => add(r.id)); } catch (e) {}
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

/* ───────── Simulateur de devis « cuisine équipée » ───────── */
let SIM = null;
const WT_ZONE = ['alger', 'blida', 'boumerdes', 'tipaza'];
const wilKey = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^\d+\s*[-–]?\s*/, '').trim();
const wtZoneOk = w => WT_ZONE.includes(wilKey(w));
const DA = n => Math.round(n).toLocaleString('fr-FR').replace(/[  ]/g, ' ') + ' DA';
const mFmt = n => String(n).replace('.', ',') + ' m';
async function simCfg(force) { if (!SIM || force) SIM = (await api('/sim')).cfg; return SIM; }
/** Même calcul que lib/Service/Sim.php (le serveur recalcule à l'enregistrement). */
function simCalc(c, i) {
  const price = (c.models.find(m => m.name === i.model) || {price: 0}).price, U = i.shape === 'U';
  const walls = i.w + i.l + (U ? i.u : 0), angles = U ? 2 : 1, col = i.col ? c.col_width : 0;
  let eqLow = 0, eqHigh = 0;
  c.equip.forEach(e => { if (!i.eq[e.name]) return; if (e.low) eqLow += e.deduct; if (e.high) eqHigh += e.deduct; });
  const low = Math.max(0, walls - c.angle_low * angles - col - eqLow), high = i.hl ? Math.max(0, walls - c.angle_high * angles - col - eqHigh) : 0;
  const furn = low * price + high * price * c.high_pct / 100;
  const ex = c.extras.reduce((s, e) => s + (i.extras[e.name] || 0) * e.price, 0), column = i.col ? c.col_price : 0;
  const kitchen = (furn + ex + column + c.misc) * c.calib;
  const len = Math.max(0, walls - c.wt_deduct * angles);
  const wt = (len * c.depth * c.m2 + c.labour + c.plinth) * c.coef + (i.sink ? c.sink : 0);
  const warn = [], wil = c.wilayas.find(x => x.name === i.wilaya);
  if (!low || (i.hl && !high)) warn.push('Longueur nette nulle : colonne et équipements dépassent les murs.');
  let delivery = 0;
  if ((i.transport || i.handling) && !wil) warn.push('Choisissez la wilaya de livraison.');
  if (wil) [['transport', 'transport'], ['handling', 'manutention']].forEach(([k, lab]) => { if (!i[k]) return; if (!wil[k]) warn.push('Barème de ' + lab + ' à renseigner pour ' + wil.name + '.'); delivery += wil[k]; });
  // Plan de travail en marbre : livrable seulement dans les wilayas de WT_ZONE, et seulement si le client le prend.
  const wtZone = wtZoneOk(i.wilaya), withWt = wtZone && i.wt !== false, wtPart = withWt ? wt : 0;
  const total = kitchen + wtPart + delivery, lo = total * (1 - c.range / 100), hi = total * (1 + c.range / 100);
  const k = (1 + c.range / 100) * (1 + c.vat / 100), ttc = hi * (1 + c.vat / 100), rd = c.round || 1000, r = x => Math.round(x / rd) * rd; // comme le classeur : TTC sur l'estimation haute
  const pay = (l, a) => { const m = l.rate / 1200; return m ? a * m / (1 - (1 + m) ** -l.months) : a / l.months; };
  const loans = c.loans.map(l => ({...l, monthly: pay(l, ttc), furniture: pay(l, (kitchen + delivery) * k), worktop: pay(l, wtPart * k)}));
  return {low, high, furn, ex, column, kitchen, wt: wtPart, delivery, total, lo: r(lo), hi: r(hi), ttc: r(ttc), loans, warn, wtZone, withWt, noWilaya: (i.transport || i.handling) && !wil};
}
/** Lignes de mensualités affichées : meubles, et si le plan est pris, plan de travail puis total. */
function simMonthly(r) {
  const col = k => r.loans.map(l => [l[k], l.months]);
  return r.withWt ? [['Meubles', col('furniture')], ['Plan de travail', col('worktop')], ['Total', col('monthly')]] : [['Meubles', col('furniture')]];
}
const simWtNote = (r, i) => r.wtZone ? (r.withWt ? '' : 'Sans plan de travail (choix du client).') : (i.wilaya ? 'Plan de travail non proposé : marbre livré seulement à Alger, Blida, Boumerdès et Tipaza.' : 'Choisissez la wilaya du client : le plan de travail n’est proposé qu’à Alger, Blida, Boumerdès et Tipaza.');
const SVGNS = 'http://www.w3.org/2000/svg';
const sv = (t, a = {}, ...c) => { const e = document.createElementNS(SVGNS, t); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); c.flat().forEach(x => e.append(x)); return e; };
/** Schéma vu de dessus : mur 1 (largeur) en haut, mur 2 (longueur) à gauche, 3e mur à droite pour une cuisine en U. */
function simPlan(i) {
  const U = i.shape === 'U', side = Math.max(i.l, U ? i.u : 0), W = 300, H = 210, pad = 34, s = Math.min((W - 2 * pad) / i.w, (H - 2 * pad) / side), d = Math.max(0.6 * s, 14);
  const x = pad, y = pad, bw = i.w * s, bh = i.l * s, bu = U ? i.u * s : 0, fill = 'var(--brand)', t = {fill: 'var(--color-text-maxcontrast,#666)', 'font-size': 12, 'font-family': 'Arial'};
  const hi = i.hl ? sv('g', {opacity: .35}, sv('rect', {x: x, y: y, width: bw, height: d / 2, fill}), sv('rect', {x: x, y: y + d / 2, width: d / 2, height: bh - d / 2, fill}),
    U ? sv('rect', {x: x + bw - d / 2, y: y + d / 2, width: d / 2, height: bu - d / 2, fill}) : '') : '';
  return sv('svg', {viewBox: '0 0 ' + W + ' ' + H, class: 'sim-plan', role: 'img', 'aria-label': 'Schéma de la cuisine ' + (U ? 'en U' : 'en L')},
    sv('rect', {x: x, y: y, width: bw, height: d, rx: 3, fill}), sv('rect', {x: x, y: y + d, width: d, height: bh - d, rx: 3, fill}),
    U ? sv('rect', {x: x + bw - d, y: y + d, width: d, height: bu - d, rx: 3, fill}) : '',
    hi,
    sv('text', {...t, x: x + bw / 2, y: y - 12, 'text-anchor': 'middle'}, mFmt(i.w)),
    sv('text', {...t, x: x - 12, y: y + bh / 2, 'text-anchor': 'middle', transform: 'rotate(-90 ' + (x - 12) + ' ' + (y + bh / 2) + ')'}, mFmt(i.l)),
    U ? sv('text', {...t, x: x + bw + 12, y: y + bu / 2, 'text-anchor': 'middle', transform: 'rotate(90 ' + (x + bw + 12) + ' ' + (y + bu / 2) + ')'}, mFmt(i.u)) : '',
    sv('text', {...t, x: x + d + 12, y: y + d + 28}, i.hl ? 'Meubles hauts et bas' : 'Meubles bas'));
}
function seg(opts, val, on) {
  const el = h('div', {class: 'seg', role: 'group'});
  const paint = v => el.replaceChildren(...opts.map(([k, l]) => h('button', {type: 'button', class: k === v ? 'on' : '', 'aria-pressed': k === v ? 'true' : 'false', onclick: () => { paint(k); on(k); }}, l)));
  paint(val); return el;
}
const BANK_LOAN_TERMS = [12, 24, 36, 48, 60];
const BANK_LOAN_DEFAULT_RATE = 8.5;
const canUseBankLoan = () => ['admin','superviseur','commercial'].includes(me.role) && !me.can.mask;
const bankLoanFactor = (monthlyRate, months) => monthlyRate
  ? -Math.expm1(-months * Math.log1p(monthlyRate)) / monthlyRate : months;

// Formules D29 à D35 du simulateur Al Baraka.
// Banques du simulateur (crédit à la consommation) : taux HT, multiplicateur TTC (TVA 19 %), endettement, salaire minimum, durées.
// Taux relevés dans les simulateurs et barèmes des banques (12/2026) ; les mêmes que dans gestion (Administration → Banques).
const BANK_LOAN_BANKS = [
// Autres frais : fees (fixes, TTC), filePercent / fileMin / fileMax (dossier), guarantee (%), insurance (% du capital par mois), accountYearly (DA par an).
  {id:'albaraka', name:'Al Baraka (BAB)', rate:8.5, ttc:1.19, debt:30, minSalary:20000, minMonths:12, maxMonths:60, accountYearly:1190},
  {id:'abc', name:'ABC', rate:10, ttc:1.2065, debt:30, minSalary:25000, minMonths:12, maxMonths:60},
  {id:'agb', name:'AGB', rate:9.8, ttc:1.19, debt:30, minSalary:0, minMonths:12, maxMonths:60, filePercent:1.19, fileMin:3570, fileMax:17850, guarantee:2.2, insurance:0.027},
  {id:'bdl', name:'BDL', rate:8.5, ttc:1.19, debt:30, minSalary:0, minMonths:12, maxMonths:36},
  {id:'bna', name:'BNA', rate:8.25, ttc:1.19, debt:30, minSalary:0, minMonths:12, maxMonths:36, fees:4760},
  {id:'cnep', name:'CNEP', rate:8, ttc:1, debt:30, minSalary:40000, minMonths:12, maxMonths:60, insurance:0.023, minAge:19, maxAge:75, maxAmount:4000000, minDown:30},
  {id:'alsalam', name:'Al Salam Bank', rate:9.5, ttc:1.19, debt:30, minSalary:0, minMonths:12, maxMonths:60, minAge:19, maxAge:75, grace:2, advance:1},
  {id:'trustbank', name:'Trust Bank', rate:10.7, ttc:1.19, debt:30, minSalary:30000, minMonths:12, maxMonths:24, minAge:19, maxAge:75, minAmount:300000, minDown:10},
];

// Autres frais de la banque choisie : frais fixes, dossier en % (min / max), garantie, assurance, tenue de compte.
function bankLoanCosts(bank, principal) {
  if (!bank) return {upfront:0, monthly:0, insurance:0, account:0};
  let file = principal * (bank.filePercent || 0) / 100;
  if (file && bank.fileMin) file = Math.max(file, bank.fileMin);
  if (bank.fileMax) file = Math.min(file, bank.fileMax);
  const insurance = principal * (bank.insurance || 0) / 100, account = (bank.accountYearly || 0) / 12;
  return {upfront:(bank.fees || 0) + file + principal * (bank.guarantee || 0) / 100, monthly:insurance + account, insurance, account};
}

function bankLoanEstimate({price, down, age, income, coIncome, debts, rate, months, vehicle, productPayment = null, bank = null}) {
  // bank = banque choisie (taux × multiplicateur TTC, endettement, salaire et durée de la banque) ; sans banque, formule Al Baraka d'origine.
  const debt = bank ? bank.debt / 100 : 0.3;
  const revenue = income + coIncome;
  const monthlyRate = rate * (bank ? bank.ttc : 1) / 1200;
  // Différé (marge des mois de différé ajoutée au montant) et mensualité payée en début de mois (ex. Al Salam) : mensualité = montant × adj / facteur.
  const adj = bank ? (1 + monthlyRate * (bank.grace || 0)) / (bank.advance ? 1 + monthlyRate : 1) : 1;
  const principal = productPayment === null ? price - down : productPayment * bankLoanFactor(monthlyRate, months) / adj;
  const payment = productPayment ?? principal * adj / bankLoanFactor(monthlyRate, months);
  const maxPayment = Math.max(0, revenue * debt - debts);
  const minAge = bank?.minAge || 19, maxAge = bank?.maxAge || 70;
  const maxTerm = Math.max(0, Math.min(bank ? bank.maxMonths : 60, (maxAge - age) * 12));
  const maxPrincipal = maxPayment * bankLoanFactor(bank ? monthlyRate : monthlyRate * 1.19, months) / adj;
  const extra = bankLoanCosts(bank, principal);
  const ratio = (payment + extra.monthly + debts) / revenue;
  const reasons = [];
  if (age < minAge) reasons.push('Âge minimum de ' + minAge + ' ans.');
  if (months > maxTerm) reasons.push(maxTerm < 12 ? 'La limite d’âge ne permet pas un financement sur 12 mois.' :
    (bank && maxTerm === bank.maxMonths ? 'Durée maximale de la banque : ' : 'La durée maximale liée à l’âge est de ') + maxTerm + ' mois.');
  const minRevenue = bank && bank.minSalary ? bank.minSalary : (vehicle ? 40000 : 25000);
  if (revenue < minRevenue) reasons.push('Revenu net total inférieur à ' + minRevenue.toLocaleString('fr-DZ') + ' DA.');
  if (bank && months < bank.minMonths) reasons.push('Durée minimale de la banque : ' + bank.minMonths + ' mois.');
  if (bank?.minAmount && principal < bank.minAmount) reasons.push('Montant financé minimum : ' + bank.minAmount.toLocaleString('fr-DZ') + ' DA.');
  if (bank?.maxAmount && principal > bank.maxAmount) reasons.push('Montant financé maximum : ' + bank.maxAmount.toLocaleString('fr-DZ') + ' DA.');
  if (bank?.maxSalary && income > bank.maxSalary) reasons.push('Salaire supérieur au plafond de la banque (' + bank.maxSalary.toLocaleString('fr-DZ') + ' DA).');
  if (bank?.minDown && productPayment === null && down < price * bank.minDown / 100) reasons.push('Apport minimum : ' + bank.minDown.toLocaleString('fr-DZ') + ' % du prix.');
  if (ratio > debt) reasons.push('Endettement supérieur à ' + Math.round(debt * 100) + ' %.');
  if (principal > maxPrincipal) reasons.push('Montant demandé supérieur au financement maximal indicatif.');
  return {principal, payment, maxPayment, maxTerm, maxPrincipal, ratio, reasons, extra};
}

// Conditions de la banque choisie, affichées au commercial (taux, TVA, durées, endettement, salaire, frais).
function bankLoanConditions(b) {
  const pct = v => v.toLocaleString('fr-DZ', {maximumFractionDigits:4}) + ' %';
  const da = v => v.toLocaleString('fr-DZ', {maximumFractionDigits:2}) + ' DA';
  const items = ['Taux : ' + pct(b.rate) + ' HT, soit ' + pct(Math.round(b.rate * b.ttc * 1000) / 1000) + ' TTC',
    'Âge : ' + (b.minAge || 19) + ' ans minimum, ' + (b.maxAge || 70) + ' ans maximum à la dernière échéance',
    'Durée : ' + b.minMonths + ' à ' + b.maxMonths + ' mois', 'Endettement maximum : ' + pct(b.debt)];
  if (b.minAmount || b.maxAmount) items.push('Montant financé : ' + (b.minAmount ? 'de ' + da(b.minAmount) + ' ' : '') + (b.maxAmount ? 'jusqu’à ' + da(b.maxAmount) : 'sans plafond'));
  if (b.minSalary) items.push('Salaire minimum : ' + da(b.minSalary));
  if (b.maxSalary) items.push('Salaire maximum : ' + da(b.maxSalary));
  if (b.minDown) items.push('Apport minimum : ' + pct(b.minDown) + ' du prix');
  if (b.seniority) items.push('Ancienneté dans l’emploi : ' + b.seniority + ' mois minimum');
  if (b.grace) items.push('Différé : ' + b.grace + ' mois (marge du différé ajoutée au financement)');
  if (b.advance) items.push('Mensualité payée en début de mois');
  if (b.fees) items.push('Frais fixes : ' + da(b.fees));
  if (b.filePercent) items.push('Frais de dossier : ' + pct(b.filePercent) + ' du montant' + (b.fileMin ? ', minimum ' + da(b.fileMin) : '') + (b.fileMax ? ', maximum ' + da(b.fileMax) : ''));
  if (b.guarantee) items.push('Garantie : ' + pct(b.guarantee) + ' du montant');
  if (b.insurance) items.push('Assurance : ' + pct(b.insurance) + ' du capital par mois');
  if (b.accountYearly) items.push('Tenue de compte : ' + da(b.accountYearly) + ' par an');
  for (const line of String(b.other || '').split('\n')) if (line.trim()) items.push(line.trim());
  return [h('strong', {}, 'Conditions ' + b.name.split(' – ')[0]), h('ul', {}, items.map(x => h('li', {}, x)))];
}

// Comparateur bancaire : la même simulation pour toutes les banques, triée par mensualité totale (éligibles d'abord).
function bankComparePage() {
  const field = (label, attributes) => { const input = h('input', {type:'number', min:0, step:'0.01', required:true, ...attributes}); return {input, label:h('label', {}, h('span', {}, label), input)}; };
  const type = h('select', {}, h('option', {value:'consumption'}, 'Consommation'), h('option', {value:'vehicle'}, 'Véhicule'));
  const price = field('Prix du bien (DA)', {min:'0.01'}), down = field('Apport personnel (DA)', {value:0});
  const ageField = field('Âge (ans)', {min:18, max:99, step:1});
  const income = field('Revenu net mensuel (DA)', {min:'0.01'}), coIncome = field('Revenu net du co-emprunteur (DA)', {value:0}), debts = field('Charges mensuelles en cours (DA)', {value:0});
  const months = h('select', {}, BANK_LOAN_TERMS.map(term => h('option', {value:term, selected:term===60}, term + ' mois')));
  const output = h('div', {'aria-live':'polite'});
  const money = new Intl.NumberFormat('fr-DZ', {minimumFractionDigits:2, maximumFractionDigits:2});
  const da = v => money.format(v) + ' DA';
  let banks = [];
  const run = () => {
    if (!form.checkValidity()) { output.replaceChildren(h('p', {class:'muted'}, 'Remplissez le formulaire : la comparaison se calcule seule.')); return; }
    const v = item => item.input.valueAsNumber;
    if (v(down) >= v(price)) { output.replaceChildren(h('p', {class:'err'}, 'L’apport doit être inférieur au prix du bien.')); return; }
    const age = v(ageField);
    const term = Number(months.value);
    const rows = banks.map(bank => {
      const r = bankLoanEstimate({price:v(price), down:v(down), age, income:v(income), coIncome:v(coIncome), debts:v(debts), rate:bank.rate, months:term, vehicle:type.value==='vehicle', bank});
      return {bank, r, monthly:r.payment + r.extra.monthly, total:(r.payment + r.extra.monthly) * term + r.extra.upfront};
    }).sort((a, b) => (a.r.reasons.length > 0) - (b.r.reasons.length > 0) || a.monthly - b.monthly);
    output.replaceChildren(rows.length ? h('div', {class:'crm-table-wrap'}, h('table', {class:'t'},
      h('thead', {}, h('tr', {}, ['Banque', 'Mensualité totale', 'dont assurance et compte', 'Frais au départ', 'Total à rembourser', 'Taux TTC', 'Endettement', 'Résultat', 'Conditions'].map(x => h('th', {scope:'col'}, x)))),
      h('tbody', {}, rows.map(({bank, r, monthly, total}) => h('tr', {},
        h('td', {}, bank.name.split(' – ')[0]), h('td', {class:'crm-num'}, h('strong', {}, da(monthly))), h('td', {class:'crm-num'}, r.extra.monthly ? da(r.extra.monthly) : '—'),
        h('td', {class:'crm-num'}, r.extra.upfront ? da(r.extra.upfront) : '—'), h('td', {class:'crm-num'}, da(total)),
        h('td', {class:'crm-num'}, (Math.round(bank.rate * bank.ttc * 1000) / 1000).toLocaleString('fr-DZ') + ' %'),
        h('td', {class:'crm-num'}, money.format(r.ratio * 100) + ' %'),
        h('td', {}, r.reasons.length ? h('span', {class:'err'}, r.reasons.join(' ')) : '✔ Dans les conditions'),
        h('td', {}, h('details', {class:'crm-bank-conditions'}, h('summary', {}, 'Voir'), ...bankLoanConditions(bank).slice(1)))))))) :
      h('p', {class:'muted'}, 'Aucune banque configurée (Administration).'));
  };
  const form = h('form', {class:'card', onsubmit:e => { e.preventDefault(); run(); }},
    h('div', {class:'crm-bank-loan-fields'}, h('label', {}, h('span', {}, 'Type de financement'), type), price.label, down.label, ageField.label, income.label, coIncome.label, debts.label,
      h('label', {}, h('span', {}, 'Durée souhaitée'), months)));
  let timer = 0;
  form.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 300); });
  show(h('h2', {}, 'Comparateur bancaire'), form, output, h('p', {class:'muted'}, 'Simulation indicative avec les conditions de chaque banque (taux TTC, frais, assurance), sous réserve de l’étude du dossier par la banque.'));
  api('/bank-loan/banks').then(r => Array.isArray(r.banks) ? r.banks : BANK_LOAN_BANKS).catch(() => BANK_LOAN_BANKS).then(list => { banks = list; run(); }).catch(() => run());
}

// Informations de la fiche client reprises dans le simulateur bancaire (champs reconnus par leur libellé).
function clientLoanInputs(p) {
  const out = {};
  if (!p) return out;
  const num = v => { const m = String(v ?? '').match(/\d[\d\s\u00a0\u202f]*(?:[.,]\d+)?/); const n = m ? parseFloat(m[0].replace(/[\s\u00a0\u202f]/g, '').replace(',', '.')) : NaN; return Number.isFinite(n) && n > 0 ? n : null; };
  for (const f of me.fields || []) {
    const label = (f.label || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), v = fval(p, f);
    if (v === '' || v == null) continue;
    if (/naissance/.test(label)) { const [y, m, d] = String(v).slice(0, 10).split('-').map(Number); if (y) { const t = new Date(); out.age = t.getFullYear() - y - ((t.getMonth() + 1) * 100 + t.getDate() < m * 100 + d ? 1 : 0); } }
    else if (/co-?emprunteur|conjoint/.test(label)) out.coIncome = num(v);
    else if (/charge|credit en cours|mensualites? en cours/.test(label)) out.debts = num(v);
    else if (/apport/.test(label)) out.down = num(v);
    else if (/^age\b/.test(label)) out.age = num(v);
    else if (/salaire|revenu/.test(label)) out.income = num(v);
  }
  return out;
}

function bankLoanPage(client = null, initialProduct = null) {
  let product = null, simulation = 0;
  const field = (label, attributes) => {
    const input = h('input', {type:'number', min:0, step:'0.01', required:true, ...attributes});
    return {input, label:h('label', {}, h('span', {}, label), input)};
  };
  const type = h('select', {}, h('option', {value:'consumption'}, 'Consommation'), h('option', {value:'vehicle'}, 'Véhicule'));
  // Choix de la banque : remplit le taux et applique ses règles ; « Taux saisi » garde la formule Al Baraka d'origine.
  let banks = BANK_LOAN_BANKS;
  const bankOptions = () => [h('option', {value:''}, 'Taux saisi (formule Al Baraka)'), ...banks.map(b=>h('option', {value:b.id}, b.name + ' · ' + b.rate.toLocaleString('fr-DZ') + ' %'))];
  const bankSelect = h('select', {onchange:()=>applyBank()}, bankOptions());
  // Liste et conditions réglées par l'administrateur (Administration → Banques du simulateur bancaire).
  api('/bank-loan/banks').then(r=>{ if (Array.isArray(r.banks)) { banks = r.banks; bankSelect.replaceChildren(...bankOptions()); } }).catch(()=>{});
  const conditions = h('div', {class:'crm-bank-conditions', 'aria-live':'polite', hidden:true});
  const currentBank = () => banks.find(x=>x.id===bankSelect.value)||null;
  // Banque choisie : conditions affichées, taux et durées imposés par la banque, calcul relancé.
  const applyBank = () => {
    const b = currentBank();
    rate.input.readOnly = !!b; if (b) rate.input.value = b.rate;
    title.textContent = 'Simulateur bancaire ' + (b ? b.name.split(' – ')[0] : 'Al Baraka');
    [...months.options].forEach(o => { o.disabled = !!b && (Number(o.value) < b.minMonths || Number(o.value) > b.maxMonths); });
    if (months.selectedOptions[0]?.disabled) { const ok = [...months.options].filter(o => !o.disabled); if (ok.length) months.value = ok[ok.length - 1].value; }
    conditions.hidden = !b; conditions.replaceChildren(...(b ? bankLoanConditions(b) : []));
    autoCalc();
  };
  const price = field('Prix du bien (DA)', {min:'0.01'});
  const down = field('Apport personnel (DA)', {value:0});
  const ageField = field('Âge (ans)', {min:18, max:99, step:1});
  const income = field('Revenu net mensuel (DA)', {min:'0.01'});
  const coIncome = field('Revenu net du co-emprunteur (DA)', {value:0});
  const debts = field('Charges mensuelles en cours (DA)', {value:0});
  const rate = field('Taux de marge annuel HT (%)', {value:BANK_LOAN_DEFAULT_RATE, max:100});
  const months = h('select', {}, BANK_LOAN_TERMS.map(term=>h('option',{value:term,selected:term===60},term+' mois')));
  const monthsLabel = h('label', {}, h('span', {}, 'Durée souhaitée'), months);
  const productLabel = h('strong', {dir:'auto'});
  const manual = h('button', {type:'button', hidden:true, onclick:()=>selectProduct(null)}, 'Saisir le montant');
  const changeProduct = h('button', {type:'button', onclick:()=>{
    selectProduct(null);
    picker.querySelector('input[type=search]').focus();
  }}, 'Changer de produit');
  const selected = h('div', {class:'bar', hidden:true}, productLabel, changeProduct, manual);
  const output = h('div', {'aria-live':'polite'});
  const money = new Intl.NumberFormat('fr-DZ', {minimumFractionDigits:2, maximumFractionDigits:2});
  const da = value => money.format(value) + ' DA';
  const formatter = new Intl.DateTimeFormat('fr-DZ', {timeZone:'Africa/Algiers', year:'numeric', month:'2-digit', day:'2-digit'});
  const date = Object.fromEntries(formatter.formatToParts(new Date()).map(part => [part.type, part.value]));
  const resultRow = (label, value) => h('div', {}, h('dt', {}, label), h('dd', {}, value));
  const form = h('form', {class:'card', onsubmit:async e=>{
    e.preventDefault();
    const current = ++simulation, selectedProduct = product;
    const v = item => item.input.valueAsNumber;
    const term = Number(months.value);
    if (!product && v(down) >= v(price)) {
      output.replaceChildren(h('p', {class:'err'}, 'L’apport doit être inférieur au prix du bien.'));
      return;
    }
    const age = v(ageField);
    const inputs = {price:v(price), down:v(down), age, income:v(income), coIncome:v(coIncome),
      debts:v(debts), rate:v(rate), months:term, vehicle:type.value==='vehicle', bank:currentBank()};
    let productPayment = null;
    if (selectedProduct) {
      output.textContent = 'Calcul de la mensualité…';
      try {
        const quote = await api('/wa/products/payment',{method:'POST',body:{key:selectedProduct.key, months:term, rate:inputs.rate*(inputs.bank?inputs.bank.ttc:1), down:inputs.down}});
        productPayment = quote.payment;
      } catch (error) {
        if(current===simulation)output.replaceChildren(h('p',{class:'err'},error.message));
        return;
      }
      if(current!==simulation)return;
    }
    const result = bankLoanEstimate({...inputs, productPayment});
    output.replaceChildren(h('section', {class:'card'}, h('h3', {}, 'Résultat de la simulation'),
      h('p', {class:result.reasons.length?'err':''}, result.reasons.length?'Financement hors critères':'Financement dans les limites de la simulation'),
      result.reasons.length?h('ul', {}, result.reasons.map(reason=>h('li', {}, reason))):'',
      h('dl', {class:'crm-client-strip-fields'},
        resultRow('Âge', age+' ans'),
        resultRow('Durée maximale', result.maxTerm+' mois'),
        product?'':resultRow('Montant demandé', da(result.principal)),
        resultRow('Mensualité totale', h('strong', {}, da(result.payment + result.extra.monthly))),
        result.extra.monthly?resultRow('dont crédit', da(result.payment)):'',
        result.extra.insurance?resultRow('dont assurance', da(result.extra.insurance)):'',
        result.extra.account?resultRow('dont tenue de compte', da(result.extra.account)):'',
        inputs.bank?resultRow('Taux appliqué', (Math.round(inputs.rate * inputs.bank.ttc * 1000) / 1000).toLocaleString('fr-DZ') + ' % TTC'):'',
        result.extra.upfront?resultRow('Frais à payer au départ', da(result.extra.upfront)):'',
        resultRow('Total à rembourser', da((result.payment + result.extra.monthly) * term + result.extra.upfront)),
        resultRow('Mensualité maximale', da(result.maxPayment)),
        resultRow('Endettement avec le prêt', money.format(result.ratio*100)+' %'),
        resultRow('Financement maximal sur '+term+' mois', da(result.maxPrincipal)))));
  }}, h('div', {class:'crm-bank-loan-fields'}, h('label', {}, h('span', {}, 'Banque'), bankSelect), h('label', {}, h('span', {}, 'Type de financement'), type),
    price.label, down.label, ageField.label, income.label, coIncome.label, debts.label, rate.label, monthsLabel),
    conditions, h('button', {type:'submit', class:'primary'}, 'Calculer'));
  // Calcul automatique dès que le formulaire est complet (le bouton reste pour relancer).
  const autoCalc = () => { ++simulation; output.replaceChildren(); if (form.checkValidity()) form.requestSubmit(); };
  let autoTimer = 0;
  form.addEventListener('input', () => { ++simulation; output.replaceChildren(); clearTimeout(autoTimer); autoTimer = setTimeout(autoCalc, 400); });
  const title = h('h2', {id:'crm-bank-loan-title'}, 'Simulateur bancaire Al Baraka');
  const notice = h('p', {class:'muted'}, 'Simulation indicative, sous réserve de l’étude du dossier par la banque. Avec une banque choisie, ses frais et son assurance sont inclus.');
  const selectProduct = row => {
    product = row;
    ++simulation;
    selected.hidden = manual.hidden = !row;
    picker.hidden = !!row;
    price.input.disabled = price.label.hidden = !!row;
    productLabel.textContent = row ? [row.designation,row.reference].filter(Boolean).join(' · ') : '';
    output.replaceChildren();
  };
  const fromClient = clientLoanInputs(client);
  const prefill = [['income', income, 'Salaire'], ['coIncome', coIncome, 'Revenu du co-emprunteur'], ['debts', debts, 'Charges en cours'], ['down', down, 'Apport'], ['age', ageField, 'Âge']]
    .filter(([k, item]) => { if (fromClient[k] == null) return false; item.input.value = fromClient[k]; return true; }).map(x => x[2]);
  const fromFiche = client ? h('p', {class:'muted'}, prefill.length ? 'Repris de la fiche client : ' + prefill.join(', ') + '. Modifiez la fiche pour les mettre à jour.' :
    'Renseignez le salaire, l’âge, le revenu du co-emprunteur et les charges dans la fiche client : ils seront repris ici.') : '';
  form.prepend(fromFiche);
  if (client && form.checkValidity()) setTimeout(autoCalc, 0);
  if (!client) { show(title, form, output, notice); return; }
  const picker = productsCard({searchRequired:true, onSelect:row=>{selectProduct(row);ageField.input.focus();}});
  selectProduct(initialProduct);
  const dialog = h('dialog', {class:'crm-bank-loan-dialog crm-bank-loan-positioned crm-noenhance','aria-labelledby':title.id},
    h('div',{class:'crm-card-head'},title,h('button',{type:'button',onclick:()=>dialog.close()},'Fermer')),
    picker, selected, form, output, notice);
  dialog.addEventListener('close',()=>dialog.remove());
  root.append(dialog);
  dialog.showModal();
}

async function openSim(p) {
  let c;
  try { c = await simCfg(true); } catch (e) { alert(e.message); return; }
  const i = {shape: 'L', w: 4, l: 3, u: 2, hl: true, col: false, eq: {}, model: c.models[0].name, extras: {}, sink: false, wt: true, wilaya: (c.wilayas.find(x => p && wilKey(x.name) === wilKey(p.wilaya)) || {}).name || '', transport: false, handling: false};
  const initialSimulation=JSON.stringify(i);
  const num = (k, lab) => h('label', {}, lab, h('input', {type: 'number', inputmode: 'decimal', step: '0.05', min: '0.5', max: '20', value: i[k], oninput: e => { const v = parseFloat(String(e.target.value).replace(',', '.')); i[k] = isFinite(v) ? v : 0; upd(); }}));
  const yn = (k, lab, hint) => h('div', {class: 'sim-row'}, h('span', {}, lab, hint ? h('small', {class: 'muted'}, ' ' + hint) : ''), seg([[true, 'Oui'], [false, 'Non']], i[k], v => { i[k] = v; upd(); }));
  const models = h('div', {class: 'sim-models'});
  const paintModels = () => models.replaceChildren(...c.models.map(m => h('button', {type: 'button', class: m.name === i.model ? 'on' : '', 'aria-pressed': m.name === i.model ? 'true' : 'false', onclick: () => { i.model = m.name; paintModels(); upd(); }}, h('strong', {}, m.name), h('small', {class: 'muted'}, DA(m.price) + ' / ml'))));
  paintModels();
  const third = num('u', '3e mur (m)');
  const extras = c.extras.map(e => { const n = h('output', {}, '0');
    const set = v => { i.extras[e.name] = Math.max(0, Math.min(20, v)); n.textContent = i.extras[e.name]; upd(); };
    return h('div', {class: 'sim-row'}, h('span', {}, e.name, h('small', {class: 'muted'}, ' +' + DA(e.price))), h('div', {class: 'step'}, h('button', {type: 'button', 'aria-label': 'Moins', onclick: () => set((i.extras[e.name] || 0) - 1)}, '−'), n, h('button', {type: 'button', 'aria-label': 'Plus', onclick: () => set((i.extras[e.name] || 0) + 1)}, '+'))); });
  const wtRow = h('div', {}, yn('wt', 'Plan de travail (marbre)', 'Alger, Blida, Boumerdès, Tipaza'), yn('sink', 'Évier sous plan', '+' + DA(c.sink)));
  const plan = h('div', {class: 'sim-planbox'}), res = h('div', {class: 'sim-res'}), bar = h('div', {class: 'sim-bar', 'aria-live': 'polite'}), msg = h('div', {class: 'muted'});
  const U = () => i.shape === 'U';
  const summary = r => ['Cuisine équipée ' + (U() ? 'en U' : 'en L') + ' — modèle ' + i.model + (i.hl ? ', meubles hauts et bas' : ', meubles bas') + ' — ' + mFmt(i.w) + ' × ' + mFmt(i.l) + (U() ? ' × ' + mFmt(i.u) : ''),
    [i.col ? 'Colonne' : '', ...c.equip.filter(e => i.eq[e.name]).map(e => e.name), i.sink && r.withWt ? 'Évier sous plan' : ''].filter(Boolean).join(', '),
    Object.entries(i.extras).filter(([, n]) => n).map(([k, n]) => n + ' × ' + k).join(', '),
    r.delivery ? 'Livraison ' + i.wilaya + ' : ' + DA(r.delivery) : '',
    ...simMonthly(r).map(([a, l]) => a + ' : ' + l.map(([m, n]) => DA(m) + ' × ' + n + ' mois').join(' ou ')), simWtNote(r, i)].filter(Boolean).join('\n');
  const clientNoteField = p ? root.querySelector('[data-k="remarque"]') : null;
  let saving = false, savedInput = '', target = p || null, searchId = 0;
  const targetPick = h('select', {'aria-label':'Client destinataire'}, h('option', {value:''}, '— Choisir le client —'));
  const clientSearch = h('input', {type:'search', placeholder:'Rechercher un client (nom ou téléphone)', 'aria-label':'Rechercher un client'});
  const pickerMsg = h('div', {class:'muted', role:'status'});
  let choices = [];
  clientSearch.addEventListener('input', async () => {
    const request = ++searchId, q = clientSearch.value.trim();
    target = null; targetPick.replaceChildren(h('option', {value:''}, '— Choisir le client —')); upd();
    if (q.length < 2) { pickerMsg.textContent = 'Saisissez au moins 2 caractères.'; return; }
    pickerMsg.textContent = 'Recherche…';
    try {
      const rows = await api('/prospects?' + new URLSearchParams({q, limit:20}));
      if (request !== searchId) return;
      choices = rows;
      targetPick.append(...rows.map(x => h('option', {value:x.id}, nm(x) + (x.phone ? ' — ' + x.phone : ''))));
      pickerMsg.textContent = rows.length ? 'Choisissez le client auquel ajouter cette estimation.' : 'Aucun client trouvé.';
    } catch (e) { if (request === searchId) pickerMsg.textContent = e.message; }
  });
  targetPick.addEventListener('change', () => { target = choices.find(x => String(x.id) === targetPick.value) || null; upd(); });
  const saveButton = h('button', {type:'button', class:'primary', onclick: async () => {
    if (!target || !last || saving || savedInput === JSON.stringify([target.id, i])) return;
    const client = target, snapshot = JSON.parse(JSON.stringify(i));
    saving = true; saveButton.disabled = true; msg.textContent = 'Enregistrement…';
    try {
      const r = await api('/prospects/' + client.id + '/sim', {method:'POST', body:{in:snapshot}});
      savedInput = JSON.stringify([client.id, snapshot]);
      if (p && p.id === client.id) {
        const field = clientNoteField;
        if (field) field.value = field.value === String(p.remarque || '') ? r.remarque : field.value + (field.value ? '\n\n' : '') + r.note;
        p.remarque = r.remarque;
      }
      msg.textContent = '✔ Estimation ajoutée à la note du client « ' + nm(client) + ' ».';
    } catch (e) { msg.textContent = e.message; }
    finally { saving = false; upd(); }
  }}, 'Enregistrer dans la note du client');
  let last;
  function upd() {
    const ok = (U() ? [i.w, i.l, i.u] : [i.w, i.l]).every(m => m >= 0.5 && m <= 20);
    third.hidden = !U();
    saveButton.disabled = !ok || !target || saving || savedInput === JSON.stringify([target?.id, i]);
    if (!ok) { last = null; bar.replaceChildren(h('span', {class: 'err'}, 'Chaque mur : entre 0,5 et 20 m.')); return; }
    last = simCalc(c, i);
    if (last.noWilaya) saveButton.disabled = true;
    plan.replaceChildren(simPlan(i));
    wtRow.hidden = !last.wtZone;
    const rows = simMonthly(last), main = rows[rows.length - 1];
    bar.replaceChildren(h('span', {}, main[0]), h('strong', {}, main[1].map(([m, n]) => DA(m) + ' × ' + n + ' mois').join(' · ')));
    res.replaceChildren(h('p', {class: 'muted'}, 'Meubles bas ' + mFmt(+last.low.toFixed(2)) + (i.hl ? ', hauts ' + mFmt(+last.high.toFixed(2)) : '')),
      h('table', {class: 't'}, h('thead', {}, h('tr', {}, h('th', {}, 'Mensualité'), last.loans.map(l => h('th', {style: 'text-align:right'}, l.months + ' mois')))),
        h('tbody', {}, rows.map(([a, l], n) => h('tr', {}, h('td', {}, n === rows.length - 1 && rows.length > 1 ? h('strong', {}, a) : a),
          l.map(([m]) => h('td', {style: 'text-align:right;white-space:nowrap'}, n === rows.length - 1 && rows.length > 1 ? h('strong', {}, DA(m)) : DA(m))))))),
      simWtNote(last, i) ? h('p', {class: 'muted'}, simWtNote(last, i)) : '',
      last.warn.map(w => h('p', {class: 'err'}, '⚠ ' + w)));
  }
  watchEdits('simulation','Simulation de cuisine non enregistrée',()=>bg.isConnected&&JSON.stringify(i)!==initialSimulation&&savedInput!==JSON.stringify([target?.id,i]));
  const close=()=>{if(canLeave(()=>{dirtyChecks.delete('simulation');bg.remove();},['simulation'])){dirtyChecks.delete('simulation');bg.remove();}};
  const bg = h('div', {class: 'sim-bg', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Simulateur de cuisine'},
    h('div', {class: 'sim'},
      h('div', {class: 'sim-head'}, h('h2', {}, 'Simulateur de cuisine' + (p ? ' — ' + nm(p) : '')), h('button', {type: 'button', 'aria-label': 'Fermer', onclick: close}, '✕')),
      h('div', {class: 'sim-body'},
        h('div', {class: 'sim-form'},
          h('h3', {}, '1. Forme et dimensions'), h('div', {class: 'sim-row'}, h('span', {}, 'Forme'), seg([['L', 'En L (2 murs)'], ['U', 'En U (3 murs)']], i.shape, v => { i.shape = v; upd(); })),
          h('div', {class: 'g2'}, num('w', 'Largeur, mur 1 (m)'), num('l', 'Longueur, mur 2 (m)'), third),
          yn('hl', 'Meubles hauts et bas'),
          h('h3', {}, '2. Colonne et équipements'), yn('col', 'Colonne', '+' + DA(c.col_price)),
          ...c.equip.map(e => h('div', {class: 'sim-row'}, h('span', {}, e.name), seg([[true, 'Oui'], [false, 'Non']], false, v => { i.eq[e.name] = v; upd(); }))),
          h('h3', {}, '3. Modèle'), models,
          h('h3', {}, '4. Suppléments'), ...extras, wtRow,
          h('h3', {}, '5. Wilaya du client et livraison'), h('label', {}, 'Wilaya', h('select', {onchange: e => { i.wilaya = e.target.value; upd(); }}, h('option', {value: ''}, '— Choisir —'), c.wilayas.map(x => h('option', {value: x.name, selected: x.name === i.wilaya}, x.name)))),
          yn('transport', 'Frais de transport'), yn('handling', 'Frais de manutention')),
        h('div', {class: 'sim-side'}, plan, res,
          !p && me.can.call ? h('div', {class:'sim-client-picker'}, clientSearch, targetPick, pickerMsg) : '',
          h('div', {class: 'sim-actions'},
            me.can.call ? saveButton : '',
            h('button', {type: 'button', onclick: async () => { if (!last) { msg.textContent = 'Corrigez les dimensions avant de copier.'; return; } try { await navigator.clipboard.writeText(summary(last)); msg.textContent = '✔ Résumé copié : collez-le dans une note ou un message.'; } catch (e) { msg.textContent = summary(last); } }}, 'Copier le résumé')),
          msg,
          h('p', {class: 'muted'}, 'Estimation indicative, à confirmer après prise de mesures.'))),
      bar));
  bg.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
  });
  root.append(bg); upd();
  bg.querySelector('input').focus();
}
/** Simulations déjà enregistrées sur la fiche. */
function simHistory(sims) {
  if (!sims || !sims.length) return '';
  return h('div', {}, h('h3', {}, 'Simulations de cuisine'), sims.map(s => {
    let d = {}; try { d = JSON.parse(s.detail) || {}; } catch (e) {}
    const i = d.in || {};
    const m = (d.monthly || [])[0], head = m ? (d.with_wt ? 'Mensualité ' + DA(m.total) + ' (meubles ' + DA(m.furniture) + ' + plan ' + DA(m.worktop) + ')' : 'Mensualité meubles ' + DA(m.furniture ?? m.total)) + ' × ' + m.months + ' mois' : 'Simulation';
    return h('div', {class: 'card'}, h('strong', {}, head), ' — ', fmt(Number(s.created_at)), ' — ', s.user_id,
      h('div', {class: 'muted'}, [i.shape === 'U' ? 'en U' : 'en L', i.model, i.w && i.l ? mFmt(i.w) + ' × ' + mFmt(i.l) + (i.shape === 'U' && i.u ? ' × ' + mFmt(i.u) : '') : '', i.hl ? 'haut et bas' : 'bas'].filter(Boolean).join(' · ')));
  }));
}
/** Administration : prix et coefficients du simulateur. */
// Administration : banques du simulateur bancaire et leurs conditions (droit « Configurer le CRM »).
const BANK_LOAN_FIELDS = [['rate','Taux HT (%)','0.01'],['ttc','Multiplicateur TTC (1,19 = TVA 19 %)','0.0001'],['debt','Endettement max (%)','0.01'],
  ['minSalary','Salaire minimum (DA)','1'],['minMonths','Durée min (mois)','1'],['maxMonths','Durée max (mois)','1'],['fees','Frais fixes TTC (DA)','1'],
  ['filePercent','Frais de dossier (% TTC)','0.001'],['fileMin','Dossier minimum (DA)','1'],['fileMax','Dossier maximum (DA, 0 = sans)','1'],
  ['guarantee','Garantie (% du montant)','0.001'],['insurance','Assurance (% du capital / mois)','0.0001'],['accountYearly','Tenue de compte (DA / an)','1'],
  ['minAge','Âge minimum (ans)','1'],['maxAge','Âge max. à la dernière échéance (ans)','1'],['minAmount','Montant financé minimum (DA)','1'],
  ['maxAmount','Montant financé maximum (DA, 0 = sans)','1'],['maxSalary','Salaire maximum (DA, 0 = sans)','1'],['minDown','Apport minimum (% du prix)','0.01'],
  ['seniority','Ancienneté minimum dans l’emploi (mois)','1'],['grace','Différé (mois, marge ajoutée au montant)','1'],['advance','Mensualité en début de mois (1 = oui, 0 = non)','1']];
// Transcription des appels : service Whisper (serveur de bureau) relié par un jeton secret, montré une seule fois.
function transcribeCard() {
  const box = h('div', {class:'card'}, h('h3', {}, 'Transcription des appels'), h('div', {class:'skel'}));
  const paint = s => {
    const out = h('div', {});
    const act = async disable => {
      if (disable && !confirm('Arrêter la transcription ? Le jeton actuel cessera de fonctionner.')) return;
      if (!disable && s.enabled && !confirm('Générer un nouveau jeton ? L’ancien cessera de fonctionner.')) return;
      try {
        const r = await api('/transcribe/token', {method:'POST', body: disable ? {disable:1} : {}});
        const st = await api('/transcribe/status'); paint(st);
        if (r.token) box.append(h('p', {}, 'Jeton à copier dans le service de transcription (il ne sera plus affiché) : '), h('code', {class:'crm-token'}, r.token));
      } catch (e) { out.replaceChildren(h('p', {class:'err'}, e.message)); }
    };
    box.replaceChildren(h('h3', {}, 'Transcription des appels'),
      h('p', {class:'muted'}, 'Les enregistrements sont transcrits par le service Whisper du serveur de bureau (les voix restent chez CSM Taksit). La transcription s’affiche sous chaque enregistrement, pour les personnes qui peuvent l’écouter.'),
      h('p', {}, s.enabled ? '✔ Service autorisé' : 'Service non autorisé (aucun jeton)', ' · ', s.done + ' appel(s) transcrit(s) sur ' + s.recordings + ' enregistré(s)',
        s.queued ? ' · ' + s.queued + ' en attente' : '', s.processing ? ' · ' + s.processing + ' en cours' : '', s.failed ? ' · ' + s.failed + ' en échec' : ''),
      h('div', {class:'bar'}, h('button', {class:'primary', onclick:() => act(false)}, s.enabled ? 'Nouveau jeton' : 'Autoriser le service (créer un jeton)'),
        s.enabled ? h('button', {onclick:() => act(true)}, 'Arrêter') : ''), out);
  };
  api('/transcribe/status').then(paint).catch(e => box.replaceChildren(h('p', {class:'err'}, e.message)));
  return box;
}

function bankLoanSettingsCard() {
  const box = h('div', {class:'card'}, h('h3', {}, 'Banques du simulateur bancaire'), h('div', {class:'skel'}));
  api('/bank-loan/banks').then(r => {
    const rows = (r.banks || []).map(b => ({...b}));
    const out = h('span', {class:'muted'});
    const list = h('div', {});
    const paint = () => list.replaceChildren(...rows.map((b, n) => h('fieldset', {class:'crm-bank-settings'},
      h('legend', {}, b.name || 'Nouvelle banque'),
      h('div', {class:'bar'}, h('label', {}, 'Nom de la banque ', h('input', {value:b.name, maxlength:60, required:true, oninput:e=>{ b.name = e.target.value; }})),
        h('button', {type:'button', 'aria-label':'Supprimer ' + (b.name || 'la banque'), onclick:()=>{ if (confirm('Retirer « ' + (b.name || 'cette banque') + ' » du simulateur ?')) { rows.splice(n, 1); paint(); } }}, '✕ Retirer')),
      h('div', {class:'g2'}, BANK_LOAN_FIELDS.map(([k, label, step]) => h('label', {}, label + ' ',
        h('input', {type:'number', min:0, step, value:b[k] ?? (k==='ttc' ? 1 : 0), oninput:e=>{ b[k] = e.target.valueAsNumber || 0; }})))),
      h('label', {}, 'Autres conditions (une par ligne : statut, domiciliation, pièces…) ', h('textarea', {rows:3, maxlength:1000, oninput:e=>{ b.other = e.target.value; }}, b.other || '')))));
    paint();
    box.replaceChildren(h('h3', {}, 'Banques du simulateur bancaire'),
      h('p', {class:'muted'}, 'Liste proposée aux commerciaux dans le simulateur bancaire, avec les conditions affichées et appliquées au calcul. Le taux est saisi hors taxes ; le multiplicateur TTC ajoute la TVA (1,19).'),
      list,
      h('div', {class:'bar'}, h('button', {type:'button', onclick:()=>{ rows.push({name:'', rate:0, ttc:1.19, debt:30, minSalary:0, minMonths:12, maxMonths:60, minAge:19, maxAge:70}); paint(); }}, '＋ Ajouter une banque'),
        h('button', {class:'primary', onclick: async () => {
          out.textContent = '…';
          try { const saved = await api('/bank-loan/banks', {method:'POST', body:{banks:rows}}); rows.splice(0, rows.length, ...saved.banks.map(b => ({...b}))); paint(); out.textContent = '✔ Banques enregistrées.'; }
          catch (e) { out.textContent = e.message; }
        }}, 'Enregistrer'), out));
  }).catch(e => box.replaceChildren(h('p', {class:'err'}, e.message)));
  return box;
}

function simCard() {
  const box = h('div', {class: 'card'}, h('h3', {}, 'Simulateur de cuisine : prix et coefficients'), h('div', {class: 'skel'}));
  simCfg(true).then(c => {
    const out = h('span', {class: 'muted'});
    const numIn = (x, k, lab, step, width) => h('input', {type: 'number', step: step || '1', min: 0, value: x[k], style: 'max-width:' + (width || 130) + 'px', 'aria-label': lab, title: lab, oninput: e => x[k] = parseFloat(e.target.value) || 0});
    const check = (x, k, lab) => h('label', {}, h('input', {type: 'checkbox', checked: x[k] ? 'checked' : null, onchange: e => x[k] = e.target.checked}), ' ' + lab);
    const lines = (arr, lab, extra, blank) => { const wrap = h('div', {});
      const paint = () => wrap.replaceChildren(...arr.map((x, n) => h('div', {class: 'bar'},
        h('input', {value: x.name, placeholder: lab, 'aria-label': lab, oninput: e => x.name = e.target.value}), extra(x),
        h('button', {type: 'button', 'aria-label': 'Supprimer', onclick: () => { arr.splice(n, 1); paint(); }}, '✕'))),
        h('button', {type: 'button', onclick: () => { arr.push({...blank}); paint(); }}, '＋ Ajouter'));
      paint(); return wrap; };
    const models = c.models.map(x => ({...x})), extras = c.extras.map(x => ({...x})), equip = c.equip.map(x => ({...x})), loans = c.loans.map(x => ({...x})), wilayas = c.wilayas.map(x => ({...x}));
    const price = x => numIn(x, 'price', 'Prix (DA)');
    const f = (k, lab, step) => { const el = h('input', {type: 'number', step: step || '0.01', min: 0, value: c[k], style: 'max-width:140px'}); return {k, el, label: h('label', {}, lab, el)}; };
    const fs = [f('high_pct', 'Prix des meubles hauts (% du prix des bas)', '1'), f('col_width', 'Largeur de la colonne (m)'), f('col_price', 'Prix de la colonne (DA)', '1'),
      f('angle_low', 'Déduction d’angle, meubles bas (m)'), f('angle_high', 'Déduction d’angle, meubles hauts (m)'), f('misc', 'Frais divers meubles (DA)', '1'), f('calib', 'Coefficient de calibrage des meubles (×)'),
      f('depth', 'Profondeur plan de travail (m)'), f('m2', 'Prix du m² du plan (DA)', '1'), f('labour', 'Main-d’œuvre (DA)', '1'), f('plinth', 'Plinthe (DA)', '1'),
      f('wt_deduct', 'Déduction plan de travail par angle (m)'), f('coef', 'Coefficient plan de travail (×)'), f('sink', 'Évier sous plan (DA)', '1'),
      f('range', 'Fourchette (± %)', '0.5'), f('vat', 'TVA (%)', '1'), f('round', 'Arrondi (DA)', '1')];
    const wilTable = h('div', {class: 'crm-table-wrap'}, h('table', {class: 't'}, h('thead', {}, h('tr', {}, h('th', {scope: 'col'}, 'Wilaya'), h('th', {scope: 'col'}, 'Transport (DA)'), h('th', {scope: 'col'}, 'Manutention (DA)'))),
      h('tbody', {}, wilayas.map(x => h('tr', {}, h('td', {}, x.name), h('td', {}, numIn(x, 'transport', 'Transport · ' + x.name)), h('td', {}, numIn(x, 'handling', 'Manutention · ' + x.name)))))));
    box.replaceChildren(h('h3', {}, 'Simulateur de cuisine : prix et coefficients'),
      h('p', {class: 'muted'}, 'Prix des modèles (par mètre linéaire, meubles bas ; les hauts selon le % ci-dessous) :'), lines(models, 'Modèle', price, {name: '', price: 0}),
      h('p', {class: 'muted'}, 'Équipements — largeur retirée des meubles bas et/ou hauts quand l’équipement est présent :'),
      lines(equip, 'Équipement', x => [numIn(x, 'deduct', 'Largeur retirée (m)', '0.05', 90), check(x, 'low', 'bas'), check(x, 'high', 'hauts')], {name: '', deduct: 0.6, low: true, high: false}),
      h('p', {class: 'muted'}, 'Suppléments (prix unitaire) :'), lines(extras, 'Supplément', price, {name: '', price: 0}),
      h('div', {class: 'g2'}, ...fs.map(x => x.label)),
      h('p', {class: 'muted'}, 'Mensualités affichées (calculées sur le prix de vente TTC) :'),
      h('div', {}, loans.map(x => h('div', {class: 'bar'}, h('label', {}, 'Durée (mois) ', numIn(x, 'months', 'Durée (mois)', '1', 90)), h('label', {}, 'Taux annuel (%) ', numIn(x, 'rate', 'Taux (%)', '0.01', 90))))),
      h('details', {}, h('summary', {}, 'Barèmes de livraison par wilaya (' + wilayas.length + ')'), wilTable),
      h('div', {class: 'bar'}, h('button', {class: 'primary', onclick: async () => {
        out.textContent = '…';
        const cfg = {models, extras, equip, loans, wilayas}; fs.forEach(x => cfg[x.k] = parseFloat(x.el.value) || 0);
        try { SIM = (await api('/sim', {method: 'POST', body: {cfg}})).cfg; out.textContent = '✔ Prix enregistrés.'; } catch (e) { out.textContent = e.message; }
      }}, 'Enregistrer'), out));
  }).catch(e => box.replaceChildren(h('p', {class: 'err'}, e.message)));
  return box;
}

function multi(label, opts, selected = []) {
  // Menu à cases compact ; « Effacer » dans le menu ; un changement déclenche l'événement change du menu (rechargement).
  const boxes = opts.map(o => h('label', {class:'crm-multi-opt'}, h('input', {type:'checkbox', value:o.v, checked:selected.includes(o.v)}), h('span', {}, o.t)));
  const sum = h('summary', {class:'crm-multi-sum'});
  const notify = () => el.dispatchEvent(new Event('change', {bubbles:true}));
  const clearBtn = h('button', {type:'button', class:'crm-multi-clear', onclick:() => { boxes.forEach(l => { l.firstChild.checked = false; }); update(); notify(); }}, 'Effacer');
  const el = h('details', {class:'crm-multi'}, sum, h('div', {class:'crm-multi-panel', role:'group', 'aria-label':label}, boxes, h('div', {class:'crm-multi-foot'}, clearBtn)));
  const values = () => boxes.map(l => l.firstChild).filter(i => i.checked).map(i => i.value);
  const update = () => { const n = values().length; sum.replaceChildren(h('span', {}, label), h('b', {class:n ? 'crm-multi-n' : 'crm-multi-all'}, n ? String(n) : 'tous')); clearBtn.disabled = !n; };
  boxes.forEach(l => l.firstChild.addEventListener('change', update));
  // Un seul menu ouvert à la fois ; fermeture au clic extérieur et avec Échap.
  el.addEventListener('toggle', () => { if (el.open) document.querySelectorAll('details.crm-multi[open]').forEach(d => { if (d !== el) d.open = false; }); });
  document.addEventListener('click', e => { if (el.open && !el.contains(e.target)) el.open = false; });
  el.addEventListener('keydown', e => { if (e.key === 'Escape' && el.open) { el.open = false; sum.focus(); } });
  update();
  return {el, values, clear:() => { boxes.forEach(l => { l.firstChild.checked = false; }); update(); }};
}

function statusChart(rows) {
  const cnt = {}; rows.forEach(r => { cnt[r.status] = Number(r.n); });
  const keys = Object.keys(ST), total = keys.reduce((a, k) => a + (cnt[k] || 0), 0), max = Math.max(1, ...keys.map(k => cnt[k] || 0));
  if (!total) return h('p', {class:'muted'}, 'Aucun prospect.');
  return h('div', {class:'card'}, h('div', {class:'muted', style:'margin-bottom:6px'}, 'Total : ' + total + ' dossier(s)'),
    keys.map(k => { const n = cnt[k] || 0;
      return h('div', {style:'display:flex;align-items:center;gap:8px;margin:5px 0'},
        h('div', {style:'width:150px;flex:none;font-size:13px'}, ST[k]),
        h('div', {style:'flex:1;background:var(--color-background-dark);border-radius:6px;height:20px;overflow:hidden'},
          h('div', {style:'height:100%;border-radius:6px;width:' + (n / max * 100) + '%;background:' + STC[k]})),
        h('div', {style:'width:90px;flex:none;text-align:right;font-size:13px'}, h('strong', {}, String(n)), ' (' + Math.round(n / total * 100) + ' %)')); }));
}
function hoursChart(hrs) {
  const max = Math.max(1, ...hrs), total = hrs.reduce((a, b) => a + b, 0);
  if (!total) return h('div', {class:'card muted'}, 'Aucun appel sur la période.');
  const best = hrs.indexOf(Math.max(...hrs));
  return h('div', {class:'card'},
    h('div', {style:'display:flex;align-items:flex-end;gap:3px;height:160px;padding-top:18px'}, hrs.map((n, i) =>
      h('div', {title: i + 'h–' + (i + 1) + 'h : ' + n + ' résultat(s)', style:'flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;height:100%;min-width:0'},
        h('span', {style:'font-size:10px'}, n ? String(n) : ''),
        h('div', {style:'width:100%;border-radius:4px 4px 0 0;background:#3b82f6;opacity:' + (i === best ? 1 : .65) + ';height:' + (n / max * 100 * .85) + '%;min-height:' + (n ? 2 : 0) + 'px'})))),
    h('div', {style:'display:flex;gap:3px;margin-top:4px'}, hrs.map((n, i) => h('span', {style:'flex:1;text-align:center;font-size:10px;color:var(--color-text-maxcontrast)'}, String(i)))),
    h('div', {class:'muted', style:'margin-top:6px'}, total + ' résultat(s) — heure la plus active : ' + best + 'h–' + (best + 1) + 'h (' + hrs[best] + ')'));
}
function pilotagePage() {
  const uid=me.uid, canDetails=me.can.pilotage_details;
  const saved=pilotagePage.saved?.uid===uid?pilotagePage.saved:{uid,query:null,list:null};
  pilotagePage.saved=saved;
  const choose = (label, options) => h('select', {'aria-label':label},
    options.map(([value,text]) => h('option',{value},text)));
  const period = choose('Période',[['day','Aujourd’hui'],['yesterday','Hier'],['week','Cette semaine'],['month','Ce mois'],['custom','Période personnalisée']]);
  const team = choose('Équipe',[['','Toutes les équipes']]);
  const agent = choose('Commercial',[['','Tous les commerciaux']]);
  const from = h('input',{type:'date',required:true}), to = h('input',{type:'date',required:true});
  const dateFields = h('form',{class:'bar pilotage-date-fields',hidden:true},h('label',{},'Du ',from),h('label',{},'Au ',to),
    h('button',{type:'submit'},'Appliquer'));
  const message = h('p',{role:'status'}), content = h('div',{class:'crm-pilotage-content'});
  const refreshButton = h('button',{type:'button',onclick:()=>load(true)},'Actualiser');
  const every = choose('Actualisation automatique',[['5','Actualiser toutes les 5 min'],['10','Actualiser toutes les 10 min'],['30','Actualiser toutes les 30 min'],['0','Actualisation automatique désactivée']]);
  try { const v=localStorage.getItem('callcrm_pilotage_refresh'); if(['5','10','30','0'].includes(v))every.value=v; } catch (e) {}
  every.onchange=()=>{try{localStorage.setItem('callcrm_pilotage_refresh',every.value);}catch(e){}};
  const excelButton = h('button',{type:'button',title:'Synthèse, charge par commercial et, si elle est ouverte, la liste détaillée complète',onclick:()=>exportExcel()},'Exporter Excel');
  const page = h('section',{class:'crm-pilotage'},
    h('div',{class:'crm-card-head'},h('h2',{},'Pilotage commercial',scopeNote()),h('div',{class:'bar'},me.can.export ? excelButton : '',every,refreshButton)),
    h('div',{class:'crm-pilotage-filters'},period,team,agent),dateFields,message,content);
  let generation=0, sort='name', direction=1, loadedAt=0;
  const statuses={online:'Connecté au CRM',pause:'En pause',absent:'Absent'};
  let report, appliedQuery, selection=0, detailOpen=false, trigger;
  const details = h('section',{class:'card crm-pilotage-details',hidden:true});
  const names={answered:'Appels décrochés',missed:'Appels manqués',lost:'Appels perdus',menu:'Abandons au menu d’accueil',
    missed_called_back:'Appels manqués rappelés',lost_called_back:'Appels perdus rappelés',closed:'Appels hors horaires',closure_window:'Appels entrants hors horaires',processed:'Dossiers traités',assigned:'Prospects affectés',
    inbound:'Appels reçus',outbound:'Appels sortants',outgoing_answered:'Sortants aboutis',outgoing_no_answer:'Sortants sans réponse',outgoing_other:'Sortants occupés ou en échec'};

  const outcomes={answered:'Décroché',missed:'Manqué',lost:'Perdu',menu:'Abandon au menu d’accueil',unknown:'Indéterminé',closed:'Hors horaires',
    outgoing_answered:'Abouti',outgoing_no_answer:'Sans réponse',outgoing_other:'Occupé ou échec'};
  const callbackStatus={open:'À rappeler',attempted:'Rappel tenté',done:'Traité'};
  const reason={before_ring:'Raccroché avant la sonnerie',short_ring:'Sonnerie de moins de 4 s'};
  function listColumns(kind) { return baseColumns(kind).concat(FICHE_COLS); }
  function baseColumns(kind) {
    const outgoing=['outbound','outgoing_answered','outgoing_no_answer','outgoing_other'].includes(kind);
    const headings=[['at','Date']];
    if(kind==='processed')return headings.concat([['client','Dossier'],['agent','Commercial'],['result','Dernier résultat']]);
    if(kind==='assigned')return [['at','Date d’affectation']].concat([['client','Dossier'],['agent','Affecté à'],['by','Affecté par'],['previous','Commercial précédent']]);
    headings.push(['phone','Numéro']);
    if(!outgoing)headings.push(['ring_seconds','Sonnerie au poste']);
    headings.push(['total_seconds','Durée totale']);
    if(outgoing||['inbound','closed','closure_window'].includes(kind))headings.push(['outcome','Résultat']);
    if(['inbound','answered','closure_window'].includes(kind))headings.push(['answered_by','Répondu par']);
    headings.push(['client','Dossier'],['caller','Appelant']);
    if(kind==='missed')headings.push(['agent','Responsable du rappel'],['callback_state','Suivi du rappel']);
    if(kind==='lost')headings.push(['reason','Motif']);
    if(['missed','lost','missed_called_back','lost_called_back'].includes(kind))headings.push(['called_back_at','Rappelé le']);
    return headings;
  }
  function excelCell(kind,key,row) {
    const value=row[key];
    if(key.startsWith('p_'))return ficheText(key,row);
    if(key==='at'||key==='called_back_at')return value?fmt(value):(key==='called_back_at'?'Pas encore':'');
    if(key==='ring_seconds'||key==='total_seconds')return value==null?'':Number(value);
    if(key==='outcome')return outcomes[value]||'';
    if(key==='result')return ST[value]||value||'';
    if(key==='callback_state')return callbackStatus[value]||'';
    if(key==='reason')return reason[value]||'';
    if(key==='agent'&&kind==='missed')return value||(row.callback_state?'Non attribué':'');
    return value==null?'':String(value);
  }
  async function exportExcel() {
    const api_=window.XLSX;
    if(!api_){message.textContent='Excel indisponible. Rechargez la page.';return;}
    if(!report)return;
    excelButton.disabled=true;message.textContent='Préparation de l’export…';
    try {
      const book=api_.utils.book_new();
      const cards=[...content.querySelectorAll('.pilotage-kpis .pilotage-metric')]
        .map(card=>{const value=card.querySelector('strong')?.textContent||'';return [card.querySelector('span')?.textContent||'',/^\d+$/.test(value)?Number(value):value];});
      const periodText=report.range.label||report.range.from+' au '+report.range.to;
      const filters=[['Période',periodText],['Équipe',team.selectedOptions[0]?.textContent||''],['Commercial',agent.selectedOptions[0]?.textContent||''],[]];
      api_.utils.book_append_sheet(book,api_.utils.aoa_to_sheet([...filters,['Indicateur','Valeur'],...cards]),'Synthèse');
      const keys=['incoming','outgoing','outgoing_answered','outgoing_no_answer','assigned','pending','processed','late'];
      if((report.assignment_days||[]).length)api_.utils.book_append_sheet(book,api_.utils.aoa_to_sheet([['Commercial',...report.assignment_days,'Total'],
        ...report.rows.map(r=>[r.name,...report.assignment_days.map(d=>Number((r.assigned_days||{})[d]||0)),Number(r.assigned||0)])]),'Affectations par jour');
      api_.utils.book_append_sheet(book,api_.utils.aoa_to_sheet([columns.map(([,label])=>label),
        ...report.rows.map(row=>[row.name,statuses[row.status]||'Inconnu',...keys.map(key=>Number(row[key]??0))])]),'Par commercial');
      let note='';
      if(detailOpen&&saved.list&&me.can?.export){
        const {kind,slot,label,sort,dir}=saved.list;
        const query={...appliedQuery,detail:kind,sort,dir,export:'1'};
        if(slot!==null)query.slot=slot;
        const data=await api('/pilotage?'+new URLSearchParams(query));
        const cols=listColumns(kind).filter(([key])=>key!=='phone'||data.export_phone);
        api_.utils.book_append_sheet(book,api_.utils.aoa_to_sheet([
          cols.map(([key,heading])=>key.endsWith('_seconds')?heading+' (s)':heading),
          ...data.rows.map(row=>cols.map(([key])=>excelCell(kind,key,row)))]),(names[kind]||'Liste').slice(0,31));
        note=' · liste « '+names[kind]+(label?' · '+label:'')+' » : '+data.rows.length+' ligne(s)';
      }
      const filename='callcrm_pilotage_'+(report.range.from||'')+'_'+(report.range.to||'')+'.xlsx';
      if(window.CRMApp?.saveFile)window.CRMApp.saveFile('data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,'+
        api_.write(book,{bookType:'xlsx',type:'base64'}),filename);
      else api_.writeFile(book,filename);
      message.textContent='Export Excel prêt'+note+'.';
    } catch(error){message.textContent=error.message;}
    finally{excelButton.disabled=false;}
  }
  async function openDetails(kind, offset=0, button=null, slot=null, label='', sort='at', dir='desc') {
    if(!canDetails)return;
    if(button)trigger=button;
    const request=++selection, processed=kind==='processed', assigned=kind==='assigned';
    const showResponder=['inbound','answered','closure_window'].includes(kind);
    const outgoing=['outbound','outgoing_answered','outgoing_no_answer','outgoing_other'].includes(kind);
    const callbacks=['missed','lost','missed_called_back','lost_called_back'].includes(kind);
    saved.list={kind,offset,slot,label,sort,dir};
    detailOpen=true;
    details.hidden=false;
    const title=h('h3',{tabindex:'-1'},names[kind]+(label?' · '+label:''));
    const close=h('button',{type:'button',onclick:()=>{
      selection++;detailOpen=false;saved.list=null;details.hidden=true;details.replaceChildren();trigger?.focus();
    }},'Fermer la liste');
    const status=h('p',{role:'status'},'Chargement…');
    details.replaceChildren(h('div',{class:'crm-card-head'},title,close),status);
    if(button)title.focus();
    try {
      const query={...appliedQuery,detail:kind,offset,sort,dir};
      if(slot!==null)query.slot=slot;
      const data=await api('/pilotage?'+new URLSearchParams(query));
      if(request!==selection || !page.isConnected)return;
      if(offset && offset>=data.total) {
        openDetails(kind,Math.max(0,Math.floor((data.total-1)/50)*50),null,slot,label,sort,dir);
        return;
      }
      const periodText=data.range.label || data.range.from+' au '+data.range.to;
      status.textContent=(data.total ? (offset+1)+' à '+(offset+data.rows.length)+' sur '+data.total : 'Aucun résultat')+' · '+periodText;
      if(!data.rows.length)return;
      const seconds=n=>n==null?'—':n+' s';
      const headings=listColumns(kind);
      const client=row=>row.prospect_id?h('button',{type:'button',onclick:()=>detail(row.prospect_id)},row.client||'Ouvrir la fiche'):row.client||'—';
      const body=data.rows.map(row=>{
        const fiche=FICHE_COLS.map(([key])=>h('td',{},ficheText(key,row)||'—'));
        if(assigned)return h('tr',{},h('td',{},fmt(row.at)),h('td',{},client(row)),h('td',{},row.agent||'—'),h('td',{},row.by||'—'),h('td',{},row.previous||'Aucun (nouveau)'),fiche);
        const cells=processed?[h('td',{},client(row)),h('td',{},row.agent),h('td',{},ST[row.result]||row.result)]
          :[h('td',{},row.prospect_id?h('button',{type:'button',onclick:()=>detail(row.prospect_id)},row.phone):row.phone),
            ...(outgoing?[]:[h('td',{},seconds(row.ring_seconds))]),h('td',{},seconds(row.total_seconds))];
        if(outgoing||['inbound','closed','closure_window'].includes(kind))cells.push(h('td',{},outcomes[row.outcome]||'—'));
        if(showResponder)cells.push(h('td',{},row.answered_by||'—'));
        if(!processed)cells.push(h('td',{},client(row)),h('td',{},row.caller||'—'));
        if(kind==='missed')cells.push(h('td',{},row.agent||(row.callback_state?'Non attribué':'—')),
          h('td',{},callbackStatus[row.callback_state]||'Suivi non disponible'));
        if(kind==='lost')cells.push(h('td',{},reason[row.reason]||'—'));
        if(callbacks)cells.push(h('td',{},row.called_back_at?fmt(row.called_back_at):'Pas encore'));
        return h('tr',{},h('td',{},fmt(row.at)),cells,fiche);
      });
      details.append(h('div',{class:'scroll'},h('table',{class:'t','data-server-paged':'1'},
        h('thead',{},h('tr',{},headings.map(([key,heading])=>h('th',{
          scope:'col','data-optional':key.startsWith('p_')?'1':null,'aria-sort':key===sort?(dir==='asc'?'ascending':'descending'):'none'
        },h('button',{type:'button',class:'sort-heading',onclick:()=>openDetails(kind,0,null,slot,label,key,key===sort&&dir==='asc'?'desc':'asc')},
          heading+(key===sort?(dir==='asc'?' ↑':' ↓'):'')))))),h('tbody',{},body))),
        h('div',{class:'bar'},h('button',{type:'button',disabled:offset===0,onclick:()=>openDetails(kind,Math.max(0,offset-50),null,slot,label,sort,dir)},'Précédent'),
          h('button',{type:'button',disabled:offset+data.rows.length>=data.total,onclick:()=>openDetails(kind,offset+50,null,slot,label,sort,dir)},'Suivant')));
    } catch(error){if(request===selection)status.textContent=error.message;}
  }
  const columns=[['name','Commercial'],['status','Disponibilité CRM'],['incoming','Décrochés'],['unpicked','A sonné, non pris'],['unpicked_colleague','dont pris par un collègue'],['unpicked_nobody','dont sans réponse'],['outgoing','Sortants'],
    ['outgoing_answered','Sortants aboutis'],['outgoing_no_answer','Sortants sans réponse'],
    ['assigned','Prospects affectés'],['pending','À traiter'],['processed','Traités'],['late','Rappels en retard'],
    ['online','Temps en poste',true],['pause','Pause',true],['lunch','Déjeuner',true]];  // true : colonne ajoutable (menu « Colonnes »)
  const table=h('div',{class:'scroll'});
  function drawTable() {
    const ordered=[...report.rows].sort((a,b)=>{
      const delta=typeof a[sort]==='number' ? a[sort]-b[sort] : String(a[sort]).localeCompare(String(b[sort]),'fr');
      return direction*delta || a.name.localeCompare(b.name,'fr');
    });
    if(!ordered.length){table.replaceChildren(h('p',{class:'muted'},'Aucun commercial pour cette sélection.'));return;}
    const headings=columns.map(([key,label,optional])=>h('th',{scope:'col','data-optional':optional?'1':null,'aria-sort':key===sort?(direction===1?'ascending':'descending'):'none'},
      h('button',{type:'button',class:'sort-heading',onclick:()=>{direction=sort===key?-direction:1;sort=key;drawTable();}},
        label+(key===sort?(direction===1?' ↑':' ↓'):''))));
    const rows=ordered.map(row=>h('tr',{},h('th',{scope:'row'},row.name),
      h('td',{},h('span',{class:'pilotage-status '+row.status},statuses[row.status]||'Inconnu')),
      columns.slice(2).map(([key,,optional])=>h('td',{},optional?duration(row[key]||0):String(row[key]??0)))));
    table.replaceChildren(h('table',{class:'t'},h('thead',{},h('tr',{},headings)),h('tbody',{},rows)));
  }
  function draw() {
    const {answered,missed,lost=0,menu=0,unknown=0,closed=0,missed_called_back=0,lost_called_back=0,series,objective,range}=report;
    const total=answered+missed+lost, peak=Math.max(1,...series.flatMap(slot=>[slot.answered,slot.missed,slot.lost||0]));
    const metric=(label,value,tone='',kind='')=>h(kind&&canDetails?'button':'div', {
      class:'card pilotage-metric '+tone, title:tip(label), ...(kind&&canDetails?{type:'button',onclick:e=>openDetails(kind,0,e.currentTarget)}:{})
    },h('span',{},label),h('strong',{},String(value)));
    const chart=h('div',{class:'pilotage-chart-scroll'},h('div',{class:'pilotage-chart',role:'list','aria-label':'Appels par créneau'},
      series.map(slot=>{
        const label=range.from===range.to?slot.label+' h':slot.label;
        const when=range.from===range.to?label+' – '+String(Number(slot.label)+1).padStart(2,'0')+' h':label;
        const bars=['answered','missed','lost'].map(kind=>{
          const count=slot[kind]||0, caption=names[kind]+' · '+when+' : '+count;
          return h('button',{type:'button',class:kind,style:'height:'+(100*count/peak)+'%',disabled:!count||!canDetails,
            'aria-label':caption,title:caption,onclick:e=>openDetails(kind,0,e.currentTarget,slot.slot,when)});
        });
        return h('div',{class:'pilotage-slot',role:'listitem','aria-label':when},
          h('div',{class:'pilotage-bars'},bars),
          h('small',{},label));
      })));
    const progress=objective.target ? h('progress',{value:Math.min(objective.current,objective.target),max:objective.target,'aria-label':'Progression de l’objectif'}) : '';
    const received=report.inbound??total+menu+unknown+closed;
    content.replaceChildren(h('div',{class:'pilotage-kpis'},
      // Ordre de lecture : volume global → appels reçus et leur suivi → appels sortants → portefeuille des commerciaux.
      metric('Total des appels',received+(report.outbound??0)),metric('Appels reçus',received,'inbound','inbound'),
      metric('Taux de réponse',total?Math.round(100*answered/total)+' %':'—','inbound'),
      metric('Appels manqués',missed,'negative','missed'),metric('Manqués rappelés',missed_called_back+' / '+missed,'inbound','missed_called_back'),
      metric('Appels perdus',lost,'negative','lost'),metric('Perdus rappelés',lost_called_back+' / '+lost,'inbound','lost_called_back'),
      metric('Abandons au menu d’accueil',menu,'warn','menu'),
      report.closure_window ? metric('Hors horaires · '+report.closure_window.range.label,report.closure_window.count,'warn','closure_window') : '',
      metric('Appels sortants',report.outbound??0,'outbound','outbound'),
      metric('Sortants aboutis',report.outgoing_answered??0,'outbound','outgoing_answered'),
      metric('Sortants sans réponse',report.outgoing_no_answer??0,'outbound','outgoing_no_answer'),
      metric('Sortants occupés ou en échec',report.outgoing_other??0,'outbound','outgoing_other'),
      metric('Prospects affectés',report.rows.reduce((sum,r)=>sum+(r.assigned||0),0),'team','assigned'),
      metric('Dossiers traités',report.rows.reduce((sum,r)=>sum+r.processed,0),'team','processed')),details,
      h('div',{class:'pilotage-charts'},
        h('section',{class:'card'},h('h3',{},'Activité téléphonique'),chart,
          h('p',{class:'pilotage-legend'},h('span',{class:'answered'},'Décrochés'),h('span',{class:'missed'},'Manqués'),h('span',{class:'lost'},'Perdus')),
          h('p',{class:'muted'},'Détails Yeastar reçus · '+report.timezone+(unknown?' · '+unknown+' indéterminé(s)':'')),
          canDetails ? h('button',{type:'button',onclick:e=>openDetails('closed',0,e.currentTarget)},closed+' appel(s) hors horaires') : h('p',{},closed+' appel(s) hors horaires')),
        h('section',{class:'card pilotage-goal'},h('h3',{},'Objectif de l’équipe'),
          h('p',{},h('strong',{},objective.current+' / '+(objective.target||'—')),' appels consignés'),
          progress,h('p',{class:'muted'},'Période précédente : '+objective.previous+' appels consignés'))),
      h('section',{class:'card'},h('h3',{},'Charge par commercial'),
        h('p',{class:'muted'},'Disponibilité, dossiers à traiter et rappels en retard au moment de la consultation. Les appels occupés, échoués ou annulés restent dans le total des sortants. « A sonné, non pris » : la file fait sonner plusieurs postes à la fois, le même appel compte donc pour chacun d’eux ; ne pas additionner ces colonnes.'),table),
      assignmentsTable());
    drawTable();
  }
  // Prospects affectés à chaque commercial, jour par jour (une fiche compte une fois par jour et par commercial).
  function assignmentsTable() {
    const days=report.assignment_days||[];
    if(!days.length)return '';
    const short=d=>d.slice(8,10)+'/'+d.slice(5,7);
    const totals=days.map(d=>report.rows.reduce((s,r)=>s+((r.assigned_days||{})[d]||0),0));
    return h('section',{class:'card'},h('h3',{},'Prospects affectés par jour'),
      h('p',{class:'muted'},'Fiches confiées à chaque commercial : attributions manuelles ou en masse, imports, formulaires, WhatsApp et Google Sheets.'),
      h('div',{class:'crm-table-wrap'},h('table',{class:'t crm-assign-days'},
        h('thead',{},h('tr',{},h('th',{},'Commercial'),...days.map(d=>h('th',{title:d},short(d))),h('th',{},'Total'))),
        h('tbody',{},...[...report.rows].sort((a,b)=>(b.assigned||0)-(a.assigned||0)||a.name.localeCompare(b.name)).map(r=>h('tr',{},h('td',{},r.name),
          ...days.map(d=>h('td',{class:'num'},String((r.assigned_days||{})[d]||0))),h('td',{class:'num'},h('strong',{},String(r.assigned||0))))),
          h('tr',{},h('th',{},'Total'),...totals.map(n=>h('th',{class:'num'},String(n))),h('th',{class:'num'},String(totals.reduce((a,b)=>a+b,0))))))));
  }
  function setOptions(select, all, options) {
    const value=select.value;
    select.replaceChildren(h('option',{value:''},all),...options.map(([key,label])=>h('option',{value:key},label)));
    if(options.some(([key])=>key===value)) select.value=value;
  }
  async function load(restore=false) {
    const reuse = restore && saved.query;
    if(!reuse && period.value==='custom' && (!from.value || !to.value || from.value>to.value)){
      message.textContent='Choisissez une période valide.';return;
    }
    const request=++generation;
    refreshButton.disabled=true;loadedAt=Date.now();
    selection++;detailOpen=false;details.hidden=true;details.replaceChildren();
    content.replaceChildren();message.textContent='Chargement…';
    try {
      const query=reuse ? {...saved.query} : {period:period.value,team:team.value,agent:agent.value};
      if(!reuse && period.value==='custom')Object.assign(query,{from:from.value,to:to.value});
      const data=await api('/pilotage?'+new URLSearchParams(query));
      if(request!==generation || !page.isConnected)return;
      report=data;appliedQuery=query;saved.query=query;
      if(!restore)saved.list=null;
      setOptions(team,'Toutes les équipes',data.teams.map(t=>[t.id,t.label]));
      setOptions(agent,'Tous les commerciaux',data.agents.map(a=>[a.uid,a.name]));
      if(restore){team.value=query.team;agent.value=query.agent;}
      message.textContent='';draw();
      if(restore && saved.list){
        const {kind,offset,slot,label,sort,dir}=saved.list;
        openDetails(kind,offset,null,slot,label,sort,dir);
      }
    }catch(error){if(request===generation)message.textContent=error.message;}
    finally{if(request===generation)refreshButton.disabled=false;}
  }
  period.onchange=()=>{dateFields.hidden=period.value!=='custom';if(dateFields.hidden)load();};
  dateFields.onsubmit=e=>{e.preventDefault();load();};
  team.onchange=()=>{agent.value='';load();};
  agent.onchange=()=>load();
  const refresh=setInterval(()=>{if(!page.isConnected)clearInterval(refresh);else if(+every.value && Date.now()-loadedAt>=every.value*60000 && !detailOpen && !document.hidden && !dateFields.contains(document.activeElement))load(true);},15000);
  if(saved.query){
    period.value=saved.query.period;
    from.value=saved.query.from||'';
    to.value=saved.query.to||'';
    dateFields.hidden=period.value!=='custom';
  }
  show(page);load(!!saved.query);
}

function dashboardPeriodFilter(apply) {
  const from = h('input', {type:'date', 'aria-label':'Du'}), to = h('input', {type:'date', 'aria-label':'Au'});
  const error = h('span', {class:'err', role:'status'});
  const buttons = [];
  const select = key => buttons.forEach(([value, button]) => button.setAttribute('aria-pressed', String(value === key)));
  const dates = h('div', {class:'dashboard-dates', hidden:true}, h('label', {}, 'Du ', from), h('label', {}, 'Au ', to),
    h('button', {type:'button', onclick:() => {
      if (!from.value || !to.value || from.value > to.value) { error.textContent = 'Choisissez une date de début et une date de fin égale ou postérieure.'; return; }
      error.textContent = ''; apply({period:'custom', from:from.value, to:to.value});
    }}, 'Appliquer les dates'), h('small', {}, 'Une journée précise : la même date dans Du et Au. Une semaine passée : 7 jours depuis le premier jour de la semaine (Administration → Jours et horaires de travail).'));
  const choices = [['day','Aujourd’hui'],['week','Cette semaine'],['month','Ce mois'],['custom','Choisir des dates…']].map(([key,label]) => {
    const button = h('button', {type:'button', 'aria-pressed':String(key === 'day'), onclick:() => {
      select(key); dates.hidden = key !== 'custom'; error.textContent = '';
      if (key !== 'custom') apply({period:key});
    }}, label);
    buttons.push([key,button]); return button;
  });
  return h('div', {class:'dashboard-period'}, h('div', {class:'bar', role:'group', 'aria-label':'Période des statistiques'}, choices), dates, error);
}

function callDashboardCard() {
  const manager = ['admin', 'superviseur'].includes(me.role);
  if (!manager && me.role !== 'commercial') return '';
  let filter = {period:'day'}, report = null, generation = 0, page = 0;
  const body = h('div', {role:'status'}, 'Chargement…');
  const incoming = h('div');
  const state = h('select', {'aria-label':'État du suivi'},
    h('option', {value:'open'}, 'À rappeler'), h('option', {value:'done'}, 'Traités'), h('option', {value:'all'}, 'Tous'));
  const search = h('input', {type:'search', 'aria-label':'Rechercher un numéro', placeholder:'Rechercher un numéro…'});
  const duration = value => { const s = Number(value) || 0; return Math.floor(s / 3600) + ' h ' + String(Math.floor(s % 3600 / 60)).padStart(2, '0') + ' min ' + String(s % 60).padStart(2, '0') + ' s'; };
  const time = value => new Date(value * 1000).toLocaleString('fr-FR', {timeZone:report.timezone});
  const drawIncoming = () => {
    if (!report) return;
    // Un numéro = une ligne : tous ses appels sans réponse sur la période, ouvert tant qu'un appel reste à suivre.
    const groups = new Map();
    for (const r of report.incoming) {
      const g = groups.get(r.phone) || {phone:r.phone, calls:[], prospect_id:null, extensions:new Set()};
      g.calls.push(r); if (r.prospect_id) g.prospect_id = r.prospect_id; r.extensions.forEach(x => g.extensions.add(x));
      groups.set(r.phone, g);
    }
    for (const g of groups.values()) { g.calls.sort((x, y) => y.received_at - x.received_at); g.open = g.calls.filter(c => c.state !== 'done'); g.state = g.open.length ? 'open' : 'done'; g.last = g.calls[0].received_at; }
    const keep = g => state.value === 'all' || g.state === state.value;
    const rows = [...groups.values()].filter(g => keep(g) && g.phone.includes(search.value.trim())).sort((x, y) => y.last - x.last);
    page = Math.max(0, Math.min(page, Math.ceil(rows.length / 20) - 1));
    const items = rows.slice(page * 20, (page + 1) * 20);
    const callCount = rows.reduce((n, g) => n + g.calls.length, 0);
    incoming.replaceChildren(h('p', {}, rows.length + ' numéro(s) avec appel manqué · ' + callCount + ' appel(s) — page ' + (page + 1) + ' / ' + Math.max(1, Math.ceil(rows.length / 20))),
      ...items.map(g => {
        const feedback = h('span', {role:'status', class:'err'});
        const action = manager ? h('button', {onclick:async e => {
          const button = e.currentTarget; button.disabled = true; feedback.textContent = '';
          const target = g.state === 'done' ? 'open' : 'done', todo = target === 'done' ? g.open : g.calls;
          try { for (const c of todo) await api('/dashboard/followup', {method:'POST', body:{id:c.id, state:target}}); await load(); }
          catch (error) { feedback.textContent = error.message; }
          finally { button.disabled = false; }
        }}, g.state === 'done' ? 'Rouvrir le suivi' : 'Marquer traité' + (g.open.length > 1 ? ' (' + g.open.length + ' appels)' : '')) : '';
        return h('div', {class:'card crm-incoming-group'}, h('div', {class:'bar'}, h('strong', {}, g.phone), h('span', {class:'crm-count' + (g.calls.length > 1 ? ' hot' : '')}, String(g.calls.length)),
            h('span', {class:'muted'}, (g.calls.length > 1 ? 'appels sans réponse · dernier ' : 'appel sans réponse · ') + time(g.last))),
          g.calls.length > 1 ? h('details', {}, h('summary', {class:'muted'}, 'Voir les ' + g.calls.length + ' appels'), h('ul', {}, g.calls.map(c => h('li', {}, time(c.received_at) + ' · ' + c.ring_seconds + ' s de sonnerie' + (c.state === 'done' ? ' · traité' : ''))))) : h('p', {class:'muted'}, 'Sonnerie au poste : ' + g.calls[0].ring_seconds + ' s'),
          h('p', {class:'muted'}, 'Destination(s) : ' + [...g.extensions].join(', ') + (g.state === 'done' ? ' · Traité le ' + time(Math.max(...g.calls.map(c => c.updated_at))) : ' · Suivi ouvert')),
          g.prospect_id ? h('button', {onclick:() => detail(g.prospect_id)}, 'Ouvrir le dossier / rappeler') : h('span', {class:'muted'}, 'Numéro sans dossier unique : rattachement dans les enregistrements Yeastar.'), ' ', action, feedback);
      }),
      h('div', {class:'bar'}, h('button', {disabled:page === 0, onclick:() => { page--; drawIncoming(); }}, 'Précédent'),
        h('button', {disabled:(page + 1) * 20 >= rows.length, onclick:() => { page++; drawIncoming(); }}, 'Suivant')));
  };
  state.addEventListener('change', () => { page = 0; drawIncoming(); });
  search.addEventListener('input', () => { page = 0; drawIncoming(); });
  const refresh = h('button', {onclick:() => load()}, 'Actualiser le tableau de bord');
  const load = async () => {
    const request = ++generation; refresh.disabled = true; body.replaceChildren('Chargement…'); incoming.replaceChildren(); report = null;
    try {
      const r = await api('/dashboard?' + new URLSearchParams(filter));
      if (request !== generation) return;
      report = r;
      const sums = r.rows.reduce((s, row) => { for (const k of ['inbound','outbound','answered','talk']) s[k] += row.telephony[k]; s.processed += row.processed; return s; }, {inbound:0,outbound:0,answered:0,talk:0,processed:0});
      const results = [...new Set(r.rows.flatMap(row => Object.keys(row.by_result)))];
      const labels = ['Commercial', 'Dossiers', 'Appels Yeastar', 'Temps', 'Résultats des dossiers'];
      const line = (label, value) => h('div', {class:'dashboard-metric'}, h('span', {}, label), h('strong', {}, String(value)));
      body.replaceChildren(h('p', {class:'muted'}, r.range.from + ' au ' + r.range.to + ' · ' + r.timezone),
        h('div', {class:'dashboard-kpis'}, ...[['Dossiers traités par agent',sums.processed],['Sortants par agent',sums.outbound],['Appels aboutis (conversation)',sums.answered],['Temps de conversation',duration(sums.talk)],['Appels manqués à rappeler',r.totals.missed-r.totals.treated],['Appels perdus',r.totals.lost],['Abandons au menu d’accueil',r.totals.menu??0],['Appels indéterminés',r.totals.unknown],['Appels hors horaires',r.totals.closed]].map(([label,value,cls]) => h('div', {class:'card' + (cls ? ' ' + cls : '')}, h('strong', {}, String(value)), h('div', {}, label)))),
        h('table', {class:'t dashboard-table'}, h('caption', {}, 'Performance commerciale et téléphonie'),
          h('thead', {}, h('tr', {}, labels.map(label => h('th', {scope:'col'}, label)))),
          h('tbody', {}, r.rows.map(row => { const t = row.telephony, p = row.totals.selected; return h('tr', {},
            h('th', {scope:'row'}, row.name),
            h('td', {'data-label':'Dossiers'}, h('strong', {}, String(row.processed))),
            h('td', {'data-label':'Appels Yeastar'}, line('Sortants', t.outbound + (t.answered_outbound!=null ? ' · dont '+t.answered_outbound+' aboutis' : '')), line('Entrants proposés', t.inbound + (t.answered_inbound!=null ? ' · dont '+t.answered_inbound+' décrochés' : '')), line('Appels aboutis (conversation)', t.answered)),
            h('td', {'data-label':'Temps'}, line('Conversation', duration(t.talk)), line('Moyenne / réponse', t.answered ? duration(Math.round(t.talk / t.answered)) : '—'), line('Présence active', duration(p.online)), line('Pause', duration(p.pause)), line('Déjeuner', duration(p.lunch))),
            h('td', {'data-label':'Résultats des dossiers'}, results.length ? results.map(k => line(ST[k] || k, row.by_result[k] || 0)) : 'Aucun résultat')); }))),
        h('p', {class:'muted'}, 'Dossiers : une fois par commercial, avec le dernier résultat de la période. Téléphonie : une fois par identifiant d’appel et commercial ; un transfert peut concerner plusieurs agents. Durée : maximum reçu par appel et agent. La présence mesure la connexion au CRM.'),
        h('h3', {}, 'Appels entrants : suivi des réponses et rappels'),
        h('p', {}, r.totals.inbound + ' identifiant(s) entrant(s) · ' + r.totals.answered + ' avec réponse agent · ' + r.totals.missed + ' manqué(s) · ' + r.totals.lost + ' perdu(s) · ' + r.totals.unknown + ' indéterminé(s) · ' + r.totals.closed + ' hors horaires · ' + r.totals.treated + ' suivi(s) traité(s).'),
        h('p', {class:'muted'}, 'Le classement dépend des événements Yeastar reçus. Les données insuffisantes sont signalées comme indéterminées. « Traité » indique une validation manuelle du suivi.'),
        h('p', {class:'muted'}, manager ? 'Vue équipe. Les numéros inconnus restent réservés aux responsables.' : 'Les compteurs téléphoniques sont ceux de votre poste associé. La liste entrante concerne uniquement vos dossiers actuellement affectés.'));
      drawIncoming();
    } catch (error) { if (request === generation) body.replaceChildren(h('p', {class:'err'}, error.message)); }
    finally { if (request === generation) refresh.disabled = false; }
  };
  const card = h('section', {class:'card call-dashboard', 'aria-label':'Performance et suivi des appels'},
    h('h3', {}, 'Performance et suivi des appels'),
    h('p', {class:'muted'}, 'Filtres propres à ce tableau. Les appels sont datés à leur réception dans le CRM ; les résultats et temps de présence utilisent la même période civile.'),
    dashboardPeriodFilter(value => { filter = value; page = 0; load(); }), refresh, body,
    h('div', {class:'bar'}, state, search), incoming);
  load(); return card;
}

/** Clients par source et par commercial pour un statut (Qualifié par défaut) : mêmes filtres que « Dossiers par statut ». */
const SOURCE_LABELS = {import:'Import', formulaire:'Formulaire du site', appel:'Appel entrant', manuel:'Saisie manuelle', whatsapp:'WhatsApp', gsheet:'Import auto (Google Sheets)', '':'Non renseignée'};
function sourceStats(rows, nameOf) {
  const keys = Object.keys(STD).filter(k => STD[k].active !== false);
  const def = keys.find(k => /qualifi/i.test(ST[k] || '')) || (keys.includes('interesse') ? 'interesse' : keys[0]);
  const pick = h('select', {'aria-label':'Statut', onchange:() => draw()}, keys.map(k => h('option', {value:k, selected:k === def}, ST[k] || k)));
  const out = h('div');
  const srcName = s => SOURCE_LABELS[s ?? ''] || s;
  const draw = () => {
    const sel = rows.filter(r => r.status === pick.value), bySrc = {}, byAgent = {}, all = {};
    rows.forEach(r => { all[r.source || ''] = (all[r.source || ''] || 0) + Number(r.n); });
    sel.forEach(r => { const s = r.source || '', u = r.assigned_to || ''; bySrc[s] = (bySrc[s] || 0) + Number(r.n); ((byAgent[u] = byAgent[u] || {})[s] = (byAgent[u][s] || 0) + Number(r.n)); });
    const total = Object.values(bySrc).reduce((a, n) => a + n, 0), sources = Object.keys(bySrc).sort((a, b) => bySrc[b] - bySrc[a]);
    const pct = (a, b) => b ? Math.round(100 * a / b) + ' %' : '—';
    if (!total) { out.replaceChildren(h('p', {class:'muted'}, 'Aucun dossier « ' + (ST[pick.value] || pick.value) + ' » avec ces filtres.')); return; }
    const num = (v, sort) => h('td', {class:'crm-num', 'data-sort':sort ?? v}, String(v));
    out.replaceChildren(
      h('h4', {}, ST[pick.value] + ' par source'),
      h('div', {class:'crm-table-wrap'}, h('table', {class:'t'}, h('thead', {}, h('tr', {}, ['Source', ST[pick.value], 'Part', 'Taux sur les dossiers de la source'].map(x => h('th', {scope:'col'}, x)))),
        h('tbody', {}, sources.map(s => h('tr', {}, h('td', {}, srcName(s)), num(bySrc[s]), num(pct(bySrc[s], total), bySrc[s] / total), num(pct(bySrc[s], all[s]), bySrc[s] / (all[s] || 1))))),
        h('tfoot', {}, h('tr', {}, h('th', {scope:'row'}, 'Total'), num(total), num('100 %', 1), h('td'))))),
      h('h4', {}, ST[pick.value] + ' par source et par commercial'),
      h('div', {class:'crm-table-wrap'}, h('table', {class:'t'}, h('thead', {}, h('tr', {}, ['Commercial', ...sources.map(srcName), 'Total'].map(x => h('th', {scope:'col'}, x)))),
        h('tbody', {}, Object.entries(byAgent).sort((a, b) => Object.values(b[1]).reduce((x, y) => x + y, 0) - Object.values(a[1]).reduce((x, y) => x + y, 0))
          .map(([u, m]) => h('tr', {}, h('td', {}, u ? nameOf(u) : 'Non attribué'), ...sources.map(s => num(m[s] || 0)), num(Object.values(m).reduce((a, n) => a + n, 0))))))));
  };
  draw();
  return h('section', {class:'card stats-panel'}, h('div', {class:'bar'}, h('h3', {}, 'Clients par source'), pick),
    h('p', {class:'muted'}, 'Dossiers actuellement au statut choisi (Qualifié par défaut), par source d’arrivée et par commercial attribué, avec les filtres ci-dessus (période du dernier appel, commerciaux, groupes, catégories).'), out);
}
// Contact = client joint : toutes les réponses sauf « Ne répond pas », « À rappeler (occupé) » et « Faux numéro » (Call CRM 0.58.99).
const NOT_REACHED = ['injoignable', 'rappel', 'faux_numero'];
/** Service qualité : corriger le statut d'une fiche sans enregistrer d'appel. */
function reclassifyCard(p) {
  const status = h('select', {'aria-label':'Nouvelle qualification'}, h('option', {value:''}, '— Nouvelle qualification —'), RES.filter(k => k !== p.status).map(k => h('option', {value:k}, ST[k])));
  const reason = h('select', {'aria-label':'Motif', hidden:true}), cb = h('input', {type:'datetime-local', 'aria-label':'Date et heure de rappel', hidden:true});
  const note = h('input', {'aria-label':'Note', maxlength:2000, placeholder:'Note (facultatif)'}), msg = h('p', {class:'err', role:'status'});
  const send = h('button', {type:'submit', class:'primary', disabled:true}, 'Changer la qualification');
  status.addEventListener('change', () => {
    const d = STD[status.value] || {}, options = d.reason_options || [];
    reason.replaceChildren(h('option', {value:''}, d.reason ? '— Motif obligatoire —' : '— Motif facultatif —'), ...options.map(x => h('option', {value:x}, x)));
    reason.hidden = !options.length; reason.required = !!d.reason;
    cb.hidden = !d.callback; cb.required = !!d.callback;
    note.required = !!d.note; note.placeholder = d.note ? 'Note (obligatoire)' : 'Note (facultatif)';
    send.disabled = !status.value; msg.textContent = '';
  });
  return h('section', {class:'card crm-reclassify'}, h('h3', {}, 'Qualification de la fiche'),
    h('form', {class:'bar', onsubmit: async e => {
      e.preventDefault();
      if (send.disabled) return;
      send.disabled = true; msg.textContent = '';
      try {
        await api('/prospects/' + p.id + '/reclassify', {method:'POST', body:{from:p.status, status:status.value, reason:reason.hidden ? '' : reason.value, note:note.value,
          callback_at: !cb.hidden && cb.value ? Math.floor(new Date(cb.value).getTime() / 1000) : null}});
        await detail(p.id);
      } catch (x) { msg.textContent = x.message; send.disabled = false; }
    }}, status, reason, cb, note, send), msg,
    h('p', {class:'muted'}, 'Le changement est inscrit dans l’historique à votre nom. Il ne compte pas comme un résultat d’appel dans les statistiques.'));
}
async function stats() {
  const nameOf = u => (me.commerciaux.find(c => c.uid === u) || {name:u}).name;
  const box = h('div', {}, skel()), kpis = h('div', {class:'stats-kpis', 'aria-live':'polite'}), overview = h('div'), team = h('div'), teamTable = h('div');
  let perfSort = {k:'n', d:'desc'};
  const from = h('input', {type:'date'}), to = h('input', {type:'date'});
  const usr = multi('Commerciaux', me.commerciaux.map(u => ({v:u.uid, t:u.name})));
  const grp = multi('Groupes', me.groups.map(g => ({v:g.id, t:g.name})));
  const cat = multi('Catégories', me.options.c2.map(c => ({v:c, t:c})));
  const res = h('select', {}, h('option', {value:''}, 'Tous résultats'), RES.map(k => h('option', {value:k}, ST[k])));
  const td = t => h('td', {style:'padding:6px 4px;vertical-align:top'}, t);
  const params = () => {
    const day = (v, add) => v ? Math.floor(new Date(v + 'T00:00:00').getTime() / 1000) + add : '';
    return new URLSearchParams({user: me.can.all ? usr.values().join('|') : '', group: me.can.all ? grp.values().join('|') : '', cat: cat.values().join('|'),
      result: res.value, from: day(from.value, 0), to: day(to.value, 86400), tz: -new Date().getTimezoneOffset()});
  };
  let jp = null, jpage = 1, jsize = 10, jsort = {k:'date', d:'desc'};
  try { const v = localStorage.getItem('callcrm_jps2'); if (v !== null && [0, 5, 10, 20].includes(Number(v))) jsize = Number(v); } catch (e) {}
  const jq = h('input', {type:'search', placeholder:'Rechercher dans le journal…'});
  const jpg = h('div', {class:'bar', style:'justify-content:space-between;align-items:center;margin:8px 0'});
  const jhead = [['date', 'Date et heure'], ['direction','Sens'], ['user', 'Commercial'], ['client', 'Client'], ['phone', 'Téléphone'], ['cat', 'Catégorie'], ['result', 'Résultat'], ['note', 'Note'], ...FICHE_COLS];
  const jfixed = new Set(['p_team','p_assigned_by','p_assigned_at']); // calculées hors base : pas de tri serveur
  const jload = async () => {
    if (!jp) return;
    const p = new URLSearchParams(jp); p.set('q', jq.value); p.set('sort', jsort.k); p.set('dir', jsort.d); p.set('limit', jsize); p.set('offset', (jpage - 1) * jsize);
    try {
      const r = await api('/journal?' + p), pages = jsize ? Math.max(1, Math.ceil(r.total / jsize)) : 1;
      if (jpage > pages) { jpage = pages; return jload(); }
      const go3 = n => { jpage = n; jload(); };
      jpg.replaceChildren(h('span', {class:'muted'}, r.total + ' ligne(s), répétitions comprises — page ' + jpage + ' / ' + pages),
        h('span', {}, h('button', {disabled: jpage <= 1, onclick: () => go3(jpage - 1)}, '◀ Précédent'), ' ', h('button', {disabled: jpage >= pages, onclick: () => go3(jpage + 1)}, 'Suivant ▶'), ' ',
          h('select', {onchange: e => { jsize = Number(e.target.value); try { localStorage.setItem('callcrm_jps2', String(jsize)); } catch (x) {} jpage = 1; jload(); }},
            [5, 10, 20, 0].map(n => h('option', {value:n, selected: n === jsize}, n ? n + ' par page' : 'Tout')))));
      box.replaceChildren(r.rows.length ? h('table', {style:'width:100%;border-collapse:collapse', 'data-server-paged':'1'},
        h('thead', {}, h('tr', {}, jhead.map(([k, t]) => jfixed.has(k) ? h('th', {style:'text-align:left;padding:4px;white-space:nowrap', 'data-optional':'1'}, t) : h('th', {style:'text-align:left;padding:4px;cursor:pointer;white-space:nowrap;user-select:none', 'data-optional':k.startsWith('p_')?'1':null, title:'Trier', onclick: () => { if (jsort.k === k) jsort.d = jsort.d === 'asc' ? 'desc' : 'asc'; else { jsort.k = k; jsort.d = k === 'date' ? 'desc' : 'asc'; } jpage = 1; jload(); }},
          t + ' ', h('small', {style: jsort.k === k ? '' : 'opacity:.35'}, jsort.k === k ? (jsort.d === 'asc' ? '▲' : '▼') : '⇅'))))),
        h('tbody', {}, r.rows.map(x => h('tr', {style:'border-top:1px solid var(--color-border);cursor:pointer', onclick: () => detail(x.prospect_id)},
          td(fmt(Number(x.created_at))), td(x.call_direction==='inbound'?'Entrant':x.call_direction==='outbound'?'Sortant':'Indéterminé'),
          td(x.user_name), td(h('button',{type:'button',onclick:e=>{e.stopPropagation();detail(x.prospect_id);}},nm(x))), td(x.phone), td(x.c2 || ''), td(badge(x.result), x.reason ? ' · ' + x.reason : ''), td(x.note || ''), FICHE_COLS.map(([k]) => td(ficheText(k, x) || '—')))))) : h('p', {class:'muted'}, 'Aucun appel.'));
    } catch (e) { box.replaceChildren(h('p', {class:'err'}, e.message)); }
  };
  let jt; jq.addEventListener('input', () => { clearTimeout(jt); jt = setTimeout(() => { jpage = 1; jload(); }, 300); });
  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const hbox = h('div');
  const setRange = (a, b) => { from.value = a ? iso(a) : ''; to.value = b ? iso(b) : ''; load(); };
  const dAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return d; };
  const presets = h('span', {style:'display:inline-flex;gap:4px;flex-wrap:wrap'},
    h('button', {onclick: () => setRange(new Date(), new Date())}, 'Aujourd’hui'),
    h('button', {onclick: () => setRange(dAgo(1), dAgo(1))}, 'Hier'),
    h('button', {onclick: () => setRange(dAgo(6), new Date())}, '7 jours'),
    h('button', {onclick: () => { const n = new Date(); setRange(new Date(n.getFullYear(), n.getMonth(), 1), n); }}, 'Ce mois'),
    h('button', {onclick: () => setRange(null, null)}, 'Toute la période'));
  from.value = to.value = iso(new Date());
  const upd = h('span', {class:'muted'});
  const rbtn = h('button', {class:'primary', onclick: () => load()}, '↻ Actualiser');
  const load = async () => {
    const p = params();
    refreshPersonalTimes();
    rbtn.disabled = true; rbtn.textContent = '↻ Actualisation…';
    try {
      jp = p; jpage = 1;
      const [, s] = await Promise.all([jload(), api('/stats?' + p)]);
      hbox.replaceChildren(hoursChart(s.hours || []));
      upd.textContent = 'Mis à jour à ' + new Date().toLocaleTimeString('fr-FR', {hour:'2-digit', minute:'2-digit', second:'2-digit'});
      const by = {};
      s.calls.forEach(c => { (by[c.user_id] = by[c.user_id] || {})[c.result] = c.n; });
      const cbk = new Set(Object.values(STD).filter(x => x.callback).map(x => x.key)), perf = {};
      s.calls.forEach(c => { const o = perf[c.user_id] = perf[c.user_id] || {n:0, ct:0, it:0}; const n = Number(c.n); o.n += n; if (!NOT_REACHED.includes(c.result)) o.ct += n; if (c.result === 'interesse') o.it += n; });
      Object.keys(s.today || {}).forEach(u => { perf[u] = perf[u] || {n:0, ct:0, it:0}; });
      const phoneKpi = h('div', {class:'stats-kpi', title:tip('Appels téléphoniques')}, h('span', {}, 'Appels téléphoniques'), h('strong', {}, '…'), h('small', {}, 'reçus et sortants'));
      const pct = (a, b) => b ? Math.round(100 * a / b) + ' %' : '—';
      const goal = Number(s.goal) || 0;
      const rsum = (s.reasons || []).reduce((a, x) => a + Number(x.n), 0);
      const totals = Object.values(perf).reduce((a, o) => ({n:a.n + o.n, ct:a.ct + o.ct, it:a.it + o.it}), {n:0, ct:0, it:0});
      const byResult = {}; s.calls.forEach(c => { byResult[c.result] = (byResult[c.result] || 0) + Number(c.n); });
      const callbacks = [...cbk].reduce((a, k) => a + (byResult[k] || 0), 0);
      const kpi = (label, value, note, tone = '') => h('div', {class:'stats-kpi' + (tone ? ' ' + tone : ''), title:tip(label)}, h('span', {}, label), h('strong', {}, String(value)), note ? h('small', {}, note) : '');
      const todayAll = Object.values(s.today || {}).reduce((a, n) => a + Number(n), 0);
      kpis.replaceChildren(
        kpi('Résultats saisis', totals.n, 'sur la période'),
        phoneKpi,
        kpi('Fiches traitées', Object.values(s.cases || {}).reduce((a, n) => a + Number(n), 0), 'fiches différentes'),
        kpi('Contacts', totals.ct, 'taux de contact ' + pct(totals.ct, totals.n), 'ok'),
        kpi('Intéressés', totals.it, 'taux d’intérêt ' + pct(totals.it, totals.ct), 'hot'),
        kpi('À rappeler', callbacks, 'sans réponse ou rappel'),
        kpi('Faux numéros', byResult.faux_numero || 0, pct(byResult.faux_numero || 0, totals.n) + ' des résultats', 'warn'),
        kpi('Aujourd’hui', todayAll, goal && me.role === 'commercial' ? 'objectif ' + goal : 'résultats saisis du jour'));
      const bars = (entries, colorOf) => {
        const max = Math.max(1, ...entries.map(([, n]) => n)), sumN = entries.reduce((a, [, n]) => a + n, 0);
        return entries.length ? h('div', {class:'stats-bars'}, entries.map(([label, n, key]) => h('div', {class:'stats-bar'},
          h('span', {class:'stats-bar-label', title:label}, label),
          h('span', {class:'stats-bar-track'}, h('span', {style:'width:' + (n / max * 100) + '%;background:' + colorOf(key)})),
          h('span', {class:'stats-bar-value'}, h('strong', {}, String(n)), ' ' + pct(n, sumN))))) : h('p', {class:'muted'}, 'Aucune donnée sur la période.');
      };
      const resultEntries = Object.entries(byResult).map(([k, n]) => [ST[k] || k, n, k]).sort((a, b) => b[1] - a[1]);
      const reasonEntries = (s.reasons || []).map(x => [x.reason, Number(x.n), '']).sort((a, b) => b[1] - a[1]);
      overview.replaceChildren(
        h('div', {class:'stats-grid'},
          h('section', {class:'card stats-panel'}, h('h3', {}, 'Résultats des appels'), h('p', {class:'muted'}, 'Tous les résultats saisis sur la période, rappels compris ; plusieurs résultats sur une fiche comptent séparément, sauf s’ils sont identiques et enregistrés en moins d’une minute.'), bars(resultEntries, k => STC[k] || '#3b82f6')),
          h('section', {class:'card stats-panel'}, h('h3', {}, 'Résultats saisis par heure'), hbox),
          h('section', {class:'card stats-panel'}, h('h3', {}, 'Motifs de refus'), bars(reasonEntries, () => '#f97316')),
          h('section', {class:'card stats-panel'}, h('h3', {}, 'Dossiers par statut'), statusChart(s.status))), sourceStats(s.sources || [], nameOf));
      let phone = null;
      const toRow = ([u, o]) => ({u, name:nameOf(u), today:Number((s.today || {})[u] || 0), ...o, tel:phone ? Number(phone[u] || 0) : -1, cases:Number((s.cases || {})[u] || 0), rc:o.n ? o.ct / o.n : 0, ri:o.ct ? o.it / o.ct : 0});
      let perfRows = Object.entries(perf).map(toRow);
      const cols = [['name','Commercial'],['today', goal ? 'Aujourd’hui / objectif' : 'Aujourd’hui'],['n','Résultats saisis'],['tel','Appels téléphoniques'],['cases','Fiches traitées'],['ct','Contacts'],['rc','Taux de contact'],['it','Intéressés'],['ri','Taux d’intérêt']];
      const best = k => Math.max(0, ...perfRows.map(r => r[k]));
      const drawTeam = () => {
        const rows = perfRows.slice().sort((a, b) => { const o = perfSort.k === 'name' ? a.name.localeCompare(b.name, 'fr') : a[perfSort.k] - b[perfSort.k]; return (perfSort.d === 'desc' ? -o : o) || a.name.localeCompare(b.name, 'fr'); });
        const cell = (r, k) => {
          if (k === 'name') return h('td', {}, h('strong', {}, r.name));
          if (k === 'today') return h('td', {}, r.today + (goal ? ' / ' + goal + ' ' : ''), goal ? h('span', {class:'pbar'}, h('span', {style:'width:' + Math.min(100, Math.round(100 * r.today / goal)) + '%'})) : '');
          const v = k === 'tel' && !phone ? '—' : k === 'rc' ? pct(r.ct, r.n) : k === 'ri' ? pct(r.it, r.ct) : r[k];
          return h('td', {class: r[k] && r[k] === best(k) && perfRows.length > 1 ? 'stats-best' : ''}, String(v));
        };
        teamTable.replaceChildren(perfRows.length ? h('div', {class:'presence-table'}, h('table', {class:'t'},
          h('thead', {}, h('tr', {}, cols.map(([k, t]) => h('th', {scope:'col', 'aria-sort': perfSort.k === k ? (perfSort.d === 'asc' ? 'ascending' : 'descending') : 'none'},
            h('button', {type:'button', class:'stats-sort', onclick:() => { perfSort = {k, d: perfSort.k === k && perfSort.d === 'desc' ? 'asc' : (k === 'name' ? 'asc' : 'desc')}; drawTeam(); }}, t, ' ', h('small', {}, perfSort.k === k ? (perfSort.d === 'asc' ? '▲' : '▼') : '⇅')))))),
          h('tbody', {}, rows.map(r => h('tr', {}, cols.map(([k]) => cell(r, k))))))) : h('p', {class:'muted'}, 'Aucun appel sur la période.'));
      };
      drawTeam();
      team.replaceChildren(
        h('section', {class:'card stats-panel'}, h('h3', {}, me.can.all ? 'Performance par commercial' : 'Ma performance'), teamTable,
          h('p', {class:'muted'}, 'Contact = appel abouti (hors « sans réponse / à rappeler » et faux numéro). Taux d’intérêt = intéressés / contacts. En vert : meilleur résultat de l’équipe.')),
        h('section', {class:'card stats-panel'}, h('h3', {}, 'Résultats par commercial'), callResponsesTable(s.calls)));
      // Appels du standard : chargés après, pour ne pas retarder la page.
      const showPhone = (value, note) => phoneKpi.replaceChildren(h('span', {}, 'Appels téléphoniques'), h('strong', {}, String(value)), h('small', {}, note));
      if (p.get('cat') || p.get('result')) showPhone('—', 'sans filtre catégorie ou résultat');
      else api('/stats/phone?' + p).then(r => {
        if (jp !== p) return;
        phone = r.agents; showPhone(r.total, 'reçus et sortants');
        Object.keys(phone).forEach(u => { if (Number(phone[u])) perf[u] = perf[u] || {n:0, ct:0, it:0}; });
        perfRows = Object.entries(perf).map(toRow); drawTeam();
      }).catch(e => showPhone('—', e.message));
    } catch (e) { box.replaceChildren(h('p', {class:'err'}, e.message)); }
    rbtn.disabled = false; rbtn.textContent = '↻ Actualiser';
  };
  const xl = async () => {
    try {
      const r = await fetch(API + '/export?' + params(), {headers:{requesttoken: tok()}});
      if (!r.ok) throw new Error('Erreur ' + r.status);
      const blob = await r.blob();
      if (window.CRMApp && window.CRMApp.saveFile) {
        const rd = new FileReader();
        rd.onload = () => window.CRMApp.saveFile('callcrm_resultats.xlsx', String(rd.result).split(',')[1]);
        rd.readAsDataURL(blob);
        return;
      }
      const u = URL.createObjectURL(blob);
      const a = h('a', {href:u, download:'callcrm_resultats.xlsx'});
      document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(u);
    } catch (e) { alert(e.message); }
  };
  const panels = {overview:h('div', {class:'stats-tabpanel'}, kpis, overview, me.role === 'commercial' ? personalTimesCard() : ''),
    team:h('div', {class:'stats-tabpanel'}, team),
    calls:h('div', {class:'stats-tabpanel'}, callDashboardCard()),
    journal:h('div', {class:'stats-tabpanel'}, h('h3', {}, 'Journal des appels'), h('div', {class:'bar'}, jq), jpg, h('div', {style:'overflow-x:auto'}, box))};
  const tabs = [['overview','Vue d’ensemble'],['team', me.can.all ? 'Équipe' : 'Ma performance'],['calls','Appels entrants'],['journal','Journal des appels']].filter(([k]) => k !== 'calls' || panels.calls.textContent);
  let current = 'overview'; try { const v = localStorage.getItem('callcrm_stats_tab'); if (tabs.some(([k]) => k === v)) current = v; } catch (e) {}
  const tabButtons = tabs.map(([k, t]) => h('button', {type:'button', role:'tab', id:'stats-tab-' + k, 'aria-controls':'stats-panel-' + k, onclick:() => pick(k)}, t));
  const pick = k => { current = k; try { localStorage.setItem('callcrm_stats_tab', k); } catch (e) {}
    tabs.forEach(([key], i) => { const on = key === k; tabButtons[i].setAttribute('aria-selected', String(on)); tabButtons[i].tabIndex = on ? 0 : -1; panels[key].hidden = !on; }); };
  Object.entries(panels).forEach(([k, el]) => { el.id = 'stats-panel-' + k; el.setAttribute('role', 'tabpanel'); el.setAttribute('aria-labelledby', 'stats-tab-' + k); });
  const tablist = h('div', {class:'stats-tabs', role:'tablist', 'aria-label':'Sections des statistiques', onkeydown:e => {
    if (!['ArrowLeft','ArrowRight'].includes(e.key)) return; const i = tabs.findIndex(([k]) => k === current), n = tabs.length;
    const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : n - 1)) % n][0]; pick(next); tabButtons[tabs.findIndex(([k]) => k === next)].focus(); }}, tabButtons);
  show(h('div', {class:'stats-head'}, h('h2', {}, me.can.all ? 'Statistiques' : 'Mes statistiques', scopeNote()), upd, me.can.analytics ? h('button', {type:'button', class:'primary', onclick: () => go('analyses')}, '📊 Mes analyses') : ''),
    h('div', {class:'card stats-filters bar'}, me.can.all ? [usr.el, grp.el] : '', cat.el, res, h('label', {}, 'Du ', from), h('label', {}, 'Au ', to), presets, rbtn, me.can.export ? h('button', {onclick: xl, title: me.can.export_phone ? '' : 'Export sans numéros de téléphone'}, '⬇ Excel' + (me.can.export_phone ? '' : ' (sans téléphone)')) : ''),
    tablist, ...tabs.map(([k]) => panels[k]));
  pick(current);
  [usr.el, grp.el, cat.el, res, from, to].forEach(e => e.addEventListener('change', load));
  load();
}

/** Lit un fichier Excel (.xls/.xlsx), nettoie les lignes, supprime les doublons de numéros ; renvoie {csv, total, kept, dupInFile, empty}. */
async function excelToCsv(f) {
  if (!window.XLSX) throw new Error('Lecteur Excel indisponible : rechargez la page (Ctrl+F5).');
  const wb = XLSX.read(await f.arrayBuffer(), {type:'array'});
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws) throw new Error('Feuille Excel vide.');
  const rows = XLSX.utils.sheet_to_json(ws, {header:1, raw:false, defval:''}).map(r => r.map(c => String(c == null ? '' : c).replace(/\s+/g, ' ').trim()));
  const flat = v => String(v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const digits = v => { let d = String(v).replace(/\D+/g, ''); if (d.startsWith('00213')) d = d.slice(5); else if (d.startsWith('213') && d.length >= 11) d = d.slice(3); if (d && d[0] !== '0') d = '0' + d; return d; };
  const looksPhone = v => digits(v).length >= 9;
  // en-tête : si la 1re ligne contient déjà un numéro, il n'y a pas d'en-tête
  let start = 1; const first = rows[0] || [];
  if (first.some(looksPhone) && !first.some(c => /t[eé]l|phone|nom|name/i.test(c))) start = 0;
  // colonnes : par nom d'en-tête si reconnu, sinon ordre standard
  const std = [/nom|name|client/, /t[eé]l|phone|mobile|gsm|num/, /wilaya/, /cat[eé]g|produit/, /emploi|profession|job/, /salaire|revenu/, /comment|remarque|note|observ/];
  const cust = (me.fields || []).filter(f => !f.builtin);
  const cmap = cust.map(f => start === 0 ? -1 : first.findIndex(c => flat(c) === flat(f.label)));
  const idx = std.map((re, i) => { if (start === 0) return i; const j = first.findIndex((c, k) => !cmap.includes(k) && re.test(flat(c))); return j; });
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
  const head = ['Nom', 'Téléphone', 'Wilaya', 'Catégorie', 'Emploi', 'Salaire', 'Commentaire', ...cust.map(f => f.label)];
  const csv = '\uFEFF' + [head, ...out].map(r => r.map(q).join(';')).join('\r\n');
  return {csv, extras: cust.map(f => f.key), total: rows.length - start - empty, kept: out.length, dupInFile: dup, empty};
}
const TYPE_LABELS = {text:'Texte libre', textarea:'Texte long', number:'Nombre', date:'Date', email:'E-mail', yesno:'Oui / Non', select:'Liste (un seul choix)', multiselect:'Liste (plusieurs choix)', whatsapp:'Numéro WhatsApp (algérien ou international)'};
function fieldsEditor() {
  let list = JSON.parse(JSON.stringify(me.fields || []));
  const out = h('span', {class:'muted'}), box = h('div');
  const draw = () => {
    box.replaceChildren(...list.map((f, i) => {
      const lab = h('input', {value:f.label, style:'flex:1;min-width:140px', oninput: e => { f.label = e.target.value; }});
      const typ = h('select', {disabled: f.locked, onchange: e => { f.type = e.target.value; if (['select', 'multiselect'].includes(f.type) && !(f.options || []).length) f.options = (f.defaultOptions || []).slice(); draw(); }},
        f.locked ? h('option', {}, f.key === 'phone' ? 'Téléphone' : f.key === 'c2' ? 'Liste (catégories)' : 'Texte') : Object.entries(TYPE_LABELS).map(([v, l]) => h('option', {value:v, selected: f.type === v}, l)));
      const req = h('label', {style:'white-space:nowrap'}, h('input', {type:'checkbox', checked: f.required, disabled: f.key === 'lastname', onchange: e => { f.required = e.target.checked; }}), ' Obligatoire');
      const vis = f.builtin ? (['lastname', 'phone'].includes(f.key) ? '' : h('label', {style:'white-space:nowrap'}, h('input', {type:'checkbox', checked: !f.hidden, onchange: e => { f.hidden = !e.target.checked; }}), ' Affiché')) : '';
      const mv = (d) => () => { const j = i + d; if (j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; draw(); };
      const del = f.builtin ? '' : h('button', {title:'Supprimer ce champ', onclick: () => { if (confirm('Supprimer le champ « ' + f.label + ' » ? Les valeurs déjà saisies ne seront plus affichées.')) { list.splice(i, 1); draw(); } }}, '🗑');
      const opts = ['select', 'multiselect'].includes(f.type) && !(f.locked) ? h('textarea', {rows:3, placeholder:'Un choix par ligne', style:'width:100%;box-sizing:border-box;margin-top:4px', oninput: e => { f.options = e.target.value.split('\n'); }}, (f.options || []).join('\n')) : '';
      return h('div', {style:'border-top:1px solid var(--color-border);padding:8px 0'},
        h('div', {style:'display:flex;flex-wrap:wrap;gap:8px;align-items:center'}, lab, typ, req, vis,
          h('button', {title:'Monter', onclick: mv(-1)}, '↑'), h('button', {title:'Descendre', onclick: mv(1)}, '↓'), del), opts,
        f.key === 'lastname' ? h('div', {class:'muted'}, 'Champ obligatoire en permanence.') : f.key === 'phone' ? h('div', {class:'muted'}, 'Numéro algérien vérifié et sans doublon ; indispensable pour appeler (WhatsApp, rappels, enregistrements).') : f.key === 'c2' ? h('div', {class:'muted'}, 'Sert à répartir les prospects entre les équipes : le type reste une liste de catégories.') : '');
    }));
  };
  draw();
  return h('div', {class:'card'}, h('h3', {}, 'Champs de la fiche client'),
    h('p', {class:'muted'}, 'Renommez, réordonnez, masquez ou supprimez les champs, changez leur type (texte, nombre, date, liste à un ou plusieurs choix…) et choisissez lesquels sont obligatoires. Seul « Nom et prénom » est toujours obligatoire.'),
    box,
    h('div', {style:'margin-top:8px;display:flex;gap:8px;align-items:center;flex-wrap:wrap'},
      h('button', {onclick: () => { list.push({key:'', label:'Nouveau champ', type:'text', required:false, builtin:false, options:[]}); draw(); }}, '+ Ajouter un champ'),
      h('button', {class:'primary', onclick: async () => {
        out.textContent = '…';
        try { const r = await api('/fields', {method:'POST', body:{fields:list}}); me.fields = r.fields; list = JSON.parse(JSON.stringify(r.fields)); draw(); out.textContent = 'Champs enregistrés.'; }
        catch (e) { out.textContent = e.message; }
      }}, 'Enregistrer les champs'), out));
}
function statusesEditor() {
  let list = JSON.parse(JSON.stringify(me.statuses || []));
  const out = h('span', {class:'muted'}), box = h('div');
  const draw = () => {
    box.replaceChildren(...list.map((f, i) => {
      const nw = f.key === 'nouveau';
      const lab = h('input', {value:f.label, style:'flex:1;min-width:140px', oninput: e => { f.label = e.target.value; }});
      const col = h('input', {type:'color', value:f.color, title:'Couleur', oninput: e => { f.color = e.target.value; }});
      const cb = nw ? '' : h('label', {style:'white-space:nowrap'}, h('input', {type:'checkbox', checked: f.callback, onchange: e => { f.callback = e.target.checked; }}), ' Date de rappel');
      const nt = nw ? '' : h('label', {style:'white-space:nowrap'}, h('input', {type:'checkbox', checked: f.note, onchange: e => { f.note = e.target.checked; }}), ' Note obligatoire');
      const rs = nw ? '' : h('label', {style:'white-space:nowrap'}, h('input', {type:'checkbox', checked: f.reason, onchange: e => { f.reason = e.target.checked; }}), ' Motif obligatoire');
      const ac = nw ? '' : h('label', {style:'white-space:nowrap'}, h('input', {type:'checkbox', checked: f.active, onchange: e => { f.active = e.target.checked; }}), ' Actif');
      const tb = nw ? '' : h('label', {style:'white-space:nowrap', title:'Le statut a son propre onglet dans Dossiers clients (sinon, avec une date de rappel, il est dans « À rappeler »)'},
        h('input', {type:'checkbox', checked: f.tab ?? !f.callback, onchange: e => { f.tab = e.target.checked; }}), ' Onglet dans Dossiers clients');
      const mv = d => () => { const j = i + d; if (j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; draw(); };
      const del = f.builtin ? '' : h('button', {title:'Supprimer', onclick: () => { if (confirm('Supprimer la réponse « ' + f.label + ' » ?')) { list.splice(i, 1); draw(); } }}, '🗑');
      return h('div', {style:'border-top:1px solid var(--color-border);padding:8px 0;display:flex;flex-wrap:wrap;gap:8px;align-items:center'}, col, lab, cb, nt, rs, ac, tb,
        h('button', {onclick: mv(-1)}, '↑'), h('button', {onclick: mv(1)}, '↓'), del, !nw ? h('label',{style:'width:100%'},'Motifs de cette réponse (un par ligne)',h('textarea',{rows:3,style:'width:100%',oninput:e=>{f.reason_options=e.target.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);}},(f.reason_options||[]).join('\n'))) : '', nw ? h('span', {class:'muted'}, 'Statut initial (pas une réponse d’appel).') : '');
    }));
  };
  draw();
  return h('div', {class:'card'}, h('h3', {}, 'Réponses d’appel / statuts'),
    h('p', {class:'muted'}, 'Renommez, recolorez, réordonnez, désactivez ou ajoutez des réponses (intéressé, ne répond pas…). « Date de rappel » : le commercial doit fixer un rappel et le prospect apparaît dans « À rappeler ». « Motif obligatoire » : le commercial doit choisir un motif (liste modifiable dans « Réglages des appels »). Une réponse déjà utilisée ne peut pas être supprimée : désactivez-la.'),
    box,
    h('div', {style:'margin-top:8px;display:flex;gap:8px;align-items:center;flex-wrap:wrap'},
      h('button', {onclick: () => { list.push({key:'', label:'Nouvelle réponse', color:'#607d8b', callback:false, note:false, reason:false, active:true, builtin:false}); draw(); }}, '+ Ajouter une réponse'),
      h('button', {class:'primary', onclick: async () => {
        out.textContent = '…';
        try { const r = await api('/statuses', {method:'POST', body:{statuses:list}}); me.statuses = r.statuses; applyStatuses(); list = JSON.parse(JSON.stringify(r.statuses)); draw(); out.textContent = 'Enregistré. Rechargez la page pour mettre à jour les onglets.'; }
        catch (e) { out.textContent = e.message; }
      }}, 'Enregistrer les réponses'), out));
}
function transferCard() {
  const com = me.commerciaux || [];
  const from = h('select', {}, h('option', {value:'__none'}, 'Non assignés'), com.map(u => h('option', {value:u.uid}, u.name)));
  const to = h('select', {}, h('option', {value:''}, '— Choisir —'), h('option', {value:'__none'}, 'Non assigné'), com.map(u => h('option', {value:u.uid}, u.name)));
  const st = h('select', {}, h('option', {value:'nouveau'}, 'Nouveau (À traiter)'), h('option', {value:''}, 'Tous les statuts'),
    Object.entries(ST).filter(([v]) => v !== 'nouveau').map(([v, l]) => h('option', {value:v}, l)));
  const lim = h('input', {type:'number', min:0, placeholder:'Tous', style:'width:90px'});
  const out = h('div', {class:'muted', style:'margin-top:6px'});
  const body = dry => ({from:from.value, to:to.value, status:st.value, limit:lim.value ? Number(lim.value) : 0, dry});
  const prev = async () => {
    if (!to.value) { out.textContent = 'Choisissez le commercial destinataire.'; return; }
    out.textContent = '…';
    try { const r = await api('/transfer', {method:'POST', body:body(true)}); out.textContent = r.count + ' prospect(s) seront transférés.'; }
    catch (e) { out.textContent = e.message; }
  };
  return h('div', {class:'card'}, h('h3', {}, 'Transférer des prospects entre commerciaux'),
    h('p', {class:'muted'}, 'Déplace en masse les prospects d’un commercial vers un autre ou vers Non assigné (par défaut : seulement les « Nouveau », les plus anciens d’abord). Laissez « Quantité » vide pour tout transférer, ou saisissez un nombre pour n’en transférer qu’une partie.'),
    h('div', {class:'bar'}, h('label', {}, 'De ', from), h('label', {}, 'Vers ', to)),
    h('div', {class:'bar'}, h('label', {}, 'Statut ', st), h('label', {}, 'Quantité max ', lim)),
    h('div', {class:'bar'}, h('button', {onclick: prev}, 'Compter'), h('button', {class:'primary', onclick: async () => {
      if (!to.value) { out.textContent = 'Choisissez le commercial destinataire.'; return; }
      let n; try { n = (await api('/transfer', {method:'POST', body:body(true)})).count; } catch (e) { out.textContent = e.message; return; }
      if (!n) { out.textContent = 'Aucun prospect à transférer.'; return; }
      const nm = u => (com.find(x => x.uid === u) || {name:'Non assignés'}).name;
      if (!confirm('Transférer ' + n + ' prospect(s) de « ' + nm(from.value === '__none' ? '' : from.value) + ' » vers « ' + nm(to.value) + ' » ?')) return;
      out.textContent = '…';
      try { const r = await api('/transfer', {method:'POST', body:body(false)}); out.textContent = '✔ ' + r.transferred + ' prospect(s) transféré(s).'; }
      catch (e) { out.textContent = e.message; }
    }}, 'Transférer')), out);
}
function bulkStatusCard() {
  const com = me.commerciaux || [];
  const who = h('select', {}, h('option', {value:'__all'}, 'Tous les commerciaux'), h('option', {value:''}, 'Non assignés'), com.map(u => h('option', {value:u.uid}, u.name)));
  const chk = Object.entries(ST).map(([v, l]) => ({v, el: h('input', {type:'checkbox', value:v, checked: v === 'injoignable' || v === 'pas_interesse'})}));
  const to = h('select', {}, Object.entries(ST).map(([v, l]) => h('option', {value:v, selected: v === 'nouveau'}, l)));
  const mode = h('select', {}, h('option', {value:'keep'}, 'Garder le commercial actuel'), h('option', {value:'none'}, 'Rendre non assignés (à répartir ensuite)'), h('option', {value:'user'}, 'Affecter à un commercial…'));
  const dest = h('select', {style:'display:none'}, h('option', {value:''}, '— Choisir —'), com.map(u => h('option', {value:u.uid}, u.name)));
  mode.addEventListener('change', () => { dest.style.display = mode.value === 'user' ? '' : 'none'; });
  const lim = h('input', {type:'number', min:0, placeholder:'Tous', style:'width:90px'});
  const out = h('div', {class:'muted', style:'margin-top:6px'});
  const body = dry => ({from_status: chk.filter(c => c.el.checked).map(c => c.v), assigned:who.value, to_status:to.value, assign_mode:mode.value, assign_to:dest.value, limit: lim.value ? Number(lim.value) : 0, dry});
  const prev = async () => { out.textContent = '…'; try { const r = await api('/bulkstatus', {method:'POST', body:body(true)}); out.textContent = r.count + ' prospect(s) concernés.'; } catch (e) { out.textContent = e.message; } };
  return h('div', {class:'card'}, h('h3', {}, 'Changer le statut des prospects en masse'),
    h('p', {class:'muted'}, 'Sélectionnez les statuts d’origine (aucun coché = tous), éventuellement un commercial, puis le nouveau statut. Exemple : « Ne répond pas » et « Pas intéressé » → « Nouveau », puis répartissez-les. Les rappels prévus et le compteur de tentatives sont remis à zéro ; l’historique des appels est conservé. Pour une sélection précise, cochez les fiches dans les listes.'),
    h('div', {style:'display:flex;flex-wrap:wrap;gap:4px 14px;padding:4px 0'}, chk.map((c, i) => h('label', {style:'white-space:nowrap'}, c.el, ' ' + ST[c.v]))),
    h('div', {class:'bar'}, h('label', {}, 'Commercial ', who), h('label', {}, 'Quantité max ', lim)),
    h('div', {class:'bar'}, h('label', {}, 'Nouveau statut ', to), mode, dest),
    h('div', {class:'bar'}, h('button', {onclick: prev}, 'Compter'), h('button', {class:'primary', onclick: async () => {
      if (mode.value === 'user' && !dest.value) { out.textContent = 'Choisissez le commercial destinataire.'; return; }
      let n; try { n = (await api('/bulkstatus', {method:'POST', body:body(true)})).count; } catch (e) { out.textContent = e.message; return; }
      if (!n) { out.textContent = 'Aucun prospect concerné.'; return; }
      if (!confirm('Passer ' + n + ' prospect(s) en « ' + ST[to.value] + ' » ?')) return;
      out.textContent = '…';
      try { const r = await api('/bulkstatus', {method:'POST', body:body(false)}); out.textContent = '✔ ' + r.changed + ' prospect(s) mis à jour.'; }
      catch (e) { out.textContent = e.message; }
    }}, 'Appliquer')), out);
}
function settingsCard() {
  const P = me.prefs || {};
  const num = (v, w = 70) => h('input', {type:'number', min:0, value:v || 0, style:'width:' + w + 'px'});
  const max = num(P.max_callbacks), gap = num(P.cb_gap, 80), goal = num(P.goal, 80);
  const from = h('input', {type:'time', value:P.cb_from || ''}), to = h('input', {type:'time', value:P.cb_to || ''});
  const tz = h('input', {value:P.tz || 'Africa/Algiers', style:'width:160px'});
  const rs = h('textarea', {rows:6, style:'width:100%;box-sizing:border-box'}, (P.reasons || []).join('\n'));
  const wq = h('textarea', {rows:6, style:'width:100%;box-sizing:border-box', 'aria-label':'Réponses WhatsApp rapides'}, (P.wa_quick || []).join('\n\n'));
  const out = h('span', {class:'muted'});
  return h('div', {class:'card'}, h('h3', {}, 'Réglages des appels'),
    h('p', {class:'muted'}, 'Limite de tentatives : après ce nombre de tentatives sans succès (réponses avec date de rappel : « Ne répond pas », « À rappeler »…), le prospect passe automatiquement en « Injoignable / faux numéro ». Avec 3, la 3e tentative sans succès clôture le prospect. 0 = illimité.'),
    h('div', {class:'bar'}, h('label', {}, 'Tentatives maximum ', max)),
    h('p', {class:'muted'}, 'Plage de rappel : heures entre lesquelles un rappel peut être programmé (vider les deux champs = aucune limite). Espacement : délai minimum entre l’appel et le rappel programmé (0 = aucun).'),
    h('div', {class:'bar'}, h('label', {}, 'Plage de rappel de ', from), h('label', {}, 'à ', to), h('label', {}, 'Espacement minimum (min) ', gap), h('label', {}, 'Fuseau horaire ', tz)),
    h('p', {class:'muted'}, 'Objectif quotidien : nombre d’appels attendus par commercial et par jour (0 = pas d’objectif).'),
    h('div', {class:'bar'}, h('label', {}, 'Appels par jour ', goal)),
    h('p', {class:'muted'}, 'Motifs de refus proposés pour les réponses « Motif obligatoire » (un par ligne).'), rs,
    h('p', {class:'muted'}, 'Réponses WhatsApp rapides proposées aux commerciaux (séparées par une ligne vide ; {nom} est remplacé par le nom du client).'), wq,
    h('div', {class:'bar'}, h('button', {class:'primary', onclick: async () => {
      out.textContent = '…';
      try {
        const r = await api('/callprefs', {method:'POST', body:{max_callbacks:Number(max.value) || 0, cb_gap:Number(gap.value) || 0, goal:Number(goal.value) || 0, cb_from:from.value, cb_to:to.value, tz:tz.value, reasons:rs.value, wa_quick:wq.value}});
        me.prefs = r.prefs; me.max_callbacks = r.max_callbacks; out.textContent = '✔ Réglages enregistrés.';
      } catch (e) { out.textContent = e.message; }
    }}, 'Enregistrer'), out));
}
/** Liste de commerciaux à cocher (affectation à l'import / à la répartition). */
function commPicker(title) {
  const all = h('input', {type:'checkbox', onchange: () => boxes.forEach(x => x.cb.checked = all.checked)});
  const boxes = (me.commerciaux || []).map(u => ({u, cb: h('input', {type:'checkbox'})}));
  return {el: h('div', {style:'margin:6px 0'}, h('strong', {}, title),
      h('div', {style:'max-height:180px;overflow:auto;border:1px solid var(--color-border);border-radius:6px;padding:6px;margin-top:4px'},
        h('label', {}, all, ' Tout cocher / décocher'), ...boxes.map(x => h('label', {style:'display:block'}, x.cb, ' ' + x.u.name)))),
    values: () => boxes.filter(x => x.cb.checked).map(x => x.u.uid)};
}
const AUDIT = {transfer:'Transfert', reclassify:'Qualification modifiée', status:'Changement de statut', auto_close:'Clôture automatique', assign:'Affectation', import:'Import', distribute:'Répartition', release:'Réattribution', delete:'Suppression', export:'Export', settings:'Réglages', sim:'Simulation cuisine', wa_route:'Orientation WhatsApp par poste'};
function auditCard() {
  const box = h('div'), out = h('div', {class:'muted'});
  const act = h('select', {}, h('option', {value:''}, 'Toutes les actions'), Object.entries(AUDIT).map(([k, l]) => h('option', {value:k}, l)));
  let page = 1, sort='date', dir='desc'; const size = 20;
  const columns=[['date','Date et heure'],['user','Utilisateur'],['action','Action'],['client','Fiche'],['detail','Détail']];
  const sortBy=key=>{dir=key===sort&&dir==='asc'?'desc':'asc';sort=key;page=1;load();};
  const load = async () => {
    box.textContent = '…';
    try {
      const r = await api('/audit?' + new URLSearchParams({action:act.value, sort, dir, limit:size, offset:(page - 1) * size}));
      const pages = Math.max(1, Math.ceil(r.total / size));
      out.replaceChildren(r.total + ' événement(s) — page ' + page + ' / ' + pages + ' ', h('button', {disabled: page <= 1, onclick: () => { page--; load(); }}, '◀'), ' ', h('button', {disabled: page >= pages, onclick: () => { page++; load(); }}, '▶'));
      box.replaceChildren(r.rows.length ? h('div', {style:'overflow-x:auto'}, h('table', {class:'t', 'data-server-paged':'1'}, h('thead', {}, h('tr', {}, columns.map(([key,label])=>sortableHeading(label,key,sort,dir,sortBy)))),
        h('tbody', {}, r.rows.map(x => h('tr', {}, h('td', {style:'white-space:nowrap'}, fmtS(Number(x.created_at))), h('td', {}, x.user_name || '—'), h('td', {}, AUDIT[x.action] || x.action),
          h('td', {}, x.prospect_id ? h('a', {href:'#', onclick: e => { e.preventDefault(); detail(Number(x.prospect_id)); }}, '#' + x.prospect_id) : ''), h('td', {}, x.detail || '')))))) : h('p', {class:'muted'}, 'Aucun événement.'));
    } catch (e) { box.textContent = e.message; }
  };
  act.addEventListener('change', () => { page = 1; load(); });
  return h('div', {class:'card'}, h('h3', {}, 'Journal d’activité'),
    h('p', {class:'muted'}, 'Transferts, clôtures automatiques, imports, exports, suppressions : qui, quand, quoi.'),
    h('div', {class:'bar'}, act, h('button', {onclick: () => { page = 1; load(); }}, 'Afficher / actualiser')), out, box);
}
// ---- Présence des commerciaux ----
const PRESENCE_LABELS = {online:'En poste', pause:'En pause', absent:'Absent'};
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
    const [report, counters] = await Promise.all([api('/presence/mine?period=day'),apiShared('/counters')]);
    if (box !== dayBox || !box.isConnected || tab !== 'journee') return;
    const totals = report.totals.selected, goal = counters.goal || 0, wgoal = counters.week_goal || 0;
    const tile = (cls, label, value, extra = '') => h('div', {class:'crm-kpi ' + cls, title:tip(label)}, h('span', {class:'crm-kpi-label'}, label), h('strong', {}, value), extra);
    box.replaceChildren(
      h('div', {class:'crm-kpis day-kpis'},
        h('div', {class:'crm-kpi day-session', title:tip('Temps en poste')}, h('span', {class:'crm-kpi-label'}, 'Temps en poste'), h('strong', {class:'day-work-time'}, duration(totals.online)),
          h('small', {class:'muted'}, duration(totals.pause) + ' de pause · ' + duration(totals.lunch) + ' de déjeuner')),
        tile('day-calls', 'Appels saisis aujourd’hui', String(counters.today || 0) + (goal ? ' / ' + goal : ''), goal ? progress(counters.today || 0, goal) : h('small', {class:'muted'}, 'Pas d’objectif du jour')),
        counters.week !== undefined ? tile('day-week', 'Cette semaine', String(counters.week || 0) + (wgoal ? ' / ' + wgoal : ''), wgoal ? progress(counters.week || 0, wgoal) : h('small', {class:'muted'}, 'Appels saisis depuis lundi')) : '',
        h('div', {class:'crm-kpi day-priority' + (counters.overdue ? ' warn' : ''), title:tip('Rappels en retard')}, h('span', {class:'crm-kpi-label'}, 'Rappels en retard'), h('strong', {}, String(counters.overdue || 0)),
          h('button', {class:'crm-link', onclick:() => go(KINDS.rappels ? 'rappels' : 'dossiers')}, 'Consulter')),
        h('div', {class:'crm-kpi day-priority', title:tip('Dossiers traités aujourd’hui')}, h('span', {class:'crm-kpi-label'}, 'Dossiers traités aujourd’hui'), h('strong', {}, String(report.processed)),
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
  const period = h('select', {'aria-label':'Période'},
    [['day','Jour'],['week','Semaine'],['month','Mois'],['custom','Du / Au']].map(([value,label]) => h('option', {value, selected:current.period === value}, label)));
  const from = h('input', {type:'date', value:current.from || '', 'aria-label':'Du'});
  const to = h('input', {type:'date', value:current.to || '', 'aria-label':'Au'});
  const error = h('span', {class:'err', role:'status'});
  const submit = () => {
    if (period.value === 'custom' && (!from.value || !to.value || from.value > to.value)) {
      error.textContent = 'Choisissez une date Du et une date Au égale ou postérieure.'; return;
    }
    error.textContent = '';
    apply(period.value === 'custom' ? {period:'custom',from:from.value,to:to.value} : {period:period.value});
  };
  const dates = h('span', {class:'presence-dates', hidden:current.period !== 'custom'},
    h('label', {}, 'Du ', from), h('label', {}, 'Au ', to), h('button', {onclick:submit}, 'Appliquer'));
  period.addEventListener('change', () => { dates.hidden = period.value !== 'custom'; error.textContent = ''; if (period.value !== 'custom') submit(); });
  return h('div', {class:'bar presence-period'}, h('label', {}, 'Période ', period), dates, error);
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
/** Administrateurs : créer un groupe d'équipe. */
function teamCreateForm() {
  const name = h('input', {type:'text', maxlength:60, placeholder:'Nom du nouveau groupe', 'aria-label':'Nom du nouveau groupe'});
  const out = h('span', {role:'status', class:'muted'});
  return h('div', {class:'team-move'}, h('strong', {}, 'Créer un groupe'), h('div', {class:'bar'}, name,
    h('button', {type:'button', class:'primary', onclick: async () => {
      out.textContent = 'Création…';
      try { const r = await api('/teams/create', {method:'POST', body:{name:name.value}}); me.teams = r.teams; me.groups = r.groups; me.custom_teams = r.custom_teams; go('admin'); }
      catch (e) { out.textContent = e.message; }
    }}, 'Créer le groupe'), out),
    h('p', {class:'muted'}, 'Groupe local, vide au départ : placez-y les commerciaux avec « Changer un commercial de groupe ». Seuls les groupes créés ici et vides peuvent être supprimés.'));
}
/** Administrateurs : profils (modèles d'origine et profils créés), membres et création. */
function profilesCard() {
  const out = h('span', {role:'status', class:'muted'});
  const refresh = r => { if (r.profiles) me.profiles = r.profiles; if (r.rights) me.rights = r.rights; go('admin'); };
  const name = h('input', {type:'text', maxlength:60, placeholder:'Nom du profil (ex. Chef d’équipe)', 'aria-label':'Nom du profil'});
  const base = h('select', {'aria-label':'Modèle du profil'}, h('option', {value:'superviseur'}, 'Modèle : Superviseur'), h('option', {value:'commercial'}, 'Modèle : Commercial'), h('option', {value:'lecture'}, 'Modèle : Lecture seule'));
  const rows = (me.profiles || []).map(p => {
    if (p.builtin) return h('div', {class:'team-group'}, h('strong', {}, p.name), h('span', {class:'muted'}, ' · profil d’origine — membres = groupe « ' + p.group + ' » (AD / Nextcloud)'));
    const msg = h('span', {role:'status', class:'muted'});
    const search = h('input', {type:'search', placeholder:'Ajouter une personne (nom)…', 'aria-label':'Ajouter une personne au profil ' + p.name, list:'dl-' + p.id});
    const dl = h('datalist', {id:'dl-' + p.id});
    let found = [], t;
    search.addEventListener('input', () => { clearTimeout(t); t = setTimeout(async () => { try { found = await api('/users/search?q=' + encodeURIComponent(search.value)); dl.replaceChildren(...found.map(u => h('option', {value:u.name + ' — ' + u.uid}))); } catch (e) {} }, 250); });
    const add = h('button', {type:'button', onclick: async () => {
      const v = search.value, u = found.find(x => v === x.name + ' — ' + x.uid) || found.find(x => x.name.toLowerCase() === v.trim().toLowerCase());
      if (!u) { msg.textContent = 'Choisissez une personne dans la liste proposée.'; return; }
      try { refresh(await api('/profiles/member', {method:'POST', body:{id:p.id, uid:u.uid, add:true}})); } catch (e) { msg.textContent = e.message; }
    }}, 'Ajouter');
    return h('div', {class:'team-group'},
      h('div', {class:'bar', style:'align-items:center;margin:0'}, h('strong', {}, p.name), h('span', {class:'muted'}, ' · modèle ' + ({superviseur:'Superviseur', commercial:'Commercial', lecture:'Lecture seule'}[p.base] || p.base) + ' · ' + p.members.length + ' membre(s)'),
        h('button', {type:'button', class:'small', onclick: async () => { if (!confirm('Supprimer le profil « ' + p.name + ' » ?')) return; try { refresh(await api('/profiles/delete', {method:'POST', body:{id:p.id}})); } catch (e) { msg.textContent = e.message; } }}, 'Supprimer')),
      p.members.length ? h('ul', {class:'team-members'}, p.members.map(m => h('li', {}, m.name, ' ', h('button', {type:'button', class:'chip-x', 'aria-label':'Retirer ' + m.name, onclick: async () => { try { refresh(await api('/profiles/member', {method:'POST', body:{id:p.id, uid:m.uid, add:false}})); } catch (e) { msg.textContent = e.message; } }}, '✕')))) : h('div', {class:'muted'}, 'Aucun membre.'),
      h('div', {class:'bar', style:'align-items:center'}, search, dl, add, msg));
  });
  return h('div', {class:'card'}, h('h3', {}, 'Profils'),
    h('p', {class:'muted'}, 'Un profil créé fonctionne comme son modèle (écrans, périmètre) avec ses propres droits, réglés dans « Droits des profils ». Ses membres sont ajoutés ici ; ce profil passe avant les profils d’origine. Pour un profil sur le modèle Commercial, laissez aussi la personne dans le groupe des commerciaux de l’AD pour la présence et la téléphonie.'),
    rows,
    h('div', {class:'team-move'}, h('strong', {}, 'Créer un profil'), h('div', {class:'bar'}, name, base,
      h('button', {type:'button', class:'primary', onclick: async () => { out.textContent = 'Création…'; try { refresh(await api('/profiles', {method:'POST', body:{name:name.value, base:base.value}})); } catch (e) { out.textContent = e.message; } }}, 'Créer le profil'), out)));
}
/** Administrateurs : droits de chaque profil (l'administrateur a toujours tous les droits). */
function rightsCard() {
  const roles = (me.profiles || [{id:'superviseur',name:'Superviseur'},{id:'commercial',name:'Commercial'},{id:'lecture',name:'Lecture seule'}]).map(p => [p.id, p.name]);
  const out = h('span', {role:'status', class:'muted'});
  const body = h('tbody');
  const draw = rights => body.replaceChildren(...rights.map(r => h('tr', {'data-right':r.key},
    h('th', {scope:'row'}, h('span', {}, r.label), h('small', {class:'muted', style:'display:block;font-weight:400'}, r.help)),
    h('td', {class:'rights-cell'}, h('span', {title:'Toujours accordé à l’administrateur', 'aria-label':'Administrateur : toujours'}, r.key === 'mask' ? '—' : '✔')),
    roles.map(([role, label]) => h('td', {class:'rights-cell'}, h('input', {type:'checkbox', 'aria-label':label + ' : ' + r.label, value:role, checked:r.roles.includes(role), disabled:r.locked}))))));
  draw(me.rights);
  const collect = () => Object.fromEntries([...body.querySelectorAll('tr')].map(tr => [tr.dataset.right, [...tr.querySelectorAll('input:checked')].map(c => c.value)]));
  const send = async body2 => { out.textContent = 'Enregistrement…'; try { const r = await api('/rights', {method:'POST', body:body2}); me.rights = r.rights; draw(r.rights); out.textContent = '✔ Droits enregistrés. Ils s’appliquent dès le prochain chargement de Call CRM des utilisateurs.'; } catch (e) { out.textContent = e.message; } };
  return h('div', {class:'card rights-card'}, h('h3', {}, 'Droits des profils'),
    h('p', {class:'muted'}, 'Cochez ce que chaque profil peut faire. L’administrateur a toujours tous les droits ; « Gérer les groupes » lui est réservé. Chaque changement est noté dans le journal d’audit.'),
    h('div', {class:'presence-table'}, h('table', {class:'t rights-table'}, h('thead', {}, h('tr', {}, h('th', {scope:'col'}, 'Droit'), h('th', {scope:'col'}, 'Administrateur'), roles.map(([, l]) => h('th', {scope:'col'}, l)))), body)),
    h('div', {class:'bar', style:'margin-top:10px;align-items:center'}, h('button', {class:'primary', onclick:() => send({rights:collect()})}, 'Enregistrer les droits'),
      h('button', {onclick:() => { if (confirm('Remettre les droits d’origine pour tous les profils ?')) send({reset:1}); }}, 'Revenir aux droits d’origine'), out));
}
/** Administrateurs : groupes gérés par chaque superviseur (aucun coché = il voit tous les groupes). */
function supervisorTeamsForm() {
  const list = me.supervisors || [];
  if (!list.length) return h('div', {class:'team-move'}, h('strong', {}, 'Groupes des superviseurs'), h('p', {class:'muted'}, 'Aucun superviseur dans le groupe des superviseurs.'));
  return h('div', {class:'team-move supervisor-teams'}, h('strong', {}, 'Groupes des superviseurs'),
    h('p', {class:'muted'}, 'Un superviseur peut gérer plusieurs groupes : il ne voit alors que les commerciaux, prospects, appels, statistiques et conversations de ces groupes (et les prospects non attribués à répartir). Tous les groupes cochés : il voit tout, avec les mêmes totaux qu’un administrateur. Aucun groupe coché : son Pilotage commercial reste à zéro.'),
    list.map(sv => {
      const out = h('span', {role:'status', class:'muted'});
      const boxes = (me.groups || []).map(g => { const c = h('input', {type:'checkbox', value:g.id, checked:(sv.teams || []).includes(g.id)}); return [c, h('label', {class:'supervisor-team'}, c, ' ' + g.name)]; });
      const save = async () => {
        out.textContent = 'Enregistrement…';
        try { const r = await api('/teams/supervisor', {method:'POST', body:{uid:sv.uid, teams:boxes.filter(([c]) => c.checked).map(([c]) => c.value)}}); me.supervisors = r.supervisors;
          const now = (r.supervisors.find(x => x.uid === sv.uid) || {}).teams || []; out.textContent = now.length ? '✔ ' + now.length + ' groupe(s)' : '✔ tous les groupes'; }
        catch (e) { out.textContent = e.message; }
      };
      boxes.forEach(([c]) => c.addEventListener('change', save));
      return h('fieldset', {class:'supervisor-row'}, h('legend', {}, sv.name), h('div', {class:'bar'}, boxes.map(([, l]) => l), out));
    }));
}
/** Administrateurs : déplacer un commercial vers un autre groupe d'équipe (groupes de l'AD). */
function teamMoveForm() {
  const nameOf = uid => (me.commerciaux.find(u => u.uid === uid) || {name:uid}).name;
  const groupOf = uid => (me.groups || []).filter(g => ((me.teams || {})[g.id] || []).includes(uid)).map(g => g.name).join(', ') || 'sans groupe';
  const who = h('select', {'aria-label':'Commercial à déplacer'}, h('option', {value:''}, 'Choisir un commercial…'),
    me.commerciaux.slice().sort((a, b) => a.name.localeCompare(b.name, 'fr')).map(u => h('option', {value:u.uid}, u.name + ' — ' + groupOf(u.uid))));
  const to = h('select', {'aria-label':'Nouveau groupe'}, (me.groups || []).map(g => h('option', {value:g.id}, g.name)), h('option', {value:''}, 'Aucun groupe (retirer)'));
  const out = h('span', {role:'status'});
  const btn = h('button', {type:'button', class:'primary', onclick: async () => {
    if (!who.value) { out.textContent = 'Choisissez un commercial.'; return; }
    const target = to.value ? (me.groups.find(g => g.id === to.value) || {}).name : 'aucun groupe';
    if (!confirm('Déplacer ' + nameOf(who.value) + ' (' + groupOf(who.value) + ') vers « ' + target + ' » ?')) return;
    btn.disabled = true; out.textContent = 'Modification en cours…';
    try {
      const r = await api('/teams/move', {method:'POST', body:{uid:who.value, to:to.value}});
      me.teams = r.teams; go('admin');
    } catch (e) { out.textContent = e.message; btn.disabled = false; }
  }}, 'Changer de groupe');
  return h('div', {class:'team-move'}, h('strong', {}, 'Changer un commercial de groupe'), h('div', {class:'bar'}, who, h('span', {}, 'vers'), to, btn), out,
    h('p', {class:'muted'}, 'Réservé aux administrateurs. Le commercial est ajouté au nouveau groupe puis retiré des autres groupes d’équipe ; ses prospects ne changent pas de commercial. L’opération est enregistrée dans le journal d’audit. Un nouveau commercial arrive « sans groupe » : placez-le ici.'));
}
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
  if (!sortable) return h('div', {class:'dossier-result-counts'}, entries.length ? entries.sort(([a],[b]) => (ST[a] || a).localeCompare(ST[b] || b,'fr')).map(([key,n]) => h('span', {class:'dossier-result-count'}, badge(key), ' ', h('strong', {}, String(n)))) : h('span', {class:'muted'}, 'Aucun dossier traité sur cette période.'));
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
      sortableHeading('État','label',personalResultSort,personalResultDirection,change),
      sortableHeading('Nombre','number',personalResultSort,personalResultDirection,change))),
      h('tbody', {}, sorted.map(([key,n]) => h('tr', {}, h('td', {}, badge(key)), h('td', {}, String(n)))))),
      sorted.length ? '' : h('p', {class:'muted'}, 'Aucun dossier traité sur cette période.'));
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
// Indicateurs facultatifs du tableau « Commerciaux » (menu « Colonnes ») : [clé, libellé, valeur triable, affichage].
const ROSTER_EXTRA = [
  ['day_online','En poste aujourd’hui',u=>Number(u.totals.day?.online||0),v=>duration(v)],
  ['week_online','En poste cette semaine',u=>Number(u.totals.week?.online||0),v=>duration(v)],
  ['month_online','En poste ce mois',u=>Number(u.totals.month?.online||0),v=>duration(v)],
  ['pause_rate','Part des pauses',u=>{const t=u.totals.selected, all=Number(t.online||0)+Number(t.pause||0)+Number(t.lunch||0);return all?Math.round(100*(Number(t.pause||0)+Number(t.lunch||0))/all):0;},v=>v+' %'],
  ['per_hour','Dossiers par heure en poste',u=>{const s=Number(u.totals.selected.online||0);return s?Math.round(10*Number(u.processed||0)*3600/s)/10:0;},v=>String(v).replace('.',',')],
  ['last_seen','Dernière activité',u=>Number(u.last_seen||0),v=>v?fmt(v):'—']];
function sortedCommercials(rows) {
  const extra = ROSTER_EXTRA.find(([key]) => key === rosterSort);
  const value = u => rosterSort === 'name' ? u.name : rosterSort === 'status' ? presenceLabel(u) : rosterSort === 'currentPause' ? (u.status === 'pause' && u.pause_since ? Math.max(0,lastRosterReport.server_now - u.pause_since) : 0) : rosterSort === 'processed' ? Number(u.processed || 0) : extra ? extra[2](u) : rosterSort.startsWith('result:') ? Number((u.by_result || {})[rosterSort.slice(7)] || 0) : Number(u.totals.selected[rosterSort] || 0);
  return rows.slice().sort((a,b) => {
    const av = value(a), bv = value(b), order = typeof av === 'string' ? av.localeCompare(bv,'fr',{numeric:true,sensitivity:'base'}) : av - bv;
    return (rosterDirection === 'desc' ? -order : order) || a.name.localeCompare(b.name,'fr') || a.uid.localeCompare(b.uid);
  });
}
function personalTimesCard() {
  personalTimesBox = h('div', {}, 'Chargement des durées…');
  return h('section', {class:'card', 'aria-label':'Mes temps de présence'}, h('h3', {}, 'Mon temps travaillé, mes pauses et mes dossiers traités'),
    h('p', {class:'muted'}, 'Période commune aux temps et aux dossiers traités. Un dossier est compté une seule fois, selon son dernier résultat d’appel sur cette période. Les filtres du journal des appels restent séparés.'),
    presencePeriodFilter(personalPeriod, filter => { personalPeriod = filter; personalTimesBox.replaceChildren('Chargement…'); refreshPersonalTimes(); }), personalTimesBox);
}
async function refreshPersonalTimes() {
  const box = personalTimesBox, filterKey = JSON.stringify(personalPeriod);
  if (me.role !== 'commercial' || tab !== 'stats' || !box?.isConnected || personalTimesBusy || document.hidden) return;
  personalTimesBusy = true;
  try {
    const report = await api(presencePath('/presence/mine',personalPeriod));
    if (box !== personalTimesBox || !box.isConnected || tab !== 'stats' || filterKey !== JSON.stringify(personalPeriod)) return;
    const selected = report.totals.selected;
    box.replaceChildren(h('p', {class:'muted'}, 'Du ' + report.range.from + ' au ' + report.range.to + ' inclus · ' + report.timezone),
      h('div', {class:'presence-totals'},
        h('div', {class:'card'}, h('strong', {}, 'Temps travaillé (en poste)'), h('p', {}, duration(selected.online))),
        h('div', {class:'card'}, h('strong', {}, 'Temps de pause'), h('p', {}, duration(selected.pause))),
        h('div', {class:'card'}, h('strong', {}, 'Pause déjeuner'), h('p', {}, duration(selected.lunch))),
        h('div', {class:'card'}, h('strong', {}, 'Dossiers traités'), h('p', {}, String(report.processed)))),
      h('h4', {}, 'État des dossiers traités'), dossierResults(report.by_result,true),
      h('p', {class:'muted'}, 'Actualisé : ' + new Date().toLocaleTimeString('fr-FR')));
  } catch (e) {
    if (box === personalTimesBox && box.isConnected && filterKey === JSON.stringify(personalPeriod)) box.replaceChildren(h('p', {class:'err', role:'status'}, 'Impossible de charger vos durées. Réessai automatique dans quelques secondes.'));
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
    const resume = h('button', {class:'primary', onclick:() => updateMyPresence(false)}, 'Reprendre le travail');
    pauseDialog = h('dialog', {class:'pause-screen', 'aria-labelledby':'pause-title', 'aria-modal':'true',
      oncancel:e => e.preventDefault(),
      onkeydown:e => { if (e.key === 'Tab') { e.preventDefault(); (e.target===resume?pauseDialog.querySelector('.crm-popup-move')||resume:resume).focus(); } }},
      h('div', {class:'pause-panel'}, h('h2', {id:'pause-title'}, 'Vous êtes en pause'),
        h('p', {}, 'Reprenez le travail pour accéder à Call CRM.'),
        h('div', {class:'pause-timer', role:'timer', 'aria-label':'Durée de la pause'}, '00:00:00'),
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
  const text = h('textarea', {rows:6, maxlength:2000, 'aria-label':'Message pour ' + user.name, placeholder:'Votre message…'});
  const out = h('p', {role:'status'});
  const close = () => {
    if (sending) return;
    if (typeof dialog.close === 'function') dialog.close();
    dialog.remove(); commercialMessageDialog = null; root.removeAttribute('inert');
    if (previousFocus?.isConnected) previousFocus.focus();
  };
  const cancel = h('button', {onclick:close}, 'Fermer');
  const send = h('button', {class:'primary', onclick:async () => {
    if (sending || sent) return;
    if (!text.value.trim()) { out.textContent = 'Saisissez votre message.'; text.focus(); return; }
    sending = true; send.disabled = true; cancel.disabled = true; out.textContent = 'Envoi en cours…';
    try {
      await api('/announcements', {method:'POST', body:{uids:[user.uid], body:text.value}});
      sent = true; text.disabled = true; out.textContent = 'Message envoyé à ' + user.name + '.';
    } catch (e) { out.textContent = 'Envoi impossible : ' + e.message; }
    finally { sending = false; send.disabled = sent; cancel.disabled = false; if (sent) cancel.focus(); }
  }}, 'Envoyer');
  const dialog = h('dialog', {class:'commercial-message', 'aria-labelledby':'commercial-message-title', 'aria-modal':'true',
    oncancel:e => { e.preventDefault(); close(); },
    onkeydown:e => {
      if (e.key !== 'Tab' || typeof dialog.showModal === 'function') return;
      const targets = [text,send,cancel].filter(x => !x.disabled), i = targets.indexOf(document.activeElement);
      e.preventDefault(); targets[(i + (e.shiftKey ? -1 : 1) + targets.length) % targets.length]?.focus();
    }}, h('h2', {id:'commercial-message-title'}, 'Message à ' + user.name),
    h('p', {class:'muted'}, 'Ce commercial recevra un popup dans Call CRM, sans possibilité de réponse.'),
    text, out, h('div', {class:'commercial-message-actions'}, send, cancel));
  commercialMessageDialog = dialog; document.body.append(dialog); root.setAttribute('inert','');
  if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open','');
  text.focus();
}
function presenceControl() {
  const label = presenceError ? 'État non confirmé' : (myPresence ? presenceLabel(myPresence) : 'Vérification…');
  return h('div', {class:'presence-control'},
    h('span', {class:'presence-badge ' + (!presenceError && myPresence ? myPresence.status : 'unknown') + (!presenceError && myPresence ? presenceTone(myPresence) : ''), role:'status'}, label),
    h('button', {disabled:presenceBusy || !myPresence, onclick:() => updateMyPresence(!myPresence.paused)},
      myPresence && myPresence.paused ? 'Reprendre le travail' : 'Me mettre en pause'),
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
  } catch (e) { presenceError = 'Connexion indisponible : état non confirmé.'; }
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
    if (box === rosterBox && box.isConnected && filterKey === JSON.stringify(rosterPeriod)) { lastRosterReport = null; box.replaceChildren(h('p', {class:'err', role:'status'}, 'Impossible de vérifier la présence. Réessai automatique dans quelques secondes.')); }
  } finally { rosterBusy = false; if (filterKey !== JSON.stringify(rosterPeriod)) refreshPresenceBoard(); }
}
function renderPresenceBoard(report) {
  const box = rosterBox;
  if (!box?.isConnected || tab !== 'commerciaux') return;
  const rows = sortedCommercials(report.rows);
    const states = responseKeys();
    rows.forEach(u => Object.keys(u.by_result || {}).forEach(key => { if (!states.includes(key)) states.push(key); }));
    const columns = [['name','Commercial'],['status','État actuel'],['currentPause','Pause en cours'],['online','Temps en poste'],['pause','Pause classique'],['lunch','Déjeuner'],['processed','Dossiers traités']];
    const detailHeading = h('th', {scope:'col', class:'outcome-detail-heading', 'aria-sort':rosterSort.startsWith('result:') ? (rosterDirection === 'asc' ? 'ascending' : 'descending') : 'none'},
      'Détail des dossiers traités', h('div', {class:'outcome-sort-headings'}, states.map(key =>
        h('button', {class:'sort-heading', 'data-sort-key':'result:' + key, onclick:() => changeRosterSort('result:' + key)},
          (ST[key] || key) + ' ' + (rosterSort === 'result:' + key ? (rosterDirection === 'asc' ? '▲' : '▼') : '⇅')))));
    const extraHeadings = ROSTER_EXTRA.map(([key,label]) => { const th = sortableHeading(label,key,rosterSort,rosterDirection,changeRosterSort); th.dataset.optional = '1'; return th; });
    const header = h('tr', {}, columns.map(([key,label]) => sortableHeading(label,key,rosterSort,rosterDirection,changeRosterSort)), extraHeadings, detailHeading);
    const body = rows.map(u => {
      const counts = Object.fromEntries(states.map(key => [key,Number((u.by_result || {})[key] || 0)]));
      return h('tr', {},
        h('td', {}, h('button', {class:'commercial-message-link', 'aria-label':'Envoyer un message à ' + u.name, onclick:() => openCommercialMessage(u)}, u.name)),
        h('td', {}, h('span', {class:'presence-badge ' + u.status + presenceTone(u)}, presenceLabel(u))),
        h('td', {}, u.status === 'pause' && u.pause_since ? duration(report.server_now - u.pause_since) : '—'),
        ['online','pause','lunch'].map(mode => h('td', {}, duration(u.totals.selected[mode]))),
        h('td', {}, String(u.processed)), ROSTER_EXTRA.map(([,,value,show]) => h('td', {}, show(value(u)))),
        h('td', {class:'commercial-outcome-detail'}, dossierResults(counts)));
    });
    const table = h('table', {class:'t'}, h('thead', {}, header), h('tbody', {}, body));
    const count = status => rows.filter(u => status === 'lunch' ? u.status === 'pause' && u.pause_kind === 'lunch' : status === 'pause' ? u.status === 'pause' && u.pause_kind !== 'lunch' : u.status === status).length;
    const totals = [['online','Temps en poste'],['pause','Pause classique'],['lunch','Déjeuner']].map(([key,label]) => {
      const n = rows.reduce((sum,u) => sum + Number(key === 'processed' ? u.processed : u.totals.selected[key]),0);
      return h('div', {class:'card'}, h('strong', {}, label), h('p', {}, key === 'processed' ? String(n) : duration(n)));
    });
    const byResult = {};
    rows.forEach(u => Object.entries(u.by_result || {}).forEach(([key,n]) => { byResult[key] = (byResult[key] || 0) + Number(n); }));
    box.replaceChildren(h('p', {class:'muted'}, 'Du ' + report.range.from + ' au ' + report.range.to + ' inclus · ' + report.timezone + ' · Actualisé : ' + new Date(report.server_now * 1000).toLocaleTimeString('fr-FR')),
      h('div', {class:'team-kpis'},
        [['online','En poste maintenant'],['pause','En pause maintenant'],['lunch','Au déjeuner'],['absent','Absents'],['processed','Dossiers traités · période']].map(([key,label]) =>
          h('div', {class:'team-kpi', 'data-kpi':key}, h('strong', {}, String(key === 'processed' ? rows.reduce((n,u) => n + Number(u.processed),0) : count(key))), h('span', {}, label)))) ,
      h('div', {class:'presence-totals'}, totals), dossierResults(byResult),
      rows.length ? h('div', {class:'presence-table presence-overview'}, table) : h('p', {}, 'Aucun commercial dans le groupe configuré.'));

}
function presenceBoard() {
  if (!['admin', 'superviseur'].includes(me.role)) return;
  lastRosterReport = null;
  rosterBox = h('div', {}, 'Chargement…');
  show(h('h2', {}, 'Commerciaux'),
    h('p', {class:'muted'}, 'État actuel actualisé toutes les 15 secondes. Temps et dossiers traités sur la période sélectionnée, hors absences. Un dossier est compté une fois par commercial, selon son dernier résultat saisi sur cette période. La présence ne mesure pas l’activité devant le PC.'),
    presencePeriodFilter(rosterPeriod, filter => { rosterPeriod = filter; lastRosterReport = null; rosterBox.replaceChildren('Chargement…'); refreshPresenceBoard(); }), rosterBox, typeof goalsCard === 'function' ? goalsCard() : '');
  refreshPresenceBoard();
}

function announcementCard() {
  const text = h('textarea', {rows:5, maxlength:2000, 'aria-label':'Message aux commerciaux', placeholder:'Votre message…'});
  const out = h('p', {class:'muted', role:'status'});
  const choices = (me.commerciaux || []).map(u => ({u, cb:h('input', {type:'checkbox'})}));
  const all = h('input', {type:'checkbox', onchange:() => choices.forEach(x => { x.cb.checked = all.checked; })});
  const send = h('button', {onclick:async () => {
    const uids = choices.filter(x => x.cb.checked).map(x => x.u.uid);
    if (!uids.length) { out.textContent = 'Cochez au moins un commercial.'; return; }
    if (!text.value.trim()) { out.textContent = 'Saisissez votre message.'; return; }
    send.disabled = true; out.textContent = 'Envoi en cours…';
    try {
      const r = await api('/announcements', {method:'POST', body:{uids, body:text.value}});
      text.value = ''; out.textContent = 'Message envoyé à ' + r.sent + ' commercial(aux).';
    } catch (e) { out.textContent = e.message; }
    finally { send.disabled = false; }
  }}, 'Envoyer le message');
  return h('div', {class:'card'}, h('h3', {}, 'Message popup aux commerciaux'),
    h('p', {class:'muted'}, 'Message sans réponse. Il apparaît lorsque Call CRM est ouvert, ou à la prochaine ouverture pour les commerciaux absents.'),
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
      } catch (e) { out.textContent = 'Fermeture non enregistrée : ' + e.message; close.disabled = false; }
    }}, 'Fermer');
    const box = h('div', {class:'ccp-bg'}, h('div', {class:'ccp announcement-popup', role:'dialog', 'aria-modal':'true', 'aria-labelledby':'announcement-title',
      onkeydown:e => { if (e.key === 'Tab') { e.preventDefault(); close.focus(); } }},
      h('h3', {id:'announcement-title'}, 'Message de ' + message.sender_name),
      h('p', {class:'muted'}, fmt(Number(message.created_at))),
      h('p', {class:'announcement-body'}, message.body), close, out));
    document.body.append(box); close.focus();
  } catch (e) { /* Le message reste en attente et sera recherché au prochain passage. */ }
  finally { checkingAnnouncements = false; }
}

function adminPanels() {
  const page = root.querySelector('.crm-page');
  if (!page) return;
  const key = 'callcrm_admin_panels_v1:' + encodeURIComponent(me.uid || '');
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
    const refresh = () => { action.textContent = panel.open ? 'Réduire' : 'Agrandir'; icon.textContent = panel.open ? '−' : '+'; };
    const setOpen = open => { panel.open = open; refresh(); remember(title, open); };
    panel.open = saved[title] !== false; refresh();
    panel.addEventListener('toggle', () => { refresh(); remember(title, panel.open); });
    panel.crmSetOpen = setOpen;
  });
  if (!page.querySelector(':scope > .crm-admin-panel-tools')) {
    const setAll = open => page.querySelectorAll(':scope > .crm-admin-panel').forEach(panel => panel.crmSetOpen(open));
    const tools = h('div', {class:'bar crm-admin-panel-tools'},
      h('button', {type:'button', onclick:() => setAll(false)}, 'Tout réduire'),
      h('button', {type:'button', onclick:() => setAll(true)}, 'Tout agrandir'));
    page.querySelector('h2')?.after(tools);
  }
}

/** Écran du plateau (TV) : lien secret sans compte, chiffres du jour seulement ; un nouveau lien remplace l'ancien. */
function wallSettingsCard() {
  const status=h('p',{role:'status',class:'muted'},'Chargement…'), link=h('div');
  const show=active=>{status.textContent=active?'Un lien est actif. Pour l’afficher à nouveau, créez-en un nouveau : l’ancien cessera de fonctionner.':'Aucun lien actif.';};
  const send=async body=>{
    try{const r=await api('/wall',{method:'POST',body});show(r.active);
      link.replaceChildren(r.url?h('p',{},h('a',{href:r.url,target:'_blank',rel:'noopener noreferrer'},r.url),' ',
        h('button',{type:'button',onclick:async e=>{try{await navigator.clipboard.writeText(r.url);e.target.textContent='Copié';}catch(x){e.target.textContent='Copie impossible';}}},'Copier')):'');
    }catch(e){status.textContent=e.message;}};
  api('/wall').then(r=>show(r.active)).catch(e=>{status.textContent=e.message;});
  return h('div',{class:'card'},h('h3',{},'Écran du plateau (TV)'),
    h('p',{class:'muted'},'Page à afficher en plein écran sur une télévision : appels entrants et sortants du jour, taux de réponse, top 3 des commerciaux, équipe connectée et rappels en attente. Elle s’ouvre sans compte grâce à un lien secret et n’affiche aucune donnée client. Actualisation automatique chaque minute.'),
    status,link,h('div',{class:'bar'},h('button',{type:'button',class:'primary',onclick:()=>send({})},'Créer un nouveau lien'),
      h('button',{type:'button',onclick:()=>{if(confirm('Désactiver le lien de l’écran du plateau ?'))send({disable:1});}},'Désactiver le lien')));
}

function productPayments(row){ // « Moyenne 60 mois » du jour (moyenne des banques, comme la page Produits), plus jamais la mensualité du classeur
  const money=new Intl.NumberFormat('fr-DZ',{maximumFractionDigits:2});
  return row.avg60!=null ? ['Moyenne 60 mois · ', h('strong', {}, money.format(Number(row.avg60))+' DA')] : '—';
}

function productDetails(row){
  const details=[row.brand,row.family].filter(Boolean).join(' · ');
  return details?h('p',{class:'muted'},details):'';
}

const productAvailability = {in_stock:'Disponible',out_of_stock:'Indisponible',supplier:'Chez le fournisseur'};
const productAvailabilityLabel = row => productAvailability[row.availability] || 'À confirmer';

async function prepareProductWhatsApp(row, client, active, beforeOpen = ()=>{}) {
  const {conv}=await api('/wa/prospect/'+client.id);
  if (!active()) return;
  if (!conv?.window_open) throw new Error('Le client doit écrire sur WhatsApp pour recevoir le lien dans un message libre.');
  beforeOpen();
  waSendDialog(client.id, client, conv, row.designation+'\n'+row.product_url);
}

function chooseProductRecipient(row) {
  const search=h('input',{type:'search',placeholder:'Nom ou téléphone du client','aria-label':'Rechercher un client'});
  const select=h('select',{'aria-label':'Client destinataire'});
  const status=h('p',{role:'status',class:'muted'});
  const button=h('button',{type:'button',class:'primary',disabled:true},'Préparer le message');
  const title=h('h2',{id:'crm-product-recipient-title'},'Envoyer sur WhatsApp');
  const dialog=h('dialog',{class:'crm-bank-loan-dialog','aria-labelledby':title.id},title,
    h('p',{},row.designation),h('div',{class:'bar'},search,select),status,
    h('div',{class:'bar'},button,h('button',{type:'button',onclick:()=>dialog.close()},'Fermer')));
  let timer, sequence=0, clients=[];
  const reset = ()=>{
    select.replaceChildren(h('option',{value:''},'— Choisir un client —'));
    button.disabled=true;
    clients=[];
  };
  reset();
  select.addEventListener('change',()=>{button.disabled=select.value==='';});
  search.addEventListener('input',()=>{
    clearTimeout(timer);
    const current=++sequence, query=search.value.trim();
    reset();
    status.textContent='';
    if(query.length<2)return;
    timer=setTimeout(async()=>{
      try{
        const result=await api('/search?'+new URLSearchParams({q:query}));
        if(current!==sequence||!dialog.open)return;
        clients=result.rows.filter(p=>me.role!=='commercial'||p.assigned_to===me.uid);
        select.append(...clients.map((p,index)=>h('option',{value:index},nm(p)+(p.phone?' · '+p.phone:''))));
        status.textContent=clients.length?'':'Aucun client dans ton périmètre.';
      }catch(error){if(current===sequence)status.textContent=error.message;}
    },250);
  });
  button.addEventListener('click',async()=>{
    const client=clients[select.value];
    if(!client)return;
    button.disabled=true;
    try { await prepareProductWhatsApp(row,client,()=>dialog.open&&clients[select.value]===client,()=>dialog.close()); }
    catch(error){status.textContent=error.message;}
    finally {button.disabled=select.value==='';}
  });
  dialog.addEventListener('close',()=>{clearTimeout(timer);dialog.remove();});
  root.append(dialog);
  dialog.showModal();
}

function productLinkActions(row, client, status) {
  if(!row.product_url)return '';
  const site=h('a',{href:row.product_url,target:'_blank',rel:'noopener noreferrer'},'Voir sur le site');
  const share=waCanSend()&&(!client||waCanContact(client))?h('button',{type:'button',onclick:async e=>{
    if(!client){chooseProductRecipient(row);return;}
    const button=e.currentTarget;
    button.disabled=true;
    try {await prepareProductWhatsApp(row,client,()=>button.isConnected);}
    catch(error){status.textContent=error.message;}
    finally{button.disabled=false;}
  }},'Envoyer sur WhatsApp'):'';
  return h('div',{class:'bar'},site,share);
}

// Catalogues publics (cloud.csmtaksit.dz/catalogue/…, arabe par défaut, français sous /fr/) : ouverture et envoi du lien par WhatsApp
// (au client de la fiche, sinon au contact choisi dans WhatsApp). Ajouter ici les prochains catalogues.
const CATALOGS=[{name:'meubles',fr:'Catalogue meubles',ar:'كتالوج الأثاث',url:'https://cloud.csmtaksit.dz/catalogue/meubles/'},
  {name:'motos',fr:'Catalogue motos et quads',ar:'كتالوج الدراجات النارية والكواد',url:'https://cloud.csmtaksit.dz/catalogue/motos/'}];
function catalogBar(client){
  const to=client&&client.phone?waNum(client.phone):'';
  return h('div',{class:'bar crm-catalog-bar'},CATALOGS.map(c=>{
    const text='السلام عليكم، إليكم '+c.ar+' من CSM TAKSIT بالتقسيط الشهري: '+c.url+'\nBonjour, voici le '+c.fr.toLowerCase()+' CSM TAKSIT (version française) : '+c.url+'fr/';
    return [h('a',{class:'crm-btn',href:c.url,target:'_blank',rel:'noopener'},'📖 '+c.fr),
      h('a',{class:'crm-btn crm-btn-wa',href:'https://wa.me/'+to+'?text='+encodeURIComponent(text),target:'_blank',rel:'noopener'},
        to?'Envoyer le '+c.fr.toLowerCase()+' au client (WhatsApp)':'Envoyer le '+c.fr.toLowerCase()+' par WhatsApp')];
  }).flat());
}
function productsCard({onAdd,onSelect,onSimulate,client,searchRequired=false,manage=false}={}){

  const search=h('input',{type:'search',placeholder:'Rechercher un modèle, une référence ou une marque…','aria-label':'Rechercher un produit'});
  const family=h('select',{'aria-label':'Famille de produit'},h('option',{value:''},'Toutes les familles'));
  const content=h('div',{class:'crm-table-wrap crm-products-table',role:'region','aria-label':'Résultats de la recherche de produits'}), status=h('p',{class:'muted',role:'status'});
  const publicationMessage=h('p',{class:'muted',role:'status'});
  const pagination=h('div',{class:'bar'});
  const stockDetails = me.role==='admin';
  const columns=[['designation','Produit'],['availability','Disponibilité'],
    ...(stockDetails ? [['stock_quantity','Quantité CSM']] : []),
    ['reference','Référence'],['brand','Marque'],['family','Famille'],
    ...(manage ? [['stock_location','Emplacement du stock'],['purchase_ht','Achat HT (DA)'],['sale_ttc','Vente TTC (DA)']] : []),
    ...(manage ? BANK_LOAN_TERMS.map(term=>[term,term+' mois']) : [['avg60','Moyenne 60 mois']])];
  const money=new Intl.NumberFormat('fr-DZ',{maximumFractionDigits:2});
  let offset=0,sequence=0,timer,sort='designation',dir='asc';
  const sortBy=key=>{
    dir=sort===key && dir==='asc'?'desc':'asc';
    sort=key;
    reset();
  };
  const selectedIds = new Set();
  const count = h('span', {class:'muted'}, '0 produit sélectionné');
  const marginInput = label=>h('input',{type:'number',inputmode:'decimal',min:0,step:'0.01',placeholder:label,'aria-label':label});
  const bulkMargin = manage ? marginInput('Marge sur achat HT (%)') : null;
  const bulkButton = manage ? h('button',{type:'submit',disabled:true},'Appliquer à la sélection') : null;
  const refreshSelection = () => {
    if (!bulkButton) return;
    bulkButton.disabled = !selectedIds.size;
    count.textContent = selectedIds.size+' produit(s) sélectionné(s)';
  };
  const updatePrices = async (body, button, bulk=false) => {
    button.disabled=true;
    try {
      const result=await api('/wa/products/prices',{method:'POST',body});
      if (bulk) selectedIds.clear();
      await load();
      publicationMessage.textContent=result.count+' produit(s) mis à jour.';
    } catch (error) { publicationMessage.textContent=error.message; }
    finally { button.disabled=false; refreshSelection(); }
  };
  const bulkForm = manage ? h('form',{class:'bar',onsubmit:e=>{
    e.preventDefault();
    if (!selectedIds.size || bulkMargin.value==='') return;
    if (confirm('Appliquer cette marge à '+selectedIds.size+' produit(s) ?')) {
      updatePrices({ids:[...selectedIds],margin:bulkMargin.value},bulkButton,true);
    }
  }},bulkMargin,bulkButton,count) : '';
  const priceEditor = row => {
    const purchase = marginInput('Achat HT (DA)'), sale = marginInput('Vente TTC (DA)'), margin = marginInput('Marge (%)');
    purchase.value=row.purchase_ht||'';
    sale.value=row.sale_ttc||'';
    const selection = h('input',{type:'checkbox',checked:selectedIds.has(row.id),'aria-label':'Sélectionner '+row.designation,
      onchange:e=>{if(e.target.checked)selectedIds.add(row.id);else selectedIds.delete(row.id);refreshSelection();}});
    const save = h('button',{type:'submit'},'Enregistrer');
    return h('div',{},selection,' ',h('details',{},h('summary',{},'Modifier les prix'),
      h('form',{class:'bar',onsubmit:e=>{
        e.preventDefault();
        updatePrices({ids:[row.id],purchase_ht:purchase.value||null,sale_ttc:sale.value,
          margin:margin.value||null},save);
      }},h('label',{},'Achat HT',purchase),h('label',{},'Vente TTC',sale),
        h('label',{},'Marge facultative (%)',margin),save)));
  };
  const editLink = row => {
    const url=h('input',{type:'url',value:row.product_url||'',placeholder:'https://eshop.csmtaksit.dz/…','aria-label':'Lien du produit'});
    const stock=h('select',{'aria-label':'Disponibilité'},h('option',{value:''},'À confirmer'),
      Object.entries(productAvailability).map(([value,label])=>h('option',{value,selected:value===row.availability},label)));
    const button=h('button',{type:'submit'},'Enregistrer');
    return h('details',{},h('summary',{},'Lien et disponibilité'),
      h('form',{class:'bar',onsubmit:async e=>{
        e.preventDefault();button.disabled=true;
        try {
          await api('/wa/products/url',{method:'POST',body:{id:row.id,url:url.value.trim(),availability:stock.value}});
          await load();
          publicationMessage.textContent='Lien et disponibilité enregistrés.';
        } catch (error) { publicationMessage.textContent=error.message; }
        finally { button.disabled=false; }
      }},url,stock,button));
  };
  async function load(){
    const request=++sequence;
    if(searchRequired && !search.value.trim() && !family.value){
      status.textContent='Recherchez un produit par nom, référence ou marque.';
      content.replaceChildren();content.removeAttribute('tabindex');pagination.replaceChildren();return;
    }
    status.textContent='Chargement…';pagination.replaceChildren();
    try{
      const data=await api('/wa/products?'+new URLSearchParams({q:search.value,family:family.value,offset,sort,dir,manage:manage?'1':'0',stock_details:stockDetails?'1':'0'}));
      if(request!==sequence)return;
      const selected=family.value;
      family.replaceChildren(h('option',{value:''},'Toutes les familles'),...data.families.map(name=>h('option',{value:name},name)));
      family.value=selected;
      status.textContent=data.total ? (offset+1)+'–'+(offset+data.rows.length)+' sur '+data.total+' produit(s)' :
        'Aucun produit. Vérifiez les filtres ou la publication du catalogue.';
      if(data.rows.length)content.tabIndex=0;else content.removeAttribute('tabindex');
      const bankCols=manage?[]:(data.banks||[]);
      content.replaceChildren(data.rows.length?h('table',{class:'t','data-server-paged':'1'},
        h('thead',{},h('tr',{},columns.map(([key,label])=>sortableHeading(label,typeof key==='number'?'m'+key:key,sort,dir,sortBy)),bankCols.map(b=>sortableHeading(b.name.split(' – ')[0]+' · 60 mois','bank:'+b.id,sort,dir,sortBy)),manage?[sortableHeading('Publié','published',sort,dir,sortBy),h('th',{scope:'col'},'Tarification')]:h('th',{scope:'col'},'Actions'))),
        h('tbody',{},data.rows.map(row=>{
          const cells=columns.map(([key])=>{
            if(key==='availability')return h('td',{},productAvailabilityLabel(row));
            if(key==='stock_quantity')return h('td',{class:'crm-num'},row.stock_quantity===undefined||row.stock_quantity===''?'Non renseignée':row.stock_quantity);
            if(key==='avg60'){ // moyenne des mensualités 60 mois calculées pour les banques qui financent cette durée (pas le classeur)
              const v=Object.values(row.banks60||{}).filter(m=>m!=null).map(Number);
              return h('td',{class:'crm-num',title:v.length?'Moyenne de '+v.length+' banque(s)':'Aucune banque ne finance ce produit sur 60 mois'},v.length?h('strong',{},money.format(Math.round(v.reduce((a,b)=>a+b,0)/v.length*100)/100)+' DA'):'—');
            }
            if(key==='designation'&&row.photo){const src=API+'/wa/products/'+row.photo+'/photo';
              return h('td',{},h('span',{class:'crm-product-name'},h('a',{href:src,target:'_blank',rel:'noopener','aria-label':'Voir la photo · '+row.designation},h('img',{class:'crm-product-thumb',src,alt:'',width:48,height:48,loading:'lazy',decoding:'async'})),h('span',{},row.designation)));}
            if(typeof key!=='number')return h('td',{},row[key]||'—');
            const amount=row['m'+key]?money.format(Number(row['m'+key]))+' DA':'—';
            return h('td',{class:'crm-num'},key===60&&row.m60?h('strong',{},amount):amount);
          });
          bankCols.forEach(b=>{ const m=(row.banks60||{})[b.id]; cells.push(m==null?h('td',{class:'crm-num',title:'Pas de financement sur 60 mois chez cette banque'},'—'):h('td',{class:'crm-num'},money.format(m)+' DA')); });
          if(manage){
            const checkbox=h('input',{type:'checkbox',checked:row.published,'aria-label':'Publié · '+row.designation+' ('+row.reference+')'});
            checkbox.addEventListener('change',async()=>{
              const published=checkbox.checked;
              checkbox.disabled=true;
              publicationMessage.textContent='';
              try{
                const result=await api('/wa/products/publication',{method:'POST',body:{id:row.id,published}});
                row.published=result.published;
                publicationMessage.textContent=row.designation+(row.published?' · Publié.':' · Masqué.');
              }catch(error){publicationMessage.textContent=error.message;}
              finally{checkbox.checked=row.published;checkbox.disabled=false;}
            });
            cells.push(h('td',{},checkbox),h('td',{},priceEditor(row),editLink(row)));
          }else{
            const add=onAdd?h('button',{type:'button',onclick:async()=>{
              add.disabled=true;
              try{await onAdd(row);add.textContent='Ajouté';}
              catch(error){status.textContent=error.message;add.disabled=false;}
            }},'Ajouter à la fiche'):'';
            const select=onSelect?h('button',{type:'button',onclick:()=>onSelect(row)},'Sélectionner'):'';
            const simulate=onSimulate?h('button',{type:'button',onclick:()=>onSimulate(row)},'Simuler'):'';
            cells.push(h('td',{},h('div',{class:'bar'},add,select,simulate,productLinkActions(row,client,status))));
          }
          return h('tr',{},cells);
        }))):'');
      if(data.total>50)pagination.replaceChildren(
        h('button',{type:'button',disabled:offset===0,onclick:()=>{offset=Math.max(0,offset-50);load();}},'Précédent'),
        h('button',{type:'button',disabled:offset+data.rows.length>=data.total,onclick:()=>{offset+=50;load();}},'Suivant'));
    }catch(error){if(request===sequence){status.textContent=error.message;content.replaceChildren();content.removeAttribute('tabindex');}}
  }
  const reset=()=>{clearTimeout(timer);offset=0;load();};
  search.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(reset,250);});
  family.addEventListener('change',reset);
  const section=h('section',{class:'card'},h('div',{class:'bar'},search,family),
    h('p',{class:'muted'},manage?'Chaque case enregistre immédiatement la publication du produit.':'Mensualités indicatives en DA. Le montant peut varier selon le dossier.'),
    status,bulkForm,manage?publicationMessage:'',content,pagination);
  section.addEventListener('crm-products-refresh',reset);
  if(!manage)load();
  return section;
}

function prospectProductsCard(client,canAdd){
  const pid=client.id;
  const items=h('tbody'),message=h('p',{class:'muted',role:'status'});
  const table=h('table',{class:'t'},h('thead',{},h('tr',{},
    ['Produit','Marque','Famille','Disponibilité','Mensualités','Ajouté par','Actions'].map(label=>h('th',{scope:'col'},label)))),items);
  const tableRegion=h('div',{class:'crm-table-wrap',hidden:true,tabindex:0,role:'region','aria-label':'Produits ajoutés à la fiche'},table);
  const more=h('button',{type:'button',hidden:true,onclick:()=>load(true)},'Afficher les précédents');
  let cursor='',sequence=0;
  async function load(append=false){
    const current=++sequence;
    try{
      const data=await api('/prospects/'+pid+'/timeline?'+new URLSearchParams({kind:'product',cursor:append?cursor:''}));
      if(current!==sequence)return;
      if(!append)items.replaceChildren();
      items.append(...data.rows.map(event=>h('tr',{},
        h('td',{},event.body.designation),h('td',{},event.body.brand||'—'),h('td',{},event.body.family||'—'),
        h('td',{},productAvailabilityLabel(event.body)),h('td',{},productPayments(event.body)),h('td',{},event.author+' · '+fmt(event.created_at)),
        h('td',{},productLinkActions(event.body,client,message)))));
      tableRegion.hidden=!items.children.length;
      cursor=data.cursor;more.hidden=!data.has_more;
      message.textContent=items.children.length?'':'Aucun produit ajouté à cette fiche.';
    }catch(error){if(current===sequence)message.textContent=error.message;}
  }
  const add=async row=>{
    await api('/prospects/'+pid+'/products',{method:'POST',body:{key:row.key}});
    load();
    root.querySelector('.cols[data-pid="'+pid+'"] .crm-chronology')?.dispatchEvent(new Event('crm-product-added'));
  };
  load();
  const search=productsCard({client,onAdd:canAdd?add:null,onSimulate:canUseBankLoan()?row=>bankLoanPage(client,row):null,searchRequired:true});
  return h('section',{class:'card crm-noenhance','data-client-products':true},catalogBar(client),search,
    h('h3',{},'Produits de la fiche'),tableRegion,message,more);
}

const productImportHeaders=['Fournisseur','Marque','Famille de Produit','Référence Article','Désignation Article','Prix Achat HT (DA)','Prix de Vente TTC (DA)','Lien produit','Disponibilité','Localisation Stock','Quantité CSM',
  '12 Mois','24 Mois','36 Mois','48 Mois','60 Mois'];

function readProductListing(book,xlsx){
  const normal=value=>String(value??'').trim().normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/g,' ');
  const months=[12,24,36,48,60], listing=[], motorcycles=new Map();
  const cell=(row,key)=>String(row[key]??'').trim().replace(/\s+/g,' ');
  const urlHeaders=['lien produit','url produit','lien','url','permalien','permalink'];
  const refHeaders=['reference article','reference','sku','ugs'];
  let found=false;
  for(const name of book.SheetNames){
    const rows=xlsx.utils.sheet_to_json(book.Sheets[name],{header:1,raw:true,defval:'',blankrows:false});
    const headerIndex=rows.findIndex(row=>{
      const keys=row.map(normal);
      return keys.some(key=>refHeaders.includes(key)) && (keys.includes('designation article')||keys.some(key=>urlHeaders.includes(key))) ||
        keys.includes('ref. chassis (stock)') && keys.includes('designation stock');
    });
    if(headerIndex<0)continue;
    found=true;
    const fields=rows[headerIndex].map(normal);
    const moto=fields.includes('designation stock');
    const model=fields.indexOf(moto?'designation stock':'designation article');
    const reference=moto?fields.indexOf('ref. chassis (stock)'):fields.findIndex(label=>refHeaders.includes(label));
    const url=fields.findIndex(label=>urlHeaders.includes(label));
    if(model<0){
      for(const row of rows.slice(headerIndex+1)){
        if(cell(row,reference)&&cell(row,url))listing.push({reference:cell(row,reference),product_url:cell(row,url)});
      }
      continue;
    }
    const stock=fields.findIndex(label=>['disponibilite','stock net disponible','reste en stock'].includes(label));
    const supplier=fields.indexOf('fournisseur');
    const quantity=fields.indexOf('quantite csm');
    const location=fields.findIndex(label=>['localisation stock','emplacement du stock','emplacement stock'].includes(label));
    const availability=row=>{
      const value=normal(cell(row,stock));
      if(!value)return '';
      if(['supplier','chez le fournisseur'].includes(value))return 'supplier';
      if(['disponible','en stock','in_stock'].includes(value))return 'in_stock';
      if(['indisponible','rupture','hors stock','out_of_stock'].includes(value))return 'out_of_stock';
      const qty=Number(value.replace(',','.'));
      return Number.isFinite(qty)?(qty>0?'in_stock':'out_of_stock'):'';
    };
    const brand=fields.indexOf('marque');
    const family=fields.findIndex(label=>label==='famille de produit'||label==='famille');
    const purchase=fields.findIndex(label=>/^prix (?:d['’])?achat ht|^p\.u\. achat ht/.test(label));
    const sale=fields.findIndex(label=>/^prix de vente (?:ttc(?: |$)|\(da\))/.test(label));
    const monthColumns=months.map(n=>fields.findIndex(label=>label===String(n)||label===n+' mois'));
    if(sale<0&&monthColumns.some(index=>index<0))throw new Error(name+' · Colonne TTC ou mensualités nécessaires.');
    for(const [line,row] of rows.slice(headerIndex+1).entries()){
      const values=monthColumns.map(index=>{
        const raw=cell(row,index);
        if(raw===''||raw==='—'||raw==='-')return '';
        const value=Number(raw.replace(/\s/g,'').replace(',','.'));
        if(!Number.isFinite(value)||value<0)throw new Error(name+' · Mensualité invalide, ligne '+(headerIndex+line+2)+'.');
        return value>0?value.toFixed(2):'';
      });
      const hasStock=quantity>=0 && (cell(row,quantity)!=='' || availability(row)!=='');
      if(!hasStock&&!values.some(Boolean)&&!Number(cell(row,sale).replace(/\s/g,'').replace(',','.')))continue;
      const designation=moto?cell(row,model).replace(/^motocycle(?:\s+mod[èe]le)?\s+/i,''):cell(row,model);
      const ref=moto?designation:cell(row,reference);
      if(!ref||!designation||['/','-','—'].includes(ref))continue;
      const readPrice=index=>{
        const raw=cell(row,index);
        if(!raw||raw==='—'||raw==='-')return '';
        const number=Number(raw.replace(/\s/g,'').replace(',','.'));
        if(!Number.isFinite(number)||number<0)throw new Error(name+' · Prix invalide, ligne '+(headerIndex+line+2)+'.');
        return number>0?number.toFixed(2):'';
      };
      const item={supplier:cell(row,supplier),stock_quantity:cell(row,quantity),brand:cell(row,brand)||(moto?'VMS':''),purchase_ht:readPrice(purchase),sale_ttc:readPrice(sale),
        family:cell(row,family)||(moto?'Motos':''),reference:ref,designation,product_url:cell(row,url),availability:availability(row),stock_location:cell(row,location)};
      months.forEach((month,index)=>{item['m'+month]=values[index];});
      if(moto){
        const key=normal(designation);
        if(motorcycles.has(key)){
          const existing=motorcycles.get(key);
          if(months.some(month=>existing['m'+month]!==item['m'+month])||existing.sale_ttc!==item.sale_ttc){
            throw new Error('Mensualités différentes pour le modèle moto '+designation+'. Vérifiez le fichier.');
          }
          existing.brand ||= item.brand;
          if(item.availability==='in_stock'||!existing.availability)existing.availability=item.availability;
          if(!existing.family || existing.family==='Motos')existing.family=item.family;
          continue;
        }
        motorcycles.set(key,item);
      }else listing.push(item);
    }
  }
  if(!found)throw new Error('Aucun onglet de listing reconnu. Utilisez le classeur d’origine ou le modèle Excel.');
  listing.push(...motorcycles.values());
  if(!listing.length||listing.length>1500)throw new Error('Le listing doit contenir de 1 à 1 500 lignes avec mensualités.');
  return listing;
}

function productsSettingsCard(){
  const file=h('input',{type:'file',accept:'.xlsx','aria-label':'Classeur des mensualités'});
  const message=h('p',{class:'muted',role:'status','aria-live':'polite'}), preview=h('div',{class:'crm-table-wrap'});
  const listing=productsCard({manage:true});
  const refresh=()=>listing.dispatchEvent(new Event('crm-products-refresh'));
  const replacement=h('section',{class:'card',hidden:true});
  const backup=h('a',{href:API+'/wa/products/backup',hidden:true},'Télécharger la dernière sauvegarde');
  let draft=[];
  function clearReplacement(){
    replacement.hidden=true;
    replacement.replaceChildren();
  }
  function setBusy(busy){
    file.disabled=busy;
    save.disabled=busy||!draft.length;
    replace.disabled=busy||!draft.length;
    clear.disabled=busy;
  }
  const template=h('button',{type:'button',onclick:()=>{
    const xlsx=window.XLSX;
    if(!xlsx){message.textContent='Lecteur Excel indisponible.';return;}
    const book=xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(book,xlsx.utils.aoa_to_sheet([productImportHeaders]),'Listing Prix & Stock CSM');
    xlsx.writeFile(book,'modele-mensualites-csm.xlsx');
  }},'Télécharger le modèle');
  const updatePrices=h('input',{type:'checkbox'});
  const save=h('button',{type:'button',class:'primary',disabled:true,onclick:async()=>{
    clearReplacement();setBusy(true);
    try{
      const result=await api('/wa/products/import',{method:'POST',body:{listing:draft,source_name:file.files[0]?.name,update_prices:updatePrices.checked}});
      message.textContent=result.added+' ajouté(s), '+result.updated+' fiche(s) complétée(s), '+result.duplicates+' doublon(s) ignoré(s), '+result.unmatched+' référence(s) sans tarif pour la création ou introuvable(s). Total : '+result.count+'.';
      refresh();
      draft=[];file.value='';preview.replaceChildren();
    }catch(error){message.textContent=error.message;}
    finally{setBusy(false);}
  }},'Ajouter au catalogue');
  const replace=h('button',{type:'button',disabled:true,onclick:async()=>{
    clearReplacement();setBusy(true);
    try{
      const summary=await api('/wa/products/import',{method:'POST',body:{mode:'replace',listing:draft}});
      const label=summary.count+' produit(s) après remplacement · '+summary.added+' ajout(s) · '+summary.removed+' retrait(s)';
      const cancel=h('button',{type:'button',onclick:clearReplacement},'Annuler');
      const apply=h('button',{type:'button',class:'primary',onclick:async()=>{
        setBusy(true);apply.disabled=true;cancel.disabled=true;
        try{
          const result=await api('/wa/products/import',{method:'POST',body:{mode:'replace',listing:draft,source_name:file.files[0]?.name,confirmation:summary.confirmation}});
          draft=[];file.value='';preview.replaceChildren();
          clearReplacement();
          backup.hidden=!result.backup_saved;
          message.textContent='Catalogue remplacé · '+result.count+' produit(s), '+result.removed+' retrait(s).';
          refresh();
        }catch(error){clearReplacement();message.textContent=error.message;}
        finally{setBusy(false);}
      }},'Confirmer le remplacement');
      const removed=summary.removed ? h('details',{open:true},h('summary',{},'Références à retirer ('+summary.removed+')'),
        h('ul',{},summary.removed_rows.map(row=>h('li',{},row.reference+' · '+row.designation)))) : '';
      const skipped=summary.skipped_rows.length ? h('details',{},h('summary',{},'Nouvelles références sans tarif, ignorées ('+summary.skipped_rows.length+')'),
        h('ul',{},summary.skipped_rows.map(reference=>h('li',{},reference)))) : '';
      replacement.replaceChildren(h('h3',{},'Aperçu du remplacement'),h('p',{role:'status'},label),removed,skipped,
        h('p',{},'Une sauvegarde est conservée avant le remplacement.'),h('div',{class:'bar'},cancel,apply));
      replacement.hidden=false;
      apply.focus();
    }catch(error){message.textContent=error.message;}
    finally{setBusy(false);}
  }},'Remplacer le catalogue');
  const clear=h('button',{type:'button',onclick:async()=>{
    clearReplacement();setBusy(true);
    try{
      const summary=await api('/wa/products/clear',{method:'POST',body:{}});
      if(!summary.removed&&!summary.detached){message.textContent='Le catalogue et les listes de produits des fiches sont déjà vides.';return;}
      const cancel=h('button',{type:'button',onclick:clearReplacement},'Annuler');
      const apply=h('button',{type:'button',class:'primary',onclick:async()=>{
        setBusy(true);apply.disabled=true;cancel.disabled=true;
        try{
          const result=await api('/wa/products/clear',{method:'POST',body:{confirmation:summary.confirmation}});
          if(result.backup_saved)backup.hidden=false;
          message.textContent='Catalogue vidé · '+result.removed+' produit(s) retiré(s), '+result.detached+' retrait(s) des fiches. Vous pouvez importer le nouveau fichier.';
          refresh();
        }catch(error){message.textContent=error.message;}
        finally{clearReplacement();setBusy(false);}
      }},'Confirmer le vidage');
      replacement.replaceChildren(h('h3',{},'Vider le catalogue'),
        h('p',{},summary.removed+' produit(s) seront retirés du catalogue et '+summary.detached+' ajout(s) seront retirés des listes de produits des fiches. Les traces resteront dans la chronologie.'),
        h('p',{},'Une sauvegarde sera conservée.'),h('div',{class:'bar'},cancel,apply));
      replacement.hidden=false;
      cancel.focus();
    }catch(error){message.textContent=error.message;}
    finally{setBusy(false);}
  }},'Vider le catalogue');
  file.addEventListener('change',async()=>{
    const input=file.files[0];
    if(!input)return;
    clearReplacement();setBusy(true);draft=[];preview.replaceChildren();
    message.textContent='Lecture de « '+input.name+' »…';
    try{
      const xlsx=window.XLSX;
      if(!xlsx)throw new Error('Lecteur Excel indisponible.');
      if(!/\.xlsx$/i.test(input.name))throw new Error('Sélectionnez le classeur Excel .xlsx téléchargé.');
      if(input.size>1048576)throw new Error('Le classeur doit faire 1 Mo maximum.');
      draft=readProductListing(xlsx.read(await input.arrayBuffer(),{type:'array'}),xlsx);
      const columns=['reference','designation','brand','family','purchase_ht','sale_ttc','availability','stock_quantity','stock_location','m12','m24','m36','m48','m60','product_url'];
      preview.append(h('table',{class:'t'},
        h('thead',{},h('tr',{},['Référence','Produit','Marque','Famille','Achat HT','Vente TTC','Disponibilité','Quantité CSM','Emplacement','12 mois','24 mois','36 mois','48 mois','60 mois','Lien produit'].map(label=>h('th',{scope:'col'},label)))),
        h('tbody',{},draft.slice(0,10).map(row=>h('tr',{},columns.map(key=>h('td',{},row[key]||'—')))))));
      const motos=draft.filter(row=>row.family==='Motos').length;
      message.textContent='« '+input.name+' » chargé · '+draft.length+' ligne(s) prêtes à publier, dont '+motos+' modèles ou variantes de motos. Aperçu des 10 premières lignes.';
    }catch(error){
      draft=[];file.value='';preview.replaceChildren();
      message.textContent='Impossible de lire « '+input.name+' » : '+error.message;
    }
    finally{setBusy(false);}
  });
  const panel=h('details',{class:'card'},h('summary',{},'Produits · Publication et import'),
    h('h3',{},'Importer les mensualités'),h('div',{class:'bar'},template,file,save,replace,clear,backup),h('label',{},updatePrices,' Mettre à jour les prix existants'),message,preview,replacement,
    h('h3',{},'Gérer les produits'),listing);
  panel.addEventListener('toggle',()=>{if(panel.open)refresh();});
  return panel;
}

function chatbotSettingsCard() {
  // Même en-tête que les autres cadres de l'administration (+ / −, Agrandir / Réduire, « Tout réduire ») ; contenu chargé à la première ouverture.
  const chatAction=h('span',{class:'crm-admin-panel-action'}),chatIcon=h('span',{class:'crm-admin-panel-icon','aria-hidden':'true'});
  const box=h('details',{class:'card crm-admin-panel'},h('summary',{},h('h3',{},'WhatsApp · Chatbot'),h('span',{class:'crm-admin-panel-state'},chatAction,chatIcon)));
  const chatRefresh=()=>{chatAction.textContent=box.open?'Réduire':'Agrandir';chatIcon.textContent=box.open?'−':'+';};chatRefresh();
  box.addEventListener('toggle',chatRefresh);box.crmSetOpen=open=>{box.open=open;chatRefresh();};
  const form=h('div'), preview=h('div'), message=h('p',{role:'status',class:'muted'});
  const keys={
    listing:['supplier','brand','family','reference','designation','m12','m24','m36','m48','m60'],
    catalog:['model','aliases','price','availability','updated'],
    faq:['question_fr','question_ar','answer_fr','answer_ar']
  };
  const sheets={listing:'Listing Prix & Stock CSM',catalog:'Catalogue',faq:'FAQ'};
  const titles={
    listing:['Fournisseur','Marque','Famille de Produit','Référence Article','Désignation Article','12 Mois','24 Mois','36 Mois','48 Mois','60 Mois'],
    catalog:['Modèle','Autres noms (séparés par |)','Prix en DA','Disponibilité','Date de mise à jour'],
    faq:['Question en français','Question en arabe','Réponse en français','Réponse en arabe']
  };
  const labels={product:'Question sur le produit',moto:'Choix Motocycles / Quad',appliance:'Choix Électroménager / Informatique / Téléphonie',furniture:'Choix Meuble / Aménagement / Cuisine',
    agent:'Choix Conseiller',model:'Question sur le modèle',wilaya:'Question sur la wilaya',handoff:'Message de relais'};
  const welcome=h('textarea',{rows:2,maxlength:900,dir:'auto'});
  const fields={}, replies={};
  let config=null;
  for(const lang of ['fr','ar']){
    fields[lang]={};
    for(const key of Object.keys(labels)){
      const button=['moto','appliance','furniture','agent'].includes(key);
      fields[lang][key]=button?h('input',{maxlength:key==='agent'?24:96,title:key==='agent'?'':'24 caractères max avant le premier « / », la suite s’affiche en description',dir:lang==='ar'?'rtl':'ltr'}):
        h('textarea',{rows:2,maxlength:900,dir:lang==='ar'?'rtl':'ltr'});
    }
  }
  const template=h('button',{type:'button',onclick:()=>{
    if(!window.XLSX){message.textContent='Lecteur Excel indisponible.';return;}
    const book=window.XLSX.utils.book_new();
    for(const [key,name] of Object.entries(sheets)) {
      window.XLSX.utils.book_append_sheet(book,window.XLSX.utils.aoa_to_sheet([titles[key]]),name);
    }
    window.XLSX.writeFile(book,'modele_chatbot_callcrm.xlsx');
  }},'Télécharger le modèle Excel');
  const file=h('input',{type:'file',accept:'.xlsx','aria-label':'Catalogue et FAQ Excel'});
  function drawPreview(){
    preview.replaceChildren(...Object.entries(sheets).map(([key,name])=>h('details', {},
      h('summary',{},name+' · '+config[key].length+' ligne(s)'),
      h('div',{class:'scroll'},h('table',{class:'t'},
        h('thead',{},h('tr',{},titles[key].map(label=>h('th',{scope:'col'},label)))),
        h('tbody',{},config[key].map(row=>h('tr',{},keys[key].map(column=>h('td',{dir:'auto'},row[column]))))))))));
  }
  file.addEventListener('change',async()=>{
    const selected=file.files[0];
    if(!selected || !config)return;
    try{
      if(!window.XLSX)throw new Error('Lecteur Excel indisponible.');
      if(selected.size>1048576)throw new Error('Le fichier Excel doit faire 1 Mo maximum.');
      const book=window.XLSX.read(await selected.arrayBuffer(),{type:'array',cellDates:true});
      const imported={};
      for(const [key,name] of Object.entries(sheets)){
        const sheet=book.Sheets[name];
        if(!sheet)continue;
        const rows=window.XLSX.utils.sheet_to_json(sheet,{header:1,raw:true,defval:'',blankrows:false});
        const max=key==='listing'?1500:500;
        if(rows.length>max+1)throw new Error(name+' · '+max+' lignes maximum.');
        if(!rows.length || titles[key].some((label,i)=>String(rows[0][i]??'').trim()!==label)){
          throw new Error(name+' · utilise les en-têtes du modèle Excel.');
        }
        imported[key]=rows.slice(1).map(row=>Object.fromEntries(keys[key].map((column,i)=>{
          const value=row[i];
          const text=value instanceof Date?[value.getFullYear(),String(value.getMonth()+1).padStart(2,'0'),String(value.getDate()).padStart(2,'0')].join('-'):String(value??'').trim();
          return [column,text];
        })));
      }
      if(!Object.keys(imported).length)throw new Error('Le fichier doit contenir un onglet Listing Prix & Stock CSM, Catalogue ou FAQ.');
      Object.assign(config,imported);
      drawPreview();
      message.textContent='Import chargé. Vérifie l’aperçu, puis clique sur Publier.';
    }catch(error){message.textContent=error.message;}
    finally{file.value='';}
  });
  const publish=h('button',{type:'button',class:'primary',onclick:async()=>{
    publish.disabled=true;file.disabled=true;
    try{
      const texts={welcome:welcome.value};
      for(const [lang,inputs] of Object.entries(fields)) texts[lang]=Object.fromEntries(Object.entries(inputs).map(([key,input])=>[key,input.value]));
      const answers=Object.fromEntries(Object.entries(replies).map(([key,inputs])=>[key,{
        fr:inputs.fr.value,ar:inputs.ar.value
      }]));
      config=await api('/wa/chatbot',{method:'POST',body:{...config,texts,replies:answers}});
      for(const [key,inputs] of Object.entries(replies)){
        for(const lang of ['fr','ar'])inputs[lang].value=config.replies[key][lang];
      }
      drawPreview();
      message.textContent='Réglages publiés. Le chatbot les utilisera au prochain message.';
    }catch(error){message.textContent=error.message;}
    finally{publish.disabled=false;file.disabled=false;}
  }},'Publier');
  box.append(form,message);
  box.addEventListener('toggle',async()=>{
    if(!box.open || config || form.dataset.loading)return;
    form.dataset.loading='1';
    message.textContent='Chargement…';
    try{
      config=await api('/wa/chatbot');
      welcome.value=config.texts.welcome;
      for(const [lang,inputs] of Object.entries(fields)){
        for(const [key,input] of Object.entries(inputs)) input.value=config.texts[lang][key];
      }
      const standardFaq=h('details',{},h('summary',{},'Réponses intégrées du chatbot'));
      for(const [key,row] of Object.entries(config.replies||{})){
        replies[key]={};
        const fields=['fr','ar'].map(lang=>{
          const input=h('textarea',{rows:row[lang].includes('\n')?7:3,maxlength:900,dir:lang==='ar'?'rtl':'ltr'});
          input.value=row[lang];
          replies[key][lang]=input;
          return h('label',{},lang==='fr'?'Français':'العربية',input);
        });
        standardFaq.append(h('fieldset',{},h('legend',{},row.label),h('div',{class:'g2'},fields)));
      }
      drawPreview();
      form.replaceChildren(h('label',{},'Accueil bilingue',welcome),
        h('p',{class:'muted'},'Le chatbot relance après 23 h sans réponse commerciale, à compter du dernier message du client.'),
        h('div',{class:'g2'},Object.entries(fields).map(([lang,inputs])=>h('fieldset',{},
          h('legend',{},lang==='fr'?'Français':'العربية'),
          Object.entries(inputs).map(([key,input])=>h('label',{style:'display:block'},labels[key],input))))),
        standardFaq,h('div',{class:'bar'},template,file),preview,publish);
      message.textContent='';
    }catch(error){message.textContent=error.message;}
    finally{delete form.dataset.loading;}
  });
  return box;
}

// Import automatique d'un formulaire Google Sheets (super administrateur) : clé JSON, feuille, date de départ, import à la demande.
function gsheetImportCard() {
  let source='default', sources=[], sequence=0, busy=false, savedEnabled=false;
  const picker=h('select',{'aria-label':'Source Google Sheets',onchange:event=>load(event.target.value)});
  const label=h('input',{maxlength:80,placeholder:'Ex. Formulaire motos'});
  const out = h('p', {role:'status', class:'muted'}), info = h('div', {class:'muted'});
  const sheet = h('input', {type:'url', size:60, 'aria-label':'Lien de la feuille Google', placeholder:'https://docs.google.com/spreadsheets/d/…'});
  const range = h('input', {size:30, 'aria-label':'Onglet', placeholder:"'Form Responses 1'!A:H"});
  const since = h('input', {type:'date', 'aria-label':'Importer à partir du'});
  const enabled = h('input', {type:'checkbox'});
  const interval = h('input', {type:'number', min:5, max:1440, step:1, required:true, value:15});
  const assign = h('select', {'aria-label':'Attribution des fiches importées'}, h('option', {value:'none'}, 'Non attribuées (onglet Nouveau)'),
    h('option', {value:'team'}, 'Automatique : équipe du produit, commercial le moins chargé'));
  const serviceEmail=h('strong'), detail=h('div');
  const keyFile = h('input', {type:'file', accept:'.json,application/json', 'aria-label':'Clé JSON du compte de service'});
  const updatePicker = () => {
    picker.replaceChildren(...sources.map(item=>h('option',{value:item.id},item.label)),
      h('option',{value:'new'},'Ajouter une source…'));
    picker.value=source;
  };
  const fill = s => {
    source=s.source;
    sources=s.sources;
    updatePicker();
    label.value=s.label;
    savedEnabled=!!s.enabled;
    sheet.value = s.sheet ? 'https://docs.google.com/spreadsheets/d/' + s.sheet + '/edit' : ''; range.value = s.range || ''; since.value = (s.since || '').slice(0, 10); enabled.checked = !!s.enabled; assign.value = s.assign || 'none';
    interval.value = s.interval_minutes ?? 15;
    serviceEmail.textContent=s.service_email || 'aucune clé importée';
    detail.replaceChildren(
      h('div', {}, 'Dernier passage : ', s.last_run ? new Date(s.last_run).toLocaleString('fr-FR') : 'jamais', s.last_result ? ' · ' + s.last_result : '',
        s.last_error ? h('strong', {style:'color:#b91c1c'}, ' · Erreur : ' + s.last_error) : ''),
      h('div', {}, 'Réponses déjà traitées jusqu’au : ', s.since ? s.since.replace(/^(\d{4})-(\d{2})-(\d{2})/, '$3/$2/$1') : '—'));
  };
  const updateControls=()=>{
    picker.disabled=busy;
    save.disabled=busy;
    run.disabled=busy || source==='new' || !savedEnabled;
    upload.disabled=busy;
  };
  const call = async (path, body, done, refreshSource=true) => {
    if(busy)return;
    busy=true;
    updateControls();
    out.textContent = 'Patientez…';
    try {
      const result=await api(path,{method:'POST',body});
      if(refreshSource)fill(result);
      else serviceEmail.textContent=result.service_email || 'aucune clé importée';
      out.textContent=done(result);
    } catch(error) { out.textContent=error.message; }
    finally { busy=false; updateControls(); }
  };
  async function load(id) {
    const request=++sequence;
    if(id==='new'){
      source=id;
      updatePicker();
      sheet.value=range.value=since.value=label.value='';
      interval.value=15;
      enabled.checked=true;
      assign.value='none';
      detail.replaceChildren();
      out.textContent='';
      updateControls();
      return;
    }
    busy=true;
    updateControls();
    try {
      const result=await api('/gsheet?'+new URLSearchParams({source:id}));
      if(request===sequence){fill(result);out.textContent='';}
    } catch(error) {
      if(request===sequence){updatePicker();out.textContent=error.message;}
    } finally {
      if(request===sequence){busy=false;updateControls();}
    }
  }
  const importKey = () => {
    const f = keyFile.files[0]; if (!f) { out.textContent = 'Choisissez le fichier .json de la clé.'; return; }
    if (f.size > 20000) { out.textContent = 'Fichier trop volumineux pour une clé JSON.'; return; }
    const reader = new FileReader();
    reader.onload = () => call('/gsheet/key', {key:String(reader.result)}, r => 'Clé importée : ' + r.service_email + '. Partagez les feuilles avec cette adresse.', false);
    reader.readAsText(f); keyFile.value = '';
  };
  const upload=h('button',{type:'button',onclick:importKey},'Importer la clé JSON');
  const save=h('button',{type:'button',class:'primary',onclick:()=>{
    if(!interval.reportValidity())return;
    call('/gsheet',{source,label:label.value,sheet:sheet.value,range:range.value,since:since.value,enabled:enabled.checked,
      assign:assign.value,interval_minutes:interval.value},()=> 'Source enregistrée.');
  }},'Enregistrer');
  const run=h('button',{type:'button',onclick:()=>call('/gsheet/run',{source},r=>
    r.imported+' fiche(s) importée(s), '+r.duplicates+' déjà présente(s), '+r.invalid+' numéro(s) invalide(s).')},'Importer maintenant');
  info.append(h('div',{},'Compte de service · ',serviceEmail), detail);
  load(source);
  return h('div',{class:'card'},h('h3',{},'Import Google Sheets'),
    h('p',{class:'muted'},'Partagez chaque feuille avec le compte de service en tant que lecteur. Les numéros déjà présents dans le CRM sont ignorés.'),
    info,
    h('div',{class:'bar'},h('label',{},'Clé JSON du compte de service ',keyFile),upload),
    h('div',{class:'bar'},h('label',{},'Source ',picker),h('label',{},'Nom ',label)),
    h('div',{class:'bar'},h('label',{},'Feuille ',sheet),h('label',{},'Onglet ou plage ',range)),
    h('div',{class:'bar'},h('label',{},'Attribution ',assign)),
    h('div',{class:'bar'},h('label',{},'Importer à partir du ',since),h('label',{},'Fréquence (minutes) ',interval),
      h('label',{},enabled,' Import automatique activé'),save,run),
    out);
}

function admin() {
  // Profil sans l'administration complète : seulement les réglages permis (guides d'appel, grille qualité).
  if (!me.can.import) { show(h('h2', {}, 'Administration'), me.can.report_settings ? gsheetImportCard() : '', me.can.scripts ? guidesSettingsCard() : '', me.can.quality_grid ? qualityGridCard() : '', me.can.statuses ? statusesEditor() : '', me.can.duplicates ? duplicatesCard() : ''); return; }
  const m2 = h('div', {class:'muted'}), m3 = h('span', {class:'muted'});
  const file = h('input', {type:'file', accept:'.xlsx,.xls,.csv,.txt'});
  const asg = h('select', {'aria-label':'Affectation des prospects importés'}, h('option', {value:'auto'}, 'Équitablement entre les commerciaux cochés'), h('option', {value:'categorie'}, 'Par catégorie (groupe de la catégorie, parmi les cochés)'), h('option', {value:'none'}, 'Ne pas affecter : importer en « Nouveau », non assignés'));
  const impPick = commPicker('Affecter les prospects importés à (sauf si « Ne pas affecter ») :'), dstPick = commPicker('Répartir entre (obligatoire) :');
  const dsel = h('select', {}, modeOpts(false));
  const allCb = h('input', {type:'checkbox'});
  const orph = h('div');
  const invSub = h('input', {value:'Accès à l’application CRM CSM'});
  const invBody = h('textarea', {rows:9}, 'Bonjour {nom},\n\nVotre accès à l’application CRM CSM est activé.\n\nAdresse : {url}\nIdentifiant : {identifiant}\nMot de passe : celui de votre compte habituel (session / messagerie CSM TAKSIT)\n\nSur smartphone, utilisez l’application « CRM CSM » fournie par la DSI.\n\nCordialement,\nDSI – CSM TAKSIT');
  const invOut = h('span', {class:'muted'});
  const invChecks = (me.commerciaux || []).map(u => ({u, cb: h('input', {type:'checkbox', checked:true})}));
  const invAll = h('input', {type:'checkbox', checked:true, onchange: () => invChecks.forEach(x => x.cb.checked = invAll.checked)});
  const invList = h('div', {style:'max-height:200px;overflow:auto;border:1px solid var(--color-border);border-radius:6px;padding:6px;margin:6px 0'},
    h('label', {}, invAll, ' Tout cocher / décocher'), ...invChecks.map(x => h('label', {style:'display:block'}, x.cb, ' ' + x.u.name)));
  const invite = async test => {
    const uids = invChecks.filter(x => x.cb.checked).map(x => x.u.uid);
    if (!test && !uids.length) { invOut.textContent = 'Cochez au moins un commercial.'; return; }
    if (!test && !confirm('Envoyer l’invitation à ' + uids.length + ' commercial(aux) ?')) return;
    invOut.textContent = 'Envoi en cours…';
    try {
      const r = await api('/invite', {method:'POST', body:{uids, subject:invSub.value, body:invBody.value, test}});
      invOut.textContent = r.sent + ' envoyé(s)' + (r.no_mail.length ? ' — sans e-mail : ' + r.no_mail.join(', ') : '') + (r.failed.length ? ' — échec : ' + r.failed.join(', ') : '');
    } catch (e) { invOut.textContent = e.message; }
  };
  show(h('h2', {}, 'Administration'),
    me.can.report_settings ? gsheetImportCard() : '',
    me.role==='admin' ? productsSettingsCard() : '',
    me.role==='admin' ? chatbotSettingsCard() : '',
    h('div', {class:'card'}, h('h3', {}, 'Groupes de commerciaux'),
      h('p', {class:'muted'}, 'Les commerciaux sont les membres du groupe des commerciaux ; chaque commercial est placé dans le groupe de son équipe, ci-dessous.'),
      me.can.teams ? teamMoveForm() : '',
      me.can.teams ? supervisorTeamsForm() : '',
      me.can.teams ? teamCreateForm() : '',
      (() => { const placed = new Set(Object.values(me.teams || {}).flat()); const none = me.commerciaux.filter(u => !placed.has(u.uid)).map(u => u.name).sort((a, b) => a.localeCompare(b, 'fr'));
        return none.length ? h('div', {class:'team-group'}, h('strong', {}, 'Sans groupe'), h('span', {class:'muted'}, ' · ' + none.length + ' commercial(aux) : non proposés dans la répartition par catégorie'), h('ul', {class:'team-members'}, none.map(n => h('li', {}, n)))) : ''; })(),
      me.groups.map(g => {
        // Membres affichés par leur nom (repli sur l'identifiant d'un compte inconnu), triés par ordre alphabétique.
        const members = ((me.teams || {})[g.id] || []).map(uid => (me.commerciaux.find(u => u.uid === uid) || {name:uid}).name).sort((a, b) => a.localeCompare(b, 'fr'));
        const del = me.can.teams && (me.custom_teams || []).includes(g.id) ? h('button', {type:'button', class:'small', onclick: async () => { if (!confirm('Supprimer le groupe « ' + g.name + ' » ?')) return; try { const r = await api('/teams/delete', {method:'POST', body:{gid:g.id}}); me.teams = r.teams; me.groups = r.groups; me.custom_teams = r.custom_teams; go('admin'); } catch (e) { alert(e.message); } }}, 'Supprimer') : '';
        return h('div', {class:'team-group'}, h('div', {class:'bar', style:'align-items:center;margin:0'}, h('strong', {}, g.name), h('span', {class:'muted'}, ' — ' + g.id + ' · ' + members.length + ' commercial(aux)'), del),
          members.length ? h('ul', {class:'team-members'}, members.map(n => h('li', {}, n))) : h('div', {class:'muted'}, 'Aucun commercial dans ce groupe.'),
          h('div', {class:'muted'}, 'Catégories : ' + (g.cats.join(', ') || '—')));
      })),
    me.can.teams && me.profiles ? profilesCard() : '',
    me.can.teams && me.rights ? rightsCard() : '',
    me.can.fields ? fieldsEditor() : '',
    me.can.statuses ? statusesEditor() : '',
    me.can.fields ? settingsCard() : '',
    me.can.fields ? simCard() : '',
    me.can.fields ? bankLoanSettingsCard() : '',
    String(me.uid || '').toLowerCase() === 'admin.csm.nextcloud' ? transcribeCard() : '',
    me.can.assign ? transferCard() : '',
    me.can.assign ? bulkStatusCard() : '',
    me.can.audit ? auditCard() : '',
    !me.can.invite ? '' : h('div', {class:'card'}, h('h3', {}, 'Inviter les commerciaux par e-mail'),
      h('p', {class:'muted'}, 'Envoie à chaque commercial coché son adresse d’accès et son identifiant de connexion. Variables : {nom}, {identifiant}, {url}. Prérequis : serveur e-mail configuré dans Nextcloud (Paramètres d’administration → Paramètres de base).'),
      invSub, invBody, invList,
      h('div', {class:'bar'}, h('button', {onclick: () => invite(true)}, 'M’envoyer un test'), h('button', {class:'primary', onclick: () => invite(false)}, 'Envoyer aux commerciaux cochés'), invOut)),
    h('div', {class:'card'}, h('h3', {}, 'Importer des prospects (Excel ou CSV)'),
      h('p', {class:'muted'}, 'Colonnes, dans cet ordre : Nom Prénom ; Téléphone ; Wilaya ; Catégorie produit ; Type emploi ; Salaire ; Commentaire. La 1re ligne (en-tête) est ignorée. Fichiers Excel (.xlsx, .xls) acceptés directement : 1re feuille, colonnes reconnues par leur titre, doublons de numéros supprimés. Les numéros, wilayas (français ou arabe), catégories et types d’emploi sont corrigés automatiquement ; ce qui n’est pas reconnu est recopié dans le commentaire.'),
      file, impPick.el, asg,
      h('button', {class:'primary', onclick: async () => {
        const f0 = file.files[0];
        if (!f0) { m2.textContent = 'Choisissez un fichier Excel ou CSV.'; return; }
        const who = impPick.values();
        if (!who.length && asg.value !== 'none') { m2.textContent = 'Sélectionnez au moins un commercial à qui affecter les prospects, ou choisissez « Ne pas affecter ».'; return; }
        const fd = new FormData(); fd.append('assign', asg.value); fd.append('uids', JSON.stringify(who));
        m2.textContent = 'Import en cours…';
        try {
          let pre = '';
          if (/\.xlsx?$/i.test(f0.name)) {
            const c = await excelToCsv(f0);
            fd.append('file', new Blob([c.csv], {type:'text/csv'}), f0.name); fd.append('extras', JSON.stringify(c.extras));
            fd.append('preflight', JSON.stringify({file_read:c.total, file_duplicates:c.dupInFile, file_empty:c.empty}));
            pre = `${c.total} ligne(s) lue(s), ${c.dupInFile} doublon(s) dans le fichier supprimé(s)` + (c.empty ? `, ${c.empty} ligne(s) vide(s) ignorée(s)` : '') + ' — ';
          } else { fd.append('file', f0); }
          const r = await api('/import', {method:'POST', body:fd});
          m2.replaceChildren(pre + `${r.imported} importés, ${r.duplicates} déjà dans la base (doublons), ${r.skipped} sans nom, ${r.invalid} numéros invalides`
            + (r.updated_products ? `, ${r.updated_products} fiche(s) existante(s) avec produit demandé complété` : '')
            + (r.unrecognized ? `, ${r.unrecognized} avec valeur non reconnue (voir commentaire)` : '') + (r.two_numbers ? `, ${r.two_numbers} avec deux numéros (le 2e mis en Numéro WhatsApp)` : '') + (r.unassigned ? (asg.value === 'none' ? `, tous en « Nouveau », non affectés : répartissez-les avec « Répartir les prospects non assignés ».` : `, ${r.unassigned} sans commercial (groupe vide ou catégorie vide).`) : '.'),
            ...r.samples.map(x => h('div', {class:'err'}, x)));
        } catch (e) { m2.textContent = e.message; }
      }}, 'Importer'), m2),
    h('div', {class:'card'}, h('h3', {}, 'Répartir les prospects non assignés'), dstPick.el, dsel,
      h('button', {onclick: () => { const w = dstPick.values(); if (!w.length) { m3.textContent = 'Sélectionnez au moins un commercial.'; return; } distribute(dsel.value, m3, w); }}, 'Répartir'), m3,
      h('hr'),
      h('p', {class:'muted'}, 'Prospects encore assignés à des personnes qui ne sont plus dans le groupe des commerciaux (superviseurs, comptes supprimés…) : les réattribuer aux commerciaux actuels, avec le mode de répartition choisi ci-dessus.'),
      h('label', {style:'display:block;margin:6px 0'}, allCb, ' Y compris les prospects déjà appelés (sinon seulement « À traiter »)'),
      h('button', {onclick: async () => {
        if (!confirm('Réattribuer ces prospects aux commerciaux actuels ?')) return;
        m3.textContent = '…';
        try { const r = await api('/release', {method:'POST', body:{mode:dsel.value, all:allCb.checked}}); m3.textContent = r.reassigned + ' prospect(s) réattribué(s)' + (r.not_assigned ? ' — ' + r.not_assigned + ' sans commercial disponible' : '') + '.'; }
        catch (e) { m3.textContent = e.message; }
      }}, 'Réattribuer aux commerciaux actuels')),
    orph,
    h('p', {class:'muted'}, 'Profils : définis par les groupes (AD ou Nextcloud) associés aux rôles administrateur, superviseur, commercial et lecture seule.'));
  if(me.can.fields)root.querySelector('.crm-page')?.append(yeastarSettingsCard(),yeastarRoutingCard(),smsSettingsCard(),scheduleSettingsCard(),documentSettingsCard(),collectSettingsCard(),wallSettingsCard());
  root.querySelector('.crm-page')?.append(...[me.can.scripts?guidesSettingsCard():null,me.can.quality_grid?qualityGridCard():null].filter(Boolean));
  if(me.can.assign)root.querySelector('.crm-page')?.append(documentsCard(),yeastarRecordingsCard());
  if(me.can.duplicates)root.querySelector('.crm-page')?.append(duplicatesCard());
  adminPanels();
  api('/recordings').then(rows => {
    orph.replaceChildren(...(rows.length ? [h('h3', {}, 'Enregistrements non rattachés à une fiche'),
      h('p', {class:'muted'}, 'Numéro introuvable dans la base, ou appelé depuis un contact enregistré.'), ...rows.map(recRow)] : []));
  }).catch(() => {});
}

// ---- WhatsApp (boîte partagée) ----
let waBoxSel = null, waView = 0, waLast = -1;
const waTicks = m => m.dir !== 'out' ? '' : ({sent:' ✓', delivered:' ✓✓', read:' ✓✓', failed:' ⚠'}[m.status] || '');
const waUrl = id => API + '/wa/file/' + id;
/** Numéro, ou mention « nom d'utilisateur WhatsApp » quand Meta ne transmet pas le numéro */
const waWho = c => c.phone || (c.username ? '👤 nom d’utilisateur WhatsApp (numéro masqué)' : '+' + c.wa_id);
const hhmm = t => t ? new Date(t * 1000).toLocaleTimeString('fr-FR', {hour:'2-digit', minute:'2-digit'}) : '';
function waWin(c) {
  if (!c.last_in_at) return h('span', {class:'muted'}, 'Le client n’a pas encore écrit');
  return c.window_open ? h('span', {class:'wa-ok'}, '🟢 Réponse possible jusqu’à ' + fmt(c.window_ends))
    : h('span', {class:'wa-ko'}, '⏳ Fenêtre de 24 h expirée');
}
async function paintWa() {
  try {
    const c = await apiShared('/wa/counters');
    const btn = root.querySelector('.nav button[data-k="wa"]');
    if (btn) { btn.querySelector('.ovd')?.remove(); const n = Number(c.unread || 0) || Number(c.queue || 0); if (n) btn.append(h('span', {class:'ovd', title: me.can.all ? 'Messages en file d’attente' : 'Messages non lus'}, String(n))); }
    const n = Number(c.unread || 0);
    if (waLast >= 0 && n > waLast && window.Notification && Notification.permission === 'granted') new Notification('WhatsApp', {body: (n - waLast) + ' nouveau(x) message(s) client'});
    waLast = n;
  } catch (e) {}
}
const waLearningThemes = {price:'Prix ou mensualité', delivery:'Livraison', dossier:'Dossier à fournir',
    duration:'Durée du financement', eligibility:'Conditions d’éligibilité', showroom:'Showrooms / adresse', callback:'Quand serai-je rappelé',
    cash:'Paiement comptant', fees:'Frais', down_payment:'Apport initial', amount:'Montant finançable', islamic:'Finance islamique',
    tracking:'Suivi de commande', website:'Site internet'};
async function waLearningPage(kind = 'phrase') {
  ++waView;
  const themes = waLearningThemes;
  if (['pairs', 'answers', 'stats'].includes(kind)) return waLearningExtra(kind);
  const dictionary = kind === 'word';
  const meanings = dictionary ? {yes:'Oui', no:'Non', ...themes} : themes;
  const choose = value => h('select', {'aria-label':dictionary ? 'Sens' : 'Thème'}, Object.entries(meanings).map(([k, label]) =>
    h('option', {value:k, selected:k === value}, label)));
  const phrase = h('input', {type:'text', maxlength:dictionary ? 40 : 160, placeholder:dictionary ? 'Ex. wah' : 'Ex. ch7al la mensualité ?', 'aria-label':dictionary ? 'Mot en darija' : 'Formulation'});
  const defaultMeaning = dictionary ? 'yes' : 'price';
  const theme = choose(defaultMeaning);
  const status = h('p', {role:'status'});
  const rows = h('div', {}, skel());
  const load = async () => {
    const data = await api('/wa/learning');
    const entries = data.rows.filter(row => (row.kind || 'phrase') === kind);
    rows.replaceChildren(...(entries.length ? entries.map(row => {
      const selected = choose(row.intent || defaultMeaning);
      const update = async (publish, button) => {
        button.disabled = true;
        try {
          await api('/wa/learning/review', {method:'POST', body:{id:row.id, intent:selected.value, publish}});
          await load();
        } catch (e) { status.textContent = e.message; }
        finally { button.disabled = false; }
      };
      const labels = {pending:'À valider', published:'Publiée', dismissed:'Écartée'};
      return h('div', {class:'row'},
        h('div', {style:'flex:1;overflow-wrap:anywhere'}, h('strong', {dir:'auto'}, row.phrase),
          h('div', {class:'muted'}, [labels[row.status], meanings[row.intent], row.count ? row.count + ' occurrence(s)' : '',
            row.author_name].filter(Boolean).join(' · '))),
        data.review && row.status !== 'dismissed' ? h('div', {class:'bar'}, selected,
          h('button', {onclick:e => update(true, e.currentTarget)}, row.status === 'published' ? 'Mettre à jour' : 'Publier'),
          h('button', {onclick:e => update(false, e.currentTarget)}, row.status === 'published' ? 'Retirer' : 'Écarter')) : '');
    }) : [h('p', {class:'muted'}, 'Aucune suggestion.')]));
  };
  const form = h('form', {class:'bar', onsubmit:async e => {
    e.preventDefault();
    if (!phrase.value.trim()) return;
    const button = e.currentTarget.querySelector('button');
    button.disabled = true;
    try {
      await api('/wa/learning', {method:'POST', body:{phrase:phrase.value.trim(), intent:theme.value, kind}});
      phrase.value = '';
      status.textContent = 'Proposition enregistrée.';
      await load();
    } catch (error) { status.textContent = error.message; }
    finally { button.disabled = false; }
  }}, phrase, theme, h('button', {type:'submit', class:'primary'}, 'Proposer'));
  show(h('div', {class:'bar'}, h('button', {onclick:() => waList()}, '← WhatsApp'), h('h2', {}, 'Améliorer le chatbot')),
    waLearningTabs(kind),
    h('p', {class:'muted'}, dictionary ? 'Proposez un mot en darija et choisissez son sens.' :
      'Proposez une formulation sans nom, numéro ni référence de dossier.'), form, status, rows);
  try { await load(); } catch (e) { status.textContent = e.message; }
}
// Onglets de « Améliorer le chatbot » ; les trois derniers sont réservés au droit « Valider l’apprentissage du robot ».
function waLearningTabs(kind) {
  const tabs = [['phrase', 'Formulations'], ['word', 'Dictionnaire']];
  if (me.can.bot_learning) tabs.push(['pairs', 'Réponses des conseillers'], ['answers', 'Réponses types'], ['stats', 'Bilan']);
  return h('div', {class:'bar'}, tabs.map(([key, label]) =>
    h('button', {class:key === kind ? 'primary' : '', 'aria-pressed':String(key === kind), onclick:() => waLearningPage(key)}, label)));
}
// Formulaire d’une réponse type : formulations du client (une par ligne) et réponse en français et en arabe (vouvoiement, sans prix).
function waAnswerForm(initial, onSaved, pair = '') {
  const phrases = h('textarea', {rows:3, maxlength:1500, 'aria-label':'Formulations du client', placeholder:'Une formulation par ligne, ex. wach kayen garantie ?'}, (initial.phrases || []).join('\n'));
  const fr = h('textarea', {rows:3, maxlength:1000, 'aria-label':'Réponse en français', placeholder:'Réponse en français (vouvoiement, sans prix)'}, initial.fr || '');
  const ar = h('textarea', {rows:3, maxlength:1000, dir:'rtl', 'aria-label':'Réponse en arabe', placeholder:'الرد بالعربية'}, initial.ar || '');
  const msg = h('p', {role:'status'});
  return h('form', {class:'card', onsubmit:async e => {
    e.preventDefault();
    const b = e.currentTarget.querySelector('button[type=submit]'); b.disabled = true;
    try {
      await api('/wa/learning/answers', {method:'POST', body:{id:initial.id || '', phrases:phrases.value.split('\n'), fr:fr.value, ar:ar.value, pair}});
      onSaved();
    } catch (error) { msg.textContent = error.message; b.disabled = false; }
  }}, h('label', {}, 'Quand le client écrit… ', phrases), h('label', {}, 'Le robot répond (français) ', fr), h('label', {}, 'Le robot répond (arabe) ', ar),
    h('div', {class:'bar'}, h('button', {type:'submit', class:'primary'}, 'Enregistrer la réponse type')), msg);
}
async function waLearningExtra(kind) {
  const body = h('div', {}, skel()), status = h('p', {role:'status'});
  const intro = {pairs:'Questions de clients auxquelles un conseiller a répondu ces 30 derniers jours, parce que le robot ne savait pas. Transformez les réponses utiles en réponse type : le robot les donnera ensuite lui-même. Retirez les noms, numéros et prix.',
    answers:'Réponses que le robot donne quand le client écrit l’une des formulations. Elles ne remplacent jamais les réponses validées (prix, dossier, stock).',
    stats:'Bilan du robot WhatsApp sur les 7 derniers jours, comparé à la semaine précédente.'}[kind];
  show(h('div', {class:'bar'}, h('button', {onclick:() => waList()}, '← WhatsApp'), h('h2', {}, 'Améliorer le chatbot')), waLearningTabs(kind),
    h('p', {class:'muted'}, intro), status, body);
  try {
    if (kind === 'pairs') {
      const data = await api('/wa/learning/pairs');
      body.replaceChildren(...(data.rows.length ? data.rows.map(row => {
        const slot = h('div');
        const arabic = /[\u0600-\u06ff]/.test(row.answer);
        return h('div', {class:'card'}, h('div', {class:'muted'}, fmt(row.at)),
          h('p', {dir:'auto'}, h('strong', {}, 'Client : '), row.question), h('p', {dir:'auto'}, h('strong', {}, 'Conseiller : '), row.answer),
          h('div', {class:'bar'},
            h('button', {class:'primary', onclick:() => slot.replaceChildren(waAnswerForm({phrases:[row.question.toLowerCase().split(' / ').pop()], fr:arabic ? '' : row.answer, ar:arabic ? row.answer : ''},
              () => waLearningPage('pairs'), row.hash))}, 'Créer une réponse type'),
            h('button', {onclick:async e => { e.currentTarget.disabled = true; await api('/wa/learning/pairs/dismiss', {method:'POST', body:{hash:row.hash}}); waLearningPage('pairs'); }}, 'Écarter')), slot);
      }) : [h('p', {class:'muted'}, 'Aucune nouvelle réponse de conseiller à examiner.')]));
    } else if (kind === 'answers') {
      const data = await api('/wa/learning');
      const add = h('div');
      body.replaceChildren(h('button', {class:'primary', onclick:() => add.replaceChildren(waAnswerForm({}, () => waLearningPage('answers')))}, '＋ Nouvelle réponse type'), add,
        ...(data.answers.length ? data.answers.map(a => {
          const slot = h('div');
          return h('div', {class:'card'}, h('p', {}, h('strong', {}, 'Quand le client écrit : '), a.phrases.join(' · ')),
            a.fr ? h('p', {}, a.fr) : '', a.ar ? h('p', {dir:'rtl'}, a.ar) : '',
            h('div', {class:'bar'}, h('button', {onclick:() => slot.replaceChildren(waAnswerForm(a, () => waLearningPage('answers')))}, 'Modifier'),
              h('button', {onclick:async e => { if (!confirm('Supprimer cette réponse type ?')) return; e.currentTarget.disabled = true;
                await api('/wa/learning/answers/delete', {method:'POST', body:{id:a.id}}); waLearningPage('answers'); }}, 'Supprimer')), slot);
        }) : [h('p', {class:'muted'}, 'Aucune réponse type pour l’instant.')]));
    } else {
      const s = await api('/wa/learning/stats');
      const collection = s.collection === null ? 'Collecte selon le réglage du relais' :
        (s.collection ? 'Collecte activée' : 'Collecte désactivée');
      const changeCollection = async (enabled, button) => {
        button.disabled = true;
        try {
          await api('/wa/learning/collection', {method:'POST', body:{enabled}});
          waLearningPage('stats');
        } catch (e) { status.textContent = e.message; button.disabled = false; }
      };
      const unresolved = u => {
        const theme = h('select', {'aria-label':'Thème de la formulation'}, h('option', {value:''}, 'Choisir un thème'),
          Object.entries(waLearningThemes).map(([key, label]) => h('option', {value:key}, label)));
        const review = async (publish, button) => {
          if (publish && !theme.value) { theme.focus(); return; }
          button.disabled = true;
          try {
            await api('/wa/learning/review', {method:'POST', body:{id:u.id, intent:theme.value, publish}});
            waLearningPage('stats');
          } catch (e) { status.textContent = e.message; button.disabled = false; }
        };
        return h('li', {}, h('p', {dir:'auto'}, u.phrase + ' · ' + u.count + ' occurrence(s)'),
          h('div', {class:'bar'}, theme, h('button', {onclick:e => review(true, e.currentTarget)}, 'Publier'),
            h('button', {onclick:e => review(false, e.currentTarget)}, 'Écarter')));
      };
      const line = (label, k, unit = '') => h('tr', {}, h('th', {scope:'row'}, label), h('td', {class:'crm-num'}, s.current[k] + unit), h('td', {class:'crm-num'}, s.previous[k] + unit));
      body.replaceChildren(h('div', {class:'crm-table-wrap'}, h('table', {class:'t'},
        h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {scope:'col'}, '7 derniers jours'), h('th', {scope:'col'}, 'Semaine précédente'))),
        h('tbody', {}, line('Conversations', 'conversations'), line('Messages des clients', 'questions'), line('Réponses du robot', 'bot'),
          line('Passages au conseiller par le robot', 'handoffs'), line('Part des réponses du robot qui passent la main', 'handoff_rate', ' %'), line('Messages des conseillers', 'agents')))),
        h('h3', {}, 'Formulations non comprises les plus fréquentes'),
        h('div', {class:'bar'}, h('span', {class:'muted'}, collection),
          s.collection !== true ? h('button', {onclick:e => changeCollection(true, e.currentTarget)}, 'Activer la collecte') : '',
          s.collection !== false ? h('button', {onclick:e => changeCollection(false, e.currentTarget)}, 'Désactiver la collecte') : ''),
        s.unresolved.length ? h('ol', {}, s.unresolved.map(unresolved)) :
          h('p', {class:'muted'}, 'Aucune pour l’instant. Elles s’ajoutent au fil des conversations et se valident dans l’onglet Formulations.'));
    }
  } catch (e) { status.textContent = e.message; body.replaceChildren(); }
}
async function waList(off = 0, keep) {
  const boxes = me.can.all ? [['queue', 'File d’attente'], ['open', 'Ouvertes'], ['all', 'Toutes'], ['resolved', 'Lues']] : [['mine', 'Mes conversations'], ['resolved', 'Lues']];
  if (!waBoxSel || !boxes.some(b => b[0] === waBoxSel)) waBoxSel = boxes[0][0];
  const st = keep || {q:'', user:''};
  const q = h('input', {type:'search', placeholder:'Rechercher (nom, numéro, message)…', value: st.q});
  const u = me.can.all ? h('select', {}, h('option', {value:''}, 'Tous commerciaux'), me.commerciaux.map(x => h('option', {value:x.uid, selected: st.user === x.uid}, x.name))) : null;
  const box = h('div', {}, skel());
  const tabs = h('div', {class:'bar'}, boxes.map(([k, l]) => h('button', {class: waBoxSel === k ? 'primary' : '', onclick: () => { waBoxSel = k; waList(0, {q:q.value, user: u ? u.value : ''}); }}, l)));
  const load = async () => {
    try {
      const p = new URLSearchParams({box: waBoxSel, q: q.value.trim(), user: u ? u.value : '', offset: off});
      const r = await api('/wa?' + p);
      if (!r.rows.length) { box.replaceChildren(h('p', {class:'muted'}, waBoxSel === 'queue' ? 'Aucune conversation en attente d’attribution.' : 'Aucune conversation.')); return; }
      box.replaceChildren(...r.rows.map(c => h('div', {class:'row' + (c.unread ? ' wa-unread' : ''), onclick: () => waConv(c.id, () => waList(off, {q:q.value, user: u ? u.value : ''}))},
        h('div', {style:'min-width:0;flex:1'},
          h('strong', {}, c.prospect_name || c.name || c.phone || c.wa_id), ' ', h('span', {class:'muted'}, waWho(c)),
          c.prospect_id ? '' : h('span', {class:'badge', style:'margin-left:6px;background:#e9a100;color:#000'}, 'Inconnu'),
          h('div', {class:'muted wa-prev'}, c.preview || ''),
          h('div', {class:'muted'}, c.owner_name ? '👤 ' + c.owner_name : '👥 File d’attente', ' · ', waWin(c))),
        h('div', {style:'text-align:right;flex:none'}, h('div', {class:'muted'}, fmt(c.last_msg_at)), c.unread ? h('span', {class:'ovd'}, String(c.unread)) : '',
          c.status === 'resolu' ? h('div', {class:'muted'}, '✔ Lue') : ''))),
        r.total > off + r.limit ? h('button', {onclick: () => waList(off + r.limit, {q:q.value, user: u ? u.value : ''})}, 'Suivantes →') : '',
        off > 0 ? h('button', {onclick: () => waList(Math.max(0, off - r.limit), {q:q.value, user: u ? u.value : ''})}, '← Précédentes') : '',
        h('div', {class:'muted'}, r.total + ' conversation(s)'));
    } catch (e) { box.replaceChildren(h('p', {class:'err'}, e.message)); }
  };
  let t; q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { off = 0; load(); }, 350); });
  if (u) u.addEventListener('change', () => { off = 0; load(); });
  show(h('div', {class:'bar'}, h('h2', {}, '💬 WhatsApp'),
    !whatsappOnly && ['commercial','superviseur','admin'].includes(me.role) ? h('button', {onclick:() => waLearningPage()}, 'Améliorer le chatbot') : ''), tabs, h('div', {class:'bar'}, q, u || ''), box);
  load(); paintWa();
  const myView = ++waView;
  const iv = setInterval(() => { if (waView !== myView || !document.body.contains(box)) return clearInterval(iv); load(); }, 20000);
}
function waMedia(m) {
  if (!m.file) return '';
  const url = waUrl(m.id), mime = m.mime || '';
  if (m.type === 'image' || m.type === 'sticker' || mime.startsWith('image/')) return h('a', {href:url, target:'_blank', rel:'noopener'}, h('img', {src:url, class:'wa-img', loading:'lazy', alt: m.file_name || 'photo'}));
  if (m.type === 'audio' || mime.startsWith('audio/')) return h('audio', {controls:true, preload:'none', src:url, style:'width:100%'});
  if (m.type === 'video' || mime.startsWith('video/')) return h('video', {controls:true, preload:'none', src:url, style:'max-width:100%'});
  return h('a', {href:url, target:'_blank', rel:'noopener', class:'wa-doc'}, '📄 ' + (m.file_name || 'Document'));
}
function waVoiceRecorder(send, refresh) {
  const supported=window.MediaRecorder && navigator.mediaDevices?.getUserMedia;
  const box=h('div',{class:'wa-voice'}), feedback=h('p',{class:'muted',role:'status'});
  const preview=h('div',{class:'bar',hidden:true});
  let recorder,stream,timer,url,blob,observer;
  const stopTracks=()=>{stream?.getTracks().forEach(track=>track.stop());stream=null;};
  const clear=()=>{
    clearTimeout(timer);stopTracks();recorder=null;
    if(url) URL.revokeObjectURL(url);
    url=null;blob=null;preview.replaceChildren();preview.hidden=true;micro.hidden=false;
    observer?.disconnect();observer=null;
  };
  const micro=h('button',{type:'button',disabled:!supported,title:supported?'':'Microphone indisponible dans ce navigateur',onclick:async()=>{
    micro.disabled=true;feedback.textContent='Autorisez l’accès au microphone.';
    try{
      stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(!box.isConnected){stopTracks();return;}
      const mime=['audio/ogg;codecs=opus','audio/webm;codecs=opus','audio/mp4'].find(type=>window.MediaRecorder.isTypeSupported(type));
      recorder=new window.MediaRecorder(stream,mime?{mimeType:mime}:undefined);
      const active=recorder, chunks=[];
      active.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      active.onerror=()=>{if(recorder!==active)return;clear();feedback.textContent='L’enregistrement a échoué.';};
      active.onstop=()=>{
        if(recorder!==active)return;
        clearTimeout(timer);stopTracks();
        if(!box.isConnected || !observer)return;
        blob=new Blob(chunks,{type:active.mimeType});
        if(!blob.size || blob.size>16*1024*1024){
          clear();feedback.textContent='Le vocal est vide ou dépasse 16 Mo.';return;
        }
        url=URL.createObjectURL(blob);
        const audio=h('audio',{controls:true,src:url,'aria-label':'Réécouter le vocal'});
        const cancel=h('button',{type:'button',onclick:()=>{clear();feedback.textContent='Vocal annulé.';}},'Annuler');
        const upload=h('button',{type:'button',class:'primary',onclick:async()=>{
          upload.disabled=true;cancel.disabled=true;feedback.textContent='Envoi du vocal…';
          const form=new FormData();
          const type=blob.type.split(';')[0];
          const extension=type==='audio/ogg'?'ogg':type==='audio/mp4'?'m4a':'webm';
          form.append('voice',blob,'vocal.'+extension);
          try{await send(form);}
          catch(error){feedback.textContent=error.message;upload.disabled=false;cancel.disabled=false;return;}
          clear();feedback.textContent='Vocal envoyé.';
          try{await refresh();}catch(error){feedback.textContent='Vocal envoyé. Rechargez la conversation pour l’afficher.';}
        }},'Envoyer le vocal');
        preview.replaceChildren(audio,cancel,upload);feedback.textContent='Réécoutez le vocal avant de l’envoyer.';
      };
      observer=new MutationObserver(()=>{
        if(box.isConnected)return;
        if(active.state!=='inactive')active.stop();
        clear();
      });
      observer.observe(document.body,{childList:true,subtree:true});
      const stop=()=>{if(active.state==='recording')active.stop();};
      active.start();
      micro.hidden=true;preview.hidden=false;
      preview.replaceChildren(h('button',{type:'button',onclick:stop},'Arrêter'),h('button',{type:'button',onclick:()=>{
        stop();clear();feedback.textContent='Vocal annulé.';
      }},'Annuler'));
      timer=setTimeout(stop,120000);
      feedback.textContent='Enregistrement en cours · 2 min maximum.';
    }catch(error){
      clear();
      feedback.textContent=error.name==='NotAllowedError'?'Accès au microphone refusé.':'Impossible de démarrer le microphone.';
    }finally{micro.disabled=false;}
  }},'🎙 Micro');
  box.append(micro,preview,feedback);
  return box;
}
async function waConv(id, back) {
  let d;
  try { d = await api('/wa/' + id); } catch (e) { return show(h('p', {class:'err'}, e.message)); }
  const myView = ++waView;
  const thread = h('div', {class:'wa-thread'});
  const head = h('div');
  const handoff = h('section', {class:'card', hidden:true, 'aria-label':'Demande à reprendre'});
  const paint = dd => {
    const c = dd.conv; d = dd;
    head.replaceChildren(
      h('h2', {style:'margin:6px 0'}, c.prospect_name || c.name || c.phone || c.wa_id, ' ', h('span', {class:'muted'}, waWho(c))),
      c.name && c.prospect_name && c.name !== c.prospect_name ? h('div', {class:'muted'}, 'Nom WhatsApp : ' + c.name) : '',
      h('div', {class:'muted'}, c.owner_name ? '👤 ' + c.owner_name : '👥 File d’attente', ' · ', waWin(c), c.status === 'resolu' ? ' · ✔ Lue' : ''),
      c.prospect_id && !whatsappOnly ? h('button', {onclick: () => detail(c.prospect_id)}, '📇 Ouvrir la fiche' + (c.prospect_status ? ' (' + (ST[c.prospect_status] || c.prospect_status) + ')' : '')) : '');
    const summary = dd.handoff;
    handoff.hidden = !summary;
    if (summary) {
      handoff.replaceChildren(h('h3', {}, 'Demande à reprendre'),
        summary.model ? h('p', {}, 'Modèle mentionné · ', h('strong', {dir:'auto'}, summary.model)) : '',
        summary.pending.length ? h('div', {}, h('strong', {}, 'Messages du client'),
          h('ul', {}, summary.pending.map(text => h('li', {dir:'auto'}, text)))) : '',
        summary.answers.length ? h('details', {}, h('summary', {}, 'Réponses déjà envoyées par le robot'),
          h('ul', {}, summary.answers.map(text => h('li', {dir:'auto'}, text)))) : '',
        h('details', {}, h('summary', {}, 'Dernier message du robot lors du transfert'), h('p', {dir:'auto'}, summary.handoff)));
    }
    const atBottom = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 60;
    thread.replaceChildren(...dd.messages.map(m => h('div', {class:'wa-b ' + (m.dir === 'out' ? 'out' : 'in')},
      waMedia(m), m.body ? h('div', {class:'wa-t'}, m.body) : '',
      h('div', {class:'wa-meta'}, (m.dir === 'out' && m.user_name ? m.user_name + ' · ' : '') + fmt(m.at), h('span', {class: m.status === 'read' ? 'wa-read' : m.status === 'failed' ? 'wa-ko' : ''}, waTicks(m))))));
    if (atBottom || !thread.dataset.done) { thread.scrollTop = thread.scrollHeight; thread.dataset.done = 1; }
  };
  paint(d);
  const c0 = d.conv;
  // ---- réponse ----
  const txt = h('textarea', {rows:3, placeholder:'Votre réponse…'});
  const file = h('input', {type:'file', accept:'application/pdf,image/jpeg,image/png,image/webp,image/gif,audio/*,.mp3,.m4a,.ogg,.opus,.aac,.amr,.wav'});
  const msg = h('div', {class:'err'});
  const sendBtn = h('button', {class:'primary', onclick: async () => {
    msg.className = 'err'; msg.textContent = '';
    if (!txt.value.trim() && !file.files.length) { msg.textContent = 'Écrivez un message ou joignez un fichier.'; return; }
    const fd = new FormData(); fd.append('text', txt.value.trim()); if (file.files.length) fd.append('file', file.files[0]);
    sendBtn.disabled = true; sendBtn.textContent = 'Envoi…';
    try { await api('/wa/' + id + '/send', {method:'POST', body: fd}); txt.value = ''; file.value = ''; paint(await api('/wa/' + id)); }
    catch (e) { msg.textContent = e.message; }
    sendBtn.disabled = false; sendBtn.textContent = 'Envoyer';
  }}, 'Envoyer');
  txt.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) sendBtn.click(); });
  const reply = !d.can.reply ? h('p', {class:'muted'}, 'Consultation seule.')
    : (me.role === 'commercial' && c0.owner !== me.uid) ? h('p', {class:'muted'}, 'Conversation d’un autre commercial.')
    : c0.window_open ? h('div', {class:'card'}, txt, h('div', {class:'bar', style:'margin-top:6px;align-items:center'}, file, sendBtn), h('div', {class:'muted'}, 'Ctrl+Entrée pour envoyer · Pièces jointes PDF ou photo · 50 Mo max.'),
      waVoiceRecorder(body=>api('/wa/'+id+'/send',{method:'POST',body}),async()=>paint(await api('/wa/'+id))),msg)
    : h('div', {class:'card'}, h('p', {}, 'Le client n’a pas écrit depuis plus de 24 h : réponse libre impossible, mais vous pouvez envoyer un modèle approuvé.'),
        waComposer({windowOpen:false, clientName: c0.prospect_name || c0.name || '', send: body => api('/wa/' + id + '/send', {method:'POST', body}), done: async () => { paint(await api('/wa/' + id)); }}),
        c0.phone && !whatsappOnly ? h('a', {class:'big', href:'tel:' + c0.phone}, '📞 Appeler ' + c0.phone) : '');
  // ---- actions superviseur ----
  const amsg = h('span', {class:'muted'});
  const actions = h('div', {class:'bar', style:'align-items:center'});
  if (d.can.assign) {
    const asg = h('select', {}, h('option', {value:''}, '— File d’attente —'), me.commerciaux.map(u => h('option', {value:u.uid, selected: c0.owner === u.uid}, u.name)));
    asg.addEventListener('change', async () => { amsg.textContent = '…'; try { await api('/wa/' + id + '/assign', {method:'POST', body:{uid: asg.value}}); amsg.textContent = 'Attribuée.'; paint(await api('/wa/' + id)); paintWa(); } catch (e) { amsg.textContent = e.message; } });
    actions.append(h('label', {}, 'Attribuer à ', asg));
    if (!c0.prospect_id && !whatsappOnly) {
      const nmIn = h('input', {type:'text', value: c0.name || '', placeholder:'Nom du client'});
      const cat = h('select', {}, h('option', {value:''}, 'Catégorie —'), (me.options.c2 || []).map(x => h('option', {value:x}, x)));
      actions.append(h('details', {class:'card', style:'width:100%'}, h('summary', {style:'cursor:pointer'}, '➕ Créer la fiche prospect de ce numéro'),
        h('div', {class:'bar', style:'margin-top:6px'}, nmIn, cat,
          h('button', {class:'primary', onclick: async () => {
            amsg.textContent = '…';
            try { const r = await api('/wa/' + id + '/prospect', {method:'POST', body:{name: nmIn.value.trim(), c2: cat.value, uid: asg.value}}); amsg.textContent = r.existing ? 'Fiche existante rattachée.' : 'Fiche créée.'; waConv(id, back); }
            catch (e) { amsg.textContent = e.message; }
          }}, 'Créer la fiche')), h('div', {class:'muted'}, 'La fiche est attribuée au commercial choisi ci-dessus (ou reste non assignée).')));
    }
  }
  if (d.can.reply) actions.append(h('button', {onclick: async () => { try { await api('/wa/' + id + '/resolve', {method:'POST'}); waConv(id, back); } catch (e) { amsg.textContent = e.message; } }}, c0.status === 'resolu' ? '↺ Marquer non lu' : '✔ Marquer lu'));
  actions.append(amsg);
  show(h('button', {onclick: () => (back || (() => { tab = 'wa'; waList(); }))()}, '← Retour'), head, actions, handoff, thread, reply);
  paintWa();
  const iv = setInterval(async () => {
    if (waView !== myView || !document.body.contains(thread)) return clearInterval(iv);
    try { paint(await api('/wa/' + id)); } catch (e) {}
  }, 10000);
}
/** Bloc WhatsApp de la fiche prospect */
const waCanSend = () => ['admin', 'superviseur', 'commercial'].includes(me.role);
const waCanContact = p => waCanSend() && (me.role!=='commercial' || p.assigned_to===me.uid) && !!waOf(p);
async function openCrmWhatsApp(p, back=()=>detail(p.id)){
  if(!canLeave(()=>openCrmWhatsApp(p,back)))return;
  const page=root.querySelector('.crm-page');
  try{
    const {conv}=await api('/wa/prospect/'+p.id);
    if(page && !page.isConnected)return;
    if(conv)await waConv(conv.id,back);
    else waSendDialog(p.id,p,null);
  }catch(error){alert(error.message);}
}

function waOnProspect(pid, p = {}) {
  const el = h('div');
  const canSend = waCanSend() && (me.role !== 'commercial' || p.assigned_to === me.uid);
  const write = c => h('button', {class:'primary', style:'margin-top:6px', onclick: () => waSendDialog(pid, p, c)}, '✉ Envoyer un message WhatsApp');
  api('/wa/prospect/' + pid).then(r => {
    const c = r.conv;
    if (!c) { if (canSend) el.replaceChildren(h('div', {class:'card'}, h('strong', {}, '💬 WhatsApp'), h('div', {class:'muted'}, 'Aucune conversation avec ce client. Le premier message utilise un modèle approuvé par WhatsApp.'), write(null))); return; }
    el.replaceChildren(h('div', {class:'card'}, h('strong', {}, '💬 Conversation WhatsApp'), c.unread ? h('span', {class:'ovd'}, String(c.unread)) : '',
      h('div', {class:'muted wa-prev'}, fmt(c.last_msg_at) + ' — ' + (c.preview || '')), h('div', {class:'muted'}, waWin(c)),
      h('div', {class:'bar'}, h('button', {style:'margin-top:6px', onclick: () => waConv(c.id, () => detail(pid))}, 'Ouvrir la conversation'), canSend ? write(c) : '')));
  }).catch(() => {});
  return el;
}
/** Fenêtre d'envoi depuis la fiche : message libre si le client a écrit depuis moins de 24 h, sinon modèle approuvé. */
function waSendDialog(pid, p, c, initialText = '') {
  const close = () => overlay.remove();
  const composer = waComposer({initialText, windowOpen: !!(c && c.window_open), clientName: [p.firstname, p.lastname].filter(Boolean).join(' ') || p.lastname || '',
    send: body => api('/wa/prospect/' + pid + '/send', {method:'POST', body}),
    done: r => { close(); waConv(r.conv || c.id, () => detail(pid)); }});
  const overlay = h('div', {class:'crm-dialog-bg'}, h('section', {class:'crm-dialog', role:'dialog', 'aria-modal':'true', 'aria-label':'Envoyer un message WhatsApp'},
    h('div', {class:'bar'}, h('h2', {}, '💬 WhatsApp · ' + (p.phone || '')), h('button', {'aria-label':'Fermer', onclick: close}, '×')), composer));
  root.append(overlay);
  overlay.querySelector('textarea, select')?.focus();
}
/** Composeur : texte libre (fenêtre de 24 h ouverte) ou modèle approuvé avec ses variables. */
function waComposer({initialText = '', windowOpen, clientName, send, done}) {
  const msg = h('div', {class:'err', role:'status'}), box = h('div', {class:'wa-composer'});
  const run = async (button, body) => {
    msg.className = 'err'; msg.textContent = ''; button.disabled = true;
    try { const r = await send(body); done(r || {}); } catch (e) { msg.textContent = e.message; } finally { button.disabled = false; }
  };
  const tplPart = () => {
    const part = h('div'), sel = h('select', {'aria-label':'Modèle WhatsApp'}, h('option', {value:''}, 'Chargement des modèles…')), fields = h('div'), preview = h('div', {class:'wa-b out wa-tpl-preview'});
    let list = [];
    const fill = (txt, part, vals) => (txt || '').replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (m, k) => (vals[part][k] || '').trim() || m);
    const values = () => { const v = {header:{}, body:{}}; fields.querySelectorAll('input[data-part]').forEach(i => { v[i.dataset.part][i.dataset.k] = i.value; }); return v; };
    const paint = () => { const t = list[sel.value]; if (!t) { preview.replaceChildren(); return; } const v = values();
      preview.replaceChildren(t.header ? h('strong', {}, fill(t.header, 'header', v)) : '', h('div', {class:'wa-t'}, fill(t.body, 'body', v)), t.footer ? h('div', {class:'muted'}, t.footer) : '', ...(t.buttons || []).map(b => h('div', {class:'muted'}, '▸ ' + b))); };
    const pick = () => {
      const t = list[sel.value]; fields.replaceChildren();
      if (t) for (const [partName, names] of [['header', t.header_params], ['body', t.body_params]]) names.forEach((k, i) => {
        const guess = partName === 'body' && i === 0 && /^(1|nom|name|prenom|client|first_?name)$/i.test(k) ? clientName : '';
        const input = h('input', {type:'text', maxlength:1000, value:guess, 'data-part':partName, 'data-k':k, 'aria-label':'Variable ' + k});
        input.addEventListener('input', paint);
        fields.append(h('label', {}, (partName === 'header' ? 'En-tête · ' : '') + 'Variable {{' + k + '}}', input));
      });
      paint();
    };
    sel.addEventListener('change', pick);
    const button = h('button', {class:'primary', onclick: () => {
      const t = list[sel.value]; if (!t) { msg.textContent = 'Choisissez un modèle.'; return; }
      const v = values(); const empty = Object.entries(v).flatMap(([pp, o]) => Object.entries(o).filter(([, x]) => !x.trim()).map(([k]) => k));
      if (empty.length) { msg.textContent = 'Remplissez la variable {{' + empty[0] + '}}.'; return; }
      run(button, {template:t.name, language:t.language, values:v});
    }}, 'Envoyer le modèle');
    api('/wa/templates').then(r => {
      list = r.templates || [];
      sel.replaceChildren(h('option', {value:''}, list.length ? '— Choisir un modèle approuvé —' : 'Aucun modèle approuvé sur le compte WhatsApp'),
        ...list.map((t, i) => h('option', {value:String(i), disabled: !!t.unsupported}, t.name + ' · ' + t.language + (t.unsupported ? ' (non pris en charge : ' + t.unsupported + ')' : ''))));
    }).catch(e => { sel.replaceChildren(h('option', {value:''}, 'Modèles indisponibles')); msg.textContent = e.message; });
    part.append(h('p', {class:'muted'}, 'Hors fenêtre de 24 h, WhatsApp n’accepte qu’un modèle approuvé dans le gestionnaire WhatsApp de Meta.'), sel, fields, preview, h('div', {class:'bar'}, button));
    return part;
  };
  if (windowOpen) {
    const txt = h('textarea', {rows:4, maxlength:4000, placeholder:'Votre message…', 'aria-label':'Message WhatsApp'});
    txt.value = initialText;
    const button = h('button', {class:'primary', onclick: () => { if (!txt.value.trim()) { msg.textContent = 'Écrivez un message.'; return; } run(button, {text: txt.value.trim()}); }}, 'Envoyer');
    txt.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) button.click(); });
    const more = h('details', {}, h('summary', {}, 'Utiliser plutôt un modèle'));
    more.addEventListener('toggle', () => { if (more.open && more.childElementCount === 1) more.append(tplPart()); }, {once:false});
    const quick = ((me.prefs || {}).wa_quick || []).map(q => h('button', {type:'button', class:'crm-chip', title:q, onclick: () => { const t = q.replace(/\{nom\}/g, clientName || ''); txt.value = txt.value.trim() ? txt.value.trimEnd() + '\n' + t : t; txt.focus(); }}, q.length > 40 ? q.slice(0, 40) + '…' : q));
    box.append(h('p', {class:'muted'}, 'Le client a écrit depuis moins de 24 h : message libre possible.'), quick.length ? h('div', {class:'crm-chips', 'aria-label':'Réponses rapides'}, quick) : '', txt, h('div', {class:'bar'}, button), more);
  } else box.append(tplPart());
  box.append(msg);
  return box;
}

function callDone() { callBusy = {pid:null, until:0}; setTimeout(checkReminders, 1500); }
/** Vrai tant que le commercial traite un appel ou une fiche : les rappels attendent la fin (contrôle toutes les 30 s). */
function busyWithCall() {
  if (callBusy.pid && Date.now() < callBusy.until && root.querySelector('.cols[data-pid="' + callBusy.pid + '"]')) return true;
  // Une fiche client est ouverte : le commercial la traite, les rappels attendent qu'il la quitte.
  if (root.querySelector('.cols[data-pid]')) return true;
  if ([...dirtyChecks.values()].some(v => v.check()) || root.querySelector('.crm-new-client')) return true;
  for (const p of yeastarPopups.values()) if (p.box.isConnected && p.state.textContent !== pbxState('BYE')) return true;
  return !!document.querySelector('dialog[open], .crm-dialog-bg, .sim-bg, .ccp-bg');
}
const REMINDER_POPUP_OFF = true;
async function checkReminders() {
  // Fenêtre « Rappel client » désactivée (jugée dérangeante) : les rappels restent dans « À rappeler » et l'Agenda.
  if (REMINDER_POPUP_OFF) return;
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
      h('h3', {}, '⏰ Rappel client'),
      h('p', {}, h('strong', {}, nm(due)), ' — ' + due.phone),
      h('p', {class:'muted'}, 'Prévu : ' + fmt(Number(due.callback_at)) + (due.last_note ? ' — ' + due.last_note : '')),
      h('button',{type:'button',onclick:()=>{close(30);openCrmWhatsApp(due);}},'💬 WhatsApp'),
      h('a', {href:'tel:' + due.phone, onclick: () => close(30), style:'display:block;text-align:center;padding:14px;font-size:18px;border-radius:10px;margin:10px 0;background:var(--color-primary-element);color:var(--color-primary-element-text);text-decoration:none'}, '📞 Appeler'),
      h('button', {onclick: () => { close(30); detail(due.id); }}, 'Ouvrir la fiche'),
      h('button', {onclick: () => close(10)}, 'Plus tard (10 min)')));
    document.body.append(box);
    if (window.Notification && Notification.permission === 'granted') new Notification('Rappel client', {body: nm(due) + ' — ' + due.phone});
  } catch (e) {}
}

/* ---- Discussion interne (popup) : tout le monde peut écrire à tout le monde, avec pièces jointes.
   S'appuie sur Nextcloud Talk : les messages se retrouvent aussi dans l'application Talk (ordinateur, téléphone). ---- */
const talkBase = () => (window.OC && OC.webroot) || '';
async function talk(path, opt = {}) {
  const o = {method: opt.method || 'GET', headers: {requesttoken: tok(), 'OCS-APIRequest': 'true', Accept: 'application/json'}, signal: opt.signal};
  if (opt.body) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(opt.body); }
  let r;
  try { r = await fetch(talkBase() + '/ocs/v2.php/' + path + (path.includes('?') ? '&' : '?') + 'format=json', o); }
  catch (e) { if (e.name === 'AbortError') throw e; throw new Error('Connexion indisponible'); }
  if (r.status === 304) return {status: 304, data: [], headers: r.headers};
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.ocs?.data?.error ? 'Discussion : ' + j.ocs.data.error : 'Discussion indisponible (' + r.status + ')');
  return {status: r.status, data: j?.ocs?.data, headers: r.headers};
}
const chatInitials = n => (String(n || '?').match(/[\p{L}\p{N}]+/gu) || ['?']).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const chatTime = t => { if (!t) return ''; const d = new Date(t * 1000), now = new Date();
  return d.toDateString() === now.toDateString() ? d.toLocaleTimeString('fr-FR', {hour:'2-digit', minute:'2-digit'}) : d.toLocaleDateString('fr-FR', {day:'2-digit', month:'2-digit'}) + ' ' + d.toLocaleTimeString('fr-FR', {hour:'2-digit', minute:'2-digit'}); };
const chatSize = n => n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' Mo' : Math.max(1, Math.round(n / 1024)) + ' Ko';
/** Texte d'un message Talk : « {file} », « {mention-user1} »… remplacés par leur libellé, sans jamais interpréter de HTML. */
function chatText(m) {
  const p = m.messageParameters || {};
  return String(m.message || '').replace(/\{([a-z0-9_-]+)\}/gi, (all, k) => p[k] ? (p[k].type === 'user' || p[k].type === 'guest' || p[k].type === 'call' ? '@' : '') + (p[k].name || '') : all);
}
const CHAT_ROOM_TYPES = [1, 2, 3, 5];
let chatState = null;

function crmChat() {
  if (chatState || !me || me.role === 'none') return;
  const st = chatState = {rooms: [], people: null, open: false, room: null, last: 0, seen: new Map(), first: true, poll: null, view: 'list'};
  const badge = h('span', {class:'crm-chat-badge', hidden:true});
  const fab = h('button', {type:'button', class:'crm-chat-fab', 'aria-label':'Discussions', title:'Discussions', onclick: () => toggle()}, h('span', {'aria-hidden':'true'}, '💬'), badge);
  const panel = h('section', {class:'crm-chat-panel', role:'dialog', 'aria-label':'Discussions', hidden:true});
  const toasts = h('div', {class:'crm-chat-toasts', 'aria-live':'polite'});
  document.body.append(h('div', {id:'callcrm-chat', class:'crm-chat'}, toasts, panel, fab));
  panel.addEventListener('keydown', e => { if (e.key === 'Escape') toggle(false); });

  const toggle = (open = !st.open) => { st.open = open; panel.hidden = !open; fab.classList.toggle('on', open); if (open) { if (st.view === 'list') showList(); } else stopPoll(); };
  const stopPoll = () => { if (st.poll) { st.poll.abort(); st.poll = null; } };
  const paintBadge = () => { const n = st.rooms.reduce((t, r) => t + (r.unreadMessages || 0), 0); badge.hidden = !n; badge.textContent = n > 99 ? '99+' : String(n); fab.setAttribute('aria-label', n ? 'Discussions, ' + n + ' message(s) non lu(s)' : 'Discussions'); };

  async function refreshRooms() {
    try {
      const r = await talk('apps/spreed/api/v4/room');
      st.rooms = (r.data || []).filter(x => CHAT_ROOM_TYPES.includes(x.type)).sort((a, b) => (b.lastActivity || 0) - (a.lastActivity || 0));
      for (const room of st.rooms) {
        const lm = room.lastMessage || {}, id = Number(lm.id || 0), before = st.seen.get(room.token);
        if (!st.first && before !== undefined && id > before && room.unreadMessages > 0 && lm.actorId !== me.uid && !st.open) toast(room, lm);
        st.seen.set(room.token, id);
      }
      st.first = false; paintBadge();
      if (st.open && st.view === 'list') paintList();
    } catch (e) {}
  }
  function toast(room, lm) {
    const t = h('button', {type:'button', class:'crm-chat-toast', onclick: () => { t.remove(); toggle(true); openRoom(room); }},
      h('span', {class:'crm-avatar', 'aria-hidden':'true'}, chatInitials(room.displayName)),
      h('span', {}, h('strong', {}, room.displayName), h('small', {}, (room.type === 1 ? '' : (lm.actorDisplayName || '') + ' : ') + chatText(lm).slice(0, 120))));
    toasts.append(t); while (toasts.children.length > 3) toasts.firstChild.remove();
    setTimeout(() => t.remove(), 12000);
  }

  // ---- Liste des conversations et des collègues ----
  const search = h('input', {type:'search', placeholder:'Rechercher une personne ou une discussion…', 'aria-label':'Rechercher', autocomplete:'off'});
  const listBox = h('div', {class:'crm-chat-list'});
  search.addEventListener('input', () => paintList());
  async function showList() {
    stopPoll(); st.view = 'list'; st.room = null;
    panel.replaceChildren(h('header', {class:'crm-chat-head'}, h('strong', {}, 'Discussions'),
      h('span', {class:'bar'}, h('button', {type:'button', class:'crm-chat-icon', title:'Nouveau groupe', 'aria-label':'Nouveau groupe', onclick: groupForm}, '👥'),
        h('button', {type:'button', class:'crm-chat-icon', 'aria-label':'Fermer', onclick: () => toggle(false)}, '×'))), search, listBox);
    paintList(); search.focus();
    if (!st.people) { try { st.people = await api('/chat/people'); paintList(); } catch (e) { st.people = []; } }
    refreshRooms();
  }
  function paintList() {
    const q = search.value.trim().toLocaleLowerCase('fr');
    const match = s => !q || String(s || '').toLocaleLowerCase('fr').normalize('NFD').replace(/\p{M}/gu, '').includes(q.normalize('NFD').replace(/\p{M}/gu, ''));
    const rooms = st.rooms.filter(r => match(r.displayName));
    const inRoom = new Set(st.rooms.filter(r => r.type === 1).map(r => r.name));
    const people = (st.people || []).filter(p => !inRoom.has(p.uid) && match(p.name));
    const row = (name, sub, unread, onclick, time) => h('button', {type:'button', class:'crm-chat-row' + (unread ? ' unread' : ''), onclick},
      h('span', {class:'crm-avatar', 'aria-hidden':'true'}, chatInitials(name)),
      h('span', {class:'crm-chat-row-main'}, h('span', {class:'bar'}, h('strong', {}, name), time ? h('small', {}, time) : ''), h('small', {class:'muted'}, sub)),
      unread ? h('span', {class:'crm-chat-badge'}, String(unread)) : '');
    listBox.replaceChildren(
      ...(rooms.length ? [h('h4', {}, 'Conversations')] : []),
      ...rooms.map(r => row(r.displayName, r.lastMessage ? ((r.type !== 1 && r.lastMessage.actorDisplayName ? r.lastMessage.actorDisplayName + ' : ' : '') + chatText(r.lastMessage)).slice(0, 80) : 'Aucun message', r.unreadMessages, () => openRoom(r), chatTime(r.lastActivity))),
      ...(people.length ? [h('h4', {}, 'Écrire à un collègue')] : []),
      ...people.map(p => row(p.name, p.role, 0, () => startWith(p))),
      !rooms.length && !people.length ? h('p', {class:'muted crm-chat-empty'}, st.people ? 'Personne ne correspond à cette recherche.' : 'Chargement…') : '');
  }
  async function startWith(p) {
    try { const r = await talk('apps/spreed/api/v4/room', {method:'POST', body:{roomType:1, invite:p.uid}}); await refreshRooms(); openRoom(r.data); }
    catch (e) { listBox.prepend(h('p', {class:'err'}, e.message)); }
  }
  function groupForm() {
    stopPoll(); st.view = 'group';
    const name = h('input', {maxlength:60, placeholder:'Nom du groupe…', 'aria-label':'Nom du groupe', autocomplete:'off'}), msg = h('p', {class:'muted', role:'status'});
    const boxes = (st.people || []).map(p => ({p, cb: h('input', {type:'checkbox'})}));
    panel.replaceChildren(h('header', {class:'crm-chat-head'}, h('button', {type:'button', class:'crm-chat-icon', 'aria-label':'Retour', onclick: showList}, '‹'), h('strong', {}, 'Nouveau groupe'), h('span')),
      h('div', {class:'crm-chat-group'}, name, h('div', {class:'crm-chat-people'}, boxes.map(x => h('label', {class:'crm-chat-check'}, x.cb, ' ' + x.p.name, h('small', {class:'muted'}, ' · ' + x.p.role)))), msg,
        h('button', {type:'button', class:'primary', onclick: async e => {
          const uids = boxes.filter(x => x.cb.checked).map(x => x.p.uid);
          if (!name.value.trim() || !uids.length) { msg.textContent = 'Donnez un nom et cochez au moins une personne.'; return; }
          e.currentTarget.disabled = true; msg.textContent = 'Création…';
          try { const r = await talk('apps/spreed/api/v4/room', {method:'POST', body:{roomType:2, roomName:name.value.trim()}});
            for (const uid of uids) await talk('apps/spreed/api/v4/room/' + r.data.token + '/participants', {method:'POST', body:{newParticipant:uid, source:'users'}});
            await refreshRooms(); openRoom(r.data); }
          catch (x) { msg.textContent = x.message; e.currentTarget.disabled = false; } }}, 'Créer le groupe')));
    name.focus();
  }

  // ---- Conversation ----
  function messageNode(m) {
    if (m.systemMessage) return h('div', {class:'crm-chat-system'}, chatText(m));
    const mine = m.actorType === 'users' && m.actorId === me.uid, p = m.messageParameters || {};
    const files = Object.values(p).filter(x => x && x.type === 'file');
    const text = files.length && /^\{file\}$/.test(String(m.message).trim()) ? '' : chatText(m);
    return h('article', {class:'crm-chat-msg' + (mine ? ' mine' : '')},
      mine || st.room?.type === 1 ? '' : h('small', {class:'crm-chat-author'}, m.actorDisplayName || ''),
      ...files.map(f => h('a', {class:'crm-chat-file', href:f.link || '#', target:'_blank', rel:'noopener noreferrer'},
        f['preview-available'] === 'yes' ? h('img', {src: talkBase() + '/index.php/core/preview?fileId=' + encodeURIComponent(f.id) + '&x=240&y=240&a=1', alt:f.name, loading:'lazy', width:120, height:120}) : h('span', {'aria-hidden':'true'}, '📎'),
        h('span', {}, f.name, f.size ? h('small', {}, ' · ' + chatSize(Number(f.size))) : ''))),
      text ? h('p', {}, text) : '', h('time', {}, chatTime(m.timestamp)));
  }
  async function openRoom(room) {
    stopPoll(); st.view = 'room'; st.room = room; st.last = 0;
    const msgs = h('div', {class:'crm-chat-msgs', 'aria-live':'polite'}), status = h('p', {class:'muted crm-chat-status', role:'status'});
    const input = h('textarea', {rows:1, placeholder:'Votre message…', 'aria-label':'Votre message', maxlength:32000});
    const file = h('input', {type:'file', multiple:true, hidden:true});
    const send = h('button', {type:'button', class:'primary crm-chat-send', 'aria-label':'Envoyer'}, 'Envoyer');
    panel.replaceChildren(h('header', {class:'crm-chat-head'}, h('button', {type:'button', class:'crm-chat-icon', 'aria-label':'Retour aux discussions', onclick: showList}, '‹'),
      h('strong', {}, room.displayName), h('button', {type:'button', class:'crm-chat-icon', 'aria-label':'Fermer', onclick: () => toggle(false)}, '×')),
      msgs, status, h('footer', {class:'crm-chat-compose'}, h('button', {type:'button', class:'crm-chat-icon', title:'Joindre un fichier', 'aria-label':'Joindre un fichier', onclick: () => file.click()}, '📎'), input, send), file);
    const add = list => { const atEnd = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 60;
      for (const m of list) { if (m.id <= st.last) continue; st.last = m.id; msgs.append(messageNode(m)); }
      if (atEnd || list.length) msgs.scrollTop = msgs.scrollHeight; };
    const autosize = () => { input.style.height = '38px'; input.style.height = Math.min(120, Math.max(38, input.scrollHeight + 2)) + 'px'; };
    input.addEventListener('input', autosize); setTimeout(autosize, 0);
    input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendText(); } });
    send.addEventListener('click', () => sendText());
    async function sendText() {
      const text = input.value.trim(); if (!text) return;
      send.disabled = true; status.textContent = '';
      try { const r = await talk('apps/spreed/api/v1/chat/' + room.token, {method:'POST', body:{message:text}}); input.value = ''; autosize(); if (r.data) add([r.data]); }
      catch (e) { status.textContent = e.message + ' Votre message est conservé.'; }
      finally { send.disabled = false; input.focus(); }
    }
    file.addEventListener('change', async () => {
      const files = [...file.files]; file.value = '';
      for (const f of files) {
        if (f.size > 100 * 1048576) { status.textContent = '« ' + f.name + ' » dépasse 100 Mo.'; continue; }
        status.textContent = 'Envoi de « ' + f.name + ' »…';
        try { await shareFile(room.token, f); status.textContent = ''; }
        catch (e) { status.textContent = '« ' + f.name + ' » : ' + e.message; }
      }
      pollOnce();
    });
    status.textContent = 'Chargement…';
    try {
      const r = await talk('apps/spreed/api/v1/chat/' + room.token + '?lookIntoFuture=0&limit=60&setReadMarker=1');
      if (st.room !== room) return;
      status.textContent = ''; add((r.data || []).slice().reverse());
      if (!(r.data || []).length) msgs.append(h('p', {class:'muted crm-chat-empty'}, 'Aucun message. Écrivez le premier !'));
    } catch (e) { status.textContent = e.message; }
    room.unreadMessages = 0; paintBadge(); input.focus();
    const loop = async () => {
      while (st.room === room && st.open) {
        const ctrl = st.poll = new AbortController();
        try { const r = await talk('apps/spreed/api/v1/chat/' + room.token + '?lookIntoFuture=1&timeout=30&setReadMarker=1&lastKnownMessageId=' + st.last, {signal: ctrl.signal});
          if (st.room !== room) return; if (r.status === 200) add(r.data || []); }
        catch (e) { if (e.name === 'AbortError') return; await new Promise(res => setTimeout(res, 5000)); }
      }
    };
    const pollOnce = () => { stopPoll(); loop(); };
    loop();
  }
  /** Pièce jointe : déposée dans le dossier « Talk » de l'utilisateur, puis partagée dans la conversation (comme l'application Talk). */
  async function shareFile(token, f) {
    const dav = talkBase() + '/remote.php/dav/files/' + encodeURIComponent(me.uid) + '/Talk';
    await fetch(dav, {method:'MKCOL', headers:{requesttoken: tok()}}).catch(() => {});
    const safe = f.name.replace(/[\\/:*?"<>|#%]+/g, '_').slice(0, 150) || 'fichier';
    const name = Date.now().toString(36) + '-' + safe;
    const put = await fetch(dav + '/' + encodeURIComponent(name), {method:'PUT', headers:{requesttoken: tok(), 'Content-Type': f.type || 'application/octet-stream'}, body:f});
    if (!put.ok) throw new Error(put.status === 507 ? 'espace de stockage insuffisant.' : 'dépôt du fichier impossible (' + put.status + ').');
    await talk('apps/files_sharing/api/v1/shares', {method:'POST', body:{shareType:10, shareWith:token, path:'/Talk/' + name, talkMetaData: JSON.stringify({messageType:'comment'})}});
  }

  refreshRooms(); setInterval(() => { if (document.visibilityState !== 'hidden') refreshRooms(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshRooms(); });
}
(async () => {
  setDepth();
  try { me = await api('/me'); }
  catch (e) { root.textContent = e.offline ? 'Connexion indisponible : rechargez la page quand le réseau revient.' : 'Accès refusé : demandez à l’administrateur de vous ajouter à un groupe callcrm_*.'; return; }
  applyStatuses();
  document.body.append(banner); paintBanner(); flushQueue();
  if (me.role === 'commercial') {
    await updateMyPresence();
    if (!myPresence) {
      root.replaceChildren(h('p', {class:'err'}, 'Impossible de vérifier votre état de présence. Réessayez avant de reprendre Call CRM.'),
        h('button', {onclick:() => window.location.reload()}, 'Réessayer'));
      return;
    }
  }
  if (whatsappOnly) {
    if (!waCanSend() || me.can.mask) {
      root.textContent = 'Accès à la messagerie WhatsApp refusé.';
      return;
    }
    tab = 'wa';
    waList();
    if (me.role === 'commercial') {
      setInterval(updateMyPresence, 30000);
      window.addEventListener('online', () => updateMyPresence());
      document.addEventListener('visibilitychange', () => { if (!document.hidden) updateMyPresence(); });
    }
    return;
  }
  go(me.role === 'commercial' ? 'journee' : 'dossiers');
  // Lien d'une notification « documents reçus » : #fiche=<id> ouvre directement la fiche du client.
  const openHash=()=>{const m=/^#(fiche|wa|evaluation|qualite|rapport)=(\d+)$/.exec(location.hash||'');if(m){m[1]==='rapport'?(tab='rapport',reportPage()):m[1]==='qualite'?(tab='qualite',qualityPage(m[2])):m[1]==='evaluation'?(tab='evaluations',myEvaluationsPage(m[2])):m[1]==='wa'?waConv(Number(m[2]),()=>waList(0,{})):detail(Number(m[2]));history.replaceState(null,'',location.pathname+location.search);}};
  openHash();window.addEventListener('hashchange',openHash);
  try { crmChat(); } catch (e) {}
  refreshYeastarRuntime().then(pollYeastar);setInterval(pollYeastar,3000);
  // Réglage du standard : relu toutes les 5 minutes, ou toutes les 30 s tant qu’il n’est pas connu.
  let runtimeAt=Date.now();setInterval(()=>{if(yeastarRuntime.enabled&&Date.now()-runtimeAt<300000)return;runtimeAt=Date.now();refreshYeastarRuntime();},30000);
  setInterval(() => updateMyPresence(), 30000);
  setInterval(refreshPresenceBoard, 15000);
  setInterval(refreshPersonalTimes, 15000);
  setInterval(refreshMyDay, 30000);
  if (['commercial','admin','superviseur'].includes(me.role)) { const pm = async () => { if (document.hidden) return; try { const r = await apiShared('/missed?period=day'); if (Array.isArray(r?.rows)) { missedCache = r; paintMissedBadge(); } } catch (e) {} }; pm(); setInterval(pm, 60000); document.addEventListener('visibilitychange', pm); }
  window.addEventListener('online', () => { updateMyPresence(); refreshPresenceBoard(); refreshPersonalTimes(); refreshMyDay(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { updateMyPresence(); refreshPresenceBoard(); refreshPersonalTimes(); refreshMyDay(); } });
  if (window.Notification && Notification.permission === 'default') Notification.requestPermission();
  checkAnnouncements(); setInterval(checkAnnouncements, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkAnnouncements(); });
  checkReminders(); setInterval(checkReminders, 30000);
  // Onglet caché : une fois par minute, pour garder la notification des nouveaux messages.
  let waTick = 0; setInterval(() => { if (!document.hidden || ++waTick % 2 === 0) paintWa(); }, 30000);
})();

/* ---- Tableaux : colonnes affichables / masquables et redimensionnables, pagination 5 / 10 / 20.
   S'applique tout seul à chaque tableau de Call CRM (MutationObserver), y compris ceux affichés plus tard.
   Réglages gardés dans le navigateur, par tableau (clé = en-têtes du tableau). Un tableau déjà paginé par le serveur
   (data-server-paged) ou très court n'est pas repaginé. ---- */
const tableCleanup = new WeakMap();
const tblLabel = th => (th.textContent || '').replace(/[▲▼⇅↑↓]/g, '').trim();
function enhanceTable(table) {
  if (!root.contains(table) || table.dataset.tblDone || table.closest('.crm-noenhance')) return;
  const head = table.tHead && table.tHead.rows[0];
  if (!head || head.cells.length < 2) return;
  table.dataset.tblDone = '1';
  const ths = [...head.cells], labels = ths.map(tblLabel);
  const key = 'k' + labels.join('|').slice(0, 300).split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 0);
  let st = tblStore.get(key, {hidden: ths.filter(th => th.dataset.optional).map(tblLabel), widths: {}, size: 10});
  const save = () => tblStore.set(key, st);
  const apply = () => {
    const visible = [];
    ths.forEach((th, i) => {
      const off = st.hidden.includes(labels[i]);
      for (const r of table.rows) if (r.cells[i]) r.cells[i].hidden = off;
      if (!off) visible.push(i);
      th.style.width = st.widths[labels[i]] ? st.widths[labels[i]] + 'px' : '';
    });
    const custom = visible.some(i => st.widths[labels[i]]);
    table.style.tableLayout = custom ? 'fixed' : '';
    table.style.width = custom ? visible.reduce((s, i) => s + (st.widths[labels[i]] || 120), 0) + 'px' : '';
    paginate();
  };
  // Barre d'outils : menu « Colonnes », largeurs par défaut.
  const menu = h('div', {class:'crm-tbl-menu'});
  ths.forEach((th, i) => { if (!labels[i]) return;
    const box = h('input', {type:'checkbox', checked: !st.hidden.includes(labels[i])});
    box.addEventListener('change', () => {
      if (!box.checked && ths.length - st.hidden.length <= 1) { box.checked = true; return; }
      st.hidden = box.checked ? st.hidden.filter(x => x !== labels[i]) : [...st.hidden, labels[i]]; save(); apply();
    });
    menu.append(h('label', {}, box, ' ' + labels[i]));
  });
  const tools = h('div', {class:'crm-tbl-tools'}, h('details', {class:'crm-tbl-cols'}, h('summary', {}, 'Colonnes'), menu),
    h('button', {type:'button', onclick: () => { st.widths = {}; save(); apply(); }}, 'Largeurs par défaut'));
  // Poignées de redimensionnement (souris, tactile, clavier) ; on fige d'abord la largeur des autres colonnes.
  const freeze = () => ths.forEach((th, i) => { if (!st.widths[labels[i]] && !th.hidden) st.widths[labels[i]] = Math.max(50, Math.round(th.getBoundingClientRect().width)); });
  ths.forEach((th, i) => {
    th.classList.add('crm-tbl-th');
    const grip = h('span', {class:'crm-tbl-grip', role:'separator', 'aria-orientation':'vertical', tabindex:0, 'aria-label':'Largeur de la colonne ' + labels[i]});
    const start = x0 => { freeze(); const w0 = th.getBoundingClientRect().width;
      const move = ev => { const x = ev.touches ? ev.touches[0].clientX : ev.clientX; st.widths[labels[i]] = Math.max(50, Math.round(w0 + x - x0)); apply(); if (ev.cancelable) ev.preventDefault(); };
      const stop = () => { ['mousemove', 'touchmove'].forEach(e => document.removeEventListener(e, move)); ['mouseup', 'touchend'].forEach(e => document.removeEventListener(e, stop)); save(); };
      document.addEventListener('mousemove', move); document.addEventListener('touchmove', move, {passive:false}); document.addEventListener('mouseup', stop); document.addEventListener('touchend', stop); };
    grip.addEventListener('mousedown', e => { e.preventDefault(); e.stopPropagation(); start(e.clientX); });
    grip.addEventListener('touchstart', e => { e.stopPropagation(); start(e.touches[0].clientX); }, {passive:true});
    grip.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); });
    grip.addEventListener('keydown', e => { if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; freeze();
      st.widths[labels[i]] = Math.max(50, (st.widths[labels[i]] || 120) + (e.key === 'ArrowRight' ? 20 : -20)); save(); apply(); e.preventDefault(); });
    th.append(grip);
  });
  // Pagination côté navigateur (tableaux non paginés par le serveur et de plus de 5 lignes).
  const body = table.tBodies[0], pager = h('div', {class:'crm-tbl-pager'});
  let page = 1;
  function paginate() {
    if (!body || table.dataset.serverPaged) { pager.hidden = true; return; }
    const rows = [...body.rows], n = rows.length;
    if (n <= 5) { rows.forEach(r => { r.style.display = ''; }); pager.hidden = true; return; }
    const size = st.size || 0, pages = size ? Math.max(1, Math.ceil(n / size)) : 1;
    page = Math.min(page, pages);
    rows.forEach((r, i) => { r.style.display = !size || (i >= (page - 1) * size && i < page * size) ? '' : 'none'; });
    pager.hidden = false;
    pager.replaceChildren(h('span', {class:'muted'}, (size ? ((page - 1) * size + 1) + '–' + Math.min(page * size, n) : '1–' + n) + ' sur ' + n),
      h('button', {type:'button', disabled: page <= 1, 'aria-label':'Page précédente', onclick: () => { page--; paginate(); }}, '‹'),
      h('span', {class:'muted'}, 'Page ' + page + ' / ' + pages),
      h('button', {type:'button', disabled: page >= pages, 'aria-label':'Page suivante', onclick: () => { page++; paginate(); }}, '›'),
      h('select', {'aria-label':'Lignes par page', onchange: e => { st.size = Number(e.target.value); page = 1; save(); paginate(); }},
        [5, 10, 20, 0].map(v => h('option', {value:v, selected: v === (st.size || 0)}, v ? v + ' par page' : 'Tout'))));
  }
  const anchor = table.closest('.presence-table, .crm-table-wrap, [style*="overflow"]') || table;
  anchor.before(tools); anchor.after(pager);
  // Lignes ajoutées ou remplacées plus tard (tri, actualisation) : on réapplique.
  const resetSortPage=()=>{page=1;paginate();};
  table.addEventListener('crm-table-sorted',resetSortPage);
  const observer = body ? new MutationObserver(apply) : null;
  observer?.observe(body, {childList:true});
  tableCleanup.set(table, () => {
    observer?.disconnect();
    table.removeEventListener('crm-table-sorted',resetSortPage);
    tools.remove(); pager.remove();
    ths.forEach(th => th.querySelector(':scope > .crm-tbl-grip')?.remove());
    delete table.dataset.tblDone;
    tableCleanup.delete(table);
  });
  apply();
}
const horizontalScrollCleanup = new WeakMap();
function attachHorizontalScroll(element) {
  if (!root.contains(element) || horizontalScrollCleanup.has(element)) return;
  const table = element.tagName === 'TABLE';
  const parent = element.parentElement;
  const needsWrapper = table && !(parent.children.length === 1 &&
    parent.matches('.crm-table-wrap, .presence-table, .scroll, [style*="overflow"]'));
  const viewport = needsWrapper ? h('div', {class:'crm-table-wrap'}) : table ? parent : element;
  if (needsWrapper) {
    element.before(viewport);
    viewport.append(element);
  }
  viewport.classList.add('crm-horizontal-scroll');
  const label = viewport.getAttribute('aria-label') || element.caption?.textContent || 'du tableau';
  const bars = ['en haut','en bas'].map(position => h('input', {
    class:'crm-scroll-range', type:'range', min:0, max:0, value:0, hidden:true,
    'aria-label':'Défilement horizontal ' + position + ' · ' + label,
    oninput:event => { viewport.scrollLeft = Number(event.target.value); }
  }));
  viewport.before(bars[0]);
  viewport.after(bars[1]);
  const sync = () => {
    const max = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
    for (const bar of bars) {
      bar.hidden = max === 0 || viewport.clientWidth === 0;
      bar.max = max;
      bar.value = Math.round(viewport.scrollLeft);
    }
  };
  viewport.addEventListener('scroll', sync, {passive:true});
  const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(sync) : null;
  if (resize) {
    resize.observe(viewport);
    if (table) resize.observe(element);
  } else {
    viewport.ownerDocument.defaultView?.addEventListener('resize', sync);
  }
  const changes = new MutationObserver(sync);
  changes.observe(element, {childList:true, subtree:true, attributes:true, attributeFilter:['style','hidden','class']});
  sync();
  horizontalScrollCleanup.set(element, () => {
    if (resize) resize.disconnect();
    else viewport.ownerDocument.defaultView?.removeEventListener('resize', sync);
    changes.disconnect();
    viewport.removeEventListener('scroll', sync);
    bars.forEach(bar => bar.remove());
    viewport.classList.remove('crm-horizontal-scroll');
    if (needsWrapper && !viewport.hasChildNodes()) viewport.remove();
    horizontalScrollCleanup.delete(element);
  });
}

const scrollableTables = 'table, .crm-list';
function visitScrollableTables(nodes, action) {
  for (const node of nodes) {
    if (node.nodeType !== 1) continue;
    if (node.matches(scrollableTables)) action(node);
    node.querySelectorAll(scrollableTables).forEach(action);
  }
}
const localSortCleanup = new WeakMap();
const tableSortCollator = new Intl.Collator('fr', {numeric:true, sensitivity:'base'});
function tableSortValue(cell) {
  const input = cell.querySelector('input:not([type=button]), select, textarea');
  const text = (cell.dataset.sortValue ?? (input ? (input.type==='checkbox' ? String(Number(input.checked)) :
    (input.selectedOptions?.[0]?.textContent ?? input.value)) : cell.textContent)).trim();
  if (!text || /^[—–-]+$/.test(text)) return null;
  const date = /^(\d{2})[/.](\d{2})[/.](\d{4})(?:[ ,·]+(\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(text);
  if (date) return Date.UTC(+date[3],+date[2]-1,+date[1],+(date[4]||0),+(date[5]||0),+(date[6]||0));
  const number = /^([+−-]?\d[\d \u00a0\u202f]*(?:[,.]\d+)?)\s*(?:DA|DZD|%|s|j|min|h)?$/i.exec(text);
  return number ? Number(number[1].replace(/\s/g,'').replace('−','-').replace(',','.')) : text;
}

function addLocalTableSort(table) {
  if (table.dataset.serverPaged || localSortCleanup.has(table)) return;
  const head = table.tHead?.rows[0];
  if (!head || table.tHead.rows.length !== 1 || !table.tBodies.length) return;
  const headers = [...head.cells];
  if (headers.some(cell=>cell.colSpan!==1)) return;
  let column = -1, ascending = true;
  const controls = [];
  const sortRows=()=>{
    for (const body of table.tBodies) {
      const rows=[...body.rows];
      if (rows.some(row=>row.cells.length!==headers.length || row.cells[column].colSpan!==1)) continue;
      const values=rows.map(row=>({row,value:tableSortValue(row.cells[column])}));
      values.sort((a,b)=>{
        if (a.value===null || b.value===null) return Number(a.value===null)-Number(b.value===null);
        const order=typeof a.value==='number'&&typeof b.value==='number'?a.value-b.value:
          tableSortCollator.compare(String(a.value),String(b.value));
        return ascending?order:-order;
      });
      if (values.some((item,index)=>item.row!==rows[index])) body.append(...values.map(item=>item.row));
    }
    changes.takeRecords();
  };
  const changes=new MutationObserver(records=>{
    if(column>=0 && records.some(record=>record.target.nodeName==='TBODY'))sortRows();
  });
  headers.forEach((header,index)=>{
    const label = tblLabel(header);
    if (!label || /^(actions?|sélection|garder|supprimer|ouvrir|tarification)$/i.test(label) ||
      header.hasAttribute('aria-sort') || header.querySelector('button, a, input, select, [role=button]')) return;
    const button = h('button', {class:'sort-heading crm-auto-sort',type:'button',title:'Trier par '+label});
    const grip=header.querySelector(':scope > .crm-tbl-grip');
    button.append(...[...header.childNodes].filter(node=>node!==grip));
    header.insertBefore(button,grip);
    controls.push({header,button,index});
    button.addEventListener('click',()=>{
      ascending=column===index?!ascending:true;
      column=index;
      sortRows();
      controls.forEach(control=>{
        control.header.setAttribute('aria-sort',control.index===column?(ascending?'ascending':'descending'):'none');
      });
      table.dispatchEvent(new Event('crm-table-sorted'));
    });
  });
  if(controls.length)changes.observe(table,{childList:true,subtree:true});
  localSortCleanup.set(table,()=>{
    changes.disconnect();
    controls.forEach(({header,button})=>{
      button.replaceWith(...button.childNodes);
      header.removeAttribute('aria-sort');
    });
    localSortCleanup.delete(table);
  });
}

function prepareScrollableTable(element) {
  attachHorizontalScroll(element);
  if (element.tagName === 'TABLE') {
    try { enhanceTable(element); addLocalTableSort(element); } catch (e) {}
  }
}
new MutationObserver(records => {
  for (const record of records) {
    visitScrollableTables(record.removedNodes, element => {
      if (root.contains(element)) return;
      localSortCleanup.get(element)?.();
      tableCleanup.get(element)?.();
      horizontalScrollCleanup.get(element)?.();
    });
  }
  for (const record of records) visitScrollableTables(record.addedNodes, prepareScrollableTable);
}).observe(root, {childList:true, subtree:true});
visitScrollableTables(root.children, prepareScrollableTable);


/** Les fenêtres du CRM, y compris celles ajoutées dynamiquement, partagent le déplacement. */
function movablePopup(dialog, handle, key) {
  const gap = 14;
  let position, drag;
  try { position = JSON.parse(localStorage.getItem(key)); } catch (error) {}
  if (!Number.isFinite(position?.left) || !Number.isFinite(position?.bottom)) position = null;

  const place = (left, bottom) => {
    const rect = dialog.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const clamp = (value, limit) => Math.min(Math.max(gap, value), Math.max(gap, limit - gap));
    position = {left:clamp(left, window.innerWidth - rect.width),
      bottom:clamp(bottom, window.innerHeight - rect.height)};
    dialog.classList.add('crm-popup-moved');
    dialog.style.setProperty('--crm-popup-left',position.left+'px');
    dialog.style.setProperty('--crm-popup-bottom',position.bottom+'px');
  };
  const keepVisible = () => { if (position) place(position.left, position.bottom); };
  const save = () => { try { localStorage.setItem(key,JSON.stringify(position)); } catch (error) {} };
  handle.addEventListener('pointerdown',event=>{
    if (event.button!==0 || drag) return;
    const rect = dialog.getBoundingClientRect();
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,left:rect.left,bottom:window.innerHeight-rect.bottom};
    handle.setPointerCapture?.(event.pointerId);
  });
  handle.addEventListener('pointermove',event=>{
    if (drag?.id!==event.pointerId) return;
    const dx=event.clientX-drag.x, dy=event.clientY-drag.y;
    if (!dx && !dy && !drag.moved) return;
    drag.moved=true;
    place(drag.left+dx,drag.bottom-dy);
  });
  handle.addEventListener('lostpointercapture',event=>{
    if (drag?.id!==event.pointerId) return;
    if (drag.moved) save();
    drag=null;
  });
  const offsets = {ArrowLeft:[-16,0],ArrowRight:[16,0],ArrowUp:[0,16],ArrowDown:[0,-16]};
  handle.addEventListener('keydown',event=>{
    const offset=offsets[event.key];
    if(!Array.isArray(offset))return;
    event.preventDefault();
    const rect=dialog.getBoundingClientRect();
    place(rect.left+offset[0],window.innerHeight-rect.bottom+offset[1]);
    save();
  });
  window.addEventListener('resize',keepVisible);
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(keepVisible) : null;
  observer?.observe(dialog);
  dialog.addEventListener('crm-popup-reset',()=>{
    position=null;
    dialog.classList.remove('crm-popup-moved');
    try { localStorage.removeItem(key); } catch (error) {}
  });
  keepVisible();
  return {keepVisible,dispose:()=>{
    window.removeEventListener('resize',keepVisible);
    observer?.disconnect();
  }};
}

const popupControls = new Map();
const popupSelector = '[data-crm-popup],dialog,[role="dialog"],[role="alertdialog"],.crm-guide,.crm-yeastar-popup,.ccp,.crm-dialog';
function registerPopup(node) {
  if (!root.contains(node) && !node.matches('[data-crm-popup],.pause-screen,.commercial-message,.crm-guide,.crm-yeastar-popup,.ccp,.crm-chat-panel')) return;
  const popup = node.matches('.sim-bg') ? node.querySelector('.sim') :
    node.matches('.pause-screen') ? node.querySelector('.pause-panel') : node;
  if (!popup) return;
  const header = popup.querySelector(':scope > .sim-head, :scope > .crm-guide-head, :scope > .crm-card-head, :scope > .crm-chat-head, :scope > .bar');
  const control = popupControls.get(popup);
  if (control) {
    if (!popup.contains(control.handle)) (header || popup).prepend(control.handle);
    return;
  }
  const label = popup.matches('.crm-bank-loan-positioned') ? 'bank_loan' :
    node.dataset.crmPopup || node.getAttribute('aria-labelledby') || node.getAttribute('aria-label') ||
    node.querySelector('h2,h3')?.textContent || node.className || 'dialog';
  const key = label==='bank_loan' ? 'callcrm_bank_loan_position' : 'callcrm_popup_position:'+label;
  const handle = h('button',{type:'button',class:'crm-popup-move',title:'Déplacer la fenêtre',
    'aria-label':'Déplacer la fenêtre par glissement ou avec les flèches du clavier'},'↔');
  (header || popup).prepend(handle);
  popupControls.set(popup,{...movablePopup(popup,handle,key),handle});
}
new MutationObserver(records=>{
  let removals=false;
  for(const record of records){
    if(record.type==='attributes'){
      if(record.target.matches(popupSelector)){
        registerPopup(record.target);
        popupControls.get(record.target.querySelector(':scope > .pause-panel') || record.target)?.keepVisible();
      }
      continue;
    }
    if(record.removedNodes.length)removals=true;
    if(record.addedNodes.length && record.target.matches?.(popupSelector))registerPopup(record.target);
    for(const node of record.addedNodes){
      if(node.nodeType!==1)continue;
      if(node.matches(popupSelector))registerPopup(node);
      node.querySelectorAll(popupSelector).forEach(registerPopup);
    }
  }
  if(removals)for(const [popup,control] of popupControls){
    if(popup.isConnected)continue;
    control.dispose();
    control.handle.remove();
    popupControls.delete(popup);
  }
}).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['open','hidden']});
document.querySelectorAll(popupSelector).forEach(registerPopup);

/* ---- Guide d'appel : étapes à suivre pendant un appel (entrant, premier contact, relance), FR / AR. ---- */
let guideData=null;
async function guideScripts(){if(!guideData)guideData=await api('/scripts');return guideData;}
/** kind : inbound | outbound_new | outbound ; p : fiche (peut être vide pour un appelant inconnu). */
async function callGuide(p,kind){
 let data;try{data=await guideScripts();}catch(e){return;}
 if(!data.guides?.length)return;
 document.querySelector('.crm-guide')?.remove();
 const vars=t=>String(t||'').replace(/\{prenom\}/g,(p?.firstname||'').trim()).replace(/\{nom\}/g,(p?.lastname||'').trim()).replace(/\{commercial\}/g,me.name||'').replace(/[ \t]{2,}/g,' ').trim();
 let lang=(()=>{try{return localStorage.getItem('callcrm_guide_lang')||'fr';}catch(e){return 'fr';}})();
 let guide=data.guides.find(g=>g.kind===kind)||data.guides[0];
 const box=h('aside',{class:'crm-guide',role:'complementary','aria-label':'Guide d’appel'}),body=h('div',{class:'crm-guide-body'}),answer=h('p',{class:'crm-guide-answer',hidden:true}),msg=h('p',{class:'err',role:'status'});
 const pick=h('select',{'aria-label':'Guide'},data.guides.map((g,i)=>h('option',{value:i,selected:g===guide},g.name)));
 const langBtn=h('button',{type:'button','aria-label':'Changer de langue'});
 const state=new Map();  // index d'étape → {done, value, age, salary, debts}
 const paintLang=()=>{langBtn.textContent=lang==='ar'?'Français':'العربية';body.dir=answer.dir=lang==='ar'?'rtl':'ltr';};
 const say=s=>vars(lang==='ar'?(s.ar||s.fr):(s.fr||s.ar));
 const eligibility=(st)=>{const out=h('p',{class:'crm-guide-elig'});const upd=()=>{const age=Number(st.age||0),sal=Number(st.salary||0),debt=Number(st.debts||0);
   if(!age||!sal){out.textContent='';out.dataset.ok='';return;}
   const why=[];if(age<19||age>75)why.push('âge hors 19–75 ans');if(sal<25000)why.push('salaire inférieur à 25 000 DA');
   const room=Math.max(0,Math.floor(sal*0.3-debt));out.dataset.ok=why.length?'0':'1';
   out.textContent=why.length?'✖ Non éligible : '+why.join(', ')+'.':'✔ Éligible a priori · mensualité possible jusqu’à '+room.toLocaleString('fr-FR')+' DA (30 % du salaire'+(debt?' moins les mensualités en cours':'')+').';};
  const num=(k,label)=>{const i=h('input',{type:'number',min:0,inputmode:'numeric',placeholder:label,'aria-label':label,value:st[k]||''});i.addEventListener('input',()=>{st[k]=i.value;upd();});return i;};
  upd();return h('div',{class:'crm-guide-fields'},num('age','Âge'),num('salary','Salaire net (DA)'),num('debts','Mensualités en cours (DA)'),out);};
 const paint=()=>{paintLang();body.replaceChildren(...guide.steps.map((s,i)=>{const st=state.get(i)||{};state.set(i,st);
   const done=h('input',{type:'checkbox',checked:!!st.done,'aria-label':'Étape faite'});done.addEventListener('change',()=>{st.done=done.checked;row.classList.toggle('is-done',done.checked);});
   const row=h('section',{class:'crm-guide-step'+(st.done?' is-done':'')},h('label',{class:'crm-guide-title'},done,h('strong',{},(i+1)+'. '+s.title+(s.required?' *':''))),h('p',{},say(s)));
   if(s.type==='ask'){const t=h('textarea',{rows:2,placeholder:'Réponse du client…','aria-label':'Réponse : '+s.title},st.value||'');t.addEventListener('input',()=>{st.value=t.value;if(t.value.trim()&&!done.checked){done.checked=true;st.done=true;row.classList.add('is-done');}});row.append(t);}
   if(s.type==='eligibility')row.append(eligibility(st));
   return row;}));};
 pick.addEventListener('change',()=>{guide=data.guides[pick.value];state.clear();paint();});
 langBtn.addEventListener('click',()=>{lang=lang==='ar'?'fr':'ar';try{localStorage.setItem('callcrm_guide_lang',lang);}catch(e){}paint();answer.hidden=true;});
 const objections=h('div',{class:'crm-guide-objections'},...(data.objections||[]).map(o=>h('button',{type:'button',onclick:()=>{answer.hidden=false;answer.textContent=vars(lang==='ar'?(o.ar||o.fr):(o.fr||o.ar));}},o.label)));
 const notes=()=>{const lines=[];guide.steps.forEach((s,i)=>{const st=state.get(i)||{};if(s.type==='ask'&&(st.value||'').trim())lines.push(s.title+' : '+st.value.trim());
   if(s.type==='eligibility'&&st.age&&st.salary)lines.push('Éligibilité : '+st.age+' ans, salaire '+st.salary+' DA'+(st.debts?', mensualités en cours '+st.debts+' DA':''));});return lines;};
 const close=()=>{const missing=guide.steps.filter((s,i)=>s.required&&!state.get(i)?.done).map(s=>s.title);
   if(missing.length&&!confirm('Étapes obligatoires non cochées : '+missing.join(', ')+'.\nFermer quand même le guide ?'))return;
   if(p?.id&&notes().length&&!box.dataset.saved&&!confirm('Les réponses du client ne sont pas enregistrées sur la fiche. Fermer sans les enregistrer ?'))return;box.remove();};
 const save=h('button',{type:'button',class:'primary',onclick:async()=>{const lines=notes();if(!p?.id){msg.textContent='Enregistrez d’abord la fiche du client, puis rouvrez le guide depuis la fiche.';return;}
   if(!lines.length){msg.textContent='Aucune réponse à enregistrer.';return;}
   try{await api('/prospects/'+p.id+'/notes',{method:'POST',body:{note:'Guide « '+guide.name+' »\n'+lines.join('\n')}});box.dataset.saved='1';msg.className='muted';msg.textContent='✔ Réponses enregistrées dans l’historique de la fiche.';}catch(e){msg.className='err';msg.textContent=e.message;}}},'Enregistrer sur la fiche');
 box.append(h('header',{class:'crm-guide-head'},h('strong',{},'📋 Guide d’appel'),pick,langBtn,...guideLayout(box),h('button',{type:'button','aria-label':'Fermer le guide',onclick:close},'✕')),
  p?.id?h('p',{class:'muted crm-guide-who'},[p.firstname,p.lastname].filter(Boolean).join(' ')+(p.phone?' · '+p.phone:'')):h('p',{class:'muted crm-guide-who'},'Appelant sans fiche'),
  body,h('h4',{},'Objections'),objections,answer,h('div',{class:'bar'},save),msg);
 paint();document.body.append(box);
}
/** Guide pendant l'appel : réduire / rouvrir, agrandir, côté gauche ou droit ; mémorisé dans le navigateur. */
function guideLayout(box){
 const st=Object.assign({side:'right',min:false,large:false},tblStore.get('guide',{}));
 const apply=()=>{box.classList.toggle('is-left',st.side==='left');box.classList.toggle('is-min',!!st.min);box.classList.toggle('is-large',!!st.large&&!st.min);
  mini.textContent=st.min?'▢':'—';mini.title=mini.ariaLabel=st.min?'Rouvrir le guide':'Réduire le guide';
  big.textContent=st.large?'⤡':'⤢';big.title=big.ariaLabel=st.large?'Taille normale':'Agrandir le guide';big.hidden=!!st.min;
  side.textContent=st.side==='left'?'→':'←';side.title=side.ariaLabel=st.side==='left'?'Placer le guide à droite':'Placer le guide à gauche';tblStore.set('guide',st);};
 const mini=h('button',{type:'button',onclick:()=>{st.min=!st.min;apply();}}),big=h('button',{type:'button',onclick:()=>{st.large=!st.large;apply();}}),
  side=h('button',{type:'button',onclick:()=>{st.side=st.side==='left'?'right':'left';box.dispatchEvent(new Event('crm-popup-reset'));apply();}});
 setTimeout(apply);return [side,big,mini];
}
/** Choix du guide selon la fiche : nouvelle fiche → premier contact, sinon relance. */
function outboundGuide(p){return callGuide(p,String(p?.status||'')==='nouveau'?'outbound_new':'outbound');}


/** Administration : guides d'appel (étapes FR / AR, questions, étape d'éligibilité, objections). */
/** Administration : jours et horaires de travail, jours fériés (calcul « hors horaires » du pilotage, objectifs, début de semaine). */
function scheduleSettingsCard(){
 const box=h('div',{class:'card crm-schedule'}),out=h('p',{class:'muted',role:'status'}),days=h('div',{class:'crm-schedule-days'}),hol=h('tbody');
 const open=h('input',{type:'time','aria-label':'Ouverture'}),close=h('input',{type:'time','aria-label':'Fermeture'}),first=h('select',{'aria-label':'Premier jour de la semaine'});
 const KIND=[['open','Travaillé'],['brigade','Brigade'],['closed','Fermé']];let sel={};
 const holRow=(x={date:'',label:'',yearly:false})=>{const d=h('input',{type:'date',value:x.date,'aria-label':'Date'}),l=h('input',{value:x.label,maxlength:80,placeholder:'Libellé (ex. Aïd el-Fitr)','aria-label':'Libellé'}),y=h('input',{type:'checkbox',checked:!!x.yearly,'aria-label':'Chaque année'});
  const r=h('tr',{},h('td',{'data-sort':x.date},d),h('td',{},l),h('td',{},h('label',{},y,' chaque année')),h('td',{},h('button',{type:'button','aria-label':'Retirer ce jour férié',onclick:()=>r.remove()},'✕')));
  r.read=()=>({date:d.value,label:l.value.trim(),yearly:y.checked});return r;};
 const fill=s=>{open.value=s.open;close.value=s.close;sel={};
  days.replaceChildren(...[7,1,2,3,4,5,6].map(n=>{const c=h('select',{'aria-label':s.labels[n]},KIND.map(([v,t])=>h('option',{value:v,selected:s.days[n]===v},t)));sel[n]=c;return h('label',{},h('span',{},s.labels[n]),c);}));
  first.replaceChildren(...[7,1,2,3,4,5,6].map(n=>h('option',{value:n,selected:Number(s.week_start)===n},s.labels[n])));
  hol.replaceChildren(...s.holidays.map(holRow));};
 const fixed=()=>{const y=new Date().getFullYear(),have=new Set([...hol.children].map(r=>r.read().date.slice(5)));
  [['01-01','Nouvel an'],['01-12','Yennayer'],['05-01','Fête du travail'],['07-05','Fête de l’indépendance'],['11-01','Fête de la révolution']].forEach(([md,l])=>{if(!have.has(md))hol.append(holRow({date:y+'-'+md,label:l,yearly:true}));});};
 box.append(h('h3',{},'Jours et horaires de travail'),
  h('p',{class:'muted'},'Utilisés par le pilotage (appels hors horaires), les objectifs sur une période et « Cette semaine ». Brigade : jour ouvert qui ne compte dans l’objectif d’un commercial que s’il a travaillé ce jour-là. Un jour férié est fermé. Les horaires du standard Yeastar se règlent à part, dans Yeastar.'),
  days,h('div',{class:'bar'},h('label',{},'Ouverture ',open),h('label',{},'Fermeture ',close),h('label',{},'Début de semaine ',first)),
  h('h4',{},'Jours fériés'),h('div',{class:'crm-table-wrap'},h('table',{class:'t'},h('thead',{},h('tr',{},['Date','Libellé','Répétition',''].map(t=>h('th',{},t)))),hol)),
  h('div',{class:'bar'},h('button',{type:'button',onclick:()=>hol.append(holRow())},'+ Ajouter un jour férié'),h('button',{type:'button',onclick:fixed},'+ Fériés nationaux fixes'),
   h('small',{class:'muted'},'Les fêtes religieuses changent de date chaque année : ajoutez-les une à une.')),
  h('div',{class:'bar crm-sms-actions'},h('button',{class:'primary',onclick:async()=>{out.textContent='Enregistrement…';
   try{const s=await api('/schedule',{method:'POST',body:{days:Object.fromEntries(Object.entries(sel).map(([n,c])=>[n,c.value])),open:open.value,close:close.value,week_start:Number(first.value),holidays:[...hol.children].map(r=>r.read())}});fill(s);out.textContent='✔ Jours et horaires enregistrés.';}catch(e){out.textContent=e.message;}}},'Enregistrer')),out);
 api('/schedule').then(fill).catch(e=>{out.textContent=e.message;});
 return box;
}
function guidesSettingsCard(){
 const box=h('div',{class:'card crm-guide-admin'}),body=h('div'),out=h('p',{class:'muted',role:'status','aria-live':'polite'});
 box.append(h('h3',{},'Guides d’appel'),h('p',{class:'muted'},'S’ouvrent tout seuls quand un commercial décroche un appel entrant ou appelle depuis une fiche (aussi par le bouton « 📋 Guide » de la fiche). Variables : {prenom}, {nom}, {commercial}. Étape « Question » : la réponse du client est notée sur la fiche ; « Éligibilité » : âge, salaire et mensualités en cours, contrôlés automatiquement ; * = étape obligatoire.'),body,out);
 const TYPES=[['text','Phrase à dire'],['ask','Question (réponse notée)'],['eligibility','Éligibilité']];
 const area=(v,label,ar)=>h('textarea',{rows:2,maxlength:1000,'aria-label':label,placeholder:label,dir:ar?'rtl':'auto'},v||'');
 const stepRow=(st={title:'',fr:'',ar:'',type:'text',required:false})=>{const title=h('input',{value:st.title,maxlength:80,placeholder:'Titre de l’étape','aria-label':'Titre de l’étape'}),type=h('select',{'aria-label':'Type d’étape'},TYPES.map(([v,t])=>h('option',{value:v,selected:v===st.type},t))),req=h('input',{type:'checkbox',checked:!!st.required});
  const row=h('div',{class:'crm-guide-edit-step'},h('div',{class:'bar'},title,type,h('label',{},req,' Obligatoire'),h('button',{type:'button','aria-label':'Supprimer l’étape',onclick:()=>row.remove()},'✕')),area(st.fr,'Texte en français'),area(st.ar,'النص بالعربية',true));
  row.read=()=>({title:title.value.trim(),type:type.value,required:req.checked,fr:row.querySelectorAll('textarea')[0].value.trim(),ar:row.querySelectorAll('textarea')[1].value.trim()});return row;};
 const guideBlock=(g,kinds)=>{const name=h('input',{value:g.name,maxlength:80,'aria-label':'Nom du guide',placeholder:'Nom du guide'}),kind=h('select',{'aria-label':'Type d’appel'},Object.entries(kinds).map(([v,t])=>h('option',{value:v,selected:v===g.kind},t))),steps=h('div');
  (g.steps||[]).forEach(st=>steps.append(stepRow(st)));
  const blk=h('details',{class:'crm-guide-edit'},h('summary',{},g.name||'Nouveau guide'),h('div',{class:'bar'},name,kind,h('button',{type:'button',onclick:()=>{if(confirm('Supprimer ce guide ?'))blk.remove();}},'Supprimer le guide')),steps,
   h('button',{type:'button',onclick:()=>steps.append(stepRow())},'+ Ajouter une étape'));
  blk.read=()=>({name:name.value.trim(),kind:kind.value,steps:[...steps.children].map(r=>r.read())});return blk;};
 const objRow=(o={label:'',fr:'',ar:''})=>{const label=h('input',{value:o.label,maxlength:60,placeholder:'Objection (ex. C’est cher)','aria-label':'Objection'});
  const row=h('div',{class:'crm-guide-edit-step'},h('div',{class:'bar'},label,h('button',{type:'button','aria-label':'Supprimer l’objection',onclick:()=>row.remove()},'✕')),area(o.fr,'Réponse en français'),area(o.ar,'الجواب بالعربية',true));
  row.read=()=>({label:label.value.trim(),fr:row.querySelectorAll('textarea')[0].value.trim(),ar:row.querySelectorAll('textarea')[1].value.trim()});return row;};
 const render=d=>{const guides=h('div'),objs=h('div');(d.guides||[]).forEach(g=>guides.append(guideBlock(g,d.kinds)));(d.objections||[]).forEach(o=>objs.append(objRow(o)));
  const save=async()=>{out.textContent='Enregistrement…';try{const r=await api('/scripts',{method:'POST',body:{guides:[...guides.children].map(b=>b.read()),objections:[...objs.children].map(r=>r.read())}});guideData=null;render(r);out.textContent='✔ Guides enregistrés.';}catch(e){out.textContent=e.message;}};
  body.replaceChildren(guides,h('button',{type:'button',onclick:()=>{const b=guideBlock({name:'',kind:'inbound',steps:[]},d.kinds);b.open=true;guides.append(b);}},'+ Ajouter un guide'),
   h('h4',{},'Objections (communes à tous les guides)'),objs,h('button',{type:'button',onclick:()=>objs.append(objRow())},'+ Ajouter une objection'),
   h('div',{class:'bar crm-sms-actions'},h('button',{class:'primary',onclick:save},'Enregistrer'),h('button',{onclick:async()=>{if(!confirm('Remettre les guides à la première rédaction ? Vos modifications seront perdues.'))return;try{const r=await api('/scripts/reset',{method:'POST'});guideData=null;render(r);out.textContent='Guides remis à la première rédaction.';}catch(e){out.textContent=e.message;}}},'Revenir à la première rédaction')));};
 api('/scripts').then(render).catch(e=>{out.textContent=e.message;});
 return box;
}


/* ---- Qualité : écoute et notation des appels enregistrés (droit « quality »), évaluations reçues par le commercial. ---- */
const qDur=s=>{s=Number(s)||0;return Math.floor(s/60)+' min '+String(s%60).padStart(2,'0');};
const qWho=r=>[r.firstname,r.lastname].filter(Boolean).join(' ')||r.phone||'';
const qAck=a=>Number(a)===2?h('span',{class:'crm-q-ack','data-ack':'2'},'✋ Contestée'):Number(a)===1?h('span',{class:'crm-q-ack','data-ack':'1'},'✔ Comprise'):'';
/** Critères de la grille qualité : note (ou « NA », non applicable : hors calcul) et commentaire par critère. */
function qCriteriaInputs(grid,cur){
 const old=Object.fromEntries(((cur&&cur.scores)||[]).map(c=>[c.label,c]));
 return grid.criteria.map(c=>{const prev=old[c.label]||{};const note=h('input',{type:'text',maxlength:500,class:'crm-q-note',placeholder:'Commentaire sur ce critère (facultatif)','aria-label':'Commentaire · '+c.label,value:prev.note||''});
  if(c.eliminatory){const b=h('input',{type:'checkbox',checked:!!prev.value});return {c,el:h('div',{class:'crm-q-crit crm-q-elim'},h('label',{},b,' ⛔ '+c.label),note),get:()=>b.checked?1:0,note:()=>note.value,on:f=>b.addEventListener('change',f)};}
  const sel=h('select',{'aria-label':c.label},[h('option',{value:'na',selected:!!prev.na},'NA (non applicable)'),...Array.from({length:c.max+1},(_,n)=>h('option',{value:n,selected:!prev.na&&n===Number(prev.value??0)},n+' / '+c.max))]);
  return {c,el:h('div',{class:'crm-q-crit'},h('label',{},h('span',{},c.label),sel),note),get:()=>sel.value==='na'?'na':Number(sel.value),note:()=>note.value,on:f=>sel.addEventListener('change',f)};});
}
function qCalc(inputs,total){let t=0,m=0,e=false,na=0;inputs.forEach(x=>{const v=x.get();if(x.c.eliminatory)e=e||v===1;else if(v==='na')na++;else{t+=v;m+=x.c.max;}});
 const sc=e||!m?0:Math.round(100*t/m);total.replaceChildren('Note : ',qBadge(sc,e),e?' · critère éliminatoire':' · '+t+' / '+m+' points'+(na?' · '+na+' critère(s) NA hors calcul':''));}
const qBadge=(score,elim)=>h('span',{class:'crm-q-score','data-level':elim?'bad':score>=80?'good':score>=60?'mid':'bad'},(elim?'0':score)+'/100');
const qClientName=r=>[r.firstname,r.lastname].filter(Boolean).join(' ');
function qualityDossier(recordingId,prospectId,inline=false,full=false){
 if(!prospectId)return h('span',{class:'muted'},'Dossier non disponible');
 const label='Dossier n° '+prospectId;
 if(inline&&full){
  const href=new URL(window.location.href);
  href.hash='fiche='+prospectId;
  return h('a',{class:'crm-agenda-call',href:href.href,target:'_blank',rel:'noopener noreferrer'},'Ouvrir la fiche client');
 }
 let closeDossier=null;
 const content=h('div',{role:'status'});
 let loading=false,loaded=false;
 const load=async()=>{
  if(loading||loaded)return;
  loading=true;content.textContent='Chargement…';
  try{
   const data=await api('/quality/'+recordingId+'/dossier');
   const fields=[['Client',data.client],['Téléphone',data.phone],['Wilaya',data.wilaya],['Produit demandé',data.product],
    ['Type d’emploi',data.emploi],['Statut',data.status],['Commercial',data.assigned_name]];
   content.replaceChildren(h('dl',{class:'crm-client-strip-fields'},
    fields.filter(([,value])=>value).map(([key,value])=>h('div',{},h('dt',{},key),h('dd',{},value)))),
    data.archived?h('p',{class:'muted'},'Fiche archivée'):'',
    !inline&&data.can_evaluate?h('button',{type:'button',onclick:()=>{
      closeDossier?.();qualityEval({id:recordingId},null);
    }},'Noter l’appel'):'');
   loaded=true;
  }catch(error){content.textContent=error.message;}
  finally{loading=false;}
 };
 if(inline){
  const panel=h('details',{class:'card'},h('summary',{},'Ouvrir la fiche client · '+label),content);
  panel.addEventListener('toggle',()=>{if(panel.open)load();});
  return panel;
 }
 return h('button',{type:'button',onclick:()=>{
  const close=()=>overlay.remove();
  closeDossier=close;
  const overlay=h('div',{class:'crm-dialog-bg'},h('section',{class:'crm-dialog',role:'dialog','aria-modal':'true','aria-label':label},
   h('div',{class:'bar'},h('h3',{},label),h('button',{type:'button',onclick:close},'Fermer')),content));
  overlay.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
  root.append(overlay);overlay.querySelector('button').focus();load();
 }},label);
}
// Onglets de la qualité : appels, conversations WhatsApp, objectifs de la semaine, délais de réponse.
function qualityTabs(tab){
 const tabs=[];
 if(me.can.quality)tabs.push(['calls','Appels'],['wa','WhatsApp']);
 if(me.can.quality||me.can.quality_scope)tabs.push(['targets','Objectifs']);
 if(me.can.quality_scope)tabs.push(['response','Délais de réponse']);
 if(me.can.satisfaction)tabs.push(['survey','Satisfaction']);
 return h('div',{class:'bar',role:'tablist'},tabs.map(([k,l])=>h('button',{role:'tab','aria-selected':String(k===tab),class:k===tab?'primary':'',onclick:()=>qualityPage(null,k)},l)));
}
function qualityQualificationSelect(){
 return h('select',{'aria-label':'Qualification du client'},h('option',{value:''},'Toutes les qualifications'),
  (me.statuses||[]).map(({key,label})=>h('option',{value:key},key==='nouveau'&&label==='Nouveau'?'Nouveau (non qualifié)':label)));
}
function qualityPage(focus,tab){
 tab=tab||(me.can.quality?'calls':(me.can.quality_scope?'targets':'survey'));
 if(tab==='survey')return qualitySurveyTab();
 if(tab==='wa')return qualityWaTab();
 if(tab==='targets')return qualityTargetsTab();
 if(tab==='response')return qualityResponseTab();
 if(!me.can.quality){
  show(h('h2',{},'Qualité'),qualityTabs(tab),me.can.quality_scope?qualityStatsCard():h('p',{class:'err'},'Accès refusé.'));
  return;
 }
 const msg=h('p',{class:'muted',role:'status'}),rows=h('div',{class:'crm-q-list'}),more=h('button',{hidden:true},'Plus');
 const agent=h('select',{'aria-label':'Commercial'},h('option',{value:''},'Tous les commerciaux')),state=h('select',{'aria-label':'État'},h('option',{value:'todo'},'À évaluer'),h('option',{value:'done'},'Évalués'),h('option',{value:''},'Tous'));
 const qualification=qualityQualificationSelect();
 const dir=h('select',{'aria-label':'Sens'},h('option',{value:''},'Entrants et sortants'),h('option',{value:'inbound'},'Entrants'),h('option',{value:'outbound'},'Sortants'));
 const from=h('input',{type:'date','aria-label':'Du'}),to=h('input',{type:'date','aria-label':'Au'}),min=h('select',{'aria-label':'Durée minimale'},h('option',{value:'30'},'30 s et plus'),h('option',{value:'60'},'1 min et plus'),h('option',{value:'0'},'Toutes durées'));
 let offset=0,grid=null,seq=0;
 const line=r=>{const row=h('article',{class:'crm-q-row'},h('div',{},h('strong',{},r.agent_name||'—'),h('span',{class:'muted'},' · '+(r.direction==='inbound'?'Entrant':'Sortant')+' · '+(r.started_at||'')+' · '+qDur(r.talk_duration)),h('div',{},qWho(r)),qualityDossier(r.id,r.prospect_id)),
   r.eval_id?(me.can.quality_scope?qBadge(Number(r.score),Number(r.eliminated)):h('span',{class:'muted'},'Évalué')):h('span',{class:'muted'},'À évaluer'),qAck(r.ack),h('button',{class:'primary',disabled:!!r.eval_id&&!me.can.quality_scope,onclick:()=>qualityEval(r,grid,()=>load(false))},r.eval_id?'Revoir':'Écouter et noter'));return row;};
 const load=async(append,sample)=>{const mine=++seq;if(!append){offset=0;rows.replaceChildren();}msg.textContent='Chargement…';
  try{const filters=sample?{sample}:{agent:agent.value,state:state.value,direction:dir.value,from:from.value,to:to.value,min:min.value,offset};
   const r=await api('/quality/calls?'+new URLSearchParams({...filters,qualification:qualification.value}));if(mine!==seq)return;
   grid=r.grid;if(agent.options.length===1)agent.append(...(r.agents||[]).map(a=>h('option',{value:a.uid},a.name)));
   rows.append(...r.rows.map(line));offset+=r.rows.length;more.hidden=!r.has_more;
   msg.textContent=sample?(r.rows.length+' appel(s) tirés au hasard (jusqu’à '+sample+' par commercial, 7 derniers jours, non évalués).'):(rows.children.length?'':'Aucun appel enregistré ne correspond.');}catch(e){msg.textContent=e.message;}};
 [agent,state,qualification,dir,from,to,min].forEach(e=>e.addEventListener('change',()=>load(false)));more.onclick=()=>load(true);
 show(h('h2',{},'Qualité'),qualityTabs('calls'),h('div',{class:'card'},h('p',{class:'muted'},'Appels enregistrés des commerciaux. Écoutez, notez avec la grille, ajoutez un commentaire : le commercial est prévenu et retrouve l’évaluation dans « Mes évaluations ».'),
  h('div',{class:'bar'},agent,state,qualification,dir,h('label',{},'Du ',from),h('label',{},'Au ',to),min,h('button',{type:'button',onclick:()=>load(false,5)},'🎲 Tirage : 5 par commercial')),msg,rows,more),me.can.quality_scope?qualityStatsCard():'');
 load(false);if(Number(focus)>0&&me.can.quality_scope)qualityEval({id:Number(focus)},null,()=>load(false));
}
async function qualityEval(r,grid,done){
 let cur=null;try{const x=await api('/quality/'+r.id);cur=x.evaluation;grid=x.grid;r=Object.assign({},r,x.recording||{});}catch(e){alert(e.message);return;}
 if(!grid)return;
 const old=cur?Object.fromEntries((cur.scores||[]).map((c,i)=>[c.label,c.value])):{};
 const audio=recAudio({controls:true,preload:'metadata',src:API+'/yeastar/recordings/'+r.id+'/audio','aria-label':'Enregistrement de l’appel'});
 const speed=h('select',{'aria-label':'Vitesse',onchange:()=>{audio.playbackRate=Number(speed.value);}},['1','1.25','1.5','2'].map(v=>h('option',{value:v},'×'+v)));
 const total=h('p',{class:'crm-q-total'}),msg=h('p',{class:'err',role:'status'});
 const inputs=qCriteriaInputs(grid,cur);
 const calc=()=>qCalc(inputs,total);
 inputs.forEach(x=>x.on(calc));calc();
 const comment=h('textarea',{rows:4,maxlength:4000,placeholder:'Commentaire pour le commercial : points forts, axes de progrès, moment de l’appel (ex. à 2 min 10 s)…','aria-label':'Commentaire'},cur?.comment||'');
 const internal=me.can.quality_internal?h('textarea',{rows:4,maxlength:4000},cur?.internal_comment||''):null;
 const close=()=>{audio.pause();dlg.remove();};
 const dlg=h('div',{class:'crm-dialog-bg'},h('section',{class:'crm-dialog crm-q-dialog',role:'dialog','aria-modal':'true','aria-label':'Évaluation qualité'},
  h('h3',{},'Évaluation · '+(r.agent_name||'')),h('p',{class:'muted'},(r.direction==='inbound'?'Appel entrant':'Appel sortant')+' · '+(r.started_at||'')+' · '+qDur(r.talk_duration)+' · '+qWho(r)),
  qualityDossier(r.id,r.prospect_id,true,r.full_dossier),h('div',{class:'bar'},audio,speed),recTranscript(r.id),cur&&Number(cur.ack)?h('p',{class:'crm-q-comment'},qAck(cur.ack),' Réponse du commercial le '+fmt(Number(cur.ack_at))+(cur.ack_comment?' : '+cur.ack_comment:'')):'',...inputs.map(x=>x.el),total,h('label',{},'Commentaire pour le commercial',comment),
  internal?h('label',{},'Commentaire interne',internal):'',msg,
  h('div',{class:'bar'},h('button',{class:'primary',onclick:async()=>{try{await api('/quality/'+r.id,{method:'POST',body:{values:inputs.map(x=>x.get()),notes:inputs.map(x=>x.note()),comment:comment.value,...(internal?{internal_comment:internal.value}:{})}});close();done&&done();}catch(e){msg.textContent=e.message;}}},'Enregistrer l’évaluation'),h('button',{onclick:close},'Annuler'))));
 root.append(dlg);
}
const fmtDay=ts=>ts?new Date(ts*1000).toLocaleDateString('fr-FR'):'—';
const fmtWait=s=>s==null?'—':(s>=3600?Math.floor(s/3600)+' h '+String(Math.floor(s%3600/60)).padStart(2,'0'):Math.round(s/60)+' min');
/** Qualité des conversations WhatsApp : conversations où un commercial a écrit (7 derniers jours par défaut), lecture et notation. */
function qualityWaTab(){
 const msg=h('p',{class:'muted',role:'status'}),rows=h('div',{class:'crm-q-list'}),more=h('button',{hidden:true},'Plus');
 const agent=h('select',{'aria-label':'Commercial'},h('option',{value:''},'Tous les commerciaux')),state=h('select',{'aria-label':'État'},h('option',{value:'todo'},'À évaluer'),h('option',{value:'done'},'Évaluées'),h('option',{value:''},'Toutes'));
 const qualification=qualityQualificationSelect();
 const from=h('input',{type:'date','aria-label':'Du'}),to=h('input',{type:'date','aria-label':'Au'});
 let offset=0,seq=0;
 const line=r=>h('article',{class:'crm-q-row'},h('div',{},h('strong',{},r.agent_name||'—'),h('span',{class:'muted'},' · '+r.messages+' message(s) · du '+fmtDay(Number(r.first_at))+' au '+fmtDay(Number(r.last_at))),
   h('div',{},[r.firstname,r.lastname].filter(Boolean).join(' ')||r.name||r.phone||'Client')),
  r.eval_id?(me.can.quality_scope?qBadge(Number(r.score),Number(r.eliminated)):h('span',{class:'muted'},'Évaluée')):h('span',{class:'muted'},'À évaluer'),qAck(r.ack),
  h('button',{class:'primary',disabled:!!r.eval_id&&!me.can.quality_scope,onclick:()=>qualityEvalWa(r,()=>load(false))},r.eval_id?'Revoir':'Lire et noter'));
 const load=async(append,sample)=>{const mine=++seq;if(!append){offset=0;rows.replaceChildren();}msg.textContent='Chargement…';
  try{const filters=sample?{sample}:{agent:agent.value,state:state.value,from:from.value,to:to.value,offset};
   const r=await api('/quality/wa?'+new URLSearchParams({...filters,qualification:qualification.value}));if(mine!==seq)return;
   if(agent.options.length===1)agent.append(...(r.agents||[]).map(a=>h('option',{value:a.uid},a.name)));
   rows.append(...r.rows.map(line));offset+=r.rows.length;more.hidden=!r.has_more;
   msg.textContent=sample?(r.rows.length+' conversation(s) tirées au hasard (jusqu’à '+sample+' par commercial, 7 derniers jours, non évaluées).'):(rows.children.length?'':'Aucune conversation ne correspond.');}catch(e){msg.textContent=e.message;}};
 [agent,state,qualification,from,to].forEach(e=>e.addEventListener('change',()=>load(false)));more.onclick=()=>load(true);
 show(h('h2',{},'Qualité'),qualityTabs('wa'),h('div',{class:'card'},h('p',{class:'muted'},'Conversations WhatsApp où un commercial a répondu. Lisez les messages de la période, notez avec la grille WhatsApp, ajoutez un commentaire : le commercial le retrouve dans « Mes évaluations ».'),
  h('div',{class:'bar'},agent,state,qualification,h('label',{},'Du ',from),h('label',{},'Au ',to),h('button',{type:'button',onclick:()=>load(false,2)},'🎲 Tirage : 2 par commercial')),msg,rows,more));
 load(false);
}
async function qualityEvalWa(r,done){
 let x;try{x=await api('/quality/wa/'+r.conv_id+'?'+new URLSearchParams({agent:r.user_id||r.agent_uid,from:r.first_at||r.period_from,to:r.last_at||r.period_to,...(r.eval_id?{id:r.eval_id}:{})}));}catch(e){alert(e.message);return;}
 const cur=x.evaluation,grid=x.grid,old=cur?Object.fromEntries((cur.scores||[]).map(c=>[c.label,c.value])):{};
 const total=h('p',{class:'crm-q-total'}),msg=h('p',{class:'err',role:'status'});
 const inputs=qCriteriaInputs(grid,cur);
 const calc=()=>qCalc(inputs,total);
 inputs.forEach(x=>x.on(calc));calc();
 const c=x.conversation,who=[c.firstname,c.lastname].filter(Boolean).join(' ')||c.name||c.phone||'Client';
 const thread=h('div',{class:'crm-q-thread',style:'max-height:45vh;overflow:auto'},x.messages.map(m=>h('div',{class:'crm-q-msg '+(m.direction==='in'?'is-in':'is-out')+(m.user_id===x.agent?' is-agent':''),
   style:'margin:6px 0;padding:6px 8px;border-radius:8px;'+(m.direction==='in'?'background:var(--color-background-dark)':'margin-left:15%;background:var(--color-primary-element-light)')+(m.user_id===x.agent?';outline:2px solid var(--color-primary-element)':'')},
  h('small',{class:'muted'},(m.direction==='in'?who:(m.user_id==='auto'?'Robot':m.author_name||m.user_id))+' · '+fmt(Number(m.created_at))),
  h('div',{dir:'auto',style:'white-space:pre-wrap'},m.type==='text'||!m.type?m.body:'['+m.type+'] '+(m.body||'')))));
 const comment=h('textarea',{rows:4,maxlength:4000,placeholder:'Commentaire pour le commercial : points forts, axes de progrès, message concerné…','aria-label':'Commentaire'},cur?.comment||'');
 const internal=me.can.quality_internal?h('textarea',{rows:3,maxlength:4000},cur?.internal_comment||''):null;
 const close=()=>dlg.remove();
 const dlg=h('div',{class:'crm-dialog-bg'},h('section',{class:'crm-dialog crm-q-dialog',role:'dialog','aria-modal':'true','aria-label':'Évaluation WhatsApp'},
  h('h3',{},'Évaluation WhatsApp · '+x.agent_name),h('p',{class:'muted'},who+' · messages du '+fmtDay(x.from)+' au '+fmtDay(x.to)+' (et la veille pour le contexte). Les messages du commercial évalué sont encadrés.'),
  thread,cur&&Number(cur.ack)?h('p',{class:'crm-q-comment'},qAck(cur.ack),' Réponse du commercial le '+fmt(Number(cur.ack_at))+(cur.ack_comment?' : '+cur.ack_comment:'')):'',...inputs.map(i=>i.el),total,
  h('label',{},'Commentaire pour le commercial',comment),internal?h('label',{},'Commentaire interne',internal):'',msg,
  h('div',{class:'bar'},h('button',{class:'primary',onclick:async()=>{try{await api('/quality/wa/'+r.conv_id,{method:'POST',body:{agent:x.agent,from:x.from,to:x.to,id:cur?.id||0,values:inputs.map(i=>i.get()),notes:inputs.map(i=>i.note()),comment:comment.value,...(internal?{internal_comment:internal.value}:{})}});close();done&&done();}catch(e){msg.textContent=e.message;}}},'Enregistrer l’évaluation'),h('button',{onclick:close},'Annuler'))));
 root.append(dlg);
}
/** Objectifs d'évaluation de la semaine (dimanche → samedi) : fait / à faire par commercial, pour les appels et WhatsApp. */
async function qualityTargetsTab(){
 const out=h('div',{},skel()),msg=h('p',{role:'status'});
 show(h('h2',{},'Qualité'),qualityTabs('targets'),h('div',{class:'card'},h('p',{class:'muted'},'Évaluations faites cette semaine par commercial, comparées à l’objectif. Utilisez les tirages au hasard des onglets Appels et WhatsApp pour évaluer tout le monde équitablement.'),msg,out));
 try{
  const r=await api('/quality/targets');
  const call=h('input',{type:'number',min:0,max:50,value:r.targets.call,style:'width:5em','aria-label':'Appels par commercial et par semaine','data-no-group':''});
  const wa=h('input',{type:'number',min:0,max:50,value:r.targets.wa,style:'width:5em','aria-label':'Conversations par commercial et par semaine','data-no-group':''});
  const cell=(done,target)=>h('td',{class:'crm-num','data-sort':done},(done>=target?'✔ ':'')+done+' / '+target);
  const rows=r.rows.map(a=>{const late=Math.max(0,r.targets.call-a.call)+Math.max(0,r.targets.wa-a.wa);
   return h('tr',{},h('td',{},a.name),cell(a.call,r.targets.call),cell(a.wa,r.targets.wa),h('td',{'data-sort':late},late?h('span',{class:'err'},late+' à faire'):'✔ Objectif atteint'));});
  const ok=r.rows.filter(a=>a.call>=r.targets.call&&a.wa>=r.targets.wa).length;
  out.replaceChildren(
   r.can_edit?h('form',{class:'bar',onsubmit:async e=>{e.preventDefault();try{await api('/quality/targets',{method:'POST',body:{call:call.valueAsNumber||0,wa:wa.valueAsNumber||0}});qualityTargetsTab();}catch(err){msg.textContent=err.message;}}},
    h('label',{},'Objectif par commercial et par semaine : ',call,' appel(s)'),h('label',{},wa,' conversation(s) WhatsApp'),h('button',{type:'submit'},'Enregistrer')):
    h('p',{},'Objectif par commercial et par semaine : '+r.targets.call+' appel(s) et '+r.targets.wa+' conversation(s) WhatsApp.'),
   h('p',{class:'muted'},'Semaine du '+new Date(r.week_start+'T00:00:00').toLocaleDateString('fr-FR')+' · '+ok+' commercial(aux) sur '+r.rows.length+' à jour.'),
   h('div',{class:'crm-table-wrap'},h('table',{class:'t'},h('thead',{},h('tr',{},['Commercial','Appels évalués','Conversations évaluées','À faire'].map(x=>h('th',{scope:'col'},x)))),h('tbody',{},rows))));
 }catch(e){out.replaceChildren();msg.textContent=e.message;}
}
/** Délais de réponse WhatsApp par commercial (heures ouvrées), clients en attente, appels manqués non rappelés. */
async function qualityResponseTab(){
 const out=h('div',{},skel()),msg=h('p',{role:'status'});
 show(h('h2',{},'Qualité'),qualityTabs('response'),h('div',{class:'card'},h('p',{class:'muted'},'Délai entre le message d’un client et la réponse d’un conseiller, compté en heures ouvrées (dimanche au jeudi et samedi, 8 h 30 – 16 h 30). Un client sans réponse depuis 2 heures ouvrées déclenche une alerte aux superviseurs.'),msg,out));
 try{
  const r=await api('/quality/response');
  const trend=(a,b)=>a==null||b==null?'':(a<b?' ▼':a>b?' ▲':'');
  const rows=r.rows.map(a=>{const c=a.current||{},p=a.previous||{};
   return h('tr',{},h('td',{},a.name),h('td',{class:'crm-num','data-sort':c.replies||0},String(c.replies||0)),
    h('td',{class:'crm-num','data-sort':c.avg??-1},fmtWait(c.avg)+trend(c.avg,p.avg)),h('td',{class:'crm-num','data-sort':p.avg??-1},fmtWait(p.avg)),
    h('td',{class:'crm-num','data-sort':c.median??-1},fmtWait(c.median)),h('td',{class:'crm-num','data-sort':c.within_hour??-1},c.within_hour==null?'—':c.within_hour+' %'),
    h('td',{class:'crm-num','data-sort':a.waiting},a.waiting?h('span',{class:'err'},String(a.waiting)):'0'),
    h('td',{class:'crm-num','data-sort':a.missed_open},a.missed_open?h('span',{class:'err'},a.missed_open+' / '+a.missed):'0 / '+a.missed));});
  out.replaceChildren(h('div',{class:'crm-table-wrap'},h('table',{class:'t'},h('thead',{},h('tr',{},['Commercial','Réponses (7 j)','Délai moyen (7 j)','Délai moyen (semaine précédente)','Délai médian','Répondu en moins d’1 h','Clients en attente > 2 h','Appels manqués non rappelés (7 j)'].map(x=>h('th',{scope:'col'},x)))),h('tbody',{},rows))),
   h('h3',{},'Clients sans réponse depuis plus de 2 heures ouvrées'),
   r.waiting.length?h('div',{class:'crm-table-wrap'},h('table',{class:'t'},h('thead',{},h('tr',{},['Client','Attente','Commercial',''].map(x=>h('th',{scope:'col'},x)))),
    h('tbody',{},r.waiting.map(w=>h('tr',{},h('td',{},w.name||w.phone||'Client'),h('td',{class:'crm-num','data-sort':w.wait},fmtWait(w.wait)),h('td',{},w.owner_name||'Non attribuée'),h('td',{},h('a',{href:'#wa='+w.conv_id},'Ouvrir'))))))):
    h('p',{class:'muted'},'Aucun client en attente. 👍'));
 }catch(e){out.replaceChildren();msg.textContent=e.message;}
}
/** Enquête de satisfaction WhatsApp : réglages (questions fr / ar, délai, intervalle) et notes par commercial. */
async function qualitySurveyTab(){
 const out=h('div',{},skel()),msg=h('p',{role:'status'});
 const from=h('input',{type:'date','aria-label':'Du'}),to=h('input',{type:'date','aria-label':'Au'});
 show(h('h2',{},'Qualité'),qualityTabs('survey'),out);
 const stars=v=>v==null?'—':v.toLocaleString('fr-FR',{maximumFractionDigits:2})+' / 5 '+'★'.repeat(Math.round(v));
 const load=async()=>{
  try{
   const r=await api('/wa-survey?'+new URLSearchParams({from:from.value,to:to.value}));
   from.value=r.from;to.value=r.to;
   const s=r.settings,res=r.results;
   const enabled=h('input',{type:'checkbox',checked:s.enabled});
   const delay=h('input',{type:'number',min:15,max:1380,value:s.delay,style:'width:6em','aria-label':'Délai en minutes','data-no-group':''});
   const cooldown=h('input',{type:'number',min:1,max:365,value:s.cooldown,style:'width:5em','aria-label':'Intervalle en jours','data-no-group':''});
   const qs=h('div');
   const addQ=(q={fr:'',ar:''})=>{const fr=h('textarea',{rows:2,maxlength:600,'aria-label':'Question en français'},q.fr),ar=h('textarea',{rows:2,maxlength:600,dir:'rtl','aria-label':'Question en arabe'},q.ar);
    const box=h('fieldset',{class:'crm-bank-settings'},h('legend',{},'Question'),h('label',{},'Français ',fr),h('label',{},'Arabe ',ar),h('button',{type:'button',onclick:()=>{if(qs.children.length>1)box.remove();}},'✕ Retirer'));
    box.read=()=>({fr:fr.value,ar:ar.value});qs.append(box);};
   s.questions.forEach(addQ);
   const thFr=h('textarea',{rows:2,maxlength:600,'aria-label':'Remerciement en français'},s.thanks.fr),thAr=h('textarea',{rows:2,maxlength:600,dir:'rtl','aria-label':'Remerciement en arabe'},s.thanks.ar);
   const form=h('form',{class:'card',onsubmit:async e=>{e.preventDefault();msg.textContent='…';
     try{await api('/wa-survey',{method:'POST',body:{enabled:enabled.checked,delay:delay.valueAsNumber||30,cooldown:cooldown.valueAsNumber||30,questions:[...qs.children].map(b=>b.read()),thanks:{fr:thFr.value,ar:thAr.value}}});msg.textContent='✔ Enquête enregistrée.';}
     catch(err){msg.textContent=err.message;}}},
    h('h3',{},'Réglages de l’enquête'),
    h('label',{},enabled,' Enquête activée'),
    h('div',{class:'bar'},h('label',{},'Envoyée ',delay,' minutes après la fin de l’échange (dernier message du commercial, sans réponse du client)'),h('label',{},'Pas plus d’une enquête tous les ',cooldown,' jours par client')),
    h('p',{class:'muted'},'1 à 3 questions, notées de 1 à 5 par le client. Le nom du commercial n’est jamais communiqué au client : {conseiller} devient « notre conseiller » / « مستشارنا ». La langue suit celle du client (arabe ou darija → arabe, sinon français). Envoi de 8 h à 20 h, sauf le vendredi, tant que WhatsApp autorise la réponse (moins de 24 h après le dernier message du client).'),
    qs,h('button',{type:'button',onclick:()=>{if(qs.children.length<3)addQ();}},'+ Ajouter une question (3 au plus)'),
    h('h4',{},'Remerciement après la dernière réponse'),h('label',{},'Français ',thFr),h('label',{},'Arabe ',thAr),
    h('div',{class:'bar'},h('button',{type:'submit',class:'primary'},'Enregistrer')),msg);
   const kpi=(label,value)=>h('div',{class:'card',title:label==='Taux de réponse'?'Part des enquêtes envoyées auxquelles le client a répondu.':tip(label)},h('div',{class:'muted'},label),h('strong',{style:'font-size:1.4em'},value));
   const rate=res.sent?Math.round(100*res.answered/res.sent)+' %':'—';
   out.replaceChildren(form,h('div',{class:'card'},h('h3',{},'Résultats'),h('div',{class:'bar'},h('label',{},'Du ',from),h('label',{},'Au ',to)),
    h('div',{class:'bar'},kpi('Enquêtes envoyées',String(res.sent)),kpi('Réponses',String(res.answered)),kpi('Taux de réponse',rate),kpi('Note moyenne',stars(res.avg))),
    res.questions.length>1?h('p',{},res.questions.map((v,i)=>'Question '+(i+1)+' : '+stars(v)).join(' · ')):'',
    h('div',{class:'crm-table-wrap'},h('table',{class:'t'},h('thead',{},h('tr',{},['Commercial','Enquêtes','Réponses','Taux de réponse','Note moyenne'].map(x=>h('th',{scope:'col'},x)))),
     h('tbody',{},res.agents.map(a=>h('tr',{},h('td',{},a.name),h('td',{class:'crm-num'},String(a.sent)),h('td',{class:'crm-num'},String(a.answered)),
      h('td',{class:'crm-num','data-sort':a.rate},a.rate+' %'),h('td',{class:'crm-num','data-sort':a.avg??-1},stars(a.avg))))))),
    h('h4',{},'Dernières réponses'),res.recent.length?h('ul',{},res.recent.map(x=>h('li',{},fmt(x.at)+' · '+(x.name||'Client')+' · '+x.agent_name+' : '+x.answers.join(' / ')+' ',h('a',{href:'#wa='+x.conv_id},'Ouvrir')))):h('p',{class:'muted'},'Aucune réponse sur la période.')));
  }catch(e){out.replaceChildren(h('p',{class:'err'},e.message));}
 };
 from.addEventListener('change',load);to.addEventListener('change',load);
 load();
}
/* ---- Statistiques → Mes analyses : graphiques construits par glisser-déposer (droit « analytics », Call CRM 0.60.0) ---- */
const ANA_COLORS = ['#2563eb', '#16a34a', '#f97316', '#9333ea', '#dc2626', '#0891b2', '#ca8a04', '#db2777', '#4f46e5', '#65a30d', '#0d9488', '#78716c'];
const svgEl = (t, a = {}, ...c) => { const e = document.createElementNS('http://www.w3.org/2000/svg', t); for (const [k, v] of Object.entries(a)) if (v !== null && v !== undefined) e.setAttribute(k, v); for (const x of c.flat()) e.append(x instanceof Node ? x : document.createTextNode(x ?? '')); return e; };
const anaFmt = (v, unit) => v == null ? '—' : Number(v).toLocaleString('fr-FR', {maximumFractionDigits: 1}) + (unit === '%' ? ' %' : unit === 'min' ? ' min' : unit === '/100' ? ' / 100' : '');
/** Période → dates (AAAA-MM-JJ, heure locale). */
function anaPeriod(p, from, to) {
  const d = x => new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 10), now = new Date(), day = n => new Date(now.getFullYear(), now.getMonth(), now.getDate() - n);
  return {today: [d(now), d(now)], '7': [d(day(6)), d(now)], '30': [d(day(29)), d(now)], '90': [d(day(89)), d(now)],
    month: [d(new Date(now.getFullYear(), now.getMonth(), 1)), d(now)], lastmonth: [d(new Date(now.getFullYear(), now.getMonth() - 1, 1)), d(new Date(now.getFullYear(), now.getMonth(), 0))],
    year: [d(new Date(now.getFullYear(), 0, 1)), d(now)], custom: [from || d(now), to || d(now)]}[p] || [d(now), d(now)];
}

/** Infobulle qui suit la souris (ou le doigt) sur les éléments d'un graphique portant data-tip : série, catégorie et valeur. */
function anaTips(node) {
  const bubble = h('div', {class:'crm-ana-tip', role:'tooltip', hidden: true}), box = h('div', {class:'crm-ana-tipwrap'}, node, bubble);
  const move = e => {
    const t = e.target.closest?.('[data-tip]');
    if (!t || !box.contains(t)) { bubble.hidden = true; return; }
    const r = box.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    bubble.textContent = t.getAttribute('data-tip'); bubble.hidden = false;
    bubble.style.left = Math.min(x + 14, Math.max(0, r.width - bubble.offsetWidth - 4)) + 'px'; bubble.style.top = Math.max(0, y - bubble.offsetHeight - 10) + 'px';
  };
  box.addEventListener('pointermove', move); box.addEventListener('pointerdown', move); box.addEventListener('pointerleave', () => { bubble.hidden = true; });
  return box;
}

/** Dessin SVG d'un résultat (barres, empilées, courbe, aire, camembert, anneau, carte de chaleur), ou tableau / chiffres clés. */
function anaChart(r, chart) {
  const S = r.series, X = r.x, unit = S[0]?.unit || '';
  if (!S.length || (!X.length && chart !== 'kpi')) return h('p', {class:'muted'}, 'Aucune donnée pour ces critères.');
  if (chart === 'kpi') return h('div', {class:'crm-ana-kpis'}, r.totals.map((t, i) => h('div', {class:'crm-ana-kpi', style:'border-top:4px solid ' + ANA_COLORS[i % 12]}, h('span', {}, t.label), h('strong', {}, anaFmt(t.value, t.unit)))));
  if (chart === 'table') {
    let sort = {k: -1, d: 'asc'};
    const wrap = h('div', {class:'crm-table-wrap'});
    const paint = () => {
      const idx = X.map((_, i) => i);
      if (sort.k >= 0) idx.sort((a, b) => ((S[sort.k].data[a] ?? -Infinity) - (S[sort.k].data[b] ?? -Infinity)) * (sort.d === 'asc' ? 1 : -1));
      else if (sort.d === 'desc') idx.reverse();
      const change = k => { const key = Number(k); sort = {k: key, d: sort.k === key && sort.d === 'asc' ? 'desc' : 'asc'}; paint(); };
      wrap.replaceChildren(h('table', {class:'crm-table'},
        h('thead', {}, h('tr', {}, sortableHeading(r.xLabel || 'Catégorie', '-1', String(sort.k), sort.d, change), S.map((s, i) => sortableHeading(s.label, String(i), String(sort.k), sort.d, change)))),
        h('tbody', {}, idx.map(i => h('tr', {}, h('th', {scope:'row'}, X[i]), S.map(s => h('td', {class:'crm-num'}, anaFmt(s.data[i], s.unit))))))));
    };
    paint();
    return wrap;
  }
  const W = 860, H = 380, L = 64, R = 16, T = 16, B = X.length > 8 ? 96 : 44, cw = W - L - R, ch = H - T - B;
  const svg = svgEl('svg', {viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'img', 'aria-label': S.map(s => s.label).join(', '), class: 'crm-ana-svg'});
  const tip = (node, text) => { node.setAttribute('data-tip', text); return node; };
  if (chart === 'pie' || chart === 'donut') {
    // Une mesure par catégorie ; avec plusieurs mesures sans axe, une part par mesure.
    const parts = X.length > 1 || S.length === 1 ? X.map((l, i) => [l, Number(S[0].data[i]) || 0]) : S.map(s => [s.label, Number(s.data[0]) || 0]);
    const total = parts.reduce((a, [, v]) => a + Math.max(0, v), 0) || 1, cx = 230, cy = H / 2, rad = 150;
    let a0 = -Math.PI / 2;
    parts.forEach(([label, v], i) => {
      const a1 = a0 + 2 * Math.PI * Math.max(0, v) / total, big = a1 - a0 > Math.PI ? 1 : 0;
      const p = (a, r) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
      const [x0, y0] = p(a0, rad), [x1, y1] = p(a1, rad);
      const d = parts.length === 1 ? `M${cx - rad},${cy}a${rad},${rad} 0 1,0 ${2 * rad},0a${rad},${rad} 0 1,0 ${-2 * rad},0` : `M${cx},${cy}L${x0},${y0}A${rad},${rad} 0 ${big},1 ${x1},${y1}Z`;
      svg.append(tip(svgEl('path', {d, fill: ANA_COLORS[i % 12], stroke: 'var(--color-main-background,#fff)', 'stroke-width': 2}), `${label} : ${anaFmt(v, unit)} (${Math.round(100 * v / total)} %)`));
      if (i < 14) svg.append(svgEl('rect', {x: 430, y: 24 + i * 24, width: 14, height: 14, fill: ANA_COLORS[i % 12]}), svgEl('text', {x: 452, y: 36 + i * 24, class: 'crm-ana-legend'}, `${label} · ${anaFmt(v, unit)} (${Math.round(100 * v / total)} %)`));
      a0 = a1;
    });
    if (chart === 'donut') svg.append(svgEl('circle', {cx, cy, r: 78, fill: 'var(--color-main-background,#fff)'}), svgEl('text', {x: cx, y: cy + 8, 'text-anchor': 'middle', class: 'crm-ana-total'}, anaFmt(total, unit)));
    return anaTips(svg);
  }
  if (chart === 'heatmap') {
    // Axe en colonnes, série en lignes, intensité de la couleur selon la valeur.
    const max = Math.max(1, ...S.flatMap(s => s.data.map(v => Number(v) || 0))), rowH = Math.min(40, ch / Math.max(1, S.length)), colW = cw / X.length;
    const hm = svgEl('svg', {viewBox: `0 0 ${W} ${T + S.length * rowH + B}`, width: '100%', role: 'img', 'aria-label': 'Carte de chaleur', class: 'crm-ana-svg'});
    S.forEach((s, j) => {
      hm.append(svgEl('text', {x: L - 6, y: T + j * rowH + rowH / 2 + 4, 'text-anchor': 'end', class: 'crm-ana-axis'}, s.label.slice(0, 12)));
      s.data.forEach((v, i) => {
        const k = (Number(v) || 0) / max;
        hm.append(tip(svgEl('rect', {x: L + i * colW + 1, y: T + j * rowH + 1, width: Math.max(1, colW - 2), height: rowH - 2, rx: 3, fill: `rgba(37,99,235,${0.06 + 0.94 * k})`}), `${s.label} · ${X[i]} : ${anaFmt(v, s.unit)}`));
        if (colW > 34 && v) hm.append(svgEl('text', {x: L + i * colW + colW / 2, y: T + j * rowH + rowH / 2 + 4, 'text-anchor': 'middle', class: 'crm-ana-cell', fill: k > 0.55 ? '#fff' : 'currentColor'}, anaFmt(v, '')));
      });
    });
    X.forEach((l, i) => hm.append(svgEl('text', {x: L + i * colW + colW / 2, y: T + S.length * rowH + 16, 'text-anchor': X.length > 8 ? 'end' : 'middle', transform: X.length > 8 ? `rotate(-40 ${L + i * colW + colW / 2} ${T + S.length * rowH + 16})` : null, class: 'crm-ana-axis'}, String(l).slice(0, 16))));
    return anaTips(hm);
  }
  // Barres, barres empilées, courbe, aire : axe des valeurs, graduations et légende.
  const stacked = chart === 'stacked';
  const tops = X.map((_, i) => stacked ? S.reduce((a, s) => a + Math.max(0, Number(s.data[i]) || 0), 0) : Math.max(0, ...S.map(s => Number(s.data[i]) || 0)));
  const max = Math.max(1, ...tops), step = Math.pow(10, Math.floor(Math.log10(max))), top = Math.ceil(max / step) * step, y = v => T + ch - ch * v / top;
  for (let k = 0; k <= 4; k++) { const v = top * k / 4; svg.append(svgEl('line', {x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'crm-ana-grid'}), svgEl('text', {x: L - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'crm-ana-axis'}, anaFmt(v, ''))); }
  const band = cw / X.length;
  X.forEach((l, i) => { const cx = L + band * i + band / 2; if (X.length <= 40 || i % Math.ceil(X.length / 40) === 0) svg.append(svgEl('text', {x: cx, y: T + ch + 16, 'text-anchor': X.length > 8 ? 'end' : 'middle', transform: X.length > 8 ? `rotate(-40 ${cx} ${T + ch + 16})` : null, class: 'crm-ana-axis'}, String(l).slice(0, 18))); });
  if (chart === 'line' || chart === 'area') {
    S.forEach((s, j) => {
      const pts = s.data.map((v, i) => [L + band * i + band / 2, y(Number(v) || 0)]);
      if (chart === 'area') svg.append(svgEl('path', {d: `M${pts[0][0]},${y(0)}` + pts.map(([a, b]) => `L${a},${b}`).join('') + `L${pts[pts.length - 1][0]},${y(0)}Z`, fill: ANA_COLORS[j % 12], 'fill-opacity': 0.18}));
      svg.append(svgEl('polyline', {points: pts.map(p => p.join(',')).join(' '), fill: 'none', stroke: ANA_COLORS[j % 12], 'stroke-width': 2.5}));
      pts.forEach(([a, b], i) => svg.append(svgEl('circle', {cx: a, cy: b, r: 3.5, fill: ANA_COLORS[j % 12]}), tip(svgEl('circle', {cx: a, cy: b, r: 11, fill: 'transparent', class: 'crm-ana-hit'}), `${s.label} · ${X[i]} : ${anaFmt(s.data[i], s.unit)}`)));
    });
  } else {
    const inner = band * 0.8, bw = stacked ? inner : inner / S.length;
    X.forEach((_, i) => {
      let base = 0;
      S.forEach((s, j) => {
        const v = Math.max(0, Number(s.data[i]) || 0), x0 = L + band * i + band * 0.1 + (stacked ? 0 : j * bw);
        const y1 = y(base + v), hgt = y(base) - y1;
        svg.append(tip(svgEl('rect', {x: x0, y: y1, width: Math.max(1, bw - 1), height: Math.max(0, hgt), rx: 2, fill: ANA_COLORS[j % 12]}), `${s.label} · ${X[i]} : ${anaFmt(s.data[i], s.unit)}`));
        if (stacked) base += v;
      });
    });
  }
  const legend = S.length > 1 ? h('p', {class:'crm-ana-legend-row'}, S.map((s, j) => h('span', {}, h('i', {style:'background:' + ANA_COLORS[j % 12]}), s.label))) : '';
  return anaTips(h('div', {}, svg, legend));
}

/** Copie autonome d'un graphique SVG (couleurs et polices écrites en dur) pour l'export PNG / PDF, hors feuille de style. */
function anaStandalone(svg) {
  const c = svg.cloneNode(true), dark = '#1f2937';
  c.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  c.querySelectorAll('text').forEach(t => { t.setAttribute('font-family', 'Arial, Helvetica, sans-serif'); t.setAttribute('font-size', t.classList.contains('crm-ana-total') ? '20' : '12'); if (!t.getAttribute('fill') || t.getAttribute('fill') === 'currentColor') t.setAttribute('fill', dark); });
  c.querySelectorAll('.crm-ana-grid').forEach(l => l.setAttribute('stroke', '#e5e7eb'));
  c.querySelectorAll('[fill^="var("],[stroke^="var("]').forEach(n => { if ((n.getAttribute('fill') || '').startsWith('var(')) n.setAttribute('fill', '#fff'); if ((n.getAttribute('stroke') || '').startsWith('var(')) n.setAttribute('stroke', '#fff'); });
  return c;
}
const anaSlug = s => (s || 'analyse').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 60) || 'analyse';
const anaSave = (dataUrl, name) => { if (window.CRMApp?.saveFile) { window.CRMApp.saveFile(dataUrl, name); return; } const a = h('a', {href: dataUrl, download: name}); document.body.append(a); a.click(); a.remove(); };
/** Export d'un résultat : image PNG (graphiques SVG), classeur Excel (toutes les valeurs), PDF par l'impression du navigateur. */
async function anaExport(kind, title, node, r) {
  const svg = node.querySelector('svg');
  if (kind === 'png') {
    if (!svg) throw new Error('Export image disponible pour les graphiques (pas pour le tableau ni les chiffres clés).');
    const box = svg.viewBox.baseVal, scale = 2, img = new Image();
    const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(anaStandalone(svg)));
    await new Promise((ok, ko) => { img.onload = ok; img.onerror = () => ko(new Error('Image impossible à produire.')); img.src = url; });
    const canvas = h('canvas', {width: box.width * scale, height: (box.height + 40) * scale}), g = canvas.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height); g.scale(scale, scale);
    g.fillStyle = '#111827'; g.font = 'bold 16px Arial'; g.fillText(title, 12, 24); g.drawImage(img, 0, 36, box.width, box.height);
    anaSave(canvas.toDataURL('image/png'), anaSlug(title) + '.png');
  } else if (kind === 'xlsx') {
    const X = window.XLSX; if (!X) throw new Error('Export Excel indisponible.');
    const rows = [[r.xLabel || 'Catégorie', ...r.series.map(s => s.label + (s.unit === '%' ? ' (%)' : s.unit === 'min' ? ' (min)' : ''))], ...r.x.map((l, i) => [l, ...r.series.map(s => s.data[i] ?? '')]),
      [], ['Total', ...r.totals.map(t => t.label + ' : ' + anaFmt(t.value, t.unit))]];
    const book = X.utils.book_new(); X.utils.book_append_sheet(book, X.utils.aoa_to_sheet(rows), 'Analyse');
    anaSave('data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,' + X.write(book, {bookType: 'xlsx', type: 'base64'}), anaSlug(title) + '.xlsx');
  } else anaPrint(title, [[title, node]]);
}
/** Impression / PDF d'un ou plusieurs graphiques (navigateur : « Enregistrer au format PDF »). */
function anaPrint(title, parts) {
  const w = window.open('', '_blank'); if (!w) throw new Error('Autorisez les fenêtres pour imprimer.');
  const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const body = parts.map(([t, node]) => { const c = node.cloneNode(true); c.querySelectorAll('svg').forEach(s => s.replaceWith(anaStandalone(s))); c.querySelectorAll('button').forEach(b => b.replaceWith(b.textContent.replace(/[▲▼⇅]/g, '').trim())); return `<section style="break-inside:avoid;margin:0 0 18px"><h2 style="font-size:16px;margin:0 0 6px">${esc(t)}</h2>${c.innerHTML}</section>`; }).join('');
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font-family:Arial,sans-serif;color:#111827;margin:16px}table{border-collapse:collapse;font-size:12px}td,th{border-bottom:1px solid #e5e7eb;padding:4px 8px;text-align:right}th:first-child,td:first-child{text-align:left}.crm-ana-kpis{display:flex;flex-wrap:wrap;gap:10px}.crm-ana-kpi{border:1px solid #ddd;border-radius:8px;padding:10px;min-width:160px;display:flex;flex-direction:column}.crm-ana-kpi strong{font-size:22px}.crm-ana-legend-row{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12px}.crm-ana-legend-row i{display:inline-block;width:10px;height:10px;margin-right:4px}svg{max-width:100%;height:auto}</style></head><body><h1 style="font-size:20px">${esc(title)}</h1><p style="color:#6b7280;font-size:12px">Call CRM · ${new Date().toLocaleString('fr-FR')}</p>${body}</body></html>`);
  w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
}
const anaExportBar = (title, node, getResult, msg) => h('div', {class:'bar crm-ana-export'}, [['png', '🖼 Image PNG'], ['xlsx', '📊 Excel'], ['pdf', '🖨 PDF']].map(([k, t]) =>
  h('button', {type:'button', onclick: async () => { try { const r = getResult(); if (!r) throw new Error('Calculez d’abord le graphique.'); await anaExport(k, title(), node, r); } catch (e) { msg.textContent = e.message; } }}, t)));

async function analysesPage(view = 'build') {
  if (!me.can.analytics) { show(h('p', {class:'err'}, 'Accès refusé.')); return; }
  show(h('h2', {}, 'Mes analyses'), skel());
  let cat;
  try { cat = await api('/analytics'); } catch (e) { show(h('h2', {}, 'Mes analyses'), h('p', {class:'err'}, e.message)); return; }
  const M = Object.fromEntries(cat.measures.map(m => [m.key, m])), D = Object.fromEntries(cat.dims.map(d => [d.key, d])), DS = Object.fromEntries(cat.datasets.map(d => [d.key, d]));
  const state = {measures: [], x: '', series: '', filters: {}, chart: 'bar', period: 'month', from: '', to: ''};
  let saved = cat.saved || [], shared = cat.shared || [], board = cat.board || [], current = null, last = null, timer = 0;
  const msg = h('p', {class:'muted', role:'status', 'aria-live':'polite'}), out = h('div', {class:'crm-ana-out'}), totals = h('div', {class:'crm-ana-totals'});
  const dataset = () => state.measures.length ? M[state.measures[0]].dataset : '';
  const allowedDim = k => !dataset() || DS[dataset()].dims.includes(k);
  const run = () => { clearTimeout(timer); timer = setTimeout(calc, 150); };
  const query = async cfg => { const [from, to] = anaPeriod(cfg.period, cfg.from, cfg.to); const r = await api('/analytics/query', {method: 'POST', body: {measures: cfg.measures, x: cfg.x, series: cfg.series, from, to, filters: cfg.filters || {}}}); r.xLabel = cfg.x ? D[cfg.x]?.label : ''; r.from = from; r.to = to; return r; };
  const calc = async () => {
    paint();
    if (!state.measures.length) { last = null; out.replaceChildren(h('p', {class:'muted'}, 'Glissez une mesure dans « Valeurs », puis une dimension dans « Axe ».')); totals.replaceChildren(); msg.textContent = ''; return; }
    msg.textContent = 'Calcul…';
    try {
      const r = await query(state);
      last = r;
      out.replaceChildren(anaChart(r, state.chart));
      totals.replaceChildren(...r.totals.map(t => h('span', {}, t.label + ' : ', h('strong', {}, anaFmt(t.value, t.unit)))));
      msg.textContent = `Du ${r.from.split('-').reverse().join('/')} au ${r.to.split('-').reverse().join('/')} · ${r.rows.toLocaleString('fr-FR')} ligne(s) analysée(s)` + (r.truncated ? ' · les 60 premières catégories sont affichées' : '');
    } catch (e) { last = null; out.replaceChildren(h('p', {class:'err'}, e.message)); msg.textContent = ''; }
  };
  // Dépôt d'un champ dans une zone (glisser-déposer ou clic).
  const put = (zone, kind, key) => {
    if (zone === 'measures') {
      if (kind !== 'measure') return;
      if (dataset() && M[key].dataset !== dataset()) { state.measures = []; state.x = state.x && DS[M[key].dataset].dims.includes(state.x) ? state.x : ''; state.series = ''; state.filters = {}; }
      if (!state.measures.includes(key) && state.measures.length < 6) state.measures.push(key);
      if (state.series && state.measures.length > 1) state.series = '';
    } else {
      if (kind !== 'dim' || !allowedDim(key)) return;
      if (zone === 'x') { state.x = key; if (state.series === key) state.series = ''; }
      if (zone === 'series') { if (state.x === key) return; state.series = key; state.measures = state.measures.slice(0, 1); }
      if (zone === 'filters' && !state.filters[key]) { state.filters[key] = []; openFilter(key); }
    }
    run();
  };
  const chip = (kind, key, label, extra = '') => {
    const c = h('button', {type:'button', class:'crm-ana-chip crm-ana-' + kind + extra, draggable:'true', 'data-key':key}, label);
    c.addEventListener('dragstart', e => { e.dataTransfer.setData('text/plain', kind + ':' + key); e.dataTransfer.effectAllowed = 'copy'; });
    c.addEventListener('click', () => {
      if (kind === 'measure') { put('measures', kind, key); return; }
      if (!allowedDim(key)) return;
      const menu = h('span', {class:'crm-ana-menu', role:'group', 'aria-label':'Ajouter ' + label},
        [['x', 'Axe'], ['series', 'Couleur'], ['filters', 'Filtre']].map(([z, t]) => h('button', {type:'button', onclick: e => { e.stopPropagation(); menu.remove(); put(z, kind, key); }}, t)));
      document.querySelectorAll('.crm-ana-menu').forEach(m => m.remove());
      c.after(menu); menu.querySelector('button').focus();
    });
    return c;
  };
  const zone = (key, title, hint) => {
    const z = h('div', {class:'crm-ana-zone', 'data-zone':key}, h('strong', {}, title), h('div', {class:'crm-ana-drop'}), h('small', {class:'muted'}, hint));
    z.addEventListener('dragover', e => { e.preventDefault(); z.classList.add('is-over'); });
    z.addEventListener('dragleave', () => z.classList.remove('is-over'));
    z.addEventListener('drop', e => { e.preventDefault(); z.classList.remove('is-over'); const [kind, k] = (e.dataTransfer.getData('text/plain') || '').split(':'); if (kind && k) put(key, kind, k); });
    return z;
  };
  const zones = {measures: zone('measures', 'Valeurs', 'Mesures d’une même source, 6 au plus'), x: zone('x', 'Axe / catégories', 'Une dimension (vide = total)'),
    series: zone('series', 'Couleur / série', 'Une dimension, avec une seule valeur'), filters: zone('filters', 'Filtres', 'Dimensions : choisissez les valeurs à garder')};
  const tag = (label, remove, extra) => h('span', {class:'crm-ana-tag'}, label, extra || '', h('button', {type:'button', 'aria-label':'Retirer ' + label, onclick: () => { remove(); run(); }}, '×'));
  async function openFilter(dim) {
    const [from, to] = anaPeriod(state.period, state.from, state.to);
    const box = h('div', {class:'crm-ana-filter'}, h('p', {class:'muted'}, 'Chargement des valeurs…'));
    filterBox.replaceChildren(box);
    try {
      const r = await api('/analytics/values?' + new URLSearchParams({dataset: dataset() || cat.datasets.find(d => d.dims.includes(dim)).key, dim, from, to}));
      const picks = r.values.map(v => { const i = h('input', {type:'checkbox', value: v.value}); i.checked = (state.filters[dim] || []).includes(v.value); return h('label', {class:'crm-ana-pick'}, i, ' ' + v.label); });
      box.replaceChildren(h('strong', {}, 'Filtre · ' + D[dim].label), h('div', {class:'crm-ana-picks'}, picks),
        h('div', {class:'bar'}, h('button', {type:'button', class:'primary', onclick: () => { state.filters[dim] = picks.map(p => p.querySelector('input')).filter(i => i.checked).map(i => i.value); filterBox.replaceChildren(); run(); }}, 'Appliquer'),
          h('button', {type:'button', onclick: () => { filterBox.replaceChildren(); paint(); }}, 'Fermer')));
    } catch (e) { box.replaceChildren(h('p', {class:'err'}, e.message)); }
  }
  const filterBox = h('div');
  const fields = h('div', {class:'crm-ana-fields'});
  const chartBar = h('div', {class:'crm-ana-charts', role:'radiogroup', 'aria-label':'Type de graphique'});
  const period = h('select', {'aria-label':'Période', onchange: () => { state.period = period.value; custom.hidden = state.period !== 'custom'; run(); }},
    [['today', 'Aujourd’hui'], ['7', '7 derniers jours'], ['30', '30 derniers jours'], ['month', 'Ce mois-ci'], ['lastmonth', 'Mois dernier'], ['90', '90 derniers jours'], ['year', 'Cette année'], ['custom', 'Dates au choix']].map(([v, t]) => h('option', {value: v}, t)));
  const from = h('input', {type:'date', 'aria-label':'Du', onchange: () => { state.from = from.value; run(); }}), to = h('input', {type:'date', 'aria-label':'Au', onchange: () => { state.to = to.value; run(); }});
  const custom = h('span', {hidden: true}, ' du ', from, ' au ', to);
  const name = h('input', {type:'text', maxlength: 80, placeholder:'Nom de l’analyse', 'aria-label':'Nom de l’analyse'});
  const share = h('input', {type:'checkbox', 'aria-label':'Partager avec l’équipe'});
  const savedBox = h('div', {class:'crm-ana-saved'});
  const onBoard = id => board.some(c => c.id === id);
  const saveBoard = async () => { try { board = (await api('/analytics/board', {method: 'POST', body: {cards: board}})).board; } catch (e) { msg.textContent = e.message; } };
  const pin = a => h('button', {type:'button', title: onBoard(a.id) ? 'Déjà sur le tableau de bord' : 'Ajouter au tableau de bord', 'aria-label':'Ajouter au tableau de bord ' + a.name, disabled: onBoard(a.id) || board.length >= 24,
    onclick: async () => { board.push({id: a.id, size: 'half'}); await saveBoard(); msg.textContent = '✔ « ' + a.name + ' » ajoutée au tableau de bord.'; paint(); }}, '📌');
  const open = a => { Object.assign(state, {filters: {}, series: '', x: '', from: '', to: ''}, JSON.parse(JSON.stringify(a.config))); from.value = state.from; to.value = state.to; current = a.owner ? null : a.id; name.value = a.owner ? a.name + ' (copie)' : a.name; share.checked = !a.owner && !!a.shared; run(); };
  const paint = () => {
    const ds = dataset();
    fields.replaceChildren(
      h('details', {open: true}, h('summary', {}, 'Mesures'), cat.datasets.map(d => h('div', {class:'crm-ana-group'}, h('small', {class:'muted'}, d.label),
        h('div', {}, cat.measures.filter(m => m.dataset === d.key).map(m => chip('measure', m.key, m.label, ds && ds !== d.key ? ' is-other' : '')))))),
      h('details', {open: true}, h('summary', {}, 'Dimensions'), h('div', {}, cat.dims.map(d => chip('dim', d.key, d.label, allowedDim(d.key) ? '' : ' is-off')))));
    zones.measures.querySelector('.crm-ana-drop').replaceChildren(...state.measures.map(k => tag(M[k].label, () => { state.measures = state.measures.filter(x => x !== k); if (!state.measures.length) state.filters = {}; })));
    zones.x.querySelector('.crm-ana-drop').replaceChildren(state.x ? tag(D[state.x].label, () => { state.x = ''; }) : '');
    zones.series.querySelector('.crm-ana-drop').replaceChildren(state.series ? tag(D[state.series].label, () => { state.series = ''; }) : '');
    zones.filters.querySelector('.crm-ana-drop').replaceChildren(...Object.keys(state.filters).map(k => tag(D[k].label + (state.filters[k].length ? ' (' + state.filters[k].length + ')' : ' (tout)'), () => { delete state.filters[k]; },
      h('button', {type:'button', class:'crm-ana-edit', 'aria-label':'Choisir les valeurs ' + D[k].label, onclick: () => openFilter(k)}, '✎'))));
    chartBar.replaceChildren(...cat.charts.map(c => h('button', {type:'button', role:'radio', 'aria-checked': String(state.chart === c.key), class: state.chart === c.key ? 'primary' : '', onclick: () => { state.chart = c.key; last ? (out.replaceChildren(anaChart(last, state.chart)), paint()) : run(); }}, c.label)));
    period.value = state.period; custom.hidden = state.period !== 'custom';
    savedBox.replaceChildren(
      saved.length ? h('ul', {class:'crm-ana-list'}, saved.map(a => h('li', {},
        h('button', {type:'button', class: current === a.id ? 'primary' : '', onclick: () => open(a)}, a.name + (a.shared ? ' · partagée' : '')), pin(a),
        h('button', {type:'button', 'aria-label':'Supprimer ' + a.name, title:'Supprimer', onclick: async () => { if (!confirm('Supprimer l’analyse « ' + a.name + ' » ?')) return; await api('/analytics/saved/' + a.id, {method: 'DELETE'}); saved = saved.filter(x => x.id !== a.id); board = board.filter(c => c.id !== a.id); if (current === a.id) current = null; paint(); }}, '🗑')))) : h('p', {class:'muted'}, 'Aucune analyse enregistrée.'),
      h('h3', {}, 'Partagées par l’équipe'),
      shared.length ? h('ul', {class:'crm-ana-list'}, shared.map(a => h('li', {}, h('button', {type:'button', title:'Par ' + a.owner_name + ' · ouvrir (enregistrer en fait une copie)', onclick: () => open(a)}, a.name + ' · ' + a.owner_name), pin(a)))) : h('p', {class:'muted'}, 'Aucune analyse partagée.'));
  };
  const save = async () => {
    try {
      const r = await api('/analytics/saved', {method: 'POST', body: {id: current || '', name: name.value, shared: share.checked, config: state}});
      saved = [r.analysis, ...saved.filter(a => a.id !== r.analysis.id)]; current = r.analysis.id; msg.textContent = '✔ Analyse « ' + r.analysis.name + ' » enregistrée' + (r.analysis.shared ? ' et partagée.' : '.'); paint();
    } catch (e) { msg.textContent = e.message; }
  };
  const reset = () => { Object.assign(state, {measures: [], x: '', series: '', filters: {}, chart: 'bar'}); current = null; last = null; name.value = ''; share.checked = false; filterBox.replaceChildren(); run(); };
  const tabs = h('div', {class:'bar crm-ana-tabs', role:'tablist'}, [['build', 'Construire'], ['board', 'Mon tableau de bord']].map(([k, t]) =>
    h('button', {type:'button', role:'tab', 'aria-selected': String(view === k), class: view === k ? 'primary' : '', onclick: () => analysesPage(k)}, t)));
  const head = h('div', {class:'bar'}, h('h2', {style:'margin:0;flex:1'}, 'Mes analyses', scopeNote()), h('button', {type:'button', onclick: () => go('stats')}, '← Statistiques'));
  if (view === 'board') { show(head, tabs, anaBoard(cat, saved, shared, board, query, saveBoard, () => analysesPage('build'))); return; }
  show(head, tabs,
    h('div', {class:'crm-ana'},
      h('aside', {class:'card crm-ana-side'}, h('p', {class:'muted'}, 'Glissez un champ dans une zone, ou cliquez dessus.'), fields, h('h3', {}, 'Mes analyses enregistrées'), savedBox),
      h('section', {class:'crm-ana-main'},
        h('div', {class:'card'}, h('div', {class:'crm-ana-zones'}, Object.values(zones)), filterBox,
          h('div', {class:'bar'}, h('label', {}, 'Période ', period), custom), chartBar,
          h('div', {class:'bar'}, name, h('label', {class:'inline'}, share, ' Partager avec l’équipe'), h('button', {type:'button', class:'primary', onclick: save}, 'Enregistrer'), h('button', {type:'button', onclick: reset}, 'Nouvelle analyse'))),
        h('div', {class:'card'}, msg, totals, out, anaExportBar(() => name.value.trim() || 'Analyse', out, () => last, msg)))));
  calc();
}

/** Tableau de bord : analyses épinglées, déplaçables (glisser-déposer ou flèches), en demi ou pleine largeur, exportables. */
function anaBoard(cat, saved, shared, board, query, saveBoard, toBuild) {
  const byId = Object.fromEntries([...saved, ...shared].map(a => [a.id, a]));
  const msg = h('p', {class:'muted', role:'status', 'aria-live':'polite'}), grid = h('div', {class:'crm-ana-board'});
  const results = {};
  let dragged = null;
  const move = async (i, j) => { if (j < 0 || j >= board.length) return; board.splice(j, 0, board.splice(i, 1)[0]); paint(); await saveBoard(); };
  const D = Object.fromEntries(cat.dims.map(d => [d.key, d])), dsOf = a => cat.measures.find(m => m.key === a.config.measures[0])?.dataset;
  const OVR = ['period', 'from', 'to', 'filters'];
  // Réglages appliqués : ceux de l'analyse, remplacés par la période et les filtres choisis sur ce tableau de bord.
  const eff = (a, c) => Object.assign({}, a.config, ...OVR.filter(k => c[k] !== undefined).map(k => ({[k]: c[k]})));
  const labelCache = {};
  const labels = async (a, c, dim) => {
    const cfg = eff(a, c), [from, to] = anaPeriod(cfg.period, cfg.from, cfg.to), key = [dsOf(a), dim, from, to].join('|');
    labelCache[key] ??= api('/analytics/values?' + new URLSearchParams({dataset: dsOf(a), dim, from, to})).then(r => r.values);
    return labelCache[key];
  };
  const changed = async c => { delete results[c.id]; paint(); await saveBoard(); };
  /** Barre de période et de filtres d'un graphique du tableau de bord (modifiable sur place). */
  const filterBar = (a, c) => {
    const cfg = eff(a, c), ds = cat.datasets.find(d => d.key === dsOf(a)), filters = cfg.filters || {}, picker = h('div');
    const set = (k, v) => { c[k] = v; changed(c); };
    const period = h('select', {'aria-label':'Période de ' + a.name, onchange: () => set('period', period.value)},
      [['today', 'Aujourd’hui'], ['7', '7 derniers jours'], ['30', '30 derniers jours'], ['month', 'Ce mois-ci'], ['lastmonth', 'Mois dernier'], ['90', '90 derniers jours'], ['year', 'Cette année'], ['custom', 'Dates au choix']].map(([v, t]) => h('option', {value: v}, t)));
    period.value = cfg.period || 'month';
    const date = k => { const i = h('input', {type:'date', 'aria-label': k === 'from' ? 'Du' : 'Au', value: cfg[k] || '', onchange: () => set(k, i.value)}); return i; };
    const edit = async dim => {
      picker.replaceChildren(h('p', {class:'muted'}, 'Chargement des valeurs…'));
      try {
        const vals = await labels(a, c, dim), chosen = (filters[dim] || []).map(String);
        const picks = vals.map(v => { const i = h('input', {type:'checkbox', value: v.value}); i.checked = chosen.includes(v.value); return h('label', {class:'crm-ana-pick'}, i, ' ' + v.label); });
        picker.replaceChildren(h('div', {class:'crm-ana-filter'}, h('strong', {}, 'Filtre · ' + D[dim].label), h('div', {class:'crm-ana-picks'}, picks),
          h('div', {class:'bar'}, h('button', {type:'button', class:'primary', onclick: () => set('filters', Object.assign({}, filters, {[dim]: picks.map(p => p.querySelector('input')).filter(i => i.checked).map(i => i.value)}))}, 'Appliquer'),
            h('button', {type:'button', onclick: () => picker.replaceChildren()}, 'Fermer'))));
      } catch (e) { picker.replaceChildren(h('p', {class:'err'}, e.message)); }
    };
    const chips = Object.keys(filters).filter(d => D[d]).map(dim => {
      const text = h('span', {}, D[dim].label + ' : ' + (filters[dim].length ? filters[dim].length + ' valeur(s)' : 'tout'));
      if (filters[dim].length) labels(a, c, dim).then(vals => { const m = Object.fromEntries(vals.map(v => [v.value, v.label])); text.textContent = D[dim].label + ' : ' + filters[dim].map(v => m[v] ?? v).join(', '); }).catch(() => {});
      return h('span', {class:'crm-ana-tag'}, h('button', {type:'button', class:'crm-ana-edit', title:'Choisir les valeurs', onclick: () => edit(dim)}, text),
        h('button', {type:'button', 'aria-label':'Retirer le filtre ' + D[dim].label, onclick: () => { const f = Object.assign({}, filters); delete f[dim]; set('filters', f); }}, '×'));
    });
    const add = h('select', {'aria-label':'Ajouter un filtre', onchange: () => { if (add.value) edit(add.value); }},
      h('option', {value:''}, '+ Filtre'), (ds?.dims || []).filter(d => !filters[d] && D[d]).map(d => h('option', {value: d}, D[d].label)));
    const custom = OVR.some(k => c[k] !== undefined);
    return h('div', {class:'crm-ana-card-filters'}, h('div', {class:'bar'}, period, cfg.period === 'custom' ? [date('from'), date('to')] : '', chips, add,
      custom ? h('button', {type:'button', class:'crm-ana-reset', title:'Période et filtres de l’analyse enregistrée', onclick: () => { OVR.forEach(k => delete c[k]); changed(c); }}, '↺ Revenir aux réglages de l’analyse') : ''), picker);
  };
  const card = (c, i) => {
    const a = byId[c.id], body = h('div', {class:'crm-ana-card-body'}, skel()), out = h('div');
    const el = h('article', {class:'card crm-ana-card' + (c.size === 'full' ? ' is-full' : ''), draggable:'true', 'data-id':c.id},
      h('header', {class:'crm-ana-card-head'}, h('strong', {}, a.name + (a.owner_name ? ' · ' + a.owner_name : '')),
        h('span', {class:'crm-ana-card-tools'},
          h('button', {type:'button', 'aria-label':'Déplacer avant', title:'Avant', disabled: i === 0, onclick: () => move(i, i - 1)}, '←'),
          h('button', {type:'button', 'aria-label':'Déplacer après', title:'Après', disabled: i === board.length - 1, onclick: () => move(i, i + 1)}, '→'),
          h('button', {type:'button', title: c.size === 'full' ? 'Demi-largeur' : 'Pleine largeur', 'aria-label':'Changer la taille', onclick: async () => { c.size = c.size === 'full' ? 'half' : 'full'; paint(); await saveBoard(); }}, c.size === 'full' ? '⇤⇥' : '⇔'),
          h('button', {type:'button', 'aria-label':'Retirer du tableau de bord', title:'Retirer', onclick: async () => { board.splice(i, 1); paint(); await saveBoard(); }}, '✕'))),
      filterBar(a, c), body, anaExportBar(() => a.name, out, () => results[c.id], msg));
    el.addEventListener('dragstart', e => { dragged = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', c.id); });
    el.addEventListener('dragover', e => { e.preventDefault(); el.classList.add('is-over'); });
    el.addEventListener('dragleave', () => el.classList.remove('is-over'));
    el.addEventListener('drop', e => { e.preventDefault(); el.classList.remove('is-over'); if (dragged !== null && dragged !== i) move(dragged, i); dragged = null; });
    (results[c.id] ? Promise.resolve(results[c.id]) : query(eff(a, c))).then(r => {
      results[c.id] = r;
      out.replaceChildren(anaChart(r, a.config.chart));
      body.replaceChildren(h('p', {class:'muted crm-ana-card-sub'}, `${r.from.split('-').reverse().join('/')} → ${r.to.split('-').reverse().join('/')} · ` + r.totals.map(t => t.label + ' : ' + anaFmt(t.value, t.unit)).join(' · ')), out);
    }).catch(e => body.replaceChildren(h('p', {class:'err'}, e.message)));
    return el;
  };
  const paint = () => grid.replaceChildren(...(board.length ? board.filter(c => byId[c.id]).map(card) : [h('p', {class:'muted'}, 'Tableau de bord vide : dans « Construire », enregistrez une analyse puis épinglez-la avec 📌 (les analyses partagées par l’équipe aussi).')]));
  paint();
  return h('div', {}, h('div', {class:'bar'}, h('button', {type:'button', onclick: toBuild}, '+ Ajouter une analyse'),
    h('button', {type:'button', onclick: () => { try { anaPrint('Tableau de bord · Mes analyses', [...grid.querySelectorAll('.crm-ana-card')].map(el => [el.querySelector('header strong').textContent, el.querySelector('.crm-ana-card-body')])); } catch (e) { msg.textContent = e.message; } }}, '🖨 Tableau de bord en PDF')),
    h('p', {class:'muted'}, 'Faites glisser un graphique pour le déplacer, ou utilisez les flèches. Chaque graphique est recalculé à l’ouverture sur sa période (ex. « ce mois-ci »).'), msg, grid);
}

/** Pilotage → Catalogues (administrateurs et superviseurs) : visites des catalogues publics, produits consultés et clics WhatsApp (calcul horaire). */
const CATALOGUES={electromenager:'Électroménager',electronique:'Électronique',meubles:'Meubles',motos:'Motos et quads',packs:'Packs électroménager'};
function statTable(headers,rows,note){
 return h('div',{},h('div',{class:'crm-table-wrap'},h('table',{class:'t'},
  h('thead',{},h('tr',{},headers.map(label=>h('th',{scope:'col'},label)))),
  h('tbody',{},rows.map(row=>h('tr',{},row.map(([text,sort,num])=>h('td',{class:num?'crm-num':null,'data-sort':String(sort??text)},text instanceof Node?text:String(text)))))))),
  note?h('p',{class:'muted'},note):'');
}
/** Lien de campagne : catalogue + nom → adresse avec utm_campaign, à mettre dans une publicité ou un SMS. */
function campaignLink(){
 const sel=h('select',{'aria-label':'Catalogue'},Object.entries(CATALOGUES).map(([k,l])=>h('option',{value:k},l)));
 const name=h('input',{type:'text',placeholder:'Nom de la campagne (ex. fb-frigos-dec)','aria-label':'Nom de la campagne',maxlength:20});
 const out=h('input',{type:'text',readonly:'','aria-label':'Lien de la campagne',style:'min-width:28em'});
 const copy=h('button',{type:'button',class:'secondary',onclick:()=>{out.select();(navigator.clipboard?navigator.clipboard.writeText(out.value):Promise.reject()).then(()=>{copy.textContent='Copié ✓';},()=>document.execCommand('copy'));}},'Copier');
 const upd=()=>{const c=name.value.toLowerCase().replace(/[^a-z0-9-]/g,'').slice(0,20);out.value=c?'https://cloud.csmtaksit.dz/catalogue/'+sel.value+'/?utm_campaign='+c:'';copy.disabled=!c;copy.textContent='Copier';};
 sel.onchange=upd;name.oninput=upd;upd();
 return h('div',{class:'bar'},h('strong',{},'Créer un lien : '),sel,name,out,copy);
}
/** Formulaire de demande (cloud.csmtaksit.dz/prospects/) : visites, formulaires commencés / envoyés / abandonnés, demandes et suite donnée dans Call CRM. */
function prospectsStats(p,n,day,drill){
 if(!p)return h('p',{class:'muted'},'Pas encore calculé.');
 const F='Formulaire',st=p.statuts||[],grp=(rows,label,key,visits)=>statTable([label,...(visits?['Visites']:[]),'Demandes',...st],
  rows.map(r=>[[r.nom],...(visits?[n(r.visites)]:[]),drill(r.demandes,{origine:F,[key]:r.nom},label+' : '+r.nom),...st.map(k=>drill(r.statuts[k],{origine:F,[key]:r.nom,statut:k},label+' : '+r.nom+' · '+k))]));
 return h('div',{},
  priorityCards([['Visites du formulaire',p.vues],['Visiteurs',p.visiteurs],['Formulaires commencés',p.commences],['Abandonnés',p.abandons],['Demandes reçues',p.demandes,()=>drill.open({origine:F},'Demandes du formulaire')]]),
  h('p',{class:'muted'},'Taux de demande : '+(p.visiteurs?Math.round(100*p.demandes/p.visiteurs):0)+' % des visiteurs. « Commencés » et « abandonnés » sont mesurés depuis le 11/12/2026 (sans cookie) ; les demandes viennent du formulaire lui-même, avec le statut actuel de la fiche dans Call CRM.'),
  h('h4',{},'Par jour'),statTable(['Jour','Visites','Visiteurs','Demandes'],(p.jours||[]).map(r=>[day(r.jour),n(r.vues),n(r.visiteurs),drill(r.demandes,{origine:F,jour:r.jour},'Demandes du '+day(r.jour)[0])])),
  h('h4',{},'Par source'),grp(p.par_source||[],'Source','source',true),
  h('h4',{},'Par campagne'),grp(p.par_campagne||[],'Campagne','campagne'),
  h('h4',{},'Par catégorie'),grp(p.par_categorie||[],'Catégorie','produit'),
  h('h4',{},'Par wilaya'),grp(p.par_wilaya||[],'Wilaya','wilaya'),
  h('h4',{},'Où les visiteurs abandonnent'),(p.abandon_champs||[]).length?statTable(['Dernier champ rempli','Abandons'],p.abandon_champs.map(r=>[[r.champ],n(r.abandons)]),'Le formulaire a été commencé puis quitté sans envoi ; le champ indiqué est le dernier touché.')
   :h('p',{class:'muted'},'Aucun abandon mesuré pour l’instant (suivi depuis le 11/12/2026).'));
}
async function catalogueStatsPage(){
 const box=h('div',{},h('p',{class:'muted'},'Chargement…'));let d=null;
 // Actualiser : demande un recalcul (cron du serveur, chaque minute) puis attend le nouveau fichier.
 const btn=h('button',{type:'button',onclick:async()=>{btn.disabled=true;btn.textContent='Calcul en cours… (1 à 2 min)';
  try{await api('/catalogue-stats/refresh',{method:'POST'});const before=d&&d.generated_at;
   for(let i=0;i<36;i++){await new Promise(r=>setTimeout(r,5000));if(tab!=='catalogues')return;const x=await api('/catalogue-stats').catch(()=>null);if(x&&x.generated_at!==before){catalogueStatsPage();return;}}
   throw Error('Le calcul n’a pas répondu, réessayez dans quelques minutes.');}
  catch(error){btn.disabled=false;btn.textContent='Actualiser';box.prepend(h('p',{class:'err'},error.message));}}},'Actualiser');
 // Période : tout, aujourd'hui, hier, cette semaine, ce mois (précalculés) ou du … au … (calculé à la demande).
 const today=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
 const from=h('input',{type:'date',max:today,'aria-label':'Du'}),to=h('input',{type:'date',max:today,value:today,'aria-label':'Au'});
 const chips=[['tout','Tout'],['aujourdhui','Aujourd’hui'],['hier','Hier'],['semaine','Cette semaine'],['mois','Ce mois']].map(([k,l])=>h('button',{type:'button',class:'secondary','data-periode':k,onclick:()=>pick(k)},l));
 const mark=k=>chips.forEach(c=>c.classList.toggle('primary',c.dataset.periode===k));
 const apply=h('button',{type:'button',onclick:async()=>{
  if(!from.value||!to.value||from.value>to.value){box.prepend(h('p',{class:'err'},'Choisissez une date de début et une date de fin.'));return;}
  apply.disabled=true;apply.textContent='Calcul… (1 à 2 min)';mark('');
  try{const before=(await api('/catalogue-stats/periode')).generated_at;
   await api('/catalogue-stats/refresh',{method:'POST',body:{from:from.value,to:to.value}});
   for(let i=0;i<36;i++){await new Promise(r=>setTimeout(r,5000));if(tab!=='catalogues')return;
    const x=await api('/catalogue-stats/periode').catch(()=>null);if(x&&x.du===from.value&&x.au===to.value&&x.generated_at!==before){draw(x);return;}}
   throw Error('Le calcul n’a pas répondu, réessayez dans quelques minutes.');}
  catch(error){box.prepend(h('p',{class:'err'},error.message));}
  finally{apply.disabled=false;apply.textContent='Appliquer';}}},'Appliquer');
 const pick=k=>{mark(k);draw(k==='tout'?d:(d.periodes||{})[k]||d);};
 show(h('div',{class:'crm-card-head'},h('h2',{},'Visites des catalogues'),h('div',{class:'bar'},btn)),
  h('div',{class:'bar crm-period'},...chips,h('span',{},'Du'),from,h('span',{},'au'),to,apply),box);
 try{d=await api('/catalogue-stats');}catch(error){box.replaceChildren(h('p',{class:'err'},error.message));return;}
 if(tab!=='catalogues')return;
 const n=v=>[Number(v||0).toLocaleString('fr-FR'),Number(v||0),true];
 const day=j=>[new Date(j+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'short',day:'2-digit',month:'2-digit',year:'numeric'}),j];
 const cat=c=>[CATALOGUES[c]||c,CATALOGUES[c]||c];
 const draw=d=>{
 const st=d.statuts||[];
 // Détail : un chiffre cliquable filtre « Fiches créées » sur les clients qu'il compte.
 const all=d.fiches||[],fh=h('h3',{}),fb=h('div'),fsec=h('section',{class:'card',id:'crm-fiches'},fh,fb);
 const match=(f,q)=>Object.entries(q).every(([k,v])=>k==='jour'?(f.date||'').startsWith(v):String(f[k]??'')===String(v));
 const fiches=(q,label)=>{const rows=q?all.filter(f=>match(f,q)):all;
  fh.textContent='Fiches créées ('+rows.length+(q?' sur '+all.length:'')+')';
  fb.replaceChildren(q?h('div',{class:'bar'},h('strong',{},'Détail : '+label),h('button',{type:'button',class:'secondary',onclick:()=>fiches(null)},'Tout afficher')):'',
   rows.length?statTable(['Date','Origine','Client','Téléphone','Produit / catégorie','Wilaya','Source','Campagne','Commercial','Statut'],
    rows.map(f=>[[f.date?new Date(f.date.replace(' ','T')).toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}):'—',f.date||''],[f.origine],
     f.fiche?[h('a',{href:'#fiche='+f.fiche,onclick:e=>{e.preventDefault();detail(Number(f.fiche));}},f.nom||'Fiche '+f.fiche),f.nom||'']:[f.nom||'—'],
     [f.telephone||''],[f.produit||''],[f.wilaya||''],[f.source||''],[f.campagne||''],[f.commercial||'Non attribuée'],[f.statut||'']]),
    'Demandes du formulaire et premiers messages WhatsApp avec un code catalogue, sur la période choisie. Cliquez sur le nom pour ouvrir la fiche ; cliquez sur un chiffre souligné du rapport pour voir ses fiches ici.')
   :h('p',{class:'muted'},q?'Aucune fiche de cette liste sur la période (elle a pu être fusionnée ou supprimée).':'Aucune fiche créée sur cette période.'));};
 const drill=(v,q,label)=>{const x=n(v);if(!Number(v))return x;
  return [h('a',{href:'#crm-fiches',class:'crm-drill',title:'Voir les fiches',onclick:e=>{e.preventDefault();drill.open(q,label);}},x[0]),x[1],true];};
 drill.open=(q,label)=>{fiches(q,label);fsec.scrollIntoView({behavior:'smooth',block:'start'});};
 fiches(null);
 const share=(rows,key)=>{const t=rows.reduce((a,r)=>a+r.vues,0)||1;return rows.map(r=>[[r[key]],n(r.vues),[Math.round(100*r.vues/t)+' %',r.vues,true]]);};
 box.replaceChildren(
  h('p',{class:'muted'},(d.du?'Du '+new Date(d.du+'T12:00:00').toLocaleDateString('fr-FR')+' au '+new Date(d.au+'T12:00:00').toLocaleDateString('fr-FR'):'Depuis le '+(d.since?new Date(d.since+'T12:00:00').toLocaleDateString('fr-FR'):'—'))+' · mis à jour le '+fmt(Date.parse(d.generated_at)/1000)+' (chaque heure). Robots, appels du serveur et personnel (bureau, comptes connectés au cloud ou à la gestion le même jour) exclus.'),
  priorityCards([['Pages vues',d.total.vues],['Visiteurs uniques',d.total.visiteurs],['Clics WhatsApp',d.total.whatsapp],['Contacts WhatsApp reçus',d.total.contacts||0,d.total.contacts?()=>drill.open({origine:'WhatsApp catalogue'},'Contacts WhatsApp des catalogues'):null],['Vues du personnel exclues',d.total.exclus_personnel]]),
  h('section',{class:'card'},h('h3',{},'Par catalogue'),statTable(['Catalogue','Pages vues','Visiteurs','Clics WhatsApp'],
   d.catalogues.map(c=>[cat(c.catalogue),n(c.vues),n(c.visiteurs),n(c.whatsapp)]),'Un visiteur = un téléphone ou un ordinateur, compté une fois par catalogue.')),
  h('section',{class:'card'},h('h3',{},'Contacts WhatsApp et suite donnée'),(d.contacts||[]).length?statTable(['Produit','Catalogue','Contacts',...st],
   d.contacts.map(r=>{const q={origine:'WhatsApp catalogue',cle:r.cle};return [[r.produit],cat(r.catalogue),drill(r.contacts,q,'WhatsApp : '+r.produit),...st.map(k=>drill(r.statuts[k],{...q,statut:k},'WhatsApp : '+r.produit+' · '+k))];}),'Le message WhatsApp envoyé depuis un catalogue contient un code (ex. CSM-EM-VD5111BS) ; chaque conversation est comptée une fois, avec le statut actuel du client dans Call CRM. Suivi depuis le 11/12/2026.')
   :h('p',{class:'muted'},'Aucun message WhatsApp avec code catalogue reçu pour l’instant (code ajouté depuis le 11/12/2026).')),
  h('section',{class:'card'},h('h3',{},'Campagnes'),campaignLink(),(d.campagnes||[]).length?statTable(['Campagne','Pages vues','Visiteurs','Fiches ouvertes','Clics WhatsApp','Contacts',...st],
   d.campagnes.map(c=>{const q={origine:'WhatsApp catalogue',campagne:c.campagne};return [[c.campagne],n(c.vues),n(c.visiteurs),n(c.fiches),n(c.whatsapp),drill(c.contacts,q,'Campagne '+c.campagne),...st.map(k=>drill(c.statuts[k],{...q,statut:k},'Campagne '+c.campagne+' · '+k))];}),'Une campagne = un lien créé ci-dessus (publicité Facebook, SMS, affiche…). Seule la page d’arrivée porte la campagne.')
   :h('p',{class:'muted'},'Aucune visite par lien de campagne pour l’instant.')),
  fsec,
  h('section',{class:'card'},h('h3',{},'Formulaire de demande (page prospects)'),prospectsStats(d.prospects,n,day,drill)),
  h('section',{class:'card'},h('h3',{},'Par jour'),statTable(['Jour','Pages vues','Visiteurs',...Object.values(CATALOGUES)],
   d.jours.map(r=>[day(r.jour),n(r.vues),n(r.visiteurs),...Object.keys(CATALOGUES).map(k=>n(r[k]))]))),
  h('section',{class:'card'},h('h3',{},'Produits les plus consultés'),d.produits.length?statTable(['Produit','Catalogue','Vus à l’écran','Fiches ouvertes','Taux d’ouverture','Clics WhatsApp'],
   d.produits.map(p=>[[p.produit],cat(p.catalogue),n(p.ecran),n(p.vues),p.ecran?[Math.round(100*p.vues/p.ecran)+' %',p.vues/p.ecran,true]:['—',-1],n(p.whatsapp)]),'Compté une fois par visiteur, par produit et par jour. « Vus à l’écran » : produit affiché au moins à moitié pendant la visite (depuis le 11/12/2026) ; un taux d’ouverture faible = produit vu mais peu attirant (photo, prix).')
   :h('p',{class:'muted'},'Aucun produit ouvert pour l’instant (suivi actif depuis le 11/12/2026).')),
  h('section',{class:'card'},h('h3',{},'Recherches des visiteurs'),(d.recherches||[]).length?statTable(['Recherche','Catalogue','Recherches','Sans résultat'],
   d.recherches.map(r=>[[r.terme],cat(r.catalogue),n(r.recherches),n(r.sans_resultat)]),'« Sans résultat » : produit demandé qui n’est pas au catalogue. Compté une fois par visiteur, par mot et par jour.')
   :h('p',{class:'muted'},'Aucune recherche pour l’instant (suivi depuis le 11/12/2026).')),
  h('section',{class:'card'},h('h3',{},'Filtres et tri utilisés'),(d.filtres||[]).length?statTable(['Filtre','Catalogue','Clics'],
   d.filtres.map(r=>[[r.filtre],cat(r.catalogue),n(r.clics)]),'Famille ou rubrique choisie (code de la page), « tri:asc » / « tri:desc » = tri par mensualité.')
   :h('p',{class:'muted'},'Aucun filtre utilisé pour l’instant.')),
  h('section',{class:'card'},h('h3',{},'Visiteurs reconnus (cookie accepté)'),statTable(['Bandeau accepté','Bandeau refusé','Visiteurs reconnus','Revenus un autre jour','Plusieurs catalogues','Passés au formulaire','Dont venus d’un catalogue','Jours de visite en moyenne'],
   [[n((d.cookies||{}).acceptes),n((d.cookies||{}).refuses),n((d.cookies||{}).visiteurs),n((d.cookies||{}).revenus),n((d.cookies||{}).plusieurs_catalogues),n((d.cookies||{}).formulaire),n((d.cookies||{}).catalogue_puis_formulaire),[String((d.cookies||{}).jours_moyens||0)]]],'Seulement les visiteurs qui ont accepté le cookie (depuis le 19/12/2026) ; les autres chiffres de la page restent sans cookie.')),
  h('section',{class:'card'},h('h3',{},'Jusqu’où les visiteurs descendent'),statTable(['Catalogue','Visites mesurées','Jusqu’à 25 %','Jusqu’à 50 %','Jusqu’à 75 %','Jusqu’en bas'],
   (d.profondeur||[]).map(r=>[cat(r.catalogue),n(r.visites),n(r['25']),n(r['50']),n(r['75']),n(r['100'])]),'Point le plus bas atteint dans la page, par visiteur et par jour (depuis le 11/12/2026).')),
  h('section',{class:'card'},h('h3',{},'D’où viennent les visiteurs'),statTable(['Source','Pages vues','Part'],share(d.sources,'source'),
   '« Lien direct » : lien ouvert depuis WhatsApp, un SMS ou un favori (l’application ne transmet pas sa provenance).')),
  h('section',{class:'card'},h('h3',{},'Appareils et langue'),statTable(['Appareil','Pages vues','Part'],share(d.appareils,'appareil')),statTable(['Langue','Pages vues','Part'],share(d.langues,'langue'))),
  h('section',{class:'card'},h('h3',{},'Heures de visite'),statTable(['Heure','Pages vues'],d.heures.filter(r=>r.vues).map(r=>[[String(r.heure).padStart(2,'0')+' h',r.heure],n(r.vues)]))));
 };
 pick('tout');
}

/** Rapport d'activité : période au choix (du … au …), analyse et graphiques ; impression / PDF ; réglages de l'envoi automatique (heure, destinataires : droit report_settings). */
function assistantPage(importOnly = false) {
  const message = h('p', {role:'status'});
  const notice = h('div', {class:'crm-assistant-notice', hidden:true}, message);
  const asked = h('p', {class:'crm-assistant-asked', dir:'auto'});
  const title = importOnly ? 'Rapport des imports' : 'Assistant IA';
  if (importOnly ? !me.can.audit : !me.can.ai_assistant) { show(h('h2', {}, title), h('p', {}, 'Accès refusé.')); return; }
  const results = h('section', {class:'card crm-assistant-result', hidden:true, 'aria-label':importOnly ? 'Résultat du rapport' : 'Réponse de l’assistant'});
  const canViewCatalogue = ['admin','superviseur','commercial'].includes(me.role);
  const question = h('textarea', {rows:2, dir:'auto', maxlength:500, required:true,
    id:'crm-assistant-question', placeholder:'Votre question sur le CRM'});
  const submit = h('button', {type:'submit', class:'primary'}, importOnly ? 'Afficher le résultat' : 'Envoyer');
  const form = h('form', {class:'card crm-assistant-form'});
  let period, from, to, importType;
  if (importOnly) {
    const periods = {default:'Selon la demande', day:'Aujourd’hui', yesterday:'Hier', week:'Cette semaine', last_week:'Semaine dernière',
      month:'Ce mois', last_month:'Mois dernier', last7:'7 derniers jours', last30:'30 derniers jours', custom:'Dates personnalisées'};
    period = h('select', {id:'crm-assistant-period'}, Object.entries(periods).map(([value,label]) => h('option', {value}, label)));
    period.value = 'last7';
    from = h('input', {type:'date', id:'crm-assistant-from'});
    to = h('input', {type:'date', id:'crm-assistant-to'});
    const dates = h('div', {class:'bar', hidden:true}, h('label', {for:from.id}, 'Du'), from, h('label', {for:to.id}, 'Au'), to);
    period.addEventListener('change', () => { dates.hidden = period.value !== 'custom'; });
    importType = h('select', {id:'crm-import-report-type'},
      Object.entries({all:'Tous les imports', google:'Google Sheets', clients:'Fichiers prospects', catalogue:'Catalogue produits'})
        .map(([value,label]) => h('option', {value}, label)));
    form.append(h('div', {class:'bar'}, h('label', {for:period.id}, 'Période'), period,
      h('label', {for:importType.id}, 'Type d’import'), importType, submit), dates);
  } else {
    form.classList.add('crm-assistant-question-form');
    form.append(h('label', {for:question.id}, 'Poser une question'),
      h('div', {class:'crm-assistant-compose'}, question, submit));
  }
  let lastBody;
  let previousReport = '', previousImportType = 'all', previousRange = null, previousCustom = null;

  function showNotice(text, retry) {
    notice.classList.toggle('is-error', Boolean(retry));
    message.textContent = text;
    notice.replaceChildren(message);
    if (retry) notice.append(h('button', {type:'button', onclick:retry}, 'Réessayer'));
    notice.hidden = false;
  }

  function excel(data) {
    const xlsx = window.XLSX;
    if (!xlsx) { showNotice('Export Excel indisponible. Rechargez la page.'); return; }
    try {
      const book = xlsx.utils.book_new();
      const range = data.range ? ['Période', data.range.from + ' → ' + data.range.to] : ['Période', 'Situation actuelle'];
      const counts = data.total === undefined ? [] : [['Nombre de résultats', data.total]];
      xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet([[data.title], range, ['Résultats affichés', data.rows.length],
        ...counts, [], data.columns, ...data.rows]), 'Rapport CRM');
      if (data.analysis) {
        xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet([
          ['Analyse'], [data.analysis.reference], ...data.analysis.facts.map(text=>[text]), [],
          ['Orientations'], ...data.analysis.actions.map(text=>[text]),
        ]), 'Analyse');
      }
      xlsx.writeFile(book, 'callcrm_assistant.xlsx');
    } catch (error) { showNotice(error.message); }
  }

  function explain(data) {
    if (submit.disabled) return;
    lastBody = {report:data.report, query:data.query || '', period:data.range ? 'custom' : 'default', analyse:true};
    if (data.range) { lastBody.from = data.range.from; lastBody.to = data.range.to; }
    if (data.custom) lastBody.custom = data.custom;
    if (data.import_type) lastBody.import_type = data.import_type;
    load();
  }

  async function keep(data, button) {
    button.disabled = true;
    try {
      await api('/analytics/saved', {method:'POST', body:{id:'', name:data.title.slice(0, 80), shared:false,
        config:{...data.custom, chart:data.chart_type, period:'custom', from:data.range.from, to:data.range.to}}});
      button.textContent = 'Enregistré';
    } catch (error) { button.disabled = false; showNotice(error.message); }
  }

  function renderReport(data) {
    const guide = data.report === 'guide';
    const range = data.range ? 'Du ' + data.range.from + ' au ' + data.range.to : 'Situation actuelle';
    const rows = data.rows.map((row, index) => h('tr', {}, row.map((value, column) => h('td', {},
      column === 0 && data.ids[index] ? h('button', {type:'button', onclick:() => detail(data.ids[index]), title:'Ouvrir le dossier'}, value) :
        typeof value === 'string' && value.includes('\n') ? h('div', {style:'white-space:pre-line'}, value) : value))));
    const indicators = !importOnly && data.columns[0] === 'Indicateur' && data.columns[1] === 'Nombre' &&
      rows.length > 0 && data.rows.every(row => row.length === 2 && typeof row[1] === 'number');
    const destinations = {
      search:'Ouvrir la recherche', dossiers:'Ouvrir les dossiers', agenda:'Ouvrir l’agenda',
      wa:'Ouvrir WhatsApp', admin:'Ouvrir les paramètres', 'import-report':'Ouvrir le rapport des imports',
      produits:'Ouvrir le catalogue', qualite:'Ouvrir le suivi qualité', enregistrements:'Ouvrir les enregistrements',
      'bank-compare':'Ouvrir le comparateur bancaire', sim:'Ouvrir le simulateur',
    };
    const screen = destinations[data.destination] || 'Ouvrir l’écran';
    results.replaceChildren(
      h('header', {class:'crm-assistant-result-head'},
        h('div', {}, h('h3', {tabindex:'-1'}, data.title),
          guide ? '' : h('p', {class:'muted'}, range)),
        h('div', {class:'crm-assistant-actions'},
          data.destination
            ? h('button', {type:'button', onclick:() => go(data.destination)}, screen) : '',
          !guide && !data.analysis && data.rows.length && !['client','catalog','taksit_case','gestion_ged','gestion_guide'].includes(data.report) ? h('button', {type:'button', onclick:() => explain(data)}, 'Expliquer ces chiffres') : '',
          data.custom && me.can.analytics ? h('button', {type:'button', onclick:event => keep(data, event.currentTarget)}, 'Enregistrer dans Mes analyses') : '',
          data.html ? h('button', {type:'button', onclick:() => printReport(data.html)}, 'Imprimer / PDF') : '',
          data.can_export && me.can.export && data.rows.length ? h('button', {type:'button', onclick:() => excel(data)},
          data.offset !== undefined ? 'Exporter les lignes affichées' : 'Exporter en Excel') : '')),
      data.offset === undefined && data.total > rows.length ? h('p', {class:'muted'}, rows.length + ' résultats affichés sur ' + data.total + '.') : '',
      data.summary ? h('p', {role:'status'}, data.summary) : '',
      data.analysis ? h('section', {class:'crm-assistant-analysis', 'aria-label':'Analyse du rapport'},
        h('h4', {}, 'Analyse des résultats'),
        data.analysis.reference ? h('p', {class:'muted'}, data.analysis.reference) : '',
        data.analysis.facts.length ? h('ul', {}, data.analysis.facts.map(text=>h('li', {}, text))) : '',
        data.analysis.actions.length ? h('div', {}, h('h4', {}, 'Orientations proposées'),
          h('ol', {}, data.analysis.actions.map(text=>h('li', {}, text)))) : '',
        data.analysis.about?.length ? h('div', {}, h('h4', {}, 'Ce que comptent ces chiffres'),
          h('ul', {}, data.analysis.about.map(text=>h('li', {}, text)))) : '') : '',
      data.html ? reportFrame(data.html) : '',
      data.chart?.series.length && data.chart_type !== 'kpi' ? anaChart({...data.chart, series:data.chart.series.filter((s, i, all) => s.unit === all[0].unit)}, data.chart_type) : '',
      guide && data.guide?.length ? h('ol', {class:'crm-assistant-steps'}, data.guide.map(step => h('li', {}, step))) : '',
      guide && data.guide?.length && data.topics?.length ? h('p', {class:'muted'}, 'Voir aussi') : '',
      guide ? h('div', {class:'bar'}, (data.topics || []).map(topic => h('button', {type:'button', onclick:()=>{
          if (submit.disabled) return;
          lastBody = {report:'guide', query:topic.key, period:'default'};
          if (!importOnly) beginQuestion(topic.title);
          load();
        }}, topic.title))) : data.html ? '' : data.chart ? anaChart(data.chart, data.custom.x ? 'table' : 'kpi') : indicators ? h('dl', {class:'crm-assistant-indicators'},
          data.rows.map(([label, value]) => h('div', {}, h('dt', {}, label), h('dd', {}, new Intl.NumberFormat('fr-DZ').format(value))))) : rows.length ? h('div', {class:'crm-assistant-table'}, h('table', {class:'grid'}, h('thead', {},
        h('tr', {}, data.columns.map(label => h('th', {scope:'col'}, label)))), h('tbody', {}, rows)))
        : h('p', {class:'muted'}, 'Aucun résultat pour cette sélection.'),
      data.offset !== undefined && (data.offset || data.has_more) ? h('div', {class:'bar'},
        h('button', {type:'button', disabled:!data.offset, onclick:()=>load(Math.max(0, data.offset - 50))}, 'Précédents'),
        h('button', {type:'button', disabled:!data.has_more, onclick:()=>load(data.next_offset)}, 'Suivants')) : ''
    );
    results.hidden = false;
  }

  async function load(offset = 0) {
    if (submit.disabled) return;
    submit.disabled = true;
    results.hidden = true;
    question.readOnly = true;
    showNotice(lastBody.report ? 'Calcul du rapport…' : 'Analyse de la question…');
    try {
      const data = await api(importOnly ? '/import/report' : '/assistant', {method:'POST', body:{...lastBody, offset}});
      previousReport = data.report || '';
      previousImportType = data.import_type || 'all';
      previousRange = data.range;
      previousCustom = data.custom || null;
      if (!importOnly && data.import_type && data.range) {
        lastBody = {report:'imports', period:'custom', from:data.range.from, to:data.range.to, import_type:data.import_type,
          analyse:!!data.analysis};
      }
      renderReport(data);
      notice.hidden = true;
      if (!importOnly) {
        question.value = '';
        if (results.isConnected) results.querySelector('h3').focus();
      }
    } catch (error) {
      showNotice(error.message, () => load(offset));
    } finally {
      submit.disabled = false;
      question.readOnly = false;
    }
  }
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (submit.disabled) return;
    if (importOnly) {
      lastBody = {report:'imports', period:period.value, import_type:importType.value, type:importType.value};
      if (period.value === 'custom') { lastBody.from = from.value; lastBody.to = to.value; }
    } else {
      const text = question.value.trim();
      if (!text) return;
      beginQuestion(text);
      lastBody = {question:text, period:'default'};
      if (previousReport) {
        lastBody.previous_report = previousReport;
        lastBody.import_type = previousImportType;
        if (previousCustom) lastBody.custom = previousCustom;
        if (previousRange) {
          lastBody.previous_from = previousRange.from;
          lastBody.previous_to = previousRange.to;
        }
      }
    }
    load();
  });
  if (importOnly) {
    show(h('h2', {}, title), form, notice, results);
    form.requestSubmit();
    return;
  }

  const toggleExamples = h('button', {type:'button', hidden:true, 'aria-controls':'crm-assistant-examples',
    'aria-expanded':'true', onclick:() => setExamplesVisible(examples.hidden)}, 'Voir les exemples');
  const examples = h('div', {class:'crm-assistant-examples', id:'crm-assistant-examples', 'aria-label':'Exemples de questions'},
    ['Comment demander les documents ?', 'Comment programmer un rappel ?', 'Combien de WhatsApp non lus ?',
      ...(me.can.analytics ? ['Appels perdus par heure cette semaine', 'Pourquoi les appels perdus changent cette semaine ?'] : []),
      ...(canViewCatalogue ? ['Stock du Coral'] : []),
      ...(me.can.report ? ['Analyse l’activité commerciale cette semaine'] : []),
      ...(me.can.audit ? ['Pourquoi mon import Google Sheets a donné zéro hier ?'] : [])]
      .map(text => h('button', {type:'button', onclick:() => {
        if (submit.disabled) return;
        beginQuestion(text);
        question.value = '';
        lastBody = {question:text, period:'default'};
        load();
      }}, h('span', {}, text.replace(/ \?/g, '\u00a0?')), h('span', {class:'crm-assistant-example-arrow', 'aria-hidden':'true'}, '→'))));

  function setExamplesVisible(visible) {
    examples.hidden = !visible;
    toggleExamples.setAttribute('aria-expanded', String(visible));
    toggleExamples.textContent = visible ? 'Masquer les exemples' : 'Voir les exemples';
  }

  function beginQuestion(text) {
    asked.textContent = text;
    asked.hidden = false;
    toggleExamples.hidden = false;
    if (examples.contains(document.activeElement)) toggleExamples.focus({preventScroll:true});
    setExamplesVisible(false);
  }

  asked.hidden = true;
  show(h('section', {class:'crm-assistant-page', 'aria-labelledby':'crm-assistant-title'},
    h('header', {class:'crm-assistant-head'}, h('h2', {id:'crm-assistant-title'}, title), toggleExamples),
    form, examples, asked, notice, results));
}

/** Rapport d’activité : HTML autonome du serveur, affiché à sa hauteur. */
function reportFrame(html){
 const frame=h('iframe',{title:'Rapport d’activité',style:'width:100%;min-height:70vh;border:0;background:#fff'});
 frame.addEventListener('load',()=>{try{frame.style.height=(frame.contentDocument.body.scrollHeight+40)+'px';}catch(e){}});
 frame.srcdoc='<!doctype html><meta charset="utf-8"><body style="margin:0;padding:12px;background:#fff">'+html+'</body>';
 return frame;
}
function printReport(html){
 const w=window.open('','_blank');if(!w)return false;
 w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>Rapport d’activité</title></head><body style="margin:16px;background:#fff">'+html+'</body></html>');
 w.document.close();w.focus();w.print();return true;
}
async function reportPage(){
 const today=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
 const from=h('input',{type:'date',value:today,'aria-label':'Du'}),to=h('input',{type:'date',value:today,'aria-label':'Au'});
 const out=h('div',{class:'card crm-report'}),msg=h('p',{role:'status'}),cfg=h('div');
 let html='';
 const gen=async()=>{msg.textContent='Génération…';out.replaceChildren(skel());
  try{const r=await api('/report?'+new URLSearchParams({from:from.value,to:to.value}));html=r.html;
   if(!me.can.report_settings)cfg.replaceChildren(h('p',{class:'muted'},r.auto.enabled?'Le rapport du jour est envoyé automatiquement à '+r.auto.time.replace(':',' h ')+' (sauf le vendredi).':'Envoi automatique désactivé.'));
   out.replaceChildren(reportFrame(html));msg.textContent='';}
  catch(e){out.replaceChildren();msg.textContent=e.message;}};
 const print=()=>{if(html&&!printReport(html))msg.textContent='Autorisez les fenêtres pour imprimer.';};
 const send=async e=>{const b=e.currentTarget;b.disabled=true;msg.textContent='Envoi…';
  try{const r=await api('/report/send',{method:'POST',body:{from:from.value,to:to.value}});msg.textContent='✔ Envoyé à '+r.sent+' adresse(s)'+(r.failed.length?' · échec : '+r.failed.join(', '):'')+'.';}
  catch(err){msg.textContent=err.message;}finally{b.disabled=false;}};
 show(h('h2',{},'Rapport d’activité',scopeNote()),h('div',{class:'card'},h('p',{class:'muted'},'Choisissez la période puis générez le rapport : chiffres clés comparés à la période précédente de même durée, analyse, graphiques, tableau par commercial. « Imprimer / PDF » permet de l’imprimer ou de l’enregistrer en PDF.'),
  h('div',{class:'bar'},h('label',{},'Du ',from),h('label',{},'Au ',to),h('button',{class:'primary',onclick:gen},'Générer'),h('button',{onclick:print},'🖨 Imprimer / PDF'),me.can.report_settings?h('button',{onclick:send},'✉ Envoyer maintenant'):''),msg),out,cfg);
 gen();
 if(!me.can.report_settings)return;
 try{
  const r=await api('/report/settings'),s=r.settings;
  const at=h('input',{type:'time',value:s.time||'16:30',required:true,'aria-label':'Heure d’envoi'});
  const on=h('input',{type:'checkbox',checked:s.enabled});
  const boxes=r.people.map(p=>{const c=h('input',{type:'checkbox',value:p.uid,checked:s.recipients.includes(p.uid)});return h('label',{style:'display:inline-block;min-width:240px'},c,' '+p.name+(p.email?'':' (sans e-mail : notification seulement)'));});
  const emails=h('textarea',{rows:2,'aria-label':'Autres adresses e-mail',placeholder:'direction@exemple.dz, …'},s.emails.join(', '));
  const m2=h('p',{role:'status'});
  cfg.replaceChildren(h('form',{class:'card',onsubmit:async e=>{e.preventDefault();m2.textContent='…';
   try{await api('/report/settings',{method:'POST',body:{enabled:on.checked,time:at.value,recipients:boxes.map(b=>b.querySelector('input')).filter(i=>i.checked).map(i=>i.value),emails:emails.value}});m2.textContent='✔ Réglages enregistrés.';}catch(err){m2.textContent=err.message;}}},
   h('h3',{},'Envoi automatique'),h('label',{},on,' Envoyer chaque jour d’ouverture (pas le vendredi) le rapport de la journée'),h('label',{},' à ',at),
   h('p',{class:'muted'},'Destinataires (e-mail et notification Call CRM) :'),h('div',{},boxes),h('label',{},'Autres adresses e-mail ',emails),
   s.last_sent?h('p',{class:'muted'},'Dernier envoi automatique : '+new Date(s.last_sent+'T00:00:00').toLocaleDateString('fr-FR')):'',
   h('div',{class:'bar'},h('button',{type:'submit',class:'primary'},'Enregistrer')),m2));
 }catch(e){cfg.replaceChildren(h('p',{class:'err'},e.message));}
}
function myEvaluationsPage(focus){
 if(!me.can.quality_mine){show(h('p',{class:'err'},'Accès refusé.'));return;}
 const msg=h('p',{class:'muted',role:'status'}),rows=h('div',{class:'crm-q-list'});
 show(h('h2',{},'Mes évaluations qualité'),h('div',{class:'card'},h('p',{class:'muted'},'Évaluations de vos appels et de vos conversations WhatsApp par le service qualité : note, détail par critère, commentaire. Réécoutez l’appel ou relisez la conversation pour progresser.'),msg,rows));
 api('/quality/mine').then(r=>{if(!r.rows.length){msg.textContent='Aucune évaluation pour le moment.';return;}
  const avg=Math.round(r.rows.reduce((a,x)=>a+(Number(x.eliminated)?0:Number(x.score)),0)/r.rows.length);msg.replaceChildren('Moyenne de vos '+r.rows.length+' dernières évaluations : ',qBadge(avg,false));
  rows.append(...r.rows.map(x=>{const det=h('details',{class:'crm-q-row crm-q-mine'+(Number(x.read_at)?'':' is-new'),open:String(x.id)===String(focus)},
    h('summary',{},qBadge(Number(x.score),Number(x.eliminated)),' ',x.kind==='wa'?'Conversation WhatsApp avec '+(x.wa_name||x.wa_phone||'un client')+' · du '+fmtDay(Number(x.period_from))+' au '+fmtDay(Number(x.period_to))
      :(x.direction==='inbound'?'Appel entrant':'Appel sortant')+' du '+(x.started_at||'')+' · '+qWho(x),Number(x.read_at)?'':h('strong',{class:'crm-q-new'},' · nouveau')),
    x.kind==='wa'?h('a',{href:'#wa='+x.conv_id},'Ouvrir la conversation'):recAudio({controls:true,preload:'none',src:API+'/yeastar/recordings/'+x.recording_id+'/audio'}),
    h('ul',{class:'crm-q-detail'},(x.scores||[]).map(c=>h('li',{},c.eliminatory?(c.value?'⛔ '+c.label+(c.note?' — '+c.note:''):''):c.label+' : '+(c.na?'NA':c.value+' / '+c.max)+(c.note?' — '+c.note:''))).filter(li=>li.textContent)),
    x.comment?h('p',{class:'crm-q-comment'},x.comment):'',h('small',{class:'muted'},'Évalué par '+(x.evaluator_name||'le service qualité')+' le '+fmt(Number(x.updated_at))),qAckBox(x));
   det.addEventListener('toggle',()=>{if(det.open&&!Number(x.read_at)){x.read_at=1;det.classList.remove('is-new');det.querySelector('.crm-q-new')?.remove();api('/quality/'+x.id+'/read',{method:'POST'}).catch(()=>{});}});
   if(det.open)det.dispatchEvent(new Event('toggle'));return det;}));}).catch(e=>{msg.textContent=e.message;});
}
/** Réponse du commercial à son évaluation : « J'ai compris » ou « Je conteste » (avec explication) ; l'évaluateur est prévenu. */
function qAckBox(x){
 const box=h('div',{class:'crm-q-ackbox'});
 const done=()=>box.replaceChildren(qAck(x.ack),' le '+fmt(Number(x.ack_at)),x.ack_comment?h('p',{class:'muted'},x.ack_comment):'');
 if(Number(x.ack)){done();return box;}
 const text=h('textarea',{rows:2,maxlength:2000,placeholder:'Votre réponse (obligatoire pour contester) : ce que vous retenez, ou ce qui vous semble injuste…','aria-label':'Réponse à l’évaluation'}),msg=h('p',{class:'err',role:'status'});
 const send=async state=>{try{const r=await api('/quality/'+x.id+'/ack',{method:'POST',body:{state,comment:text.value}});Object.assign(x,r.evaluation);done();}catch(e){msg.textContent=e.message;}};
 box.append(text,h('div',{class:'bar'},h('button',{class:'primary',onclick:()=>send(1)},'✔ J’ai compris'),h('button',{onclick:()=>send(2)},'✋ Je conteste')),msg);
 return box;
}
/** Tableau de bord qualité : moyenne par commercial, critères les plus ratés, évolution par semaine. */
function qualityStatsCard(){
 const from=h('input',{type:'date','aria-label':'Du'}),to=h('input',{type:'date','aria-label':'Au'});
 const select=(label,all)=>h('select',{'aria-label':label},h('option',{value:''},all));
 const team=select('Équipe','Toutes les équipes'),agent=select('Commercial','Tous les commerciaux'),
   evaluator=select('Qualiticien','Tous les qualiticiens');
 const kind=h('select',{'aria-label':'Type'},h('option',{value:''},'Appels et WhatsApp'),h('option',{value:'call'},'Appels'),h('option',{value:'wa'},'WhatsApp'));
 const out=h('div'),msg=h('p',{class:'muted',role:'status'}),exportMsg=h('span',{role:'status'});
 let offset=0,sort='updated_at',dir='desc',request=0,applied;
 const teamNames=new Map(), agentNames=new Map(), evaluatorNames=new Map();
 const fill=(field,options,names)=>{
  const previous=field.value;
  names.clear();
  for(const item of options)names.set(item.id??item.uid,item.name);
  field.replaceChildren(field.options[0],...[...names].map(([id,name])=>h('option',{value:id},name)));
  field.value=names.has(previous)?previous:'';
 };
 const td=(value,sortValue)=>h('td',sortValue===undefined?{}:{'data-sort':sortValue},value);
 const table=(heads,rows)=>h('div',{class:'crm-table-wrap'},h('table',{class:'t'},
  h('thead',{},h('tr',{},heads.map(title=>h('th',{scope:'col'},title)))),h('tbody',{},rows)));
 const columns=internal=>[
  ['updated_at','Date',x=>fmt(Number(x.updated_at))],['','Type',x=>x.kind==='wa'?'WhatsApp':'Appel'],['agent_name','Commercial',x=>x.agent_name],
  ['evaluator_name','Qualiticien',x=>x.evaluator_name],
  ['','N° dossier',x=>x.prospect_id?Number(x.prospect_id):'',x=>qualityDossier(x.recording_id,x.prospect_id)],
  ['','Client',qClientName],['','Wilaya',x=>x.wilaya||''],['','Produit demandé',x=>x.product||''],
  ['score','Note / 100',x=>Number(x.score)],
  ['eliminated','Éliminatoire',x=>Number(x.eliminated)?(x.eliminatory_criteria.join(', ')||'Oui'):'Non'],
  ['ack','Réponse',x=>({1:'Comprise',2:'Contestée'}[Number(x.ack)]||'—')],
  ['', 'Commentaire commercial',x=>x.comment||''],
  ...(internal?[['','Commentaire interne',x=>x.internal_comment||'']]:[])
 ];
 async function load(){
  const current=++request;
  const query={from:from.value,to:to.value,team:team.value,agent:agent.value,evaluator:evaluator.value,kind:kind.value,offset,sort,dir};
  msg.textContent='Chargement…';exportButton.disabled=true;out.replaceChildren();applied=null;
  try{
   const r=await api('/quality/stats?'+new URLSearchParams(query));
   if(current!==request)return;
   from.value=r.from;to.value=r.to;offset=r.offset;
   fill(team,r.teams,teamNames);fill(agent,r.options.agents,agentNames);fill(evaluator,r.options.evaluators,evaluatorNames);
   applied={...query,from:r.from,to:r.to};exportButton.disabled=!r.count;
   msg.replaceChildren(r.count?h('span',{},r.count+' évaluation(s) · moyenne ',qBadge(r.avg,false)):'Aucune évaluation sur cette période.');
   if(!r.count)return;
   const criteria=[...r.criteria].sort((a,b)=>Number(b.eliminatory)-Number(a.eliminatory)||(a.eliminatory?b.got-a.got:a.pct-b.pct));
   const fields=columns(r.internal);
   const heads=fields.map(([key,label])=>key?h('button',{type:'button',class:'sort-heading',onclick:()=>{
    dir=sort===key&&dir==='asc'?'desc':'asc';sort=key;offset=0;load();
   }},label+(sort===key?(dir==='asc'?' ↑':' ↓'):'')):label);
   const pager=h('div',{class:'bar'},h('button',{type:'button',disabled:offset===0,onclick:()=>{offset=Math.max(0,offset-50);load();}},'Précédent'),
    h('span',{},(offset+1)+' à '+(offset+r.rows.length)+' sur '+r.count),
    h('button',{type:'button',disabled:offset+r.rows.length>=r.count,onclick:()=>{offset+=50;load();}},'Suivant'));
   out.replaceChildren(
    h('h4',{},'Par commercial'),table(['Commercial','Évaluations','Moyenne','Éliminatoires','Contestées','Dernière'],r.agents.map(a=>h('tr',{},td(a.name),td(a.count),td(qBadge(a.avg,false),a.avg),td(a.eliminated),td(a.contested),td(fmt(a.last),a.last)))),
    h('h4',{},'Par critère'),table(['Critère','Résultat','Évaluations'],criteria.map(c=>h('tr',{},td(c.label),td(c.eliminatory?c.got+' cas · '+c.pct+' %':c.pct+' %'),td(c.n)))),
    h('h4',{},'Moyenne par semaine'),table(['Semaine','Moyenne','Évaluations'],r.weeks.map(w=>h('tr',{},td(w.week),td(w.avg+'/100',w.avg),td(w.count)))),
    h('h4',{},'Détail des évaluations'),table(heads,r.rows.map(x=>h('tr',{},fields.map(([, ,value,render])=>td((render||value)(x)))))),pager);
  }catch(e){if(current===request)msg.textContent=e.message;}
 }
 const exportButton=h('button',{type:'button',disabled:true,onclick:async()=>{
  if(!applied)return;
  const xlsx=window.XLSX;
  if(!xlsx){exportMsg.textContent='Excel indisponible. Recharge la page.';return;}
  const query={...applied,export:'1'};exportButton.disabled=true;exportMsg.textContent='Préparation de l’export…';
  try{
   const r=await api('/quality/stats?'+new URLSearchParams(query));
   const book=xlsx.utils.book_new();
   const add=(name,rows)=>xlsx.utils.book_append_sheet(book,xlsx.utils.aoa_to_sheet(rows),name);
   add('Synthèse',[['Période',r.from+' au '+r.to],['Équipe',teamNames.get(query.team)||'Toutes'],
    ['Commercial',agentNames.get(query.agent)||'Tous'],['Qualiticien',evaluatorNames.get(query.evaluator)||'Tous'],
    ['Évaluations',r.count],['Moyenne / 100',r.avg]]);
   add('Critères',[['Critère','Éliminatoire','Cas relevés','Évaluations','Pourcentage'],
    ...r.criteria.map(c=>[c.label,c.eliminatory?'Oui':'Non',c.eliminatory?c.got:null,c.n,c.pct])]);
   const fields=columns(r.internal);
   add('Évaluations',[['ID évaluation',...fields.map(([,label])=>label)],
    ...r.rows.map(row=>[Number(row.id),...fields.map(([, ,value])=>value(row))])]);
   add('Notes détaillées',[
    ['ID évaluation','Date','Commercial','Qualiticien','N° dossier','Client','Wilaya','Produit demandé','Critère','Points obtenus','Points maximum','Éliminatoire relevé','Commentaire du critère'],
    ...r.rows.flatMap(row=>(row.criteria_scores||[]).map(criterion=>[
     Number(row.id),fmt(Number(row.updated_at)),row.agent_name,row.evaluator_name,row.prospect_id?Number(row.prospect_id):'',qClientName(row),row.wilaya||'',row.product||'',criterion.label,
     criterion.eliminatory?null:(criterion.na?'NA':Number(criterion.value)),criterion.eliminatory?null:Number(criterion.max),
     criterion.eliminatory?(Number(criterion.value)?'Oui':'Non'):'',criterion.note||''
    ]))
   ]);
   const filename='callcrm_evaluations_'+r.from+'_'+r.to+'.xlsx';
   if(window.CRMApp?.saveFile)window.CRMApp.saveFile('data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,'+
     xlsx.write(book,{bookType:'xlsx',type:'base64'}),filename);
   else xlsx.writeFile(book,filename);
   exportMsg.textContent=r.rows.length+' évaluation(s) exportée(s).';
  }catch(e){exportMsg.textContent=e.message;}
  finally{exportButton.disabled=!applied;}
 }},'Exporter Excel');
 for(const filter of [from,to,team,agent,evaluator,kind])filter.addEventListener('change',()=>{offset=0;load();});
 const card=h('details',{class:'card crm-q-stats',open:!me.can.quality},h('summary',{},h('strong',{},'Rapport qualité')),
  h('div',{class:'bar'},h('label',{},'Du ',from),h('label',{},'Au ',to),team,agent,evaluator,kind,
   me.can.quality_export?exportButton:'',exportMsg),msg,out);
 card.addEventListener('toggle',()=>{if(card.open&&!applied)load();});
 if(card.open)load();
 return card;
}
/** Administration : fiches en double (même nom complet ou même e-mail) — fusionner dans la fiche choisie, ou écarter le groupe. */
function duplicatesCard(){
 const box=h('div',{class:'card crm-dups'}),list=h('div'),msg=h('p',{class:'muted',role:'status'});
 const group=g=>{const pick=h('div');let keep=g.rows.reduce((a,b)=>Number(b.calls)>Number(a.calls)?b:a).id;const m=h('p',{class:'err',role:'status'});
  const body=h('tbody',{},g.rows.map(r=>{const radio=h('input',{type:'radio',name:'dup-'+g.ids.join('-'),checked:String(r.id)===String(keep),'aria-label':'Garder cette fiche',onchange:()=>{keep=r.id;}});
   return h('tr',{},h('td',{},radio),h('td',{},h('a',{href:'#fiche='+r.id,onclick:e=>{e.preventDefault();detail(Number(r.id));}},[r.lastname,r.firstname].filter(Boolean).join(' ')||'—')),h('td',{},r.phone||''),h('td',{},r.email||''),h('td',{},r.status||''),h('td',{},r.assigned_name||'—'),h('td',{'data-sort':r.calls},String(r.calls)),h('td',{'data-sort':r.created_at},r.created_at?fmt(Number(r.created_at)):''));}));
  const card=h('article',{class:'crm-q-row crm-dup-group'},h('div',{},h('strong',{},(g.reason==='email'?'Même e-mail : ':'Même nom : ')+g.key),
   h('div',{class:'crm-table-wrap'},h('table',{class:'t'},h('thead',{},h('tr',{},['Garder','Nom','Téléphone','E-mail','Statut','Commercial','Appels','Créée'].map(t=>h('th',{},t)))),body)),
   h('div',{class:'bar'},h('button',{class:'primary',onclick:async()=>{const drop=g.ids.filter(i=>String(i)!==String(keep));if(!confirm('Fusionner '+drop.length+' fiche(s) dans la fiche choisie ? Appels, notes, pièces, WhatsApp et rendez-vous y sont rattachés, l’autre numéro est noté dans le commentaire, puis les autres fiches sont supprimées.'))return;
     try{await api('/duplicates/merge',{method:'POST',body:{keep,drop}});card.remove();msg.textContent='✔ Fiches fusionnées.';}catch(e){m.textContent=e.message;}}},'Fusionner dans la fiche choisie'),
    h('button',{onclick:async()=>{try{await api('/duplicates/ignore',{method:'POST',body:{ids:g.ids}});card.remove();}catch(e){m.textContent=e.message;}}},'Ce ne sont pas des doublons')),m));
  return card;};
 const load=async()=>{msg.textContent='Recherche…';try{const r=await api('/duplicates');list.replaceChildren(...r.groups.map(group));msg.textContent=r.groups.length?r.groups.length+' groupe(s) de fiches à vérifier.':'Aucune fiche en double.';}catch(e){msg.textContent=e.message;}};
 const det=h('details',{class:'crm-dups-details'},h('summary',{},'Afficher les doublons'),msg,list);
 det.addEventListener('toggle',()=>{if(det.open&&!list.childElementCount)load();});
 box.append(h('h3',{},'Fiches en double'),h('p',{class:'muted'},'Fiches qui ont le même nom complet (même dans un autre ordre) ou le même e-mail, souvent un client saisi avec un autre numéro. Choisissez la fiche à garder : l’historique des autres y est rattaché. Attention aux homonymes : vérifiez avant de fusionner.'),det);
 return box;
}
/** Administration : grille qualité (critères notés de 1 à 10 points, critères éliminatoires). */
function qualityGridCard(){
 const box=h('div',{class:'card crm-quality-grid'}),list=h('div'),out=h('p',{class:'muted',role:'status'});
 const kind=h('select',{'aria-label':'Grille',onchange:()=>{out.textContent='';api('/quality/grid?kind='+kind.value).then(g=>list.replaceChildren(...g.criteria.map(row))).catch(e=>{out.textContent=e.message;});}},
  h('option',{value:'call'},'Grille des appels'),h('option',{value:'wa'},'Grille des conversations WhatsApp'));
 const row=(c={label:'',max:2,eliminatory:false})=>{const label=h('input',{value:c.label,maxlength:160,placeholder:'Critère','aria-label':'Critère'}),max=h('input',{type:'number',min:1,max:10,value:c.max||2,style:'width:5em','aria-label':'Points maximum'}),elim=h('input',{type:'checkbox',checked:!!c.eliminatory});
  const upd=()=>{max.disabled=elim.checked;};elim.addEventListener('change',upd);upd();
  const r=h('div',{class:'bar crm-q-grid-row'},label,h('label',{},'Points ',max),h('label',{},elim,' Éliminatoire'),h('button',{type:'button','aria-label':'Supprimer le critère',onclick:()=>r.remove()},'✕'));
  r.read=()=>({label:label.value.trim(),max:Number(max.value)||2,eliminatory:elim.checked});return r;};
 box.append(h('h3',{},'Grille qualité'),kind,h('p',{class:'muted'},'Critères utilisés par le service qualité pour noter les appels ou les conversations WhatsApp. Note sur 100 = points obtenus / points possibles. Un critère éliminatoire coché met la note à 0. Les évaluations déjà faites gardent la grille de leur moment.'),list,
  h('button',{type:'button',onclick:()=>list.append(row())},'+ Ajouter un critère'),
  h('div',{class:'bar crm-sms-actions'},h('button',{class:'primary',onclick:async()=>{out.textContent='Enregistrement…';try{const g=await api('/quality/grid?kind='+kind.value,{method:'POST',body:{criteria:[...list.children].map(r=>r.read())}});list.replaceChildren(...g.criteria.map(row));out.textContent='✔ Grille enregistrée.';}catch(e){out.textContent=e.message;}}},'Enregistrer')),out);
 api('/quality/grid').then(g=>list.replaceChildren(...g.criteria.map(row))).catch(e=>{out.textContent=e.message;});
 return box;
}

})();
