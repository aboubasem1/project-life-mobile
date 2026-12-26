#!/usr/bin/env python3
"""Bind a single existing Go credential to a paused Paperclip agent.
No production tasks, agent resume, key printing, or persistent board credentials.
"""
import base64
import json
import os
import pathlib
import subprocess
import sys
import time
from urllib import error, parse, request
BASE = "http://127.0.0.1:3100/api"
HERE = pathlib.Path(__file__).resolve().parent
STATE = pathlib.Path.home() / ".local/share/lifeos-paperclip-pilot/opencode-go-connect.json"
NAME = "OpenCode Go · Engineering"
MODEL = "opencode-go/glm-5.3-flash"
SECRET = "opencode-go-engineering"
token = None

def api(method, path, body=None):
    headers = {"Accept":"application/json","Content-Type":"application/json"}
    if token: headers["Authorization"] = "Bearer " + token
    try:
        req = request.Request(BASE + path, None if body is None else json.dumps(body).encode(), headers, method=method)
        with request.urlopen(req, timeout=30) as resp:
            raw = resp.read()
            return json.loads(raw) if raw else {}
    except error.HTTPError as e:
        print("HTTP=" + str(e.code), method, flush=True)
        raise RuntimeError("api_error") from None

def rows(value, key):
    return value if isinstance(value, list) else value.get(key) or value.get("items") or []

def require(condition, tag):
    if not condition: raise RuntimeError(tag)

def ask():
    require(not STATE.exists(), "pending_state_exists")
    challenge = api("POST", "/cli-auth/challenges", {
        "command": "OpenCode Go Engineering: einmalige verschlüsselte Schlüsselbindung",
        "clientName": "LifeOS Go Connect", "requestedAccess": "board"
    })
    path = challenge["approvalPath"]
    require(path.startswith("/cli-auth/"), "bad_approval_path")
    STATE.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(STATE, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    with os.fdopen(fd, "w") as out: json.dump(challenge, out)
    sealed = subprocess.run(["openssl", "pkeyutl", "-encrypt", "-pubin", "-inkey", str(HERE / "go-approval.pub.pem"),
                             "-pkeyopt", "rsa_padding_mode:oaep", "-pkeyopt", "rsa_oaep_md:sha256"],
                            input=path.encode(), capture_output=True, check=True).stdout
    print("APPROVAL=" + base64.b64encode(sealed).decode(), flush=True)

def connect():
    global token
    challenge = json.loads(STATE.read_text())
    created = None
    bound = False
    try:
        poll = challenge["pollPath"] + "?token=" + parse.quote(challenge["token"], safe="")
        for _ in range(110):
            status = api("GET", poll)["status"]
            if status == "approved": break
            require(status not in ("expired", "cancelled"), "approval_closed")
            time.sleep(5)
        else: raise RuntimeError("approval_timeout")
        token = challenge["boardApiToken"]
        print("APPROVAL=approved", flush=True)
        companies = [c for c in rows(api("GET", "/companies"), "companies") if c["name"] == "LifeOS"]
        require(len(companies) == 1, "company_not_unique")
        root = "/companies/" + companies[0]["id"]
        agents = [a for a in rows(api("GET", root + "/agents"), "agents") if a["name"] == NAME]
        require(len(agents) == 1, "agent_not_unique")
        path = "/agents/" + agents[0]["id"]
        agent = api("GET", path)
        require(agent["status"] == "paused" and agent["adapterType"] == "opencode_local", "agent_not_paused_or_wrong_adapter")
        cfg = api("GET", path + "/configuration")
        ac = cfg["adapterConfig"].copy()
        require(ac.get("model") == MODEL and ac.get("dangerouslySkipPermissions") is False, "unsafe_or_wrong_adapter")
        require(cfg.get("runtimeConfig", {}).get("heartbeat", {}).get("enabled") is False, "heartbeat_not_disabled")
        require(not ac.get("env"), "agent_env_not_empty")
        require(not any(s["name"] == SECRET for s in rows(api("GET", root + "/secrets"), "secrets")), "secret_name_exists")
        key = (HERE / "go-key").read_text().strip()
        require(bool(key) and not any(ch.isspace() for ch in key), "invalid_key")
        s = api("POST", root + "/secrets", {"name": SECRET, "provider":"local_encrypted", "value": key, "description": "OpenCode Go subscription, engineering agent only"})
        created = s["id"]
        ac["env"] = {"OPENCODE_API_KEY":{"type":"secret_ref","secretId":created,"version":"latest"}}
        api("PATCH", path, {"adapterConfig":ac,"expectedConfigurationRevision":cfg["configurationRevision"]})
        bound = True
        fresh = api("GET", path)
        require(fresh["status"] == "paused", "agent_status_changed")
        print("SECRET=bound_encrypted AGENT=paused", flush=True)
    finally:
        try:
            if token and created and not bound:
                api("DELETE", "/secrets/" + created)
        finally:
            if token:
                api("POST", "/cli-auth/revoke-current", {})
                print("BOARD_TOKEN=revoked", flush=True)
            STATE.unlink(missing_ok=True)

if __name__ == "__main__":
    try:
        {"request":ask,"connect":connect}[sys.argv[1]]()
    except Exception as e:
        print("CONNECT=failed", type(e).__name__, flush=True)
        sys.exit(1)
