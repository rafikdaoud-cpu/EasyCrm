#!/usr/bin/env python3
"""Statistiques des catalogues publics (cloud.csmtaksit.dz/catalogue/*) lues dans les journaux Apache.

Lancé chaque heure par cron (voir docs/DEPLOY_NEXTCLOUD.md) ; écrit un JSON lu par Call CRM
(menu « Catalogues », super administrateur). Compte les pages ouvertes et les signaux envoyés par
les pages (/catalogue/v.gif?c=…&t=vue|wa&n=produit) : fiche produit ouverte, clic WhatsApp.
Exclut robots, appels du serveur, bureau et toute adresse qui a utilisé Nextcloud ou gestion le même jour (personnel).
"""
import collections, datetime, glob, gzip, itertools, json, os, re, sys, urllib.parse

LOGS = '/var/log/apache2/domlogs/csmtak11/'
ARCHIVES = '/home/csmtak11/logs/'
OUT = '/home/csmtak11/.config/callcrm/catalogue-stats.json'
INTERNAL = ('197.140.142.231', '127.0.0.1', '::1', '100.')   # serveur et Netbird
OFFICE = {'105.96.54.136'}                                   # adresse du bureau (annuaire AD)
CATS = ('electromenager', 'electronique', 'meubles', 'motos', 'packs')
LINE = re.compile(r'^(\S+) \S+ \S+ \[(\d+/\w+/\d+):(\d+):[^\]]*\] "GET (\S+) HTTP[^"]*" (\d{3}) \S+ "([^"]*)" "([^"]*)"')
PAGE = re.compile(r'^/catalogue/([a-z]+)/(fr/)?(?:index\.html)?(?:\?(.*))?$')
# pages qui exigent une connexion (les pages publiques comme Réclamations ou le thème n'en font pas partie)
STAFF = re.compile(r'^/(?:index\.php/)?apps/(?:callcrm|files|spreed|dashboard|calendar|contacts|mail|deck)/|^/remote\.php/|^/ocs/v[12]\.php/apps/(?:notifications|user_status)/|^/(?:gestion|crm|finance|banque)/')
BOT = re.compile(r'bot|crawl|spider|slurp|curl|wget|python|ApacheBench|Headless|Playwright|Go-http|scan|facebookexternalhit|WhatsApp/|preview|okhttp|java/', re.I)


def source(qs, ref):
    r = ((qs or '') + ' ' + ref).lower()
    for name, pat in (('Facebook', r'facebook|fbclid|fb\.com|m\.facebook'), ('Instagram', 'instagram'), ('TikTok', 'tiktok'),
                      ('WhatsApp', r'whatsapp|wa\.me'), ('Google', 'google'), ('Site CSM Taksit', 'csmtaksit')):
        if re.search(pat, r):
            return name
    return 'Lien direct (WhatsApp, SMS, favori)' if ref in ('-', '') else 'Autre site'


def read(paths):
    for p in paths:
        op = gzip.open if p.endswith('.gz') else open
        try:
            with op(p, 'rt', errors='ignore') as f:
                yield from f
        except OSError:
            continue


def compute(cloud_lines, staff_lines=()):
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
            cat, kind, name = q.get('c', [''])[0], q.get('t', [''])[0], q.get('n', [''])[0].strip()[:90]
            if cat not in CATS or kind not in ('vue', 'wa'):
                continue
            key = (cat, kind, name, who, day)
            if key in seen:                      # un même visiteur compte une fois par produit et par jour
                continue
            seen.add(key)
            if kind == 'wa':
                wa[cat] += 1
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
        row = daily.setdefault(day, {'jour': day, 'vues': 0, 'visiteurs': set(), **{c: 0 for c in CATS}})
        row['vues'] += 1; row[cat] += 1; row['visiteurs'].add(who)
        sources[source(qs, ref)] += 1
        devices['Mobile' if re.search(r'Mobi|Android|iPhone|iPad', ua) else 'Ordinateur'] += 1
        lang['Français' if fr else 'Arabe'] += 1
        hours[hour] += 1
    days = sorted(daily.values(), key=lambda r: r['jour'], reverse=True)
    for r in days:
        r['visiteurs'] = len(r['visiteurs'])
    return {
        'generated_at': datetime.datetime.now().isoformat(timespec='minutes'),
        'since': days[-1]['jour'] if days else None,
        'total': {'vues': sum(views.values()), 'visiteurs': len(set().union(*visitors.values())) if visitors else 0,
                  'whatsapp': sum(wa.values()), 'exclus_personnel': excluded},
        'catalogues': [{'catalogue': c, 'vues': views[c], 'visiteurs': len(visitors[c]), 'whatsapp': wa[c]} for c in CATS],
        'jours': days,
        'sources': [{'source': s, 'vues': n} for s, n in sources.most_common()],
        'appareils': [{'appareil': s, 'vues': n} for s, n in devices.most_common()],
        'langues': [{'langue': s, 'vues': n} for s, n in lang.most_common()],
        'heures': [{'heure': h, 'vues': hours[h]} for h in range(24)],
        'produits': sorted(products.values(), key=lambda p: (-p['whatsapp'] - p['vues'], p['produit']))[:300],
    }


def main():
    cloud = sorted(glob.glob(ARCHIVES + 'cloud.csmtaksit.dz-ssl_log-*.gz'), key=os.path.getmtime) + [LOGS + 'cloud.csmtaksit.dz-ssl_log']
    staff = glob.glob(LOGS + 'gestion.csmtaksit.dz-ssl_log') + glob.glob(ARCHIVES + 'gestion.csmtaksit.dz-ssl_log-*.gz')
    data = compute(read(cloud), read(staff))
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


if __name__ == '__main__':
    sys.exit(main())
