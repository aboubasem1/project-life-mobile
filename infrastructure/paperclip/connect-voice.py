#!/usr/bin/env python3
"""Connect LifeOS voice jobs to the private Paperclip instance. Runs on the host, started by the workflow "Server action".

request: join Paperclip to the network and create a sign-in request, the link is printed encrypted.
finish:  wait for the approval, then create the agent and its key and store the settings.

It joins Paperclip to the network lifeos-agents, asks the owner for approval in Paperclip,
creates the agent "LifeOS Voice" with a key, resumes the OpenCode agent and stores the
settings in the protected LifeOS environment. The key never leaves the host.
The workflow log is public, so no ids, names of hosts or keys are printed.
"""
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import time
import base64
from urllib import error, parse, request

BASE = os.environ.get("PAPERCLIP_BASE", "http://127.0.0.1:3100/api")
APP = "lifeos-paperclip-pilot-paperclip-1"
HERE = pathlib.Path(__file__).resolve().parent
ROOT = pathlib.Path.home() / ".local/share/lifeos-paperclip-pilot"
ENV_FILE = pathlib.Path(os.environ.get("LIFEOS_ENV_FILE", "/opt/lifeos/shared/.env"))
STATE = pathlib.Path(os.environ.get("VOICE_STATE", ROOT / "voice-connect.json"))
VOICE = "LifeOS Voice"
CODER = "OpenCode Go · Engineering"
NAMES_JS = """
const fs = require('fs'); let names = process.env.PAPERCLIP_ALLOWED_HOSTNAMES?.split(',')
if (!names) try { names = JSON.parse(fs.readFileSync((process.env.PAPERCLIP_HOME || '/paperclip') + '/instances/default/config.json')).server.allowedHostnames } catch {}
console.log([...new Set((names ?? []).map(n => n.trim()).filter(n => n && n !== 'paperclip'))].join(',') || 'localhost')
"""
HASH_JS = """
let key = ''; try { key = require('fs').readFileSync('/paperclip/.hermes/lifeos-key', 'utf8').trim() } catch {}
console.log(key ? require('crypto').createHash('sha256').update(key).digest('hex') : 'missing')
"""
token = None


def run(*command, **options):
    result = subprocess.run(command, text=True, capture_output=True, **options)
    if result.returncode:
        raise SystemExit("Stop: " + command[0] + " failed")  # no details, the log is public
    return result.stdout.strip()


def need(condition, text):
    if not condition:
        raise SystemExit("Stop: " + text)


def api(method, path, body=None):
    headers = {"Accept": "application/json", "Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    data = None if body is None else json.dumps(body).encode()
    try:
        with request.urlopen(request.Request(BASE + path, data, headers, method=method), timeout=20) as response:
            return json.loads(response.read() or b"{}")
    except error.HTTPError as problem:
        raise SystemExit(f"Stop: Paperclip answered {problem.code} to {method}") from None


def rows(value, key):
    return value if isinstance(value, list) else value.get(key) or value.get("items") or []


def healthy():
    for _ in range(60):
        try:
            if api("GET", "/health").get("status") == "ok":
                return True
        except (OSError, SystemExit, ValueError):
            pass
        time.sleep(2)
    return False


def join_network():
    if "lifeos-agents" in json.loads(run("docker", "inspect", "-f", "{{json .NetworkSettings.Networks}}", APP)):
        print("Paperclip is already in the network.")
        return
    image = run("docker", "inspect", "-f", "{{.Config.Image}}", APP)
    need(re.fullmatch(r"ghcr\.io/paperclipai/paperclip@sha256:[a-f0-9]{64}", image), "unexpected Paperclip image")
    need(subprocess.run(["docker", "network", "inspect", "lifeos-agents"], capture_output=True).returncode == 0,
         "network lifeos-agents is missing, deploy LifeOS first")
    names = run("docker", "exec", APP, "node", "-e", NAMES_JS)
    need(re.fullmatch(r"[A-Za-z0-9.:,\[\]-]+", names), "unexpected allowed names")
    environment = dict(os.environ, PAPERCLIP_DIGEST=image.split("@")[1], PAPERCLIP_ALLOWED_HOSTNAMES=names)
    files = [name for name in ("compose.yaml", "tailnet.yaml", "hermes.yaml") if (ROOT / name).is_file()]
    need("compose.yaml" in files, "Paperclip compose file is missing")

    def compose(extra, *command):
        arguments = [part for name in files + extra for part in ("-f", name)]
        subprocess.run(["docker", "compose", "--env-file", "pilot.env", *arguments, *command], cwd=ROOT, env=environment, check=True, capture_output=True)

    shutil.copyfile(HERE / "lifeos-voice.yaml", ROOT / "lifeos-voice.yaml")
    compose(["lifeos-voice.yaml"], "config", "--quiet")
    try:
        compose(["lifeos-voice.yaml"], "up", "-d")
        need(healthy(), "Paperclip is not healthy")
    except (subprocess.CalledProcessError, SystemExit):
        print("Going back to the previous configuration.")
        (ROOT / "lifeos-voice.yaml").unlink()
        compose([], "up", "-d")
        print("Paperclip is healthy again." if healthy() else "Paperclip is NOT healthy, please check.")
        raise SystemExit("Stop: Paperclip could not join the network") from None
    # Later compose calls need the names as well.
    settings = ROOT / "pilot.env"
    if "PAPERCLIP_ALLOWED_HOSTNAMES=" not in settings.read_text():
        with settings.open("a") as file:
            file.write(f"\nPAPERCLIP_ALLOWED_HOSTNAMES={names}\n")
    print("Paperclip joined the network. Please check that your private access still works.")


def ask(command="LifeOS Voice: Agent anlegen, OpenCode einschalten", client="LifeOS Voice"):
    challenge = api("POST", "/cli-auth/challenges", {
        "command": command, "clientName": client, "requestedAccess": "board"})
    need(challenge["approvalPath"].startswith("/cli-auth/"), "unexpected approval link")
    with tempfile.NamedTemporaryFile() as public:
        public.write(base64.b64decode(os.environ["SEAL_KEY"]))
        public.flush()
        sealed = subprocess.run(["openssl", "pkeyutl", "-encrypt", "-pubin", "-inkey", public.name, "-pkeyopt", "rsa_padding_mode:oaep",
                                 "-pkeyopt", "rsa_oaep_md:sha256"], input=challenge["approvalPath"].encode(), capture_output=True, check=True).stdout
    STATE.unlink(missing_ok=True)
    with os.fdopen(os.open(STATE, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w") as file:
        json.dump(challenge, file)
    print("APPROVAL=" + base64.b64encode(sealed).decode(), flush=True)


def wait_for_approval():
    global token
    need(STATE.is_file(), "no open request")
    challenge = json.loads(STATE.read_text())
    STATE.unlink()
    poll = challenge["pollPath"] + "?token=" + parse.quote(challenge["token"], safe="")
    for _ in range(120):
        status = api("GET", poll)["status"]
        if status == "approved":
            token = challenge["boardApiToken"]
            return
        need(status not in ("expired", "cancelled"), "approval " + status)
        time.sleep(5)
    raise SystemExit("Stop: no approval within ten minutes")


def owner_room():
    if os.environ.get("LIFEOS_ROOM_ID"):
        return os.environ["LIFEOS_ROOM_ID"]
    database = run("docker", "ps", "-q", "--filter", "label=com.docker.compose.project=lifeos", "--filter", "label=com.docker.compose.service=db")
    need(database and "\n" not in database, "LifeOS database not found")
    # The owner created the key of the Hermes agent in their own LifeOS, so its hash names the right room.
    digest = run("docker", "exec", "-i", APP, "node", "-e", HASH_JS)
    need(re.fullmatch(r"[a-f0-9]{64}", digest), "the LifeOS key of Hermes is missing in Paperclip")
    found = run("docker", "exec", database, "sh", "-c", 'psql -XAt -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "$1"', "sh",
                "select r.room_id from lifeos_agent_tokens t join lifeos_agents a on a.id = t.agent_id join lifeos_sync_rooms r on r.room_id = a.room_id "
                f"where t.token_hash = '{digest}' and t.kind = 'access' and cardinality(r.device_tokens) > 0").splitlines()
    need(len(found) == 1, "the LifeOS key of Hermes belongs to no paired room")
    return found[0]


def store(values):
    with tempfile.TemporaryDirectory() as folder:
        patch = pathlib.Path(folder) / "patch"
        patch.write_text("".join(f"{key}:{base64.b64encode(value.encode()).decode()}\n" for key, value in values.items()))
        run("sh", str(HERE.parent / "scripts/merge-server-env.sh"), str(patch), env=dict(os.environ, LIFEOS_ENV_FILE=str(ENV_FILE)))


def prepare():
    need(os.access(ENV_FILE, os.W_OK), "LifeOS environment is not writable")
    owner_room()
    if not os.environ.get("VOICE_TEST"):
        join_network()
    ask()


def wait_for_hire(agent):
    # The company may ask the owner about each new agent. Only the owner decides that, in Paperclip under approvals.
    for _ in range(120):
        status = api("GET", "/agents/" + agent)["status"]
        need(status != "terminated", "the new agent was declined")
        if status != "pending_approval":
            return
        time.sleep(5)
    raise SystemExit("Stop: the new agent was not approved within ten minutes, start the action again")


def finish():
    room = owner_room()
    wait_for_approval()
    try:
        companies = [c for c in rows(api("GET", "/companies"), "companies") if c["name"] == "LifeOS"]
        need(len(companies) == 1, "company LifeOS not found")
        company = companies[0]["id"]
        agents = rows(api("GET", f"/companies/{company}/agents"), "agents")
        coder = [a for a in agents if a["name"] == CODER]
        voice = [a for a in agents if a["name"] == VOICE]
        need(len(coder) == 1 and len(voice) < 2, "agents not unique")
        full = api("GET", "/agents/" + coder[0]["id"])
        need(full["adapterType"] == "opencode_local" and full["adapterConfig"].get("dangerouslySkipPermissions") is False,
             "OpenCode agent would act without asking")
        if voice:
            sender = voice[0]["id"]
        else:
            # Only owns the key. It never gets work, so it stays without a schedule or wake-ups.
            hired = api("POST", f"/companies/{company}/agent-hires", {
                "name": VOICE, "role": "general", "adapterType": "process", "adapterConfig": {"command": "true"},
                "runtimeConfig": {"heartbeat": {"enabled": False, "wakeOnDemand": False}}})
            sender = (hired.get("agent") or hired)["id"]
        wait_for_hire(sender)
        old = [k for k in rows(api("GET", f"/agents/{sender}/keys"), "keys") if not k.get("revokedAt")]
        key = api("POST", f"/agents/{sender}/keys", {"name": "lifeos"})["token"]
        store({"AVENKIN_AGENT_ROOM_ID": room, "AVENKIN_PAPERCLIP_URL": "http://paperclip:3100", "AVENKIN_PAPERCLIP_TOKEN": key,
               "AVENKIN_PAPERCLIP_COMPANY_ID": company, "AVENKIN_OPENCODE_AGENT_ID": coder[0]["id"]})
        for item in old:
            api("DELETE", f"/agents/{sender}/keys/{item['id']}")
        if full["status"] == "paused":
            api("POST", "/agents/" + coder[0]["id"] + "/resume", {})
        print("OpenCode agent: " + api("GET", "/agents/" + coder[0]["id"])["status"])
        print("Settings stored. Deploy LifeOS once more so the API reads them.")
    finally:
        api("POST", "/cli-auth/revoke-current", {})


if __name__ == "__main__":
    {"request": prepare, "finish": finish}[sys.argv[1]]()
