#!/usr/bin/env python3
"""Moves Orca bots to another agent while their own one is at its usage limit, and back after the reset.

Runs every two minutes as the Orca account (see yo-auto.sh). Reads only the limit notes in Orca's chat database,
never a message, and changes bots only through the Orca command. Without a proven limit it does nothing.
`check` shows what it would do and changes nothing. Output is public: states only.
"""
import glob
import json
import os
import re
import sqlite3
import subprocess
import sys
import time

HOME = os.environ.get("YO_AUTO_HOME", "/var/lib/lifeos-orca")
STATE = os.environ.get("YO_AUTO_STATE", "/var/lib/lifeos-yo-auto/state.json")
CLI = HOME + "/.config/orca/cli/bin/orca"
# First choice first. Two bots take different substitutes, so they do not empty the same plan together.
ORDER = {"YO": ("codex", "claude", "opencode"), "Vision": ("codex", "opencode", "claude")}
HOUR = 3600
GRACE = 120  # seconds after the reset before going back
LIMITS = """
SELECT i.payload_json, r.record_json FROM journal_items i LEFT JOIN agent_session_records r ON r.session_id = i.session_id
WHERE i.kind = 'status' AND i.hidden = 0 AND json_valid(i.payload_json)
  AND json_extract(i.payload_json, '$.body.failure.kind') = 'usageLimitReached'
"""


def load(text):
    try:
        value = json.loads(text or "{}")
    except ValueError:
        return {}
    return value if isinstance(value, dict) else {}


def seconds(value):
    return value / 1000 if isinstance(value, (int, float)) and not isinstance(value, bool) and value > 0 else None


def limits_of(payload, record):
    """[(agent, limited until)] of one note. The agent must be named, or be the only one the chat ever had."""
    item = load(payload)
    seen = seconds(item.get("observedAt"))
    if seen is None:
        return []
    usage = ((item.get("body") or {}).get("failure") or {}).get("usageLimit") or {}
    blockers = [entry for entry in usage.get("blockers") or [] if isinstance(entry, dict) and entry.get("provider")]
    if blockers:
        found = [(entry["provider"], seconds(entry.get("resetsAt"))) for entry in blockers]
    else:
        chat = load(record)
        if not chat.get("provider") or chat.get("providerSwitchedAtFence"):
            return []
        found = [(chat["provider"], seconds(usage.get("resetsAt")))]
    # Without a reset time it is tried again after an hour. Nothing blocks longer than a month.
    return [(agent, min(until, seen + 31 * 24 * HOUR) if until else seen + HOUR) for agent, until in found]


def read_limits(now):
    """({agent: limited until}, readable databases, [(seen, [(agent, until)])]). Databases are opened read-only."""
    limited, sources, notes = {}, 0, []
    for path in sorted(glob.glob(HOME + "/.config/orca/**/*.db", recursive=True)):
        try:
            db = sqlite3.connect(f"file:{path}?mode=ro", uri=True, timeout=5)
            try:
                rows = db.execute(LIMITS).fetchall()
            finally:
                db.close()
        except sqlite3.Error:
            continue
        sources += 1
        for payload, record in rows:
            found = limits_of(payload, record)
            notes.append((seconds(load(payload).get("observedAt")) or 0, found))
            for agent, until in found:
                if until + GRACE > now:
                    limited[agent] = max(until, limited.get(agent, 0))
    return limited, sources, notes


def choose(order, agent, home, blocked):
    """The agent a bot should have now. `home` is set while this program has moved it away."""
    if agent not in order:
        return agent
    if home and home not in blocked:
        return home
    if agent not in blocked:
        return agent
    return next((option for option in order if option not in blocked), agent)


def orca(*command):
    env = {"HOME": HOME, "PATH": f"{HOME}/.local/bin:/usr/local/bin:/usr/bin:/bin", "LANG": "C.UTF-8"}
    try:
        done = subprocess.run([CLI, *command], text=True, capture_output=True, timeout=45, cwd="/", stdin=subprocess.DEVNULL, env=env)
        return done.stdout if done.returncode == 0 else ""
    except (OSError, subprocess.TimeoutExpired):
        return ""


def find_bots(value):
    if isinstance(value, dict):
        if isinstance(value.get("bots"), list):
            return [bot for bot in value["bots"] if isinstance(bot, dict)]
        for inner in value.values():
            found = find_bots(inner)
            if found:
                return found
    return []


def read_bots():
    """{"YO": bot} for the managed bots that are there exactly once."""
    bots = find_bots(load(orca("bot", "list", "--json")))
    result = {}
    for name in ORDER:
        found = [bot for bot in bots if re.match(name + r"(?!\w)", str(bot.get("name", ""))) and bot.get("agent")]
        if len(found) == 1:
            result[name] = found[0]
    return result


def read_state():
    try:
        with open(STATE, encoding="utf-8") as file:
            return load(file.read())
    except OSError:
        return {}


def write_state(state):
    with open(STATE + ".new", "w", encoding="utf-8") as file:
        json.dump(state, file)
    os.replace(STATE + ".new", STATE)


def stamp(value):
    return time.strftime("%Y-%m-%dT%H:%MZ", time.gmtime(value))


def word(value):
    return re.sub(r"[^a-z0-9]", "", str(value).lower())[:20] or "-"


def main(mode, now=None):
    now = now or time.time()
    limited, sources, notes = read_limits(now)
    state = read_state()
    homes = dict(state.get("homes") or {})
    refused = {agent: until for agent, until in (state.get("refused") or {}).items() if until > now}
    if mode != "run":
        print(f"LIMIT_SOURCE={'ok' if sources else 'missing'} databases={sources} notes={len(notes)}")
        for seen, found in sorted(notes)[-5:]:
            print(f"NOTE seen={stamp(seen)} " + (" ".join(f"{word(agent)} until={stamp(until)}" for agent, until in found) or "unclear"))
        for agent, until in sorted(limited.items()):
            print(f"LIMIT={word(agent)} until={stamp(until)}")
    # A healthy minute costs one database read and no Orca call.
    if mode == "run" and (not sources or not (limited or homes)):
        return 0
    bots = read_bots()
    if mode == "seed":
        # YO was moved by hand because of the limit, so it may go home after the reset.
        if bots.get("YO", {}).get("agent") == "claude" and "YO" not in homes:
            write_state({"homes": {**homes, "YO": "codex"}, "refused": refused})
            homes["YO"] = "codex"
        mode = "check"
    for name, order in ORDER.items():
        bot = bots.get(name)
        if not bot:
            print(f"BOT={name} state=not-found")
            continue
        agent = bot["agent"]
        home = homes.get(name)
        # Someone else changed the bot since. That choice wins.
        if home and (agent == home or agent not in order):
            homes.pop(name)
            home = None
        target = choose(order, agent, home, {**refused, **limited})
        if mode == "check" or target == agent:
            if mode == "check":
                print(f"BOT={name} agent={agent} home={home or '-'} next={target}")
            continue
        orca("bot", "set", "--bot", bot["name"], "--agent", target, "--json")
        # Only what Orca lists afterwards counts.
        after = read_bots().get(name, {}).get("agent")
        if after == target:
            first = home or agent
            if target == first:
                homes.pop(name, None)
            else:
                homes[name] = first
            print(f"BOT={name} switched from={agent} to={target}")
        else:
            refused[target] = now + HOUR / 2
            print(f"BOT={name} refused={target}")
    if mode == "run" and {"homes": homes, "refused": refused} != state:
        write_state({"homes": homes, "refused": refused})
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else "check"))
