#!/usr/bin/env bash
# release.sh [COUNT]: puts the last COUNT commits (default 1) of the branch on main, waits for the deployment and prints the live check.
# Run all checks before. The deployment saves the database first and goes back to the old version on failure.
# DRY=1 stops before the push.
set -euo pipefail
repo=aboubasem1/project-life-mobile
count=${1:-1}
[[ $count =~ ^[1-9]$ ]] || { echo "COUNT must be 1 to 9."; exit 2; }
head=$(git rev-parse HEAD)
[[ -z $(git status --porcelain --untracked-files=no) ]] || { echo "Commit your changes first."; exit 1; }
git fetch -q origin main
tree=$(mktemp -d)
trap 'git worktree remove --force "$tree" 2>/dev/null || true' EXIT
git worktree add -q --detach "$tree" origin/main
git -C "$tree" cherry-pick "$head~$count..$head" >/dev/null
git -C "$tree" diff --stat origin/main HEAD | cat
[[ -z ${DRY:-} ]] || { echo "Dry run: nothing pushed."; exit 0; }
git -C "$tree" push -q origin HEAD:main
sha=$(git -C "$tree" rev-parse HEAD)
run=
for _ in $(seq 1 70); do
  [[ -n $run ]] || run=$(gh api "repos/$repo/actions/runs?head_sha=$sha" --jq '.workflow_runs[]|select(.name=="Deploy OVH")|.id')
  [[ -z $run ]] || state=$(gh api "repos/$repo/actions/runs/$run" --jq '.status + " " + (.conclusion // "")')
  [[ ${state:-} != completed* ]] || break
  sleep 8
done
echo "Deployment: ${state:-not started}"
job=$(gh api "repos/$repo/actions/runs/$run/jobs" --jq '.jobs[]|select(.name=="deploy")|.id')
gh api "repos/$repo/actions/jobs/$job/logs" | cut -c30- | grep -E "backup verified|Backup::|Database backup|Off-server|healthy at|restoring|BROKEN|ree model|::error|nothing was paid" | cut -c1-400
[[ ${state:-} == "completed success" ]]
