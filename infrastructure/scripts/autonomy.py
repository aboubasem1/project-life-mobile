#!/usr/bin/env python3
"""Runs on the host as action "autonomy-check", "autonomy-on" or "autonomy-off".

on: Claude Code in Orca may change files and run commands inside its project without asking. Commands run in a sandbox:
no writing outside the project, no keys, only the npm registry as network. Everything else asks the owner as before.
The new rules are first tried in a view of the file system that only the trial sees. They go live only when the trial
passes, are tried again live, and the old ones come back if anything fails. off: the strict rules from before.
Codex is not changed here: its own sandbox is there already, but Orca's mode "Ask" makes it read-only, and only the owner
can change that mode in the Orca app. OpenCode has no sandbox of its own, so it keeps asking.
The log is public: states only.
"""
import importlib.util
import json
import re
import subprocess
import sys
from pathlib import Path

sys.dont_write_bytecode = True  # the folder on the host stays as deployed
HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("bots_check", HERE / "bots-check.py")
bots_check = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bots_check)

ACCOUNT, HOME = bots_check.ACCOUNT, bots_check.HOME
RULES = "/etc/claude-code/managed-settings.json"
NEXT = "/etc/claude-code.lifeos-next"  # seen by the service, unlike /tmp
SANDBOX = "/opt/lifeos-orca-sandbox"
PROFILE = "/etc/apparmor.d/lifeos-claude-bwrap"
CLAUDE = "/opt/lifeos-orca-agents/claude"
# What infrastructure/orca/install-agents.sh wrote.
STRICT = {"permissions": {"defaultMode": "default", "disableBypassPermissionsMode": "disable", "disableAutoMode": "disable"},
          "env": {"DISABLE_AUTOUPDATER": "1"}}
MODES = ("own", "ask", "accept-edits", "auto", "full-access")
# Prints only the words above, never another setting. mode=ro and plain reading change nothing.
READ_MODES = """
import json, pathlib
found = set()
def walk(value):
    if isinstance(value, dict):
        for key, inner in value.items():
            if key in ("agentPermissionDefault", "nativeChatPermissionMode") and isinstance(inner, str): found.add("default=" + inner)
            elif key == "agentPermissionOverrides" and isinstance(inner, dict):
                found.update(name + "=" + mode for name, mode in inner.items() if isinstance(mode, str))
            else: walk(inner)
    elif isinstance(value, list):
        for inner in value: walk(inner)
for path in pathlib.Path("%s/.config/orca").rglob("*.json"):
    if "node_modules" in path.parts or path.stat().st_size > 30_000_000: continue
    try: walk(json.loads(path.read_text()))
    except (OSError, ValueError): pass
print(" ".join(sorted(found)))
""" % HOME


def root(*command, stdin=None, timeout=240):
    return subprocess.run(["sudo", "-n", *command], input=stdin, text=True, capture_output=True, timeout=timeout, cwd="/",
                          **({} if stdin is not None else {"stdin": subprocess.DEVNULL}))


def wanted():
    return json.loads((HERE / "autonomy-rules.json").read_text())


def live():
    """The rules on the host, or None when the file is missing or unreadable."""
    try:
        return json.loads(root("cat", RULES).stdout)
    except ValueError:
        return None


def name_of(rules):
    return "strict" if rules == STRICT else "sandboxed" if rules == wanted() else "missing" if rules is None else \
        "sandboxed_older" if isinstance(rules, dict) and rules.get("sandbox", {}).get("bwrapPath", "").startswith(SANDBOX) else "foreign"


def modes(text):
    """Only known words reach the public log."""
    return " ".join(part for part in text.split() if re.fullmatch(r"[a-z0-9-]{2,20}=(%s)" % "|".join(MODES), part)) or "unknown"


def service(field):
    return root("systemctl", "show", ACCOUNT, "-p", field, "--value").stdout.strip()


def has(program):
    return root("test", "-x", program).returncode == 0


def restricted():
    return root("sysctl", "-n", "kernel.apparmor_restrict_unprivileged_userns").stdout.strip() == "1"


def filtered():
    """Whether the kernel really filters system calls of the running service. systemctl also answers "~" when nothing is set."""
    pid = service("MainPID")
    status = root("cat", f"/proc/{pid}/status").stdout if re.fullmatch(r"[1-9]\d*", pid) else ""
    return "Seccomp:\t2" in status


def check():
    print("CLAUDE_RULES=" + name_of(live()))
    print(f"HELPERS=bwrap:{'yes' if has('/usr/bin/bwrap') else 'no'} socat:{'yes' if has('/usr/bin/socat') else 'no'} "
          f"own_copy:{'yes' if has(SANDBOX + '/bwrap') else 'no'}")
    print(f"APPARMOR_RESTRICTS={'yes' if restricted() else 'no'}")
    print(f"SERVICE=namespaces:{bots_check.plain(service('RestrictNamespaces'))} filter:{'yes' if filtered() else 'no'}")
    _, out = bots_check.run("python3", "-c", READ_MODES)
    print("ORCA_MODES=" + modes(out))
    _, out = bots_check.run(bots_check.CLI, "bot", "list", "--json")
    try:
        bots = bots_check.find_bots(json.loads(out))
    except ValueError:
        bots = []
    for bot in bots:
        mode = bot.get("permissionMode")
        print(f"BOT={bots_check.plain(bot.get('name'))} agent={bots_check.plain(bot.get('agent'))} mode={mode if mode in MODES else 'default'}")


def trial(folder=None):
    """As the service sees the host: same mounts, same account, no new privileges. With `folder`, its rules cover the live ones for this trial only."""
    pid = service("MainPID")
    if not re.fullmatch(r"[1-9]\d*", pid):
        print("TRIAL=orca_not_running")
        return False
    script = r'''
set -eu
[ -z "$1" ] || mount --bind "$1" /etc/claude-code
place=$(mktemp -d /var/lib/lifeos-orca/.autonomy-trial.XXXXXX)
trap 'rm -rf -- "$place"' EXIT
install -d -m 700 -o lifeos-orca -g lifeos-orca "$place/home"
cat > "$place/trial.py"; chmod 755 "$place"; chmod 644 "$place/trial.py"
setpriv --reuid lifeos-orca --regid lifeos-orca --init-groups --no-new-privs python3 -I -B "$place/trial.py" "$place/home" "$2" < /dev/null
'''
    try:
        result = root("nsenter", "-t", pid, "-m", "--", "unshare", "-m", "bash", "-c", script, "trial", folder or "", CLAUDE,
                      stdin=(HERE / "autonomy-trial.py").read_text())
    except subprocess.TimeoutExpired:
        print("TRIAL=timeout")
        return False
    lines = [line for line in result.stdout.splitlines() if re.fullmatch(r"TRIAL[A-Za-z_]*=[A-Za-z_]+( [a-z_]+)?", line)]
    passed = result.returncode == 0 and "TRIAL=passed" in lines
    print("\n".join(lines if not passed else ["TRIAL=passed steps=%d" % sum(line.startswith("TRIAL_") for line in lines)]) or "TRIAL=did_not_start")
    return passed


def must(result, step):
    if result.returncode:
        raise RuntimeError(step)


def write(path, rules):
    """Same folder and then a rename, so Claude Code never reads half a file."""
    must(root("tee", path + ".new", stdin=json.dumps(rules, indent=2) + "\n"), "write")
    must(root("chown", "root:root", path + ".new"), "write")
    must(root("chmod", "644", path + ".new"), "write")
    must(root("mv", "-f", path + ".new", path), "write")


def unload():
    if root("test", "-e", PROFILE).returncode == 0:
        root("apparmor_parser", "-R", PROFILE)
    root("rm", "-rf", PROFILE, SANDBOX)


def prepare():
    missing = [package for package, program in (("bubblewrap", "/usr/bin/bwrap"), ("socat", "/usr/bin/socat")) if not has(program)]
    if missing:
        root("apt-get", "update", "-q", timeout=300)
        must(root("env", "DEBIAN_FRONTEND=noninteractive", "apt-get", "install", "-y", "-q", "--no-install-recommends", *missing, timeout=300), "install")
        print("INSTALLED=" + ",".join(missing))
    # Ubuntu lets only named programs build a sandbox. A copy only this account can start keeps that protection for everyone else.
    must(root("install", "-d", "-m", "750", "-o", "root", "-g", ACCOUNT, SANDBOX), "helper")
    must(root("install", "-m", "750", "-o", "root", "-g", ACCOUNT, "/usr/bin/bwrap", SANDBOX + "/bwrap"), "helper")
    if restricted():
        must(root("install", "-m", "644", "-o", "root", "-g", "root", str(HERE / "claude-bwrap.apparmor"), PROFILE), "profile")
        must(root("apparmor_parser", "-r", PROFILE), "profile")


def on():
    old = live()
    state = name_of(old)
    print("CLAUDE_RULES=" + state)
    if state in ("foreign", "missing"):
        print("AUTONOMY=refused_unknown_rules")
        return 1
    changed = False
    try:
        prepare()
        must(root("install", "-d", "-m", "755", NEXT), "candidate")
        write(NEXT + "/managed-settings.json", wanted())
        if not trial(NEXT):
            raise RuntimeError("trial")
        changed = True
        write(RULES, wanted())
        if live() != wanted() or not trial():
            raise RuntimeError("live_trial")
        if bots_check.run("test", "-w", RULES)[0] == 0 or bots_check.run("test", "-w", SANDBOX + "/bwrap")[0] == 0:
            raise RuntimeError("writable_by_agent")
    except (RuntimeError, OSError, subprocess.TimeoutExpired) as problem:
        if changed:
            write(RULES, old)
        if state == "strict":
            unload()
        print(f"AUTONOMY=taken_back step={problem if isinstance(problem, RuntimeError) else type(problem).__name__} rules={name_of(live())}")
        return 1
    finally:
        root("rm", "-rf", NEXT)
    print("AUTONOMY=on rules=" + name_of(live()))
    return 0


def off():
    if name_of(live()) in ("foreign", "missing"):
        print("AUTONOMY=refused_unknown_rules")
        return 1
    write(RULES, STRICT)
    unload()
    print("AUTONOMY=off rules=" + name_of(live()))
    return 0


if __name__ == "__main__":
    action = sys.argv[1] if len(sys.argv) == 2 else ""
    if action not in ("check", "on", "off"):
        print("Unknown mode")
        sys.exit(2)
    sys.exit({"check": check, "on": on, "off": off}[action]() or 0)
