"""Robot WhatsApp : questions sur l'offre de motos (« أنواع الدراجات المتوفرة ») → liste des modèles, pas de passage au conseiller."""
import importlib.util, json, os, sys, tempfile
from unittest.mock import Mock, patch
os.environ.update({"WA_VERIFY_TOKEN": "t", "WA_APP_SECRET": "s", "WA_ACCESS_TOKEN": "a", "NC_URL": "https://nc.invalid", "NC_LOGIN": "x", "NC_APP_PASSWORD": "x"})
spec = importlib.util.spec_from_file_location("wa_app", os.path.join(os.path.dirname(__file__), "..", "wa-nextcloud", "app.py"))
app = importlib.util.module_from_spec(spec); spec.loader.exec_module(app)
config = {"listing": [{"reference": r, "designation": r, "family": f, "availability": s} for r, f, s in
          [("CUXI II", "Motos", "in_stock"), ("CUXI II + CAISSE", "Motos", "in_stock"), ("DRIVER 150-OPTION GUIDON CENTER", "Motos", "in_stock"),
           ("DRIVER 150", "Motos", "in_stock"), ("BWS", "Motos", "out_of_stock"), ("MEDELY", "Motos", "supplier"), ("TV55", "TV", "in_stock")]]}
fail = 0
def ok(cond, msg):
    global fail
    if not cond: fail += 1; print("FAIL", msg)
for q in ("انواع الدراجات المتوفرة", "أنواع الدراجات النارية المتوفرة", "واش من موطورات عندكم", "quels modèles de motos avez-vous", "motos disponibles"):
    r = app.bot_step(("faq", "ar"), "", q.casefold(), config)
    ok(r and r[0] == "price" and "CUXI II" in r[2] and "DRIVER 150" in r[2] and "CAISSE" not in r[2] and "OPTION" not in r[2]
       and "BWS" not in r[2] and "MEDELY" not in r[2], f"{q} → {r}")
ok(app.bot_category("", "للدراجات") == "Motos" and app.bot_category("", "الثلاجات") == "Électroménager", "article arabe retiré, sans faux positif")
r = app.bot_step(("faq", "ar"), "", "انواع الدراجات المتوفرة", {})
ok(r and r[0] == "price" and "واش هو الموديل" in r[2], f"sans catalogue : réponse générique → {r}")
ok(app.bot_step(("faq", "ar"), "", "سعر الدراجات", config)[2] != app.bot_step(("faq", "ar"), "", "انواع الدراجات المتوفرة", config)[2], "question de prix : autre réponse")
r = app.bot_product_availability("عندكم bws", "ar", config)
ok(r and "غير متوفر" in r[2] and "BWS" not in r[2], f"modèle en rupture : pas proposé → {r}")
# Cas réels relevés dans les conversations (novembre-décembre 2026).
cat = {"listing": [dict(zip(("reference", "brand", "family", "availability", "m60"), r), designation=r[0]) for r in [
    ("CUXI II", "VMS", "Motos", "in_stock", "9868.45"), ("CUXI 1", "VMS", "Motos", "in_stock", "8411"), ("RK200", "VMS", "Motos", "in_stock", "15607.34"),
    ("TWISTER CORAL", "VMS", "Motos", "in_stock", "13056.72"), ("BWS", "VMS", "Motos", "out_of_stock", "9000"), ("MEDELY", "VMS", "Motos", "supplier", "9500"),
    ("DFC513FV", "LG", "Lave vaisselle", "in_stock", "3749"), ("MAX-LV1", "MAXWELL", "LAVE VAISSELLE", "in_stock", "1162"),
    ("DW-X", "BEKO", "Lave vaisselle", "supplier", "2000"), ("FRIGO1", "CONDOR", "Réfrigérateur", "", "3000")]]}
cat["listing"][3]["m36"] = "20500.40"
cat["listing"][3]["product_url"] = "https://multibanks.csmtaksit.dz/produit/coral-36"
def say(q, state=("faq", "ar")):
    r = app.bot_learned_reply(state, "", q.strip().casefold(), cat)[0]
    return r or ("", "", "", [])
for q in ("Cuxi2 ?", "Ch7al  cuxy2", "cuxy 2"):
    ok("CUXI II" in say(q)[2] or "9868.45" in say(q)[2], f"{q} → CUXI II : {say(q)}")
ok("CUXI II" in say("Cuxi kayen ?")[2] and "CUXI 1" in say("Cuxi kayen ?")[2], "cuxi seul : les deux versions")
for phrase in ("Cuxi kayen ?", "Ch7al Cuxi ?"):
    choices = say(phrase)
    ok(len(choices[3]) == 2 and choices[0].startswith("pick_variant|"), f"versions cliquables de CUXI : {choices}")
    pick, _ = app.bot_learned_reply(choices[:2], choices[3][0][0], choices[3][0][1], cat)
    ok(choices[3][0][1] in pick[2] and pick[0].startswith("product_context|"), "clic : mensualité de la référence choisie")
    stale, _ = app.bot_learned_reply(choices[:2], choices[3][0][0], "", {"listing": []})
    ok(stale[0] == "price", "une ancienne option n’autorise aucune réponse sur un modèle retiré")
multi = say("Kayen Coral ? Ch7al par mois ? Twaslou l’Oran ?")
ok(all(s in multi[2] for s in ("TWISTER CORAL", "متوفر في المخزون", "13\u00a0057", "التوصيل", "/catalogue/motos/")),
   f"stock, mensualité, livraison et catalogue dans une seule réponse : {multi}")
for q in ("Vms rk 200", "درجات ناريه rk200", "K200"):
    ok("RK200" in say(q)[2], f"{q} → RK200 : {say(q)}")
ok("TWISTER CORAL" in say("Vms coral")[2], "marque + modèle")
coral = say("Ch7al coral ?")[:2]
for question in ("Et sur 36 mois ?", "3la 36 chhar ?", "على ٣٦ شهر؟"):
    quote = say(question, coral)
    ok("TWISTER CORAL" in quote[2] and "20\u00a0500" in quote[2], f"durée suivante sans répéter le modèle : {quote}")
link = cat["listing"][3]["product_url"]
for question, state in (("ab3atli lien coral", ("faq", "fr")), ("عطيني الرابط", coral)):
    reply = say(question, state)
    ok(reply[2].endswith(link) and app.wa_auto_numbers(reply[2]).endswith(link), f"lien produit arabe ou darija : {reply}")
reply = say("Vous livrez à Oran ?", coral)
ok("livraison" in reply[2] and say("Le lien", reply[:2])[2].endswith(link), "contexte gardé après la question livraison")
expired = (coral[0].split("|", 1)[0] + '|' + json.dumps(["TWISTER CORAL", "TWISTER CORAL", 0]), "ar")
ok("TWISTER CORAL" not in say("Et sur 36 mois ?", expired)[2], "le dernier produit expire après 24 h")
unsafe = {**cat["listing"][3], "product_url": "https://multibanks.csmtaksit.dz@example.test/a"}
ok("example.test" not in app.bot_product_link(unsafe, "fr"), "seuls les domaines produit approuvés sont envoyés")
changed = {"listing": [{**cat["listing"][3], "availability": "out_of_stock"}]}
reply, _ = app.bot_learned_reply(coral, "", "sur 36 mois ?", changed)
ok("20\u00a0500" not in reply[2] and "غير متوفر" in reply[2], f"la réponse consulte le stock courant : {reply}")
finance = app.bot_step(("faq", "fr"), "finance", "coral", cat)
profile = app.bot_step(finance[:2], "finance_36", "", cat)
result = app.bot_step(profile[:2], "", "profil 35 / 120000 / 0", cat)
ok("20\u00a0500" in result[2], f"simulation disponible à 36 mois : {result}")
reply = app.bot_step(profile[:2], "", "profil 35 / 120000 / 0", changed)
ok(reply[0] == "finance_model" and "20\u00a0500" not in reply[2], f"rupture en cours de simulation : {reply}")
for state in (profile[:2], ('pq_name|{}', 'ar')):
    ok(say("Nheb nhder m3a un conseiller", state)[0] == "waiting_agent", "conseiller demandé pendant le formulaire")
r = say("vms")[2]; ok("CUXI II" in r and "BWS" not in r and "MEDELY" not in r, f"marque seule : modèles en stock → {r}")
r = say("Kayen lave vaisselle ?")[2]; ok("DFC513FV" in r and "MAX-LV1" in r and "DW-X" not in r, f"famille : en stock seulement → {r}")
r = say("سعر غسالة الاواني lg وماهي مقاييسها")[2]; ok("DFC513FV" in r and "MAX-LV1" not in r, f"famille + marque → {r}")
r = say("kayen frigo ?"); ok(r[0] == "waiting_agent" and "FRIGO1" not in r[2], f"famille sans stock connu : rien proposé → {r}")
r = say("عندكم bws")[2]; ok("غير متوفر" in r and "BWS" not in r.split("\n", 1)[1] and "CUXI" in r, f"rupture : autres modèles en stock → {r}")
r = say("Ch7al medely")[2]; ok("9500" not in r and "MEDELY" not in r, f"chez le fournisseur : ni prix ni proposition → {r}")
ok("دالي إبراهيم" in say("مفضلكم حبيت نعرف المكان في البليدة")[2] and "Dely Brahim" in say("où êtes vous", ("faq", "fr"))[2], "showrooms")
ok("0553 553 553" in say("اذا سجلة على دراجة متا  يتصلون بي")[2], "délai de rappel")
ok("نقدًا" in say("وشحال راه تدير بلا تقصيد")[2], "paiement comptant")
ok(say("Donne moi tout les modèles disponibles", ("faq", "fr"))[0] == "product", "demande générale : menu des produits")
r = say("Alger", ('wilaya|{"m":"CUXI II"}', "fr"))
ok("Alger" in r[2] and r[0].startswith("pq_name|") and "nom" in r[2], f"wilaya puis pré-qualification → {r}")
def go(state, answer, lang="fr"):
    choice = answer if answer.startswith("pq_") else ""
    return app.bot_step((state[0], lang), choice, "" if choice else answer.casefold(), {})
def run(answers, lang="fr", start=r):
    s = start
    for a in answers:
        s = go(s, a, lang)
    return s
import json as _j
data = lambda s: _j.loads(s[0].partition("|")[2])
s = run(["Karim Benali", "34", "karim@exemple.dz", "pq_public", "pq_cdd", "45 000", "pq_yes", "8.000", "pq_ccp", "pq_yes", "pq_depends"])
ok(s[0].startswith("waiting_agent|") and "CUXI II" in s[2] and "Alger" in s[2] and "appellera" in s[2], f"fin de parcours CDD → {s}")
d = data(s); ok((d["name"], d["age"], d["email"], d["income"], d["loan_amount"], d["verdict"]) == ("Karim Benali", 34, "karim@exemple.dz", 45000, 8000, "cdd"), f"réponses gardées → {d}")
s = run(["Karim Benali", "30", "non", "pq_self", "60000", "pq_no", "pq_private_bank", "pq_no", "pq_no"])
ok(data(s)["verdict"] == "self" and "appellera pour étudier" in s[2] and data(s)["email"] == "", f"libéral : rappel d'un conseiller → {s}")
s = run(["Karim Benali", "30", "non", "pq_military", "60000", "pq_no", "pq_ccp", "pq_no", "pq_no"]); ok(data(s)["verdict"] == "ok" and "et le samedi" in s[2] and s[2].endswith("Merci et à bientôt chez CSM Taksit !"), f"cas normal, merci à la fin → {s}")
ok("n'acceptent pas" in run(["Karim Benali", "40", "non", "pq_none"])[2] and run(["Karim Benali", "40", "non", "pq_none"])[2].endswith("Merci de votre compréhension."), "sans revenu : refus, merci à la fin")
s = run(["Karim Benali", "40", "non", "pq_military", "20000"]); ok("n'acceptent pas" in s[2] and data(s)["verdict"] == "income", "moins de 25 000 DA : refus")
s = run(["Karim Benali", "65", "non", "pq_retired", "20000"]); ok("n'acceptent pas" in s[2], f"retraité sous 25 000 DA : refusé aussi → {s}")
s = run(["Karim Benali", "72", "non", "pq_military", "60000", "pq_no", "pq_ccp", "pq_yes", "pq_no"])
ok(data(s)["verdict"] == "senior" and "traiter votre dossier" in s[2], f"72 ans non retraité : vers un conseiller → {s}")
s = run(["Karim Benali", "40", "non", "pq_military", "60000", "pq_yes", "20000", "pq_ccp", "pq_yes", "pq_no"])
ok(data(s)["verdict"] == "debt" and "étudier votre dossier" in s[2], f"endettement 33 % : vers un conseiller → {s}")
s = run(["Karim Benali", "40", "non", "pq_military", "60000", "pq_yes", "18000", "pq_ccp", "pq_yes", "pq_no"]); ok(data(s)["verdict"] == "ok", f"endettement 30 % : normal → {s}")
s = run(["Karim Benali", "72", "non", "pq_retired", "38000", "pq_no", "pq_ccp", "pq_yes", "pq_no"])
ok(data(s)["verdict"] == "senior" and "appellera pour traiter votre dossier" in s[2], f"retraité de 72 ans : vers un conseiller → {s}")
ok("19 سنة على الأقل" in run(["كريم بن علي", "١٧"], "ar")[2], "17 ans (chiffres arabes) : refus")
ok("لمعالجة ملفكم" in run(["كريم بن علي", "٧٥", "لا", "pq_retired", "30000", "pq_no", "pq_ccp", "pq_yes", "pq_no"], "ar")[2], "retraité de 75 ans (arabe)")
ok("nombre" in run(["Karim Benali", "trente"])[2], "âge non numérique : question reposée")
s = run(["Karim Benali", "30", "karim@"]); ok(s[0].startswith("pq_job|") and data(s)["email"] == "", f"e-mail invalide : pas bloquant → {s}")
s = run(["Karim Benali", "30", "non"]); ok("pas compris" in go(s, "bonjour")[2] and go(s, "retraité")[0].startswith("pq_income|"), "liste : réponse écrite reconnue ou reposée")
for q, want in (("bonjour je veux une moto", "fr"), ("salam khouya kayen moto", "ar"), ("السلام عليكم", "ar"), ("slm", ""), ("ok", ""),
                ("cuxi", ""), ("Bonjour سلام عليكم", ""), ("prix de la moto ?", "fr"), ("wach kayen credit", "ar")):
    ok(app.bot_first_lang(q.casefold()) == want, f"langue du premier message : {q} → {app.bot_first_lang(q.casefold())} (attendu {want or 'question'})")
ok(app.bot_step(None, "", "slm", {})[0] == "language", "hésitation : la langue est demandée")
ok(app.bot_step(None, "", "bonjour", {})[1] == "fr", "français net : pas de question")
for q, want in (("En français", "fr"), ("francais svp", "fr"), ("بالعربية", "ar"), ("en arabe stp", "ar"), ("je veux un climatiseur", ""), ("عربي", "ar")):
    ok(app.bot_lang_switch(q) == want, f"changement de langue : {q} → {app.bot_lang_switch(q)}")
r = app.bot_learned_reply(("faq", "ar"), "", "en français", {})[0]
ok(r[0] == "product" and r[1] == "fr" and "Comment pouvons-nous" in r[2], f"« En français » : menu en français → {r}")
r = app.bot_learned_reply(('pq_age|{"name":"Karim"}', "fr"), "", "بالعربية", {})[0]
ok(r[0].startswith("pq_age|") and r[1] == "ar" and "كم عمركم" in r[2], f"changement de langue pendant les questions → {r}")
# Conversation réelle du 03/12/2026 (hors horaires, client sans réponse) : chaque message reçoit maintenant une réponse utile.
for q, want in (("je veut un climatiseur", "waiting_agent"), ("bonsoir", "product"), ("répond", "product"), ("en français", "product"), ("السلام عليكم", "product")):
    r = app.bot_learned_reply(("faq", "fr"), "", q, {})[0]
    ok(r and r[0] == want, f"{q} → {r}")
clim = {"listing": [dict(zip(("reference", "designation", "family", "brand", "availability", "m60"), r)) for r in [
    ("MX-X12UT-IMVS", "CLIMATISEUR", "Climatiseur", "MAXWELL", "in_stock", "2005"), ("Mx-CH09-INV4-C", "AC Maxwell 9000 Btu/h", "Climatiseur", "MAXWELL", "in_stock", "1883.99")]]}
r = app.bot_learned_reply(("faq", "fr"), "", "je veut un climatiseur", clim)[0]
ok("Mx-CH09-INV4-C" in r[2] and "MX-X12UT-IMVS" in r[2], f"« je veut un climatiseur » : liste des climatiseurs, pas un seul modèle → {r}")
m = app.bot_step(None, "fr", "", {})
ok(m[0] == "product" and [k for k, _ in m[3]] == ["moto", "appliance", "furniture", "finance", "track", "docs", "shops", "agent"], f"menu principal → {m}")
ok("Dely Brahim" in app.bot_step(("product", "fr"), "shops", "", {})[2], "menu : agences")
w = app.bot_step(("model", "fr"), "", "cuxi 2", {}); ok(w[0].startswith("wilaya|"), f"modèle gardé pour le récapitulatif → {w}")
# Prix : phrases validées (02/12/2026), mensualité Al Baraka sur 60 mois, vouvoiement ; nom de la banque jamais cité (03/12/2026).
r = say("Combien pour coral ?", ("faq", "fr"))[2]
ok("Pour le TWISTER CORAL, la mensualité est d’environ 13\u00a0057 DA par mois sur 60 mois, avec notre banque partenaire." in r and "Baraka" not in r
   and "La banque vous confirmera le montant exact" in r and "0553 553 553" in r, f"prix fr → {r}")
r = say("شحال coral")[2]
ok("القسط الشهري حوالي 13\u00a0057 دج لمدة 60 شهرًا، مع البنك الشريك." in r and "البركة" not in r and "سيؤكد لكم البنك المبلغ النهائي" in r, f"prix ar → {r}")
r = say("combien coral 36 mois", ("faq", "fr"))[2]; ok("20\u00a0500 DA par mois sur 36 mois" in r, f"autre durée → {r}")
ok("avec notre banque partenaire" in say("Vous avez des lave vaisselle ?", ("faq", "fr"))[2] and "La banque confirmera le montant exact" in say("Vous avez des lave vaisselle ?", ("faq", "fr"))[2] and "يؤكد البنك" in say("Kayen lave vaisselle ?", ("faq", "fr"))[2], "note sous les listes")
import re as _re
texts = open(os.path.join(os.path.dirname(__file__), "..", "wa-nextcloud", "app.py"), encoding="utf-8").read()
ok(not _re.search(r"\b(tu peux|Tu peux|souhaites-tu|Peux-tu|t’intéresse|ta demande|ton message|ta question)\b", texts), "robot : vouvoiement")
# Apprentissage : réponse type validée et thème appris (showroom) ; jamais à la place d'une réponse validée.
learned = dict(cat, answers=[{"phrases": ["wach kayen garantie", "garantie", "الضمان"], "fr": "Oui, nos motos sont garanties.", "ar": "نعم، الدراجات مضمونة."}],
               aliases={"fin tkounou": "showroom"})
def say2(q, state=("faq", "ar")):
    return app.bot_learned_reply(state, "", q.strip().casefold(), learned)[0] or ("", "", "", [])
ok("garanties" in say2("Vous avez une garantie ?", ("faq", "ar"))[2] and "مضمونة" in say2("wach kayen garantie ?", ("faq", "fr"))[2] and "مضمونة" in say2("واش كاين الضمان")[2], f"réponse type dans la langue du message → {say2('wach kayen garantie ?')}")
ok("Dely Brahim" in say2("fin tkounou", ("faq", "fr"))[2], f"thème appris showroom → {say2('fin tkounou', ('faq', 'fr'))}")
ok("notre banque partenaire." in say2("Combien coral ?", ("faq", "fr"))[2] and "مع البنك الشريك." in say2("Ch7al coral ?", ("faq", "fr"))[2], "le prix reste la phrase validée")
# Langue : celle du message du client (écriture arabe → arabe ; lettres latines → français ; message très court → langue en cours).
ok(app.bot_message_lang("wach kayen les motos ?", "fr") == "ar" and app.bot_message_lang("Bonjour, vous avez des motos ?", "ar") == "fr" and app.bot_message_lang("واش كاين الموطو", "fr") == "ar", "langue du message")
ok(app.bot_message_lang("ok", "ar") == "ar" and app.bot_message_lang("👍", "fr") == "fr" and app.bot_message_lang("درجات ناريه rk200", "fr") == "ar", "message court ou mixte")
r = say("Combien coûte coral ?", ("faq", "ar"))[2]; ok("Pour le TWISTER CORAL" in r, f"français en conversation arabe → français : {r}")
r = say("Ch7al coral ?", ("faq", "fr"))[2]; ok("بالنسبة لـ TWISTER CORAL" in r, f"darija en lettres latines → arabe : {r}")
ok(app.bot_message_lang("rk200 vmax 200", "fr") == "fr" and app.bot_message_lang("3andkom cuxi2 ?", "fr") == "ar", "numéros de modèle ≠ darija")
r = say("شحال coral", ("faq", "fr"))[2]; ok("بالنسبة لـ" in r, f"écriture arabe en conversation française → arabe : {r}")
r = say("Kayen les moto ?", ("faq", "fr"))[2]; ok(r.startswith("إيه"), f"darija en lettres latines → arabe : {r}")

coral = "بالنسبة لـ TWISTER CORAL، القسط الشهري حوالي 13 657 دج لمدة 60 شهرًا. اتصلوا على 0553 553 553 من 08:30 إلى 16:30."
formatted = app.wa_auto_numbers(coral)
for value in ("13 657", "60", "0553553553", "08:30", "16:30"):
    assert "\u2066" + value + "\u2069" in formatted
assert formatted.replace("\u2066", "").replace("\u2069", "") == coral.replace("0553 553 553", "0553553553")
assert app.wa_auto_numbers(formatted) == formatted
sample = "الهاتف +213 553 553 553، النسبة 30٪، الرابط https://csmtaksit.dz/p/1234"
fixed = app.wa_auto_numbers(sample)
assert "\u2066+213553553553\u2069" in fixed and "\u206630٪\u2069" in fixed
assert "https://csmtaksit.dz/p/1234" in fixed
assert "\u20660553553553\u2069" in app.wa_auto_numbers("اتصل بنا على ٠٥٥٣-٥٥٣-٥٥٣.")
assert "\u2066021655577\u2069" in app.wa_auto_numbers("اتصل بنا على 021 65 55 77.")
assert app.wa_auto_numbers("Appelez le 0553 553 553 à 08:30.") == "Appelez le 0553 553 553 à 08:30."
print("wa-nextcloud : affichage des chiffres en arabe vérifié")
# Liens des catalogues en ligne (10/12/2026).
r = app.bot_step(("faq", "fr"), "", "envoyez moi le catalogue", config)
ok(r and all(u in r[2] for u in ("/catalogue/meubles/fr/", "/catalogue/motos/fr/", "/catalogue/packs/fr/")), f"catalogue : tous les liens → {r}")
r = app.bot_step(("faq", "ar"), "", "عندكم كتالوج الدراجات", config)
ok(r and "/catalogue/motos/" in r[2] and "/fr/" not in r[2] and "meubles" not in r[2], f"كتالوج الدراجات : lien motos en arabe → {r}")
r = app.bot_step(("faq", "fr"), "", "vos packs", config)
ok(r and "/catalogue/packs/fr/" in r[2] and "motos" not in r[2], f"packs → {r}")
r = app.bot_step(("faq", "ar"), "", "انواع الدراجات المتوفرة", config)
ok(r and "https://cloud.csmtaksit.dz/catalogue/motos/" in r[2] and "CUXI II" in r[2], f"liste motos + lien → {r}")
catalog_root = "https://cloud.csmtaksit.dz/catalogue/"
for question, state, path in (
    ("Ch7al Coral ?", ("faq", "fr"), "motos/"),
    ("Vous avez des lave-vaisselle ?", ("faq", "fr"), "packs/fr/"),
    ("VMS", ("faq", "fr"), "motos/fr/"),
    ("Kayen BWS ?", ("faq", "fr"), "motos/"),
    ("Envoyez-moi le lien du catalogue Coral", ("model", "fr"), "motos/fr/"),
    ("catalogue lave-vaisselle", ("faq", "fr"), "packs/fr/"),
    ("catalogue meuble TV", ("faq", "fr"), "meubles/fr/"),
):
    reply = say(question, state)
    ok(reply[2].count(catalog_root) == 1 and catalog_root + path in reply[2].split(),
       f"lien du catalogue de la bonne catégorie et dans la bonne langue → {reply}")
reply = say("ابعثولي روابط الكتالوجات")
ok(reply[2].count(catalog_root) == 3 and "/fr/" not in reply[2], "demande générale de liens en arabe : les trois catalogues")
# Conversations réelles du 04 au 11/12/2026 : langue, modèles en lettres arabes, darija, montants.
cat2 = {"listing": cat["listing"] + [dict(reference=r, designation=r, brand="VMS", family="Motos", availability="in_stock", m60=m) for r, m in
        (("VMAX 200", "16305"), ("K-LIGHT", "12837"), ("B200", "20192"))]}
def say2(q, state=("faq", "ar")):
    return app.bot_learned_reply(state, "", q.strip().casefold(), cat2)[0] or ("", "", "", [])
for q in ("فيماس 200", "حاب ندي فيماس 200", "فيماكس ٢٠٠", "في ماكس 200"):
    r = say2(q); ok("VMAX 200" in r[2] and r[1] == "ar", f"{q} → VMAX 200 en arabe : {r}")
r = say2("فيماس 200", ("price", "ar")); ok("16" in r[2] and "305" in r[2], f"étape prix : mensualité VMAX 200 → {r}")
for step in ("price", "model"):
    for wording, expected in (("Tab3tou l dar", "التوصيل"), ("Win rakom m7alkom", "دالي إبراهيم"),
                              ("وقتاش تعيطولي", "سيتصل"), ("Vous livrez à Oran ?", "livraison")):
        lang = "fr" if wording.startswith("Vous") else "ar"
        reply = say2(wording, (step, "fr"))
        ok(reply[:2] == (step, lang) and expected in reply[2], f"question annexe pendant {step} → {reply}")
        follow_up = say2("فيماس 200", reply[:2])
        ok("VMAX 200" in follow_up[2] and "305" in follow_up[2], f"modèle repris après la question → {follow_up}")
    reply = say2("Nheb nhder m3a un conseiller", (step, "fr"))
    ok(reply[:2] == ("waiting_agent", "ar"), f"demande explicite de conseiller pendant {step} → {reply}")
    reply = say2("واش يلزمني من ورق", (step, "ar"))
    ok(reply[0] == "dossier", f"question sur les pièces pendant {step} → {reply}")
r = say2("كلايت"); ok("K-LIGHT" in r[2], f"كلايت → K-LIGHT : {r}")
r = say2("Vms rk 200"); ok("RK200" in r[2] and r[1] == "ar", f"conversation arabe, modèle en latin : réponse en arabe → {r}")
ok(app.bot_message_lang("Rafik Daoud", "ar") == "ar" and app.bot_message_lang("Bnp paribas", "ar") == "ar"
   and app.bot_message_lang("Bonjour je veux une moto", "ar") == "fr" and app.bot_message_lang("Rafik Daoud", "fr") == "fr", "nom en latin : langue gardée")
r = app.bot_prequal("pq_name|{}", "ar", "", "rafik daoud"); ok("كم عمركم" in r[2], f"nom en latin pendant la qualification arabe → {r}")
r = app.bot_learned_reply(("pq_name|{}", "ar"), "", "rafik daoud", cat2)[0]; ok(r and "كم عمركم" in r[2], f"via le robot : question suivante en arabe → {r}")
for q in ("Wsh kyn moto ga3", "Kayen raptor ? Chaal ydir ?"):
    ok(app.bot_message_lang(q.casefold(), "") == "ar" and app.bot_first_lang(q.casefold()) == "ar", f"darija latine : {q}")
for q, want in (("45000", 45000), ("45 000 da", 45000), ("4 ملاين", 40000), ("3ملاين و ربعمية", 34000), ("مليون", 10000),
                ("نص مليون", 5000), ("ربع مليون", 40000), ("انا نخلص ربع مليون كل شهر", 40000), ("nkhles 4 mlayen", 40000), ("ربعة ملاين", 40000), ("خمسة ملاين", 50000),
                ("tlata mlayen", 30000), ("زوج ملاين و خمسمية", 25000), ("45 الف", 45000), ("45k", 45000), ("٤٥٠٠٠", 45000), ("44", 44), ("30 سنة", 30), ("bonjour", None)):
    ok(app.bot_pq_number(q) == want, f"montant {q} → {app.bot_pq_number(q)} (attendu {want})")
r = app.bot_prequal("pq_job|{}", "ar", "", "عامل حر"); ok(r[0].startswith("pq_income"), f"عامل حر → libéral : {r}")
r = app.bot_prequal("pq_job|{}", "ar", "", "نخدم عند روحي"); ok(r[0].startswith("pq_income"), f"نخدم عند روحي → libéral : {r}")
r = app.bot_prequal("pq_loan|{}", "ar", "", "واه"); ok(r[0].startswith("pq_loan_amount"), f"واه → oui : {r}")
r = app.bot_prequal("pq_income|{}", "ar", "", "4000"); ok(r[0].startswith("pq_income") and "4 000" in r[2], f"revenu bas : confirmation d'abord → {r}")
r2 = app.bot_prequal(r[0], "ar", "", "4000"); ok(r2[0].startswith("waiting_agent") and '"verdict":"income"' in r2[0], f"même montant confirmé → refus : {r2}")
r2 = app.bot_prequal(r[0], "ar", "", "40000"); ok(r2[0].startswith("pq_loan") and "income_check" not in r2[0], f"montant corrigé → suite : {r2}")
ok(app.bot_prequal("pq_income|{}", "ar", "", "45000")[0].startswith("pq_loan"), "revenu suffisant : pas de confirmation")
# Même phrase trois fois de suite → un conseiller prend la main.
app.DB_PATH = os.path.join(tempfile.mkdtemp(), "state.db")
sent = []
app.wa_send = lambda pnid, payload: sent.append(payload["text"]["body"] if payload["type"] == "text" else payload["interactive"]["body"]["text"]) or "wamid.x"
app.crm_post = lambda *a, **k: None
app.hist_append = lambda *a, **k: None
app.set_bot_state("213555", "price", "ar")
for _ in range(3):
    app.reply_with_bot("213555", "213555", "", {}, {"type": "text", "text": "كليماتيزور زرقاء", "ts": __import__("time").time()}, "",
                       {"created": True, "chatbot": cat2})
ok(len(sent) == 3 and sent[0] == sent[1] and "مستشارينا" in sent[2] and app.bot_state("213555")[0] == "waiting_agent", f"boucle → conseiller : {sent}")
sent.clear()
for _ in range(3):
    app.reply_with_bot("213557", "213557", "", {}, {"type": "text", "text": "Vous livrez à Oran ?", "ts": __import__("time").time()}, "",
                       {"created": True, "chatbot": cat2})
ok(len(sent) == 3 and all("livraison" in text for text in sent) and app.bot_state("213557")[0] != "waiting_agent",
   "une réponse valable répétée ne déclenche plus un transfert")
with patch.object(app, "wa_send", return_value="wamid.variants") as send:
    app.reply_with_bot("213559", "213559", "", {}, {"type": "text", "text": "Cuxi ?", "ts": __import__("time").time()}, "",
                       {"created": True, "chatbot": cat2})
    payload = send.call_args.args[1]
    ok(payload["interactive"]["type"] == "list" and len(payload["interactive"]["action"]["sections"][0]["rows"]) == 2,
       "même deux variantes sont envoyées sous forme de liste WhatsApp")
with patch.object(app, "crm_post") as post, patch.dict(os.environ, {"DARIJA_COLLECT_ENABLED": "0"}):
    app.set_bot_state("213560", "faq", "ar")
    app.reply_with_bot("213560", "213560", "", {}, {"type": "text", "text": "واش نقدر ندير تبديل خاص؟", "ts": __import__("time").time()}, "",
                       {"created": True, "chatbot": {"learning_enabled": True, "learning_collect": True}})
    ok(any(call.args[0] == "/learning/collect" for call in post.call_args_list),
       "l’activation de la collecte depuis Call CRM est suivie par le relais")

phone = "213556"
event = {"type": "text", "text": "Tab3tou l dar ?", "ts": __import__("time").time()}
crm = {"created": True, "conv": 1, "msg": 2, "chatbot": cat2}
with patch.object(app, "crm_post", return_value={"pending": True}) as post, patch.object(app, "business_open", return_value=False):
    sent.clear()
    app.reply_with_bot(phone, phone, "", {}, event, "", {**crm, "human_reply": True})
    ok(not sent and app.bot_state(phone)[0] == "done", "le robot laisse répondre le commercial pendant l’attente")
    app.reply_with_bot(phone, phone, "", {}, event, "", {**crm, "bot_resume": True})
    ok(len(sent) == 1 and "رسالة آلية" in sent[0] and "التوصيل" in sent[0] and app.bot_state(phone)[0] == "closed_bot:faq",
       f"reprise et réponse CRM en darija après la fermeture → {sent}")
    ok(post.call_args_list[0].args == ("/resume-pending", {"conv": 1, "msg": 2})
       and post.call_args_list[1].args[1]["type"] == "bot_resume", "vérification du CRM et reprise historisée")
    post.return_value = {"pending": False}
    app.reply_with_bot(phone, phone, "", {}, event, "", {**crm, "bot_resume": True})
    ok(len(sent) == 1, "un commercial ayant répondu entre-temps annule la réponse automatique")
    post.return_value = {"pending": True}
    app.reply_with_bot(phone, phone, "", {}, {**event, "text": "Vous livrez à Oran ?"}, "", {**crm, "bot_resume": True})
    ok(len(sent) == 2 and "Message automatique" in sent[-1] and "La livraison" in sent[-1], "reprise en français")

phone = "213558"
after_hours = {**crm, "human_reply": True, "after_hours_handoff": True}
app.set_bot_state(phone, "done")
sent.clear()
with patch.object(app, "crm_post", return_value={"pending": True}) as post, patch.object(app, "send_closed_notice") as closed:
    app.reply_with_bot(phone, phone, "", {}, {**event, "text": "Ch7al Coral ?"}, "", after_hours)
    ok(len(sent) == 1 and "رسالة آلية" in sent[0] and "TWISTER CORAL" in sent[0],
       f"réponse immédiate après transfert, même depuis l’ancien état done : {sent}")
    ok(post.call_args_list[0].args == ("/resume-pending", {"conv": 1, "msg": 2, "mode": "after_hours"})
       and post.call_args_list[1].args[1]["type"] == "bot_after_hours", "vérifie que le commercial n’a pas répondu et garde le transfert")
    app.reply_with_bot(phone, phone, "", {}, {**event, "text": "3la 36 chhar ?"}, "", after_hours)
    ok(len(sent) == 2 and "20\u00a0500" in sent[1] and "رسالة آلية" not in sent[1], "suivi du produit hors horaires")
    app.reply_with_bot(phone, phone, "", {}, {**event, "text": "Nheb nhder m3a un conseiller"}, "", after_hours)
    ok(closed.call_count == 1 and len(sent) == 2, "demande personnelle : avis de fermeture plutôt qu’une nouvelle redirection")
    closed.return_value = False  # l’avis a déjà été envoyé
    app.reply_with_bot(phone, phone, "", {}, {**event, "text": "Pouvez-vous valider mon échange particulier ?"}, "", after_hours)
    ok(len(sent) == 3 and "Reformulez votre question" in sent[-1], "une question inconnue reçoit une demande de clarification")
    app.reply_with_bot(phone, phone, "", {}, event, "", {**crm, "human_reply": True})
    ok(app.bot_state(phone)[0] == "done" and len(sent) == 3, "un commercial ayant répondu récupère la conversation")

# Ollama se limite au choix du thème. Le CRM rédige et fournit les chiffres.
ollama_settings = {
    "DARIJA_OLLAMA_URL": "https://ollama.example.test:11434/",
    "DARIJA_OLLAMA_MODEL": "qwen3:14b",
    "DARIJA_OLLAMA_TOKEN": "fake-proxy-token",
    "DARIJA_OPENAI_API_KEY": "unused-fallback",
}
question = "واش تجيبوه حدا الباب؟"
result = Mock(status_code=200)
result.json.return_value = {"message": {"content": '{"intent":"delivery"}'}}
with patch.dict(os.environ, ollama_settings), patch.object(app.requests, "post", return_value=result) as post:
    ok(app.bot_classify_intent(question) == "delivery", "Ollama : thème validé")
    target, kwargs = post.call_args.args[0], post.call_args.kwargs
    payload = kwargs["json"]
    ok(target == "https://ollama.example.test:11434/api/chat" and payload["model"] == "qwen3:14b"
       and payload["messages"][-1] == {"role": "user", "content": question} and not payload["think"]
       and not kwargs["allow_redirects"] and kwargs["headers"]["Authorization"] == "Bearer fake-proxy-token",
       "Ollama : requête native, modèle local et contenu limité à la question")
    reply, _ = app.bot_learned_reply(("faq", "ar"), "", question, {"aliases": [], "dictionary": []})
    ok(reply and reply[1] == "ar" and "التوصيل" in reply[2] and post.call_count == 2,
       f"Ollama : sélection d’une réponse CRM en arabe → {reply}")
    for step in ("price", "model"):
        post.reset_mock()
        crm = {
            "aliases": {"واش توصلو حدا الدار": "delivery", "رقمي 0551234567": "delivery",
                        "question non validée": None, **{f"question banque {i}": "cash" for i in range(8)}},
            "dictionary": {"توصلو": "delivery", "واه": "yes"},
            "answers": [{"fr": "Réponse interne"}],
            "listing": cat["listing"],
        }
        reply, _ = app.bot_learned_reply((step, "ar"), "", question, crm)
        ok(reply[:2] == (step, "ar") and "التوصيل" in reply[2] and post.call_count == 1,
           f"Ollama : question libre pendant {step} → {reply}")
        prompt = post.call_args.kwargs["json"]["messages"][0]["content"]
        examples = json.loads(prompt.split("Labelled examples from the CRM:\n")[1])
        ok(len(examples) == 8 and examples[0] == {"text": "واش توصلو حدا الدار", "intent": "delivery"}
           and {"text": "توصلو", "intent": "delivery"} in examples
           and all(value not in prompt for value in ("0551234567", "non validée", "واه", "Réponse interne", "CUXI")),
           "Ollama : exemples CRM publiés et filtrés, aucun catalogue ni réponse type dans le prompt")
        post.reset_mock()
        app.bot_learned_reply((step, "ar"), "", "cuxi ii", crm)
        app.bot_learned_reply((step, "ar"), "", "VMX?", crm)
        app.bot_learned_reply((step, "ar"), "", "نحب نهدر مع واحد", crm)
        ok(not post.called, f"Ollama : modèle et demande explicite traités localement pendant {step}")
    post.reset_mock()
    combined, unresolved = app.bot_learned_reply(("faq", "ar"), "", "ch7al coral ? " + question, cat)
    ok("TWISTER CORAL" in combined[2] and "التوصيل" in combined[2] and unresolved is None and post.call_count == 1
       and post.call_args.kwargs["json"]["messages"][-1]["content"] == question,
       "Ollama reçoit seulement la clause non comprise, le CRM fournit la mensualité et la livraison")
    post.reset_mock()
    app.bot_learned_reply(("faq", "ar"), "", "رقمي 0551234567 كيفاش؟", {})
    app.bot_learned_reply(("faq", "fr"), "", "je voudrais un conseiller", {})
    app.bot_learned_reply(('pq_name|{}', "fr"), "", "Comment Karim ?", {})
    ok(not post.called, "Ollama : ignorer le numéro, le conseiller explicite et la qualification")
    for content in ('{"intent":"unknown"}', '{"intent":"prix_achat"}', '{"intent":["delivery"]}',
                    '{"intent":"delivery","reply":"prix de vente interne"}', 'Texte libre'):
        result.json.return_value = {"message": {"content": content}}
        ok(app.bot_classify_intent(question) is None, f"Ollama : résultat non autorisé ignoré → {content}")
    post.reset_mock()
    post.side_effect = app.requests.Timeout()
    reply, _ = app.bot_learned_reply(("faq", "ar"), "", question, {})
    baseline = app.bot_step(("faq", "ar"), "", question, {})
    ok(reply == baseline and post.call_count == 1, "Ollama : panne, parcours CRM et aucun renvoi vers OpenAI")

print(f"{fail} échec(s)" if fail else "wa-nextcloud : bot moto checks passed"); sys.exit(1 if fail else 0)

