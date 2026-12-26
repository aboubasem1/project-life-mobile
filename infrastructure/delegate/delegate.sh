#!/usr/bin/env bash
# delegate.sh start NAME BRIEF_FILE [strong]  hand a small task to OpenCode with Venice on GitHub
# delegate.sh result NAME                     wait, then show the agent's answer, the cost and the diff size
# The brief is public. It costs Venice credit. REF chooses the branch to start from, default main.
set -euo pipefail
repo=aboubasem1/project-life-mobile
flow=repos/$repo/actions/workflows/ai-change.yml
id=chg-${2:?name missing}
[[ $id =~ ^chg-[a-z0-9-]{8,64}$ ]] || { echo "NAME needs 8 to 64 characters: a-z, 0-9, -"; exit 2; }
find_run() { gh api "$flow/runs?event=workflow_dispatch&per_page=30" --jq "[.workflow_runs[]|select(.display_title==\"AI change $id\")][0].id // empty"; }
case $1 in
start)
  [[ -z $(find_run) ]] || { echo "This name was used before."; exit 2; }
  model=z-ai-glm-5-3-flash; [[ ${4:-} != strong ]] || model=deepseek-v4-pro-0813
  gh api -X POST "$flow/dispatches" -f ref="${REF:-main}" -f "inputs[request_id]=$id" -F "inputs[task]=@$3" \
    -f 'inputs[viewport]=all' -f "inputs[model]=$model" -F 'inputs[open_pr]=false'
  echo "Started $id with $model" ;;
result)
  for _ in $(seq 1 "${TRIES:-55}"); do
    run=$(find_run); [[ -z $run ]] || state=$(gh api "repos/$repo/actions/runs/$run" --jq '.status + " " + (.conclusion // "")')
    [[ ${state:-} != completed* ]] || break
    sleep 10
  done
  echo "Run: ${state:-not found}"
  [[ -n ${run:-} ]] || exit 1
  gh api "repos/$repo/actions/runs/$run/jobs" --jq '.jobs[]|[.id,.name,.conclusion]|@tsv' | while read -r job name end; do
    echo "$name: $end"
    if [[ $name == change ]]; then gh api "repos/$repo/actions/jobs/$job/logs" | cut -c30- | sed -n '/^AGENT_SAYS:/,/^COST_USD:/p'
    elif [[ $end == failure ]]; then gh api "repos/$repo/actions/jobs/$job/logs" | cut -c30- | grep -E "##\[error\]|error TS|FAIL|Blocked" | head -15; fi
  done
  if git fetch -q origin "ai/$id" 2>/dev/null; then git diff --stat "FETCH_HEAD~1" FETCH_HEAD; echo "Review: git diff FETCH_HEAD~1 FETCH_HEAD"; fi ;;
*) echo "start or result"; exit 2 ;;
esac
