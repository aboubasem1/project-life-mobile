#!/usr/bin/env bash
# Runs on the host, started by the workflow "Server action". Prints states only: no host names, ids, keys or log lines,
# because the workflow log is public.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
deploy_root=${LIFEOS_DEPLOY_ROOT:-/opt/lifeos}
paperclip=lifeos-paperclip-pilot-paperclip-1
pilot="$HOME/.local/share/lifeos-paperclip-pilot"

lifeos() { docker ps -aq --filter label=com.docker.compose.project=lifeos --filter "label=com.docker.compose.service=$1"; }
# Terse, because the details of an error can contain ids.
lifeos_psql() { docker exec -i "$(lifeos db)" sh -c 'psql -XAtq -v ON_ERROR_STOP=1 -v VERBOSITY=terse -U "$POSTGRES_USER" -d "$POSTGRES_DB"'; }
code() { curl -s -o /dev/null -m 5 -w '%{http_code}' "$1" || true; }
paperclip_code() { code http://127.0.0.1:3100/api/health; }
api_ok() { docker exec "$(lifeos api)" node -e "fetch('http://127.0.0.1:3000/api/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null; }
wait_for() { for _ in $(seq 1 60); do "$@" && return 0; sleep 2; done; return 1; }
paperclip_ok() { [[ $(paperclip_code) == 200 ]]; }
paperclip_sql() {
  local port
  port=$(docker exec "$paperclip" sed -n '4p' /paperclip/instances/default/db/postmaster.pid)
  [[ "$port" =~ ^[0-9]+$ ]]
  docker run --rm --network "container:$paperclip" -e PGPASSWORD=paperclip postgres:18-alpine \
    psql -XAt -v ON_ERROR_STOP=1 -h 127.0.0.1 -p "$port" -U paperclip -d paperclip -c "$1"
}
lock_paperclip() {
  exec 8>"$pilot/.pilot-lock"
  flock -n 8 || { echo "PAPERCLIP=locked_by_another_job"; exit 1; }
  local running
  running=$(paperclip_sql "select count(*) from heartbeat_runs where status='running'")
  [[ "$running" == 0 ]] || { echo "PAPERCLIP=agent_run_active"; exit 1; }
}

status() {
  local service id
  echo "LIFEOS_REVISION=$(basename "$(readlink -f "$deploy_root/current")" | cut -c1-12)"
  for service in db api chatgpt web backup; do
    id=$(lifeos "$service")
    echo "LIFEOS_$service=$([[ -n $id ]] && docker inspect -f '{{.State.Status}} {{with .State.Health}}{{.Status}}{{end}} restarts={{.RestartCount}}' "$id" || echo missing)"
  done
  echo "PAPERCLIP=$(docker inspect -f '{{.State.Status}}' "$paperclip" 2>/dev/null || echo missing) http=$(paperclip_code)"
  echo "SHARED_NETWORK=$(docker network inspect lifeos-agents >/dev/null 2>&1 && echo present || echo absent) PAPERCLIP_JOINED=$(docker inspect -f '{{json .NetworkSettings.Networks}}' "$paperclip" 2>/dev/null | grep -c lifeos-agents || true)"
  paperclip_sql "select 'AGENT='||name||' status='||status from agents order by name" || echo "AGENTS=unreadable"
  docker exec "$(lifeos db)" sh -c "psql -XAt -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" -c \"select 'PAIRED_ROOMS='||count(*) from lifeos_sync_rooms where cardinality(device_tokens)>0\"" || echo "PAIRED_ROOMS=unreadable"
  echo "ENV_WRITABLE=$([[ -w "$deploy_root/shared/.env" ]] && echo yes || echo no) VOICE_CONFIGURED=$(grep -cE '^AVENKIN_PAPERCLIP_TOKEN=.+' "$deploy_root/shared/.env" 2>/dev/null || true)"
  # The value itself never leaves the container.
  docker exec "$(lifeos api)" node -e "const u=process.env.AVENKIN_PAPERCLIP_URL;if(!u)console.log('VOICE_LINK=not_configured');else fetch(u+'/api/companies/'+process.env.AVENKIN_PAPERCLIP_COMPANY_ID+'/agents',{headers:{Authorization:'Bearer '+process.env.AVENKIN_PAPERCLIP_TOKEN},signal:AbortSignal.timeout(8000)}).then(async r=>console.log('VOICE_LINK=http_'+r.status,'OPENCODE='+(r.ok?(await r.json()).find(a=>a.id===process.env.AVENKIN_OPENCODE_AGENT_ID)?.status:'unknown'))).catch(()=>console.log('VOICE_LINK=unreachable'))" || echo "VOICE_LINK=unreadable"
  # The repository is public, so reading proves little. A branch that does not exist gives 422 only to a token that may start jobs.
  docker exec "$(lifeos api)" node -e "const t=process.env.GITHUB_ADMIN_TOKEN,r='VOICE_ROOM='+(process.env.AVENKIN_AGENT_ROOM_ID?'set':'missing')+' CODING=';if(!t)console.log(r+'token_missing');else fetch('https://api.github.com/repos/aboubasem1/project-life-mobile/actions/workflows/ai-change.yml/runs?per_page=1',{headers:{Authorization:'Bearer '+t,'User-Agent':'lifeos'},signal:AbortSignal.timeout(8000)}).then(async x=>{const p=await fetch('https://api.github.com/repos/aboubasem1/project-life-mobile/actions/workflows/ai-change.yml/dispatches',{method:'POST',headers:{Authorization:'Bearer '+t,'User-Agent':'lifeos'},body:JSON.stringify({ref:'no-such-branch-probe'}),signal:AbortSignal.timeout(8000)});console.log(r+'http_'+x.status,'CAN_START='+(p.status===422?'yes':'no_http_'+p.status),'TOKEN_UNTIL='+(x.headers.get('github-authentication-token-expiration')||'unknown').slice(0,10))}).catch(()=>console.log(r+'unreachable'))" || echo "CODING=unreadable"
  # Sizes and counts only. SYNC_FILL: largest room against MAX_SNAPSHOT_CHARS in server/sync-store.ts, a few percent high
  # because Postgres prints JSON with spaces.
  lifeos_psql < "$here/data-size.sql" || echo "DATA_SIZE=unreadable"
  awk -v n="$(nproc)" '{print "CPU_LOAD="$3" CORES="n}' /proc/loadavg
  awk '/MemTotal:/{print "MEMORY_TOTAL_MB="int($2/1024)}' /proc/meminfo
  awk '/MemAvailable:/{print "MEMORY_FREE_MB="int($2/1024)}' /proc/meminfo
  df -Pm / | awk 'END{print "DISK_FREE_MB="$4}'
}

# Unfinished uploads can still have a file in the storage, which the owner may miss. Counts and sizes only.
upload_files() {
  local keys key sizes size files=0 bytes=0 unreadable=0
  keys=$({ echo 'BEGIN;'; cat "$here/cleanup-candidates.sql"; echo 'SELECT storage_key FROM open_upload WHERE NOT linked; ROLLBACK;'; } | lifeos_psql)
  while IFS= read -r key; do
    [[ -n $key ]] || continue
    sizes=$(docker exec -e KEY="$key" "$(lifeos backup)" sh -c 'aws --endpoint-url "${R2_ENDPOINT:-https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com}" s3api list-objects-v2 --bucket "$R2_BUCKET" --prefix "$KEY" --query "Contents[].Size" --output text' 2>/dev/null </dev/null) || { unreadable=$((unreadable + 1)); continue; }
    for size in $sizes; do
      [[ $size =~ ^[0-9]+$ ]] || continue
      files=$((files + 1)); bytes=$((bytes + size))
    done
  done <<< "$keys"
  echo "UPLOAD_FILES_IN_STORAGE=$files KB=$((bytes / 1024)) UNREADABLE=$unreadable"
}

# Removes the unused sync rooms the owner approved. Backup first, everything or nothing.
cleanup_remove() {
  docker exec "$(lifeos backup)" /usr/local/bin/backup-database.sh >/dev/null 2>&1 || { echo "BACKUP=failed NOTHING_REMOVED=yes"; exit 1; }
  docker exec "$(lifeos backup)" /usr/local/bin/backup-database.sh --check >/dev/null 2>&1 || { echo "BACKUP=not_in_r2 NOTHING_REMOVED=yes"; exit 1; }
  echo "BACKUP=stored_here_and_in_r2"
  { echo "BEGIN; SET LOCAL lock_timeout = '10s'; LOCK TABLE lifeos_sync_rooms IN EXCLUSIVE MODE;"
    cat "$here/cleanup-candidates.sql" "$here/cleanup-remove.sql"; } | lifeos_psql || { echo "NOTHING_REMOVED=yes"; exit 1; }
  # With the old store still connected, a device could bring its room back from there.
  docker exec "$(lifeos api)" node -e "const e=process.env;console.log('OLD_STORE='+(e.UPSTASH_REDIS_REST_URL&&e.UPSTASH_REDIS_REST_TOKEN&&!/^(0|false|off|no)$/i.test(e.SYNC_UPSTASH_BRIDGE||'true')?'connected':'not_connected'))" || echo "OLD_STORE=unreadable"
  api_ok && echo "LIFEOS=healthy" || { echo "LIFEOS=not_healthy"; exit 1; }
}

case ${1:-} in
status) status ;;
cleanup-preview)
  { echo 'BEGIN;'; cat "$here/cleanup-candidates.sql" "$here/cleanup-preview.sql"; } | lifeos_psql
  upload_files ;;
cleanup-remove) cleanup_remove ;;
old-store-check) docker exec -i "$(lifeos api)" node --input-type=module - < "$here/old-store-check.mjs" ;;
agents-check) bash "$here/agents-check.sh" ;;
bots-check) python3 "$here/bots-check.py" ;;
yo-claude|yo-codex) python3 "$here/yo-switch.py" "${1#yo-}" ;;
yo-auto-check|yo-auto-on|yo-auto-off) bash "$here/yo-auto.sh" "${1#yo-auto-}" ;;
autonomy-check|autonomy-on|autonomy-off) python3 "$here/autonomy.py" "${1#autonomy-}" ;;
gate-check|gate-on|gate-off) LIFEOS_API="$(lifeos api)" bash "$here/../gate/gate.sh" "${1#gate-}" ;;
fix-codex-sandbox) bash "$here/fix-codex-sandbox.sh" ;;
connect-swarm) LIFEOS_ENV_FILE="$deploy_root/shared/.env" python3 "$here/connect-swarm.py" ;;
hermes-fallback)
  lock_paperclip
  python3 "$here/hermes-fallback.py" ;;
restart-lifeos)
  docker restart "$(lifeos api)" "$(lifeos web)" >/dev/null
  wait_for api_ok && echo "LIFEOS=healthy" || { echo "LIFEOS=not_healthy"; exit 1; } ;;
restart-paperclip)
  lock_paperclip
  docker restart -t 90 "$paperclip" >/dev/null
  wait_for paperclip_ok && echo "PAPERCLIP=healthy" || { echo "PAPERCLIP=not_healthy"; exit 1; } ;;
connect-voice)
  lock_paperclip
  LIFEOS_ENV_FILE="$deploy_root/shared/.env" python3 "$here/../paperclip/connect-voice.py" request ;;
connect-voice-finish)
  LIFEOS_ENV_FILE="$deploy_root/shared/.env" python3 "$here/../paperclip/connect-voice.py" finish ;;
# No restart and no lock: both only add own files and an own agent.
connect-analysis|connect-analysis-finish)
  python3 "$here/../paperclip/connect-analysis.py" "$([[ $1 == *-finish ]] && echo finish || echo request)" ;;
*) echo "Unknown action"; exit 2 ;;
esac
