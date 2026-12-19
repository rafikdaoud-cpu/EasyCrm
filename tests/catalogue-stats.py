"""Statistiques des catalogues : exclusions (robots, serveur, personnel), dédoublonnage, signaux produit,
recherches, filtres, vues à l'écran, profondeur, campagnes et contacts WhatsApp (code CSM-…)."""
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
assert d['produits'] == [{'catalogue': 'motos', 'produit': 'CUXI 1', 'vues': 1, 'whatsapp': 1, 'ecran': 0}], d['produits']
assert {s['source'] for s in d['sources']} == {'Facebook', 'Lien direct (WhatsApp, SMS, favori)'}
assert {a['appareil']: a['vues'] for a in d['appareils']} == {'Mobile': 2, 'Ordinateur': 1}
assert d['jours'][0]['jour'] == '2026-12-10' and d['jours'][0]['visiteurs'] == 3 and d['heures'][10]['vues'] == 3

# recherches, filtres, écran, profondeur, campagne, contacts WhatsApp
more = [
    L('6.6.6.6', '/catalogue/electromenager/?utm_campaign=FB-Dec&fbclid=x'),
    L('6.6.6.6', '/catalogue/v.gif?c=electromenager&t=vue&n=Frigo%20%C2%B7%20VD5111BS&u=fb-dec&r=1'),
    L('6.6.6.6', '/catalogue/v.gif?c=electromenager&t=wa&n=Frigo%20%C2%B7%20VD5111BS&u=fb-dec&r=2'),
    L('6.6.6.6', '/catalogue/v.gif?c=electromenager&t=q&n=Samsung&k=0&u=fb-dec&r=3'),
    L('6.6.6.6', '/catalogue/v.gif?c=electromenager&t=q&n=samsung&k=0&r=4'),      # même recherche : une fois
    L('6.6.6.6', '/catalogue/v.gif?c=electromenager&t=f&n=clim&r=5'),
    L('6.6.6.6', '/catalogue/v.gif?c=electromenager&t=ec&n=VD5111BS%7CRT60W&r=6'),
    L('6.6.6.6', '/catalogue/v.gif?c=electromenager&t=ec&n=RT60W&r=7'),          # déjà vue : une fois
    L('6.6.6.6', '/catalogue/v.gif?c=electromenager&t=sc&n=50&r=8'), L('6.6.6.6', '/catalogue/v.gif?c=electromenager&t=sc&n=75&r=9'),
]
d = cs.compute(more, contacts=[('CSM-EM-VD5111BS/fb-dec', 'Intéressé'), ('CSM-EM-VD5111BS', 'Pas encore fiche client'), ('CSM-PK', 'Intéressé')])
assert d['recherches'] == [{'catalogue': 'electromenager', 'terme': 'samsung', 'recherches': 1, 'sans_resultat': 1}], d['recherches']
assert d['filtres'] == [{'catalogue': 'electromenager', 'filtre': 'clim', 'clics': 1}]
pr = {p['produit']: p for p in d['produits']}
assert pr['Frigo · VD5111BS']['ecran'] == 1 and pr['RT60W']['ecran'] == 1 and pr['RT60W']['vues'] == 0, pr
assert d['profondeur'][0] == {'catalogue': 'electromenager', 'visites': 1, '25': 0, '50': 0, '75': 1, '100': 0}
c = d['campagnes'][0]
assert (c['campagne'], c['vues'], c['visiteurs'], c['fiches'], c['whatsapp'], c['contacts'], c['statuts']) == ('fb-dec', 1, 1, 1, 1, 1, {'Intéressé': 1}), c
ct = {r['produit']: r for r in d['contacts']}
assert ct['Frigo · VD5111BS']['contacts'] == 2 and ct['(catalogue)']['catalogue'] == 'packs' and d['total']['contacts'] == 3, d['contacts']
assert d['statuts'] == ['Intéressé', 'Pas encore fiche client']
# formulaire de demande /prospects/
form = [
    L('7.7.7.7', '/prospects/?fbclid=abc', ref='http://m.facebook.com/'), L('7.7.7.7', '/prospects/?fbclid=abc', st='304'),
    L('7.7.7.7', '/catalogue/v.gif?c=prospects&t=debut&n=name&u=facebook&r=1'), L('7.7.7.7', '/catalogue/v.gif?c=prospects&t=abandon&n=salary&u=facebook&r=2'),
    L('8.8.8.8', '/prospects/'), L('8.8.8.8', '/catalogue/v.gif?c=prospects&t=debut&n=name&r=3'), L('8.8.8.8', '/catalogue/v.gif?c=prospects&t=envoi&n=consent&r=4'),
    L('8.8.8.8', '/catalogue/v.gif?c=prospects&t=abandon&n=consent&r=5'),       # pagehide après envoi : pas un abandon
    L('8.8.8.8', '/prospects/index.php?r=' + 'a' * 64 + '&lang=ar'),            # page de confirmation : pas une visite
]
regs = [('2026-12-10', 'Motos', 'Facebook', 'facebook', 'Alger', 'Intéressé'), ('2026-12-10', 'Motos', 'Lien direct (WhatsApp, SMS, favori)', '(sans campagne)', 'Blida', 'Nouveau'),
        ('2026-11-01', 'Meuble', 'Facebook', 'facebook', 'Alger', 'Nouveau')]   # avant la période des journaux : hors comptage
p = cs.compute(form, regs=regs)['prospects']
assert (p['vues'], p['visiteurs'], p['commences'], p['envoyes'], p['abandons'], p['demandes'], p['demandes_total']) == (2, 2, 2, 1, 1, 2, 3), p
assert p['abandon_champs'] == [{'champ': 'Salaire', 'abandons': 1}], p['abandon_champs']
src = {r['nom']: r for r in p['par_source']}
assert src['Facebook']['visites'] == 1 and src['Facebook']['demandes'] == 1 and src['Facebook']['statuts'] == {'Intéressé': 1}, src
assert p['jours'] == [{'jour': '2026-12-10', 'vues': 2, 'visiteurs': 2, 'demandes': 2}], p['jours']
# périodes : seulement les jours demandés ; contacts et demandes filtrés par date
two = [L('1.1.1.1', '/catalogue/motos/'), L('2.2.2.2', '/catalogue/motos/').replace('10/Dec', '09/Dec')]
assert cs.compute(two)['total']['vues'] == 2
assert cs.compute(cloud, start='2026-12-11')['total']['exclus_personnel'] == 0   # personnel hors période : non compté
r = cs.compute(two, contacts=[('CSM-MO', 'Intéressé', '2026-12-09'), ('CSM-MO', 'Intéressé', '2026-12-10')], regs=regs, start='2026-12-10', end='2026-12-10')
assert (r['total']['vues'], r['total']['contacts'], r['prospects']['demandes'], r['du'], r['since']) == (1, 1, 2, '2026-12-10', '2026-12-10'), r['total']
import datetime
assert cs.periods(datetime.date(2026, 12, 11)) == {'aujourdhui': ('2026-12-11', '2026-12-11'), 'hier': ('2026-12-10', '2026-12-10'),
                                                  'semaine': ('2026-12-06', '2026-12-11'), 'mois': ('2026-12-01', '2026-12-11')}   # 06/12 = dimanche
# liste des fiches créées (formulaire + WhatsApp catalogue), plus récentes d'abord, filtrée par période
full = [('2026-12-10', 'Motos', 'Facebook', 'facebook', 'Alger', 'Intéressé', 41, '2026-12-10 09:30', 'Ali B', '0550', 'Amel')]
wa = [('CSM-MO-CUXI1/fb', 'Nouveau', '2026-12-10', 42, '2026-12-10 11:00', 'Sara', '0661', 'Amel')]
f = cs.compute(two, contacts=wa, regs=full, start='2026-12-10', end='2026-12-10')['fiches']
assert [(x['origine'], x['fiche'], x['campagne']) for x in f] == [('WhatsApp catalogue', 42, 'fb'), ('Formulaire', 41, 'facebook')], f
assert cs.compute(two, contacts=wa, regs=full, start='2026-12-11')['fiches'] == []
assert f[0]['cle'] == 'motos|CUXI1' == cs.compute(two, contacts=wa)['contacts'][0]['cle']   # même clé : le chiffre du tableau Contacts filtre ses fiches
print('catalogue-stats ok')

# cookie csm_v (consentement) : visiteurs reconnus, retours sur plusieurs jours, plusieurs catalogues
def L2(ip, path, day):
    return f'{ip} - - [{day}/Dec/2026:10:00:00 +0100] "GET {path} HTTP/2.0" 200 100 "-" "{UA}"\n'
ck = [
    L2('7.7.7.7', '/catalogue/v.gif?c=motos&t=ck&n=oui&v=abc123def456', '10'),
    L2('7.7.7.7', '/catalogue/v.gif?c=motos&t=ck&n=oui&v=abc123def456', '10'),   # même jour : une fois
    L2('7.7.7.7', '/catalogue/v.gif?c=motos&t=pv&v=abc123def456', '10'),
    L2('8.8.8.8', '/catalogue/v.gif?c=meubles&t=pv&v=abc123def456', '12'),          # autre jour, autre catalogue, autre IP
    L2('8.8.8.8', '/catalogue/v.gif?c=prospects&t=pv&v=abc123def456', '12'),       # puis le formulaire
    L2('9.9.9.9', '/catalogue/v.gif?c=motos&t=ck&n=non', '10'),
    L2('9.9.9.9', '/catalogue/v.gif?c=motos&t=pv&v=BAD', '10'),                     # identifiant invalide ignoré
]
c = cs.compute(ck)['cookies']
assert c == {'acceptes': 1, 'refuses': 1, 'visiteurs': 1, 'revenus': 1, 'plusieurs_catalogues': 1, 'formulaire': 1, 'catalogue_puis_formulaire': 1, 'jours_moyens': 2.0}, c
print('cookies ok')
