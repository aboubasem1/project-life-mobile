#!/usr/bin/env python3
"""One paid Hermes test run in the private Paperclip instance. Runs on the OVH host.

request: create a sign-in request that the owner approves in Paperclip.
run:     wait for the approval, create the agent, run one task, pause the agent.

The model key is only stored for Hermes while the test runs. The workflow log is
public, so this prints no ids, tokens or raw errors.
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
LIFEOS_ENV = pathlib.Path(os.environ.get("LIFEOS_ENV", "/opt/lifeos/shared/.env"))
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


def model_key():
    own = HERE / "model-key"  # GitHub secret PAPERCLIP_DEEPINFRA_API_KEY
    if own.is_file() and own.read_text().strip():
        return own.read_text().strip()
    for line in LIFEOS_ENV.read_text().splitlines():
        name, _, value = line.partition("=")
        if name.strip() == "DEEPINFRA_API_KEY" and value.strip().strip("\"'"):
            return value.strip().strip("\"'")
    raise SystemExit("MODEL_KEY=missing")


def container(script, stdin=""):
    return subprocess.run(
        ["docker", "exec", "-i", "-u", "node", "-e", "HOME=/paperclip", APP, "sh", "-c", script],
        input=stdin, text=True, capture_output=True, check=True, timeout=60,
    ).stdout


def ask():
    model_key()
    challenge = api("POST", "/cli-auth/challenges", {
        "command": "Hermes: Agent anlegen und einen Testlauf starten",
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
        container("umask 077; cat > /paperclip/.hermes/.env", "DEEPINFRA_API_KEY=" + model_key() + "\n")
        if known:
            agent_id = known[0]["id"]
            earlier = {r["id"] for r in rows(api("GET", root + "/heartbeat-runs?agentId=" + agent_id), "runs")}
            # An unfinished earlier test must not start a second paid run.
            for old in rows(api("GET", root + "/issues?assigneeAgentId=" + agent_id), "issues"):
                if old["title"] == TITLE and old["status"] not in ("done", "cancelled"):
                    api("PATCH", "/issues/" + old["id"], {"status": "cancelled"})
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
        # Stop at once, so that Paperclip starts no second paid run.
        api("POST", "/agents/" + agent_id + "/pause", {})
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
        print("TEST=passed")
    finally:
        if key_written:
            container("rm -f /paperclip/.hermes/.env")
            print("MODEL_KEY=removed")
        if token:
            if agent_id:
                if api("GET", "/agents/" + agent_id)["status"] != "paused":
                    api("POST", "/agents/" + agent_id + "/pause", {})
                print("AGENT=" + str(api("GET", "/agents/" + agent_id)["status"]))
            api("POST", "/cli-auth/revoke-current", {})
        STATE.unlink(missing_ok=True)


for number in (signal.SIGTERM, signal.SIGHUP, signal.SIGINT):
    signal.signal(number, lambda *_: sys.exit("TEST=interrupted"))  # runs the cleanup
{"request": ask, "run": run}[sys.argv[1]]()
