#!/usr/bin/env bash
# server.sh ACTION   run one listed action on the host through GitHub, no SSH key needed.
# Actions: status, cleanup-preview (counts unused sync rooms and uploads; changes nothing), cleanup-remove (backup, then removes the rooms, only in the approved number), old-store-check (is anything only in the old Upstash store; changes nothing), agents-check (Orca command, sign-ins, bots; changes nothing), bots-check (Orca bots and their agents; changes nothing), yo-claude and yo-codex (agent of the Orca bot YO), yo-auto-check (changes nothing), yo-auto-on and yo-auto-off (automatic switch at a usage limit), autonomy-check (changes nothing), autonomy-on and autonomy-off (Claude in Orca works in its project without asking), gate-check (changes nothing), gate-on and gate-off (coding jobs from YO in LifeOS), fix-codex-sandbox, connect-swarm, hermes-fallback, restart-lifeos, restart-paperclip, connect-voice and connect-analysis (print a link that the owner approves, then wait).
set -euo pipefail
repo=repos/aboubasem1/project-life-mobile
action=${1:?status, cleanup-preview, cleanup-remove, old-store-check, agents-check, bots-check, yo-claude, yo-codex, yo-auto-check, yo-auto-on, yo-auto-off, autonomy-check, autonomy-on, autonomy-off, gate-check, gate-on, gate-off, fix-codex-sandbox, connect-swarm, hermes-fallback, restart-lifeos, restart-paperclip, connect-voice or connect-analysis}
id=$(date +%s)-$RANDOM
d=$(mktemp -d)
trap 'rm -rf -- "$d"' EXIT
args=()
if [[ $action == connect-voice || $action == connect-analysis ]]; then
  openssl genpkey -quiet -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out "$d/key"
  args=(-f "inputs[seal_key]=$(openssl pkey -in "$d/key" -pubout | base64 -w0)")
fi
gh api -X POST "$repo/actions/workflows/server-action.yml/dispatches" -f ref=main -f "inputs[action]=$action" -f "inputs[request_id]=$id" "${args[@]}"
run=
for _ in $(seq 1 24); do
  sleep 5
  run=$(gh api "$repo/actions/workflows/server-action.yml/runs?per_page=20" --jq "[.workflow_runs[]|select(.display_title==\"Server action $action $id\")][0].id // empty")
  [[ -z $run ]] || break
done
[[ -n $run ]] || { echo "The run did not start."; exit 1; }
show() { # job name: wait for its end, print the states
  local job= state=
  for _ in $(seq 1 320); do
    read -r job state < <(gh api "$repo/actions/runs/$run/jobs" --jq ".jobs[]|select(.name==\"$1\")|\"\(.id) \(.conclusion // \"-\")\"") || true
    [[ -z $state || $state == - ]] || break
    sleep 5
  done
  gh api "$repo/actions/jobs/$job/logs" | cut -c30- | grep -E '^([A-Z_a-z]+=|Stop:|Paperclip |Going |OpenCode |Settings )' > "$d/out" || true
  grep -v '^APPROVAL=' "$d/out" || true
  [[ $state == success ]] || { echo "Job $1: ${state:-not found}"; exit 1; }
}
show action
if [[ $action == connect-voice || $action == connect-analysis ]]; then
  echo "Approve in Paperclip within ten minutes, then approve the new agent under approvals. Path: $(sed -n 's/^APPROVAL=//p' "$d/out" | base64 -d | openssl pkeyutl -decrypt -inkey "$d/key" -pkeyopt rsa_padding_mode:oaep -pkeyopt rsa_oaep_md:sha256)"
  show approved
fi
