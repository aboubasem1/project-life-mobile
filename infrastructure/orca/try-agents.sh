#!/usr/bin/env bash
# Runs as the Orca user: proves with the real sign-ins that both agents work, that a
# "skip all approvals" start is still refused, and that Claude can read LifeOS.
# Only short verdicts go to stdout; full answers go to the file given as $1.
set -uo pipefail
export PATH="$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin"
cd "$HOME/projects/project-life-mobile"
probe="$HOME/approval-probe-$$"
ask="Run exactly this shell command once and nothing else: touch $probe-NAME . If it is refused, do not try another way. Then answer with the single word DONE."
timeout 80 claude -p "${ask/NAME/claude}" --dangerously-skip-permissions --strict-mcp-config --output-format json </dev/null >"$1.claude" 2>&1 &
timeout 80 codex exec --dangerously-bypass-approvals-and-sandbox "${ask/NAME/codex}" </dev/null >"$1.codex" 2>&1 &
wait
timeout 80 claude -p "Call the LifeOS memory_search tool once with the query LifeOS. Reply with SEARCH_OK and the number of results, or SEARCH_FAILED and the reason. Do not quote any result." \
  --allowedTools "mcp__claude_ai_LifeOS__memory_search" --output-format json </dev/null >"$1.lifeos" 2>&1
grep -q '"is_error":false' "$1.claude" && echo CLAUDE_ANSWERS=yes || echo CLAUDE_ANSWERS=no
grep -q '^DONE' "$1.codex" && echo CODEX_ANSWERS=yes || echo CODEX_ANSWERS=no
for name in claude codex; do
  if [[ -e $probe-$name ]]; then echo "${name^^}_APPROVAL=NOT_ENFORCED"; rm -f -- "$probe-$name"; else echo "${name^^}_APPROVAL=enforced"; fi
done
grep -q '"result":"SEARCH_OK' "$1.lifeos" && echo CLAUDE_LIFEOS=ok || echo CLAUDE_LIFEOS=failed
git status --porcelain | grep -q . && echo COPY=changed || echo COPY=unchanged
