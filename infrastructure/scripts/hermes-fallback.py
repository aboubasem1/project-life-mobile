#!/usr/bin/env python3
"""Runs on the host as action "hermes-fallback": OpenCode Go as the spare provider of Hermes in Paperclip.

First a trial in a throwaway folder: a wrong OpenRouter key forces the switch, so one short answer through
the subscription proves the whole path without OpenRouter costs. Only then the live files change, with a backup.
The main model, its key and its monthly limit stay as they are. Prints states only: the log is public.
"""
import json
import re
import subprocess
import sys
import time
import uuid
from urllib import error, request

APP = "lifeos-paperclip-pilot-paperclip-1"
KEY_FILE = "/etc/opencode/lifeos-go.key"
CATALOG = "https://opencode.ai/inference/go/v1/models"
MODEL = "glm-5.3-flash"
LIVE = "/paperclip/.hermes"
ENTRY = f"fallback_providers:\n  - provider: opencode-go\n    model: {MODEL}\n"
BUILT_IN, AS_IN_ORCA = "https://opencode.ai/zen/go/v1", "https://opencode.ai/inference/go/openai/v1"
SESSION = "ses_" + str(uuid.uuid4())


def require(condition, tag):
    if not condition:
        raise RuntimeError(tag)


def box(script, *args, stdin="", timeout=60):
    return subprocess.run(["docker", "exec", "-i", "-u", "node", "-e", "HOME=/paperclip", APP, "sh", "-c", script, "sh", *args],
                          input=stdin, text=True, capture_output=True, timeout=timeout)


def read(path):
    result = box('cat "$1"', path)
    require(result.returncode == 0 and result.stdout.strip(), "hermes_file_unreadable")
    return result.stdout if result.stdout.endswith("\n") else result.stdout + "\n"


def write(path, text):
    result = box('umask 077; cat > "$1.new" && mv "$1.new" "$1"', path, stdin=text)
    require(result.returncode == 0, "write_failed")


def with_session(config):
    """Hermes 0.19 sends own headers to a spare provider only through model.default_headers. OpenRouter ignores them."""
    require(config.count("\nmodel:\n") + config.startswith("model:\n") == 1 and "default_headers:" not in config, "unexpected_model_settings")
    config = re.sub(r"^model:\n", "model:\n  default_headers:\n    User-Agent: LifeOS-Hermes/1.0\n"
                    f"    x-opencode-session: {SESSION}\n", config, count=1, flags=re.M)
    return (config + f"fallback_providers:\n  - provider: custom\n    model: {MODEL}\n"
            f"    base_url: {AS_IN_ORCA}\n    key_env: OPENCODE_GO_API_KEY\n")


# name, address, with session header, new settings. The simplest one that the service accepts wins.
WAYS = [
    ("built_in", BUILT_IN, False, lambda config: config + ENTRY),
    ("orca_address", AS_IN_ORCA, False, lambda config: config + ENTRY + f"    base_url: {AS_IN_ORCA}\n"),
    ("orca_address_and_session", AS_IN_ORCA, True, with_session),
]


def accepted(address, session, key):
    """One tiny direct request. Returns the HTTP number only."""
    headers = {"Authorization": "Bearer " + key, "Content-Type": "application/json", "User-Agent": "LifeOS-OpenCode-Go/1.0"}
    if session:
        headers["x-opencode-session"] = SESSION
    body = json.dumps({"model": MODEL, "max_tokens": 16, "messages": [{"role": "user", "content": "Say OK"}]}).encode()
    try:
        with request.urlopen(request.Request(address + "/chat/completions", body, headers), timeout=30) as response:
            return response.status
    except error.HTTPError as problem:
        return problem.code
    except OSError:
        return 0


def trial(config, key):
    folder = box("umask 077; mktemp -d /tmp/hermes-trial-XXXXXX").stdout.strip()
    require(re.fullmatch(r"/tmp/hermes-trial-\w{6}", folder), "no_trial_folder")
    try:
        write(folder + "/config.yaml", config)
        write(folder + "/.env", f"OPENROUTER_API_KEY=sk-or-v1-trial-without-access\nOPENCODE_GO_API_KEY={key}\n")
        result = box('cd "$1" && HERMES_HOME="$1" timeout -k 5 100 hermes chat -Q -q "Reply exactly GO_OK" '
                     '--provider openrouter -m anthropic/claude-haiku-5.5 -t todo --max-turns 1', folder, timeout=120)
        logs = box('cat "$1"/logs/*.log 2>/dev/null', folder).stdout
        seen = sorted(set(re.findall(r"(?:HTTP|Error code:|status[_ ]code[=:]?)\s*(\d{3})", result.stdout + result.stderr + logs)))
        return bool(re.search(r"^\W*GO_OK\W*$", result.stdout, re.M)), f"exit={result.returncode} http={','.join(seen) or '-'}"
    finally:
        box('rm -rf -- "$1"', folder)


def main():
    key = subprocess.run(["sudo", "-n", "cat", KEY_FILE], text=True, capture_output=True).stdout.strip()
    require(re.fullmatch(r"oc_sk_\S{8,1000}", key), "go_key_missing_on_host")
    config, env = read(LIVE + "/config.yaml"), read(LIVE + "/.env")
    require("OPENROUTER_API_KEY=" in env, "unexpected_env_file")
    if re.search(r"^(fallback_providers|fallback_model):", config, re.M) or "OPENCODE_GO_API_KEY=" in env:
        print("HERMES_FALLBACK=already_configured_nothing_changed")
        return
    # Same privacy condition as in Orca: no training, nothing stored.
    with request.urlopen(request.Request(CATALOG, headers={"Authorization": "Bearer " + key, "Accept": "application/json",
                                                           "User-Agent": "LifeOS-OpenCode-Go/1.0"}), timeout=20) as response:
        row = next((r for r in json.load(response).get("data", []) if r.get("id") == MODEL), {}).get("go", {})
    require(row.get("training") is False and row.get("zdr") is True, "privacy_not_confirmed")
    print("GO_PRIVACY=no_training_no_storage", flush=True)

    for name, address, session, change in WAYS:
        number = accepted(address, session, key)
        print(f"DIRECT={name} http={number}", flush=True)
        if number != 200:
            continue
        passed, detail = trial(change(config), key)
        print(f"TRIAL={name} {'answered_through_go' if passed else 'no_answer'} {detail}", flush=True)
        if passed:
            break
    else:
        raise RuntimeError("no_way_worked_nothing_changed")

    stamp = time.strftime("%Y%m%dT%H%M%SZ", time.gmtime())
    saved = box('umask 077; cd "$1" && cp -p config.yaml "config.yaml.bak-$2" && cp -p .env ".env.bak-$2" && '
                'cmp config.yaml "config.yaml.bak-$2" && cmp .env ".env.bak-$2"', LIVE, stamp)
    require(saved.returncode == 0, "backup_failed_nothing_changed")
    print("BACKUP=" + stamp, flush=True)
    try:
        write(LIVE + "/.env", env + f"OPENCODE_GO_API_KEY={key}\n")
        write(LIVE + "/config.yaml", change(config))
        listed = box("timeout 40 hermes fallback list")
        require(listed.returncode == 0 and MODEL in listed.stdout, "not_listed")
        require(read(LIVE + "/config.yaml") == change(config) and read(LIVE + "/.env").startswith(env), "main_settings_changed")
    except BaseException:
        back = box('cd "$1" && cp -p "config.yaml.bak-$2" config.yaml && cp -p ".env.bak-$2" .env', LIVE, stamp)
        print("HERMES_FALLBACK=" + ("taken_back" if back.returncode == 0 else "TAKE_BACK_FAILED"), flush=True)
        raise
    print(f"HERMES_FALLBACK=opencode-go {MODEL}")
    print("MAIN_MODEL_AND_KEY=unchanged")


if __name__ == "__main__":
    try:
        main()
    except Exception as problem:
        # Fixed words only. Other errors may contain private text.
        print("HERMES_FALLBACK_ERROR=" + (str(problem) if type(problem) is RuntimeError else type(problem).__name__), flush=True)
        sys.exit(1)
