# AI / maintainer handoff — announcements, presence and statistics

### Call CRM 0.61.119 · Export du parcours des prospects

Correction de l’erreur MySQL 1054 sur `:journeyCursor`. Chaque lot utilise un paramètre entier créé par le constructeur de requêtes Nextcloud. Après déploiement, télécharger le classeur sur une journée puis depuis le premier jour. Aucune migration.

### Call CRM 0.61.118 · Mémoire de l’export complet

Le téléchargement écrit les fiches et appels dans des fichiers temporaires. La chronologie est triée par lots de 4 096 lignes et fusionnée lors de l’écriture Excel. Vérifier l’espace temporaire disponible pour PHP. Le test `CALLCRM_LARGE_EXPORT=1 php -d memory_limit=128M tests/client-activity.php callcrm` ajoute 300 000 événements au parcours. En cas d’échec d’écriture, chercher le message « Échec de l’export du parcours des prospects » dans le journal Nextcloud. Aucune migration.

### Call CRM 0.61.117 · Historique complet des clients

Dans **Parcours des prospects**, « Depuis le premier jour » exporte toutes les fiches visibles, même sans activité. Les archives sont cochées pour les utilisateurs habilités. La chronologie, triée par référence puis par date, réunit création, appels, résultats, affectations, changements de qualification et rappels. Les filtres Excel permettent d’isoler un client. Les dates personnalisées restent disponibles.

Les totaux entrants et sortants de la fiche comptent les appels liés distincts selon leur identifiant Yeastar (à défaut, la ligne enregistrée). Les agents ayant décroché proviennent des appels entrants répondus et attribués. Les commentaires rapprochés suivent la règle de l’historique Yeastar et les droits sur les coordonnées. Un auteur d’affectation inconnu reste vide. Vérifier après déploiement une fiche ancienne, un appel sans agent, un dossier archivé et le masquage. Aucune migration.

### Call CRM 0.61.116 · Export des parcours sur les périodes chargées

Le rapport conserve la période demandée au-delà de 15 000 activités. Les événements sont lus par lots de 500, puis les feuilles Excel sont écrites dans des fichiers temporaires. Prévoir de l’espace temporaire accessible à PHP. Le test de téléchargement vérifie les 16 001 identifiants synthétiques d’une période de dix-sept jours dans le classeur final.

### Call CRM 0.61.115 · Parcours des prospects

Le menu **Parcours des prospects** télécharge un classeur par période pour les administrateurs, superviseurs et profils Qualité autorisés à exporter. Quatre feuilles regroupent la synthèse par agent, les fiches, les tentatives Yeastar et la chronologie CRM. L’identifiant interne du dossier relie les feuilles. Les appels sans fiche liée gardent une référence CRM vide. La synthèse compte séparément les appels Yeastar, les appels répondus avec conversation, les résultats saisis, les fiches distinctes traitées et les rappels en retard au moment de l’export. Les notes et coordonnées sont retirées lorsqu’un profil n’a pas le droit d’exporter les coordonnées.

Le rapport inclut les fiches créées, actives dans la chronologie ou dont le rappel tombe sur la période. L’option d’archives exige le droit d’archivage. Les équipes configurées limitent le rapport, y compris pour les profils Qualité. La suite `tests/client-activity.php callcrm` couvre le rattachement, la période, le périmètre, les archives, les comptes et le masquage. `tests/pilotage-access.php` vérifie les profils autorisés.

### Call CRM 0.61.105 · Pilotage commercial pour les qualiticiens

Le menu et l’API partagent le droit `pilotage`. Les profils Qualité peuvent consulter les indicateurs de leur périmètre. Le détail et l’export de fiches continuent de suivre les droits du profil.

### Call CRM 0.61.104 · Modèle de l’assistant IA configurable

Le réglage Nextcloud `callcrm/assistant_ollama_model` permet de comparer les modèles Ollama. Par défaut, l’assistant utilise `qwen3:14b`. Les rapports directs restent calculés par Call CRM. Voir [la commande de configuration](DEPLOY_NEXTCLOUD.md#call-crm-061104--tester-un-autre-modèle-ollama).

### Call CRM 0.61.103 · Affichage des indicateurs de l’assistant IA

**Codex (OpenAI)** a corrigé les cartes de rapport dans l’assistant IA de Call CRM. Le chiffre s’affiche sous le libellé. Les libellés longs se replient et les chiffres restent alignés en bas des cartes d’une même rangée.

### Call CRM 0.61.102 · Filtre de qualification dans Qualité

**Codex (OpenAI)** a ajouté le filtre **Qualification du client** dans les onglets Appels et WhatsApp. Il s’appuie sur le statut actuel de la fiche liée, affiche les statuts configurés (y compris les statuts historiques désactivés) et s’applique aux listes, à la pagination et au tirage. Le filtrage ignore les fiches hors périmètre du superviseur. **Nouveau (non qualifié)** correspond au statut initial lorsqu’il porte son libellé par défaut.

### Call CRM 0.61.101 · Transcription au choix (Codex)

**Correctif Codex (OpenAI)**. Le script vérifie le décodage Faster Whisper au démarrage en lisant un WAV de test avant de contacter Call CRM. Avec Faster Whisper 1.2.1, utiliser PyAV 18.1.1, qui accepte encore `metadata_errors`. Lorsqu’une erreur de type survient pendant le traitement, le script la signale au CRM pour permettre une relance.

**Service permanent ajouté par Codex (OpenAI)**. Sur `csm-ai`, l’unité utilisateur `callcrm-whisper.service` et `loginctl enable-linger` gardent le service actif après la déconnexion. Le jeton est lu depuis un fichier privé. Une erreur transitoire relance le processus, une erreur de configuration demande une intervention et le journal reste disponible après la fermeture du terminal.

Le compte `Admin.csm.nextcloud` peut demander un enregistrement Yeastar depuis le lecteur. La demande utilise les états `queued`, `requested` et `request_failed` de la table existante. Le service Faster Whisper du bureau utilise `POST /api/transcribe/claim-requested` et renvoie la réservation reçue avec le résultat. La file historique reste indépendante. L'interface affiche l'attente, l'échec et le résultat sous le lecteur. Le script de test reste en premier plan et ne lance aucun traitement historique. Voir [le déploiement](DEPLOY_NEXTCLOUD.md#call-crm-061101--transcrire-un-appel-choisi).

### Call CRM 0.61.100 · question libre dès l’ouverture de l’assistant

**Codex (OpenAI)** a remis le champ **Poser une question** en haut de l’assistant IA dès l’ouverture. Le champ utilise le même format de demande pour la première question et pour les suivis. Les exemples restent cliquables et les filtres du rapport des imports restent sur leur écran. La saisie directe et l’envoi ont été vérifiés dans Chromium sur ordinateur et sur mobile. La suite complète reproduit les trois échecs existants des écrans d’appels et de pilotage.

### Call CRM 0.61.99 · interface de l’assistant IA

**Codex (OpenAI)** a refait l’écran de l’assistant. À l’ouverture, une grille affiche les exemples accessibles au profil. Après sélection, l’écran affiche la question, la réponse et le champ de suivi. Les compteurs courts sont présentés sous forme de cartes. Les tableaux, liens vers les dossiers et exports restent accessibles selon les droits. En cas d’erreur, la demande peut être relancée depuis l’écran. Vérifié dans Chromium sur ordinateur en clair et sur mobile en sombre.

### Call CRM 0.61.98 · accueil simplifié de l’assistant IA

**Codex (OpenAI)** a réduit l’accueil de l’assistant aux questions d’exemple adaptées au profil. Un clic lance la question puis ouvre la réponse et le champ de suivi. Les demandes de période et d’analyse se font en langage naturel. Les filtres restent disponibles dans **Gestion → Rapport des imports**. [Évolution correspondante dans Gestion](https://github.com/rafikdaoud-cpu/csmtaksit/commit/23d85063be531ee3b0aa7e1f12ae2d346da59d33).

### Call CRM 0.61.97 · analyse des résultats et orientations

**Codex (OpenAI)** a ajouté une analyse facultative dans l’assistant et la relance « Et ton avis ? » sur le rapport affiché. Les tableaux d’activité, sources, statuts, appels et motifs comparent des périodes écoulées équivalentes dans le même périmètre. Une base à zéro donne un écart en volume. Pour les rappels, l’agenda, WhatsApp et les imports, l’analyse s’appuie sur la situation disponible et précise quand elle concerne les lignes affichées. Les avis sont produits côté CRM à partir des compteurs et exportables avec le rapport selon le droit d’export. Aucun agrégat supplémentaire n’est envoyé à Ollama.

### Call CRM 0.61.96 · assistant disponible pour tous les profils CRM

**Codex (OpenAI)** a ouvert l’assistant à tous les comptes ayant le droit d’ouvrir Call CRM, y compris les commerciaux, les profils de consultation et les profils personnalisés. L’ancien droit séparé du pilote a été retiré. L’assistant applique les mêmes périmètres et masquages que le CRM, le droit Rapport pour l’activité commerciale et les motifs, le droit Audit pour les imports et les droits d’écran pour la consultation du catalogue. Les tests couvrent tous les rôles et les refus de rapports non autorisés.

### Call CRM 0.61.95 · assistant IA et aide métier

**Codex (OpenAI)** a ajouté des procédures vérifiées pour les dossiers, les attributions, les rappels et rendez-vous, WhatsApp, le robot, les imports, le catalogue, les documents, la qualité, les transcriptions, les doublons, les statuts et les simulateurs. L’assistant répond avec les droits du profil et ouvre l’écran correspondant. Les rapports WhatsApp, catalogue et agenda interrogent les services habituels du CRM. Le catalogue renvoie les données publiées sans prix d’achat ni quantité. Les recherches explicites et certaines procédures ou périodes sont reconnues localement, y compris des formulations en darija. Ollama classe les autres demandes parmi les sujets vérifiés. L’interface reprend le rapport précédent pour les relances relatives telles que « Et hier ? ». Les procédures et les rapports directs restent disponibles si Ollama est indisponible.

### Call CRM 0.61.94 · rapport des imports et assistant IA

**Codex (OpenAI)** a ajouté **Gestion → Rapport des imports** et le rapport **Imports** dans l’assistant. Les deux vues exigent le droit d’audit pour lire le journal global des imports de prospects, des différentes sources Google Sheets et du catalogue produits. Les passages sont filtrables par période et type, paginés et exportables par page avec le droit d’export. Les nouveaux passages détaillent les lignes lues, créations, mises à jour, doublons, erreurs et motifs selon l’import. Les anciens passages du journal restent disponibles avec les compteurs réellement enregistrés. Possibilité de retrouver des opérations Google Sheets anciennes dans le suivi Google Sheets existant. Les demandes d’import évidentes en français, arabe ou darija sont traitées localement, avec périodes relatives ou deux dates ISO. Ollama continue de classer les formulations moins directes. Le rapport est construit avec les données du CRM. [Déploiement](DEPLOY_NEXTCLOUD.md)

### Call CRM 0.61.93 · questions groupées et suivi des transferts WhatsApp

**Codex (OpenAI)** a ajouté une réponse groupée aux questions sur un même modèle, des listes WhatsApp cliquables pour choisir une variante, un résumé du transfert dans la conversation et des actions directes de validation dans le bilan d’apprentissage. Le relais utilise les formulaires et les réponses vérifiées du CRM. Ollama peut classer une clause non comprise, filtrée séparément, sans rédiger de réponse ni accéder à la conversation entière. Le choix cliqué est vérifié contre les variantes offertes et le stock publié. Le résumé est construit à partir des messages visibles et disparaît après la réponse humaine. Le droit `bot_learning` permet d’activer la collecte depuis le bilan et de publier ou écarter les expressions classées par fréquence. Sans choix explicite dans Call CRM, le relais conserve le réglage `DARIJA_COLLECT_ENABLED`.

### Robot WhatsApp · liens des catalogues dans les réponses produits

**Codex (OpenAI)** a ajouté le catalogue correspondant dans les réponses sur les modèles, les mensualités et les alternatives en stock, en français ou en arabe. Une demande générale de catalogues envoie les trois liens. Une demande de catalogue associée à un modèle ou à une famille choisit la catégorie identifiable. Le lien de la fiche produit reste disponible sur demande. [Déploiement](DEPLOY_NEXTCLOUD.md)

### Robot WhatsApp · ordre du numéro de téléphone en arabe

**Codex (OpenAI)** regroupe les chiffres des numéros algériens en un seul bloc lors du formatage des messages automatiques en arabe. Le numéro CSM s’affiche désormais sous la forme `0553553553`, y compris quand un appareil ignore les marques directionnelles Unicode. Les liens, mensualités et heures conservent leur mise en forme. Les tests couvrent les formats local, international et en chiffres arabes. [Déploiement](DEPLOY_NEXTCLOUD.md)

### Call CRM 0.61.92 · après un transfert WhatsApp, réponse dès la fermeture

**Codex (OpenAI)** distingue le transfert effectué par le robot d’une réponse réelle du commercial. Hors des horaires d’Alger, un nouveau texte après un transfert peut recevoir une réponse du robot immédiatement. Le relais vérifie que le message est encore le dernier et qu’aucun commercial n’a répondu avant d’envoyer. Le commercial conserve l’affectation. Le CRM journalise la réponse automatique et préserve l’attente commerciale pour les messages suivants. Si le robot ne comprend pas, il envoie l’avis de fermeture avec les choix, une fois par période, ou demande une reformulation. Les tests vérifient la fermeture, la priorité au conseiller et le suivi du produit. [Déploiement](DEPLOY_NEXTCLOUD.md)

### Robot WhatsApp · suivi du modèle, liens et simulation

**Codex (OpenAI)** a ajouté le suivi du dernier modèle identifié pendant 24 heures. Une demande courte de durée, mensualité, disponibilité ou lien peut reprendre ce modèle. Le robot relit le catalogue publié pour vérifier le stock, la mensualité et le lien. Les demandes explicites de conseiller sont reconnues pendant la qualification et la simulation, y compris en darija. Le stock est vérifié à l’entrée et pendant la simulation. La règle anti-boucle compte les demandes de clarification envoyées, sans traiter une réponse utile répétée comme un échec. Les tests couvrent les liens approuvés, les changements de stock, la reprise en darija et le passage au conseiller. [Déploiement](DEPLOY_NEXTCLOUD.md)

### Déploiement VPS · contrôles de syntaxe par composant

**Codex (OpenAI)** a corrigé le blocage de `--only callcrm` provoqué par la validation systématique du relais avec le Python système du VPS. Le relais est validé avec le Python de son environnement virtuel. Actualiser le clone VPS pour que `crm-deploy` charge le script corrigé. [Déploiement](DEPLOY_NEXTCLOUD.md)

### Call CRM 0.61.91 · Autorisation de la transcription des appels

**Codex (OpenAI)** a corrigé la priorité des routes de transcription. `POST /api/transcribe/token` aboutissait à la réception des résultats Whisper, qui renvoyait « Jeton refusé ». Les routes statiques passent en premier et les routes d’enregistrement exigent un identifiant numérique. Le jeton administrateur reste géré par le compte `Admin.csm.nextcloud`. [Déploiement](DEPLOY_NEXTCLOUD.md)

### Call CRM 0.61.90 · Le robot répond après une relance WhatsApp

**Codex (OpenAI)** a ajouté la reprise sur un nouveau message texte après 30 minutes écoulées sans réponse humaine. Le délai débute au premier message client resté sans réponse ou au transfert explicite par le robot. La notification Nextcloud du commercial assigné indique la durée d’attente et ouvre la conversation, avec une seule notification en cours par conversation. Le relais utilise les réponses du CRM en français ou en darija et vérifie que la relance est toujours en attente avant l’envoi. Une réponse humaine récente rend la main au conseiller. Les tests couvrent le seuil, les messages périmés, les réponses humaines pendant la reprise et la réponse bilingue. [Déploiement](DEPLOY_NEXTCLOUD.md)

### Robot WhatsApp · questions en darija et exemples publiés dans Call CRM

**Codex (OpenAI)** a amélioré les questions sur la livraison, les showrooms, le rappel et les pièces à fournir pendant l’attente d’un modèle. Une réponse d’information conserve l’étape du modèle. Les questions sur les pièces et les demandes explicites de conseiller ouvrent leur parcours habituel. Pour une question libre à classer, Ollama reçoit jusqu’à huit exemples filtrés des formulations et du dictionnaire publiés dans l’apprentissage Call CRM. Le classement privilégie les mots communs et la langue. Le modèle reste inchangé et les réponses s’appuient sur le catalogue et les règles du CRM. Les tests locaux couvrent le retour au modèle, la sélection d’exemples, le filtrage et la panne simulée. [Recette VPS](DEPLOY_NEXTCLOUD.md)

### Atelier de code local mis de côté

Le projet d’atelier de code a été mis de côté le 13 décembre 2026 à la demande de l’utilisateur. **Codex (OpenAI)** conserve la description et la référence de la version d’essai dans la note de reprise. [Note de reprise](ATELIER_OLLAMA.md)

### Call CRM 0.61.89 · Recherche de fiches dans l’assistant IA

**Codex (OpenAI)** a ajouté la recherche par nom ou numéro dans les fiches actives et le résultat avec lien, titulaire, statut et rappel. La recherche reprend la portée de `Store` et le masquage des coordonnées. Pour une question libre, le terme proposé par Ollama doit figurer dans le texte donné par l’utilisateur. La sélection directe du rapport accepte le terme dans son champ dédié. Le module ne conserve aucune question pour entraîner le modèle.

### Call CRM 0.61.88 · Assistant IA

Pilote réalisé par **Codex (OpenAI)**. Accès limité aux administrateurs et aux superviseurs ayant les droits **Rapport** et **Utiliser l’assistant IA**. Le modèle `qwen3:14b` reçoit la question seule sur le tunnel SSH Ollama du VPS, à `127.0.0.1:11435`. Le code vérifie le thème et la période renvoyés, puis interroge les services du CRM dans le périmètre du compte connecté. Les huit rapports sont également accessibles par sélection directe. Les liens vers les fiches utilisent les droits habituels. Le bouton Excel suit le droit d’export et reprend les résultats affichés. `tests/assistant.php` couvre les permissions, les dates, le contrat Ollama et la validation du résultat. Aucun changement du relais WhatsApp.

### Robot WhatsApp · classification Darija par Ollama

**Codex (OpenAI)** a ajouté le fournisseur local Ollama dans `wa-nextcloud/app.py`. Les règles CRM, le dictionnaire et les demandes explicites de conseiller sont évalués dans le parcours existant. Le fournisseur reçoit une question filtrée et ne renvoie qu’un thème validé dans la liste du CRM. Les communications de prix, de disponibilité et de qualification se fondent sur les règles du CRM. Quand Ollama est configuré et indisponible, le robot suit son parcours habituel sans envoyer la question à OpenAI. `tests/wa-bot.py` couvre le contrat HTTP, la réponse CRM, les contenus exclus et la panne simulée. [Configuration du relais](../wa-nextcloud/README.md#ollama-pour-le-robot-whatsapp)

### Call CRM 0.61.47 · Horodatages Google Sheets

Nous avons étendu le parseur au format année/mois/jour avec AM/PM et décalage GMT. La date est convertie en heure d’Alger avant la comparaison avec le curseur par source. Le format historique reste accepté. Cas couverts dans `tests/gsheet-import.php`.

### Call CRM 0.61.46 · Historique des produits retirés

Nous avons étendu le vidage à tous les événements produits actifs, y compris lorsque le catalogue a déjà été vidé. Le traitement marque les événements comme archivés. Le filtre Produits de la chronologie inclut ces traces et la liste active de la fiche les exclut. La trace expose uniquement l’identité du produit. La commande d’ajout peut recréer une entrée active pour la même référence.

### Call CRM 0.61.45 · Vidage du catalogue

Nous avons ajouté un aperçu et une confirmation liés à l’état du listing. Le serveur contrôle le rôle administrateur et le CSRF, conserve la sauvegarde privée et journalise le vidage. Seul le listing de produits est vidé. Les fiches conservent leurs événements produits et les règles de publication existantes restent configurées. Le scénario de vidage puis de réimport est couvert dans `tests/catalogue-replacement.php`.

### Call CRM 0.61.44 · Notifications et vocaux Android

Nous avons ajouté un marqueur de dernier entrant non lu à la lecture du compteur WhatsApp, avec la portée d’accès existante. Android authentifie ses vérifications planifiées par le mot de passe d’application Nextcloud. Les notifications sont génériques et leur délai dépend de JobScheduler. Les vocaux natifs utilisent le point d’envoi WhatsApp habituel.


### Call CRM 0.61.43 · Application WhatsApp CSM

Nous avons ajouté la route /whatsapp dédiée à la messagerie, utilisée par la variante Android indépendante. Les droits WhatsApp restent ceux du compte CRM. Les commerciaux continuent à suivre l’état de présence, y compris la reprise après une pause. Le module ouvre la boîte WhatsApp sans les menus CRM ou Nextcloud.


### Call CRM 0.61.42 · Disponibilité et quantités dans la liste

Nous avons placé la disponibilité immédiatement après le nom. Le catalogue standard et la recherche de produits dans une fiche demandent la quantité quand le compte est administrateur. Le serveur contrôle ce droit avant de renvoyer la quantité.

### Call CRM 0.61.41 · Tarification du catalogue

Nous avons limité la réponse du catalogue commercial aux mensualités calculées par le simulateur. Les prix d’achat et de vente ainsi que le détail des mensualités importées restent dans la vue de gestion admin. La clé utilisée par les fiches et le simulateur est conservée.


### Call CRM 0.61.40 · Visibilité des stocks

Nous avons réservé les quantités exactes et les emplacements détaillés à l’administration des produits. Le catalogue commercial, les fiches clients et le chatbot reçoivent la disponibilité calculée par la même logique serveur.


### Call CRM 0.61.39 · Remplacement du catalogue

Nous avons ajouté la prévisualisation et le remplacement du catalogue Excel via l’API admin existante. Le jeton d’aperçu lie le fichier au catalogue courant. L’état précédent reste en configuration privée et peut être téléchargé par un administrateur. L’ID des produits correspondants est préservé pour les fiches clients et les masques de publication. Voir [le déploiement](DEPLOY_NEXTCLOUD.md).

### Call CRM 0.61.36 · CRM CSM Android 1.1

Nous avons raccordé les appels sortants Android à Linkus Mobile. Le client Android vérifie la présence de Linkus avant le POST Yeastar et l’ouvre après acceptation. Le compte CRM et Linkus doivent utiliser la même extension Yeastar. Vérifier sur un téléphone le décrochage et le numéro présenté par le trunk. Voir [Déploiement Nextcloud](DEPLOY_NEXTCLOUD.md).

## Filtre des motifs de réponse — Call CRM 0.61.35

Le filtre de Dossiers clients propose les motifs configurés, la présence ou l’absence d’un motif. Il utilise le motif du dernier classement et s’applique au compteur, à la pagination et à l’export.

## Motifs de réponse dans Dossiers clients — Call CRM 0.61.34

La colonne affiche le motif du dernier classement, selon la date puis l’identifiant. Le tri et l’export réutilisent cette valeur. Le catalogue de motifs reste éditable dans Réponses d’appel / statuts.

## Tri des colonnes — Call CRM 0.61.33

Les tableaux HTML sans tri propre ont des en-têtes triables par texte, nombre ou date, avec valeurs manquantes à la fin. Le tri local traite les lignes chargées et conserve la pagination côté navigateur. Produits, Historique des appels, Journal d’activité et Dossiers clients conservent ou utilisent le tri serveur. Le tri de l’historique sur les évaluations et les qualifications est limité à 20 000 appels sur une période donnée, comme l’export.

## Tri des dossiers par titulaire — Call CRM 0.61.32

Le tri « Assigné à » ordonne les noms visibles avant pagination et s’applique aussi à l’export filtré. Les fiches sans titulaire restent à la fin dans les deux sens. Le bouton de tri demeure visible sur smartphone.

## Affichage des affectations dans Dossiers clients — Call CRM 0.61.31

La présence de `assigned_to` détermine l’affectation. Si le nom manque dans la réponse, la liste utilise les noms chargés dans la session, puis l’identifiant en dernier recours.

## Commercial assigné dans Dossiers clients — Call CRM 0.61.30

L’API paginée fournit le nom d’affichage du titulaire de la fiche. « Assigné à » est affiché par défaut dans les onglets de Dossiers clients et peut être masqué via les réglages de colonnes.

## Import Google Sheets multisource — Call CRM 0.61.28

La source principale conserve les clés Nextcloud d’origine. Les nouvelles sources ont des clés par identifiant pour leurs réglages, leur curseur et leur historique. Le job vérifie toutes les cinq minutes les échéances individuelles, selon le cron Nextcloud. Les imports manuels, automatiques et les enregistrements des réglages partagent un verrou. Les sources sont traitées l’une après l’autre, avec un contrôle des numéros existants commun. L’administration permet de désactiver chaque source et le suivi filtre les résultats par source.

## Fréquence de l’import Google Sheets — Call CRM 0.61.27

Le super administrateur règle l’intervalle dans Administration → Import Google Sheets. Le job Nextcloud lit la fréquence enregistrée à son instanciation. Le réglage est stocké séparément du curseur pour qu’un changement de fréquence ne relance pas l’import des anciennes réponses. L’import manuel conserve son fonctionnement.

## Classement des appels sortants — Call CRM 0.61.26

Si les événements temps réel sont insuffisants, le CDR sortant Yeastar peut confirmer la tentative par conseiller, fiche ou numéro et heure de début. Les CDR sans audio sont pris en compte. Un classement refusé faute de preuve libère le verrou de dédoublonnage pour permettre une nouvelle tentative dès réception du CDR.

## Défilement horizontal des tableaux — Call CRM 0.61.25

Les tableaux du CRM et la grille Dossiers clients utilisent deux barres synchronisées quand leur contenu dépasse la largeur disponible. L’observateur partagé couvre aussi les fenêtres et tableaux ajoutés après le chargement, et retire les barres quand un tableau est remplacé.

## Affichage mobile du catalogue — Call CRM 0.61.24

Le tableau Produits conserve sa largeur naturelle. Son conteneur porte le défilement horizontal et fournit la largeur réelle aux deux barres. La mesure est actualisée si le tableau ou le conteneur change de taille.

## Tri du catalogue Produits — Call CRM 0.61.23

Les en-têtes du catalogue basculent entre tri croissant et décroissant. L’API trie avant pagination, respecte les droits du catalogue et place les valeurs absentes en fin de liste. Le tri des offres bancaires et de la moyenne utilise les mensualités calculées sur 60 mois.

## Défilement du catalogue Produits — Call CRM 0.61.22

Le tableau partagé par le menu Produits, la fiche client et l’administration affiche deux curseurs synchronisés quand il déborde. Les curseurs restent visibles sur les navigateurs mobiles qui masquent les barres de défilement natives. Le défilement tactile du tableau reste disponible. Les contrôles masquent leurs curseurs quand toutes les colonnes tiennent dans la largeur disponible.

## Portage EasyCrm 1.9.0

Voir `nextcloud/APPELS_MANQUES.md` : interface 0.35, appels manqués (via le webhook PBX générique,
migration 1011), session, objectifs (`GoalsController`), Ma journée, réponses WhatsApp rapides. Non
portés : fonctions liées à Yeastar 30011/30012 et au service wa-nextcloud. EasyCrm n'est pas installé
sur le VPS CSM Taksit : aucun déploiement, seulement le dépôt.

## Appels manqués, session d'appels, objectifs — Call CRM 0.36

Voir `callcrm/APPELS_MANQUES.md`. Migration 1019 (`callcrm_missed`), tâche `SyncMissedCalls`,
`MissedCalls` / `MissedController`, objectifs dans `Prefs::goals()` + `DashboardController::goals`.
Règle « répondu par une personne » : poste de commercial ou conversation ≥ `missed_min_talk` (25 s).
Déployé sur le VPS (0.36.2). Tests : `tests/callcrm-missed-ui.cjs` + contrôle réel en transaction.

## Envoi WhatsApp depuis la fiche et modèles approuvés — Call CRM 0.34.0

Détails : `callcrm/WHATSAPP_ENVOI.md`. Bouton « Envoyer un message WhatsApp » sur la fiche
(commercial de la fiche, superviseurs, admin), même sans conversation ; texte libre dans la
fenêtre de 24 h, sinon modèle approuvé Meta avec variables et aperçu ; conversation fermée :
modèle proposé. CRM `GET /api/wa/templates`, `POST /api/wa/prospect/{pid}/send`, `template`
accepté par `/api/wa/{id}/send`. Service `wa-nextcloud` : `GET /templates`, `/send` modèle,
WABA mémorisé depuis le webhook. Au 17/11/2026 le compte n'a **aucun modèle** : à créer dans
le Gestionnaire WhatsApp. Déployé sur le VPS (service redémarré, version sans maintenance).
Tests : `tests/callcrm-whatsapp-ui.cjs` + contrôle du contrôleur réel (rollback).

## Appels en cours, fiche à la prise d'appel, onglet Enregistrements — Call CRM 0.33.0

Détails : `callcrm/APPELS.md`. Le popup de rappel attend la fin d'un appel
(appel lancé depuis la fiche ouverte jusqu'au résultat, 20 min max ; saisie non
enregistrée ; notification Yeastar non terminée ; création de fiche ; autre
fenêtre). Appel entrant décroché (30011 ANSWER/ANSWERED) : fiche accessible
ouverte une fois, numéro inconnu → « Nouveau client » pré-rempli, jamais de
doublon ni de navigation pendant une saisie. `incoming` renvoie `known`.
Onglet « Enregistrements » admin/superviseur : `GET /api/yeastar/recordings/all`
(filtres, 50 par page). Aucune migration. Tests : `tests/callcrm-calls-ui.cjs`.
Constat VPS du 17/11/2026 : le P550 n'envoie que 30012 ; il faut ajouter 30011
au Webhook pour la notification et l'ouverture automatique. Déployé sur le VPS
en 0.33.0 (occ upgrade). Pas de portage dans l'édition EasyCrm.

Attention déploiement : changer `<version>` met tout Nextcloud en « mise à jour
requise » (503, Webhook compris) jusqu'à `occ upgrade` ; le lancer aussitôt.

## Message après composition — Call CRM 0.30.2

À la demande utilisateur, le succès call/dial affiche un message role=status non
bloquant, retiré après 4,5 secondes, au lieu de window.alert/OK. Le focus et les
saisies sont conservés. Les erreurs restent explicitement affichées. Linkus Web
continue de nécessiter le décroché via son bouton vert. Le test jsdom existant
vérifie l’absence d’alerte et la disparition du message. Suite complète locale
`tools/test-nextcloud.sh` réussie. Pas de migration nouvelle.


## Correctif verrou SQL Yeastar — 2026-11-10

Call CRM 0.30.1 : le journal de production montre LockedException dans
DBLockingProvider.acquireLock. La clé précédente préfixe + SHA256 dépassait les
64 caractères de file_locks.key. La ressource est désormais le SHA256 complet
du namespace et de la clé (64 caractères). Lecture du jeton en cache avant
verrou, puis double vérification sous verrou. Une vraie contention retourne un
message de nouvel essai au lieu d’un 500. Aucun verrou de fichiers n’est supprimé,
aucune table Nextcloud purgée. Régression testée avec la limite SQL de 64 caractères
et contention simulée, y compris absence de libération d’un verrou non acquis.
Suite complète `tools/test-nextcloud.sh` réussie localement.
Pas de nouvelle migration. Recette P550 réelle à refaire par l’utilisateur.


## Raccordement Yeastar complet — 2026-11-10

Call CRM 0.30.0 remplace la configuration seule par un connecteur actif : test API,
get_token chiffré/caché sous verrou, call/dial depuis les liens tel: de l’application,
Webhooks 30011 signés HMAC-SHA256, notifications entrantes et journal technique
par client. Migration additive 1016 (`callcrm_pbx_events`). Lire YEASTAR.md pour
installation, association des extensions, activation, réglages P550 et limites.
Linkus Web reste requis pour le son et le décroché. Aucun CDR/durée ni modification
des résultats commerciaux. Aucun accès de l’agent au P550/VPS, API simulée aux
tests : recette réelle requise par l’utilisateur. EasyCrm conserve son intégration.


## Certificat Yeastar temporaire — 2026-11-10

Call CRM 0.29.6 : à la demande explicite de l’utilisateur, ajout de la case
« Autoriser le certificat autosigné (temporaire) » aux réglages Yeastar.
`allow_self_signed` booléen strict, faux par défaut, conservé si omis et modifiable
uniquement par admin CRM. Aucune requête n’existe encore : le futur connecteur
HTTP devra appliquer ce choix par requête P550 seulement ; ne pas l’appliquer
aux autres services ni au navigateur. HTTPS reste obligatoire. L’UI explique
la perte de vérification d’identité et la restriction du port à l’IP du VPS.
Tests PHP et jsdom étendus, documentation YEASTAR.md synchronisée dans le paquet.
Pas de nouvelle migration, aucune intervention distante. Suite complète locale
`tools/test-nextcloud.sh` réussie, y compris les tests PHP et jsdom de l’option.

## Yeastar settings — 2026-11-09

Call CRM 0.29.5 ajoute Administration → Téléphonie · Yeastar P550 : URL HTTPS
préremplie, ID client, secret ICrypto non exposé, URL Linkus facultative et
associations commercial/extension uniques. Endpoints réservés admin CRM avec
CSRF ; alertes de saisie et bloc repliable conservés. Configuration uniquement,
sans connexion API, appel ni Webhook à ce stade. EasyCrm conserve sa téléphonie
existante. Lire [YEASTAR.md](YEASTAR.md) pour les règles de conservation/effacement
du secret, la topologie sans VPN choisie et le problème de certificat connu.
Aucune migration SQL, aucune intervention sur le VPS. Tests ajoutés au script
commun : tests/yeastar-settings.php et tests/yeastar-settings-ui.cjs.

Updated 2026-11-02 (Africa/Algiers). User-facing specifications and technical decisions are recorded here so any maintainer can continue without the chat.

## Repository and delivery

Repository: `rafikdaoud-cpu/EasyCrm`. Starting commit: `f2189af55f246b430837aa939a4a402518f889e7` (main). This work changes `callcrm/` and `nextcloud/`, not the Odoo editions, Android applications, or WhatsApp gateway.

| Edition | Folder / namespace | App version | New migrations |
|---|---|---|---|
| CSM Call CRM | callcrm / OCA\CallCrm | 0.25.1 | 1009 announcements, 1010 presence/history, 1011 kind, 1012 daily lunch policy |
| EasyCrm Nextcloud | nextcloud / OCA\EasyCrm | 1.6.1 | 1005 announcements, 1006 presence/history, 1007 kind, 1008 daily lunch policy |

Current publication branch: `main`. The original `feat/annonces-presence-statistiques` branch was merged at the user’s request; publication must be established from the actual Git push result, not inferred from a local commit. The new Statistiques response-type table counts all call outcomes (not distinct dossiers), includes configured zero-count types and observed historical types, and sorts by clickable headings. Never hard-code counts from the screenshot.

Versioned ZIPs can be generated with `tools/package-nextcloud.py OUTPUT_DIRECTORY`. Never include the checkout's local environment or credentials in archives.

## Accepted user requirements

1. Group client dossier states under **Dossiers Clients**. Open **À traiter** whenever that main tab is clicked and initially for non-commercial roles. The approved commercial landing page is now **Ma journée**. Other states are secondary controls; retain pre-existing access restrictions for Tous.
2. Separate **Annonce** tab for admin/supervisor: select one, several, or all commercial-group recipients. Message is one-way and shown as a popup while Call CRM/EasyCrm is open, or on the commercial's next visit. Persistent dismissal; no reply UI.
3. **Commerciaux** tab for admin/supervisor: current En poste / En pause / Absent states, current pause duration, work/pause durations, dossiers processed and breakdown by outcome. Clicking a commercial's name opens an individually targeted message dialog.
4. Commercial may manually enter/exit pause. A blocking dialog with a stopwatch persists across reload. Escape/outside click cannot end pause. Resume only succeeds after server confirmation. Work in the page is blocked using a modal and inert root.
5. Commercial sees only their own time and dossier indicators in **Mes statistiques**. The existing call journal/statistics remain available.
6. Both views have Jour, Semaine, Mois or inclusive manual Du/Au date filters. Current-day/week/month presets use the CRM timezone; week starts Monday. The same selected range controls time, processed count and outcome breakdown. Call-journal filters are independent and explicitly labeled as such.
7. Sort by **clicking column headings**, clicking again reverses direction. Show arrows and aria-sort. No sort dropdown. In the supervisor table each outcome has a numeric sortable column; personal outcome table has État and Nombre headings. Preserve sort through automatic refreshes.

## Domain definitions / timing

- Browser heartbeat every 30 seconds. Presence expires at last_seen + 120 seconds. Supervisor/personal counters refresh every 15 seconds when their page is visible. Pause clock updates every second.
- Presence indicates a connected CRM page, not physical attendance, mouse/keyboard activity or verified payroll hours. A user who leaves the page open must select pause. Browser throttling, sleep, network loss and session expiry can cause absence.
- The final 120-second grace window may be counted after an unobservable disconnect. Beyond it, absence is excluded. Timer stops advancing beyond confirmed last_seen + tolerance if disconnected.
- Pause preference is shared across a user's devices/tabs. Heartbeats do not overwrite it. Other tabs learn changes on their next heartbeat. After an offline gap the paused preference remains, but a new measured segment/stopwatch starts, excluding the gap.
- A processed dossier is a **distinct prospect per commercial with a recorded call outcome inside the selected interval**. Repeated calls on it count once. Outcome breakdown uses that commercial's latest outcome in the interval, ordered by created_at then id. This is not necessarily the dossier's present global state. Totals across outcomes equal processed dossiers.
- The team total sums per-commercial workloads: the same dossier worked by two people counts for each.
- The roster's presence badge is always current, even for a historical reporting period. Time tracking begins at feature installation; old work/pause history is not fabricated. Existing call history can provide older dossier counts.

## Code map

Matching files exist in each edition:

- `lib/Controller/AnnouncementController.php`: send, list own pending, dismiss own delivery. Admin/supervisor-only sending, validate commercial-group membership, deduplicate UIDs, 2,000-character message limit; no public/NoCSRFRequired write endpoints.
- `lib/Service/Announcements.php`: one delivery row per recipient; transactional all-or-nothing fan-out; pending limit 20; recipient-scoped idempotent dismissal.
- `lib/Controller/PresenceController.php`: authenticated commercial heartbeat/pause, own scoped report, admin/supervisor roster. Invalid reporting filters return HTTP 400.
- `lib/Service/Presence.php`: single per-user state + revision; transactional compare-and-swap/retry, close prior segments on pause/resume or offline gap; bounded open intervals. Report aggregates selected intervals and latest dossier outcomes.
- `lib/Service/PresenceRange.php`: strict local civil date parsing, inclusive Au -> exclusive next midnight, including DST. Default timezone is the existing CRM setting, Africa/Algiers fallback.
- `lib/Migration/Version…`: app-specific announcements table, presence current state and presence_log. All new index names differ between applications. Existing schemas/migrations are preserved.
- `appinfo/routes.php`, `info.xml`: routes and version required for Nextcloud upgrade.
- `js/app.js`: navigation, presence controls/modal, polling, personal/roster filters, outcome tables, sortable heading buttons, sender dialog and receiver popup. User text is rendered as text nodes, not HTML.
- `css/style.css`: additions only, retaining each edition's theme.

Both editions preserve the original workflows outside these additions. EasyCrm retains its conditional WhatsApp navigation (`TEL.wa === 'api'`), PBX integrations, i18n runtime and RTL rules. New EasyCrm static UI strings are passed through T where applicable; existing dictionary translations remain intact. Newly introduced phrases without dictionary entries fall back to French. Full new-string translations and linguistic review remain future work. Do not claim all new UI has been translated.

## Testing / reproducibility

Requirements: PHP 8.1+ with mbstring, PDO and pdo_sqlite; Node.js 18+; jsdom 26.1.0. No real Nextcloud installation is needed for the isolated tests.

```sh
npm install --prefix /tmp/crm-ui-tests --no-audit --no-fund jsdom@26.1.0
NODE_PATH=/tmp/crm-ui-tests/node_modules tools/test-nextcloud.sh
```

Set `PHP_BIN` if PHP is not on PATH. Keep test dependency downloads outside the checkout. Commands return nonzero on failure.

Per edition, `tests/presence.php` includes the announcements suite and currently checks 112 conditions: roles, CSRF annotations, recipient scoping, transactional failures, manual date validation, day/week/month/DST boundaries, gap clipping, distinct dossiers and last-result tie handling. SQLite is real; Nextcloud interfaces and query builder are doubles. UI tests execute real functions plus complete app startup/statistics paths in jsdom: Call CRM 25 tests, EasyCrm 26 tests (extra conditional WhatsApp navigation regression). Shared `tests/migrations.php` executes actual new migration callbacks against a schema double, verifies required fields, repeatability, preservation of pre-existing tables and unique cross-app index names.

These are **local validations, not proof of production Nextcloud compatibility**. No PHP/Nextcloud server integration, actual MySQL/MariaDB/PostgreSQL migration, real concurrent multi-process stress or live VPS deployment was performed by this agent. Before deployment, validate both apps on a staging Nextcloud with actual commercial/admin/supervisor accounts. Test pause/reload, multi-tab updates, offline/resume, custom ranges, header sorting, persistent message dismissal and sending from the roster. Verify PBX/WhatsApp and existing call stats still operate on the target installation.

## Deployment / rollback

See `docs/DEPLOY_NEXTCLOUD.md`. Never replace `callcrm` with `easycrm` or vice versa. The user reported Call CRM under `/home/csmtak11/cloud.csmtaksit.dz/custom_apps/callcrm`, Nextcloud 35.0.2. The chat explicitly showed upgrade to Call CRM 0.18.1; later ZIP installation commands were discussed but exact later installed_version was not supplied. Recheck actual installed_version and local modifications before deployment.

An SSH public key was exchanged during the chat, but the agent environment lacked the VPN/TCP route and no SSH connection was established. No credentials/private keys are in this repository. Do not assume root access. Do not add a key, bypass network controls or disable host verification based on this document. Publication to GitHub is separate from deployment to the VPS.

## Known limits and future considerations

- Pending popups require an open CRM page; there is no push service or native background notification.
- Delivery acknowledgment is dismissal, not proof the person read the message. No response or admin message history UI was requested.
- Retention/purge, exports of presence reports and arbitrary historical calendar navigation beyond Du/Au are not implemented. History tables grow; consider indexed reporting/retention under real load.
- Reporting loads call outcomes for the selected commercial group/range to choose the latest per dossier. Large historical ranges should be profiled before broad rollout. No artificial passing tests or weakened verification should be introduced to hide scaling problems.
- Pause blocks the UI, not every unrelated API action as a security policy. Authentication/permissions remain enforced at endpoints. It does not prove physical attendance.
- The pre-existing recording upload path can leave a pending row after storage failure and falsely treat a retry as duplicate. This was identified in the original review but intentionally left outside the requested feature work. It needs a separately reviewed fix/test; do not claim it is solved.
- Tests are duplicated per edition to exercise each actual app. Keep new service/controller changes aligned and run both suites; do not regenerate whole UI files and overwrite edition differences.

## Final display requirement: outcome detail on EACH commercial's row

The user rejected separating time and dossier details into two tables. **Do not restore the separate outcome table.** The current roster has seven columns: Commercial, État actuel, Pause en cours, Temps en poste, Temps de pause, Dossiers traités, and **Détail des dossiers traités**. Each commercial's last cell contains labeled counters for À rappeler (occupé), Faux numéro, Intéressé, Ne répond pas, Non éligible, Pas intéressé, Transmis sur Plateforme, and any other configured/observed outcome, including zeros. These counters come from that row's by_result, NOT the aggregate team counts. The example names showing 6 processed dossiers must show their own distribution, not the team total.

The detail header provides clickable outcome labels to preserve per-outcome sorting without extending the table far off-screen. Headings and badges wrap; the detail cell receives 45% of the table width. On mobile the table can scroll horizontally. The regression uses two commercial accounts with different counts and verifies every zero/nonzero outcome on the same row as that person's total. A visual check in the user's actual browser remains necessary.

The initial Git push required explicit confirmation of the public destination. The user subsequently confirmed publication. On 2026-11-02 the branch `feat/annonces-presence-statistiques` was successfully pushed to `https://github.com/rafikdaoud-cpu/EasyCrm`, including commits `6de8f8f`, `cbc9d6d` and `ec10991`. The final implementation is the inline per-commercial outcome detail from `ec10991`; the intermediate separate-table layout is superseded. At the user’s request, the feature branch was subsequently merged into `main` by fast-forward on 2026-11-02, preserving all feature commits. Git publication does not establish VPS deployment. See the branch history for subsequent documentation commits.

## Lunch button and UI proposals (2026-11-02)

Pause déjeuner is implemented for both editions, alongside the ordinary pause button. API `POST /presence/pause` accepts optional `kind: "pause" | "lunch"`; existing clients omitting it keep ordinary pause behavior. The server persists `pause_kind` in current state and closed intervals. New additive migrations: Call CRM 1011 / EasyCrm 1007; existing rows default to ordinary pause. Lunch is labeled explicitly in the user's blocking timer screen and supervisor roster, survives reload/heartbeat and is now reported separately from ordinary pause totals. Resume clears its kind. Do not modify earlier migrations.

The user approved the clear manager table and My day commercial dashboard. These are now implemented; the original HTML proposals are historical mockups. See `UI_THEME.md` for the current layout and lunch rules.

## Approved theme and final lunch policy (2026-11-02)

Call CRM 0.25.1 / EasyCrm 1.6.1 implement the sidebar workspace, session header, manager KPIs, and commercial My day landing page. Dossiers Clients still always routes to À traiter. Preserve per-row dossier details and all existing filters/sorts. Responsive mobile navigation uses a horizontally scrolling menu.

The user corrected lunch policy: **lunch must NOT be included in ordinary pause totals**, once per CRM civil day, no splitting or carryover. Totals now have `online`, `pause`, `lunch` keys for every period. Ordinary pause is overdue after 600 seconds; lunch is in tolerance after 3600 and overdue after 4200 seconds (strict greater-than at thresholds). `pause_alert` is computed server-side and includes text as well as red/orange styling. No automatic resume or reassignment to ordinary pause is applied.

New additive migration: Call CRM 1012 / EasyCrm 1008. `pause_started_at` preserves the original deadline across heartbeat gaps; `lunch_day` records consumption after resume. Duplicate activation of an already running meal is idempotent. A second activation after resume on the same date returns HTTP 409. The compare-and-swap transaction serializes quota updates. Existing closed lunch history is checked when an unpopulated marker could otherwise allow a duplicate after migration. Historical measurements without a known kind cannot be reliably reclassified.

`tests/browser-smoke.py` was executed with real Chromium for both editions and both roles at 1440px and 390px. It uses synthetic API fixtures, not a Nextcloud server. Desktop/mobile navigation, lack of page-level horizontal overflow, per-row outcome details, red alerts and the lunch blocking/resume behavior are checked; screenshots are generated outside the repository. This does not establish live Nextcloud/PBX/WhatsApp compatibility or actual deployment.

## Migration hotfix 0.25.1 / 1.6.1

The user's actual Nextcloud 35 upgrade rejected Call CRM migration 1012: lunch_day was NOT NULL with an empty-string default. The same defect existed in the corresponding EasyCrm 1008 migration. These failed migration definitions now add a nullable string with NULL default; service code already normalizes NULL to an unused marker. Do not use an empty default on a NOT NULL column. The shared schema double now enforces this Nextcloud rule, and the real SQLite service tests use nullable lunch_day.

This correction intentionally changes the migration that FAILED, so Nextcloud can retry it. Do not mark the migration completed, delete tables, force maintenance off while needsDbUpgrade is true, or restore/drop data to work around the failure. If lunch_day unexpectedly exists with incompatible metadata after a partial attempt, inspect the actual schema before another change; no remote SQL alteration has been attempted here. The user must replace the failed migration with its fixed definition (or install the hotfix package), rerun occ upgrade, verify needsDbUpgrade false and then disable maintenance if still enabled. Real VPS retry outcome is not yet known.


## Transfert vers Non assigné (2026-11-03)
Call CRM 0.25.2 / EasyCrm 1.6.2 : destination explicite Non assigné dans le transfert administratif et la sélection de prospects. Le marqueur API `__none` est converti en SQL NULL ; une destination vide reste refusée. Droits assign inchangés, statut et quantité conservés, refus source/destination identiques, audit lisible. Aucun déploiement VPS effectué.

Validation : `tools/test-nextcloud.sh` réussi avec PHP 8.4 (mbstring/PDO SQLite) et jsdom 26. Deux nouveaux parcours UI vérifient le refus du placeholder, le comptage, la quantité/statut, la confirmation et l’envoi explicite vers Non assigné dans chaque édition. Suites présence/annonces et migrations conservées. Pas de recette Nextcloud/VPS réelle.


## Blocs d’administration repliables (2026-11-03)
Call CRM 0.25.3 / EasyCrm 1.6.3 : chaque carte d’option possède un en-tête cliquable pour agrandir/réduire, avec commandes globales Tout réduire / Tout agrandir. Fond gris clair par bloc, champs conservés en blanc. Le repli ne supprime pas les champs ni leurs valeurs non enregistrées ; il ne les enregistre pas automatiquement. Préférence locale au navigateur, isolée par application et identifiant utilisateur, tous ouverts à la première visite. Le repli fonctionne même si le stockage local est indisponible. Les formulaires chargés de façon asynchrone (simulateur) gardent leur bloc. Aucun changement de droits ou de schéma, aucun déploiement VPS.

Validation : suite `tools/test-nextcloud.sh` réussie, dont deux nouveaux parcours jsdom couvrant repli individuel/global, conservation des saisies et événements, restauration des préférences, isolation par compte, remplacement asynchrone du contenu et fonctionnement sans stockage local. Validation locale uniquement.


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


## Relances, recherche et pièces jointes — Call CRM 0.27.0 / EasyCrm 1.8.0

Demande livrée : options 3/4/6, avec réception WhatsApp et e-mail. La boîte n’est pas encore créée ; l’utilisateur souhaite la définir dans les réglages. L’e-mail est désactivé par défaut. Voir [DOCUMENTS.md](DOCUMENTS.md) et les copies embarquées dans chaque application.

- ActivityController.search / ClientActivity.globalSearch : recherche dans nom, prénom, téléphone, e-mail, commentaire et dernière note d’appel ; résolution du nom de commercial via IUserManager pour les rôles voyant tous les dossiers. Périmètre imposé côté serveur. Accès depuis le menu Recherche et l’en-tête.
- ActivityController.neglected : sans appel depuis N jours, rappel dépassé, dernière simulation ancienne sans appel ultérieur. Seuls nouveau/intéressé/statuts callback sont retenus pour les dossiers sans suivi, afin d’exclure les dossiers clôturés. Le contrôle d’ancienneté du devis porte sur le plus récent, pas un devis ancien supersédé. Le nombre de jours reste un filtre d’écran (1–365), sans réaffectation automatique.
- Nouveau champ intégré email, facultatif et validé, utilisant la colonne déjà présente. Les anciens champs personnalisés de type e-mail restent dans extra et ne sont pas automatiquement fusionnés : renseigner le champ intégré pour le rattachement.
- Documents : stockage privé IAppData/client-documents, registre SQL documents, token aléatoire par original/PDF. Les sources et tokens restent internes. Téléchargements via DocumentController contrôlés à chaque appel suivant le client courant ; file à rattacher réservée admin/superviseur ; réglages réservés au rôle fields (admin).
- Les pièces connues sont visibles dans la fiche, ajout manuel limité à 25 Mo. Les documents sans client sont dans Pièces reçues ; recherche et rattachement manuels par la direction. Les fichiers sont dédupliqués par clé de source (e-mail boîte/UIDVALIDITY/UID/partie, WhatsApp ID de message, ajout manuel compte/client/SHA256).
- CollectDocuments (TimedJob, 300 s) collecte WhatsApp et la boîte IMAP puis traite 3 conversions par passage. Registre avec prise de bail comparée et durée 180 s pour éviter deux conversions simultanées. PDF déjà reçus gardés, JPEG convertis nativement en A4, autres images via GD, documents Office via /usr/bin/libreoffice avec profil temporaire propre et délai 90 s. Original conservé même si conversion échoue ; état/erreur affichés, bouton Réessayer. Audio/vidéo/formats hors liste restent en original. La conversion n’est ni une OCR, ni un antivirus.
- DocumentMailbox : boîte définie dans Administration, mot de passe chiffré avec ICrypto et jamais renvoyé au navigateur. IMAP SSL/STARTTLS avec validation du certificat ; connexion en lecture seule et récupération PEEK. Pas d’envoi, pas de suppression ou marquage lu. Parcours existant depuis UID 0 lors de la première activation, 10 messages par passage. UIDVALIDITY et compte/dossier contrôlés, mot de passe à ressaisir si changement de serveur/compte. Texte et structures MIME traités avec noms décodés. Un message défectueux/surdimensionné bloque le curseur et remonte une erreur : le déplacer manuellement hors du dossier surveillé après récupération de l’original, ne pas supprimer automatiquement.
- Rattachement automatique e-mail uniquement si un client unique porte l’adresse expéditeur dans email ; doublon/inconnu en file. WhatsApp suit la conversation mais exige une correspondance téléphonique non ambiguë quand le téléphone est présent. Médias sources sous WhatsApp/ du compte wa_files_user. Un chemin invalide n’est jamais lu et remonte une erreur dans les réglages. Les pièces déjà classées ne sont pas déplacées automatiquement si le contact ou la conversation change ensuite. Une pièce non classée peut être rattachée manuellement.
- La suppression d’un prospect conserve ses pièces dans la file de la direction ; la confirmation UI le précise. Pas de purge automatique ou suppression de la source mail/WhatsApp.
- Migrations additives Call CRM 1014 / EasyCrm 1010. Background job enregistré dans info.xml. Aucun changement des anciennes migrations. LibreOffice, IMAP et GD sont des dépendances de serveur, pas fournis par le ZIP ; leur disponibilité est affichée dans les réglages. L’agent n’a pas installé de paquet sur le VPS ni activé une vraie boîte mail.

Validation locale : tests/documents.php inclut client-activity.php pour chaque édition ; SQLite réel, doubles Nextcloud/fichiers, conversion JPEG réelle vérifiée par pdfinfo (A4, une page, PDF 1.4), conservation des originaux, déduplication, nom de fichier, correspondances ambiguës, réaffectation et droits de téléchargement, mot de passe non exposé, collecte WA simulée et décodage MIME. Tests client-activity étendus à recherche/commentaires/noms, relances et devis récents. tests/documents-browser.cjs exécute les deux applications dans Chromium (API fictive) pour recherche, relances, réglages, liens PJ et parcours mobile/alertes. Aucun test de connexion à une boîte réelle, aucune conversion LibreOffice réelle ou recette Nextcloud/stockage du VPS dans cet environnement. Avant déploiement, tester ces intégrations avec une boîte et des pièces fictives et vérifier le cron. Le registre de conversion peut croître ; surveillance du stockage nécessaire selon la charge. Pagination par décalage limitée à 10 000, affiner les recherches très larges.

## Call CRM 0.28.0 — lien de dépôt de documents client

Voir `callcrm/COLLECTE.md`. Service `Collect` (jeton haché, dépôts en AppData `collect-<id>`,
envoi final vers `Documents clients/…` dans les Fichiers du commercial actuel, copie dans
`callcrm_documents` source `client_link`, événement `documents` en chronologie), contrôleurs
`CollectController` (CRM, CSRF) et `CollectPublicController` (PublicPage, BruteForceProtection,
AnonRateLimit), page `templates/collect.php` + `js/collect.js`, scanner `js/docscan.js` /
`js/scanpdf.js` / `js/vendor/opencv.js` repris de l'application Coordination. Migration 1015.
Tâche de fond `CollectDocuments` : `Collect::cleanup()` expire les liens et purge leurs dépôts.
Tests : `tests/collect.php` (dans `tools/test-nextcloud.sh`) et `tests/collect-browser.py`.
Seulement dans l'édition Call CRM ; EasyCrm non porté.

## Call CRM 0.29.0 — livraison immédiate des documents client

`Collect::upload(link, prospect, owner, index, bytes)` écrit directement dans les Fichiers du
commercial (dossier `Documents clients/<client>/<date du lien>/`, nom `NN - libellé.ext`,
remplacement si le document est refait) et dans `callcrm_documents`. `submit()` ne fait plus
que vérifier les obligatoires et fermer le lien ; il livre encore les dépôts en attente
(`file_token` non vide, dossier AppData `collect-<id>`) laissés par les versions ≤ 0.28.3.
Chronologie : événement `documents` `started` au premier document, `received` à la fin.

## Call CRM 0.29.1 — logo de l'entreprise dans l'aperçu du lien client
- La page `collecte/{token}` ajoute `og:title`, `og:site_name`, `og:description`, `og:image` et `apple-touch-icon`.
- Image = logo Nextcloud « Personnaliser l'apparence » (thème) : favicon PNG/JPEG, sinon logo, sinon logo d'en-tête (les .ico et .svg sont ignorés car WhatsApp/iMessage ne les affichent pas).
- Sans logo personnalisé : pas d'image (pas d'image cassée). Test : `tests/collect-preview.php`.
- Les messageries gardent l'aperçu en cache par lien : seuls les nouveaux liens montrent le logo.

## Call CRM 0.29.2 — message au client en français et en arabe
- Le texte WhatsApp / SMS / e-mail du lien de documents est bilingue (français puis arabe), le lien seul sur la dernière ligne.

## Call CRM 0.29.3 — page client en arabe
- Textes de la page publique dans `js/collect-i18n.js` (fr, ar) ; `docscan.js` accepte `opts.text`, `opts.dir`, `opts.lang` (français par défaut, Coordination inchangée).
- Langue : `?lang=ar|fr`, sinon choix mémorisé (localStorage), sinon langue du téléphone ; bouton 🌐 en haut. Arabe = `dir="rtl"`.
- Les intitulés de documents viennent des réglages admin (pas traduits) : l'admin peut les écrire en deux langues.
- Test navigateur : `tests/collect-browser.py` (passage en arabe, scanner RTL, retour au français).

## Call CRM 0.29.4 — nouvelle icône (conseiller avec casque)
- `img/app.svg` (blanc, barre Nextcloud) et `img/app-dark.svg` (noir, menus clairs) ; même icône dans le logo de la barre latérale (`crm-brand-mark`).

## Call CRM 0.56.0 · Fiches partagées et historique Yeastar

Le partage permanent d’une fiche après décrochage est propre à Call CRM. La migration 1023 crée `callcrm_shared_clients`. La contrainte unique empêche les doublons lors des nouvelles livraisons d’un événement. L’ajout du droit et sa trace dans la chronologie sont enregistrés dans la même transaction. La fiche, la liste, la recherche et la chronologie prennent en compte ce droit pour le commercial concerné. Les notes au dossier et les différences de champs alimentent `callcrm_client_events`.

Le menu **Historique des appels** lit les détails d’appels Yeastar stockés dans `callcrm_pbx_recordings`, y compris les lignes sans audio. Le serveur fixe le filtre du commercial à l’utilisateur connecté. Les rôles administrateur et superviseur peuvent demander l’historique global. La procédure de recette et les limites des données historiques sont décrites dans [Historique des appels](../callcrm/HISTORIQUE_APPELS.md).

Validation locale sur PHP 8.4, SQLite et jsdom. La suite `tools/test-nextcloud.sh` couvre les droits dossier, les notes, la traçabilité, la répétabilité de la migration et l’envoi des filtres et du tri par l’interface. Une instance Nextcloud 32 avec SQLite a servi à vérifier l’installation, le traitement d’événements signés simulés et les requêtes d’historique. La recette sur un standard Yeastar et la base de production reste à faire.

## Call CRM 0.56.1 · Création de dossier

La version 0.56.0 initialisait l’état du formulaire de modification dans le formulaire de création, ce qui bloquait l’ouverture du nouveau dossier. L’état est maintenant initialisé dans la fiche existante. Le test de régression exécute le vrai formulaire en création manuelle et après le décroché d’un appel Yeastar entrant inconnu. Il vérifie le numéro prérempli, l’envoi de la fiche et son ouverture après enregistrement. Ce correctif JavaScript ne comporte aucune nouvelle migration.

## Call CRM 0.56.2 · Liens SMS de dépôt

Les messages SMS, les e-mails associés et les messages WhatsApp libres conservent l’URL publique rendue par Nextcloud. L’alias `/d/` généré côté navigateur dépendait d’une redirection hors du dépôt. Le test jsdom vérifie l’URL transmise au contrôleur SMS et le texte du message. Cette révision ne comporte aucune nouvelle migration.

## Call CRM 0.57.0 · Pilotage commercial et fermeture du simulateur

Le menu **Pilotage commercial** est réservé aux administrateurs et superviseurs autorisés à voir les données. L’administrateur voit toutes les équipes. Le superviseur voit les équipes explicitement attribuées dans l’administration. Les filtres par équipe et commercial sont contrôlés côté serveur. La période peut couvrir une journée, la semaine, le mois ou des dates personnalisées (92 jours maximum).

Le taux de réponse et le graphique reposent sur les détails d’appels reçus de Yeastar, regroupés par identifiant. Le graphique présente des créneaux horaires sur une journée et quotidiens sur plusieurs jours, dans le fuseau CRM. Pour une sélection d’équipe ou de commercial, seuls les appels associés à la sélection sont comptés. Un appel pris par un autre poste après transfert ne compte pas comme manqué pour le filtre actif. Les détails sans poste associé sont comptés dans la vue globale de l’administrateur.

L’indicateur d’objectif réutilise les objectifs d’appels configurés dans le CRM et compte les résultats d’appel enregistrés. La période précédente couvre le même nombre de jours civils. Le tableau **Charge par commercial** affiche les dossiers distincts traités sur la période, les entrants décrochés et les appels sortants. La connexion au CRM, le nombre de dossiers au statut Nouveau et les rappels en retard décrivent la situation actuelle.

Dans le simulateur, la confirmation de fermeture apparaît au-dessus de la fenêtre. Le bouton de fermeture et la touche Échap permettent de quitter en gardant la confirmation pour une simulation non enregistrée. La version inclut le correctif d’URL SMS de la 0.56.2. Aucune nouvelle migration n’est nécessaire pour un serveur déjà en 0.56.x.

Validation avec `tools/test-nextcloud.sh`, les tests d’interface jsdom et un test local du périmètre d’équipe et des indicateurs sur Nextcloud 32 et SQLite avec des données fictives.

## Call CRM 0.57.1 · Durée du dernier appel manqué

La liste des appels manqués affiche la durée totale du dernier appel pour chaque numéro regroupé, telle que fournie par le détail Yeastar. Elle affiche « non renseignée » quand le détail ne permet pas de déterminer la durée. Aucun changement de schéma.

## Call CRM 0.57.2 · Appels manqués et perdus

Le classement rapproche les événements de sonnerie au poste avec les détails d’appels Yeastar. Sans décroché, le seuil de 4 secondes distingue un appel manqué à rappeler d’un appel perdu. Les sonneries simultanées ne s’additionnent pas. La migration 1024 ajoute un index de recherche sur les événements. Voir les [règles de classement et leurs limites](../callcrm/APPELS_MANQUES.md#call-crm-0572--appels-manqués-et-appels-perdus).

## Call CRM 0.57.3 · Détail des compteurs de Pilotage

Les compteurs **Appels manqués**, **Appels perdus** et **Dossiers traités** ouvrent leur liste dans Pilotage. Le détail réutilise les mêmes filtres, le même périmètre et la même classification côté serveur. Il est paginé à 50 lignes. Une sonnerie de 4 secondes ou plus sans décroché correspond à un appel manqué. Les appels perdus sont séparés. Le détail des dossiers retient le dernier résultat par commercial et dossier sur la période. La fiche peut être ouverte si elle est accessible. Aucun changement de schéma depuis 0.57.2.

## Call CRM 0.57.4 · Suivi et navigation dans Pilotage

La liste des appels manqués indique le dossier accessible, le responsable et l’état du rappel quand l’appel peut être rattaché à un épisode de la liste Appels manqués. Les appels perdus indiquent un raccroché avant la sonnerie ou une sonnerie de moins de 4 secondes. Chaque barre de l’activité téléphonique ouvre le détail du créneau, par heure sur une journée et par jour sur une période plus longue. Le retour d’une fiche restaure la période, l’équipe, le commercial, la liste et sa page pendant la session. Aucun changement de schéma depuis 0.57.3.

## Call CRM 0.57.5 · Orientation de WhatsApp par poste

Un message WhatsApp entrant de type texte composé uniquement d’un numéro de poste, par exemple `1014`, affecte la conversation au commercial actif associé à ce poste dans les réglages Yeastar. La migration 1025 ajoute l’affectation propre à WhatsApp. La fiche client garde son titulaire et les droits de consultation habituels. Les messages sortants, les légendes, les numéros inconnus et les numéros intégrés à un texte ne déclenchent aucune affectation. L’orientation est inscrite dans le journal d’activité avec la référence de la conversation, le poste et les affectations avant et après.

## Call CRM 0.57.6 · Résultats des appels sortants

Pilotage sépare les appels sortants aboutis (`ANSWERED`) et les appels sortants sans réponse (`NO ANSWER` et variantes). Les compteurs suivent la période, l’équipe et le commercial sélectionnés. Le tableau affiche les mêmes indicateurs par commercial. Les appels occupés, échoués et annulés figurent uniquement dans le total des sortants. Si plusieurs détails concernent le même appel, un décroché prime sur la tentative sans réponse. Aucun changement de schéma.

## Call CRM 0.57.7 · Listes des appels entrants et sortants

Dans Pilotage, les compteurs **Appels entrants**, **Appels sortants**, **Sortants aboutis** et **Sortants sans réponse** ouvrent des listes paginées qui reprennent la période, l’équipe et le commercial. La liste des entrants inclut les appels indéterminés du périmètre sélectionné. Les appels occupés, échoués ou annulés figurent dans la liste complète des sortants. Le calcul des compteurs et des listes suit les mêmes règles côté serveur. Aucun changement de schéma.

## Call CRM 0.57.8 · Ouverture des fiches depuis les appels

Les listes d’appels entrants et sortants dans Pilotage affichent les colonnes **Dossier** et **Appelant**. Le numéro et le nom du dossier ouvrent la fiche si elle est accessible. Si le détail Yeastar ne référence aucune fiche, Call CRM cherche une correspondance unique par numéro, y compris aux formats national et international algériens. Pour un appel entrant, l’appelant est le client identifié ou son numéro. Pour un sortant, il s’agit du commercial associé au poste, lorsqu’il est connu. Aucun changement de schéma.

## Call CRM 0.57.9 · Tri des listes de Pilotage

Chaque en-tête des listes détaillées permet de trier la sélection complète avant pagination. Un deuxième clic inverse le sens du tri. Les valeurs manquantes restent en fin de liste. Le tri conserve les filtres de période, équipe, commercial et créneau, et il est restauré au retour d’une fiche. Aucun changement de schéma.

## Call CRM 0.57.10 · Statut IVR dans l’Historique des appels

Une ligne entrante Yeastar `ANSWERED` sans commercial identifié affiche **Standard / décroché commercial non confirmé**. Le libellé **Répondu**, le filtre de statut et le tri utilisent ce même statut d’historique. Le statut brut du standard reste disponible pour le diagnostic. Aucun changement de schéma.

## Call CRM 0.57.11 · Recalcul des statistiques téléphoniques

Statistiques recalcule les appels entrants de la période avec la même classification que Pilotage. Un décroché commercial est confirmé par les détails ou événements Yeastar. La sonnerie sans décroché devient un appel manqué à partir de 4 secondes au poste. Les abandons confirmés et les appels indéterminés apparaissent séparément. La liste de suivi de Statistiques ne présente que les appels manqués confirmés. Les rappels déjà enregistrés, y compris les rappels traités, sont conservés. Les événements absents ne sont pas reconstitués. Aucun changement de schéma.

## Call CRM 0.57.12 · Réglages de colonnes du Journal des appels

Le tri et la pagination remplacent le tableau du journal. Les réglages **Colonnes** et **Largeurs par défaut** de l’ancien tableau sont désormais retirés avec lui. Le nouveau tableau récupère les préférences enregistrées. Un test jsdom vérifie qu’il ne reste qu’une barre après plusieurs tris, puis qu’elle disparaît lorsque le tableau est retiré. Aucun changement de schéma.

## Call CRM 0.57.13 · Sens dans le Journal des appels

Le Journal des appels affiche **Entrant**, **Sortant** ou **Indéterminé**. Le nom du client ouvre directement sa fiche. Le serveur détermine le sens d’un nouveau résultat à partir d’un événement Yeastar correspondant au compte, à la fiche ou au numéro, et à l’identifiant d’appel fourni par l’interface. Une ancienne ligne sans rapprochement et une saisie manuelle sans référence restent indéterminées. La migration 1026 ajoute la colonne de sens.

## Call CRM 0.57.14 · Appels hors horaires

La destination Yeastar `IVR CLOSED <6201>` permet de reconnaître les appels sur le message de fermeture même en l’absence d’événement de sonnerie. Ils figurent dans les entrants et dans une liste **Appels hors horaires**. Ils ne dégradent pas le taux de réponse et n’ajoutent pas de rappel. Un décroché commercial confirmé prime. Le réglage Nextcloud `callcrm/yeastar_closed_ivr` permet de préciser un autre numéro de destination. La classification est relue sur les détails existants et ne suppose aucun horaire à partir de l’heure seule. Aucun changement de schéma.

## Call CRM 0.57.15 · Export Excel de l’Historique des appels

Le bouton **Exporter Excel** reprend la sélection et le tri appliqués dans l’Historique, sur toutes les pages. L’export exige le droit d’export et respecte le périmètre d’accès. Le téléphone est inclus uniquement avec le droit d’exporter les numéros. Au-delà de 20 000 lignes, le serveur demande une période plus courte afin de produire un fichier complet. L’opération est consignée dans le journal d’activité. La pagination de l’écran reste celle du serveur. Aucun changement de schéma.

## Call CRM 0.57.16 · Actualisation manuelle de Pilotage

Le bouton **Actualiser** demande au serveur de recalculer Pilotage à partir des données déjà reçues. Il reprend la période, l’équipe et le commercial appliqués, puis recharge la liste ouverte avec le même créneau et le même tri. Aucun changement de schéma.

## Call CRM 0.57.17 · Créneau hors horaires dans Pilotage

La carte Hors horaires compte les entrants visibles entre 16 h 31 la veille et 8 h 30 le jour même. Le jeudi à 16 h 30, la carte bascule vers le créneau du week-end, qui se termine le dimanche à 8 h 30. Ce créneau reste affiché le dimanche. Le CRM utilise son fuseau configuré. L'heure de début est incluse. Le créneau s'arrête à l'heure de réouverture. La carte et sa liste utilisent le même filtre d'équipe et de commercial, indépendamment de la période choisie dans Pilotage. La liste conserve le résultat téléphonique de chaque appel. Aucun changement de schéma.

## Call CRM 0.57.18 · Commercial ayant décroché

Dans Pilotage, la colonne triable Répondu par affiche les commerciaux dont le décroché est confirmé par un événement Yeastar ou un CDR associé à leur poste. Elle figure dans les listes des entrants, des décrochés et du créneau hors horaires. Les noms suivent le périmètre du filtre et les droits du lecteur. Aucun changement de schéma.

## Call CRM 0.57.19 · Rapprochement des appels Yeastar après création

À l’ouverture ou à l’actualisation du bloc Appels et enregistrements Yeastar, le CRM rattache les appels non rattachés correspondant au numéro principal d’une fiche unique, y compris ceux reçus dans les 24 heures avant sa création. Le POST utilise les droits de consultation du bloc et respecte les rattachements existants. Les appels plus anciens ou les numéros ambigus restent disponibles pour un rattachement manuel. Aucun changement de schéma.

## Call CRM 0.57.20 · Nom du commercial sur les enregistrements

Le bloc Appels et enregistrements Yeastar affiche le nom du commercial quand le compte associé possède un nom d’affichage. Le libellé de l’audio disponible devient « Audio enregistré dans le CRM ».

## EasyCrm Nextcloud 1.9.1 · Journal et enregistrements

Dans Statistiques, le Journal des appels affiche un sens triable. Le webhook PBX renseigne le sens quand il reçoit une valeur reconnue. Les lignes anciennes et les saisies manuelles sans événement restent indéterminées. Les compteurs entrants et sortants ouvrent le même journal avec le filtre correspondant. Le bouton client ouvre la fiche. L’export Excel reprend les filtres et le tri jusqu’à 20 000 lignes, exige le droit d’export et masque les colonnes téléphone et note sans droit d’exporter les numéros. Il est journalisé.

L’ouverture d’une fiche rapproche les enregistrements mobiles non rattachés à partir du numéro principal, jusqu’à 24 heures avant la création. Le numéro doit correspondre à une seule fiche. Un commercial ne rapproche que ses propres fichiers. Le bloc utilise le nom d’affichage et le libellé « Audio enregistré dans le CRM ».

Les compteurs EasyCrm couvrent les lignes du journal, dont les appels PBX associés à une fiche. Le webhook multi-PBX existant ne conserve ni les étapes détaillées d’IVR ni les offres de sonnerie. Le Pilotage Yeastar, la distinction manqué/perdu à 4 secondes, les réglages CSM d’ouverture, la récupération d’audios depuis le P-Series et l’orientation WhatsApp par poste propre à Call CRM demandent une intégration distincte dans EasyCrm. Son connecteur, ses rôles et ses règles pays sont conservés. La migration additive 1012 ajoute `easycrm_calls.call_direction`.

## Call CRM 0.57.21 · Parcours WhatsApp bilingue

Le service WhatsApp peut proposer Français ou العربية, puis Moto, Électroménager et un relais commercial. Il demande le modèle et la wilaya et laisse les réponses dans la conversation Call CRM. Un message de prix ou une question détectée au stade du modèle déclenche le relais. Le bot ne dispose pas d’un catalogue tarifaire. Un poste reconnu par Call CRM conserve la priorité. Une réponse envoyée depuis le CRM ou depuis l’application WhatsApp Business en mode coexistence met fin au parcours pour ce contact. Le service utilise son SQLite existant pour conserver l’étape. La fonction est désactivée par défaut. Après le déploiement conjoint de Call CRM et du service WhatsApp, ajouter `CHATBOT_ENABLED=1` dans le fichier d’environnement de ce service, puis le redémarrer. Tester avec un numéro client distinct. Aucune migration Nextcloud.

## Call CRM 0.57.22 · Réglages et sources du chatbot WhatsApp

Dans Administration, ouvrir le bloc WhatsApp · Chatbot avec un compte admin. Modifier les textes français et arabes ou télécharger le modèle Excel. Remplir l’onglet Catalogue et/ou FAQ, sélectionner le fichier, vérifier l’aperçu et publier. Un onglet absent conserve la version publiée. Un onglet présent avec seulement ses en-têtes efface ses entrées. Les alias de produit sont séparés par `|`. La date suit le format AAAA-MM-JJ et le prix est en dinars algériens. Les textes de boutons acceptent 20 caractères maximum, le fichier 1 Mo et les données publiées 60 Ko.

Après le choix de la langue, la FAQ répond à une question renseignée dans le fichier en ignorant la casse, la ponctuation et les accents. Le catalogue répond aux demandes de prix avec un modèle ou alias unique et un prix renseigné. Une question ambiguë ou sans prix suit le parcours de précision ou est transmise au commercial. Publier les modifications depuis Administration suffit ensuite. Déployer Call CRM et wa-nextcloud du même commit et conserver `CHATBOT_ENABLED=1` pour activer les réponses. Aucun changement de schéma Nextcloud.

## Call CRM 0.57.23 · Meubles et durée du paiement

Le menu WhatsApp de choix du produit est une liste en français ou en arabe avec Moto, Électroménager, Meubles / Aménagement et Un commercial. Les anciens réglages conservent leurs textes et reçoivent le libellé par défaut de la nouvelle catégorie. Le libellé est éditable dans Administration → WhatsApp · Chatbot.

Le bot répond aux formulations usuelles sur la durée du paiement en plusieurs fois par « de 12 à 60 mois ». Si cette question ouvre la conversation, le bot répond dans la langue du message et propose le menu de produits. En cours de qualification, il conserve l’étape. Après relais, le commercial garde la main. Déployer Call CRM et wa-nextcloud ensemble. Aucun changement de schéma Nextcloud.

## wa-nextcloud · Livraison, dossier et FAQ dans WhatsApp

Le chatbot indique la livraison gratuite dans toutes les wilayas. Une demande de dossier déclenche une question bilingue sur la situation professionnelle, puis un relais au commercial. Une demande de FAQ déclenche une invitation à poser la question dans WhatsApp. Le bot utilise les réponses FAQ publiées dans Call CRM et transmet au commercial les questions sans réponse utilisable. Aucun lien vers l’e-shop n’est envoyé dans ces parcours. Seul le service WhatsApp doit être mis à jour pour les installations Call CRM 0.57.23.

Le chatbot fournit aussi le lien vers `https://csmtaksit.dz` quand le client demande le site officiel, en français ou en arabe.

Le dossier est détaillé dans WhatsApp en français et en arabe. Le bot fournit les pièces communes et les justificatifs propres aux salariés, retraités, militaires et militaires retraités. Les autres situations passent au commercial. Une demande d’éligibilité affiche les critères d’âge, de domiciliation du revenu, de salaire minimum (20 000 DA), de durée et de plafond des mensualités communiqués par CSM Taksit. Le bot ne prend aucune décision d’acceptation.

La FAQ intégrée répond en français et en arabe sur l’absence d’apport et de frais, les montants finançables (50 000 à 4 000 000 DA), les mensualités, Al Baraka Bank Algérie, la simulation, le paiement comptant en showroom, le suivi depuis l’espace client et le centre d’appel. Le salaire minimum reste de 20 000 DA. En cas de question sur l’envoi de pièces, le bot précise le document concerné puis passe la main au commercial. Aucun lien vers le site n’est ajouté à ces réponses.

Le contrôle de déploiement sur cPanel utilise `python3`, qui peut être plus ancien que le Python du service WhatsApp. Le calcul des alias du catalogue utilise une syntaxe comprise par Python 3.6 pour que ce contrôle réussisse. Le service continue d’utiliser son environnement virtuel. Le diagnostic compare la syntaxe des commits 98d1827, 8a617bf et 010c1fa et valide le fichier complet corrigé.

## Call CRM 0.57.24 · Modification des réponses intégrées

Dans Administration → WhatsApp · Chatbot, ouvrir Réponses intégrées du chatbot, modifier les textes français et arabes puis Publier. La section contient la FAQ de financement, la livraison, les conditions d’éligibilité, les pièces pour les quatre profils et les messages de suivi. La FAQ Excel conserve ses entrées personnalisées. Les anciens réglages sont conservés et les réponses intégrées sont préremplies. Déployer Call CRM et wa-nextcloud ensemble pour appliquer les textes publiés au prochain message. Aucun changement de schéma.

### wa-nextcloud · FAQ en attente d’un conseiller

Une annonce de relais place la conversation en attente. Le chatbot continue de traiter les questions reconnues et ne répète pas le message de relais pour les autres. Une réponse humaine ou l’orientation par poste conserve la priorité et arrête le chatbot. Les annonces automatiques des anciennes versions se distinguent par la langue enregistrée et sont prises en charge sans réinitialiser les conversations.

## Call CRM 0.57.25 · Arrêt du chatbot à la reprise humaine

Lors d’un message entrant, le service vérifie aussi la présence d’une réponse humaine récente dans l’historique de la conversation CRM. Ceci couvre une reprise déjà enregistrée même si l’état local du bot n’a pas été arrêté pour le même identifiant. Les messages du bot et les accusés automatiques ne comptent pas comme des réponses humaines. Après la reprise, l’accusé automatique de réception des pièces est également suspendu pour cette conversation lorsque le chatbot est activé. Déployer Call CRM et le service WhatsApp ensemble. Aucun changement de schéma.

## Call CRM 0.57.26 · Libellé français du choix conseiller

La liste de produits WhatsApp et l’administration du chatbot affichent « Parler à un conseiller » comme libellé français par défaut. Le réglage précédemment enregistré avec « Un commercial » est actualisé. Les autres personnalisations et le libellé arabe sont conservés. Déployer Call CRM et wa-nextcloud pour synchroniser l’écran et le menu WhatsApp.

## Call CRM 0.57.27 · Création automatique des fiches WhatsApp

Un message entrant d’un numéro algérien valide crée une fiche Nouveau de source WhatsApp si aucune fiche ne porte ce numéro. La fiche est rattachée à la conversation et figure dans les dossiers non affectés. L’affectation manuelle d’une ancienne conversation est reprise sur la fiche nouvellement créée. Un numéro connu réutilise sa fiche et les numéros présents sur plusieurs fiches restent en file d’attente pour vérification. Une conversation sans numéro exploitable reste dans WhatsApp. La création et le rattachement accompagnent l’enregistrement du message dans une transaction. Le routage d’une conversation par poste reste disponible. Aucun changement de schéma ni de service WhatsApp.

## Call CRM 0.57.28 · Fiches WhatsApp avec numéro international

Un numéro WhatsApp international non algérien crée une fiche Nouveau de source WhatsApp avec le numéro au format international dans le champ personnalisé de type WhatsApp. Le téléphone principal peut rester vide lors des modifications de cette fiche, tant que le numéro WhatsApp international reste renseigné. Les correspondances utilisent le téléphone algérien et le champ WhatsApp, y compris pour réutiliser une fiche existante. Plusieurs correspondances laissent la conversation en attente. Le champ WhatsApp doit être configuré dans l’administration pour créer une fiche internationale. Aucun changement de schéma ou du service WhatsApp.

## Call CRM 0.57.29 · Listing CSM des mensualités

Administration → WhatsApp · Chatbot accepte le fichier Excel d’origine avec l’onglet « Listing Prix & Stock CSM » et ses dix colonnes. Le modèle téléchargeable reprend ce format pour les prochains imports. Importer le classeur, vérifier le nombre de lignes, puis publier. Le listing remplace le listing précédent et reste dans la configuration de l’instance. Le catalogue simple et la FAQ restent disponibles. Le classeur fourni contient 667 lignes, avec des mensualités indicatives sur 12, 24, 36, 48 et 60 mois.

Sur une demande de prix avec une référence identifiable, le bot donne par défaut la mensualité indicative sur 60 mois. Il utilise la durée demandée quand elle figure dans le listing. Une mensualité absente reste indisponible. Les doublons au montant identique donnent une seule réponse. Les références ou montants contradictoires demandent une précision. Le bot ne calcule aucun prix comptant à partir des mensualités. Déployer les deux composants du même commit. Le classeur tarifaire est importé dans Call CRM et reste hors de GitHub.

Chaque mensualité du listing est suivie d’un message bilingue signalant qu’elle peut varier légèrement. L’équipe recontactera le client. Le message indique aussi le numéro 0553 553 553 et les horaires du dimanche au jeudi, de 8 h 30 à 16 h 30.

## Call CRM 0.57.30 · Journal complet du standard, abandons au menu, appels rappelés

Constat sur le 24/11/2026 (284 entrants) : les détails envoyés par le webhook Yeastar sont incomplets (étapes de file et de poste manquantes, aucune durée de sonnerie). Pilotage laissait 71 appels en « Indéterminé », classait en « Perdu » des appels ayant sonné plus d’une minute dans la file et comptait 53 décrochés au lieu de 56.

La tâche `SyncYeastarCdr` (toutes les 2 minutes) relit le journal du standard par l’API `cdr/search` et l’enregistre dans `callcrm_pbx_cdr` (migration 1027, une ligne par étape, clé unique par étape). Au premier passage, elle rattrape les 92 derniers jours, quatre jours par passage. Elle ne fait rien tant que Yeastar est désactivé. Une erreur de lecture est notée dans `callcrm/yeastar_cdr_error`. Les dates envoyées au standard suivent son format système (jj/mm/aaaa) dans le fuseau du CRM.

Pilotage, Statistiques et Appels manqués classent un entrant d’abord avec ces étapes (`YeastarCdr::classify`), puis avec les événements de sonnerie si le journal ne contient pas l’appel :
- Décroché : une étape de poste répondue avec du temps de conversation, y compris via une file. Le commercial est retrouvé par l’association poste → compte des réglages Yeastar.
- Hors horaires : l’appel passe par le message de fermeture (`callcrm/yeastar_closed_ivr`, 6201 par défaut). Entre 16 h 30 et 8 h 30, le standard y envoie les appels ; ils ne comptent ni comme manqués ni comme abandons.
- Abandon au menu d’accueil : raccroché dans le message d’accueil (ou l’accueil personnalisé d’un commercial) sans avoir atteint de file ni de poste. Nouveau compteur et nouvelle liste ; il n’entre pas dans le taux de réponse et n’ouvre pas de rappel.
- Manqué : la file ou un poste a sonné 4 s ou plus sans réponse (durée de sonnerie fournie par le journal). Perdu : moins de 4 s.

Rappelés : un appel manqué ou perdu est rappelé si un appel sortant vers le même numéro suit l’appel, même après la période affichée. Pilotage affiche « Manqués rappelés » et « Perdus rappelés » (nombre sur total, avec la liste) et la colonne « Rappelé le » dans les listes des manqués et des perdus.

Tests : `tests/yeastar-cdr.php` rejoue des appels réels du 24/11 (accueil seul, fermeture, file 3 s et 68 s, commercial puis file, décroché via la file, poste sans compte, messagerie). Validation en ligne : recalcul du 24/11 comparé au journal du standard.

## Call CRM 0.58.0 · Écran du plateau (TV)

Page en lecture seule pour une télévision du plateau commercial : `/apps/callcrm/ecran/{jeton}` (gabarit `wall`, `js/wall.js`, `css/wall.css`), données `GET /api/public/ecran/{jeton}` actualisées chaque minute. Contenu du jour : entrants (hors horaires et abandons au menu à part), taux de réponse (décrochés / décrochés + manqués + perdus), manqués et perdus avec le nombre déjà rappelés, sortants et aboutis, top 3 des commerciaux (dossiers traités, puis décrochés et sortants aboutis), activité par heure de 7 h à 18 h, commerciaux connectés ou en pause, appels manqués à rappeler et rappels clients en retard.

Le lien ne demande pas de compte. Le jeton (40 caractères alphanumériques) n’est conservé que sous forme d’empreinte SHA-256 dans `callcrm/wall_token_hash`. Administration → Écran du plateau (TV) crée un nouveau lien (l’ancien cesse de fonctionner) ou le désactive ; droit « Configurer le CRM ». Jeton inconnu : 404 et ralentissement anti-force brute de Nextcloud ; 60 requêtes par 10 minutes et par adresse. La page n’expose aucune donnée client : uniquement des compteurs et les noms des commerciaux.

Tests : `tests/callcrm-wall-ui.cjs` (rendu des chiffres, calcul du taux, classement, heures de nuit masquées, lien invalide).

## Call CRM 0.58.6 — menu du standard par équipe (25/11/2026)
- `Service/YeastarTeams` + tâche `SyncYeastarTeams` (5 min). Réglage JSON `callcrm/yeastar_team_queues` (pas d'écran) :
  groupe AD → équipe CRM locale (`crm_equipe_*`, alignée sur l'AD ; AD vide ignoré) → file Yeastar `CSM_<EQUIPE>` (copie de la file modèle,
  postes des membres sans admin/superviseur, n° 6402–6449) → touche du SVI d'accueil 6200. Sans réponse / touche invalide : file de secours après `prompt_repeat`.
- Le SVI n'est touché que si `prompt` est renseigné (messages déposés à la main : l'API n'a pas de route pour les messages personnalisés).
- `YeastarRouting` : les SVI CRM_<poste> ne reprennent que le 1er message (accueil), répété une fois.
- Écrans du plateau (0.58.1–0.58.5) : compteurs limités au jour, pauses comptées même poste fermé, écran plein cadre.

## Call CRM 0.58.34 · Rapport qualité et commentaires internes

L’onglet Qualité sépare le commentaire destiné au commercial et le commentaire interne. La migration 1030 ajoute une colonne nullable. Les commentaires antérieurs restent dans le champ destiné au commercial. Une réévaluation sans droit sur le commentaire interne conserve le texte déjà saisi.

Administration → Droits propose quatre autorisations distinctes par profil. « Lire ses évaluations qualité » donne accès uniquement aux siennes. « Consulter les évaluations qualité » donne accès au rapport et, pour un évaluateur, au détail des évaluations existantes. « Lire les commentaires internes qualité » autorise l’accès au texte interne dans le périmètre et sa modification aux évaluateurs. « Exporter les évaluations qualité » exige également le droit de consultation. Les nouveaux droits de consultation, de commentaire interne et d’export sont accordés par défaut aux administrateurs, superviseurs et profils Qualiticien. Les commerciaux lisent leurs évaluations par défaut. Le serveur filtre les commentaires internes dans le détail et l’export. Les notifications d’évaluation ne contiennent plus la note.

Le rapport conserve les indicateurs existants et ajoute les filtres par date d’évaluation, équipe actuelle du commercial, commercial et qualiticien. Le détail est triable et paginé par 50. L’export Excel reprend la sélection et le tri sur toutes les pages, avec synthèse, critères et évaluations. Les extractions sont journalisées. Une sélection de plus de 10 000 évaluations doit être réduite.

Recette locale Nextcloud 32 et SQLite : migration, conservation de la note interne à la réévaluation, droit de lecture personnelle, filtrage par périmètre, tri, pagination et export complet avec et sans commentaire interne. Deux tests d’interface concernant le formulaire de création après appel entrant échouent aussi sur la version de référence 0.58.33.

### Correction de la suite Nextcloud

Les six échecs hérités de 0.58.33 provenaient des tests autonomes. Les scénarios de décroché utilisent désormais un double du guide d’appel. Les tests SMS chargent le service AutoSms. Les tests de documents et de collecte chargent l’antivirus et simulent uniquement le socket de ClamAV. Les tests de documents Call CRM attendent le refus des formats non autorisés. Les scénarios EasyCrm gardent leurs attentes propres. Aucun fichier d’application n’est modifié et aucun déploiement n’est nécessaire pour cette correction.

## Call CRM 0.58.35 · Notes détaillées dans l’export qualité

L’export Excel ajoute un onglet « Notes détaillées » avec une ligne par critère de chaque évaluation filtrée. La grille enregistrée lors de l’évaluation fournit les points obtenus, le maximum et le résultat des critères éliminatoires. L’identifiant commun aux onglets « Évaluations » et « Notes détaillées » relie les lignes. Le tri, le périmètre et les droits de l’export s’appliquent à l’ensemble du classeur. Aucun changement de schéma.

## Call CRM 0.58.36 · Filtre de statut des rappels

Dossiers clients → À rappeler permet de sélectionner un statut configuré pour les rappels. La sélection filtre la liste, sa pagination et les SMS groupés. À relancer propose aussi de filtrer par statut actuel du dossier, y compris les dossiers intéressés sans appel récent. Le filtre respecte le périmètre et le type de relance. Il ne crée pas de date de rappel. Aucun changement de schéma.

## Call CRM 0.58.37 · Vocaux WhatsApp

Dans une conversation WhatsApp où la réponse libre est autorisée, le bouton Micro permet d’enregistrer jusqu’à deux minutes, de réécouter, d’annuler ou d’envoyer un vocal. Le microphone est arrêté à la fermeture de la conversation. Call CRM applique les droits de réponse, la fenêtre WhatsApp de 24 h, la limite de 16 Mio et l’analyse ClamAV. Les pièces jointes PDF et photo gardent leurs règles. Le service convertit Ogg, WebM ou MP4 en Ogg/Opus avec FFmpeg et transmet un message vocal à Meta. Il copie le vocal dans la conversation pour la réécoute. Si le message a été envoyé et que la copie échoue, la conversation indique malgré tout l’envoi. Déployer Call CRM et wa-nextcloud ensemble. Aucun changement de schéma Nextcloud.

## Call CRM 0.58.38 · Produits et import des mensualités

Les commerciaux, superviseurs et administrateurs accèdent à Produits depuis le menu et depuis une fiche client. Recherche par produit, marque ou référence et filtre par famille. Le tableau et son API présentent uniquement les mensualités indicatives à 12, 24, 36, 48 et 60 mois, avec les identifiants des produits. Les prix d’achat, de vente et les marges ne sont ni importés ni exposés.

Administration → Produits · Importer les mensualités accepte le classeur CSM complet avec ses feuilles Produits et Motos, ou le modèle des mensualités. Après l’aperçu, l’administrateur publie le listing. Cela remplace le listing Produits et celui utilisé par le chatbot, en conservant les autres réglages. L’import regroupe les motos par désignation de modèle en ignorant le préfixe « Motocycle modèle » et la casse. Il conserve les variantes distinctes. Des mensualités contradictoires pour un même modèle bloquent la publication. Le listing fourni donne 809 lignes après préparation, dont 19 modèles et variantes de motos. Le classeur est importé dans l’instance et ne fait pas partie du dépôt Git.

Le contrôle de publication accepte la réponse intégrée Prix qui renvoie au site officiel. Tests sur le classeur source, le fichier assaini et une instance Nextcloud locale. Aucune migration et aucun changement de wa-nextcloud.

La fiche client comporte une recherche de produits et un bouton d’ajout. L’ajout conserve une copie des mensualités affichées, avec auteur et date, dans la chronologie. Le serveur vérifie le produit dans le listing publié et les droits sur la fiche. Un produit ajoutable à un dossier est enregistré une seule fois pour les mêmes mensualités. Les montants d’une fiche restent consultables après remplacement du listing.

Les boutons WhatsApp de la fiche et les autres raccourcis de contact ouvrent la conversation dans Call CRM. Si aucune conversation n’existe, Call CRM ouvre le formulaire d’envoi en utilisant le numéro d’entreprise et les modèles approuvés. Les raccourcis vers WhatsApp personnel ont été retirés de ces parcours.

## Call CRM 0.58.39 · Marque et famille des produits

Le tableau des produits déjà ajoutés à une fiche et l’aperçu d’import Excel affichent les colonnes Marque et Famille comme le catalogue et la recherche de la fiche. La chronologie affiche aussi ces informations quand la copie enregistrée les contient. La barre de recherche mentionne la marque.

L’import lit les colonnes Marque et Famille même dans la feuille Motos si le classeur les fournit. Sans famille, les motos gardent la famille Motos. Le classeur source actuel ne donne aucune colonne Marque pour les motos, leurs marques restent donc vides. Le modèle Excel des mensualités contient déjà les deux colonnes. Aucun changement de schéma ni du service wa-nextcloud.

## Call CRM 0.58.40 · Publication par produit

Administration → Produits · Publication et import → Gérer les produits propose une case Publié par ligne. Seuls les administrateurs peuvent lire cette vue et modifier la publication. Le serveur applique chaque modification immédiatement et la consigne dans l’audit. Les produits existants et les nouvelles références sont publiés par défaut.

Un produit masqué disparaît du catalogue, de la recherche dans la fiche et du listing de mensualités transmis au chatbot. Les ajouts antérieurs restent dans l’historique du dossier. Le réglage est conservé après un import si la référence et la désignation restent les mêmes, même si les mensualités changent. Le catalogue WhatsApp historique, configuré séparément, conserve ses propres entrées.

Suite Nextcloud, contrôle des droits et du réimport sur Nextcloud local, et scénario de la case à cocher vérifiés. Aucune migration ni mise à jour de wa-nextcloud.

## Call CRM 0.58.41 / EasyCrm 1.9.2 · Compléter le produit demandé à l’import

Pour un numéro déjà présent, l’import Excel ou CSV complète le champ produit demandé si la fiche est dans le périmètre de l’utilisateur, le champ est vide et la valeur du fichier est reconnue par les règles de l’édition. L’affectation, le statut et les autres champs sont conservés. Les doublons internes à Excel peuvent compléter le produit vide de la première ligne retenue sans remplacer ses autres valeurs.

Le bilan d’import compte les fiches complétées parmi les doublons. Call CRM consigne la modification dans la chronologie du dossier. EasyCrm consigne chaque modification dans le journal d’audit. L’écriture conditionnelle protège les valeurs renseignées pendant l’import. Aucune migration ni mise à jour du connecteur WhatsApp.

## Call CRM 0.58.42 / EasyCrm 1.9.3 · Chronologie repliée

La Chronologie du client est repliée à chaque ouverture de la fiche. Son en-tête permet de développer ou de réduire le bloc. Les événements sont chargés à l’ouverture du bloc.

Dans Call CRM, le Journal technique Yeastar est retiré de la fiche. Les événements techniques restent enregistrés et les audios restent accessibles avec les droits existants. Aucune migration ni mise à jour de wa-nextcloud.

## Call CRM 0.58.43 · Fiche client à onglets

La fiche validée en maquette est intégrée dans Call CRM. Le bandeau fixe affiche le statut, le rappel, les coordonnées et les actions Appeler, SMS, WhatsApp et Simulateur selon les droits et la configuration. Le formulaire repose sur les champs personnalisés existants, s’ouvre à l’appel et conserve la saisie lors du changement d’onglet.

Suivi est ouvert par défaut. Il présente le dernier appel classé, la dernière note, le prochain rendez-vous, un accès rapide au dernier audio disponible et la liste des enregistrements. Les boutons de classement utilisent les statuts configurés et les règles de saisie existantes. L’utilisateur peut enregistrer sur la fiche ou passer au client suivant. Le raccourci de rappel utilise un statut configuré avec rappel. La chronologie reste repliée par défaut.

Produits affiche les produits du dossier et ouvre la recherche des mensualités à la demande. Documents regroupe les pièces jointes et les demandes de dépôt. Le suivi d’un lien indique les pièces reçues, manquantes ou facultatives avec les contrôles d’accès existants. Le formulaire de création du lien utilise toujours les réglages d’administration.

La suite Nextcloud couvre la navigation de la fiche, la saisie pendant l’appel, le classement et l’accès aux lecteurs ainsi que le statut des documents demandés. Cette présentation est spécifique à Call CRM. Aucune migration ni mise à jour de wa-nextcloud.

## Call CRM 0.58.44 · Largeur de l’onglet Produits

Dans la fiche client, l’onglet Produits occupe toute la largeur disponible. Le panneau Informations client réapparaît au retour au suivi sans perdre la saisie en cours. Les tableaux restent dans leur colonne et défilent horizontalement si nécessaire, avec un accès au clavier. Aucune migration ni mise à jour de wa-nextcloud.

## Call CRM 0.58.45 · Filtres dans Dossiers clients → Tous

Tous réunit la recherche, le statut, l’attribution, les commerciaux et groupes, les produits, les sources, le contenu et les dates d’inscription et de traitement. Cet onglet ajoute Wilayas, Types d’emploi et Rappels programmés seulement. Les dates sont ouvertes par défaut et le bouton Réinitialiser les filtres efface les critères en un clic. Les filtres se combinent côté serveur et s’appliquent au comptage, à la pagination et à l’envoi SMS ciblé. Les droits et le périmètre d’équipe restent appliqués. Aucune migration ni mise à jour de wa-nextcloud.

## Call CRM 0.58.46 · Aperçu et ZIP des pièces jointes

Dans Documents → Pièces jointes du client, Aperçu ouvre un PDF ou une image JPEG, PNG, GIF ou WebP dans un onglet navigateur. Quand l’original ne peut pas s’afficher et qu’un PDF converti existe, le bouton ouvre ce PDF. Le même bouton est disponible dans Pièces reçues pour les profils autorisés.

Télécharger toutes les pièces (ZIP) regroupe les originaux disponibles de la fiche, y compris après la première page. Chaque nom est préfixé par l’identifiant de la pièce pour éviter les collisions. Les médias encore en attente de récupération sont inclus quand leur original devient disponible. L’archive est préparée dans le répertoire temporaire, diffusée en flux et requiert l’extension PHP ZIP. Les droits de consultation de la fiche s’appliquent aux deux actions. Aucune migration ni mise à jour de wa-nextcloud.

## Call CRM 0.58.47 · Informations client en bandeau horizontal

La fiche place les informations et la réattribution du commercial sous le bandeau d’actions et au-dessus des onglets. Modifier et l’ouverture pendant l’appel utilisent le formulaire existant dans cette zone. La saisie reste disponible lors du changement d’onglet. Le formulaire et le résumé passent sur deux colonnes sur mobile.

Produits et Documents utilisent toute la largeur. Sur ordinateur, Suivi organise la note et le classement à gauche, puis les rendez-vous, les enregistrements et la chronologie à droite. Sur écran étroit, ces blocs se superposent verticalement. Aucune migration ni mise à jour de wa-nextcloud.

## Call CRM 0.58.48 · Fond gris des informations client

Le bandeau horizontal Informations client a un fond gris clair en thème clair et gris anthracite en thème sombre. La couleur s’applique aussi pendant l’édition.

## Call CRM 0.58.49 · Édition directe de la fiche client

Les utilisateurs qui disposent du droit de modifier la fiche voient les champs éditables dès l’ouverture. Le bouton Enregistrer les informations est dans l’en-tête du bandeau. Sur écran large, les dix premiers champs visibles hors commentaire occupent deux lignes, puis le commentaire prend la troisième ligne en pleine largeur. Les champs supplémentaires restent éditables en dessous. Sur écran étroit, la grille utilise moins de colonnes. L’ordre des champs configurés demeure à l’intérieur de chaque groupe. La protection des modifications non enregistrées et la vue pour les comptes en consultation sont conservées.

## Call CRM 0.58.50 · Réduire le bandeau Informations client

Le formulaire reste ouvert à l’arrivée sur une fiche. Réduire replie les champs et Développer les réaffiche sans réinitialiser la saisie. Le bouton d’enregistrement et son retour restent accessibles. Appeler développe le bandeau si l’utilisateur peut modifier la fiche. La vue en consultation se replie aussi.

## Call CRM 0.58.51 · Recherche client dans le menu gauche

La commande Recherche client se trouve sous le titre Call CRM et place le curseur dans la recherche globale. Ctrl+K et Cmd+K continuent d’ouvrir cette recherche. Le panneau principal remonte sous le menu supérieur Nextcloud. Les commerciaux gardent une barre compacte pour les commandes de présence et l’objectif quotidien. Aucune migration ni mise à jour de wa-nextcloud.

## Call CRM 0.58.52 · Filtres dans tous les onglets Dossiers clients

Tous les onglets donnent accès à la recherche, aux wilayas, aux types d’emploi, aux produits, aux sources, au contenu et aux périodes d’inscription, de traitement et de rappel. Les filtres d’attribution, d’équipe et de commercial suivent les droits du compte. Le bouton Réinitialiser les filtres est disponible partout.

Les nouveaux critères distinguent les rappels en retard, à venir, programmés ou absents, les dossiers avec ou sans appel traité et les dossiers avec un produit renseigné ou manquant. À rappeler propose seulement des échéances compatibles avec cet onglet. Les onglets de statut combinent leur statut avec les critères sélectionnés. La recherche peut interroger les notes et commentaires pour les profils dont les données ne sont pas masquées. Les critères sont utilisés par la liste, le comptage, la pagination et la sélection d’un SMS groupé. Aucune migration ni mise à jour de wa-nextcloud.

## Call CRM 0.58.53 · Export Excel des dossiers clients

Chaque onglet Dossiers clients propose Exporter Excel aux comptes qui possèdent les droits de consultation et d’export. Le classeur reprend le statut de l’onglet, les filtres et le tri sur toutes les pages. Le serveur applique le périmètre de la liste, y compris les dossiers partagés du commercial. La colonne Téléphone et le commentaire libre sont réservés aux comptes autorisés à exporter les numéros et sans masquage. Les dates suivent le fuseau configuré dans le CRM.

L’export est consigné dans l’audit. Au-delà de 20 000 résultats dans un export, il faut affiner les filtres. L’extension PHP ZIP est nécessaire. Aucune migration ni mise à jour de wa-nextcloud.

## Call CRM 0.58.54 · Archivage des dossiers clients

Administrateurs et superviseurs peuvent archiver ou réactiver un dossier depuis sa fiche ou plusieurs dossiers par les cases de sélection. L’onglet Archivés permet de retrouver les dossiers, de les filtrer et de les exporter. L’API applique les droits et le périmètre d’équipe, valide chaque identifiant et ignore les dossiers déjà dans l’état demandé. La sélection groupée accepte jusqu’à 2 000 fiches.

L’archivage retire les fiches des listes actives, de la recherche globale, de l’agenda, des rappels et de la répartition automatique. Il conserve leur statut, leur affectation, les rendez-vous, les documents et l’historique. La réactivation remet la fiche dans ses listes habituelles. Les accès historiques gardent leurs droits existants. Chaque opération apparaît dans la chronologie et le journal d’audit consigne la taille du lot.

La migration additive 1031 ajoute archived_at. Déployer via crm-deploy afin d’exécuter occ upgrade. Aucune mise à jour du service wa-nextcloud.

## Call CRM 0.58.55 · Dossier client lié à une évaluation Qualité

Dans les appels à évaluer, la notation et le rapport Qualité, le numéro du dossier donne accès à sa fiche de consultation. L’aperçu affiche les informations utiles à l’évaluation. L’API vérifie le lien avec l’enregistrement, les droits Qualité et le périmètre d’équipe du dossier et de l’appel. Le téléphone suit le réglage de masquage. Aucun nouveau droit de modification ni d’accès général aux dossiers n’est accordé.

L’export Excel ajoute N° dossier, Client, Wilaya et Produit demandé dans Évaluations et Notes détaillées. Ces colonnes sont vides lorsque le dossier n’est pas rattaché ou n’est pas accessible. Aucun changement de schéma ni de wa-nextcloud.

## Call CRM 0.58.56 · Raccourcis entre fiche client et notation Qualité

La fenêtre d’évaluation affiche Ouvrir la fiche client. La fiche complète s’ouvre dans un nouvel onglet lorsque les droits existants le permettent, ce qui conserve la saisie de l’évaluation. Le compte Qualité qui dispose seulement du droit de consulter le dossier lié voit son aperçu en lecture seule dans la fenêtre.

Noter l’appel est disponible auprès du dernier audio et de chaque enregistrement Yeastar évaluable dans la fiche. L’aperçu Qualité ouvert depuis la liste ou le rapport permet également de noter l’enregistrement qui lui correspond. Le serveur vérifie les droits de notation et le périmètre. Aucune migration ni mise à jour de wa-nextcloud.

## Call CRM 0.58.57 · Reprise du chatbot après une réponse commerciale

Administration → WhatsApp · Chatbot propose Délai de reprise du chatbot, de 1 h à 23 h 59 par minute, avec 1 h par défaut. Le délai part du dernier message sortant humain, qu’il provienne du CRM ou de l’application WhatsApp Business. Les réponses automatiques ne le décalent pas. Le prochain message écrit par le client après le délai déclenche un accueil en français ou en arabe selon son texte. La reprise ne programme aucun envoi spontané.

WhatsApp enregistre la reprise dans SQLite par conversation et par dernier message humain, avec réservation temporaire pour éviter deux accueils concurrents. Une fois l’accueil envoyé, les messages suivants reprennent le parcours normal. Le traitement préserve le routage par poste et la limite de réponse de WhatsApp. Déployer Call CRM et wa-nextcloud ensemble. Aucune migration de la base Nextcloud. La table SQLite du service est créée automatiquement.

## Call CRM 0.58.58 · Relance WhatsApp après 23 h sans réponse commerciale

La règle de reprise au prochain message après la dernière réponse commerciale est remplacée. La tâche Nextcloud WaFollowups vérifie toutes les cinq minutes les conversations dont le dernier message client date de 23 heures à moins de 24 heures. Tout nouveau message client repousse l’échéance. Un message sortant humain annule la relance pour ce message. Les réponses automatiques courantes ne comptent pas comme réponses humaines. Le texte de relance est choisi en français ou en arabe d’après le dernier message entrant.

Le service wa-nextcloud contrôle la fenêtre avant l’envoi, dédoublonne par message entrant dans SQLite et remet le chatbot en état de reprise. L’envoi apparaît dans la conversation CRM. Les envois restent impossibles hors fenêtre ou si le chatbot est désactivé. Déployer Call CRM et wa-nextcloud ensemble. occ upgrade enregistre la tâche. Le mode Cron Nextcloud doit fonctionner pour traiter les relances dans la fenêtre d’une heure. Aucun changement de schéma Nextcloud.

## WhatsApp · Demandes de prix en arabe algérien

Le chatbot reconnaît notamment « بشحال », « السومة » et « قسطها ». Quand la référence est identifiée dans le catalogue publié, il répond avec la mensualité indicative sur 60 mois par défaut. Quand il manque la référence, il la demande en arabe et accepte la réponse au message suivant. Une demande de prix en arabe reçoit une réponse en arabe même après un échange en français. La prise en charge manuelle conserve la priorité.

Les scénarios de prix, de référence manquante ou ambiguë, de durée explicite et de prise en charge manuelle ont été vérifiés sur la logique Python. La syntaxe est compatible Python 3.6. La suite Nextcloud nécessite PHP, absent du workspace utilisé. La configuration et le catalogue du VPS restent à vérifier sur place.

## Call CRM 0.58.59 · Améliorer la compréhension de la darija

WhatsApp → Améliorer le chatbot permet aux commerciaux de proposer une formulation et de suivre leurs contributions. Les superviseurs et administrateurs voient la file commune, peuvent corriger le thème, publier ou retirer une formulation. Les décisions sont auditées avec l’identifiant de la suggestion. Les thèmes relient la formulation à une réponse existante (prix et mensualités, livraison, pièces du dossier, durée, éligibilité). La modification des textes officiels reste dans l’administration. Le service filtre les caractères et les suites de chiffres, rapproche les variantes de casse, accents et ponctuation, et masque les suggestions anciennes après 30 jours. Le nettoyage des entrées expirées s’effectue à l’arrivée d’une nouvelle formulation.

Les règles locales reconnaissent des expressions en arabe, en Arabizi et en français mélangé. La classification OpenAI facultative ne peut retourner qu’un thème. Le CRM et le catalogue publié restent la source des réponses. Les cas ambigus et les réponses inattendues du classificateur gardent le parcours existant. Les messages reconnus comme demandes explicites de conseiller et les prises en charge manuelles gardent la priorité. La collecte facultative remonte les questions filtrées non résolues, sans numéro de conversation, ni nom de contact ajouté par le système. Le filtre retire de la collecte notamment les URL, e-mails et suites de chiffres, sans garantir que le texte libre soit anonyme.

Vérifications locales : scénarios prix, durée, dossier, livraison, suivi du modèle, formulation publiée, message non reconnu, exclusion d’un numéro et rappel de la prise en charge manuelle. Le fournisseur a été simulé. La syntaxe Python 3.6 et JavaScript a été vérifiée. La suite Nextcloud n’a pas pu s’exécuter faute de PHP dans le workspace. Le déploiement et la validation WhatsApp en production restent à effectuer.

## Call CRM 0.58.60 · Enregistrement des suggestions WhatsApp

Nextcloud impose 64 caractères aux clés de configuration. La clé d’une suggestion utilise désormais le préfixe de 12 caractères et 48 caractères de son empreinte SHA-256. Le regroupement par formulation normalisée et les opérations de publication utilisent toujours le même identifiant. Les soumissions refusées par Nextcloud doivent être saisies à nouveau.

## Call CRM 0.58.61 · Dictionnaire de darija

Dans WhatsApp → Améliorer le chatbot → Dictionnaire, les commerciaux proposent des mots courts comme `wah` → Oui ou `la` → Non. Les superviseurs et administrateurs les publient, les corrigent ou les retirent avec les mêmes contrôles et la même trace d’audit que les formulations. Les entrées utilisent le même format de clé de 60 caractères, avec un espace de hachage distinct. Les formulations existantes restent lisibles.

Les mots publiés peuvent aussi désigner un thème existant, comme le prix ou la livraison. Oui et Non sont reconnus sur un message entier. En dehors d’une étape guidée, le bot demande ce dont le client a besoin. Une réponse à une étape guidée conserve son interprétation habituelle. Une prise en charge humaine reste prioritaire. Les vérifications Python ont couvert les mots courts, les thèmes prix et livraison, la suite d’une demande de prix et le relais humain. La syntaxe JavaScript a été vérifiée. La suite Nextcloud nécessite PHP, absent du workspace.

## Call CRM 0.58.62 et EasyCrm 1.9.4 · Fiche client

Le classement d’appel apparaît juste sous l’en-tête de la fiche, avant les autres blocs. Les résultats occupent toute la largeur et reviennent à la ligne lorsque l’espace est réduit. Dans l’onglet Produits de Call CRM, la recherche s’affiche directement en premier. Les tableaux de recherche et des produits ajoutés n’affichent plus les commandes de personnalisation génériques. Le catalogue conserve sa pagination serveur et les produits ajoutés conservent « Afficher les précédents ». La syntaxe des deux fichiers JavaScript a été vérifiée. La suite Nextcloud n’a pas pu démarrer faute de PHP dans le workspace.

## Call CRM 0.58.63 · Mensualité à 60 mois

Le montant à 60 mois est en gras dans le catalogue, les produits ajoutés à la fiche et leur chronologie. Les mensualités absentes et les autres durées conservent leur présentation.

## Call CRM 0.58.64 · Droit d’archiver par profil

Le droit « Archiver et réactiver des fiches » apparaît dans Administration → Droits des profils. Il commande les archives et les actions sur une fiche ou une sélection. Le serveur vérifie le droit et conserve le périmètre de chaque utilisateur. Par défaut, les administrateurs et superviseurs le conservent et les profils personnalisés héritent du modèle. Les administrateurs gardent ce droit. La suite Nextcloud nécessite PHP, absent du workspace.

## Call CRM 0.60.9 · Classement réservé aux fiches réellement appelées

Depuis Call CRM 0.61.29, les conseillers disposant du droit de classement peuvent enregistrer un résultat sans événement Yeastar. Les rappels, notes et motifs requis restent validés. Le verrou de dédoublonnage reste actif pour les envois simultanés, et le sens est vérifié si une référence Yeastar est fournie.

## Call CRM 0.60.0 · Statistiques → Mes analyses

Droit `analytics` (admin, superviseur ; profils créés : héritage de leur modèle). `Service/Analytics` : liste fermée de sources (`DATASETS` : calls, phone, inbound, dossiers, whatsapp, sms, quality), dimensions (`DIMS`) et mesures (`MEASURES` : count avec indicateur `f`, sum, avg, distinct, ratio en %), aucune requête libre ; mesures d'un graphique = une seule source ; période ≤ 1 an, 300 000 lignes au plus, 60 catégories hors temps, 12 séries ; périmètre `TeamScope` (superviseur limité à ses équipes). Analyses enregistrées par utilisateur (valeur utilisateur `callcrm/analyses`, 50 au plus). Interface `analysesPage()` (app.js) : glisser-déposer HTML5 + clic (menu Axe / Couleur / Filtre, utilisable au doigt et au clavier), 9 graphiques dessinés en SVG sans bibliothèque. Tests : `tests/analytics.php`, `tests/callcrm-analytics-ui.cjs`. 0.60.2 : partage (valeur d’application `analyses_shared`, 200 au plus, calculées sur le périmètre de celui qui ouvre ; modifier celle d’un autre crée une copie), tableau de bord personnel (`analyses_board`, 24 graphiques, ordre et demi / pleine largeur), export PNG (SVG autonome → canvas), Excel (xlsx.js) et PDF (impression). Reste : portage gestion.

## Call CRM 0.58.99 · Taux de contact corrigé

Contact = client joint : toutes les réponses sauf « Ne répond pas » (`injoignable`), « À rappeler (occupé) » (`rappel`) et « Faux numéro » (`faux_numero`) — constante JS `NOT_REACHED` (Statistiques) et `DailyReport::figures`. Avant, tout statut avec date de rappel était exclu, donc « Intéressé » (date de rappel en production) n'était pas compté comme contact.

## Call CRM 0.58.96 · Rapport d'activité quotidien (16 h 30) et à la demande

`Service/DailyReport` : `figures(from, to)` (SMS envoyés depuis 0.58.98 : journal `sms` à l’unité, `sms_bulk` nombre envoyé, `sms_auto` automatiques, échecs exclus ; appels, contacts, intéressés, qualifiés = statuts dont le libellé contient « qualifi », nouveaux dossiers, résultats, appels par heure, sources, WhatsApp reçus / réponses / délai moyen en heures ouvrées, appels manqués et non rappelés, satisfaction, qualité, tableau par commercial ; périmètre d'équipe de l'utilisateur, tout sans utilisateur), `build` (période précédente de même durée, clients WhatsApp en attente, `analysis` = phrases par règles simples, sans IA), `html` (HTML autonome à styles en ligne et barres HTML, compatible messageries, impression / PDF), `deliver` (e-mail HTML + texte via IMailer et notification `daily_report`). Réglages `daily_report` : activé par défaut, destinataires (comptes Call CRM, e-mail du compte) + adresses libres, `last_sent`. Tâche `DailyReportJob` (5 min) : à partir de 16 h 30 heure d'Alger, sauf le vendredi, une fois par jour, rapport de 00 h 00 à l'heure d'envoi. Droit `report` « Rapport d’activité » (production : Superviseur, Resp.Sup, Resp.qualité). Page Pilotage → Rapport : du … au … (3 mois au plus), Générer, Imprimer / PDF, Envoyer maintenant, réglages. Routes `/api/report`, `/api/report/send`, `/api/report/settings`. Test : `tests/daily-report.php`.

## Call CRM 0.58.95 · Statistiques : clients par source et par commercial

`/api/stats` renvoie `sources` (`Store::sourceCounts` : dossiers par source, commercial attribué et statut, mêmes filtres que « Dossiers par statut » : période du dernier appel, commerciaux, groupes, catégories, périmètre). Panneau « Clients par source » (`sourceStats`) : statut au choix (Qualifié par défaut, sinon Intéressé), tableau par source (nombre, part, taux sur les dossiers de la source) et tableau source × commercial avec total, triables. Libellés de source : `SOURCE_LABELS`. Test : `tests/source-stats-ui.cjs`.

## Call CRM 0.58.94 · Onglets Intéressé et Qualifié dans Dossiers clients

Chaque statut a une option « Onglet dans Dossiers clients » (`tab`, Administration → Statuts) : par défaut cochée pour les statuts sans date de rappel (comportement antérieur), décochée pour ceux avec date de rappel, qui restent dans « À rappeler ». Un statut avec date de rappel peut avoir son propre onglet en plus (production, 03/12/2026 : Intéressé). Les onglets `st_<clé>` utilisent le même écran, les mêmes filtres et le même tri que les autres. Test : `tests/statuses-tab.php`.

## Call CRM 0.58.93 · Enquête de satisfaction WhatsApp

- Migration 1034 : table `callcrm_wa_survey` (conv_id, agent_uid, lang, questions, step, answers JSON, score = moyenne × 100, state pending / done / abandoned, sent_at, updated_at).
- `Service/WaSurvey` : réglages `wa_survey` (désactivée par défaut ; délai 30 min après la fin de l'échange, réglable de 15 min à 23 h ; une enquête au plus tous les 30 jours par client, réglable ; 1 à 3 questions et remerciement, chacun en français et en arabe). La tâche `WaSurveys` (5 min) envoie la première question quand le dernier message de la conversation vient d'un conseiller (ni robot ni relance), sans réponse du client depuis le délai, moins de 23 h après le dernier message du client (fenêtre WhatsApp), de 8 h à 20 h sauf le vendredi ; langue = celle du dernier message du client (arabe ou darija → arabe). **Le nom du commercial n'est jamais communiqué au client** (consigne du 03/12/2026) : `{conseiller}` devient « notre conseiller » / « مستشارنا ».
- Réponse : `WaController::inbound` appelle `WaSurvey::answer` ; une note (1-5, chiffres arabes, « 4/5 », émoji clavier, étoiles) enregistre la réponse et renvoie la question suivante ou le remerciement (envoyés par `/send` du service WhatsApp, auteur « auto ») et la réponse porte `survey: true` : le service WhatsApp n'envoie alors ni robot ni message hors horaires. Un autre message clôt l'enquête et suit son cours normal.
- Droit `satisfaction` « Gérer l’enquête de satisfaction WhatsApp » (production : Superviseur, Resp.Sup, Resp.qualité). Qualité → onglet Satisfaction : réglages, enquêtes envoyées, réponses, taux de réponse, note moyenne, moyenne par question, tableau par commercial, dernières réponses. Routes GET / POST `/api/wa-survey`. Tests : `tests/wa-survey.php`.

## Call CRM 0.58.91 · Qualité WhatsApp, délais de réponse, objectifs d'évaluation

- Migration 1033 : `callcrm_quality` reçoit `kind` (call / wa), `conv_id`, `period_from`, `period_to` ; l'index unique `callcrm_quality_rec` devient `callcrm_quality_recid` (simple) + `callcrm_quality_conv` ; une évaluation par appel reste garantie par `forRecording` (kind = call). Une évaluation WhatsApp porte sur les messages d'un commercial dans une conversation pendant une période (recording_id = 0).
- Grille WhatsApp séparée (`quality_grid_wa`, `Quality::defaultGridWa`, éditeur de grille avec le choix Appels / WhatsApp) ; notation commune `Quality::score`.
- Routes (avant `/api/quality/{id}`) : GET `/api/quality/wa` (liste, tirage `sample`), GET / POST `/api/quality/wa/{conv}` (messages de la période + la veille, notation ; notification `quality_eval`), GET / POST `/api/quality/targets` (objectifs `quality_targets`, défaut 2 appels + 2 conversations par commercial et par semaine du dimanche au samedi ; modification : droit `quality_grid`), GET `/api/quality/response` (droit `quality_scope`). « Mes évaluations » et le rapport (filtre `kind`, colonne Type) couvrent les deux types.
- `Service/WaResponse` : secondes ouvrées (dimanche-jeudi et samedi 8 h 30-16 h 30, Alger, vendredi fermé), délai = premier message client sans réponse → réponse d'un conseiller ; une vraie réponse du robot annule l'attente, pas un passage de main ni la relance automatique ni le message hors horaires (`WaInsights::HANDOFF`). Tableau par commercial : réponses, délai moyen / médian, part sous 1 h, 7 jours vs 7 précédents, clients en attente > 2 h, appels manqués non rappelés (`MissedCalls::stats`).
- Tâche `WaWaitAlerts` (15 min, heures ouvrées seulement) : client sans réponse depuis 2 heures ouvrées → notification `wa_wait` aux membres des profils ayant le droit `assign` (hors administrateurs), une fois par attente (`wa_wait_alerted`), seulement pour une attente commencée depuis moins de 48 h (0.58.92 : au 03/12, 83 clients attendaient, dont 58 depuis plus de 7 jours ; ils restent visibles dans le tableau).
- Interface : Qualité → onglets Appels · WhatsApp · Objectifs · Délais de réponse. Tests : `tests/quality-wa.php`.

## wa-nextcloud · Langue de réponse = langue du message du client

Consigne de l'utilisateur (03/12/2026) : le robot répond en français si le client écrit en français, en arabe s'il écrit en arabe **ou en darija, même en lettres latines**. `closed_notice_language` / `bot_message_lang(text, previous)` : plus de lettres arabes que latines → arabe ; darija en lettres latines (`bot_is_darija` : mot de `BOT_DARIJA_WORDS` ou chiffre-lettre 3 / 7 / 9 dans un mot, pas les numéros de modèle comme rk200) → arabe ; au moins 3 autres lettres latines → français ; message très court (« ok », « K200 »), chiffres ou emoji → langue en cours. Appliqué au début de `bot_learned_reply` (la langue de l'étape suit chaque message, un bouton garde la langue de la conversation), au premier message, aux listes de produits, aux réponses apprises et au message hors horaires. Tests : `tests/wa-bot.py`.

## wa-nextcloud + Call CRM 0.58.90 · Le robot apprend (validation humaine)

- Collecte des formulations non comprises activée en production (`DARIJA_COLLECT_ENABLED=1` dans /home/csmtak11/wa-nextcloud/.env, 03/12/2026) : elles arrivent dans Améliorer le chatbot → Formulations.
- Nouveau droit `bot_learning` « Valider l’apprentissage du robot WhatsApp » (défaut admin + superviseur ; production : superviseur et Resp.Sup). Il remplace le test « superviseur » pour publier / écarter et ouvre trois onglets : « Réponses des conseillers » (`WaInsights::pairsFrom` : question du client → première réponse d'un conseiller sous 12 h, quand le robot n'avait pas répondu ou avait passé la main, 30 jours, déjà traitées exclues), « Réponses types » (`WaLearning::saveAnswer` : 1 à 15 formulations, texte fr / ar ≤ 1 000 caractères, refus des montants en DA / دج, 200 au plus, stockées dans `wa_bot_answers`, journal `wa_bot_answer`), « Bilan » (`WaInsights::statsFrom` : 7 jours / 7 précédents, conversations, messages, réponses du robot, passages au conseiller, et formulations non comprises les plus fréquentes).
- Thèmes ajoutés pour les formulations apprises : showroom, callback, cash, fees, down_payment, amount, islamic, tracking, website (robot : `BOT_INTENTS`).
- Robot : `bot_custom_answer` ajoute la réponse type validée (formulation la plus longue) dans `bot_service_reply` ; elle ne remplace jamais le prix, le stock ni les textes validés. Routes : GET `/api/wa/learning/pairs`, POST `/pairs/dismiss`, POST `/answers`, POST `/answers/delete`, GET `/stats`. Tests : `tests/wa-learning.php`, `tests/wa-bot.py`.

## wa-nextcloud + Call CRM 0.58.89 · Prix du robot = mensualité Al Baraka, phrases validées, vouvoiement

`WaChatbot::publishedConfig(true)` (catalogue envoyé au robot) calcule m12…m60 avec `BankLoan::monthly` de la banque Al Baraka du simulateur bancaire (`WaChatbot::babBank()` : id `albaraka`, sinon nom contenant « Baraka » ; repli 8,5 % sans TVA si absente) : taux × TVA + assurance + tenue de compte. Robot : `bot_quote_text` (phrases validées par l'utilisateur le 02/12/2026, ne pas modifier sans son accord) — « Pour le [modèle], la mensualité est d’environ [montant] DA par mois sur [durée] mois, avec notre banque partenaire Al Baraka. Ce montant est une estimation, proche du montant réel… La banque vous confirmera le montant exact lors de l’étude de votre dossier. » (et l'arabe), puis la ligne du 0553 553 553 ; sous les listes, `BOT_LIST_NOTE`. Autre durée demandée : même phrase. Tout le robot vouvoie (consigne utilisateur), y compris les réponses par défaut de `resources/whatsapp-replies.json`. Simulation de financement : endettement comparé directement à la mensualité Al Baraka. « coral 36 mois » n'est plus collé en « coral36 ». Tests : `tests/wa-bot.py`, `tests/bank-loan.php`.

## wa-nextcloud + Call CRM 0.58.88 · Robot WhatsApp amélioré à partir des conversations réelles

Relevé des 123 réponses automatiques (oc_callcrm_wa_msg, 21/10–02/12/2026) ; chaque échec réel est devenu un cas de `tests/wa-bot.py`.
- Noms de modèles : `bot_product_question` gère alias (cuxy, كوكسي, كورال…), chiffres romains et numéros collés (« cuxy 2 » = « CUXI II » = cuxi2, « rk 200 » = RK200) ; un mot partiel retrouve les versions (« cuxi » → CUXI II, CUXI 1) ; « k200 » retrouve RK200 par la fin de la référence ; un nom de modèle envoyé seul (≤ 4 mots) vaut une question de disponibilité.
- Stock : seuls les produits `availability == in_stock` sont proposés ou chiffrés (`bot_in_stock`) ; « supplier », vide ou « out_of_stock » = non disponible : `bot_unavailable_text` le dit et propose jusqu'à 5 modèles en stock de la même famille, sans prix du modèle demandé.
- Familles (`BOT_FAMILIES`, termes fr / ar / darija, article arabe retiré) : « kayen lave vaisselle », « سعر غسالة الاواني lg » → jusqu'à 8 modèles en stock de la famille (et de la marque citée) avec la mensualité 60 mois ; aucun en stock → passage au conseiller. Marque seule (« Vms ») → modèles en stock de la marque (`bot_brand_reply`).
- Demande d'offre sans produit (« tous les modèles disponibles », « أحتاج ») → menu des produits au lieu du conseiller.
- Nouvelles réponses (FINANCING_FAQ, modifiables dans Administration → robot, clés `showroom` et `callback` de `resources/whatsapp-replies.json`) : showrooms Dely Brahim et Blida (pas d'adresse de rue connue : renvoi au 0553 553 553), délai de rappel ; paiement comptant reconnu en darija (« بلا تقصيد »).
- Fin du parcours : la wilaya saisie est reprise dans le message de passage au conseiller.

## wa-nextcloud · Robot WhatsApp : offre de motos, modèles en stock seulement

Cas réel du 02/12/2026 : « انواع الدراجات المتوفرة » partait au conseiller (« الدراجات » non reconnu à cause de l'article, tournure « أنواع … المتوفرة » absente). `bot_category` retire l'article et les prépositions collées (ال، لل، بال، وال، كال، فال) et connaît موطو / سكوتر ; `bot_category_catalog_reply(question, config)` répond aussi aux questions d'offre (أنواع، المتوفرة، واش من، types, modèles, disponibles, catalogue…) et, pour les motos, liste les modèles du catalogue publié **en stock** (`availability == in_stock`, sans les variantes « + CAISSE » / « -OPTION »). Consigne de l'utilisateur : ne jamais proposer un modèle non disponible en stock ; `bot_product_availability` répond « غير متوفر حالياً في المخزون » quand toutes les versions demandées sont en rupture et retire les versions en rupture des listes. Test : `tests/wa-bot.py` (Python 3.9+, `WA_PYTHON`).

## Call CRM 0.58.87 · Droit « Gérer les réponses d'appel (statuts) »

Nouveau droit `statuses` (Administration → Droits des profils) : ajouter, renommer, modifier, réordonner et supprimer les statuts proposés après un appel. POST `/api/statuses` exige `statuses` (et non plus `fields`). Par défaut : administrateur et superviseur (les profils créés héritent de leur modèle). L'éditeur des statuts s'affiche dans l'administration complète et, pour un profil sans import, dans l'administration réduite ; l'onglet Administration apparaît avec ce seul droit. Réglage de production du 03/12/2026 : superviseur et Resp.Sup (`p_resp_sup`) cochés, Resp.qualité non. Test : `tests/statuses-right-ui.cjs`.

## Call CRM 0.58.86 · Transcription : réservée au compte admin.csm.nextcloud

Décision de l'utilisateur (03/12/2026) : seul le compte `admin.csm.nextcloud` (identifiant Nextcloud `Admin.csm.nextcloud`, comparaison sans casse, `Transcripts::OWNER` / `isOwner`) voit la carte « Transcription des appels » et peut appeler `/api/transcribe/status` et `/api/transcribe/token` ; les autres administrateurs reçoivent 403. Le service n'est pas activé (aucun jeton). Test : `tests/transcripts.php`.

## Call CRM 0.58.85 · Transcription des appels (service Whisper externe)

Table `callcrm_transcripts` (migration 1032 : recording_id unique, state processing / done / failed, text, segments JSON, model, language, error, attempts, lease_until). Service `Service/Transcripts.php`, contrôleur `TranscribeController`. Le service Whisper (VM Proxmox du serveur de bureau, à installer) appelle avec `Authorization: Bearer <jeton>` : POST `/api/transcribe/claim` (limit ≤ 20 ; réserve 30 min les appels `ready` sans transcription, les plus récents d'abord, ou en échec < 3 essais), GET `/api/transcribe/{id}/audio`, POST `/api/transcribe/{id}` avec `result` = {segments:[{ch,start,end,text}], text, model, language} ou {error}. Pistes : ch 0 = gauche = appelant, 1 = droite = appelé (Yeastar « Stereo-separated Recording », non activé au 03/12), null = mono. Jeton : 64 hex, seule l'empreinte SHA-256 est gardée (`transcribe_token_hash`) ; refus = 401 + anti-force brute `callcrm_transcribe`. Administration (droit `fields`) : carte « Transcription des appels » (état, nouveau jeton montré une fois, arrêt), journal `transcribe_token` / `transcribe_disable`. Affichage : `recTranscript(id)` sous les enregistrements (fiche, liste des appels, écran qualité), chargé à l'ouverture via GET `/api/yeastar/recordings/{id}/transcript` (mêmes droits que l'écoute), « Client » / « Commercial » selon la piste et le sens. Non porté dans gestion (à faire avec la bascule). Tests : `tests/transcripts.php`, `tests/transcript-ui.cjs`.

## Call CRM 0.58.84 · Téléchargement des enregistrements d'appels réservé à l'administrateur

Serveur : `/api/yeastar/recordings/{id}/audio?download=1` renvoie 403 sauf au rôle `admin` ; `/api/recordings/{id}` (enregistrements Android) renvoie un fichier joint à l'administrateur et une réponse d'écoute (`DataDisplayResponse`, `no-store`) aux autres. Interface : liens « Télécharger » affichés au seul administrateur ; lecteurs créés par `recAudio` (`controlsList=nodownload`, clic droit bloqué hors administrateur). L'écoute reste ouverte aux mêmes personnes qu'avant. Limite : un utilisateur averti peut toujours capturer le son lu dans son navigateur. Test : `tests/callcrm-calls-ui.cjs`.

## Call CRM 0.58.83 · Montants avec séparateurs de milliers

`js/amount-input.js` (chargé avant `app.js` dans `templates/main.php`, même fichier que `static/amount-input.js` de gestion) : tout `input type=number` dont le maximum est absent ou ≥ 1 000 devient un champ texte affiché « 10 000,00 » et reformaté pendant la saisie (curseur conservé, deux décimales à la sortie du champ si step = 0.01). `.value` et `.valueAsNumber` sont redéfinis sur l'élément et renvoient le nombre brut (« 10000.00 ») : le code existant n'a pas changé. L'envoi d'un formulaire passe la valeur brute (événement `formdata`, et `submit` non intercepté). Saisie acceptée : « 10000 », « 10 000,5 », « 10.000,00 », « 1.250.000 ». Non formatés : maximum < 1 000 (âge, durée, %), identifiants, années, codes et numéros (nom, aria-label ou placeholder), `data-no-group`. Min / max contrôlés par `setCustomValidity`. Champs ajoutés plus tard : MutationObserver. Test : `tests/amount-input.cjs`.

## Call CRM 0.58.82 · Conditions d'accès par banque

Administration → Banques du simulateur bancaire : nouveaux champs par banque, âge minimum (19 par défaut), âge maximum à la dernière échéance (70 par défaut), montant financé minimum et maximum (0 = sans plafond), salaire maximum, apport minimum (% du prix), ancienneté minimum dans l'emploi (mois), autres conditions en texte libre (une par ligne, 1 000 caractères). `BankLoan::save` refuse âge min ≥ max et montant max < min ; les listes déjà enregistrées reçoivent 19 / 70 ans. `BankLoan::monthly` ne donne pas de mensualité 60 mois hors des montants de la banque. Le simulateur et le comparateur appliquent l'âge (durée max = (âge max − âge) × 12), les montants, le salaire maximum et l'apport ; `bankLoanConditions` liste toutes les conditions, et le comparateur a une colonne « Conditions » (détails dépliables). Gestion : mêmes champs dans Administration → Banques (migration 0077), même comportement. Tests : `tests/bank-loan.php` (20), `tests/bank-compare-ui.cjs`.

## Call CRM 0.58.81 · Informations de la fiche reprises dans le simulateur bancaire

Ouvert depuis une fiche, le simulateur bancaire reprend les champs de la fiche reconnus par leur libellé (`clientLoanInputs`) : salaire / revenu, âge (ou date de naissance), revenu du co-emprunteur, charges en cours, apport. Il affiche ce qui a été repris et lance le calcul si le formulaire est complet. Le simulateur et le comparateur demandent l'âge (ans) au lieu de la date de naissance. Champs ajoutés à la fiche en production le 02/12/2026 (`fields_cfg`, sauvegarde dans /root/archives/) : « Revenu du co-emprunteur (DA) » x5e1c01, « Charges mensuelles en cours (DA) » x5e1c02, « Apport personnel (DA) » x5e1c03 (mêmes clés dans gestion, qui reçoit aussi « Age » xb89c35). Test : `tests/bank-compare-ui.cjs`.

## Call CRM 0.58.80 · Comparateur bancaire et mensualités par banque dans Produits

Nouvel onglet Outils → « Comparateur bancaire » (`bankComparePage`) : un formulaire (prix, apport, naissance, revenus, charges, durée, type), calcul automatique, une ligne par banque réglée par l'administrateur avec mensualité totale, assurance et tenue de compte, frais au départ, total à rembourser, taux TTC, endettement et motifs hors conditions ; tri par mensualité, banques éligibles d'abord. Produits (hors gestion des prix) : une colonne « <banque> · 60 mois » par banque, calculée par le serveur sur le prix TTC sans apport (`BankLoan::monthly`, crédit au taux TTC + assurance + tenue de compte ; « — » si la banque ne finance pas sur 60 mois). La réponse `/api/wa/products` ajoute `banks` (id, nom) et `banks60` par ligne ; le prix TTC n'est toujours pas envoyé. Tests : `tests/bank-loan.php` (15 vérifications), `tests/bank-compare-ui.cjs` (jsdom).

## Call CRM 0.58.79 · Banques du simulateur paramétrables par l'administrateur

Administration → « Banques du simulateur bancaire » (droit `fields`, Configurer le CRM) : ajouter, retirer, renommer les banques et régler taux HT, multiplicateur TTC, endettement, salaire minimum, durées, frais fixes, frais de dossier (% min / max), garantie, assurance mensuelle et tenue de compte. Stockage : valeur d'application `bank_loan_banks` (JSON), service `Service/BankLoan.php` (liste par défaut = l'ancienne constante, valeurs bornées, identifiants uniques, durée min ≤ max, dossier max ≥ min). Routes : GET `/api/bank-loan/banks` (droit `view`, lu par le simulateur), POST (droit `fields`, journalisé). La constante `BANK_LOAN_BANKS` du JavaScript ne sert plus que de repli si la lecture échoue. Test : `tests/bank-loan.php` (11 vérifications). Gestion règle les mêmes banques dans Administration → Banques (route `api/banks`).

## Call CRM 0.58.78 · Conditions de la banque, autres frais et calcul automatique

Quand le commercial choisit une banque, ses conditions s'affichent sous le formulaire (`bankLoanConditions`) : taux HT et TTC, durées, endettement, salaire minimum, frais fixes, frais de dossier en % (min / max), garantie, assurance mensuelle, tenue de compte. Le taux est verrouillé et les durées hors conditions sont grisées. Les autres frais (`bankLoanCosts`) entrent dans la mensualité totale (assurance + tenue de compte) et le contrôle d'endettement ; les frais au départ (fixes, dossier, garantie) et le total à rembourser sont affichés. Le calcul se relance seul 0,4 s après chaque saisie dès que le formulaire est complet (bouton Calculer conservé). Données : Al Baraka tenue de compte 1 190 DA/an ; AGB dossier 1 % HT (3 000–15 000 DA HT, soit 1,19 % TTC, 3 570–17 850 DA), garantie 2,2 %, assurance 0,027 %/mois (classeur AGB 01/2025) ; BNA frais 4 000 DA HT (4 760 TTC). Vérifié en JavaScript sur 300 000 DA / 36 mois : AGB 9 996,93 DA/mois + 10 170 DA au départ (taux TTC 11,662 %, comme le classeur).

## Call CRM 0.58.77 · Choix de la banque dans le simulateur bancaire

Le simulateur bancaire propose un champ Banque (`BANK_LOAN_BANKS` dans `callcrm/js/app.js`) : Al Baraka (BAB) 8,5 %, ABC 10 % (× 1,19 × 365/360), AGB 9,8 %, BDL 8,5 % (36 mois), BEA 7,5 %, BNA 8,25 % (36 mois), avec TVA 19 % sur le taux, endettement 30 %, salaire minimum et durées de chaque banque. Taux relevés dans les simulateurs en ligne (BEA simislamique.js, BNA Crédit Confort, ABC calc.js) et le barème taksitna (12/2026). Choisir une banque remplit le taux ; mensualité et financement maximal utilisent alors le taux TTC de la banque (la mensualité d'un produit publié est demandée au serveur avec ce taux TTC). L'option « Taux saisi (formule Al Baraka) » garde le calcul 0.58.65 ci-dessous. Vérifié en JavaScript : 300 000 DA sur 36 mois = BEA 9 529,45 DA, BNA 9 654,47 DA, Al Baraka 9 696,36 DA (identiques au comparateur de gestion). Gestion lit la même liste depuis ses banques (route `api/banks`).

## Call CRM 0.58.65 · Simulateur bancaire Al Baraka

Outils → Simulateur bancaire propose un calcul local distinct du simulateur cuisine. La mensualité reproduit PMT au taux de marge HT, et le montant maximal reproduit PV avec la majoration de 19 % du taux selon les cellules D29 à D35 du classeur. Le plafond mensuel déduit les charges du total des revenus nets multiplié par 30 %. La durée suit `MIN(60,(70-âge révolu)×12)` avec un minimum de 12 mois. Le calcul reprend les seuils de revenu du classeur, 25 000 DA et 40 000 DA pour un véhicule, ainsi que le minimum d’âge CSM de 19 ans. Le taux de 8,5 % reste modifiable par simulation. Les données saisies restent dans la page, sans enregistrement. L’échéancier du classeur contient des références cassées et reste hors du calcul. Les résultats D29 et D33 ainsi que les cas limites ont été vérifiés en JavaScript.

## Call CRM 0.58.66 · Simulation bancaire depuis la fiche client

Le bouton Simulateur bancaire ouvre la simulation dans la fiche, à côté du simulateur cuisine. Le commercial peut saisir un montant ou prendre un produit publié depuis la recherche de la fenêtre ou via Simuler dans Produits. Le calcul utilise la mensualité de la durée sélectionnée au taux de référence 8,5 %, ou une autre mensualité disponible pour estimer le montant lorsque la durée choisie manque. Le prix du produit n’est pas affiché dans la simulation. Le simulateur propose exclusivement 12, 24, 36, 48 et 60 mois, avec 60 mois par défaut. Le catalogue commercial, les produits ajoutés et leur chronologie affichent seulement le montant à 60 mois. L’interface d’administration conserve les cinq durées pour les imports.

## Call CRM 0.58.67 · Tarification administrateur et simulation TTC

L’import Excel lit le prix d’achat HT et le prix de vente TTC dans les onglets électroménager et motos. L’API de simulation calcule la mensualité sur le TTC enregistré et retourne la mensualité seule. Les prix restent dans la configuration privée et sont exclus du catalogue commercial, des fiches et de la configuration transmise au chatbot. Un produit antérieur sans TTC demande une mise à jour par l’administrateur.

Dans Administration → Produits, les colonnes Achat HT et Vente TTC et l’action Modifier les prix sont réservées à l’administrateur. La marge peut être saisie pour un produit ou appliquée à la sélection. La formule du classeur applique la marge à l’achat HT, puis 19 % de TVA. Chaque changement met à jour les cinq mensualités du catalogue au taux de référence de 8,5 %. L’import du fichier fourni a été vérifié sur 809 produits, dont 19 modèles ou variantes de moto. Le test PHP ciblé a vérifié le calcul, l’édition individuelle, le lot et l’absence des prix dans la configuration du chatbot.

## Call CRM 0.58.68 · Simulation WhatsApp

Le chatbot répond aux demandes de mensualité en français et en arabe, y compris « 5 ans » et « خمس سنين ». Call CRM recalcule les mensualités des produits publiés à partir du TTC, au taux de référence de 8,5 %, et transmet au service WhatsApp uniquement les mensualités, sans le TTC, l’achat HT ni le catalogue de prix historique. Les produits sans TTC restent indisponibles pour le calcul. Le chatbot ignore les réponses personnalisées qui contiennent des montants détectables.

Le parcours Simuler un financement demande le modèle, la durée (12, 24, 36, 48 ou 60 mois), puis l’âge, le revenu net total et les charges dans un seul message. Il applique les contrôles d’âge et d’endettement de la simulation Al Baraka. La réponse contient la mensualité et le résultat indicatif. Les coordonnées financières du client restent dans le message entrant, selon le stockage WhatsApp existant. Une prise en charge humaine a la priorité. Les scénarios locaux couvrent les demandes directes sur cinq ans, une demande de référence suivie, le parcours guidé, les refus, les filtres de prix et la priorité humaine.

## WhatsApp · Accusé de fermeture

Sur un message entrant hors horaires, le service WhatsApp envoie un accusé de fermeture en français ou en arabe, même si le conseiller a la main. Un seul accusé est envoyé par conversation jusqu’à la prochaine ouverture, d’après les horaires WhatsApp actuels en heure d’Alger. L’envoi est journalisé dans le CRM comme message automatique et ne modifie ni la prise en charge ni le délai de relance. En cas d’échec d’envoi, un nouvel entrant peut déclencher une nouvelle tentative. Les vérifications Python ont couvert les horaires limites, le week-end, la conversation en pause et la déduplication.

## Call CRM 0.58.69 · Choix dans l’accusé de fermeture WhatsApp

L’accusé de fermeture se présente comme un message automatique et propose deux boutons en français ou en arabe. Poser une question autorise le chatbot sur cette conversation et lui donne accès à la configuration publique même après un ancien échange humain. Attendre un agent confirme l’attente et suspend les réponses interactives. Un nouvel envoi humain ou un routage annule l’autorisation locale. Les messages sont enregistrés comme automatiques. Le choix ne modifie pas la règle existante de relance. Les tests locaux ont vérifié le choix, le retour à l’attente, le routage et la déduplication.

### Langue de l’accusé de fermeture

Le texte entrant détermine la langue du message automatique et de ses boutons. L’écriture arabe ou les expressions reconnues en darija latine produisent une réponse en arabe. Un texte en alphabet latin sans expression reconnue produit une réponse en français, même après une conversation en arabe. Pour un message sans texte exploitable, le service reprend la langue précédente ou le français par défaut. Les cas de changement de langue et de message sans texte ont été vérifiés localement.

### Questions WhatsApp sur le catalogue moto

Le chatbot reconnaît « kayen les motos ? », « كاين موتو؟ » et « Vous avez des motos ? ». Il confirme que les motos sont proposées en plusieurs fois, demande le modèle et peut ensuite indiquer la mensualité du catalogue. La réponse ne confirme pas le stock d’une référence. Le relais humain reste prioritaire. Les cas français, darija, recherche du modèle et prise en charge humaine ont été vérifiés localement.

### Réactiver le chatbot sans le bouton WhatsApp

Dans une conversation en attente du choix ou du conseiller après le message de fermeture, saisir CHATBOT ou الروبوت reproduit l’action du bouton Poser une question. Un routage ou une prise en charge ultérieure continue à suivre les règles du relais humain. Les commandes française et arabe ainsi que la conservation du silence sans commande explicite ont été vérifiées localement.

### Noms courts des motos dans WhatsApp

Le modèle « TWISTER CORAL » du catalogue est reconnu lorsque le client écrit « Coral » ou « كورال ». Les références et désignations complètes restent prioritaires. L’abréviation se résout parmi les motos publiées. Si plusieurs fiches correspondent, le chatbot demande la référence exacte avant tout calcul. Les cas Coral, le nom arabe et l’ambiguïté ont été vérifiés localement.

### Disponibilité des modèles et variantes CUXI

Le chatbot reconnaît Cuxy, CUXI et كوكسي. Une question de disponibilité utilise le catalogue publié, demande la variante quand plusieurs fiches correspondent et précise que le stock reste à confirmer pour un modèle identifié. Les références complètes sont prioritaires. Seules les mensualités sont communiquées. Les scénarios CUXI 1, CUXI II et CUXI II + CAISSE, ainsi que le relais humain, ont été vérifiés.

## Call CRM 0.58.70 · Import incrémental des produits

L’import ajoute les références absentes, ignore les doublons côté serveur et complète les prix HT ou TTC manquants. Une référence existante conserve les prix déjà saisis et la publication. Si elle désigne plusieurs produits existants, la désignation départage les fiches. Le fichier Stock Consolidé est reconnu et les mensualités sont calculées au taux de référence de 8,5 % à partir du TTC, sur 60 mois et les quatre autres durées du simulateur. Les mensualités calculables à l’identique peuvent être omises de la représentation compressée. Elles sont reconstituées à la lecture par cette version. Le test sur les classeurs fournis a conservé les 809 fiches du catalogue de référence et ajouté 234 références. Un deuxième import n’ajoute rien.

## Call CRM 0.58.71 · Liens produits et partage WhatsApp

L’administrateur peut renseigner le lien HTTPS d’une fiche produit sur csmtaksit.dz ou eshop.csmtaksit.dz dans Administration → Produits. Un classeur Référence Article / Lien produit (ou SKU / URL) complète les liens manquants par référence. Les références non reconnues sont comptées. Les liens déjà renseignés restent en place et se modifient individuellement. La clé catalogue préexistante reste indépendante du lien.

Les résultats du catalogue et de la fiche proposent Voir sur le site. Dans la fiche, Envoyer sur WhatsApp ouvre le composeur interne avec le nom et l’URL préremplis dans la fenêtre de messagerie de 24 heures. Le commercial confirme l’envoi. Les API continuent à contrôler les permissions et la fenêtre. L’import de liens, le contrôle du domaine et les tests WhatsApp de la fiche ont été vérifiés localement.

## Call CRM 0.58.72 · Liens produits Multibanks

Les liens HTTPS de `multibanks.csmtaksit.dz` sont acceptés à l’import et dans l’édition administrateur. La validation reste limitée aux hôtes exacts autorisés.

## Call CRM 0.58.73 · Disponibilité et partage des produits

Le catalogue et l’onglet Produits de la fiche affichent Disponible, Indisponible ou À confirmer. L’administrateur règle le statut dans Lien et disponibilité ou l’importe depuis une colonne de disponibilité ou de stock. Une valeur vide à l’import conserve l’information existante. Les produits déjà ajoutés à une fiche récupèrent le lien et la disponibilité du catalogue publié lors de la lecture, y compris les produits attachés avant cette version. Une fiche produit retirée ou masquée perd ses actions de partage dans le dossier.

Dans le menu Produits, Envoyer sur WhatsApp ouvre une recherche de destinataire dans le périmètre du commercial. Dans la fiche client, le destinataire est le client de la fiche. Le message est prérempli avec le produit et son URL, puis soumis à confirmation et aux droits et à la fenêtre WhatsApp existants. Tests locaux du parseur de stock, de l’interface des appels et WhatsApp, et des activités client.

## Call CRM 0.58.74 · Position du simulateur bancaire

La fenêtre bancaire ouverte depuis la fiche se place en bas au centre au premier usage. La poignée Déplacer accepte la souris, le tactile et les flèches du clavier. Le navigateur conserve la position et la borne à la zone visible si l’écran ou le contenu de la fenêtre change. Les vérifications locales couvrent le glissement, la réouverture, les flèches et le redimensionnement.

### Formulations supplémentaires en darija

Le chatbot reconnaît des formulations algériennes en alphabet arabe ou latin pour les mensualités, la durée du financement, la livraison, le dossier et l’éligibilité. Les demandes de catalogue couvrent les motos, l’électroménager et le mobilier. La durée et le revenu minimum sont distingués d’une demande de prix. Il est possible de poser une question sur la livraison en attendant de donner le modèle. Les réponses utilisent les données et les textes existants du CRM. Les essais locaux couvrent la darija, le français mélangé, le retour au modèle, Coral, CUXI, les mensualités et le relais humain.

## Call CRM 0.58.75 · Import des prix et emplacements du stock

Le catalogue et l’onglet Produits d’une fiche affichent l’emplacement connu et distinguent le stock CSM du stock fournisseur. L’import lit la colonne Localisation Stock et permet à l’administrateur d’actualiser explicitement les prix existants. Les liens déjà renseignés et les statuts de publication sont conservés. Un statut fournisseur ou indisponible sans emplacement efface l’ancien emplacement CSM. Les quantités globales du fichier restent consultables dans Excel.

Le classeur consolidé privé des deux sources comporte 1 032 références et 123 emplacements renseignés. Les motos sont regroupées par modèle et les doublons des mêmes stocks ne sont pas additionnés. Les articles sans prix exploitable et le conflit détecté sont indiqués dans Points à vérifier. L’import initial et la fusion sur un catalogue de 1 043 produits ont été vérifiés avec le parseur et le service réels.

## Call CRM 0.58.76 · Fenêtres déplaçables

Le gestionnaire commun ajoute une poignée aux fenêtres du CRM. Il gère les simulateurs bancaire et cuisine, le guide d’appel, les discussions, les fiches de rendez-vous, les envois SMS et WhatsApp et les autres dialogues. Il observe également les nouveaux dialogues ajoutés dans l’application. Chaque type de fenêtre garde sa position dans le navigateur. Le bancaire conserve sa clé et son emplacement par défaut. Le guide peut toujours être réduit ou ancré à gauche ou à droite. Les dialogues natifs du navigateur échappent au positionnement par l’application.

Les tests ciblés ont vérifié le déplacement et sa restauration, le clavier, le guide, l’ajout dynamique et la stabilité de la poignée quand l’en-tête des discussions est reconstruit.

## Call CRM 0.61.20 · Priorités et suivi Google Sheets

À traiter maintenant réunit les rappels en retard, les relais WhatsApp en attente et les dossiers sans activité depuis au moins sept jours dans le périmètre du commercial. Les fiches archivées sont exclues. Le worker marque les nouveaux messages de relais du chatbot pour alimenter cette file. Le marquage ne remonte pas aux anciennes conversations. Une réponse humaine postérieure ou la résolution retire le relais de la file.

Suivi Google Sheets affiche les compteurs du dernier import réussi, ses anomalies de téléphone avec numéro de ligne et les vingt derniers passages. Les superviseurs consultent ces informations sans accès à la clé ou à la configuration de la feuille. Le super administrateur peut lancer un passage manuel. Le suivi commence au premier passage après déploiement.

## Call CRM 0.61.21 · Traitement des fiches en double

Le droit « Traiter les fiches en double » est accordé par défaut aux administrateurs et aux superviseurs. Les profils personnalisés héritent du modèle et le droit peut être ajusté dans Administration → Droits des profils. Le super administrateur a accès à la fonction. La consultation, la fusion et l’exclusion d’un groupe contrôlent le périmètre actuel des dossiers côté serveur. Le droit de suppression générale reste indépendant. Le panneau est disponible même en l’absence du droit d’import.

### WhatsApp · Chiffres dans les réponses en arabe

Les textes automatiques arabes isolent les groupes numériques en sens gauche-droite avant l’envoi. Le traitement conserve les montants, les numéros de téléphone, les durées et les horaires, ainsi que le texte et les liens originaux. Il couvre le chatbot, l’accusé de fermeture, l’accusé de réception des pièces et les relances.
