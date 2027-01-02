#!/usr/bin/env python3
"""Runs on the host as action "yo-claude" or "yo-codex": changes the agent of the Orca bot YO and nothing else.

Reads the result back from Orca. If YO ends up on neither the old nor the new agent, the old one is set again.
The log is public: states only.
"""
import importlib.util
import json
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True  # the folder on the host stays as deployed
spec = importlib.util.spec_from_file_location("bots_check", Path(__file__).with_name("bots-check.py"))
bots_check = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bots_check)

TARGETS = ("claude", "codex")


def orca(*command):
    return bots_check.run(bots_check.CLI, *command)


def read_yo():
    """The one bot called YO, with or without a role behind the name. None when that is not clear."""
    _, out = orca("bot", "list", "--json")
    try:
        bots = bots_check.find_bots(json.loads(out))
    except ValueError:
        return None
    found = [bot for bot in bots if re.match(r"YO(?!\w)", str(bot.get("name", "")))]
    return found[0] if len(found) == 1 else None


def main(target):
    if target not in TARGETS:
        print("YO_SWITCH=unknown-target")
        return 2
    before = read_yo()
    if not before or not before.get("agent"):
        print("YO_SWITCH=bot-not-found")
        return 1
    old, name = before["agent"], before["name"]
    if old == target:
        print(f"YO_SWITCH=already agent={target}")
        return 0
    code, _ = orca("bot", "set", "--bot", name, "--agent", target, "--json")
    # The answer can get lost although Orca saved the change, so only the list counts.
    after = (read_yo() or {}).get("agent")
    if after == target:
        print(f"YO_SWITCH=done from={bots_check.plain(old)} to={target}")
        return 0
    if after != old:
        orca("bot", "set", "--bot", name, "--agent", old, "--json")
        after = (read_yo() or {}).get("agent")
    print(f"YO_SWITCH=failed exit={code} agent={bots_check.plain(after)}")
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) == 2 else ""))
