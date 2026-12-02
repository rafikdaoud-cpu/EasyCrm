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
print(f"{fail} échec(s)" if fail else "wa-nextcloud : bot moto checks passed"); sys.exit(1 if fail else 0)
