// Compteurs partagés : une seule requête pour les demandes rapprochées, et valeur fraîche après une écriture.
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const source = fs.readFileSync(process.argv[2] || path.join(__dirname, '../callcrm/js/app.js'), 'utf8');
const code = source.slice(source.indexOf('const sharedGets'), source.indexOf("// ---- file d'attente hors ligne"));
let calls = [], fail = false;
const fetch = async (url, o) => { calls.push(o.method + ' ' + url); if (fail) throw new Error('réseau'); return {ok: true, json: async () => ({n: calls.length})}; };
const {api, apiShared} = new Function('fetch', 'API', 'tok', 'FormData', 'assistantOnly', code + '\nreturn {api, apiShared};')(fetch, '', () => '', class {}, false);
(async () => {
  await Promise.all([apiShared('/counters'), apiShared('/counters')]); await apiShared('/counters');
  assert.equal(calls.length, 1, 'demandes rapprochées regroupées');
  await api('/call', {method: 'POST', body: {}}); await apiShared('/counters');
  assert.equal(calls.length, 3, 'compteur relu après une écriture');
  await api('/wa/12'); await apiShared('/counters');
  assert.equal(calls.length, 5, 'compteur relu après ouverture d’une conversation');
  await api('/call', {method: 'POST', body: {}}); fail = true;
  await assert.rejects(apiShared('/counters')); fail = false; await apiShared('/counters');
  console.log('Compteurs partagés : vérifiés');
})();
