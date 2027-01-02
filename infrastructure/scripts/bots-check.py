#!/usr/bin/env python3
"""Runs on the host as action "bots-check". Changes nothing and calls no model.

Answers what the limit switch for YO needs: which agent each Orca bot uses, whether the installed Orca can
change it by command, and where Orca keeps a reached usage limit. The log is public: states and names only.
"""
import json
import re
import subprocess

ACCOUNT = "lifeos-orca"
HOME = "/var/lib/lifeos-orca"
CLI = HOME + "/.config/orca/cli/bin/orca"
# Reads table and column names only, never a row. mode=ro cannot create or change a file.
TABLES = """
import glob, sqlite3
for path in glob.glob("%s/.config/orca/**/*.db", recursive=True) + glob.glob("%s/.config/orca/**/*.sqlite*", recursive=True):
    if path.endswith(("-wal", "-shm")): continue
    try:
        db = sqlite3.connect("file:" + path + "?mode=ro", uri=True, timeout=5)
        for name, sql in db.execute("select name, sql from sqlite_master where type='table'"):
            if "limit" in (name + (sql or "")).lower(): print(path.rsplit("/", 1)[1], name)
    except sqlite3.Error: pass
""" % (HOME, HOME)


def plain(value, length=60):
    """Names and short codes. Everything that could be an address or a key loses its characters or is cut."""
    return re.sub(r"[^\w .:/·-]", "", re.sub(r"\S+@\S+|\w{24,}", "hidden", str(value)))[:length] or "-"


def run(*command):
    try:
        result = subprocess.run(["sudo", "-n", "-u", ACCOUNT, "-H", "env", f"PATH={HOME}/.local/bin:/usr/local/bin:/usr/bin:/bin", *command],
                                text=True, capture_output=True, timeout=40, cwd="/", stdin=subprocess.DEVNULL)
        return result.returncode, result.stdout
    except (OSError, subprocess.TimeoutExpired):
        return 124, ""


def find_bots(value):
    """The list sits at a different depth depending on the version."""
    if isinstance(value, dict):
        if isinstance(value.get("bots"), list):
            return [bot for bot in value["bots"] if isinstance(bot, dict)]
        for inner in value.values():
            found = find_bots(inner)
            if found:
                return found
    return []


def main():
    code, out = run(CLI, "--version")
    print("ORCA_VERSION=" + plain(out.strip().splitlines()[0] if out.strip() else f"exit {code}"))
    _, out = run(CLI, "bot", "set", "--help")
    print("CAN_SET_AGENT=" + ("yes" if "--agent" in out else "no") + " CAN_SET_MODEL=" + ("yes" if "--model" in out else "no"))
    code, out = run(CLI, "bot", "list", "--json")
    try:
        bots = find_bots(json.loads(out))
    except ValueError:
        bots = []
    print(f"BOTS={len(bots)} exit={code}")
    for bot in bots:
        launch = bot.get("launch") if isinstance(bot.get("launch"), dict) else {}
        print(f"BOT={plain(bot.get('name'))} agent={plain(bot.get('agent'))} model={plain(launch.get('model') or bot.get('model') or '-')} paused={bool(bot.get('paused'))}")
    _, out = run("python3", "-c", TABLES)
    for line in sorted(set(out.splitlines()))[:12]:
        print("LIMIT_TABLE=" + plain(line, 90))


if __name__ == "__main__":
    main()
