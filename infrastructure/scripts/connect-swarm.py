#!/usr/bin/env python3
"""Runs on the host as action "connect-swarm": gives Codex, Claude Code and OpenCode in Orca access to LifeOS and the shared work log.

Each gets its own LifeOS access: read what is not private, propose, share work notes. The owner can disconnect it in LifeOS
under Integrationen. The keys are made here, never leave the host and are never an argument of a command.
Reading LifeOS and writing work notes no longer asks for approval, everything else asks as before.
Run it again at any time: an access that works stays as it is, a missing or disconnected one is made new. If a step fails, the old settings come back and the new access is removed.
The log is public: states only.
"""
import hashlib
import importlib.util
import json
import re
import secrets
import subprocess
import sys
import uuid
from pathlib import Path

sys.dont_write_bytecode = True  # the folder on the host stays as deployed
HERE = Path(__file__).resolve().parent


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


analysis = load("connect_analysis", HERE.parent / "paperclip/connect-analysis.py")
bots_check = load("bots_check", HERE / "bots-check.py")
need = analysis.need

NAMES = {"codex": "Codex (Orca)", "claude": "Claude Code (Orca)", "opencode": "OpenCode (Orca)"}
TOOLS = "memory_propose,memory_read,memory_search,swarm_note,swarm_read,tasks_propose"
BEGIN, END = "# lifeos-swarm begin, written by connect-swarm", "# lifeos-swarm end"
QUIET = ("memory_read", "memory_search", "swarm_note", "swarm_read")  # never a tool that changes knowledge, files or the host
GUIDE_BEGIN, GUIDE_END = "<!-- lifeos-swarm begin -->", "<!-- lifeos-swarm end -->"
GUIDE = """Other agents work on the same projects. If you have the LifeOS tools: call `swarm_read` once before project work, then
`swarm_note` with kind `started`. At the end call `swarm_note` with kind `done` or `blocked`. Skip this for plain questions."""
# The rules of OpenCode belong to root and are read last, so no agent can loosen them. The key is in a file of the Orca account.
RULES = Path("/etc/opencode/opencode.json")
KEY_FILE = ".config/lifeos-swarm/opencode-key"
# Runs as the Orca account. The new text comes on standard input, nothing is printed but the old text.
READ = "import pathlib,sys; p=pathlib.Path.home()/sys.argv[1]; print(p.read_text() if p.is_file() else '', end='')"
WRITE = """
import os, pathlib, sys
p = (pathlib.Path.home() / sys.argv[1]).resolve()
p.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
new = p.with_name(p.name + '.lifeos-new')
new.unlink(missing_ok=True)
with os.fdopen(os.open(new, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), 'w') as file: file.write(sys.stdin.read())
os.replace(new, p)
"""
LIST_TOOLS = """
import json, sys, urllib.request
given = json.load(sys.stdin)
body = json.dumps({'jsonrpc': '2.0', 'id': 1, 'method': 'tools/list'}).encode()
ask = urllib.request.Request(given['url'], body, {'Authorization': 'Bearer ' + given['key'], 'Content-Type': 'application/json', 'Accept': 'application/json'})
print(','.join(sorted(tool['name'] for tool in json.load(urllib.request.urlopen(ask, timeout=20))['result']['tools'])))
"""


def orca(*command, stdin=""):
    """Like bots_check.run, but with standard input."""
    home = bots_check.HOME
    result = subprocess.run(["sudo", "-n", "-u", bots_check.ACCOUNT, "-H", "env", f"PATH={home}/.local/bin:/usr/local/bin:/usr/bin:/bin", *command],
                            input=stdin, text=True, capture_output=True, timeout=60, cwd="/")
    need(result.returncode == 0, "a step as the Orca account failed")
    return result.stdout


def codex_config(old, url, key):
    """The old settings plus one marked block at the end. An entry made by hand is never touched."""
    rest = re.sub(rf"\n*^{re.escape(BEGIN)}$.*?^{re.escape(END)}$\n?", "\n", old, flags=re.M | re.S)
    need(BEGIN not in rest and not re.search(r"^\s*\[\s*mcp_servers\s*\.\s*[\"']?lifeos[\"']?\s*[\].]", rest, re.M), "Codex has its own LifeOS entry")
    block = f'{BEGIN}\n[mcp_servers.lifeos]\nurl = "{url}"\nhttp_headers = {{ Authorization = "Bearer {key}" }}\n{END}\n'
    block = block.replace(END, "".join(f'[mcp_servers.lifeos.tools.{tool}]\napproval_mode = "approve"\n' for tool in QUIET) + END)
    return (rest.rstrip("\n") + "\n\n" if rest.strip() else "") + block


def codex_guide(old):
    """Orca hands this file to every Codex account it manages."""
    rest = re.sub(rf"\n*{re.escape(GUIDE_BEGIN)}.*?{re.escape(GUIDE_END)}\n?", "\n", old, flags=re.S).strip("\n")
    return (rest + "\n\n" if rest else "") + f"{GUIDE_BEGIN}\n{GUIDE}\n{GUIDE_END}\n"


def connect_codex(url, key):
    path, guide = ".codex/config.toml", ".codex/AGENTS.md"
    old, old_guide = orca("python3", "-c", READ, path), orca("python3", "-c", READ, guide)
    orca("python3", "-c", WRITE, path, stdin=codex_config(old, url, key))
    try:
        need(json.loads(orca("codex", "mcp", "get", "lifeos", "--json"))["transport"]["url"] == url, "Codex does not show the entry")
        orca("python3", "-c", WRITE, guide, stdin=codex_guide(old_guide))
    except BaseException:
        orca("python3", "-c", WRITE, path, stdin=old)
        raise


def claude_entry():
    return json.loads(orca("python3", "-c", READ, ".claude.json") or "{}").get("mcpServers", {}).get("lifeos")


def claude_set(entry):
    if claude_entry():
        orca("claude", "mcp", "remove", "--scope", "user", "lifeos")
    if entry:
        orca("claude", "mcp", "add-json", "--scope", "user", "lifeos", "-", stdin=json.dumps(entry))


def claude_settings(old):
    """Adds the quiet tools to the allow list and keeps everything else."""
    settings = json.loads(old or "{}")
    allow = settings.setdefault("permissions", {}).setdefault("allow", [])
    allow += [rule for rule in (f"mcp__lifeos__{tool}" for tool in QUIET) if rule not in allow]
    return json.dumps(settings, indent=2, ensure_ascii=False) + "\n"


def connect_claude(url, key):
    # Claude Code hides the connector of the Claude account when a server of its own has the same address, so nothing is offered twice.
    old, path = claude_entry(), ".claude/settings.json"
    settings = orca("python3", "-c", READ, path)
    need(not old or old.get("url") == url, "Claude Code has its own LifeOS entry")
    entry = {"type": "http", "url": url, "headers": {"Authorization": "Bearer " + key}}
    try:
        claude_set(entry)
        need((claude_entry() or {}).get("headers") == entry["headers"], "Claude Code does not show the entry")
        orca("python3", "-c", WRITE, path, stdin=claude_settings(settings))
    except BaseException:
        claude_set(old)
        raise


def rules_write(text):
    """Replaces the rules in one step, owned by root like before."""
    new = f"{RULES}.lifeos-new"
    subprocess.run(["sudo", "-n", "install", "-m", "644", "-o", "root", "-g", "root", "/dev/stdin", new], input=text, text=True, check=True, capture_output=True)
    subprocess.run(["sudo", "-n", "mv", "-f", new, str(RULES)], check=True, capture_output=True)


def opencode_rules(old, url):
    """The same rules plus the LifeOS server and an exception for the quiet tools. Everything else keeps asking."""
    rules = json.loads(old)
    need(isinstance(rules.get("permissions"), list) and {"action": "*", "resource": "*", "effect": "ask"} in rules["permissions"],
         "OpenCode has no protected rules")
    servers = rules.setdefault("mcp", {}).setdefault("servers", {})
    need(servers.get("lifeos", {}).get("url", url) == url, "OpenCode has its own LifeOS entry")
    servers["lifeos"] = {"type": "remote", "url": url, "headers": {"Authorization": "Bearer {file:~/" + KEY_FILE + "}"}}
    quiet = [{"action": f"lifeos_{tool}", "resource": "*", "effect": "allow"} for tool in QUIET]
    rules["permissions"] = [rule for rule in rules["permissions"] if rule not in quiet] + quiet  # the last matching rule wins
    return json.dumps(rules, indent=2, ensure_ascii=False) + "\n"


def connect_opencode(url, key):
    need(RULES.is_file() and not RULES.is_symlink(), "OpenCode has no protected rules")
    old, old_key = RULES.read_text(), orca("python3", "-c", READ, KEY_FILE)
    new = opencode_rules(old, url)
    try:
        orca("python3", "-c", WRITE, KEY_FILE, stdin=key)
        rules_write(new)
        shown = json.loads(orca("opencode", "debug", "config", "--standalone"))
        need(any(part.get("info", {}).get("mcp", {}).get("servers", {}).get("lifeos", {}).get("url") == url for part in shown), "OpenCode does not show the entry")
    except BaseException:
        rules_write(old)
        orca("python3", "-c", WRITE, KEY_FILE, stdin=old_key)
        raise


def current_key(agent):
    """The key that an earlier run stored, or nothing."""
    if agent == "codex":
        block = re.search(rf"^{re.escape(BEGIN)}$.*?^{re.escape(END)}$", orca("python3", "-c", READ, ".codex/config.toml"), re.M | re.S)
        text = block.group() if block else ""
    elif agent == "claude":
        text = ((claude_entry() or {}).get("headers") or {}).get("Authorization", "")
    else:
        text = orca("python3", "-c", READ, KEY_FILE) if RULES.is_file() and KEY_FILE in RULES.read_text() else ""
    found = re.search(r"lm_[A-Za-z0-9_-]{43}", text)
    return found.group() if found else ""


def offered(url, key):
    """Names of the tools for this key, nothing when LifeOS refuses it."""
    try:
        return orca("python3", "-c", LIST_TOOLS, stdin=json.dumps({"url": url, "key": key})).strip() if key else ""
    except SystemExit:
        return ""


def create_access(room, name):
    """Same rows as /api/agents/key and /api/agents/share in LifeOS. The database gets only the checksum of the key."""
    need(re.fullmatch(r"[A-Za-z0-9_-]{1,128}", room), "unexpected room")
    need(int(analysis.lifeos_sql(f"select count(*) from lifeos_agents where room_id = '{room}'")) < 20, "LifeOS already has 20 agents, disconnect one")
    key, access = "lm_" + secrets.token_urlsafe(32), str(uuid.uuid4())
    digest = hashlib.sha256(key.encode()).hexdigest()
    analysis.lifeos_sql(
        f"insert into lifeos_agents (id, room_id, name, can_propose, allow_private, can_share) values ('{access}', '{room}', '{name}', true, false, true); "
        f"insert into lifeos_agent_tokens (token_hash, agent_id, kind) values ('{digest}', '{access}', 'access')")
    return key, access


def main():
    room, url = analysis.paperclip.owner_room(), analysis.lifeos_url()
    failed = False
    for agent, connect in (("codex", connect_codex), ("claude", connect_claude), ("opencode", connect_opencode)):
        access = None
        try:
            # Also with fewer rights: what the owner switched off in LifeOS stays off.
            if offered(url, current_key(agent)):
                print(f"SWARM_{agent.upper()}=already_connected", flush=True)
                continue
            key, access = create_access(room, NAMES[agent])
            need(offered(url, key) == TOOLS, "LifeOS does not offer the expected tools")
            connect(url, key)
            analysis.lifeos_sql(f"delete from lifeos_agents where room_id = '{room}' and name = '{NAMES[agent]}' and client_id is null and id <> '{access}'")
            print(f"SWARM_{agent.upper()}=connected", flush=True)
        except (SystemExit, Exception) as problem:  # one agent must not stop the other
            failed = True
            if access:
                analysis.lifeos_sql(f"delete from lifeos_agents where id = '{access}'")
            reason = str(problem) if isinstance(problem, SystemExit) else type(problem).__name__
            print(f"SWARM_{agent.upper()}=failed {reason}", flush=True)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
