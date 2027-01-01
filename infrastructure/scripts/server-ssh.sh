#!/usr/bin/env bash
# Runs in the workflow "Server action": copies the scripts to a temporary folder on the host and starts one listed action.
set -euo pipefail
action=${1:-}
case $action in status|agents-check|fix-codex-sandbox|hermes-fallback|restart-lifeos|restart-paperclip|connect-voice|connect-voice-finish|connect-analysis|connect-analysis-finish) ;; *) echo "Unknown action"; exit 2 ;; esac
[[ "$OVH_HOST" =~ ^[A-Za-z0-9][A-Za-z0-9.-]*$ ]]
[[ "$OVH_USER" =~ ^[a-zA-Z_][a-zA-Z0-9_-]*$ ]]
[[ "$OVH_PORT" =~ ^[0-9]{1,5}$ ]]
[[ "$OVH_DEPLOY_PATH" =~ ^/[A-Za-z0-9._/-]+$ ]]
[[ -n "$SSH_KEY" && -n "$HOST_KEYS" ]]
seal=${SEAL_KEY:-}
if [[ $action == connect-voice || $action == connect-analysis ]]; then [[ "$seal" =~ ^[A-Za-z0-9+/=]{300,1500}$ ]] || { echo "seal_key is missing"; exit 2; }; else seal=; fi
umask 077
d=$(mktemp -d)
trap 'rm -rf -- "$d"' EXIT
printf '%s\n' "$SSH_KEY" > "$d/key"
printf '%s\n' "$HOST_KEYS" > "$d/known_hosts"
# Travels inside the archive, so it appears in no command line.
if [[ $action == connect-analysis* ]]; then
  [[ -n "${LIFEOS_READ_KEY:-}" ]] || { echo "LIFEOS_READ_KEY=missing"; exit 1; }
  printf '%s' "$LIFEOS_READ_KEY" > "$d/lifeos-read-key"
  extra=(-C "$d" lifeos-read-key)
else
  extra=()
fi
unset SSH_KEY HOST_KEYS LIFEOS_READ_KEY
tar -czf - infrastructure/scripts infrastructure/paperclip "${extra[@]}" |
  ssh -T -o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=30 -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes \
    -o UserKnownHostsFile="$d/known_hosts" -i "$d/key" -p "$OVH_PORT" "$OVH_USER@$OVH_HOST" \
    "set -eu; umask 077; w=\$(mktemp -d); trap 'rm -rf -- \"\$w\"' EXIT; tar -xzf - -C \"\$w\"; LIFEOS_DEPLOY_ROOT='$OVH_DEPLOY_PATH' SEAL_KEY='$seal' bash \"\$w/infrastructure/scripts/server-action.sh\" '$action' </dev/null"
