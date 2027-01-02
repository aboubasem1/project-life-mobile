#!/usr/bin/env bash
# Runs on the host as action "agents-check". Changes nothing and calls no model.
# The workflow log is public: states only, every foreign text goes through clean().
set -uo pipefail
account=lifeos-orca
home=/var/lib/lifeos-orca
cli=$home/.config/orca/cli/bin/orca
server=/opt/lifeos-orca/bin/orca-ide
service_path=$home/.local/bin:$home/.opencode/bin:/usr/local/bin:/usr/bin:/bin
paperclip=lifeos-paperclip-pilot-paperclip-1

# Hides links, mail and network addresses, host names and everything that could be a key.
# LC_ALL=C keeps the character ranges plain.
clean() {
  LC_ALL=C tr -d '\r' | LC_ALL=C sed -E 's/\x1b\[[0-9;?]*[A-Za-z]//g; s#[A-Za-z][A-Za-z0-9+.-]*://[^ ]*#[link]#g; s/[^ ]+@[^ ]+/[address]/g;
    s/([0-9]{1,3}\.){3}[0-9]{1,3}/[ip]/g; s/[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.(ts\.net|ovh\.net)/[host]/g;
    s/(sk|ghp|gho|pat|key|tskey)[-_][A-Za-z0-9_-]{6,}/[hidden]/g; s/[A-Za-z0-9_+=-]{24,}/[hidden]/g' |
    grep -v '^[[:space:]]*$' | head -"${1:-8}" | cut -c1-200
}
as_orca() { (cd / && sudo -n -u "$account" -H timeout -k 5 25 "$@" </dev/null); }
with_path() { as_orca env PATH="$service_path" "$@"; }
# probe NAME COMMAND...: exit code and cleaned output
probe() {
  local name=$1 out state=0
  shift
  out=$("$@" 2>&1) || state=$?
  echo "${name}_EXIT=$state"
  clean 8 <<<"$out" | sed "s/^/${name}_OUT=/"
}

echo "RUNS_AS_ROOT=$([[ $EUID -eq 0 ]] && echo yes || echo no) SUDO=$(sudo -n true 2>/dev/null && echo yes || echo no)"
echo "ORCA_SERVICE=$(systemctl is-active "$account") $(systemctl show "$account" -p User -p NRestarts -p NoNewPrivileges -p PrivateTmp -p ProtectSystem -p ProtectHome | paste -sd' ')"
echo "ORCA_PORT=$(ss -H -ltn 'sport = :6768' | grep -c .)"
echo "ORCA_HOME=$([[ $(getent passwd "$account" | cut -d: -f6) == "$home" ]] && echo expected || echo different)"
part=$home
for step in '' /.config /orca /cli /bin /orca; do
  part+=$step
  echo "RIGHTS=$(as_orca stat -c '%A %U:%G %F' "$part" 2>/dev/null || echo missing) ${part#"$home"}"
done
echo "CLI_TARGET=$(as_orca readlink -f "$cli" 2>&1 | clean 1)"
echo "CLI_KIND=$(as_orca head -c 120 "$cli" 2>/dev/null | head -1 | tr -cd '[:print:]' | clean 1)"

# The same command in every surrounding it may be started from.
probe CLI_DEPLOY_USER timeout 25 "$cli" status
probe CLI_ORCA_USER as_orca "$cli" status
probe CLI_SERVICE_PATH with_path "$cli" status
pid=$(systemctl show "$account" -p MainPID --value)
if [[ $pid =~ ^[1-9][0-9]*$ ]]; then
  # Own /tmp and read-only system folders, as an agent inside the service sees them.
  probe CLI_IN_SERVICE sudo -n nsenter -t "$pid" -m -- setpriv --reuid "$account" --regid "$account" --init-groups --no-new-privs \
    env -i HOME="$home" PATH="$service_path" timeout -k 5 25 "$cli" status
fi
probe CLI_CODEX_SANDBOX with_path codex sandbox -- "$cli" status
probe SERVER_PROGRAM as_orca "$server" status

for agent in claude codex opencode; do
  echo "ORCA_AGENT=$agent $(with_path "$agent" --version 2>/dev/null | clean 1)"
done
echo "CLAUDE_SIGNED_IN=$(with_path claude auth status --json 2>/dev/null | python3 -c 'import json,sys; print(json.load(sys.stdin).get("loggedIn"))' 2>/dev/null || echo unknown)"
echo "CODEX_SIGNED_IN=$(with_path codex login status >/dev/null 2>&1 && echo True || echo False)"
probe OPENCODE_MODELS with_path opencode models --standalone

port=$(docker exec "$paperclip" sed -n 4p /paperclip/instances/default/db/postmaster.pid 2>/dev/null)
if [[ $port =~ ^[0-9]+$ ]]; then
  docker run --rm --network "container:$paperclip" -e PGPASSWORD=paperclip -e PGOPTIONS='-c default_transaction_read_only=on' postgres:18-alpine \
    psql -XAt -h 127.0.0.1 -p "$port" -U paperclip -d paperclip -c \
    "select 'BOT='||name||' status='||status||' agent='||adapter_type||' provider='||coalesce(adapter_config->>'provider','-')||' model='||coalesce(adapter_config->>'model','-') from agents order by name" 2>/dev/null || echo "BOTS=unreadable"
else
  echo "BOTS=unreadable"
fi
in_paperclip() { timeout -k 5 40 docker exec -u node -e HOME=/paperclip "$paperclip" "$@" </dev/null; }
for agent in claude codex opencode hermes; do
  echo "PAPERCLIP_AGENT=$agent $(in_paperclip "$agent" --version 2>/dev/null | clean 1)"
done
# Names of the providers with a key, never a value.
echo "HERMES_KEYS=$(in_paperclip sed -nE 's/^([A-Z0-9_]+_(API_KEY|TOKEN))=.+/\1/p' /paperclip/.hermes/.env 2>/dev/null | paste -sd' ')"
probe HERMES_FALLBACK in_paperclip hermes fallback list
exit 0
