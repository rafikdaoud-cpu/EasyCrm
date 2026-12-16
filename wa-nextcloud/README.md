# WhatsApp → CsmCloud (Nextcloud)

Chaque photo, document, vocal ou vidéo reçu sur ton WhatsApp Business est rangé automatiquement dans Nextcloud :

```
WhatsApp/
└── 213555123456/
    ├── 2026-10-21_144000_image_11112222.jpg
    ├── 2026-10-21_144010_document_33334444_Fiche_de_paie.pdf
    └── historique.txt     ← date, nom WhatsApp du client, type, légende, messages texte
```

Flux : **client → WhatsApp (Meta) → webhook `https://wa.csmtaksit.dz/webhook` → ce service → WebDAV Nextcloud**

---

## 0. À savoir avant de connecter ton numéro (coexistence)

Ton numéro WhatsApp Business reste utilisable sur le téléphone ; les messages sont dupliqués vers l'API. Conséquences :

- Le badge **Meta Verified** (coche bleue), s'il existe, est retiré.
- Les appareils liés (WhatsApp Web / Desktop) sont **déconnectés** et doivent être reliés à nouveau. **WhatsApp pour Windows** n'est pas pris en charge en coexistence.
- Les **groupes** ne sont pas synchronisés vers l'API (seules les conversations individuelles arrivent).
- Les réponses envoyées **depuis l'appli** restent gratuites. Seuls les messages envoyés **par l'API** (l'accusé de réception automatique) sont facturés au-delà de 1 000 par mois.
- Le raccordement passe par le parcours **Embedded Signup**, option « Connecter votre application WhatsApp Business existante ». Si cette option n'apparaît pas directement dans ton espace Meta for Developers, il faut passer par un fournisseur (BSP) qui la propose, par exemple 360dialog. Dans ce cas, le téléchargement des médias diffère légèrement : dis-le-moi et j'adapte `download_media()`.

---

## 1. Nextcloud : compte de service

1. Crée un utilisateur **`whatsapp`** (Administration → Comptes), sans droits admin.
2. Récupère l'identifiant interne : Fichiers → Paramètres de fichiers → WebDAV ; la fin de l'URL (ex. `6CA18F00-…`) va dans `NC_USER_ID`, le login AD dans `NC_LOGIN`.
3. Connecte-toi avec ce compte → **Paramètres personnels → Sécurité → Créer un nouveau mot de passe d'application** (nom : `wa-nextcloud`). Copie-le pour `NC_APP_PASSWORD`.
4. Crée le dossier **`WhatsApp`** et **partage-le** avec ton compte et/ou un groupe (ex. « Commerciaux »), en lecture seule si l'équipe ne doit rien supprimer.
5. Protection anti force brute : le service appelle Nextcloud depuis l'IP du serveur. Avec l'app **Brute-force settings**, ajoute l'IP publique du VPS (et `127.0.0.1`) en liste blanche.

Les fichiers passent par Nextcloud, donc ton antivirus ClamAV les analyse à l'arrivée.

## 2. Serveur : service systemd + Apache (installation réelle)

Le serveur n'a pas CloudLinux (pas de « Setup Python App ») : le service tourne sous systemd avec gunicorn,
derrière Apache en reverse proxy. Fichiers fournis dans `deploy/`.

```bash
dnf install -y python3.12 python3.12-pip
cd /home/csmtak11/wa-nextcloud
python3.12 -m venv venv && venv/bin/pip install -r requirements.txt
cp .env.example .env && chmod 600 .env && nano .env        # secrets : jamais dans Git
mkdir -p logs data && chown -R csmtak11:csmtak11 /home/csmtak11/wa-nextcloud
cp deploy/wa-nextcloud.service /etc/systemd/system/ && systemctl daemon-reload && systemctl enable --now wa-nextcloud
for t in std ssl; do d=/etc/apache2/conf.d/userdata/$t/2_4/csmtak11/wa.csmtaksit.dz; mkdir -p $d; cp deploy/proxy.conf $d/; done
/scripts/rebuildhttpdconf && /scripts/restartsrv_httpd
```

DNS : l'enregistrement `wa` se crée chez Octenium (la zone WHM locale n'est pas publiée), puis AutoSSL.

## 3. Meta : application et webhook

1. **business.facebook.com** : vérifie que ton entreprise (Meta Business) existe. La vérification de l'entreprise est conseillée.
2. **developers.facebook.com → Mes apps → Créer une app** de type **Entreprise**, reliée à ton portefeuille Business. Ajoute le produit **WhatsApp**.
3. Connecte ton numéro existant via **Embedded Signup → « Connecter votre application WhatsApp Business »**. Suis les instructions : un QR code est à scanner depuis l'appli sur le téléphone, et l'historique peut être synchronisé.
4. **Jeton permanent** : Business Settings → **Utilisateurs système** → crée un utilisateur (Admin) → attribue-lui l'app et le compte WhatsApp → **Générer un jeton** avec les autorisations `whatsapp_business_messaging` et `whatsapp_business_management`, sans expiration. Colle-le dans `WA_ACCESS_TOKEN`.
5. **Clé secrète de l'app** : Paramètres de l'app → Général → *Clé secrète*. Colle-la dans `WA_APP_SECRET`.
6. **WhatsApp → Configuration → Webhook** :
   - URL de rappel : `https://wa.csmtaksit.dz/webhook`
   - Jeton de vérification : la valeur de `WA_VERIFY_TOKEN`
   - Cliquer **Vérifier et enregistrer**, puis **s'abonner au champ `messages`**.
7. Si les messages n'arrivent pas, abonne l'app au compte WhatsApp (WABA) :
   ```bash
   curl -X POST "https://graph.facebook.com/v23.0/<WABA_ID>/subscribed_apps" \
        -H "Authorization: Bearer <WA_ACCESS_TOKEN>"
   ```
8. Passe l'app en mode **Live** (en mode développement, seuls les numéros de test déclenchent le webhook).

## 3 bis. Envoi depuis le CRM : modèles de messages

Le CRM (Call CRM 0.34.0) écrit au client via `/send` : texte libre si le client a écrit depuis
moins de 24 h, sinon **modèle approuvé** (`template`, `language`, `values`). `GET /templates`
renvoie les modèles APPROVED du compte (cache 10 min). Les deux routes n'acceptent que
127.0.0.1 avec le secret partagé `CRM_SECRET`.

- Identifiant du compte WhatsApp Business : `WA_WABA_ID` dans `.env` (facultatif). Sinon il
  est mémorisé dans `data/waba_id` au premier webhook reçu (`entry.id`).
- Les modèles se créent dans le Gestionnaire WhatsApp (business.facebook.com → WhatsApp
  Manager → Modèles de message) et doivent être approuvés par Meta. Pris en charge : en-tête
  texte (ou aucun), variables `{{1}}` ou nommées, boutons sans variable.

## 3 ter. Fiabilité : messages en échec

- gunicorn tourne avec 2 processus : le traitement est sérialisé par un verrou de fichier
  (`data/.serial.lock`, flock) commun aux processus et à la relance, pas seulement par thread.
  Avant, deux messages simultanés du même client pouvaient créer son dossier en même temps
  (HTTP 423 FileLocked).
- La création de dossier réessaie sur 423 et 502-504 (maintenance Nextcloud), 8 fois au plus.
- Relance automatique (crontab de csmtak11, toutes les 10 min, seulement s'il y a quelque chose) :
  ```
  */10 * * * * cd /home/csmtak11/wa-nextcloud && [ -n "$(find data/failed data/crm_queue -type f 2>/dev/null | head -1)" ] && venv/bin/python app.py retry >> logs/retry.log 2>&1
  ```
  Rejouer est sans doublon (messages déjà traités mémorisés) et garde l'heure d'origine.

## 4. Test

Envoie une photo avec une légende à ton numéro Business depuis un autre téléphone :
- dans Nextcloud : `WhatsApp/<ton_numero>/` contient la photo et `historique.txt` ;
- sur le téléphone : tu reçois l'accusé de réception, si `AUTO_REPLY=1`.

## 5. Exploitation

| Besoin | Où / comment |
|---|---|
| Journaux | `/home/csmtak11/wa-nextcloud/logs/app.log` (rotation 5 × 5 Mo), `journalctl -u wa-nextcloud` |
| Messages en échec (Nextcloud injoignable, etc.) | `data/failed/*.json`, puis `python app.py retry` (environnement virtuel activé). Meta garde les médias environ 30 jours. |
| Désactiver l'accusé de réception | `AUTO_REPLY=0` dans `.env`, puis Restart |
| Modifier le texte de l'accusé | `AUTO_REPLY_TEXT` dans `.env`, puis Restart |
| Taille max d'un média | `MAX_MEDIA_MB` (100 Mo par défaut) |
| Version de l'API Graph | `WA_GRAPH_VERSION` (mettre la version courante affichée dans ton app Meta) |
| Anti-doublon / accusés envoyés | `data/state.db` (SQLite) |

Pour mettre en place un rejeu automatique, tu peux ajouter une tâche cron cPanel toutes les heures :
```
/home/csmtak11/virtualenv/wa-nextcloud/3.11/bin/python /home/csmtak11/wa-nextcloud/app.py retry >/dev/null 2>&1
```

## Sécurité

- Chaque appel au webhook est authentifié par la signature HMAC-SHA256 de Meta (`X-Hub-Signature-256`) ; tout appel non signé est rejeté (403).
- Le service utilise un compte Nextcloud dédié avec mot de passe d'application, révocable à tout moment.
- `.env` est en `chmod 600` et placé hors du dossier web.
- Le service ne fait qu'ajouter des fichiers (`If-None-Match: *`) : il n'écrase et ne supprime jamais rien.

---

## 6. Boîte WhatsApp dans le CRM (callcrm ≥ 0.15.0)

Chaque message reçu est aussi transmis à callcrm (`CRM_URL` + `CRM_SECRET`) :

- **client connu** (numéro présent dans une fiche avec commercial) → conversation attribuée à ce commercial ;
- **numéro inconnu** ou fiche non assignée → **file d'attente** du superviseur, qui attribue ou crée la fiche ;
- les commerciaux répondent depuis le CRM (texte, photo, PDF…) : callcrm appelle `http://127.0.0.1:8085/send`,
  le service envoie via l'API Meta, range une copie dans `WhatsApp/<numéro>/` et l'ajoute à `historique.txt` ;
- accusés de livraison (✓ envoyé, ✓✓ remis, ✓✓ bleu lu, ⚠ échec) remontés dans le CRM ;
- si le CRM est indisponible, les événements attendent dans `data/crm_queue/` : `python app.py retry` les renvoie.

`/send` n'est accepté que depuis le serveur lui-même (refusé s'il arrive par Apache) et avec le secret partagé.

## 7. Robustesse

- Messages traités un par un (et jamais deux à la fois pour le même client) ; réessai si Nextcloud renvoie 423 (fichier verrouillé).
- `historique.txt` ouvert dans un éditeur : la ligne attend dans `data/hist_pending/` et part à l'écriture suivante, sans bloquer le CRM.
- Clients avec **nom d'utilisateur WhatsApp** : Meta peut omettre le numéro ; le service utilise l'identifiant BSUID
  (`from_user_id`, dossier `WhatsApp/DZ.xxxx/`) et répond via le champ `recipient`.

## 8. Photos converties en PDF (Stirling-PDF)

Chaque photo reçue (`image`) est convertie en PDF A4 et rangée à côté de la photo :
`WhatsApp/<numéro>/…_image_xxxx.jpg` + `…_image_xxxx.pdf`.

- Moteur : **Stirling-PDF** (`POST {STIRLING_URL}/api/v1/convert/img/pdf`, rotation automatique) ;
  si Stirling est injoignable (VM ou ligne du bureau coupée), conversion **locale** sur le VPS (Pillow) : aucune photo ne reste sans PDF.
- `KEEP_IMAGE=0` : seul le PDF est gardé ; le CRM affiche alors le PDF à la place de la photo.
- Les documents déjà en PDF, les vocaux, vidéos et autocollants ne sont pas convertis.
- Réglages dans `.env` : `IMAGE_TO_PDF`, `KEEP_IMAGE`, `STIRLING_URL`, `STIRLING_USER` / `STIRLING_PASSWORD` (Nginx + AD), `STIRLING_API_KEY`, `STIRLING_FIT`, `STIRLING_COLOR`.

### Chatbot de qualification Call CRM

Déployer le service et Call CRM 0.57.21 ensemble. Régler `CHATBOT_ENABLED=1` dans l’environnement du service, puis le redémarrer. Le bot démarre à la réception d’un message dans la fenêtre WhatsApp. Tester les boutons en français et en arabe, un poste connu et une réponse manuelle. `CHATBOT_ENABLED=0` désactive les réponses du bot. Les étapes restent dans `data/state.db`. Les demandes de prix passent au commercial jusqu’à l’ajout d’une source de prix.

Depuis Call CRM 0.57.22, les textes, le catalogue et la FAQ se publient dans **Administration → WhatsApp · Chatbot**. L’écran fournit un modèle Excel et un aperçu avant publication. Les réglages sont lus à la réception des messages et s’appliquent sans redémarrage après le déploiement initial.

Le chatbot répond aussi aux questions sur la livraison, gratuite dans toutes les wilayas d’Algérie. Pour le dossier, il demande la situation professionnelle avant le relais. Pour la FAQ, il demande au client de préciser sa question dans WhatsApp. Ces réponses sont disponibles en français et en arabe.

### Vocaux enregistrés dans Call CRM

À partir de Call CRM 0.58.37, installer FFmpeg avec l’encodeur libopus dans le PATH du service. Call CRM analyse le fichier reçu avec ClamAV. Le service convertit le vocal en Ogg/Opus, l’envoie à Meta et en conserve une copie dans le dossier WhatsApp du client pour la lecture dans le CRM.

### Relance après 23 h sans réponse commerciale

Le cron Nextcloud appelle le service pour relancer un client entre 23 h et 24 h après son dernier message, quand aucun commercial n’a répondu. Le texte est sélectionné en français ou en arabe suivant le dernier message. Le service vérifie la fenêtre WhatsApp et conserve le résultat dans SQLite pour éviter les doublons par message entrant. Déployer avec Call CRM 0.58.58 et laisser le cron Nextcloud actif.

## Questions de suivi sur un produit

Le robot peut traiter plusieurs questions sur le même modèle dans un seul message. Le stock, les mensualités, les liens et les réponses types viennent de Call CRM. Si une clause reste incomprise, Ollama peut en reconnaître le thème à partir de cette clause filtrée. Quand un modèle a plusieurs versions, le robot présente une liste WhatsApp et revérifie le stock de la version sélectionnée.

Après avoir identifié un modèle, le robot le garde en contexte pendant 24 heures pour les questions courtes sur la durée, la mensualité, la disponibilité ou le lien. Par exemple, « 3la 36 chhar ? » utilise la mensualité publiée à 36 mois et « عطيني الرابط » envoie le lien produit publié. Le robot vérifie le stock courant et les domaines autorisés par Call CRM.

Les réponses produits ajoutent le catalogue correspondant quand la catégorie est identifiable. Une demande générale de catalogues donne les liens motos et quads, meubles et packs électroménager. Les URL françaises se terminent par `/fr/`.

## Reprise de la conversation après une relance client

Le relais et Call CRM 0.61.90 reprennent ensemble les conversations WhatsApp lorsqu’un nouveau texte client arrive après 30 minutes d’attente. Le délai part du premier message resté sans réponse du conseiller ou d’un transfert explicite par le robot. Le CRM alerte le commercial assigné dans Nextcloud et le relais tente de répondre dans la langue du client. Juste avant l’envoi, le relais demande au CRM si le client attend toujours. La reprise fonctionne aussi hors horaires. Elle suit les règles de réponse et le catalogue du CRM.

Depuis Call CRM 0.61.92, après un transfert par le robot, un nouveau texte du client hors horaires peut recevoir une réponse immédiate si aucun conseiller n’a répondu depuis le transfert. Le robot laisse l’affectation en place.

## Ollama pour le robot WhatsApp

Sur le VPS CSM Taksit, vérifier que le tunnel SSH répond et que la liste contient le modèle local.

```sh
curl -fsS --connect-timeout 4 --max-time 8 'http://127.0.0.1:11435/api/tags'
```

Renseigner ces variables dans `/home/csmtak11/wa-nextcloud/.env` après vérification de la connexion. L’URL de base se termine avant `/api/chat`. Si le proxy HTTPS utilise un jeton Bearer, le renseigner dans `DARIJA_OLLAMA_TOKEN` sur le VPS.

```dotenv
DARIJA_OLLAMA_URL=http://127.0.0.1:11435
DARIJA_OLLAMA_MODEL=csm-rapide
DARIJA_OLLAMA_TIMEOUT=12
```

Déployer le relais avec `crm-deploy deploy <commit> --only wa`. Si le relais est déjà à jour et que seul le `.env` change, le recharger avec `systemctl restart wa-nextcloud`. Vérifier ensuite le service avec `systemctl is-active wa-nextcloud`.

Pour une question libre à classer, Ollama reçoit la question filtrée et jusqu’à huit exemples issus des formulations et du dictionnaire publiés dans l’apprentissage WhatsApp de Call CRM. Le filtre écarte notamment les liens, les e-mails et les longues suites de chiffres. Des informations personnelles saisies en texte libre peuvent subsister. Les exemples s’actualisent avec les publications du CRM, sans réentraînement du modèle. Ollama choisit un thème. Le catalogue, les réponses types et les règles restent dans le parcours du robot, qui construit la réponse. Les données des fiches clients et l’historique des conversations restent hors de la requête. Les demandes reconnues par le CRM gardent leur priorité. Une panne ou l’absence de thème exploitable laisse le robot répondre selon ses règles habituelles. Retirer les deux variables `DARIJA_OLLAMA_URL` et `DARIJA_OLLAMA_MODEL` puis relancer le relais pour désactiver Ollama.
