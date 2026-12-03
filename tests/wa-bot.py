"""Robot WhatsApp : questions sur l'offre de motos (« أنواع الدراجات المتوفرة ») → liste des modèles, pas de passage au conseiller."""
import importlib.util, os, sys, tempfile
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
def say(q, state=("faq", "ar")):
    r = app.bot_learned_reply(state, "", q.strip().casefold(), cat)[0]
    return r or ("", "", "", [])
for q in ("Cuxi2 ?", "Ch7al  cuxy2", "cuxy 2"):
    ok("CUXI II" in say(q)[2] or "9868.45" in say(q)[2], f"{q} → CUXI II : {say(q)}")
ok("CUXI II" in say("Cuxi kayen ?")[2] and "CUXI 1" in say("Cuxi kayen ?")[2], "cuxi seul : les deux versions")
for q in ("Vms rk 200", "درجات ناريه rk200", "K200"):
    ok("RK200" in say(q)[2], f"{q} → RK200 : {say(q)}")
ok("TWISTER CORAL" in say("Vms coral")[2], "marque + modèle")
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
ok("Alger" in r[2] and r[0].startswith("pq_job|") and "situation professionnelle" in r[2] and len(r[3]) == 6, f"wilaya puis pré-qualification → {r}")
def pq(state, choice, lang="fr"):
    return app.bot_step(state, choice, "", {})
s = r
for c in ("pq_public", "pq_cdd", "pq_30_50", "pq_ccp", "pq_yes", "pq_depends"):
    s = pq((s[0], "fr"), c)
ok(s[0] == "waiting_agent" and "CUXI II" in s[2] and "Alger" in s[2] and "CDD" in s[2] and "appellera" in s[2], f"fin de parcours CDD → {s}")
ok("n'acceptent pas" in pq((r[0], "fr"), "pq_none")[2], "sans revenu : refus des banques partenaires")
s = pq((r[0], "ar"), "pq_military"); ok(s[0].startswith("pq_income|") and "أقل من 25.000 دج" in [x[1] for x in s[3]], f"militaire : revenu directement → {s}")
ok("لا تقبل" in pq((s[0], "ar"), "pq_lt25")[2], "moins de 25 000 DA : refus")
s = pq((r[0], "fr"), "pq_retired"); s = pq((s[0], "fr"), "pq_lt25")
ok(s[0].startswith("pq_bank|"), f"retraité sous 25 000 DA : pas de refus → {s}")
ok(pq((s[0], "fr"), "")[0].startswith("pq_bank|") and "pas compris" in app.bot_step((s[0], "fr"), "", "bonjour", {})[2], "réponse non comprise : question reposée")
ok(app.bot_step((s[0], "fr"), "", "banque publique", {})[0].startswith("pq_statement|"), "réponse écrite reconnue")
m = app.bot_step(None, "fr", "", {})
ok(m[0] == "product" and [k for k, _ in m[3]] == ["moto", "appliance", "furniture", "finance", "track", "docs", "shops", "agent"], f"menu principal → {m}")
ok("Dely Brahim" in app.bot_step(("product", "fr"), "shops", "", {})[2], "menu : agences")
w = app.bot_step(("model", "fr"), "", "cuxi 2", {}); ok(w[0].startswith("wilaya|"), f"modèle gardé pour le récapitulatif → {w}")
# Prix : phrases validées (02/12/2026), mensualité Al Baraka sur 60 mois, vouvoiement.
r = say("Combien pour coral ?", ("faq", "fr"))[2]
ok("Pour le TWISTER CORAL, la mensualité est d’environ 13\u00a0057 DA par mois sur 60 mois, avec notre banque partenaire Al Baraka." in r
   and "La banque vous confirmera le montant exact" in r and "0553 553 553" in r, f"prix fr → {r}")
r = say("شحال coral")[2]
ok("القسط الشهري حوالي 13\u00a0057 دج لمدة 60 شهرًا، مع البنك الشريك بنك البركة" in r and "سيؤكد لكم البنك المبلغ النهائي" in r, f"prix ar → {r}")
r = say("combien coral 36 mois", ("faq", "fr"))[2]; ok("20\u00a0500 DA par mois sur 36 mois" in r, f"autre durée → {r}")
ok("La banque confirmera le montant exact" in say("Vous avez des lave vaisselle ?", ("faq", "fr"))[2] and "يؤكد البنك" in say("Kayen lave vaisselle ?", ("faq", "fr"))[2], "note sous les listes")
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
ok("Al Baraka" in say2("Combien coral ?", ("faq", "fr"))[2] and "بنك البركة" in say2("Ch7al coral ?", ("faq", "fr"))[2], "le prix reste la phrase validée")
# Langue : celle du message du client (écriture arabe → arabe ; lettres latines → français ; message très court → langue en cours).
ok(app.bot_message_lang("wach kayen les motos ?", "fr") == "ar" and app.bot_message_lang("Bonjour, vous avez des motos ?", "ar") == "fr" and app.bot_message_lang("واش كاين الموطو", "fr") == "ar", "langue du message")
ok(app.bot_message_lang("ok", "ar") == "ar" and app.bot_message_lang("👍", "fr") == "fr" and app.bot_message_lang("درجات ناريه rk200", "fr") == "ar", "message court ou mixte")
r = say("Combien coûte coral ?", ("faq", "ar"))[2]; ok("Pour le TWISTER CORAL" in r, f"français en conversation arabe → français : {r}")
r = say("Ch7al coral ?", ("faq", "fr"))[2]; ok("بالنسبة لـ TWISTER CORAL" in r, f"darija en lettres latines → arabe : {r}")
ok(app.bot_message_lang("rk200 vmax 200", "fr") == "fr" and app.bot_message_lang("3andkom cuxi2 ?", "fr") == "ar", "numéros de modèle ≠ darija")
r = say("شحال coral", ("faq", "fr"))[2]; ok("بالنسبة لـ" in r, f"écriture arabe en conversation française → arabe : {r}")
r = say("Kayen les moto ?", ("faq", "fr"))[2]; ok(r.startswith("إيه"), f"darija en lettres latines → arabe : {r}")
print(f"{fail} échec(s)" if fail else "wa-nextcloud : bot moto checks passed"); sys.exit(1 if fail else 0)
