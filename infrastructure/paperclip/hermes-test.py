#!/usr/bin/env python3
"""Switch Hermes on in the private Paperclip instance. Runs on the OVH host.

request: create a sign-in request that the owner approves in Paperclip.
run:     wait for the approval, create or update the agent and run one task.
         Hermes stays on after a passed test. Otherwise it is paused and loses its keys.

The model key must have its own spending limit at OpenRouter, because neither LifeOS
nor Paperclip counts these costs. The workflow log is public, so this prints no ids,
tokens or raw errors.
"""
import json
import os
import pathlib
import signal
import subprocess
import sys
import time
from urllib import error, parse, request

BASE = "http://127.0.0.1:3100/api"
APP = "lifeos-paperclip-pilot-paperclip-1"
HERE = pathlib.Path(__file__).resolve().parent
STATE = pathlib.Path.home() / ".local/share/lifeos-paperclip-pilot/hermes-test.json"
MAX_LIMIT_USD = 15
KEY_INFO = os.environ.get("OPENROUTER_KEY_INFO", "https://openrouter.ai/api/v1/key")
TITLE = "Hermes-Testlauf: Wissenskarte"
BODY = (
    "Quelle: Testtext, kein echtes Reel.\n\nTranskript: Wir testen eine Kühltasche mit Kühlakkus. "
    "Bei 30 Grad Außentemperatur blieb es innen sechs Stunden unter acht Grad. "
    "Beim nächsten Versuch wollen wir die Innentemperatur alle zehn Minuten messen."
)
token = None


def api(method, path, payload=None):
    headers = {"Accept": "application/json", "Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    data = None if payload is None else json.dumps(payload).encode()
    try:
        with request.urlopen(request.Request(BASE + path, data, headers, method=method), timeout=20) as response:
            raw = response.read()
            return json.loads(raw) if raw else {}
    except error.HTTPError as problem:
        print("HTTP", problem.code, method, path.split("?")[0].split("/")[-1], flush=True)
        raise SystemExit("TEST=api_error") from None


def rows(value, key):
    return value if isinstance(value, list) else value.get(key) or value.get("items") or []


def secret(name):
    # LifeOS copies its key together with the word "Bearer".
    value = (HERE / name).read_text().strip().removeprefix("Bearer ").strip()
    if not value:
        raise SystemExit(name.upper() + "=missing")
    if any(c.isspace() for c in value):
        raise SystemExit(name.upper() + "=invalid")
    return value


def model_key():
    key = secret("model-key")
    try:
        with request.urlopen(request.Request(KEY_INFO, headers={"Authorization": "Bearer " + key}), timeout=20) as response:
            info = json.loads(response.read())["data"]
    except error.HTTPError as problem:
        shape = "openrouter" if key.startswith("sk-or-") else "not_openrouter"
        raise SystemExit("MODEL_KEY=refused_by_openrouter http=" + str(problem.code) + " format=" + shape) from None
    except error.URLError:
        raise SystemExit("MODEL_KEY=openrouter_unreachable") from None
    limit = info.get("limit")
    if not isinstance(limit, (int, float)) or not 0 < limit <= MAX_LIMIT_USD:
        raise SystemExit("MODEL_KEY=needs_limit_up_to_" + str(MAX_LIMIT_USD) + "_usd")
    print("LIMIT_USD=" + str(limit), "RESET=" + str(info.get("limit_reset")), "LEFT_USD=" + str(round(info.get("limit_remaining") or 0, 4)))
    return key


def container(script, stdin=""):
    return subprocess.run(
        ["docker", "exec", "-i", "-u", "node", "-e", "HOME=/paperclip", APP, "sh", "-c", script],
        input=stdin, text=True, capture_output=True, check=True, timeout=60,
    ).stdout


# Asked from inside the container, because Hermes hands over its cards from there.
LIFEOS_CHECK = r"""
let key = require("fs").readFileSync(0, "utf8").trim()
if (!/^lm_[A-Za-z0-9_-]{43}$/.test(key)) { console.log("wrong_format"); process.exit() }
fetch(process.argv[1], { method: "POST", signal: AbortSignal.timeout(20000),
  headers: { Authorization: "Bearer " + key, "Content-Type": "application/json", Accept: "application/json" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) })
  .then(async r => {
    if (!r.ok) return "http_" + r.status
    return (await r.json()).result.tools.some(t => t.name === "memory_propose") ? "ok" : "may_not_propose"
  }).catch(e => "unreachable_" + (e.cause?.code ?? e.name)).then(x => console.log(x))
"""


def lifeos_key():
    key = secret("lifeos-key")
    spec = json.loads((HERE / "hermes-reels-agent.json").read_text())
    state = subprocess.run(
        ["docker", "exec", "-i", "-u", "node", APP, "node", "-e", LIFEOS_CHECK, spec["adapterConfig"]["env"]["LIFEOS_MCP_URL"]],
        input=key, text=True, capture_output=True, timeout=40).stdout.strip()
    print("LIFEOS_KEY=" + (state or "check_failed"), flush=True)
    if state != "ok":
        raise SystemExit(1)


def ask():
    model_key()
    lifeos_key()
    challenge = api("POST", "/cli-auth/challenges", {
        "command": "Hermes: einschalten und einen Testlauf starten",
        "clientName": "LifeOS Hermes Test", "requestedAccess": "board",
    })
    assert challenge["approvalPath"].startswith("/cli-auth/")
    STATE.touch(mode=0o600)
    STATE.write_text(json.dumps(challenge))
    sealed = subprocess.run(
        ["openssl", "pkeyutl", "-encrypt", "-pubin", "-inkey", str(HERE / "approval.pub.pem"),
         "-pkeyopt", "rsa_padding_mode:oaep", "-pkeyopt", "rsa_oaep_md:sha256"],
        input=challenge["approvalPath"].encode(), capture_output=True, check=True).stdout
    import base64
    print("APPROVAL=" + base64.b64encode(sealed).decode())


def run():
    global token
    challenge = json.loads(STATE.read_text())
    agent_id = None
    key_written = False
    passed = False
    try:
        poll = challenge["pollPath"] + "?token=" + parse.quote(challenge["token"], safe="")
        while True:
            status = api("GET", poll)["status"]
            if status == "approved":
                break
            if status in ("expired", "cancelled"):
                raise SystemExit("APPROVAL=" + status)
            time.sleep(5)
        print("APPROVAL=approved", flush=True)
        token = challenge["boardApiToken"]
        companies = [c for c in rows(api("GET", "/companies"), "companies") if c["name"] == "LifeOS"]
        assert len(companies) == 1
        root = "/companies/" + companies[0]["id"]
        spec = json.loads((HERE / "hermes-reels-agent.json").read_text())
        known = [a for a in rows(api("GET", root + "/agents"), "agents") if a["name"] == spec["name"]]
        assert len(known) < 2

        key_written = True
        container("umask 077; cat > /paperclip/.hermes/.env", "OPENROUTER_API_KEY=" + model_key() + "\n")
        container("umask 077; cat > /paperclip/.hermes/lifeos-key", secret("lifeos-key"))
        if known:
            agent_id = known[0]["id"]
            earlier = {r["id"] for r in rows(api("GET", root + "/heartbeat-runs?agentId=" + agent_id), "runs")}
            # An unfinished earlier test must not start a second paid run.
            for old in rows(api("GET", root + "/issues?assigneeAgentId=" + agent_id), "issues"):
                if old["title"] == TITLE and old["status"] not in ("done", "cancelled"):
                    api("PATCH", "/issues/" + old["id"], {"status": "cancelled"})
            api("PATCH", "/agents/" + agent_id, {"adapterConfig": spec["adapterConfig"]})
            bundle = "/agents/" + agent_id + "/instructions-bundle/file"
            text = spec["instructionsBundle"]["files"]["AGENTS.md"]
            current = api("GET", bundle + "?path=AGENTS.md")
            if current["content"].strip() != text.strip():
                api("PUT", bundle, {"path": "AGENTS.md", "content": text, "baseHash": current["contentHash"]})
            api("POST", "/agents/" + agent_id + "/resume", {})
        else:
            earlier = set()
            hired = api("POST", root + "/agent-hires", spec)
            agent_id = (hired.get("agent") or hired)["id"]
        for _ in range(30):
            agent = api("GET", "/agents/" + agent_id)
            if agent.get("lifecycleState") == "ready" and agent["status"] in ("idle", "active"):
                break
            time.sleep(2)
        else:
            raise SystemExit("AGENT=not_ready state=" + str(agent.get("lifecycleState")))
        print("AGENT=ready", flush=True)

        issue = {"title": TITLE, "description": BODY, "status": "todo", "assigneeAgentId": agent_id}
        for project in rows(api("GET", root + "/projects"), "projects"):
            if project["name"] == "Reels und Wissen":
                issue["projectId"] = project["id"]
        issue_id = api("POST", root + "/issues", issue)["id"]
        started = time.time()
        result = None
        while time.time() - started < 170:
            runs = [r for r in rows(api("GET", root + "/heartbeat-runs?agentId=" + agent_id), "runs") if r["id"] not in earlier]
            finished = [r for r in runs if r["status"] in ("succeeded", "failed", "timed_out", "cancelled")]
            if finished:
                result = finished[-1]
                break
            time.sleep(1)
        print("RUN=" + (result["status"] if result else "timeout"), "seconds=" + str(round(time.time() - started)))
        final = api("GET", "/issues/" + issue_id)["status"]
        print("TASK=" + final)
        runs = rows(api("GET", root + "/heartbeat-runs?agentId=" + agent_id), "runs")
        print("RUNS_STARTED=" + str(sum(1 for r in runs if r["id"] not in earlier and r.get("startedAt"))))
        if result and result["status"] == "succeeded" and final == "done":
            for _ in range(10):
                comments = rows(api("GET", "/issues/" + issue_id + "/comments"), "comments")
                if comments:
                    break
                time.sleep(1)
            print("CARD_BEGIN\n" + "\n".join(c["body"] for c in comments) + "\nCARD_END")
        else:
            print("TEST=failed", str((result or {}).get("errorCode")))
        usage = container(
            "python3 -c \"import sqlite3;c=sqlite3.connect('file:/paperclip/.hermes/state.db?mode=ro',uri=True);"
            "print(c.execute('select input_tokens,output_tokens from sessions order by started_at desc limit 1').fetchone())\"")
        print("TOKENS_IN_OUT=" + usage.strip())
        if final != "done":
            raise SystemExit(1)
        log = json.dumps(api("GET", "/heartbeat-runs/" + result["id"] + "/log?limitBytes=200000"))
        print("LIFEOS=" + ("proposed" if "LIFEOS=proposed" in log else "not_proposed"))
        passed = "LIFEOS=proposed" in log
        print("TEST=" + ("passed" if passed else "failed"))
        if not passed:
            raise SystemExit(1)
    finally:
        if key_written and not passed:
            container("rm -f /paperclip/.hermes/.env /paperclip/.hermes/lifeos-key")
            print("KEYS=removed")
        if token:
            if agent_id:
                if not passed and api("GET", "/agents/" + agent_id)["status"] != "paused":
                    api("POST", "/agents/" + agent_id + "/pause", {})
                print("AGENT=" + str(api("GET", "/agents/" + agent_id)["status"]))
            api("POST", "/cli-auth/revoke-current", {})
        STATE.unlink(missing_ok=True)


for number in (signal.SIGTERM, signal.SIGHUP, signal.SIGINT):
    signal.signal(number, lambda *_: sys.exit("TEST=interrupted"))  # runs the cleanup
{"request": ask, "run": run}[sys.argv[1]]()
