# Atelier de code avec Ollama

Réalisé par **Codex (OpenAI)**. L’atelier complète l’Assistant IA de Call CRM et Gestion, qui interroge les données métier du compte connecté. Dans l’atelier, Qwen consulte la carte du dépôt, les documents du projet et les fichiers choisis dans la conversation. Il peut expliquer une fonctionnalité, trouver le code concerné ou modifier une branche dédiée.

## Préparer le VPS

La préparation utilise les dépôts déjà présents dans `/root/easycrm` et `/opt/csmtaksit`, Python 3.12 du relais et l’API Ollama du tunnel sur `127.0.0.1:11435`. Aider 0.86.2 s’installe dans le compte dédié `csm-atelier`. Chaque copie Git part du `main` publié et contient les fichiers suivis, dans `/var/lib/csm-atelier/projets`. Relancer la préparation conserve les copies et leurs modifications.

Depuis le terminal root du VPS, installe le lanceur depuis un commit vérifié du dépôt EasyCrm.

```bash
(
  set -e
  git -C /root/easycrm fetch origin main
  atelier_fichier=$(mktemp)
  trap 'rm -f "$atelier_fichier"' EXIT
  git -C /root/easycrm show origin/main:tools/crm-atelier.sh > "$atelier_fichier"
  install -m 0755 "$atelier_fichier" /usr/local/sbin/crm-atelier
  crm-atelier preparer
)
```

## Ouvrir le bon dépôt

```bash
crm-atelier nextcloud
```

```bash
crm-atelier gestion
```

Ajouter `--lecture` pour démarrer en mode questions. Pendant une session, `/ask` pose une question sur le code et `/add chemin/du/fichier` ajoute un fichier au contexte. Par exemple, demander « Explique comment les droits du superviseur limitent les dossiers dans l’assistant » ou « Corrige le libellé du filtre des rappels et indique le test concerné ». Le modèle utilise le contexte de la session. La persistance de l’historique sert à retrouver les échanges de l’atelier.

Relire ensuite le diff de la copie de travail et lancer les tests du projet avant intégration.

```bash
runuser -u csm-atelier -- git -C /var/lib/csm-atelier/projets/nextcloud status --short
runuser -u csm-atelier -- git -C /var/lib/csm-atelier/projets/nextcloud diff
```

Pour relire Gestion, remplacer `nextcloud` par `gestion`. Les modifications restent sur la branche locale `atelier`. Pour publier un correctif, reprendre les changements vérifiés dans le dépôt GitHub correspondant et utiliser le circuit de déploiement habituel. Les droits de l’assistant web continuent de s’appliquer aux questions sur les données du CRM.
