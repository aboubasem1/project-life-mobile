#!/usr/bin/env bash
# Runs on a throwaway GitHub machine only: a coding agent works on one brief without asking.
# ENGINE=venice costs Venice credit. ENGINE=abo uses the owner's plans: Claude first, OpenCode Go
# when Claude is not set up, at its limit or failing. It never falls back to paid credit.
# The log is public, so only the final answer and the usage are printed.
set -euo pipefail
[[ ${GITHUB_ACTIONS:-} == true ]] || { echo "Only for GitHub Actions."; exit 1; }
work=$RUNNER_TEMP/opencode
go_model=glm-5.4
prompt="Read AGENTS.md first, it tells you where things are.

TASK
$USER_TASK

Affected page: $PAGE_URL. Target view: $TARGET_VIEWPORT.

RULES
- You may change the app and the server. Not allowed: .github/, infrastructure/, Docker files, package.json, lock files, projectdashboardv1/public/developer, .env and .npmrc files.
- No new dependencies, analytics or placeholder texts.
- Make the smallest complete change. Search with grep and read only the lines you need, never whole large files.
- Keep stored user data and unrelated features as they are. Never weaken sign-in, privacy or budget rules.
- When done, run: npm --prefix projectdashboardv1 run typecheck && npm --prefix projectdashboardv1 test
  Fix what your change broke. Do not commit.
- If the task only asks a question, change nothing and answer it.
- Never quote keys, tokens or environment variables.
- Finish with at most five short lines in the language of the task: what changed or the answer, and what is uncertain."

# Reads the final answer. Both programs can report an error and still end with status 0.
report() {
  python3 - "$1" "$work/log.jsonl" "$2" <<'PY'
import json, sys
engine, path, cost = sys.argv[1:]
last, steps, failed = "", 0, False
for line in open(path, encoding="utf-8", errors="replace"):
    try: event = json.loads(line)
    except ValueError: continue
    if not isinstance(event, dict): continue
    kind = event.get("type", "")
    if engine == "claude":
        if kind == "result":
            last, steps, failed = event.get("result") or "", event.get("num_turns", 0), bool(event.get("is_error"))
        continue
    failed |= kind == "error"
    steps += "tool" in kind
    text = (event.get("part") or {}).get("text") or event.get("text")
    if "text" in kind and text: last, failed = text, False
if failed or not last: sys.exit(1)
print("ENGINE:", engine)
print("AGENT_SAYS:", last[-1500:])
print("TOOL_EVENTS:", steps)
print("COST_USD:", cost)
PY
}

run_claude() {
  npm install --silent --no-audit --no-fund --prefix "$RUNNER_TEMP/claude" @anthropic-ai/claude-code@2.1.352 || return 1
  env -u GO_KEY -u VENICE_API_KEY timeout 1800 "$RUNNER_TEMP/claude/node_modules/.bin/claude" -p "$prompt" --output-format json \
    --dangerously-skip-permissions --no-session-persistence --strict-mcp-config --disallowedTools WebFetch WebSearch Agent \
    </dev/null > "$work/log.jsonl" 2> "$work/errors" || return 1
  report claude "plan"
}

run_opencode() { # provider, name, address, model, key variable
  echo '{}' > "$work/no-other-models.json"
  cat > "$work/config.json" <<JSON
{
  "model": "$1/$4",
  "share": "disabled",
  "permissions": [
    { "action": "*", "resource": "*", "effect": "allow" },
    { "action": "external_directory", "resource": "*", "effect": "deny" },
    { "action": "webfetch", "resource": "*", "effect": "deny" },
    { "action": "websearch", "resource": "*", "effect": "deny" },
    { "action": "subagent", "resource": "*", "effect": "deny" },
    { "action": "question", "resource": "*", "effect": "deny" }
  ],
  "providers": { "$1": {
    "name": "$2",
    "package": "@opencode/ai/providers/openai-compatible",
    "settings": { "baseURL": "$3", "apiKey": "{env:$5}" },
    "headers": { "x-opencode-session": "ses_$(cat /proc/sys/kernel/random/uuid)" },
    "models": { "$4": {
      "name": "$4",
      "capabilities": { "tools": true, "input": ["text"], "output": ["text"] },
      "limit": { "context": 200000, "output": 16000 }
    } }
  } }
}
JSON
  env -u CLAUDE_CODE_OAUTH_TOKEN OPENCODE_CONFIG="$work/config.json" OPENCODE_MODELS_PATH="$work/no-other-models.json" \
    OPENCODE_DISABLE_MODELS_FETCH=1 OPENCODE_DISABLE_FREE_MODELS=1 OPENCODE_DISABLE_AUTOUPDATE=1 \
    timeout 1800 "$work/opencode" run --standalone --format json "$prompt" </dev/null > "$work/log.jsonl" 2> "$work/errors"
}

balance() {
  curl -fsS --max-time 20 -H "Authorization: Bearer $VENICE_API_KEY" https://api.venice.ai/api/v1/api_keys/rate_limits |
    python3 -c 'import json,sys; print(json.load(sys.stdin)["data"]["balances"]["USD"])' || echo 0
}

if [[ ${ENGINE:-venice} == venice ]]; then
  before=$(balance)
  status=0
  run_opencode venice Venice https://api.venice.ai/api/v1 "$MODEL" VENICE_API_KEY || status=$?
  sleep 5
  cost=$(python3 -c 'import sys; print("%.4f" % (float(sys.argv[1]) - float(sys.argv[2])))' "$before" "$(balance)")
  if [[ $status -eq 0 ]] && report venice "$cost"; then exit 0; fi
else
  if [[ -n ${CLAUDE_CODE_OAUTH_TOKEN:-} ]]; then
    if run_claude; then exit 0; fi
    echo "::warning::Claude did not finish, trying OpenCode Go"
    # Start again from a clean copy, half a change is worse than none.
    git reset -q --hard && git clean -qfd
  fi
  [[ -n ${GO_KEY:-} ]] || { echo "::error::No plan available: OPENCODE_GO_API_KEY is missing"; exit 1; }
  if run_opencode go "OpenCode Go" https://opencode.ai/inference/go/openai/v1 "$go_model" GO_KEY && report go "plan"; then exit 0; fi
fi
echo "::error::The agent did not finish"
tail -c 600 "$work/errors"
exit 1
