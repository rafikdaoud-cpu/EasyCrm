"""Statistiques des catalogues : exclusions (robots, serveur, personnel), dédoublonnage et signaux produit."""
import importlib.util, pathlib
spec = importlib.util.spec_from_file_location('cs', pathlib.Path(__file__).parent.parent / 'tools' / 'catalogue_stats.py')
cs = importlib.util.module_from_spec(spec); spec.loader.exec_module(cs)
UA = 'Mozilla/5.0 (Linux; Android 14) Mobile'
def L(ip, path, st='200', ref='-', ua=UA, h='10'):
    return f'{ip} - - [10/Dec/2026:{h}:00:00 +0100] "GET {path} HTTP/2.0" {st} 100 "{ref}" "{ua}"\n'
cloud = [
    L('1.1.1.1', '/catalogue/motos/', ref='https://m.facebook.com/'),
    L('1.1.1.1', '/catalogue/motos/', st='304'),                          # rechargement : compté une fois
    L('2.2.2.2', '/catalogue/meubles/fr/', ua='Mozilla/5.0 (Windows NT 10.0)'),
    L('3.3.3.3', '/catalogue/motos/', ua='Googlebot/2.1'),                 # robot
    L('197.140.142.231', '/catalogue/motos/'),                           # serveur
    L('105.96.54.136', '/catalogue/motos/'),                             # bureau
    L('4.4.4.4', '/index.php/apps/callcrm/'), L('5.5.5.5', '/apps/reclamations/'), L('5.5.5.5', '/catalogue/packs/'), L('4.4.4.4', '/catalogue/packs/'),  # personnel connecté au cloud
    L('1.1.1.1', '/catalogue/v.gif?c=motos&t=vue&n=CUXI%201&r=1'),
    L('1.1.1.1', '/catalogue/v.gif?c=motos&t=vue&n=CUXI%201&r=2'),        # même produit, même visiteur : une fois
    L('1.1.1.1', '/catalogue/v.gif?c=motos&t=wa&n=CUXI%201&r=3'),
    L('1.1.1.1', '/catalogue/v.gif?c=evil&t=vue&n=x'),                   # catalogue inconnu ignoré
    L('1.1.1.1', '/catalogue/motos/img/a.webp'),                         # image : pas une page
]
d = cs.compute(cloud)
t = d['total']
assert (t['vues'], t['visiteurs'], t['whatsapp'], t['exclus_personnel']) == (3, 3, 1, 2), t
cats = {c['catalogue']: c for c in d['catalogues']}
assert cats['motos']['vues'] == 1 and cats['meubles']['vues'] == 1 and cats['packs']['vues'] == 1
assert d['produits'] == [{'catalogue': 'motos', 'produit': 'CUXI 1', 'vues': 1, 'whatsapp': 1}], d['produits']
assert {s['source'] for s in d['sources']} == {'Facebook', 'Lien direct (WhatsApp, SMS, favori)'}
assert {a['appareil']: a['vues'] for a in d['appareils']} == {'Mobile': 2, 'Ordinateur': 1}
assert d['jours'][0]['jour'] == '2026-12-10' and d['jours'][0]['visiteurs'] == 3 and d['heures'][10]['vues'] == 3
print('catalogue-stats ok')
