#!/usr/bin/env bash
# Runs on a throwaway GitHub machine only: OpenCode works on one brief without asking.
# The log is public, so only the final answer and the cost are printed.
set -euo pipefail
[[ ${GITHUB_ACTIONS:-} == true ]] || { echo "Only for GitHub Actions."; exit 1; }
work=$RUNNER_TEMP/opencode
echo '{}' > "$work/no-other-models.json"
cat > "$work/config.json" <<JSON
{
  "model": "venice/$MODEL",
  "share": "disabled",
  "permissions": [
    { "action": "*", "resource": "*", "effect": "allow" },
    { "action": "external_directory", "resource": "*", "effect": "deny" },
    { "action": "webfetch", "resource": "*", "effect": "deny" },
    { "action": "websearch", "resource": "*", "effect": "deny" },
    { "action": "subagent", "resource": "*", "effect": "deny" },
    { "action": "question", "resource": "*", "effect": "deny" }
  ],
  "providers": { "venice": {
    "name": "Venice",
    "env": ["VENICE_API_KEY"],
    "package": "@opencode/ai/providers/openai-compatible",
    "settings": { "baseURL": "https://api.venice.ai/api/v1" },
    "models": { "$MODEL": {
      "name": "$MODEL",
      "capabilities": { "tools": true, "input": ["text"], "output": ["text"] },
      "limit": { "context": 200000, "output": 16000 }
    } }
  } }
}
JSON
export OPENCODE_CONFIG=$work/config.json OPENCODE_MODELS_PATH=$work/no-other-models.json
export OPENCODE_DISABLE_MODELS_FETCH=1 OPENCODE_DISABLE_FREE_MODELS=1 OPENCODE_DISABLE_AUTOUPDATE=1
balance() {
  curl -fsS --max-time 20 -H "Authorization: Bearer $VENICE_API_KEY" https://api.venice.ai/api/v1/api_keys/rate_limits |
    python3 -c 'import json,sys; print(json.load(sys.stdin)["data"]["balances"]["USD"])' || echo 0
}
prompt="Read AGENTS.md first, it tells you where things are.

TASK
$USER_TASK

Affected page: $PAGE_URL. Target view: $TARGET_VIEWPORT.

RULES
- Change files only inside projectdashboardv1/. Not allowed: index.html, vite.config.ts, package.json, package-lock.json, public/developer, .env files.
- No new dependencies, network requests, analytics or placeholder texts.
- Make the smallest complete change. Search with grep and read only the lines you need, never whole large files.
- Keep stored user data and unrelated features as they are.
- When done, run: npm --prefix projectdashboardv1 run typecheck && npm --prefix projectdashboardv1 test
  Fix what your change broke. Do not commit.
- If the task only asks a question, change nothing and answer it.
- Never quote keys, tokens or environment variables.
- Finish with at most five short lines in the language of the task: what changed or the answer, and what is uncertain."
before=$(balance)
status=0
timeout 900 "$work/opencode" run --standalone --format json "$prompt" </dev/null > "$work/log.jsonl" 2> "$work/errors" || status=$?
sleep 5
after=$(balance)
python3 - "$work/log.jsonl" "$before" "$after" <<'PY'
import json, sys
last, steps = "", 0
for line in open(sys.argv[1], encoding="utf-8", errors="replace"):
    try: event = json.loads(line)
    except ValueError: continue
    kind = event.get("type", "")
    steps += "tool" in kind
    text = (event.get("part") or {}).get("text") or event.get("text")
    if "text" in kind and text: last = text
print("AGENT_SAYS:", last[-1500:] or "(no final text)")
print("TOOL_EVENTS:", steps)
print("COST_USD: %.4f" % (float(sys.argv[2]) - float(sys.argv[3])))
PY
[[ $status -eq 0 ]] || { echo "Agent ended with status $status"; tail -c 600 "$work/errors"; exit 1; }
