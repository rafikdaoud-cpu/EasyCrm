#!/usr/bin/env bash
# Lance Aider sur des copies Git isolées des deux dépôts du VPS.
set -euo pipefail

readonly atelier_user=csm-atelier
readonly atelier_dir=/home/csm-atelier
readonly projects_dir=/var/lib/csm-atelier/projets
readonly aider_version=0.86.2

usage() {
  cat <<'EOF'
crm-atelier preparer
crm-atelier nextcloud [--lecture]
crm-atelier gestion [--lecture]

Les copies sont dans /var/lib/csm-atelier/projets.
EOF
}

fail() { printf '%s\n' "$1" >&2; exit 1; }

as_atelier() {
  local command
  printf -v command '%q ' "$@"
  runuser -l "$atelier_user" -c "$command"
}

prepare_project() {
  local source=$1 name=$2 target stage
  target="$projects_dir/$name"
  if [[ -e "$target" ]]; then
    as_atelier git -C "$target" rev-parse --verify atelier >/dev/null ||
      fail "Copie existante à vérifier : $target"
    printf 'Copie conservée : %s\n' "$target"
    return
  fi

  git -C "$source" fetch origin main
  stage=$(mktemp -d "$projects_dir/.$name.XXXXXX")
  # Récupère uniquement les objets suivis dans la branche publiée, sans répertoire de production ni fichiers locaux.
  git -C "$stage" init -q
  git -C "$stage" fetch --no-tags "$source" refs/remotes/origin/main
  git -C "$stage" switch -q -c atelier FETCH_HEAD
  printf '\n.aider*\n' >> "$stage/.git/info/exclude"
  chown -hR "$atelier_user:$atelier_user" "$stage"
  mv -T "$stage" "$target"
}

main() {
  case "${1:-}" in
    -h|--help|'') usage; return ;;
    preparer|nextcloud|gestion) ;;
    *) usage >&2; exit 2 ;;
  esac
  [[ $EUID -eq 0 ]] || fail 'Lance crm-atelier depuis le terminal root du VPS.'
  if [[ $1 == preparer ]]; then
    [[ $# -eq 1 ]] || fail 'Utilisation : crm-atelier preparer.'
    if ! id "$atelier_user" >/dev/null 2>&1; then
      useradd -m -U -d "$atelier_dir" -s /bin/bash "$atelier_user"
    fi
    [[ $(getent passwd "$atelier_user" | cut -d: -f6) == "$atelier_dir" ]] ||
      fail 'Le compte csm-atelier utilise déjà un autre répertoire.'
    install -d -o root -g root -m 0755 /var/lib/csm-atelier "$projects_dir"
    prepare_project /root/easycrm nextcloud
    prepare_project /opt/csmtaksit gestion
    if [[ ! -x "$atelier_dir/venv/bin/aider" ]]; then
      local python
      python=$(readlink -f /home/csmtak11/wa-nextcloud/venv/bin/python)
      [[ -x "$python" ]] || fail 'Python 3.12 du relais introuvable.'
      as_atelier "$python" -m venv "$atelier_dir/venv"
      as_atelier "$atelier_dir/venv/bin/python" -m pip install "aider-chat==$aider_version"
    fi
    return
  fi

  [[ $# -eq 1 || ( $# -eq 2 && $2 == --lecture ) ]] || fail 'Option inconnue. Utilise --lecture pour le mode questions.'
  [[ -x "$atelier_dir/venv/bin/aider" ]] || fail 'Lance crm-atelier preparer.'
  local project="$projects_dir/$1" mode=diff command argument
  local -a args=(--model ollama_chat/qwen3:14b --no-auto-commits --no-dirty-commits --no-auto-test
    --no-auto-lint --no-suggest-shell-commands --no-check-update --no-analytics --no-detect-urls --no-gitignore
    --env-file /dev/null --map-tokens 2048)
  [[ -d "$project/.git" ]] || fail 'Copie de travail introuvable. Lance crm-atelier preparer.'
  [[ ${2:-} != --lecture ]] || mode=ask
  args+=(--chat-mode "$mode")
  for argument in AGENTS.md README.md; do
    if [[ -f "$project/$argument" ]]; then args+=(--read "$argument"); fi
  done
  curl -fsS --max-time 8 http://127.0.0.1:11435/api/tags >/dev/null ||
    fail 'Le tunnel Ollama sur le port 11435 ne répond pas.'
  printf -v command 'cd %q && exec env OLLAMA_API_BASE=http://127.0.0.1:11435 %q ' "$project" "$atelier_dir/venv/bin/aider"
  printf -v argument '%q ' "${args[@]}"
  runuser -l "$atelier_user" -c "$command$argument"
}
main "$@"
