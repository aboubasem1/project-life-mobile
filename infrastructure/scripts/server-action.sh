#!/usr/bin/env bash
# Runs on the host, started by the workflow "Server action". Prints states only: no host names, ids, keys or log lines,
# because the workflow log is public.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
deploy_root=${LIFEOS_DEPLOY_ROOT:-/opt/lifeos}
paperclip=lifeos-paperclip-pilot-paperclip-1
pilot="$HOME/.local/share/lifeos-paperclip-pilot"

lifeos() { docker ps -aq --filter label=com.docker.compose.project=lifeos --filter "label=com.docker.compose.service=$1"; }
lifeos_sql_file() { docker exec -i "$(lifeos db)" sh -c 'psql -XAtq -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$here/$1"; }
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
  lifeos_sql_file data-size.sql || echo "DATA_SIZE=unreadable"
  awk -v n="$(nproc)" '{print "CPU_LOAD="$3" CORES="n}' /proc/loadavg
  awk '/MemTotal:/{print "MEMORY_TOTAL_MB="int($2/1024)}' /proc/meminfo
  awk '/MemAvailable:/{print "MEMORY_FREE_MB="int($2/1024)}' /proc/meminfo
  df -Pm / | awk 'END{print "DISK_FREE_MB="$4}'
}

case ${1:-} in
status) status ;;
cleanup-preview) lifeos_sql_file cleanup-preview.sql ;;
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
