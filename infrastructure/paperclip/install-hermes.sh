#!/bin/bash
# Add the Hermes CLI to the running private Paperclip instance on the OVH host.
# Does not configure a model key and does not create an agent.
set -euo pipefail
umask 077
src=$(cd "$(dirname "$0")" && pwd)
root="$HOME/.local/share/lifeos-paperclip-pilot"
app=lifeos-paperclip-pilot-paperclip-1
python_image=python:3.13-slim-trixie
cd "$root"
exec 8>.pilot-lock
flock -n 8 || { echo 'HERMES=locked'; exit 1; }
[[ -f compose.yaml && -f tailnet.yaml && -f pilot.env ]]
image=$(docker inspect -f '{{.Config.Image}}' "$app")
[[ "$image" =~ ^ghcr.io/paperclipai/paperclip@sha256:[a-f0-9]{64}$ ]]
export PAPERCLIP_DIGEST="${image##*@}"
[[ $(df -Pm "$root" | awk 'END{print $4}') -ge 2048 ]] || { echo 'HERMES=disk_low'; exit 1; }

healthy() {
  curl -fsS --max-time 5 http://127.0.0.1:3100/api/health 2>/dev/null |
    python3 -c 'import json,sys; d=json.load(sys.stdin); sys.exit(0 if d.get("status")=="ok" and d.get("bootstrapStatus")=="ready" else 1)' 2>/dev/null
}
wait_healthy() { for _ in $(seq 1 60); do healthy && return 0; sleep 2; done; return 1; }
if [[ $(docker inspect -f '{{.State.Status}} {{.State.ExitCode}}' "$app") = 'exited 0' ]]; then
  # The pilot had restart "no" and stays off after a host reboot.
  docker start "$app" >/dev/null
  echo 'PAPERCLIP=started_after_clean_stop'
  wait_healthy || true
fi
if ! healthy; then
  # Status only. No logs, names or settings, because the workflow log is public.
  docker inspect -f 'PAPERCLIP={{.State.Status}} exit={{.State.ExitCode}} oom={{.State.OOMKilled}} started={{.State.StartedAt}} finished={{.State.FinishedAt}}' "$app"
  echo "HOST_BOOT=$(uptime -s) UTC_NOW=$(date -u +%FT%TZ)"
  echo "HTTP=$(curl -s -o /dev/null -m 5 -w '%{http_code}' http://127.0.0.1:3100/api/health || true)"
  awk '/MemAvailable:/{print "AVAILABLE_MIB="int($2/1024)}' /proc/meminfo
  df -Pm "$root" | awk 'END{print "FREE_MIB="$4}'
  echo 'HERMES=paperclip_not_healthy'
  exit 1
fi

port=$(docker exec "$app" sed -n '4p' /paperclip/instances/default/db/postmaster.pid)
[[ "$port" =~ ^[0-9]+$ ]]
running=$(docker run --rm --network "container:$app" -e PGPASSWORD=paperclip postgres:18-alpine \
  psql -XAt -v ON_ERROR_STOP=1 -h 127.0.0.1 -p "$port" -U paperclip -d paperclip \
  -c "select count(*) from heartbeat_runs where status='running'")
[[ "$running" = 0 ]] || { echo 'HERMES=agent_run_active'; exit 1; }

# Backup plus isolated restore test. A failure stops here, before any change.
bash "$src/verify-app-restore.sh"

# Install beside the live files, then switch.
mkdir -p hermes
rm -rf hermes/lib.new
mkdir hermes/lib.new
docker run --rm --user "$(id -u):$(id -g)" --memory 512m --cpus 0.75 -e HOME=/tmp \
  -v "$src/hermes-requirements.txt:/requirements.txt:ro" -v "$root/hermes/lib.new:/target" "$python_image" \
  pip install --quiet --disable-pip-version-check --no-cache-dir --no-compile --only-binary :all: --require-hashes --target /target -r /requirements.txt
chmod -R go+rX hermes hermes/lib.new
install -m 0755 "$src/hermes" hermes/hermes.new
docker run --rm --network none --memory 384m --user node -e HOME=/tmp --entrypoint hermes \
  -v "$root/hermes/lib.new:/opt/hermes:ro" -v "$root/hermes/hermes.new:/usr/local/bin/hermes:ro" "$image" --version | head -1

private() { docker compose --env-file pilot.env -f compose.yaml -f tailnet.yaml "$@"; }
with_hermes() { docker compose --env-file pilot.env -f compose.yaml -f tailnet.yaml -f hermes.yaml "$@"; }
switched=0
rollback() {
  [[ "$switched" = 1 ]] || return 0
  echo 'HERMES=rollback'
  if [[ -d hermes/lib.old ]]; then
    rm -rf hermes/lib; mv hermes/lib.old hermes/lib; mv hermes/hermes.old hermes/hermes; mv hermes/overlay.old hermes.yaml
    with_hermes up -d --force-recreate >/dev/null 2>&1 || true
  else
    rm -f hermes.yaml
    private up -d --force-recreate >/dev/null 2>&1 || true
  fi
  wait_healthy && echo 'PAPERCLIP=restored' || echo 'PAPERCLIP=unhealthy'
}
trap rollback EXIT
rm -rf hermes/lib.old hermes/hermes.old hermes/overlay.old
if [[ -f hermes.yaml && -d hermes/lib ]]; then mv hermes/lib hermes/lib.old; mv hermes/hermes hermes/hermes.old; mv hermes.yaml hermes/overlay.old; fi
switched=1
rm -rf hermes/lib
mv hermes/lib.new hermes/lib
mv hermes/hermes.new hermes/hermes
install -m 0600 "$src/hermes.yaml" hermes.yaml
with_hermes config --quiet
with_hermes up -d --force-recreate >/dev/null 2>&1
wait_healthy
docker exec -i -u node -e HOME=/paperclip "$app" sh -c \
  'umask 077; mkdir -p /paperclip/.hermes; cat > /paperclip/.hermes/config.yaml' < "$src/hermes-config.yaml"
docker exec -u node -e HOME=/paperclip "$app" hermes --version >/dev/null
[[ $(docker inspect -f '{{.Config.Image}}' "$app") = "$image" ]]
switched=0
rm -rf hermes/lib.old hermes/hermes.old hermes/overlay.old
echo "HERMES=installed"
[[ -n $(docker exec "$app" printenv DEEPINFRA_API_KEY || true) ]] && echo 'MODEL_KEY=set' || echo 'MODEL_KEY=missing'
