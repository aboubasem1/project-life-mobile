#!/usr/bin/env bash
# Private Tailscale access to the isolated Orca service. Runs on the OVH host.
# enroll: check Orca and register a separate device. The owner signs in.
# pair:   publish Orca inside the tailnet only and create one phone link.
# disk:   read only. Shows what fills the disk. The result is sealed as well.
# maintain: install the nightly care (Paperclip copy to R2, clean-up) and test a restore,
#         see ../maintenance.
# agents: install Claude Code and Codex for the Orca user, see install-agents.sh.
# venice: connect OpenCode to Venice behind approvals, see install-opencode.sh. No model call.
# project: give Orca its own copy of the public LifeOS repository. No GitHub access.
# status: which agents are signed in and which connectors they see. No model call.
# help:   where backups end up. Read only, sealed, no values.
# login:  start both sign-ins in visible Orca terminals. Only the owner can approve them.
# screen: read the open terminals once, for example a sign-in link. Sealed.
# try:    small live test of both agents with the owner's subscriptions, see try-agents.sh.
# memory: read-only check why an accepted proposal is not visible to agents. Sealed, no entry text.
# Orca stays on loopback and Paperclip's own device is not touched. The workflow
# log is public, so links are sealed and no account data is printed.
set -euo pipefail
umask 077
here=$(cd "$(dirname "$0")" && pwd)
name=lifeos-orca-tailnet
port=6768
bin=/opt/lifeos-orca/bin/orca-ide
ts() { docker exec "$name" tailscale "$@"; }
field() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)"; }
as_orca() { (cd / && sudo -n -u lifeos-orca -H timeout 40 "$@"); }
seal() {
  local pass
  pass=$(openssl rand -hex 32)
  printf '%s_KEY=%s\n' "$1" "$(printf '%s' "$pass" | openssl pkeyutl -encrypt -pubin -inkey "$here/approval.pub.pem" -pkeyopt rsa_padding_mode:oaep -pkeyopt rsa_oaep_md:sha256 | base64 -w0)"
  printf '%s_DATA=%s\n' "$1" "$(PASS=$pass openssl enc -aes-256-cbc -pbkdf2 -salt -pass env:PASS | base64 -w0)"
}
check_orca() {
  systemctl is-active --quiet lifeos-orca || { echo ORCA=stopped; exit 1; }
  ss -H -ltn "sport = :$port" | awk -v want="127.0.0.1:$port" '$4==want{ok=1} $4!=want{bad=1} END{exit !(ok && !bad)}' || { echo ORCA=unexpected_listener; exit 1; }
  echo ORCA=running_on_loopback_only
}
check_neighbours() {
  curl -fsS --max-time 8 https://vps-01d88277.vps.ovh.net/api/health | field '"LIFEOS=" + str(d.get("ok"))'
  curl -fsS --max-time 8 http://127.0.0.1:3100/api/health | field '"PAPERCLIP=" + str(d.get("status"))'
}

check_orca
check_neighbours
case "${1:-}" in
enroll)
  free -m | awk '/Mem/{print "MEMORY_MB_FREE=" $7}'
  df -BG --output=avail / | tail -1 | tr -d ' ' | sed 's/^/DISK_FREE=/'
  systemctl show lifeos-orca -p MemoryCurrent -p NRestarts
  echo "GROUPS=$(id -Gn lifeos-orca)"
  as_orca "$bin" --version | head -1 | sed 's/^/ORCA_VERSION=/' || true
  as_orca "$bin" pair --help 2>&1 | head -40 || true
  if ! docker container inspect "$name" >/dev/null 2>&1; then
    image=$(docker inspect -f '{{.Config.Image}}' lifeos-paperclip-tailnet)
    docker run -d --name "$name" --label lifeos.role=orca-tailnet --network host --restart unless-stopped \
      --memory 192m --cpus .35 --cap-drop ALL --security-opt no-new-privileges --log-opt max-size=5m --log-opt max-file=2 \
      -v lifeos-orca-tailnet-state:/var/lib/tailscale --entrypoint tailscaled "$image" \
      --tun=userspace-networking --statedir=/var/lib/tailscale --port=0 >/dev/null
  fi
  [[ $(docker inspect -f '{{index .Config.Labels "lifeos.role"}}' "$name") == orca-tailnet ]]
  for _ in $(seq 1 20); do state=$(ts status --json 2>/dev/null | field 'd.get("BackendState")' 2>/dev/null || true); [[ -n $state && $state != NoState ]] && break; sleep 2; done
  if [[ $state == Running ]]; then echo TAILNET=running; exit 0; fi
  docker exec -d "$name" tailscale up --hostname=orca-ovh --accept-dns=false --accept-routes=false
  for _ in $(seq 1 30); do
    url=$(ts status --json | field 'd.get("AuthURL") or ""')
    if [[ $url == https://login.tailscale.com/a/* ]]; then printf '%s' "$url" | seal LOGIN; echo TAILNET=needs_owner_login; exit 0; fi
    sleep 2
  done
  echo TAILNET=enrollment_unavailable
  exit 1 ;;
pair)
  [[ $(ts status --json | field 'd["BackendState"]') == Running ]] || { echo TAILNET=waiting_for_owner; exit 1; }
  dns=$(ts status --json | field 'd["Self"]["DNSName"].rstrip(".")')
  [[ $dns =~ ^[a-z0-9.-]+\.ts\.net$ ]]
  timeout 60 docker exec "$name" tailscale serve --bg --https=443 "http://127.0.0.1:$port" >/dev/null
  ts serve status --json | python3 -c 'import json,sys; d=json.load(sys.stdin); assert not any((d.get("AllowFunnel") or {}).values()); assert "http://127.0.0.1:6768" in json.dumps(d)'
  echo TAILNET=private_https_ready
  route=$(python3 "$here/check-tailnet.py" "$dns"); echo "$route"
  [[ $route == TAILNET_CHECK=ok* ]] || exit 1
  out=$(mktemp); trap 'rm -f -- "$out"' EXIT
  if ! as_orca "$bin" pair --mobile --rotate --address "wss://$dns" > "$out" 2>&1; then
    echo PAIR=failed; sed -E 's#[a-z]+://[^ ]+#[link]#g; s/[A-Za-z0-9_-]{20,}/[hidden]/g' "$out" | head -20; exit 1
  fi
  seal PAIR < "$out"
  check_orca
  check_neighbours
  echo PAIR=created ;;
disk)
  {
    df -h --output=size,used,avail,pcent / | tail -1
    docker system df
    echo "-- images"; docker image ls --format '{{.Size}} {{.Repository}}:{{.Tag}} {{.ID}} {{.CreatedSince}}'
    echo "-- used by containers"; docker ps -a --format '{{.Names}} {{.State}} {{.Image}}'
    echo "-- folders"; sudo -n timeout 60 du -xhd2 --threshold=200M / 2>/dev/null | sort -rh | head -30
  } 2>&1 | seal DISK
  echo DISK=sealed ;;
maintain)
  containers=$(docker ps -q --no-trunc | sort); volumes=$(docker volume ls -q | sort)
  df -h --output=used,avail,pcent / | tail -1 | sed 's/^/BEFORE=/'
  sudo -n bash "$here/install.sh" || echo MAINTENANCE=reported_a_problem
  [[ $(docker ps -q --no-trunc | sort) == "$containers" ]] && echo CONTAINERS=unchanged || echo CONTAINERS=CHANGED
  [[ $(docker volume ls -q | sort) == "$volumes" ]] && echo VOLUMES=unchanged || echo VOLUMES=CHANGED
  # A backup counts only when it can be restored: load the newest R2 copy into a throwaway database.
  test=lifeos-restore-test-$$
  dump=$(mktemp); trap 'docker rm -fv "$test" >/dev/null 2>&1; rm -f -- "$dump"' EXIT
  docker exec lifeos-backup-1 sh -c '
    export R2_ENDPOINT="${R2_ENDPOINT:-https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com}"
    r2() { aws --endpoint-url "$R2_ENDPOINT" "$@"; }
    key=$(r2 s3api list-objects-v2 --bucket "$R2_BUCKET" --prefix backups/database/daily/ --query "Contents[].Key" --output text | tr "\t" "\n" | sort | tail -1)
    r2 s3 cp "s3://$R2_BUCKET/$key" -' > "$dump" 2>/dev/null
  docker run -d --name "$test" --network none --memory 256m -e POSTGRES_PASSWORD=x postgres:17-alpine >/dev/null
  for _ in $(seq 1 20); do docker exec "$test" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1 && break; sleep 1; done
  docker exec -i "$test" pg_restore -h 127.0.0.1 -U postgres -d postgres --no-owner --no-privileges --exit-on-error < "$dump" >/dev/null 2>&1 && echo RESTORE=worked || echo RESTORE=FAILED
  count="select count(*) || ' tables, ' || coalesce(sum((xpath('/row/n/text()', query_to_xml(format('select count(*) n from %I.%I', schemaname, tablename), true, true, '')))[1]::text::bigint), 0) || ' rows' from pg_tables where schemaname = 'public'"
  docker exec "$test" psql -XAt -h 127.0.0.1 -U postgres -c "$count" | sed 's/^/RESTORED=/'
  docker exec lifeos-db-1 sh -c 'psql -XAt -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "$1"' sh "$count" | sed 's/^/LIVE=/'
  check_orca
  check_neighbours ;;
agents)
  sudo -n bash "$here/install-agents.sh"
  df -h --output=avail / | tail -1 | sed 's/^/DISK_FREE=/'
  free -m | awk '/Mem/{print "MEMORY_MB_FREE=" $7 " OF " $2}'
  check_orca
  check_neighbours ;;
venice)
  sudo -n bash "$here/install-opencode.sh"
  # Open it once in Orca without a question: shows the real start options. Sealed.
  {
    as_orca "$bin" agent launch --agent opencode --worktree "path:/var/lib/lifeos-orca/projects/project-life-mobile" --surface terminal 2>&1 || true
    sleep 9
    pgrep -u lifeos-orca -af 'lifeos-orca-opencode|opencode' | cut -c1-300 || true
    as_orca "$bin" terminal list 2>&1 | head -40 || true
    as_orca "$bin" agent launch --agent not-an-agent 2>&1 | head -20 || true
    journalctl -u lifeos-orca --since -2min --no-pager 2>/dev/null | grep -i opencode | tail -5 || true
  } | seal DISK
  check_orca
  check_neighbours ;;
project)
  repo=/var/lib/lifeos-orca/projects/project-life-mobile
  as_orca test -d "$repo/.git" || { as_orca mkdir -p "${repo%/*}"; as_orca git clone --quiet --filter=blob:none https://github.com/aboubasem1/project-life-mobile.git "$repo"; }
  echo "PROJECT=$(as_orca git -C "$repo" log -1 --format=%h)"
  as_orca "$bin" repo add --path "$repo" --json > /tmp/orca-add.$$ 2>&1 && echo REPO=added || echo REPO=not_added
  { cat /tmp/orca-add.$$; as_orca "$bin" repo list 2>&1; as_orca "$bin" repo --help 2>&1; as_orca "$bin" --help 2>&1; } | seal DISK
  rm -f /tmp/orca-add.$$
  check_orca ;;
status)
  # Check the private HTTPS/WebSocket route without rotating phone pairing.
  if [[ $(ts status --json 2>/dev/null | field 'd.get("BackendState")' 2>/dev/null || true) == Running ]]; then
    echo TAILNET=running
    if ts serve status --json 2>/dev/null | python3 -c 'import json,sys; d=json.load(sys.stdin); assert not any((d.get("AllowFunnel") or {}).values()); assert "http://127.0.0.1:6768" in json.dumps(d)' >/dev/null 2>&1; then
      echo PRIVATE_SERVE=ready
      dns=$(ts status --json | field 'd["Self"]["DNSName"].rstrip(".")')
      if [[ $dns =~ ^[a-z0-9.-]+\.ts\.net$ ]]; then
        route=$(timeout 55 python3 "$here/check-tailnet.py" "$dns" 2>/dev/null || true)
        if [[ $route == TAILNET_CHECK=ok* ]]; then echo WEBSOCKET=ok; else echo WEBSOCKET=failed; fi
      else echo WEBSOCKET=invalid_dns; fi
    else echo PRIVATE_SERVE=not_ready; fi
  else echo TAILNET=not_running; fi
  agent() { as_orca sh -c "cd ~/projects/project-life-mobile && PATH=\"\$HOME/.local/bin:\$PATH\" $1"; }
  # Only the yes or no leaves the host, never the account.
  agent 'claude auth status --json' 2>/dev/null | field '"CLAUDE_SIGNED_IN=" + str(d.get("loggedIn")) + " VIA=" + str(d.get("authMethod"))' || true
  agent 'codex login status' >/dev/null 2>&1 && echo CODEX_SIGNED_IN=True || echo CODEX_SIGNED_IN=False
  # Sealed: names of accounts and places where a sign-in was stored, never its content.
  {
    agent 'claude mcp list' 2>&1 || true
    as_orca "$bin" account list 2>&1 || true
    as_orca "$bin" pair devices 2>&1 || true
    as_orca sh -c 'cd; find . -name ".credentials.json" -o -name "auth.json" -o -name ".claude.json" 2>/dev/null | head -20' || true
    as_orca "$bin" terminal list 2>&1 | head -20 || true
  } | seal DISK
  echo "PHONES_PAIRED=$(as_orca "$bin" pair devices --json 2>/dev/null | field 'sum(x.get("scope") == "mobile" for x in d["result"]["devices"])')"
  echo "CONNECTIONS=$(ss -Htn state established "sport = :$port" | wc -l)" ;;
help)
  # Sealed, read only: what a Paperclip backup has to contain. Names and sizes, never contents.
  {
    app=lifeos-paperclip-pilot-paperclip-1
    docker exec "$app" sh -c 'cd /paperclip; du -ah --max-depth=4 --exclude=./instances/default/db . | sort -k2 | cut -c1-140 | head -120; ls -la instances/default/backups instances/default/data/backups 2>/dev/null | tail -12' 2>&1 || true
    ls -la "$HOME/.local/share/lifeos-paperclip-pilot/backups" 2>&1 || true
    docker exec "$app" sh -c 'command -v pg_dump; id -u; grep -v PASS /dev/null' 2>&1 || true
    ls /opt/lifeos/releases | wc -l; du -sh /opt/lifeos/releases /opt/lifeos/backups 2>&1
    sudo -n sh -c 'journalctl --list-boots | tail -3; journalctl -o short-iso | head -2 | cut -c1-60; for u in docker ssh lifeos-orca; do printf "%s " $u; journalctl -u $u --since -2d | wc -l; done; ls /etc/systemd/journald.conf.d 2>/dev/null; systemctl list-timers --no-pager | tail -20' 2>&1 || true
  } | seal DISK ;;
login)
  repo=/var/lib/lifeos-orca/projects/project-life-mobile
  start() { as_orca "$bin" terminal create --worktree "path:$repo" --title "$1" --command "$2" --json | field 'd["result"]["terminal"]["handle"]'; }
  claude=$(start "Claude Anmeldung" "claude auth login --claudeai")
  codex=$(start "Codex Anmeldung" "codex login --device-auth")
  sleep 15
  { as_orca "$bin" terminal read --terminal "$claude" --json; echo; echo =====; as_orca "$bin" terminal read --terminal "$codex" --json; } 2>&1 | seal DISK
  echo LOGIN=started ;;
screen)
  for handle in $(as_orca "$bin" terminal list --json | grep -oE 'term_[0-9a-f-]{36}' | sort -u); do
    as_orca "$bin" terminal read --terminal "$handle" --screen --json || true
  done 2>&1 | seal DISK ;;
try)
  # Close only the two sign-in terminals this script opened.
  as_orca "$bin" terminal list --json | python3 -c '
import json, sys
def walk(x):
    if isinstance(x, dict):
        if x.get("handle") and x.get("title") in ("Claude Anmeldung", "Codex Anmeldung"): print(x["handle"])
        for v in x.values(): walk(v)
    elif isinstance(x, list):
        for v in x: walk(v)
walk(json.load(sys.stdin))' | sort -u | while read -r handle; do
    as_orca "$bin" terminal close --terminal "$handle" </dev/null >/dev/null 2>&1 && echo TERMINAL=closed || echo TERMINAL=still_open
  done
  out=$(as_orca mktemp -d)
  as_orca bash -s "$out/log" < "$here/try-agents.sh"
  as_orca sh -c "tail -c 2500 $out/log.claude; echo; tail -c 2500 $out/log.codex; echo; tail -c 1500 $out/log.lifeos" | seal DISK
  as_orca rm -r "$out"
  free -m | awk '/Mem/{print "MEMORY_MB_FREE=" $7 " OF " $2}'
  check_orca
  check_neighbours ;;
memory)
  db=$(docker ps -q --filter label=com.docker.compose.project=lifeos --filter label=com.docker.compose.service=db)
  docker exec -i "$db" sh -c 'PGOPTIONS="-c default_transaction_read_only=on" psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -P pager=off' <<'SQL' 2>&1 | seal DISK
\echo changed today, kinds and areas only
SELECT list.key kind, coalesce(item->>'lifeArea','none') area, coalesce(item->>'areaLocked','-') locked, left(item->>'id',9) id_start, left(coalesce(item->>'title',item->>'type',''),24) title_start,
  item->>'createdAt' created, item->>'updatedAt' updated
FROM lifeos_sync_rooms r, jsonb_each(r.snapshot->'lifeOs') list, jsonb_array_elements(CASE jsonb_typeof(list.value) WHEN 'array' THEN list.value ELSE '[]' END) item
WHERE r.room_id IN (SELECT room_id FROM lifeos_agents) AND greatest(item->>'createdAt', item->>'updatedAt') > to_char((now() - interval '12 hours') AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI')
ORDER BY greatest(item->>'createdAt', item->>'updatedAt') DESC LIMIT 25;
SELECT snapshot->>'updatedAt' snapshot_at, snapshot->>'revision' revision, updated_at FROM lifeos_sync_rooms WHERE room_id IN (SELECT room_id FROM lifeos_agents);
\echo agents
SELECT (SELECT count(DISTINCT r.room_id) FROM lifeos_sync_rooms r WHERE r.room_id <= a.room_id) room, name, can_propose, allow_private, areas, last_used_at::timestamptz(0) FROM lifeos_agents a;
\echo proposals
SELECT (SELECT count(DISTINCT r.room_id) FROM lifeos_sync_rooms r WHERE r.room_id <= p.room_id) room, agent_name, status, created_at::timestamptz(0),
  (SELECT count(*) FROM lifeos_sync_rooms r, jsonb_array_elements(coalesce(r.snapshot->'lifeOs'->'knowledge','[]')) k WHERE k->>'id' = 'proposal-' || p.id) in_snapshots,
  (SELECT string_agg(concat_ws('/', 'area=' || coalesce(k->>'lifeArea','none'), 'privacy=' || coalesce(k->>'privacy','auto'), k->>'updatedAt'), ' ') FROM lifeos_sync_rooms r, jsonb_array_elements(coalesce(r.snapshot->'lifeOs'->'knowledge','[]')) k WHERE k->>'id' = 'proposal-' || p.id) state
FROM lifeos_memory_proposals p ORDER BY created_at DESC LIMIT 5;
\echo areas
SELECT coalesce(k->>'lifeArea','none') area, count(*) FROM lifeos_sync_rooms r, jsonb_array_elements(coalesce(r.snapshot->'lifeOs'->'knowledge','[]')) k GROUP BY 1;
SELECT now()::timestamptz(0);
SQL
  ;;
*) echo "Usage: $0 enroll|pair|disk|clean|agents|project|status|help|login|screen|try|memory"; exit 2 ;;
esac
