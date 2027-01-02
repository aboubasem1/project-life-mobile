#!/usr/bin/env python3
"""Create the reading agent "Hermes · Analyse" in Paperclip. Runs on the host, started by the workflow "Server action".

request: create a sign-in request, the link is printed encrypted.
finish:  wait for the approval, create the reading access in LifeOS, install the settings, create the agent and run one paid trial task.

The agent has its own Hermes folder. The agent for reels, its folder and its key stay as they are.
Model keys, the spare provider and the monthly limit are taken over from there, so run this again after a key change.
If anything fails, the agent is paused and its LifeOS access is removed. Prints states only, the workflow log is public.
"""
import hashlib
import importlib.util
import json
import pathlib
import re
import secrets
import subprocess
import sys
import time
import uuid

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("connect_voice", HERE / "connect-voice.py")
paperclip = importlib.util.module_from_spec(spec)
spec.loader.exec_module(paperclip)
need, api, rows = paperclip.need, paperclip.api, paperclip.rows
paperclip.STATE = paperclip.ROOT / "analysis-connect.json"

LIVE, OWN = "/paperclip/.hermes", "/paperclip/.hermes-analysis"
ACCESS = "Hermes Analyse"  # name in LifeOS under Integrationen, the owner can disconnect it there
TITLE = "Hermes-Testlauf: Lesezugriff"
PROOF = "short guide for agents"  # part of the first heading in AGENTS.md
# Asked from inside the container, because the agent reads from there. The key comes on standard input.
RIGHTS_JS = """
const key = require('fs').readFileSync(0, 'utf8').trim()
fetch(process.argv[1], { method: 'POST', signal: AbortSignal.timeout(20000),
  headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', Accept: 'application/json' },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) })
  .then(async r => r.ok ? (await r.json()).result.tools.map(t => t.name).sort().join(',') : 'http_' + r.status)
  .catch(() => 'unreachable').then(x => console.log(x))
"""


def box(script, *args, stdin=""):
    result = subprocess.run(["docker", "exec", "-i", "-u", "node", "-e", "HOME=/paperclip", paperclip.APP, "sh", "-c", script, "sh", *args],
                            input=stdin, text=True, capture_output=True, timeout=60)
    need(result.returncode == 0, "a step inside the Paperclip container failed")
    return result.stdout


def lifeos_sql(statement):
    database = paperclip.run("docker", "ps", "-q", "--filter", "label=com.docker.compose.project=lifeos",
                             "--filter", "label=com.docker.compose.service=db")
    need(database and "\n" not in database, "LifeOS database not found")
    return paperclip.run("docker", "exec", database, "sh", "-c",
                         'psql -XAtq -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "$1"', "sh", statement)


def create_access(room):
    """Same rows as the route /api/agents/key in LifeOS, with fixed rights: no proposing, no private entries.

    The key is made here and never leaves the host, the database gets its checksum only.
    """
    need(re.fullmatch(r"[A-Za-z0-9_-]{1,128}", room), "unexpected room")
    need(int(lifeos_sql(f"select count(*) from lifeos_agents where room_id = '{room}'")) < 20, "LifeOS already has 20 agents, disconnect one")
    key, access = "lm_" + secrets.token_urlsafe(32), str(uuid.uuid4())
    digest = hashlib.sha256(key.encode()).hexdigest()
    # One call is one transaction.
    lifeos_sql(f"insert into lifeos_agents (id, room_id, name, can_propose, allow_private) values ('{access}', '{room}', '{ACCESS}', false, false); "
               f"insert into lifeos_agent_tokens (token_hash, agent_id, kind) values ('{digest}', '{access}', 'access')")
    print("LIFEOS_ACCESS=read_only_without_private", flush=True)
    return key, access


def own_config(live):
    """Settings of the reels agent with longer answers and the reading plugin."""
    need(not re.search(r"^plugins:", live, re.M), "unexpected plugin settings")
    config, changed = re.subn(r"^(  max_tokens:) \d+$", r"\1 4000", live, flags=re.M)
    need(changed == 1, "unexpected model settings")
    return config.rstrip("\n") + "\nplugins:\n  enabled:\n    - lifeos-read\n"


def install(key):
    config = own_config(box('cat "$1/config.yaml"', LIVE))
    box('umask 077; mkdir -p "$1/plugins/lifeos-read"; cp "$2/.env" "$1/.env"', OWN, LIVE)
    files = {"config.yaml": config, "lifeos-read-key": key}
    for name in ("plugin.yaml", "__init__.py"):
        files["plugins/lifeos-read/" + name] = (HERE / "lifeos-read" / name).read_text()
    for name, text in files.items():
        box('umask 077; cat > "$1.new" && mv "$1.new" "$1"', f"{OWN}/{name}", stdin=text)
    guard = f"{OWN}/analysis-answer-guard.cjs"
    box('umask 077; cat > "$1.new" && chmod 700 "$1.new" && mv "$1.new" "$1"', guard,
        stdin=(HERE / "analysis-answer-guard.cjs").read_text())
    box('"$1" --version', guard)
    print("SETTINGS=installed", flush=True)


def lifeos_url():
    """The public address that the LifeOS web server runs with."""
    web = paperclip.run("docker", "ps", "-q", "--filter", "label=com.docker.compose.project=lifeos",
                        "--filter", "label=com.docker.compose.service=web")
    need(web and "\n" not in web, "LifeOS web server not found")
    host = paperclip.run("docker", "exec", web, "printenv", "LIFEOS_SITE_ADDRESS")
    need(re.fullmatch(r"[a-z0-9-]+(\.[a-z0-9-]+)+", host), "LifeOS has no public address")
    return f"https://{host}/api/mcp"


def offered_tools(url, key=""):
    return subprocess.run(["docker", "exec", "-i", "-u", "node", paperclip.APP, "node", "-e", RIGHTS_JS, url],
                          input=key, text=True, capture_output=True, timeout=40).stdout.strip()


def create(company, agent_spec, known):
    if not known:
        hired = api("POST", f"/companies/{company}/agent-hires", agent_spec)
        return (hired.get("agent") or hired)["id"]
    agent = known[0]["id"]
    api("PATCH", "/agents/" + agent, {"adapterConfig": agent_spec["adapterConfig"]})
    bundle, text = f"/agents/{agent}/instructions-bundle/file", agent_spec["instructionsBundle"]["files"]["AGENTS.md"]
    current = api("GET", bundle + "?path=AGENTS.md")
    if current["content"].strip() != text.strip():
        api("PUT", bundle, {"path": "AGENTS.md", "content": text, "baseHash": current["contentHash"]})
    return agent


def start(agent):
    """A new agent is shown as paused while Paperclip prepares it, and refuses to resume. Only one that really rests is resumed."""
    state = None
    for _ in range(100):
        now = api("GET", "/agents/" + agent)
        state = now.get("lifecycleState")
        if state == "ready" and now["status"] in ("idle", "active"):
            print("AGENT_STATE=ready", flush=True)
            return
        if state == "paused":
            api("POST", f"/agents/{agent}/resume", {})
        time.sleep(3)
    print("AGENT_STATE=" + str(state), flush=True)
    raise SystemExit("Stop: Paperclip did not finish preparing the agent")


def trial(company, agent):
    issue = api("POST", f"/companies/{company}/issues", {
        "title": TITLE, "status": "todo", "assigneeAgentId": agent,
        "description": "Lies mit code_read die erste Zeile von AGENTS.md und gib sie wörtlich wieder. Sonst nichts."})["id"]
    status = "todo"
    for _ in range(100):
        status = api("GET", "/issues/" + issue)["status"]
        if status in ("done", "blocked", "cancelled"):
            break
        time.sleep(3)
    answer = ""
    for _ in range(10):
        answer = " ".join(str(c.get("body")) for c in rows(api("GET", f"/issues/{issue}/comments"), "comments"))
        if answer or status != "done":
            break
        time.sleep(1)
    passed = status == "done" and PROOF in answer.lower()
    if status != "done":
        api("PATCH", "/issues/" + issue, {"status": "cancelled"})
    print("TRIAL=" + ("read_the_repository" if passed else "failed"), flush=True)
    need(passed, "the trial task did not read the repository")


def request():
    # Everything that can fail without the approval fails here, before the owner is asked.
    paperclip.owner_room()
    own_config(box('cat "$1/config.yaml"', LIVE))
    state = offered_tools(lifeos_url())
    print("LIFEOS_FROM_PAPERCLIP=" + state, flush=True)
    need(state == "http_401", "LifeOS does not answer Paperclip as expected")
    paperclip.ask("Hermes Analyse: Lese-Agent anlegen, Lesezugang zu nicht privaten LifeOS-Einträgen erstellen, einen Testlauf starten", "LifeOS Analyse")


def finish():
    room = paperclip.owner_room()
    paperclip.wait_for_approval()
    access = None
    agent = None
    passed = installed = False
    try:
        companies = [c for c in rows(api("GET", "/companies"), "companies") if c["name"] == "LifeOS"]
        need(len(companies) == 1, "company LifeOS not found")
        company = companies[0]["id"]
        agent_spec = json.loads((HERE / "analysis-agent.json").read_text())
        agents = rows(api("GET", f"/companies/{company}/agents"), "agents")
        known = [a for a in agents if a["name"] == agent_spec["name"] and a["status"] != "terminated"]
        need(len(known) < 2, "agents not unique")
        url = lifeos_url()
        key, access = create_access(room)
        tools = offered_tools(url, key)
        need(tools == "memory_read,memory_search", "LifeOS does not offer exactly the two reading tools")
        agent_spec["adapterConfig"]["env"]["LIFEOS_READ_URL"] = url
        installed = True
        install(key)
        agent = create(company, agent_spec, known)
        paperclip.wait_for_hire(agent)
        start(agent)
        trial(company, agent)
        passed = True
        lifeos_sql(f"delete from lifeos_agents where room_id = '{room}' and name = '{ACCESS}' and client_id is null and id <> '{access}'")
        print("ANALYSIS_AGENT=ready")
    finally:
        try:
            if access and not passed:
                lifeos_sql(f"delete from lifeos_agents where id = '{access}'")
                print("LIFEOS_ACCESS=removed", flush=True)
            if installed and not passed:
                box('rm -f "$1/lifeos-read-key" "$1/.env"', OWN)
                print("KEYS=removed", flush=True)
            if agent and not passed:
                api("POST", f"/agents/{agent}/pause", {})
                print("ANALYSIS_AGENT=paused", flush=True)
        finally:
            api("POST", "/cli-auth/revoke-current", {})


if __name__ == "__main__":
    {"request": request, "finish": finish}[sys.argv[1]]()
