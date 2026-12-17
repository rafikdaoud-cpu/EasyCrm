# Déployer Call CRM / EasyCrm

### Call CRM 0.61.121 · Mêmes totaux pour les superviseurs de toutes les équipes

Un superviseur (ou un profil qualité) à qui toutes les équipes sont attribuées voit les mêmes totaux qu’un administrateur dans Pilotage, Statistiques et Rapport. Avec une partie des équipes, la mention « Mes équipes seulement » apparaît à côté du titre. Le rapport d’un superviseur limité compte maintenant les fiches et les appels manqués non attribués, comme les Statistiques. Le Pilotage commercial propose l’actualisation automatique toutes les 5, 10 ou 30 minutes, ou désactivée ; le choix est gardé sur le poste. Aucune migration.

### Call CRM 0.61.120 · Questions libres vérifiées par le modèle des rapports

Déployer avec `crm-deploy deploy <commit> --only callcrm`. Aucune migration. Quand le modèle rapide choisit un rapport général (activité, agents, sources), le modèle `assistant_ollama_report_model` vérifie si la question demande un chiffre ou un découpage précis. S’il est indisponible, le rapport général est conservé.

### Call CRM 0.61.119 · Export du parcours des prospects

Correction de l’erreur MySQL 1054 sur `:journeyCursor`. Chaque lot utilise un paramètre entier créé par le constructeur de requêtes Nextcloud. Après déploiement, télécharger le classeur sur une journée puis depuis le premier jour. Aucune migration.

### Call CRM 0.61.118 · Mémoire de l’export complet

Le téléchargement écrit les fiches et appels dans des fichiers temporaires. La chronologie est triée par lots de 4 096 lignes et fusionnée lors de l’écriture Excel. Vérifier l’espace temporaire disponible pour PHP. Le test `CALLCRM_LARGE_EXPORT=1 php -d memory_limit=128M tests/client-activity.php callcrm` ajoute 300 000 événements au parcours. En cas d’échec d’écriture, chercher le message « Échec de l’export du parcours des prospects » dans le journal Nextcloud. Aucune migration.

### Call CRM 0.61.117 · Historique complet des clients

Dans **Parcours des prospects**, « Depuis le premier jour » exporte toutes les fiches visibles, même sans activité. Les archives sont cochées pour les utilisateurs habilités. La chronologie, triée par référence puis par date, réunit création, appels, résultats, affectations, changements de qualification et rappels. Les filtres Excel permettent d’isoler un client. Les dates personnalisées restent disponibles.

Les totaux entrants et sortants de la fiche comptent les appels liés distincts selon leur identifiant Yeastar (à défaut, la ligne enregistrée). Les agents ayant décroché proviennent des appels entrants répondus et attribués. Les commentaires rapprochés suivent la règle de l’historique Yeastar et les droits sur les coordonnées. Un auteur d’affectation inconnu reste vide. Vérifier après déploiement une fiche ancienne, un appel sans agent, un dossier archivé et le masquage. Aucune migration.

### Call CRM 0.61.116 · Export des parcours sur les périodes chargées

Le rapport conserve la période demandée au-delà de 15 000 activités. Les événements sont lus par lots de 500, puis les feuilles Excel sont écrites dans des fichiers temporaires. Prévoir de l’espace temporaire accessible à PHP. Le test de téléchargement vérifie les 16 001 identifiants synthétiques d’une période de dix-sept jours dans le classeur final.

**Call CRM 0.61.115 · Parcours des prospects**. Déployer avec `crm-deploy deploy <commit> --only callcrm`. Aucune migration. Vérifier le menu avec un administrateur, un superviseur et un qualiticien, puis télécharger le classeur sur une période connue. Contrôler la même référence dans les différentes feuilles, l’absence de coordonnées pour un profil masqué et le refus de l’URL directe avec un commercial. PHP ZIP est requis comme pour l’export des dossiers.

**Call CRM 0.61.114 · Modèle dédié aux rapports de l’assistant**. Déployer avec `crm-deploy deploy <commit> --only callcrm`. Aucune migration. Les questions que les règles ne reconnaissent pas sont traduites en réglage de rapport par un modèle plus fort, réglé à part (`occ config:app:set callcrm assistant_ollama_report_model --value=csm-assistant`). Le serveur Ollama doit garder trois modèles en mémoire (`OLLAMA_MAX_LOADED_MODELS=3`) avant d’activer ce réglage, sinon le robot WhatsApp est déchargé. Sans ce réglage, le modèle de l’assistant est utilisé. La consigne donne maintenant le vocabulaire de chaque chiffre et des exemples en darija. Aide et WhatsApp gardent le modèle rapide.

**Call CRM 0.61.113 · Rapports à la demande et explication des chiffres**. Déployer avec `crm-deploy deploy <commit> --only callcrm`. Aucune migration. L’assistant fabrique un rapport à partir d’une question (« appels perdus par heure cette semaine », « taux de contact par commercial en novembre », « المكالمات الواردة حسب الساعة »). Il transforme la question en réglage de **Mes analyses**, qui calcule les chiffres dans le périmètre de l’utilisateur : tableau triable, graphique, export Excel et enregistrement dans Mes analyses (droit `analytics`). Le rapport d’activité complet s’affiche et s’imprime dans l’assistant (droit `report`). **Expliquer ces chiffres** donne le calcul, la comparaison avec les mêmes jours de la semaine précédente (ou des semaines précédentes), ce qui fait la hausse ou la baisse et la définition de chaque chiffre. Mots reconnus et définitions : `callcrm/lib/Service/assistant_metrics.json`, copié à l’identique dans Gestion.

**Call CRM 0.61.111 · Mode d’emploi dans l’assistant**. Déployer avec `crm-deploy deploy <commit> --only callcrm`. Aucune migration. L’assistant répond aux questions d’utilisation (« comment… », « kifach… », « كيفاش… ») avec 63 fiches vérifiées dans les écrans : `callcrm/lib/Service/assistant_guides.json`. Une fiche évidente s’affiche sans Ollama. Entre plusieurs fiches proches et permises, Ollama choisit un code de fiche et n’écrit jamais le texte. Si aucune ne correspond, les plus proches sont proposées. Pour corriger ou ajouter une fiche, modifier ce fichier et le recopier à l’identique dans Gestion (`callcrm/assistant_guides.json`).

**Call CRM 0.61.110 · Mes dossiers et dossiers de collègues**. Déployer avec `crm-deploy deploy <commit> --only callcrm`. Aucune migration. Les listes d’un commercial s’ouvrent sur **Mes dossiers** (ceux qui lui sont attribués). **Dossiers de collègues** regroupe les clients d’un autre commercial dont il a décroché un appel entrant ; **Tous** affiche les deux. Ces dossiers portent le nom du commercial attribué et la date de la réponse, dans la liste comme en haut de la fiche. Un rappel appartient au commercial de la fiche : **À rappeler** ne montre plus les dossiers des collègues, et le commercial de la fiche reçoit une notification quand quelqu’un d’autre programme un rappel. La session d’appels et « client suivant » n’enchaînent que ses propres dossiers.

**Call CRM 0.61.109 · Compteurs des statistiques, qualification par le service qualité, serveur allégé**. Déployer avec `crm-deploy deploy <commit> --only callcrm`. Migration : index `ccrm_pbx_user_time` sur les événements du standard. **Statistiques** affiche côte à côte « Résultats saisis », « Appels téléphoniques » (mêmes règles que le Pilotage commercial, 92 jours maximum) et « Fiches traitées ». Le même résultat saisi deux fois en moins d’une minute par la même personne sur une fiche compte une seule fois, aussi dans le Pilotage, les objectifs, le rapport quotidien et les analyses ; le journal montre toutes les lignes. Nouveau droit **Changer la qualification des fiches** (Administration → Droits des profils), actif par défaut pour les profils Qualité : le changement est tracé et n’est pas compté comme un résultat du commercial. Les rafraîchissements automatiques sont espacés et réduits sur les onglets cachés ; les appels entrants restent vérifiés toutes les 3 secondes.

**Call CRM 0.61.108 · Classement des fiches après un changement de motifs**. Déployer avec `crm-deploy deploy <commit> --only callcrm`. Aucune migration. Quand un responsable modifiait les statuts ou les motifs, les pages déjà ouvertes gardaient l’ancienne liste et chaque classement était refusé. La fiche recharge maintenant la liste après un refus, garde la note et la date, et demande de rechoisir le motif. Le bouton « Enregistrer les informations » est bloqué pendant l’envoi, confirme sur le bouton et n’envoie rien si rien n’a changé. La liste des dossiers affichée en entier (plus de 1 000 fiches) ne tombe plus en erreur.

**Call CRM 0.61.107 · Historique des appels pour les qualiticiens**. Déployer avec `crm-deploy deploy <commit> --only callcrm`. Aucune migration. Les profils ayant les droits **Évaluer la qualité** et **Voir tous les dossiers** ouvrent l’historique de tous les commerciaux. Si le profil masque les coordonnées, les numéros restent masqués, les e-mails sont vides et la recherche par numéro est retirée, export compris.

**Call CRM 0.61.106 · Pilotage commercial du responsable qualité**. Déployer avec `crm-deploy deploy <commit> --only callcrm`. Aucune migration. Un profil Qualité basé sur « superviseur » sans équipe attribuée ouvrait une page vide. Il voit maintenant toutes les équipes. Si des équipes lui sont attribuées, il reste limité à celles-ci. Les autres superviseurs gardent leur périmètre. Les compteurs (rappels, WhatsApp, appels manqués) demandés plusieurs fois à l’ouverture d’un écran ne font plus qu’une requête, reprise 3 secondes ou jusqu’à la prochaine écriture. La lecture du dernier appel dans la liste des dossiers est inchangée : mesurée sur les données réelles, elle est plus rapide ou équivalente aux variantes SQL (jointure, date maximale, `ROW_NUMBER`).

**Call CRM 0.61.105 · Pilotage commercial pour les qualiticiens**. Déployer avec `crm-deploy deploy <commit> --only callcrm`. Le droit **Voir le Pilotage commercial** est ajouté aux profils Qualité par défaut et peut être ajusté dans **Administration → Droits des profils**. Les indicateurs et les filtres respectent les équipes attribuées. Les détails des fiches restent réservés aux profils d’administration ou de supervision dont les coordonnées sont visibles. Aucune migration applicative.

## Call CRM 0.61.104 · Tester un autre modèle Ollama

Déployer avec `crm-deploy deploy <commit> --only callcrm`. Aucune migration. Sur le VPS, utiliser la commande suivante pour tester le 4B dans l’assistant IA.

```sh
sudo -u csmtak11 /opt/cpanel/ea-php85/root/usr/bin/php /home/csmtak11/cloud.csmtaksit.dz/occ config:app:set callcrm assistant_ollama_model --value=qwen3:4b
```

Pour revenir au modèle par défaut, utiliser la même commande avec `--value=qwen3:14b`. Comparer le rapport, la période et le temps de réponse sur les mêmes questions, notamment en darija. Le robot WhatsApp utilise son propre réglage.

**Call CRM 0.61.103 · Affichage des indicateurs de l’assistant IA**. Déployer avec `crm-deploy deploy <commit> --only callcrm`. Aucune migration. Ouvrir **Assistant IA → Activité commerciale** et vérifier que chaque chiffre reste visible sous son libellé sur ordinateur et sur mobile. Réalisé par **Codex (OpenAI)**.

**Call CRM 0.61.102 · Filtrer la qualité par qualification du client**. Déployer avec `crm-deploy deploy <commit> --only callcrm`. Aucune migration. Dans **Qualité → Appels** et **Qualité → WhatsApp**, sélectionner une qualification de dossier, combiner avec **À évaluer**, puis vérifier que le tirage respecte la qualification. Les libellés et les statuts personnalisés suivent les réglages du CRM. Réalisé par **Codex (OpenAI)**.

## Call CRM 0.61.101 · Transcrire un appel choisi

Réalisé par **Codex (OpenAI)**. Déployer sur le VPS avec `crm-deploy deploy <commit> --only callcrm`. La table de transcription existante est réutilisée.

Sur `csm-ai`, copier `tools/transcribe-calls.py` dans le dossier personnel depuis le dernier commit de correction du script et lancer avec l'environnement Faster Whisper déjà installé. Pour Faster Whisper 1.2.1, installer PyAV 18.1.1. PyAV 19.1.0 a supprimé l’argument `metadata_errors` utilisé par le décodeur.

```sh
"$HOME/whisper-test/bin/python" -m pip install 'av==18.1.1'
"$HOME/whisper-test/bin/python" "$HOME/transcribe-calls.py" https://cloud.csmtaksit.dz/index.php/apps/callcrm --watch
```

Le script vérifie le décodage au démarrage. Si une version antérieure du script s’est arrêtée pendant un appel, la demande redevient disponible 30 minutes après sa dernière réservation. Cette correction concerne `csm-ai` et ne requiert aucun redéploiement Call CRM.

Saisir le jeton Call CRM à l'invite masquée. S'il n'a pas été conservé, le compte `Admin.csm.nextcloud` peut en générer un nouveau dans **Administration → Transcription des appels**. Cela désactive l'ancien jeton. Laisser le terminal ouvert pendant le test. Sans `--watch`, le script traite au maximum une demande déjà en file et quitte.

### Laisser Whisper tourner sur `csm-ai`

Après le test, arrêter le script lancé au premier plan avec `Ctrl+C`. Copier la version actuelle de `tools/transcribe-calls.py` dans le dossier personnel et `tools/callcrm-whisper.service` dans `~/.config/systemd/user/`. Enregistrer le jeton existant dans `~/.config/callcrm-whisper/token` avec des droits `600`. Saisir le jeton dans un éditeur local ou via une invite masquée. Puis, depuis le compte qui possède `~/whisper-test`, lancer :

```sh
sudo loginctl enable-linger "$(id -un)"
systemctl --user daemon-reload
systemctl --user enable --now callcrm-whisper.service
journalctl --user -u callcrm-whisper.service -n 25 --no-pager
```

Le service continue après la déconnexion et redémarre après un échec réseau. Une erreur de configuration (jeton refusé, URL incorrecte ou PyAV incompatible) arrête le service et s’affiche dans son journal. Après correction, lancer `systemctl --user restart callcrm-whisper.service`. Aucune action sur le VPS. Ajout réalisé par **Codex (OpenAI)**.

Dans **Enregistrements**, choisir un appel Yeastar disponible avec le compte `Admin.csm.nextcloud`, puis cliquer sur **Transcrire cet appel**. Le texte apparaît sous le lecteur. Vérifier qu'un second appel sans demande reste en l'état. Le script de test demande uniquement les enregistrements sélectionnés et supprime son fichier audio temporaire en fin de traitement. Les droits d'écoute continuent de s'appliquer à la lecture du texte. Ce premier script transcrit l'audio en mono.

**Call CRM 0.61.100 · champ de saisie visible dans l’assistant IA**. Déployer avec `crm-deploy deploy <commit> --only callcrm`. Aucune migration. Ouvrir **Assistant IA**, écrire une question directement dans le champ, l’envoyer, puis tester un exemple. Réalisé par **Codex (OpenAI)**.

**Call CRM 0.61.99 · nouvelle interface de l’assistant IA**. Déployer avec `crm-deploy deploy <commit> --only callcrm`. Aucune migration. Dans **Assistant IA**, ouvrir un exemple, vérifier la réponse, puis poser une question de suivi. Le bouton **Voir les exemples** réaffiche la grille. Réalisé par **Codex (OpenAI)**.

**Call CRM 0.61.98 · accueil de l’assistant simplifié**. Déployer avec `crm-deploy deploy <commit> --only callcrm`. Aucune migration. Ouvrir **Assistant IA**, lancer un exemple et poser une question de suivi. Vérifier les filtres dans **Gestion → Rapport des imports**. Modification réalisée par **Codex (OpenAI)**.

**Call CRM 0.61.97 · assistant, analyse et orientations**. Déployer avec `crm-deploy deploy <commit> --only callcrm`. Aucune migration. Dans **Pilotage → Assistant IA**, essayer « Analyse mes résultats cette semaine », puis « Et ton avis ? » après un rapport. Vérifier la période comparée, les écarts et les actions proposées. Dans les rapports directs, cocher **Ajouter une analyse et des orientations**. Modification réalisée par **Codex (OpenAI)**.

**Call CRM 0.61.96 · assistant pour tous les utilisateurs du CRM**. Déployer avec `crm-deploy deploy <commit> --only callcrm`. Aucune migration. Recharger le CRM et vérifier le menu **Pilotage → Assistant IA** avec un compte commercial et un compte en consultation. Vérifier qu’une recherche de fiche reste limitée au périmètre du compte et que le journal des imports exige le droit Audit. Modification réalisée par **Codex (OpenAI)**.

**Call CRM 0.61.95 · assistant IA étendu**. Déployer avec `crm-deploy deploy <commit> --only callcrm`. Aucune migration. Avec un compte habilité, essayer « Kifach demander les documents ? », « Combien de WhatsApp non lus ? », « Stock du Coral », puis un rapport d’import suivi de « Et hier ? ». Vérifier la navigation vers le module, le respect du périmètre et l’accès aux rapports directs quand Ollama est indisponible. Modification réalisée par **Codex (OpenAI)**.

**Call CRM 0.61.94 · rapport des imports dans Gestion et dans l’assistant IA**. Déployer avec `crm-deploy deploy <commit> --only callcrm`. Aucune migration. Avec le droit d’audit, ouvrir **Gestion → Rapport des imports** puis sélectionner une période et un type. Comparer un import Excel, un passage Google Sheets sans nouvelle ligne et un ajout au catalogue. Dans l’assistant, tester « Pourquoi mon import Google Sheets a donné zéro hier ? ». Les nouveaux passages sont détaillés, les anciens dépendent du journal disponible. Modification réalisée par **Codex (OpenAI)**.

**Call CRM 0.61.93 et relais WhatsApp · questions groupées, variantes et apprentissage**. Déployer les deux avec `crm-deploy deploy <commit>`. Aucune migration. Vérifier « Kayen Coral ? Ch7al par mois ? Twaslou l’Oran ? » avec un modèle publié, puis tester la liste de variantes avec « Cuxi ». Faire un transfert et ouvrir sa conversation dans Call CRM pour vérifier le résumé. Dans **WhatsApp → Améliorer le chatbot → Bilan**, les responsables peuvent activer la collecte et valider les expressions. Ollama réutilise le tunnel et le modèle du relais si configurés. Modification réalisée par **Codex (OpenAI)**.

**Robot WhatsApp · liens des catalogues dans les réponses produits**. Déployer le relais avec `crm-deploy deploy <commit> --only wa`. Tester une demande de mensualité sur une moto, une question sur un lave-vaisselle en français, puis « ابعثولي روابط الكتالوجات ». Vérifier les liens motos et packs dans la langue attendue, puis les trois liens pour la demande générale. Modification réalisée par **Codex (OpenAI)**.

**Robot WhatsApp · ordre du numéro dans les réponses en arabe**. Déployer le relais avec `crm-deploy deploy <commit> --only wa`. Demander « شحال Coral ؟ » ou « وين راكم ؟ » et vérifier sur le téléphone que la réponse montre `0553553553` dans le bon ordre. Modification réalisée par **Codex (OpenAI)**.

**Call CRM 0.61.92 et relais WhatsApp · réponse hors horaires après transfert**. Déployer les deux composants avec `crm-deploy deploy <commit>`. Aucune migration. Hors horaires, choisir une conversation que le robot vient de transférer sans réponse humaine, puis envoyer « Ch7al Coral ? ». Vérifier la réponse immédiate si le produit est publié, la présence de l’avis de fermeture et l’affectation au même commercial. Pendant les heures de travail, le délai de 30 minutes continue de s’appliquer. Modification réalisée par **Codex (OpenAI)**.

**Robot WhatsApp · garder le modèle et retrouver son lien**. Déployer le relais avec `crm-deploy deploy <commit> --only wa`. Pour la recette, utiliser un modèle publié, en stock, avec une mensualité à 36 mois et un lien. Demander « Ch7al [modèle] ? », puis « 3la 36 chhar ? » et « عطيني الرابط ». Tester aussi une demande de conseiller en cours de simulation et la répétition d’une question sur la livraison. Le relais crée le contexte dans son état existant. Modification réalisée par **Codex (OpenAI)**.

**Outil de déploiement · interpréteur Python**. Actualiser le clone de déploiement avec `git -C /root/easycrm pull --ff-only origin main`. Les contrôles syntaxiques de `--only callcrm` se limitent à Call CRM. Pour WhatsApp, le contrôle utilise le Python du relais (`/home/csmtak11/wa-nextcloud/venv/bin/python` par défaut, réglable avec `WA_PYTHON`). Le contrôle affiche la cause d’une erreur Python. Modification réalisée par **Codex (OpenAI)**.

**Call CRM 0.61.91 · « Jeton refusé » dans Transcription des appels**. Déployer avec `crm-deploy deploy <commit> --only callcrm`. Aucune migration. Avec le compte `Admin.csm.nextcloud`, vérifier que **Autoriser le service (créer un jeton)** affiche le jeton et que l’état passe à **Service autorisé**. Le jeton est à renseigner dans le service Whisper. Modification réalisée par **Codex (OpenAI)**.

**Call CRM 0.61.90 et relais WhatsApp · reprise après 30 minutes**. Déployer les deux composants ensemble avec `crm-deploy deploy <commit>`. Aucune migration de données. Pour la recette, faire répondre le commercial, envoyer un premier message client, puis relancer depuis le téléphone après 30 minutes sans réponse. Vérifier la réponse automatique et la notification du commercial assigné. Répondre depuis le CRM puis vérifier qu’un nouveau message client déclenche une nouvelle période d’attente. Modification réalisée par **Codex (OpenAI)**.

**Robot WhatsApp · darija et apprentissage Call CRM**. Déployer le relais seul avec `crm-deploy deploy <commit> --only wa`. Le relais réutilise le tunnel Ollama et les formulations publiées dans Call CRM. Pour la recette, demander une mensualité sans préciser le modèle, écrire « Tab3tou l dar ? », puis donner une référence du catalogue et vérifier sa mensualité. Tester aussi « Nheb nhder m3a un conseiller ». Aucune migration. Modification réalisée par **Codex (OpenAI)**.

**Call CRM 0.61.89** ajoute la recherche de fiches dans l’assistant IA. Le superviseur retrouve les fiches de son périmètre et leur état, leur titulaire et la date de rappel. Le masquage des coordonnées s’applique aussi à la recherche. Le pilote utilise les données actuelles du CRM. Le tunnel VPS et les droits de la version 0.61.88 s’appliquent. Aucune migration. Modification réalisée par **Codex (OpenAI)**.

**Call CRM 0.61.88** ajoute **Pilotage → Assistant IA** pour le pilote administrateurs et superviseurs. Déployer Call CRM seul avec `crm-deploy deploy <commit> --only callcrm`. Aucune migration de données. Les questions libres utilisent le tunnel SSH Ollama existant à `127.0.0.1:11435` et le modèle `qwen3:14b`. Les rapports sélectionnés directement utilisent le CRM seul. En recette, vérifier une question en darija, un rapport sur une période personnalisée, l’export et le refus avec un compte commercial. Modification réalisée par **Codex (OpenAI)**.

**Robot WhatsApp · Ollama**. Déployer le relais avec `crm-deploy deploy <commit> --only wa`. L’intégration est facultative et se règle dans le `.env` du relais. Le modèle classe les questions en darija et le CRM fournit les réponses. Aucune migration. Modification réalisée par **Codex (OpenAI)**. [Configuration et test depuis le VPS](../wa-nextcloud/README.md#ollama-pour-le-robot-whatsapp)

**Call CRM 0.61.47** accepte les horodatages Google Sheets du type `2026/10/28 9:10:48 PM GMT+1`. Pour rattraper des réponses antérieures au curseur, sélectionner la source concernée, enregistrer une date de départ antérieure et relancer son import. Aucune migration. 
**Call CRM 0.61.46** étend **Vider le catalogue** aux produits ajoutés aux fiches clients. Le récapitulatif indique le nombre de produits du catalogue et le nombre de retraits des fiches. La chronologie conserve la désignation, la référence, la marque, la famille, la date d’ajout et son auteur. Le nouveau fichier Excel peut ensuite être publié. Aucune migration.

**Call CRM 0.61.45** ajoute **Vider le catalogue** dans Administration → Produits · Publication et import. Seuls les administrateurs peuvent confirmer le vidage. Les produits historisés restent sur leurs fiches clients. Le dernier état du catalogue peut être téléchargé après l’opération depuis le même panneau. Le vidage conserve le fichier Excel déjà sélectionné, prêt à être importé.

**Call CRM 0.61.44** étend le compteur WhatsApp privé utilisé par Android avec l’heure du dernier message entrant parmi les conversations non lues. La lecture utilise l’authentification Nextcloud et les droits de la boîte. L’application **WhatsApp CSM 1.2** utilise ce compteur pour les vérifications périodiques Android et ajoute l’enregistrement et l’écoute des vocaux. Aucune migration. 
**Call CRM 0.61.43** ajoute la page WhatsApp dédiée pour l’application Android **WhatsApp CSM**. Elle utilise les conversations du CRM, l’identification Nextcloud et les autorisations existantes. L’interface affiche la messagerie, la recherche, les pièces jointes et les actions sur les conversations selon les droits. Déployer Call CRM seul. Aucune migration. 
**Call CRM 0.61.42** place la disponibilité juste après le produit et affiche la quantité CSM pour les admins dans l’onglet Produits et la recherche produit de la fiche. Les valeurs absentes sont signalées comme « Non renseignée ». Le serveur vérifie le rôle avant de renvoyer les quantités. Aucune migration. 
**Call CRM 0.61.41** réserve les mensualités brutes du classeur à la gestion admin, comme les prix d’achat et de vente. Les commerciaux reçoivent les mensualités calculées avec les paramètres du simulateur bancaire. Le catalogue et les fiches clients gardent les prix bruts côté serveur. Aucune migration. 
**Call CRM 0.61.40** réserve la quantité exacte et la ventilation du stock à l’administration des produits. Le catalogue commercial et les fiches clients affichent la disponibilité calculée. Un stock CSM positif donne « Disponible ». Un stock nul conserve « Chez le fournisseur » lorsque ce statut est renseigné et donne « Indisponible » dans les autres cas. Sans quantité, le statut enregistré est utilisé. Aucune migration. 
**Call CRM 0.61.39** ajoute **Remplacer le catalogue** dans Administration → Produits · Publication et import. Le fichier Excel est contrôlé, puis un aperçu indique les références retirées et les ajouts ignorés faute de tarif. La confirmation remplace le catalogue en une seule écriture et garde le dernier état dans la configuration privée de Call CRM (clé `wa_listing_backup`). Le fichier JSON est téléchargeable après l’opération via **Télécharger la dernière sauvegarde**. En cas de reprise, sauvegarder d’abord l’état courant : ce JSON contient les réglages du chatbot et son catalogue d’avant le remplacement. Les références conservées gardent leur identité, leurs liens renseignés et leur statut de publication. Les événements des fiches clients restent en base. Aucune migration. 
**Call CRM 0.61.38** conserve le fichier Excel sélectionné pendant la prévisualisation, affiche son nom et indique la cause si la lecture échoue. Le sélecteur est vidé après publication ou après un fichier invalide pour permettre une nouvelle sélection. Aucune migration. 
**Call CRM 0.61.37** importe la quantité CSM et actualise fournisseur, marque et famille par référence. Les fiches existantes gardent leur désignation, qui fait partie de leur identifiant catalogue. Les quantités vides sont ignorées, y compris quand le fournisseur est référencé sans stock chiffré. Une quantité égale à zéro est importée. Aucune migration. 
**Call CRM 0.61.36** ouvre Linkus Mobile après la demande d’appel Yeastar dans CRM CSM Android 1.1. Le mobile vérifie que Linkus est installé avant de demander l’appel. Associer le commercial à son extension Yeastar et connecter Linkus Mobile à cette même extension. Déployer Call CRM seul. Aucune migration. 
**Call CRM 0.61.35** ajoute le filtre « Motifs de réponse » aux Dossiers clients et à l’export filtré. Déployer Call CRM seul avec `crm-deploy`. Aucune migration. 
**Call CRM 0.61.34** ajoute « Motifs de réponse » aux Dossiers clients, avec tri et export Excel. Déployer Call CRM seul avec `crm-deploy`. Aucune migration. 
**Call CRM 0.61.33** étend le tri aux colonnes de données des tableaux, au journal d’activité, aux détails enrichis de l’historique d’appels et à « Traité par » dans Dossiers clients. Déployer Call CRM seul avec `crm-deploy`. Aucune migration. 
**Call CRM 0.61.32** ajoute le tri de la colonne « Assigné à » par nom de commercial, avec les fiches non assignées en fin de liste. Déployer Call CRM seul avec `crm-deploy`. Aucune migration. 
**Call CRM 0.61.31** corrige l’affichage « Non assigné » pour les dossiers ayant un titulaire mais sans nom d’affichage dans la réponse de l’API. Déployer Call CRM seul avec `crm-deploy`. Aucune migration. 
**Call CRM 0.61.30** ajoute la colonne « Assigné à » dans Dossiers clients et affiche le nom du commercial sur mobile. Déployer Call CRM seul avec `crm-deploy`. Aucune migration. 
**Call CRM 0.61.29** retire le blocage de classement sans appel. Déployer Call CRM seul avec `crm-deploy`. Aucune migration. Vérifier depuis un compte commercial qu’une fiche peut être classée sans appel Yeastar.

**Call CRM 0.61.28** permet de configurer plusieurs sources Google Sheets avec le même compte de service. La source existante conserve sa configuration, son curseur et son historique. Déployer Call CRM seul avec `crm-deploy`. Aucune migration. Dans Administration → Import Google Sheets → Source → Ajouter une source, renseigner le lien Sheets, l’onglet ou la plage, la date de départ et l’intervalle. Partager chaque feuille avec le compte de service en lecture et conserver la structure des colonnes du formulaire existant. Vérifier chaque résultat dans Suivi Google Sheets.

**Call CRM 0.61.27** permet de régler la fréquence de l’import Google Sheets entre 5 et 1 440 minutes. L’intervalle par défaut reste de 15 minutes. Le passage effectif dépend du cron Nextcloud. Déployer Call CRM seul avec `crm-deploy`. Aucune migration.

**Call CRM 0.61.26** autorise le classement des tentatives sortantes sans réponse ou occupées confirmées par le journal Yeastar. Déployer Call CRM seul avec `crm-deploy`. Aucune migration.

**Call CRM 0.61.25** généralise les deux barres horizontales à tous les tableaux du CRM et à la liste des dossiers. Déployer Call CRM seul avec `crm-deploy`. Aucune migration.

**Call CRM 0.61.24** corrige l’affichage des barres de défilement de Produits sur smartphone. Déployer Call CRM seul avec `crm-deploy`. Aucune migration.

**Call CRM 0.61.23** ajoute le tri du catalogue par colonne sur tous les résultats filtrés. Déployer Call CRM seul avec `crm-deploy`. Aucune migration.

**Call CRM 0.61.22** ajoute deux barres synchronisées au tableau Produits lorsque les colonnes dépassent la largeur disponible. Déployer Call CRM seul avec `crm-deploy`. Aucune migration ni mise à jour de wa-nextcloud.

**Call CRM 0.58.58** remplace le délai de reprise par une relance 23 h après le dernier message du client sans réponse commerciale. Déployer Call CRM et wa-nextcloud ensemble, puis vérifier le cron Nextcloud. `occ upgrade` enregistre la tâche de fond.

**Call CRM 0.58.57** ajoute le délai de reprise du chatbot entre 1 h et 23 h 59 dans Administration → WhatsApp · Chatbot. Déployer Call CRM et wa-nextcloud ensemble. Aucune migration de la base Nextcloud.

**Call CRM 0.58.56** relie la fenêtre de notation à la fiche client et ajoute Noter l’appel auprès de ses enregistrements. Aucune migration ni mise à jour de wa-nextcloud.

**Call CRM 0.58.55** ajoute le dossier lié dans Qualité et dans ses deux feuilles Excel de détail. Aucune migration ni mise à jour de wa-nextcloud.

**Call CRM 0.58.54** ajoute l’archivage individuel ou groupé et l’onglet Archivés pour les administrateurs et superviseurs. La migration additive 1031 s’applique via `occ upgrade`. Aucune mise à jour de wa-nextcloud.

**Call CRM 0.58.53** ajoute Exporter Excel dans chaque onglet de Dossiers clients. Le classeur reprend les filtres et le tri. L’export nécessite PHP ZIP et ne modifie pas la base.

**Call CRM 0.58.52** étend les filtres à tous les onglets de Dossiers clients et ajoute l’échéance de rappel, le traitement et le produit manquant. Aucune migration ni mise à jour de wa-nextcloud.

**Call CRM 0.58.51** déplace la recherche client sous Call CRM, à gauche. Le contenu principal remonte et le raccourci Ctrl+K reste disponible. Aucune migration.

**Call CRM 0.58.50** ajoute Réduire et Développer au bandeau Informations client. Aucune migration ni mise à jour de wa-nextcloud.

**Call CRM 0.58.49** ouvre les champs client en édition directe pour les utilisateurs autorisés et place le commentaire sur la troisième ligne sur écran large. Aucune migration ni mise à jour de wa-nextcloud.

**Call CRM 0.58.48** applique un fond gris au bandeau Informations client. Aucune migration ni mise à jour de wa-nextcloud.

**Call CRM 0.58.47** place les informations client au-dessus des onglets, avec édition pendant l’appel et tableaux en pleine largeur. Aucune migration ni mise à jour de wa-nextcloud.

**Call CRM 0.58.46** ajoute l’aperçu des pièces jointes et le téléchargement groupé des originaux d’un dossier. Le ZIP requiert l’extension PHP ZIP. Aucune migration ni mise à jour de wa-nextcloud.

**Call CRM 0.58.45** regroupe les filtres dans Dossiers clients → Tous et ajoute les wilayas, les types d’emploi et les rappels programmés. Aucune migration ni mise à jour de wa-nextcloud.

**Call CRM 0.58.44** corrige le chevauchement de l’onglet Produits et du panneau Informations client. Les tableaux de mensualités restent accessibles par défilement horizontal. Aucune migration ni mise à jour de wa-nextcloud.

**Call CRM 0.58.43** intègre la fiche client à onglets Suivi, Produits et Documents. Après la mise à jour, vérifier un dossier avec le compte d’un commercial et la disponibilité des intégrations SMS, WhatsApp et Yeastar. Aucune migration ni mise à jour de wa-nextcloud.

**Call CRM 0.58.42 / EasyCrm 1.9.3** replient la Chronologie du client par défaut. Call CRM retire le Journal technique Yeastar de la fiche. Aucune migration ni mise à jour de wa-nextcloud.

**Call CRM 0.58.41 / EasyCrm 1.9.2** complètent le produit demandé sur une fiche existante lors de l’import de prospects, si le champ est vide et la valeur importée reconnue. Aucune migration ni mise à jour de wa-nextcloud.

**Call CRM 0.58.40** ajoute le réglage Publié par produit dans Administration → Produits · Publication et import. Seuls les administrateurs peuvent le modifier. Les produits déjà importés sont publiés par défaut et aucun réimport ni changement du service WhatsApp n’est nécessaire pour utiliser le réglage.

**Call CRM 0.58.39** affiche Marque et Famille dans les produits enregistrés sur la fiche et dans l’aperçu d’import. Le catalogue déjà publié reste utilisable. Si un nouveau classeur renseigne les marques des motos, republier le listing pour les afficher dans le catalogue. Aucune migration depuis 0.58.38.

**Call CRM 0.58.38** ajoute Produits et son import Excel dans Administration. Après mise à jour, importer le classeur privé puis publier pour alimenter le menu Produits et le chatbot. Aucune nouvelle migration depuis 0.58.37.

**Call CRM 0.58.37** ajoute les messages vocaux WhatsApp. Déployer Call CRM et le service wa-nextcloud ensemble. FFmpeg avec l’encodeur libopus doit être disponible dans le PATH du service. Les vocaux utilisent le ClamAV déjà requis pour les pièces jointes. Aucune nouvelle migration depuis 0.58.36.

**Call CRM 0.58.36** ajoute le filtre de statut aux dossiers à rappeler et à relancer. Aucune nouvelle migration depuis 0.58.35.

**Call CRM 0.58.35** ajoute les notes détaillées par critère à l’export Excel Qualité. La mise à jour depuis 0.58.34 ne contient aucune nouvelle migration.

**Call CRM 0.58.34** ajoute le rapport et l’export qualité ainsi que les commentaires internes. Depuis 0.58.33, le déploiement Call CRM applique la migration additive 1030 via `occ upgrade`. Après la mise à jour, vérifier les droits Qualité de chaque profil et tester « Mes évaluations » avec un compte commercial. [Documentation Qualité](AI_HANDOFF.md#call-crm-05834--rapport-qualité-et-commentaires-internes)

**Call CRM 0.57.20** inclut les mises à jour du Pilotage, du classement Yeastar, de l’export Excel et des enregistrements. Une mise à jour depuis 0.57.5 applique la migration additive 1026. **EasyCrm 1.9.1** adapte le journal et le rapprochement des enregistrements mobiles à son connecteur multi-PBX. Une mise à jour depuis 1.9.0 applique sa migration additive 1012. Exécuter `occ upgrade` après remplacement de l’application concernée. Le [détail des changements et des capacités par édition](AI_HANDOFF.md#call-crm-0576--résultats-des-appels-sortants) figure dans le guide technique.

**Call CRM 0.57.5** regroupe le correctif des liens SMS, Pilotage, la fermeture du simulateur, le classement des appels selon la sonnerie au poste et l’orientation WhatsApp par numéro de poste. Depuis 0.56.1, les migrations 1024 et 1025 s’appliquent via `occ upgrade`. Depuis 0.57.2 ou une version intermédiaire ultérieure, seule la migration 1025 reste à appliquer. Voir le [récapitulatif des changements](AI_HANDOFF.md#call-crm-0562--liens-sms-de-dépôt).

**Call CRM 0.56.1** rétablit la création manuelle et l’ouverture de la fiche vierge au décroché d’un appel inconnu. Cette révision ne comporte aucune nouvelle migration. Une mise à jour depuis une version antérieure à 0.56.0 doit appliquer la migration 1023.

**Call CRM 0.56.0** ajoute l’accès permanent aux fiches après décroché, la chronologie des modifications et le menu Historique des appels. La migration additive 1023 nécessite `occ upgrade`. Suivre la [recette Yeastar et Nextcloud](../callcrm/HISTORIQUE_APPELS.md) avant la mise en production.

Mise à jour du 2026-11-10 : **Call CRM 0.30.2**, connecteur Yeastar entrant/sortant,
avec migration SQL additive 1016. EasyCrm reste en 1.8.0. Voir [YEASTAR.md](YEASTAR.md).
Après installation et `occ upgrade`, ouvrir Administration → Téléphonie · Yeastar
P550 et saisir les paramètres. Activer l’intégration, tester l’API et configurer le Webhook signé selon YEASTAR.md.

Versions de ce lot : **Call CRM 0.25.1** et **EasyCrm 1.6.1**. Les deux applications sont indépendantes : ni les tables, ni les rôles, ni les préférences ne sont partagés.

## Déploiement sur le VPS CSM Taksit : uniquement depuis GitHub

Ne plus modifier `custom_apps/callcrm` ni `wa-nextcloud/app.py` à la main. Le chemin unique est :
commit et push sur `main` (en augmentant `<version>` de `callcrm/appinfo/info.xml` si Call CRM change),
puis sur le VPS :

```sh
crm-deploy check                 # commit déployé, écarts du VPS, commits en attente sur GitHub
crm-deploy deploy --dry-run      # ce qui serait fait
crm-deploy deploy                # déploie origin/main (callcrm puis wa-nextcloud)
crm-deploy deploy --tests        # idem après la suite complète de tests
crm-deploy deploy <commit|tag>   # une version précise (doit être dans main, sauf --force)
crm-deploy rollback              # remet la dernière sauvegarde de callcrm (code seulement)
```

`crm-deploy` appelle `tools/deploy-vps.sh` du clone `/root/easycrm` (clé de déploiement GitHub en
écriture). Garde-fous : refus si le VPS a été modifié à la main depuis le dernier déploiement (liste
des fichiers ; `--force` pour écraser), si le code change sans nouvelle version, si la syntaxe PHP /
JavaScript / Python est invalide, si `occ` ne répond pas, si le clone a des modifications locales, ou
si un autre déploiement est en cours. Sauvegarde avant chaque déploiement dans `/root/archives/deploy`
(5 dernières). `occ upgrade` seulement en cas de migration ou de changement d'`info.xml` autre que la
version ; sinon la version est enregistrée avant la copie, sans fenêtre de maintenance. wa-nextcloud :
copie d'`app.py`, redémarrage du service, contrôle de santé, ancienne version remise si échec. Journal :
`/var/log/callcrm-deploy.log` ; commit déployé dans `/root/archives/deploy/state` et dans l'appconfig
`callcrm/deployed_commit`. Le retour en arrière n'annule pas une migration déjà passée.

## Préparer et vérifier

1. Lire `AI_HANDOFF.md`, relever la version actuellement installée et comparer le code du serveur aux modifications locales éventuelles. Conserver ces personnalisations ; ne pas écraser un serveur sans les vérifier.
2. Tester le paquet sur une instance Nextcloud de préproduction, en particulier les migrations avec la même base que la production. Les tests isolés locaux ne remplacent pas cette étape.
3. Sauvegarder ensemble la base Nextcloud et le code des applications. Vérifier comment restaurer la sauvegarde.
4. Depuis le dépôt : `python3 tools/package-nextcloud.py /chemin/vers/les-paquets`. Les SHA256 sont écrits à côté des ZIPs.

| ZIP | Dossier racine dans le ZIP | Destination |
|---|---|---|
| callcrm-0.36.4.zip | callcrm/ | custom_apps/callcrm/ |
| easycrm-1.9.0.zip | easycrm/ | custom_apps/easycrm/ |

Ne pas créer `callcrm/callcrm` ou `easycrm/easycrm`. Ne pas renommer les identifiants des applications pour les faire correspondre à un dossier. Le dossier Git `nextcloud/` contient l'application d'identifiant `easycrm` et le script l'archive correctement.

## Appliquer

Pendant une fenêtre de maintenance, avec l'interpréteur PHP et l'utilisateur habituels de Nextcloud :

```sh
cd /chemin/vers/nextcloud
php occ config:app:get callcrm installed_version
php occ config:app:get easycrm installed_version
php occ maintenance:mode --on
```

Remplacer le code de l'application concernée par le paquet vérifié, conserver le propriétaire et les permissions, puis exécuter :

```sh
php occ upgrade
php occ status
```

Attendre la fin complète. En cas d'erreur, conserver la sortie, inspecter le journal Nextcloud et ne pas forcer la suppression de la maintenance. Si l'upgrade a réussi et `needsDbUpgrade: false`, désactiver la maintenance si elle reste activée :

```sh
php occ maintenance:mode --off
```

Recontrôler installed_version, puis recharger les navigateurs (Ctrl+F5) et l'application Android. Ce lot ne nécessite pas de nouveau binaire Android.

Pour l'instance CSM décrite par l'utilisateur, depuis `/home/csmtak11/cloud.csmtaksit.dz`, la forme déjà utilisée est `runuser -u csmtak11 -- php occ …`. Ce chemin et cet utilisateur sont spécifiques à cette installation ; ne pas les appliquer à EasyCrm ailleurs. Le dépôt ne fournit pas un accès SSH au VPS.

## Vérification fonctionnelle

Avec des comptes de test commercial / superviseur / administrateur, contrôler :

- Dossiers Clients ouvre À traiter, autres états accessibles selon les rôles.
- Annonce visible aux responsables, envoi individuel et général, popup persistant sans réponse ; message direct depuis le nom d'un commercial.
- Présence, pause bloquante, chronomètre, reprise confirmée et restauration après rechargement. Fermer tous les onglets du compte et vérifier l'absence après deux minutes.
- Temps personnels sans visibilité sur les autres comptes, comptes multiples / plusieurs onglets sans double comptage.
- Filtres Jour / Semaine / Mois / Du–Au, journée Au incluse, tris par titres conservés après rafraîchissement.
- Dossiers distincts par dernier résultat sur l'intervalle ; toutes les réponses configurées visibles. Dans Statistiques, le tableau Résultats d'appels compte chaque résultat d'appel, contrairement aux dossiers distincts. Vérifier À rappeler (occupé), Intéressé, Ne répond pas, Non éligible, Pas intéressé et Transmis sur Plateforme si ces statuts sont configurés.
- Appels, import/export, PBX, WhatsApp et langues de l'installation existante toujours opérationnels.

## Revenir en arrière

Une baisse du numéro de version n'annule pas les migrations. En cas de problème, remettre l'instance en maintenance puis restaurer une sauvegarde cohérente de code ET de base selon le plan validé. Ne pas supprimer les tables manuellement pour « réessayer » : cela détruirait les annonces et l'historique des temps. Conserver une copie de l'état défaillant pour le diagnostic avant toute restauration.

La version Pause déjeuner nécessite les migrations additives Call CRM 1011 / EasyCrm 1007 (`pause_kind` dans l’état courant et l’historique). Même depuis le paquet précédent, exécuter `occ upgrade` avant de charger le nouveau JavaScript.

Pour 0.25.1 / 1.6.1, appliquer aussi Call CRM 1012 / EasyCrm 1008 avant le nouveau JavaScript : conservation de l’heure initiale de pause et quota déjeuner quotidien. Le déjeuner est maintenant un total séparé. Vérifier qu’un second déjeuner est refusé (HTTP 409), les seuils exacts de 10 min et 70 min, et le nouveau point d’entrée Ma journée pour les commerciaux.

## Reprise après l’échec de migration lunch_day

Sur Nextcloud 35, la définition initiale NOT NULL avec valeur par défaut vide était refusée. Le correctif 0.25.1 / 1.6.1 utilise NULL et autorise la colonne nullable. Remplacer le paquet ou la migration échouée (Call CRM 1012 / EasyCrm 1008), puis relancer `occ upgrade`. Ne pas sauter la migration ni supprimer les tables. Garder la maintenance jusqu’à la réussite et `needsDbUpgrade: false`.


## Transfert vers Non assigné (2026-11-03)
Call CRM 0.25.2 / EasyCrm 1.6.2 : destination explicite Non assigné dans le transfert administratif et la sélection de prospects. Le marqueur API `__none` est converti en SQL NULL ; une destination vide reste refusée. Droits assign inchangés, statut et quantité conservés, refus source/destination identiques, audit lisible. Aucun déploiement VPS effectué.


## Blocs d’administration repliables (2026-11-03)
Call CRM 0.25.3 / EasyCrm 1.6.3 : chaque carte d’option possède un en-tête cliquable pour agrandir/réduire, avec commandes globales Tout réduire / Tout agrandir. Fond gris clair par bloc, champs conservés en blanc. Le repli ne supprime pas les champs ni leurs valeurs non enregistrées ; il ne les enregistre pas automatiquement. Préférence locale au navigateur, isolée par application et identifiant utilisateur, tous ouverts à la première visite. Le repli fonctionne même si le stockage local est indisponible. Les formulaires chargés de façon asynchrone (simulateur) gardent leur bloc. Aucun changement de droits ou de schéma, aucun déploiement VPS.


## Simulateur et historique (2026-11-03)
Call CRM 0.25.4 : le simulateur reste ouvert au clic extérieur, à Échap et après sauvegarde ; fermeture par la croix seulement. Depuis la fiche, Enregistrer dans la note du client cible le client courant. Depuis le menu, rechercher puis choisir un client accessible avant sauvegarde. Bouton bloqué pendant la requête et après sauvegarde de la même estimation ; une modification permet une nouvelle sauvegarde. Dimensions invalides bloquées, erreurs affichées sans vider le formulaire.
Le serveur recalcule les prix et produit le résumé en texte brut, délimité par un astérisque littéral au début et à la fin. Il ajoute ce bloc à `remarque` (commentaire de la fiche), en conservant les textes précédents. L’audit de simulation et la note sont transactionnels. Une comparaison de la note et de l’attribution empêche de remplacer une modification détectée entre lecture et écriture ; conflit HTTP 409. Aucun droit ajouté : sauvegarde réservée aux rôles déjà autorisés à appeler, avec périmètre client serveur et CSRF conservés.
La fiche ouverte reprend le résumé dans son champ commentaire sans jeter les saisies locales. L’historique de simulation est conservé pour la prochaine ouverture de la fiche. Aucun enregistrement automatique à la fermeture. Une réponse perdue après une écriture réussie reste ambiguë : vérifier la note avant de réessayer, pas d’idempotence serveur inter-session ajoutée.
Call CRM 0.25.4 et EasyCrm 1.6.4 : les entrées d’historique d’appel n’affichent plus `user_id`, pour tous les résultats (y compris personnalisés). Résultat, date/heure, motif, note et rappel éventuel restent affichés ; les données et l’auteur restent en base pour audit. Notes multilignes préservées à l’écran. Le simulateur de cuisine est spécifique à Call CRM et n’existe pas dans cette édition EasyCrm : aucune copie intégrale ni nouveau simulateur n’y a été ajouté.
Validation locale : suite `tools/test-nextcloud.sh`, quatre parcours UI supplémentaires (deux éditions d’historique, simulateur fiche, simulateur global/échec réseau) et huit contrôles PHP/SQLite supplémentaires (résumé, ajout à note, audit, rollback, attribution/concurrence et note vide). Pas de déploiement VPS ni de recette intégrée Nextcloud. Aucune migration nouvelle.


## Agenda et fiche client validés (2026-11-03)
Call CRM 0.26.0 / EasyCrm 1.7.0 : onglet Agenda (Aujourd’hui, Demain, En retard), rappels provenant des statuts callback configurés, nouveaux RDV avec révision serveur, filtres type/recherche/commercial et pagination bornée. Les compteurs utilisent le jour civil du fuseau CRM (y compris changement d’heure). Créer les RDV depuis la fiche client ; l’agenda propose ouverture directe et appel, et modification/clôture des RDV. Le périmètre commercial est imposé côté serveur ; lecture seule sans écriture ; admin et superviseur peuvent gérer les RDV accessibles.
Chronologie paginée mélange appels historiques, simulations existantes et nouveaux événements de note, affectation et RDV. Curseur stable même pour plusieurs événements à la même seconde, noms résolus via Nextcloud ; compte disparu affiché Ancien utilisateur. Les notes de fiche et affectations sont désormais tracées transactionnellement (attribution directe, transfert, répartition/réattribution et affectation lors d’un changement de statut en masse). Les anciens changements de notes et transferts non tracés par client ne peuvent pas être reconstitués ; ne pas inventer des événements historiques. L’historique d’audit existant est conservé.
Motifs propres à chaque réponse, boutons de sélection dans la fiche et listes modifiables dans Administration / Réponses d’appel (un motif par ligne, 30 motifs maximum, 100 caractères chacun). Le serveur refuse un motif d’un autre résultat. Le caractère obligatoire reste celui du paramétrage existant. Les anciennes listes globales personnalisées de refus sont préservées à la mise à jour ; les autres réponses reçoivent des suggestions spécifiques. Le champ global historique reste pour compatibilité, mais éditer désormais les motifs par réponse.
Fiche smartphone : coordonnées secondaires et RDV repliables, chronologie prioritaire et barre fixe Appeler / WhatsApp / Enregistrer. Enregistrer sauvegarde le résultat d’appel sélectionné, sinon les informations de fiche. Les appels hors ligne existants sont toujours mis en file locale. Alerte de navigation interne avec Rester / Quitter sans enregistrer pour les informations, résultat d’appel et simulation (simulateur Call CRM uniquement). Fermeture de simulation avec modification non sauvée demande confirmation. Fermeture ou actualisation du navigateur : avertissement natif, au texte décidé par le navigateur. Les champs restent en mémoire, pas d’autosauvegarde ni de restauration après fermeture.
Nouvelles migrations additives : Call CRM 1013 / EasyCrm 1009, tables client_events et appointments ; aucune ancienne migration réécrite. Installer le bon ZIP, sauvegarder base/code, puis lancer `occ upgrade` sous l’utilisateur Nextcloud. Vérifier needsDbUpgrade=false avant de désactiver la maintenance. Ne pas installer sur le VPS sans accès réel et opération explicitement effectuée.
Validation : suite PHP/SQLite + jsdom existante et tests client-activity dans les deux éditions (périmètres, motifs serveur, transitions/RDV, rollback, auteur supprimé, pagination avec événements simultanés, bornes jour/DST). tests/activity-browser.cjs exécute les deux applications dans Chromium avec API fictive, vérifie agenda, fiche, chronologie, barre mobile, sélection de motifs et prévention de perte de saisie ; captures réelles du code générées dans les artefacts, pas du VPS. Pas de recette intégrée Nextcloud/LDAP/PBX et pas de test de charge concurrente. La pagination de l’agenda utilise un décalage et peut bouger si de nouvelles tâches sont ajoutées entre deux pages ; actualiser la liste.


## Icônes du menu (2026-11-03)
Call CRM 0.26.1 / EasyCrm 1.7.1 : icônes SVG locales pour Ma journée, Agenda, Dossiers Clients, WhatsApp, Simulateur (Call CRM), Statistiques, Administration, Annonce et Commerciaux. Traits currentColor pour suivre la couleur active ; tailles desktop/mobile adaptées ; SVG décoratifs aria-hidden et libellés conservés. Aucune dépendance externe et aucun changement de droits ou de migration.


## Réception des pièces — 0.27.0 / 1.8.0
Nouvelles migrations 1014 / 1010 : sauvegarder code/base, installer le ZIP correspondant puis exécuter occ upgrade sous l’utilisateur Nextcloud. La boîte se définit ultérieurement dans Administration → Réception des pièces. Consulter [DOCUMENTS.md](DOCUMENTS.md) pour le cron, les extensions PHP IMAP/GD et LibreOffice, puis tester la connexion et un document fictif avant activation réelle. Aucune configuration ni installation VPS n’a été faite par l’agent.

## WhatsApp · Vérifier les demandes de prix en arabe

Déployer le commit du correctif avec `crm-deploy deploy <commit> --only wa --dry-run`, puis sans `--dry-run`. Vérifier que le catalogue est publié et qu’une référence de test possède une mensualité à 60 mois. Depuis WhatsApp, envoyer « بشحال » suivi de cette référence et vérifier la réponse en arabe. Tester également « بشحال الموتو؟ », puis répondre avec la référence seule.

## Call CRM 0.58.59 · Darija et contributions des équipes

Déployer les deux composants depuis le commit de la fonctionnalité avec `crm-deploy deploy <commit> --dry-run`, puis sans `--dry-run` si la simulation réussit. Dans WhatsApp → Améliorer le chatbot, faire proposer une formulation par un commercial et la publier depuis un compte superviseur. Tester la formulation par WhatsApp, puis vérifier que le bot annonce les mensualités du catalogue et respecte les conversations reprises par un conseiller.

Les règles locales et les contributions validées fonctionnent directement. Pour activer la collecte des questions non reconnues, définir `DARIJA_COLLECT_ENABLED=1` dans `/home/csmtak11/wa-nextcloud/.env` après validation interne du traitement des textes clients. Pour activer la classification avancée, renseigner `DARIJA_OPENAI_API_KEY` dans ce même fichier, puis redémarrer avec `systemctl restart wa-nextcloud`. La classification envoie au fournisseur le texte filtré d’une question et reçoit uniquement un thème. Les valeurs et coordonnées explicites sont filtrées, mais un texte libre peut encore contenir des données personnelles. Le modèle par défaut est `gpt-4o-mini`. Garder les clés hors du dépôt et des captures.

## Call CRM 0.58.60 · Correctif des suggestions WhatsApp

Déployer Call CRM avec `crm-deploy deploy <commit> --only callcrm --dry-run`, puis retirer `--dry-run` si la simulation réussit. Dans WhatsApp → Améliorer le chatbot, ressaisir la formulation qui avait échoué, vérifier sa présence dans la liste, puis la publier avec un compte superviseur ou administrateur.

## Call CRM 0.58.61 · Dictionnaire de darija

Déployer Call CRM et wa-nextcloud avec `crm-deploy deploy <commit> --dry-run`, puis retirer `--dry-run` si la simulation réussit. Proposer `wah` avec le sens Oui depuis l’onglet Dictionnaire, publier depuis un compte superviseur et tester `Wah !` dans une conversation sans prise en charge humaine. Tester aussi `la` avec le sens Non. Aucune clé d’IA n’est requise pour le dictionnaire.

## Call CRM 0.58.62 et EasyCrm 1.9.4 · Présentation de la fiche client

Pour le VPS CSM Taksit, déployer le commit de la fiche avec `crm-deploy deploy <commit> --only callcrm --dry-run`, puis retirer `--dry-run` si la simulation réussit. Vérifier le classement sous l’en-tête sur écran large et étroit. Dans Produits, saisir une référence, vérifier l’absence des deux barres de personnalisation et tester l’ajout à la fiche. Pour EasyCrm Nextcloud, utiliser le paquet 1.9.4 pour la mise en page du classement d’appel.

## Call CRM 0.58.63 · Mensualité à 60 mois

Ce déploiement Call CRM inclut les changements de présentation de la fiche en 0.58.62. Vérifier qu’une recherche de produit et son ajout à une fiche mettent le montant à 60 mois en gras lorsqu’il existe.

## Call CRM 0.58.64 · Droit d’archiver par profil

Déployer Call CRM avec `crm-deploy deploy <commit> --only callcrm --dry-run`, puis retirer `--dry-run` si la simulation réussit. Dans Administration → Droits des profils, tester l’activation du droit pour un profil de test et recharger la session correspondante. Vérifier l’archivage individuel et groupé, la réactivation et le refus pour une fiche hors périmètre. Désactiver ensuite le droit et vérifier que les actions disparaissent après rechargement.

## Call CRM 0.58.65 · Simulateur bancaire

Déployer le commit avec `crm-deploy deploy <commit> --only callcrm --dry-run`, puis sans `--dry-run`. Dans Outils → Simulateur bancaire, vérifier l’exemple de 984 200 DA financés à 8,5 % sur 60 mois, avec 400 000 DA de revenu net et aucune charge. La mensualité attendue est de 20 192,37 DA. Tester ensuite une durée incompatible avec l’âge et des charges portant l’endettement au-delà de 30 %.

## Call CRM 0.58.66 · Simulation depuis une fiche

Déployer `crm-deploy deploy <commit> --only callcrm --dry-run`, puis sans `--dry-run`. Depuis une fiche, ouvrir le simulateur à côté du simulateur cuisine et vérifier la saisie manuelle. Dans Produits, vérifier l’affichage à 60 mois et ouvrir Simuler sur un résultat. Vérifier les cinq durées et les limites d’âge et d’endettement.

## Call CRM 0.58.67 · Import TTC et édition des prix

Déployer `crm-deploy deploy <commit> --only callcrm --dry-run`, puis sans `--dry-run`. Dans Administration → Produits · Publication et import, choisir le classeur fourni et cliquer sur Publier le listing. Les statuts de publication restent associés aux références et désignations. Vérifier Achat HT et Vente TTC avec un administrateur, puis tester Modifier les prix et une application de marge à une sélection de test. Depuis un compte commercial, vérifier la mensualité dans Produits et la simulation en 12 à 60 mois. Les anciens produits dépourvus de TTC doivent être réimportés ou complétés.

## Call CRM 0.58.68 · Simulation WhatsApp et prix TTC

Déployer les deux composants avec `crm-deploy deploy <commit> --dry-run`, puis sans `--dry-run`. Publier une fois le fichier Excel contenant « Prix de vente TTC » depuis Administration → Produits → Publication et import. Pour un seul produit, renseigner le TTC dans Modifier les prix. Vérifier par WhatsApp « Mensualité [référence] sur 5 ans ? », puis « Faire une simulation ». Tester aussi une référence dont le TTC est absent et une demande de prix comptant.

## WhatsApp · Accusé de fermeture

Déployer le worker avec `crm-deploy deploy <commit> --only wa --dry-run`, puis sans `--dry-run`. Après la fermeture, écrire à l’entreprise depuis une conversation prise en charge et vérifier l’accusé. Un deuxième message dans la même période ne doit pas générer un deuxième accusé. Le service doit avoir `CHATBOT_ENABLED=1`.

## Call CRM 0.58.69 · Boutons de choix hors horaires

Déployer Call CRM et wa-nextcloud avec `crm-deploy deploy <commit> --dry-run`, puis sans `--dry-run`. Hors horaires, tester sur une conversation sans accusé depuis la dernière fermeture. Vérifier les deux boutons, une question après le choix du chatbot et l’absence de réponse interactive après le choix du conseiller. Vérifier également qu’un envoi du conseiller reprend la main.

### Langue de l’accusé de fermeture WhatsApp

Après la version 0.58.69, cette révision ne nécessite de redéployer que wa-nextcloud. Hors horaires, essayer un premier message en français et un premier message en arabe depuis deux conversations qui n’ont pas encore reçu l’accusé dans la période en cours.

### Questions WhatsApp sur le catalogue moto

Si Call CRM 0.58.69 est installé, déployer cette révision avec `crm-deploy deploy <commit> --only wa --dry-run`, puis sans `--dry-run`. Dans une conversation où le chatbot a la main, envoyer « kayen les motos ? », puis une référence publiée du catalogue qui possède un TTC configuré.

### Commande de reprise du chatbot

Sur Call CRM 0.58.69, déployer le worker avec `crm-deploy deploy <commit> --only wa --dry-run`, puis sans `--dry-run`. Depuis une conversation en attente après l’accusé de fermeture, envoyer CHATBOT ou الروبوت, puis poser une question.

### Reconnaissance de Coral sur WhatsApp

Avec Call CRM 0.58.69, déployer la révision du worker uniquement. Vérifier que TWISTER CORAL est publié avec un TTC renseigné, puis demander une mensualité pour « coral » sur WhatsApp.

### Disponibilité d’un modèle WhatsApp

Déployer cette révision de wa-nextcloud sur Call CRM 0.58.69. Envoyer « kayen la cuxy ? » quand le bot a la main, puis choisir l’une des références publiées proposées.

## Call CRM 0.58.70 · Ajouter un fichier au catalogue

Déployer Call CRM avec `crm-deploy deploy <commit> --only callcrm --dry-run`, puis sans `--dry-run`. Dans Administration → Produits · Publication et import, choisir le fichier Stock Consolidé et cliquer sur Ajouter au catalogue. Un classeur peut fournir les prix TTC sans colonnes de mensualités. Vérifier les compteurs et ouvrir une nouvelle fiche produit pour contrôler la mensualité à 60 mois. Après un import ou une modification des prix sous cette version, conserver une version qui lit le nouveau format du catalogue compressé.

## Call CRM 0.58.71 · Liens de la boutique

Déployer Call CRM uniquement. Pour plusieurs produits, importer un classeur avec les colonnes Référence Article et Lien produit dans Administration → Produits · Publication et import. Pour une seule fiche, ouvrir Lien du produit dans le tableau d’administration. Depuis une fiche client, rechercher le produit et vérifier les actions Voir sur le site et Envoyer sur WhatsApp. Le partage en message libre demande une fenêtre WhatsApp ouverte.

## Call CRM 0.58.72 · Import des liens Multibanks

Déployer Call CRM avant d’importer le classeur avec les liens Multibanks. Dans Administration → Produits → Publication et import, ajouter le classeur tel quel et vérifier Voir sur le site depuis une référence renseignée.

## Call CRM 0.58.73 · Disponibilité et WhatsApp

Déployer Call CRM seul avec `crm-deploy deploy <commit> --only callcrm --dry-run`, puis sans `--dry-run`. Dans Administration → Produits, renseigner la disponibilité et le lien d’un produit ou importer un classeur muni d’une colonne de stock. Vérifier le statut et les deux actions depuis le catalogue et une fiche client. Pour le test d’envoi, utiliser une conversation WhatsApp ouverte par un message entrant récent.

## Call CRM 0.58.74 · Position du simulateur bancaire

Déployer Call CRM seul. Depuis une fiche, ouvrir le simulateur bancaire, le déplacer, puis le fermer et le rouvrir pour vérifier la position enregistrée. Le menu Simulateur bancaire hors fiche reste une page.

### Darija étendue dans WhatsApp

Déployer uniquement wa-nextcloud. Dans une conversation où le bot a la main, essayer « twasslou l dar ? », « wach njib ? », « ch7al chhar ? », « شحال لازم السالير؟ » et « 3andkom des frigos ? ».

## Call CRM 0.58.75 · Stock par showroom et dépôt

Déployer Call CRM seul. Dans Administration → Produits → Publication et import, choisir le classeur consolidé. Cocher Mettre à jour les prix existants si les TTC du classeur doivent remplacer ceux du catalogue. Vérifier quelques références avec stock de showroom, dépôt et fournisseur. Les lignes absentes du classeur restent dans le CRM.

## Call CRM 0.58.76 · Déplacement des fenêtres

Déployer Call CRM seul. Dans une fiche, ouvrir les deux simulateurs et le guide, les déplacer avec la poignée, puis les fermer et les rouvrir. Vérifier la position propre à chaque fenêtre. Les nouvelles fenêtres déclarées comme dialogues dans le CRM héritent de la même fonctionnalité.

## Call CRM 0.61.20 · Priorités et suivi Google Sheets

Déployer Call CRM et wa-nextcloud ensemble. Depuis un compte commercial, vérifier les rappels en retard et les nouveaux relais WhatsApp. Depuis un compte superviseur, ouvrir Suivi Google Sheets après un passage automatique. L’import manuel reste disponible pour le super administrateur.

## Call CRM 0.61.21 · Accès aux fiches en double

Déployer Call CRM seul. Avec un superviseur, ouvrir Administration → Fiches en double et vérifier que les dossiers hors périmètre ne sont jamais présentés. Si le profil personnalisé Responsable supérieur n’hérite pas du profil Superviseur, l’administrateur peut lui cocher le nouveau droit dans Droits des profils.

### WhatsApp · Affichage des chiffres en arabe

Déployer wa-nextcloud seul. Demander une mensualité de TWISTER CORAL en arabe et vérifier sur le téléphone l’ordre des chiffres du montant, du téléphone de contact et des horaires.

## Call CRM 0.61.75 · Pilotage → Catalogues (super administrateur)
- Menu « Catalogues » (rubrique Pilotage), visible du seul super administrateur (`can.catalogue_stats`, contrôle serveur `isSuperAdmin()` dans `CatalogueStatsController`).
- Données : `tools/catalogue_stats.py` lit les journaux Apache de cloud.csmtaksit.dz (fichier courant + archives mensuelles de `/home/csmtak11/logs`) et écrit `/home/csmtak11/.config/callcrm/catalogue-stats.json` (csmtak11, 0640). Exclut robots, serveur/Netbird, bureau (105.96.54.136) et toute adresse ayant utilisé une page connectée (Call CRM, fichiers, WebDAV, gestion) le même jour.
- Cron VPS (hors dépôt) : `/etc/cron.d/catalogue-stats` → `7 * * * * root /usr/bin/python3.12 -I /root/easycrm/tools/catalogue_stats.py`.
- Produits : les pages catalogues (script `catfx.py` du VPS) envoient `/catalogue/v.gif?c=…&t=vue|wa&n=…` à l’ouverture d’un produit et au clic WhatsApp ; aucun cookie. Relancer `catfx.py` après toute régénération des catalogues.
- Tests : `tests/catalogue-stats.py` (calcul) et `tests/catalogue-stats-ui.cjs` (page).

## Call CRM 0.61.76 · Catalogues : contacts, campagnes, recherches, filtres, écran, profondeur (sans cookie)
- Pages catalogues (`catfx.py`) : nouveaux signaux `t=q` (recherche, `k` = nombre de résultats), `t=f` (famille, rubrique ou tri), `t=ec` (références affichées à l’écran, envoyées à la sortie de la page), `t=sc` (profondeur 25/50/75/100 %) ; chaque signal porte `u=` = `utm_campaign` (sinon `utm_source`) du lien d’arrivée. Aucun cookie ni stockage local.
- Clic WhatsApp : le message pré-rempli reçoit « Code : CSM-<EM|EL|ME|MO|PK>-<RÉF>/<campagne> » (sans produit ouvert : dernier produit ouvert, sinon le seul catalogue). `catalogue_stats.py` cherche ce code dans les messages WhatsApp reçus (`oc_callcrm_wa_msg`, premier code par conversation, via `mysql` root) et compte les contacts avec le statut actuel du client (`statuses_cfg`).
- 0.61.77 : bouton « Actualiser » → `POST /api/catalogue-stats/refresh` (super administrateur) crée `/home/csmtak11/.config/callcrm/catalogue-stats.refresh` ; cron VPS `/etc/cron.d/catalogue-stats` (chaque minute) lance le calcul si ce fichier existe ; la page attend le nouveau `generated_at` (5 s × 36).
- 0.61.82 : chiffres cliquables (demandes, contacts, statuts, cartes « Demandes reçues » / « Contacts WhatsApp reçus ») : filtrent « Fiches créées » sur leurs clients ; clé `cle` (catalogue|réf) commune aux contacts et aux fiches.
- 0.61.83 : robot WhatsApp : un refus de pré-qualification classe la fiche « Non éligible (robot) » (statut automatique, jamais proposé à l’appel) ; une fiche attribuée par le robot reçoit la note « Attribuée automatiquement par le robot WhatsApp à … ».
- 0.61.84 : « Traité par » (liste, tri, export Excel) = auteur du dernier classement, appel ou changement de statut ; « Robot WhatsApp » pour le robot. Bouton « Valider le classement du robot » sur une fiche « Non éligible (robot) » → `POST /api/prospects/{id}/robot-validate` (statut « Non éligible » au nom du conseiller + note). Rapport d’activité : section « Classements du robot WhatsApp » (classés, validés par conseiller, à valider).
- 0.61.85 : robot WhatsApp (wa-nextcloud) — conversation en arabe gardée quand le client tape un nom ou un modèle en lettres latines ; modèles écrits en lettres arabes (فيماس / فيماكس 200, كلايت, اركا, سيكا…) et chiffres arabes ; darija latine (wsh, kyn, ga3, chaal…) ; montants en darija (مليون = 10 000 DA, « 3 ملاين و ربعمية », « 45 الف », 45k) ; profession et oui/non avec les mots du client (عامل حر, واه…) ; revenu sous 10 000 DA confirmé avant refus ; même réponse 3 fois → conseiller ; accusé de réception (document, message vocal) et relance du lendemain dans la langue de la conversation (variable facultative AUTO_REPLY_TEXT_AR).
- 0.61.86 : robot WhatsApp — en darija « ربع مليون » = « ربعة ملاين » = 40 000 DA (chiffres en toutes lettres devant مليون / ألف : زوج، تلاتة، ربعة، خمسة…, rba3, tlata…) ; phrase complète comprise (« انا نخلص ربع مليون كل شهر »).
- 0.61.87 : rapport d’activité quotidien — section « Marketing » (prospects importés de Google Sheets, catalogues : visiteurs, pages vues, clics WhatsApp, fiches créées, par catalogue et par provenance ; formulaire de demande : visiteurs, commencés, envoyés, abandons, demandes, par provenance ; chiffres lus dans catalogue-stats.json pour la même période) ; tableau « Nouveaux dossiers par source » avec toutes les sources, même à zéro, et une ligne Total.
- 0.61.81 : tableau « Fiches créées » (clé `fiches`) : demandes du formulaire prospects et premiers messages WhatsApp à code catalogue, avec nom, téléphone, commercial (nom affiché, comptes LDAP via oc_accounts), statut et lien `#fiche=<id>` ; suit le filtre de période.
- 0.61.80 : filtre de période (Tout, Aujourd’hui, Hier, Cette semaine — dès le dimanche —, Ce mois, précalculés dans `periodes` ; « du … au … » calculé à la demande : POST `/catalogue-stats/refresh` avec from/to, résultat dans `catalogue-stats-periode.json`, lu par GET `/catalogue-stats/periode`). Cron minute : `catalogue_stats.py --demandes`.
- 0.61.79 : bloc « Formulaire de demande » (cloud.csmtaksit.dz/prospects/) : visites (journaux Apache), formulaires commencés / envoyés / abandonnés et dernier champ touché (signaux `c=prospects` sans cookie, ajoutés à `prospects/assets/app.js`, hors dépôt), demandes lues dans `csm-prospects-private/registrations.sqlite` avec le statut actuel de la fiche Call CRM, par jour, source, campagne, catégorie et wilaya.
- 0.61.78 : page ouverte aux administrateurs et superviseurs Call CRM (`CatalogueStatsController::allowed`) ; `catalogue_stats.py` dépose aussi une copie pour gestion (Support → Marketing) dans le volume `csmtaksit_gestion_private_data` (`marketing/catalogue-stats.json`, uid 10001) ; le cron surveille aussi `marketing/catalogue-stats.refresh` de ce volume.
- Page : contacts WhatsApp et statuts par produit, campagnes (avec création de lien `?utm_campaign=`), recherches (dont sans résultat), filtres, produits vus à l’écran et taux d’ouverture, profondeur de lecture.
