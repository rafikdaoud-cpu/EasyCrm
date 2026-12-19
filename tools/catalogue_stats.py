#!/usr/bin/env python3
"""Statistiques des catalogues publics (cloud.csmtaksit.dz/catalogue/*) lues dans les journaux Apache.

Lancé chaque heure par cron (voir docs/DEPLOY_NEXTCLOUD.md) ; écrit un JSON lu par Call CRM
(menu « Catalogues », super administrateur). Compte les pages ouvertes et les signaux envoyés par
les pages, sans cookie (/catalogue/v.gif?c=…&t=…&n=…&k=…&u=campagne) : vue (fiche ouverte), wa (clic WhatsApp),
q (recherche, k = résultats), f (filtre), ec (références vues à l'écran), sc (profondeur %).
Le clic WhatsApp ajoute au message un code « CSM-EM-REF/campagne » : relu dans les messages WhatsApp reçus
par Call CRM, il relie la visite au client et à son statut.
Exclut robots, appels du serveur, bureau et toute adresse qui a utilisé Nextcloud ou gestion le même jour (personnel).
"""
import collections, datetime, glob, gzip, itertools, json, os, re, subprocess, sys, urllib.parse

LOGS = '/var/log/apache2/domlogs/csmtak11/'
ARCHIVES = '/home/csmtak11/logs/'
OUT = '/home/csmtak11/.config/callcrm/catalogue-stats.json'
# copie pour gestion (Support → Marketing), dans son volume privé monté sur /app/data ; propriétaire = utilisateur du conteneur
GESTION = ('/var/lib/containers/storage/volumes/csmtaksit_gestion_private_data/_data/marketing/catalogue-stats.json', 10001)
INTERNAL = ('197.140.142.231', '127.0.0.1', '::1', '100.')   # serveur et Netbird
OFFICE = {'105.96.54.136'}                                   # adresse du bureau (annuaire AD)
CATS = ('electromenager', 'electronique', 'meubles', 'motos', 'packs')
LINE = re.compile(r'^(\S+) \S+ \S+ \[(\d+/\w+/\d+):(\d+):[^\]]*\] "GET (\S+) HTTP[^"]*" (\d{3}) \S+ "([^"]*)" "([^"]*)"')
PAGE = re.compile(r'^/catalogue/([a-z]+)/(fr/)?(?:index\.html)?(?:\?(.*))?$')
# pages qui exigent une connexion (les pages publiques comme Réclamations ou le thème n'en font pas partie)
DAYS = {}
STAFF_HINT = re.compile(r'"GET /(?:index\.php/|remote\.php/|ocs/v|apps/|gestion/|crm/|finance/|banque/)')
STAFF = re.compile(r'^/(?:index\.php/)?apps/(?:callcrm|files|spreed|dashboard|calendar|contacts|mail|deck)/|^/remote\.php/|^/ocs/v[12]\.php/apps/(?:notifications|user_status)/|^/(?:gestion|crm|finance|banque)/')
CODE = re.compile(r'CSM-(EM|EL|ME|MO|PK)(?:-([A-Z0-9]{1,16}))?(?:/([a-z0-9-]{1,20}))?')
SHORT = {'EM': 'electromenager', 'EL': 'electronique', 'ME': 'meubles', 'MO': 'motos', 'PK': 'packs'}
DB = 'csmtak11_nextcloud'
BOT = re.compile(r'bot|crawl|spider|slurp|curl|wget|python|ApacheBench|Headless|Playwright|Go-http|scan|facebookexternalhit|WhatsApp/|preview|okhttp|java/', re.I)


def source(qs, ref):
    # Page précédente sur cloud.csmtaksit.dz : le visiteur passe d'un catalogue (ou du formulaire) à un autre, ce n'est pas une nouvelle arrivée.
    host = urllib.parse.urlsplit(ref if '://' in ref else '').hostname or ''
    if host == 'cloud.csmtaksit.dz' and not re.search(r'fbclid|facebook|instagram|tiktok', qs or '', re.I):
        return 'Navigation entre catalogues'
    r = ((qs or '') + ' ' + ref).lower()
    for name, pat in (('Facebook', r'facebook|fbclid|fb\.com|m\.facebook'), ('Instagram', 'instagram'), ('TikTok', 'tiktok'),
                      ('WhatsApp', r'whatsapp|wa\.me'), ('Google', 'google'), ('Site csmtaksit.dz', 'csmtaksit')):
        if re.search(pat, r):
            return name
    return 'Lien direct (WhatsApp, SMS, favori)' if ref in ('-', '') else 'Autre site'


def camp(v):
    """Nom de campagne normalisé comme dans la page (utm_campaign, sinon utm_source)."""
    return re.sub(r'[^a-z0-9-]', '', (v or '').lower())[:20]


def refkey(name):
    return re.sub(r'[^A-Z0-9]', '', name.split(' · ')[-1].upper())[:16]


PROSPECTS = '/home/csmtak11/csm-prospects-private/registrations.sqlite'
PSRC = '/home/csmtak11/cloud.csmtaksit.dz/prospects/src/'
VID = re.compile(r'[a-z0-9]{12,24}')
PPAGE = re.compile(r'^/prospects/(?:index\.php)?(?:\?(.*))?$')
FIELDS = {'name': 'Nom', 'sex': 'Sexe', 'phone': 'Téléphone', 'email': 'E-mail', 'category': 'Catégorie', 'profession': 'Profession',
          'salary': 'Salaire', 'account': 'Compte (CCP / banque)', 'wilaya': 'Wilaya', 'comment': 'Commentaire', 'consent': 'Accord (case à cocher)'}


def php_labels(file, pattern):
    """Libellés français d'une liste PHP du formulaire (clé => ['Français', 'Arabe'])."""
    try:
        return dict(re.findall(pattern, open(PSRC + file, encoding='utf-8').read()))
    except OSError:
        return {}


def status_labels():
    cfg = subprocess.run(['mysql', '-N', '-B', '--raw', DB, '-e', "SELECT configvalue FROM oc_appconfig WHERE appid='callcrm' AND configkey='statuses_cfg'"],
                         capture_output=True, text=True, timeout=60, check=True).stdout
    return {x['key']: x['label'] for x in json.loads(cfg or '[]')}


def people(ids):
    """Fiches Call CRM : id -> (nom, téléphone, commercial)."""
    ids = sorted({int(i) for i in ids if str(i).isdigit()}); out = {}
    try:
        for k in range(0, len(ids), 500):
            sql = ("SELECT p.id, TRIM(CONCAT(COALESCE(p.lastname,''),' ',COALESCE(p.firstname,''))), COALESCE(p.phone,''), COALESCE(u.displayname, JSON_UNQUOTE(JSON_EXTRACT(a.data, '$.displayname.value')), p.assigned_to, '') "
                   "FROM oc_callcrm_prospects p LEFT JOIN oc_users u ON u.uid = p.assigned_to LEFT JOIN oc_accounts a ON a.uid = p.assigned_to WHERE p.id IN (%s)" % ','.join(map(str, ids[k:k + 500])))
            for line in subprocess.run(['mysql', '-N', '-B', DB, '-e', sql], capture_output=True, text=True, timeout=60, check=True).stdout.splitlines():
                a = (line.split('\t') + ['', '', ''])[:4]
                out[int(a[0])] = (a[1], a[2], '' if a[3] == 'NULL' else a[3])
    except (OSError, subprocess.SubprocessError, ValueError):
        pass
    return out


def registrations():
    """Demandes envoyées par le formulaire /prospects/ : [(jour, catégorie, source, campagne, wilaya, statut Call CRM)]."""
    import sqlite3
    try:
        db = sqlite3.connect(f'file:{PROSPECTS}?mode=ro', uri=True)
        rows = db.execute('SELECT substr(created_at,1,10), category, wilaya, attribution, crm_id, substr(created_at,1,16), name, phone FROM registrations').fetchall()
        db.close()
    except sqlite3.Error:
        return []
    ids = sorted({int(r[4]) for r in rows if r[4]})
    status = {}
    try:
        labels = status_labels()
        for i in range(0, len(ids), 500):
            out = subprocess.run(['mysql', '-N', '-B', DB, '-e', 'SELECT id, status FROM oc_callcrm_prospects WHERE id IN (%s)' % ','.join(map(str, ids[i:i + 500]))],
                                 capture_output=True, text=True, timeout=60, check=True).stdout
            status.update({int(a): labels.get(b, b) for a, b in (l.split('\t') for l in out.splitlines() if '\t' in l)})
    except (OSError, subprocess.SubprocessError, ValueError):
        pass
    cats = php_labels('Fields.php', r"'([a-z]+)' => \['([^']+)'"); wil = php_labels('wilayas.php', r"'(\d+)' => \['([^']+)'")
    who = people(r[4] for r in rows if r[4])
    out = []
    for day, cat, w, attr, crm, at, fname, fphone in rows:
        try:
            a = json.loads(attr) if attr else {}
        except ValueError:
            a = {}
        qs = urllib.parse.urlencode(a)
        out.append((day, cats.get(cat, cat), source(qs, '-'), camp(a.get('utm_campaign') or a.get('utm_source') or ('facebook' if a.get('fbclid') else '')) or '(sans campagne)',
                    wil.get(w, w or '—'), status.get(int(crm), 'Fiche supprimée') if crm else 'Pas encore dans Call CRM',
                    int(crm) if crm else None, at.replace('T', ' '), *(who.get(int(crm)) if crm and int(crm) in who else (fname, fphone, ''))))
    return out


def leads():
    """Conversations WhatsApp dont un message reçu porte un code catalogue : [(code, statut du client)], premier code par conversation."""
    sql = ("SELECT m.conv_id, REPLACE(REPLACE(m.body, '\\n', ' '), '\\t', ' '), COALESCE(p.status, ''), DATE(FROM_UNIXTIME(m.created_at)), COALESCE(c.prospect_id, ''), DATE_FORMAT(FROM_UNIXTIME(m.created_at), '%Y-%m-%d %H:%i'), COALESCE(c.name, ''), COALESCE(c.phone, '') FROM oc_callcrm_wa_msg m "
           "JOIN oc_callcrm_wa_conv c ON c.id = m.conv_id LEFT JOIN oc_callcrm_prospects p ON p.id = c.prospect_id "
           "WHERE m.direction = 'in' AND m.body LIKE '%CSM-%' ORDER BY m.created_at")
    try:
        rows = subprocess.run(['mysql', '-N', '-B', DB, '-e', sql], capture_output=True, text=True, timeout=60, check=True).stdout
        labels = status_labels()
    except (OSError, subprocess.SubprocessError, ValueError):
        return []
    out, done = [], set()
    for line in rows.splitlines():
        conv, body, status, day, pid, at, cname, cphone = (line.split('\t') + [''] * 7)[:8]
        m = CODE.search(body)
        if m and conv not in done:
            done.add(conv)
            out.append([m.group(0), labels.get(status, status) if status else 'Pas encore fiche client', day, int(pid) if pid.isdigit() else None, at, cname, cphone, ''])
    who = people(r[3] for r in out if r[3])
    for r in out:
        if r[3] in who:
            r[5], r[6], r[7] = who[r[3]]
    out = [tuple(r) for r in out]
    return out


def read(paths):
    for p in paths:
        op = gzip.open if p.endswith('.gz') else open
        try:
            with op(p, 'rt', errors='ignore') as f:
                yield from f
        except OSError:
            continue


def parse(cloud_lines, staff_lines=()):
    """Lecture des journaux (la partie lente) : visites catalogues / formulaire, et adresses du personnel par jour."""
    staff = collections.defaultdict(set)          # jour -> adresses du personnel
    hits = []
    for line in itertools.chain(staff_lines, cloud_lines):
        if '/catalogue/' not in line and '/prospects/' not in line and not STAFF_HINT.search(line):
            continue
        m = LINE.match(line)
        if not m:
            continue
        ip, d, hour, path, st, ref, ua = m.groups()
        if STAFF.match(path):
            staff[d].add(ip)
        elif path.startswith(('/catalogue/', '/prospects/')):
            hits.append((ip, d, int(hour), path, st, ref, ua))
    return hits, staff


def compute(cloud_lines, staff_lines=(), contacts=(), regs=(), start=None, end=None):
    return aggregate(*parse(cloud_lines, staff_lines), contacts, regs, start, end)


def aggregate(hits, staff, contacts=(), regs=(), start=None, end=None):
    """Comptes sur la période du start au end (jours ISO inclus ; None = tout)."""
    inside = lambda day: (not start or day >= start) and (not end or day <= end)
    contacts = [c for c in contacts if len(c) < 3 or not c[2] or inside(c[2])]
    regs = [r for r in regs if inside(r[0])]
    views = collections.Counter(); visitors = collections.defaultdict(set); daily = {}
    sources = collections.Counter(); devices = collections.Counter(); lang = collections.Counter(); hours = collections.Counter()
    products = {}; wa = collections.Counter(); excluded = 0; seen = set()
    searches = {}; filters = collections.Counter(); screen = collections.Counter(); depth = {}
    camps = {}
    ids = {}; consent = collections.Counter()   # cookie csm_v (visiteurs qui l'ont accepté, depuis le 19/12/2026)
    pf = {'vues': 0, 'visiteurs': set(), 'debut': set(), 'envoi': set(), 'abandon': collections.Counter(), 'categorie': collections.Counter(),
          'sources': collections.Counter(), 'jours': {}}
    def cp(u):
        return camps.setdefault(u, {'campagne': u, 'vues': 0, 'visiteurs': set(), 'fiches': 0, 'whatsapp': 0, 'contacts': 0, 'statuts': collections.Counter()})
    for ip, d, hour, path, st, ref, ua in hits:
        if st not in ('200', '304') or ip.startswith(INTERNAL) or BOT.search(ua):
            continue
        day = DAYS.get(d) or DAYS.setdefault(d, datetime.datetime.strptime(d, '%d/%b/%Y').date().isoformat())
        if not inside(day):
            continue
        if ip in OFFICE or ip in staff.get(d, ()):
            excluded += bool(PAGE.match(path)) and st == '200'
            continue
        who = (ip, ua)
        if path.startswith('/catalogue/v.gif?'):
            q = urllib.parse.parse_qs(path.split('?', 1)[1])
            cat, kind, name = q.get('c', [''])[0], q.get('t', [''])[0], q.get('n', [''])[0].strip()
            u = camp(q.get('u', [''])[0])
            vid = q.get('v', [''])[0]
            if VID.fullmatch(vid) and (cat in CATS or cat == 'prospects'):
                r = ids.setdefault(vid, {'jours': set(), 'catalogues': set()}); r['jours'].add(day); r['catalogues'].add(cat)
            if kind == 'ck':                     # choix du bandeau cookies : une fois par visiteur et par jour
                if name in ('oui', 'non') and ('ck', who, day) not in seen:
                    seen.add(('ck', who, day)); consent[name] += 1
                continue
            if kind == 'pv':                     # page vue d'un visiteur qui a accepté le cookie (sert seulement à le reconnaître)
                continue
            if cat == 'prospects':               # formulaire de demande : une fois par visiteur et par jour
                k = (who, day)
                if kind in ('debut', 'envoi'):
                    pf[kind].add(k)
                elif kind == 'abandon' and k not in pf['envoi'] and ('ab', k) not in seen:
                    seen.add(('ab', k)); pf['abandon'][FIELDS.get(name, name[:30] or '—')] += 1
                elif kind == 'categorie' and ('pc', name, k) not in seen:
                    seen.add(('pc', name, k)); pf['categorie'][name[:30]] += 1
                continue
            if cat not in CATS:
                continue
            if kind == 'ec':                     # références vues à l'écran (une fois par visiteur et par jour)
                for r in filter(None, name.split('|')[:200]):
                    if (cat, 'ec', r[:16], who, day) not in seen:
                        seen.add((cat, 'ec', r[:16], who, day)); screen[(cat, r[:16])] += 1
                continue
            if kind == 'sc':
                k = (cat, who, day); depth[k] = max(depth.get(k, 0), int(name) if name.isdigit() and int(name) <= 100 else 0)
                continue
            name = name[:90]
            if kind == 'q':
                term = name.lower()[:60]
                if not term or (cat, 'q', term, who, day) in seen:
                    continue
                seen.add((cat, 'q', term, who, day))
                r = searches.setdefault((cat, term), {'catalogue': cat, 'terme': term, 'recherches': 0, 'sans_resultat': 0})
                r['recherches'] += 1; r['sans_resultat'] += q.get('k', [''])[0] == '0'
                continue
            if kind == 'f':
                if name and (cat, 'f', name, who, day) not in seen:
                    seen.add((cat, 'f', name, who, day)); filters[(cat, name)] += 1
                continue
            if kind not in ('vue', 'wa'):
                continue
            key = (cat, kind, name, who, day)
            if key in seen:                      # un même visiteur compte une fois par produit et par jour
                continue
            seen.add(key)
            if kind == 'wa':
                wa[cat] += 1
            if u:
                cp(u)['fiches' if kind == 'vue' else 'whatsapp'] += 1
            if name:
                p = products.setdefault((cat, name), {'catalogue': cat, 'produit': name, 'vues': 0, 'whatsapp': 0})
                p['vues' if kind == 'vue' else 'whatsapp'] += 1
            continue
        pm = PPAGE.match(path)
        if pm:
            qs = pm.group(1) or ''
            if re.search(r'(^|&)r=', qs) or (st == '304' and (who, day, 'p') in seen):
                continue                         # page de confirmation après envoi
            seen.add((who, day, 'p'))
            pf['vues'] += 1; pf['visiteurs'].add(who); pf['sources'][source(qs, ref)] += 1
            r = pf['jours'].setdefault(day, {'jour': day, 'vues': 0, 'visiteurs': set()}); r['vues'] += 1; r['visiteurs'].add(who)
            continue
        m = PAGE.match(path)
        if not m or m.group(1) not in CATS:
            continue
        cat, fr, qs = m.groups()
        if st == '304' and (who, day, path) in seen:
            continue
        seen.add((who, day, path))
        views[cat] += 1; visitors[cat].add(who)
        qd = urllib.parse.parse_qs(qs or '')
        u = camp((qd.get('utm_campaign') or qd.get('utm_source') or [''])[0])
        if u:
            cp(u)['vues'] += 1; camps[u]['visiteurs'].add(who)
        row = daily.setdefault(day, {'jour': day, 'vues': 0, 'visiteurs': set(), **{c: 0 for c in CATS}})
        row['vues'] += 1; row[cat] += 1; row['visiteurs'].add(who)
        sources[source(qs, ref)] += 1
        devices['Mobile' if re.search(r'Mobi|Android|iPhone|iPad', ua) else 'Ordinateur'] += 1
        lang['Français' if fr else 'Arabe'] += 1
        hours[hour] += 1
    for p in products.values():
        p['ecran'] = 0
    index = {(p['catalogue'], refkey(p["produit"])): p for p in products.values()}
    for (cat, r), n in screen.items():
        p = index.get((cat, r)) or products.setdefault((cat, r), {'catalogue': cat, 'produit': r, 'vues': 0, 'whatsapp': 0, 'ecran': 0})
        p['ecran'] += n
    deep = {c: collections.Counter() for c in CATS}
    for (cat, _, _), d in depth.items():
        deep[cat][d] += 1
    leads_by = {}; statuses = collections.Counter()
    for code, status, *_ in contacts:
        m = CODE.fullmatch(code) or CODE.search(code)
        cat, r, u = SHORT[m.group(1)], m.group(2) or '', m.group(3) or ''
        row = leads_by.setdefault((cat, r), {'cle': f'{cat}|{r}', 'catalogue': cat, 'produit': (index.get((cat, r)) or {}).get('produit', r or '(catalogue)'), 'contacts': 0, 'statuts': collections.Counter()})
        row['contacts'] += 1; row['statuts'][status] += 1; statuses[status] += 1
        if u:
            cp(u)['contacts'] += 1; camps[u]['statuts'][status] += 1
    first = min(pf['jours'], default=None)
    recent = regs if start else [r for r in regs if not first or r[0] >= first]   # inscriptions sur la même période que les visites
    pj = pf['jours']
    for r in recent:
        pj.setdefault(r[0], {'jour': r[0], 'vues': 0, 'visiteurs': set()}).setdefault('demandes', 0)
        pj[r[0]]['demandes'] += 1
    def by(i, extra=None):
        rows = {}
        for r in recent:
            x = rows.setdefault(r[i], {'nom': r[i], 'demandes': 0, 'statuts': collections.Counter()}); x['demandes'] += 1; x['statuts'][r[5]] += 1
        for k, n in (extra or {}).items():
            rows.setdefault(k, {'nom': k, 'demandes': 0, 'statuts': collections.Counter()})['visites'] = n
        return [dict(x, statuts=dict(x['statuts'])) for x in sorted(rows.values(), key=lambda x: (-x['demandes'], -x.get('visites', 0), x['nom']))]
    pstat = collections.Counter(r[5] for r in recent)
    prospects = {
        'vues': pf['vues'], 'visiteurs': len(pf['visiteurs']), 'commences': len(pf['debut']), 'envoyes': len(pf['envoi']),
        'abandons': sum(pf['abandon'].values()), 'demandes': len(recent), 'demandes_total': len(regs),
        'statuts': [s for s, _ in pstat.most_common()],
        'abandon_champs': [{'champ': c, 'abandons': n} for c, n in pf['abandon'].most_common()],
        'categories_choisies': [{'categorie': c, 'choix': n} for c, n in pf['categorie'].most_common()],
        'par_categorie': by(1), 'par_source': by(2, dict(pf['sources'])), 'par_campagne': by(3), 'par_wilaya': by(4)[:60],
        'jours': [dict(r, visiteurs=len(r['visiteurs']), demandes=r.get('demandes', 0)) for r in sorted(pj.values(), key=lambda r: r['jour'], reverse=True)],
    }
    fiches = [{'date': r[7], 'origine': 'Formulaire', 'fiche': r[6], 'nom': r[8], 'telephone': r[9], 'commercial': r[10], 'produit': r[1], 'wilaya': r[4],
               'source': r[2], 'campagne': r[3], 'statut': r[5]} for r in regs if len(r) > 10]
    for c in contacts:
        if len(c) > 7:
            m = CODE.search(c[0]); cat, ref = SHORT[m.group(1)], m.group(2) or ''
            fiches.append({'date': c[4], 'origine': 'WhatsApp catalogue', 'cle': f'{cat}|{ref}', 'fiche': c[3], 'nom': c[5], 'telephone': c[6], 'commercial': c[7],
                           'produit': (index.get((cat, ref)) or {}).get('produit') or ' '.join(filter(None, (cat, ref))), 'wilaya': '', 'source': 'WhatsApp',
                           'campagne': m.group(3) or '', 'statut': c[1]})
    fiches.sort(key=lambda f: f['date'] or '', reverse=True)
    days = sorted(daily.values(), key=lambda r: r['jour'], reverse=True)
    for r in days:
        r['visiteurs'] = len(r['visiteurs'])
    return {
        'generated_at': datetime.datetime.now().isoformat(timespec='seconds'),
        'since': start or (days[-1]['jour'] if days else None), 'du': start, 'au': end,
        'total': {'vues': sum(views.values()), 'visiteurs': len(set().union(*visitors.values())) if visitors else 0,
                  'whatsapp': sum(wa.values()), 'exclus_personnel': excluded, 'contacts': len(contacts)},
        'catalogues': [{'catalogue': c, 'vues': views[c], 'visiteurs': len(visitors[c]), 'whatsapp': wa[c]} for c in CATS],
        'jours': days,
        'sources': [{'source': s, 'vues': n} for s, n in sources.most_common()],
        'appareils': [{'appareil': s, 'vues': n} for s, n in devices.most_common()],
        'langues': [{'langue': s, 'vues': n} for s, n in lang.most_common()],
        'heures': [{'heure': h, 'vues': hours[h]} for h in range(24)],
        'produits': sorted(products.values(), key=lambda p: (-p['whatsapp'] - p['vues'], -p['ecran'], p['produit']))[:400],
        'recherches': sorted(searches.values(), key=lambda r: (-r['recherches'], r['terme']))[:300],
        'filtres': [{'catalogue': c, 'filtre': f, 'clics': n} for (c, f), n in filters.most_common(200)],
        'profondeur': [{'catalogue': c, 'visites': sum(deep[c].values()), **{str(d): deep[c][d] for d in (25, 50, 75, 100)}} for c in CATS],
        'statuts': [s for s, _ in statuses.most_common()],
        'contacts': [dict(r, statuts=dict(r['statuts'])) for r in sorted(leads_by.values(), key=lambda r: -r['contacts'])],
        'prospects': prospects,
        'fiches': fiches[:2000],
        'cookies': {'acceptes': consent['oui'], 'refuses': consent['non'], 'visiteurs': len(ids),
                    'revenus': sum(len(r['jours']) > 1 for r in ids.values()),
                    'plusieurs_catalogues': sum(len(r['catalogues'] - {'prospects'}) > 1 for r in ids.values()),
                    'formulaire': sum('prospects' in r['catalogues'] for r in ids.values()),
                    'catalogue_puis_formulaire': sum('prospects' in r['catalogues'] and len(r['catalogues']) > 1 for r in ids.values()),
                    'jours_moyens': round(sum(len(r['jours']) for r in ids.values()) / len(ids), 1) if ids else 0},
        'campagnes': [dict(c, visiteurs=len(c['visiteurs']), statuts=dict(c['statuts'])) for c in sorted(camps.values(), key=lambda c: (-c['vues'], c['campagne']))],
    }


REQUESTS = {'callcrm': ('/home/csmtak11/.config/callcrm/catalogue-stats.refresh', '/home/csmtak11/.config/callcrm/catalogue-stats-periode.json', 'csmtak11'),
            'gestion': (os.path.dirname(GESTION[0]) + '/catalogue-stats.refresh', os.path.dirname(GESTION[0]) + '/catalogue-stats-periode.json', GESTION[1])}
ISO = re.compile(r'^\d{4}-\d{2}-\d{2}$')


def save(path, data, owner):
    """Écriture atomique ; owner = nom d'utilisateur (0640) ou uid du conteneur gestion."""
    if not os.path.isdir(os.path.dirname(os.path.dirname(path))):
        return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False)
    os.chmod(tmp, 0o640)
    try:
        if isinstance(owner, int):
            for p in (os.path.dirname(path), tmp):
                os.chown(p, owner, owner)
        else:
            import pwd
            u = pwd.getpwnam(owner); os.chown(tmp, u.pw_uid, u.pw_gid)
    except (KeyError, PermissionError):
        pass
    os.replace(tmp, path)


def periods(today):
    """Périodes précalculées ; la semaine commence le dimanche (semaine de travail dim–jeu)."""
    t = today.isoformat(); y = (today - datetime.timedelta(days=1)).isoformat()
    w = (today - datetime.timedelta(days=(today.weekday() + 1) % 7)).isoformat()
    m = today.replace(day=1).isoformat()
    return {'aujourdhui': (t, t), 'hier': (y, y), 'semaine': (w, t), 'mois': (m, t)}


def main(argv=()):
    wanted = {}
    if '--demandes' in argv:                     # cron chaque minute : seulement si « Actualiser » ou une période a été demandé
        for side, (req, _, _) in REQUESTS.items():
            try:
                text = open(req).read().split(); os.remove(req)
            except OSError:
                continue
            wanted[side] = tuple(text[:2]) if len(text) >= 2 and ISO.match(text[0]) and ISO.match(text[1]) and text[0] <= text[1] else None
        if not wanted:
            return 0
    cloud = sorted(glob.glob(ARCHIVES + 'cloud.csmtaksit.dz-ssl_log-*.gz'), key=os.path.getmtime) + [LOGS + 'cloud.csmtaksit.dz-ssl_log']
    staff = glob.glob(LOGS + 'gestion.csmtaksit.dz-ssl_log') + glob.glob(ARCHIVES + 'gestion.csmtaksit.dz-ssl_log-*.gz')
    hits, who = parse(read(cloud), read(staff))
    contacts, regs = leads(), registrations()
    data = aggregate(hits, who, contacts, regs)
    data['periodes'] = {k: aggregate(hits, who, contacts, regs, a, b) for k, (a, b) in periods(datetime.date.today()).items()}
    save(OUT, data, 'csmtak11')
    save(GESTION[0], data, GESTION[1])
    for side, rng in wanted.items():
        if rng:
            _, out, owner = REQUESTS[side]
            save(out, aggregate(hits, who, contacts, regs, *rng), owner)


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
