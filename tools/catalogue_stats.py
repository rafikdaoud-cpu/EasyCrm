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
STAFF = re.compile(r'^/(?:index\.php/)?apps/(?:callcrm|files|spreed|dashboard|calendar|contacts|mail|deck)/|^/remote\.php/|^/ocs/v[12]\.php/apps/(?:notifications|user_status)/|^/(?:gestion|crm|finance|banque)/')
CODE = re.compile(r'CSM-(EM|EL|ME|MO|PK)(?:-([A-Z0-9]{1,16}))?(?:/([a-z0-9-]{1,20}))?')
SHORT = {'EM': 'electromenager', 'EL': 'electronique', 'ME': 'meubles', 'MO': 'motos', 'PK': 'packs'}
DB = 'csmtak11_nextcloud'
BOT = re.compile(r'bot|crawl|spider|slurp|curl|wget|python|ApacheBench|Headless|Playwright|Go-http|scan|facebookexternalhit|WhatsApp/|preview|okhttp|java/', re.I)


def source(qs, ref):
    r = ((qs or '') + ' ' + ref).lower()
    for name, pat in (('Facebook', r'facebook|fbclid|fb\.com|m\.facebook'), ('Instagram', 'instagram'), ('TikTok', 'tiktok'),
                      ('WhatsApp', r'whatsapp|wa\.me'), ('Google', 'google'), ('Site CSM Taksit', 'csmtaksit')):
        if re.search(pat, r):
            return name
    return 'Lien direct (WhatsApp, SMS, favori)' if ref in ('-', '') else 'Autre site'


def camp(v):
    """Nom de campagne normalisé comme dans la page (utm_campaign, sinon utm_source)."""
    return re.sub(r'[^a-z0-9-]', '', (v or '').lower())[:20]


def refkey(name):
    return re.sub(r'[^A-Z0-9]', '', name.split(' · ')[-1].upper())[:16]


def leads():
    """Conversations WhatsApp dont un message reçu porte un code catalogue : [(code, statut du client)], premier code par conversation."""
    sql = ("SELECT m.conv_id, REPLACE(REPLACE(m.body, '\\n', ' '), '\\t', ' '), COALESCE(p.status, '') FROM oc_callcrm_wa_msg m "
           "JOIN oc_callcrm_wa_conv c ON c.id = m.conv_id LEFT JOIN oc_callcrm_prospects p ON p.id = c.prospect_id "
           "WHERE m.direction = 'in' AND m.body LIKE '%CSM-%' ORDER BY m.created_at")
    try:
        rows = subprocess.run(['mysql', '-N', '-B', DB, '-e', sql], capture_output=True, text=True, timeout=60, check=True).stdout
        cfg = subprocess.run(['mysql', '-N', '-B', '--raw', DB, '-e', "SELECT configvalue FROM oc_appconfig WHERE appid='callcrm' AND configkey='statuses_cfg'"],
                             capture_output=True, text=True, timeout=60, check=True).stdout
        labels = {x['key']: x['label'] for x in json.loads(cfg or '[]')}
    except (OSError, subprocess.SubprocessError, ValueError):
        return []
    out, done = [], set()
    for line in rows.splitlines():
        conv, body, status = (line.split('\t') + ['', ''])[:3]
        m = CODE.search(body)
        if m and conv not in done:
            done.add(conv)
            out.append((m.group(0), labels.get(status, status) if status else 'Pas encore fiche client'))
    return out


def read(paths):
    for p in paths:
        op = gzip.open if p.endswith('.gz') else open
        try:
            with op(p, 'rt', errors='ignore') as f:
                yield from f
        except OSError:
            continue


def compute(cloud_lines, staff_lines=(), contacts=()):
    staff = collections.defaultdict(set)          # jour -> adresses du personnel
    hits = []
    for line in itertools.chain(staff_lines, cloud_lines):
        m = LINE.match(line)
        if not m:
            continue
        ip, d, hour, path, st, ref, ua = m.groups()
        if STAFF.match(path):
            staff[d].add(ip)
        elif path.startswith('/catalogue/'):
            hits.append((ip, d, int(hour), path, st, ref, ua))
    views = collections.Counter(); visitors = collections.defaultdict(set); daily = {}
    sources = collections.Counter(); devices = collections.Counter(); lang = collections.Counter(); hours = collections.Counter()
    products = {}; wa = collections.Counter(); excluded = 0; seen = set()
    searches = {}; filters = collections.Counter(); screen = collections.Counter(); depth = {}
    camps = {}
    def cp(u):
        return camps.setdefault(u, {'campagne': u, 'vues': 0, 'visiteurs': set(), 'fiches': 0, 'whatsapp': 0, 'contacts': 0, 'statuts': collections.Counter()})
    for ip, d, hour, path, st, ref, ua in hits:
        if st not in ('200', '304') or ip.startswith(INTERNAL) or BOT.search(ua):
            continue
        if ip in OFFICE or ip in staff[d]:
            excluded += bool(PAGE.match(path)) and st == '200'
            continue
        day = datetime.datetime.strptime(d, '%d/%b/%Y').date().isoformat()
        who = (ip, ua)
        if path.startswith('/catalogue/v.gif?'):
            q = urllib.parse.parse_qs(path.split('?', 1)[1])
            cat, kind, name = q.get('c', [''])[0], q.get('t', [''])[0], q.get('n', [''])[0].strip()
            u = camp(q.get('u', [''])[0])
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
    for code, status in contacts:
        m = CODE.fullmatch(code) or CODE.search(code)
        cat, r, u = SHORT[m.group(1)], m.group(2) or '', m.group(3) or ''
        row = leads_by.setdefault((cat, r), {'catalogue': cat, 'produit': (index.get((cat, r)) or {}).get('produit', r or '(catalogue)'), 'contacts': 0, 'statuts': collections.Counter()})
        row['contacts'] += 1; row['statuts'][status] += 1; statuses[status] += 1
        if u:
            cp(u)['contacts'] += 1; camps[u]['statuts'][status] += 1
    days = sorted(daily.values(), key=lambda r: r['jour'], reverse=True)
    for r in days:
        r['visiteurs'] = len(r['visiteurs'])
    return {
        'generated_at': datetime.datetime.now().isoformat(timespec='seconds'),
        'since': days[-1]['jour'] if days else None,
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
        'campagnes': [dict(c, visiteurs=len(c['visiteurs']), statuts=dict(c['statuts'])) for c in sorted(camps.values(), key=lambda c: (-c['vues'], c['campagne']))],
    }


def main():
    cloud = sorted(glob.glob(ARCHIVES + 'cloud.csmtaksit.dz-ssl_log-*.gz'), key=os.path.getmtime) + [LOGS + 'cloud.csmtaksit.dz-ssl_log']
    staff = glob.glob(LOGS + 'gestion.csmtaksit.dz-ssl_log') + glob.glob(ARCHIVES + 'gestion.csmtaksit.dz-ssl_log-*.gz')
    data = compute(read(cloud), read(staff), leads())
    tmp = OUT + '.tmp'
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False)
    os.chmod(tmp, 0o640)
    try:
        import pwd
        u = pwd.getpwnam('csmtak11'); os.chown(tmp, u.pw_uid, u.pw_gid)
    except (KeyError, PermissionError):
        pass
    os.replace(tmp, OUT)
    path, uid = GESTION
    if os.path.isdir(os.path.dirname(os.path.dirname(path))):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path + '.tmp', 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False)
        for p in (os.path.dirname(path), path + '.tmp'):
            try:
                os.chown(p, uid, uid)
            except PermissionError:
                pass
        os.replace(path + '.tmp', path)


if __name__ == '__main__':
    sys.exit(main())
