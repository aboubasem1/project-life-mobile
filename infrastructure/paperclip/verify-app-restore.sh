#!/bin/bash
# Keep the entire private bundle on the operator's host.
set -euo pipefail
umask 077
app=lifeos-paperclip-pilot-paperclip-1
root="$HOME/.local/share/lifeos-paperclip-pilot"
store="$root/backups"
# --from-bundle accepts a trusted directory restored from private storage.
mode=create
case "$#" in
  0) ;;
  2) [[ "$1" = --from-bundle && -d "$2" ]] || exit 2
     source_bundle=$(realpath -e -- "$2")
     mode=restore ;;
  *) exit 2 ;;
esac
mkdir -p "$store"
exec 9>"$store/.restore-test.lock"
flock -n 9
[[ $(df -Pm "$store" | awk 'END{print $4}') -ge 2048 ]]
awk '/MemAvailable:/{if ($2>=1536*1024) ok=1} END{exit !ok}' /proc/meminfo
work=$(mktemp -d "$store/.recovery.XXXXXXXX")
tag=${work##*.}
clone=paperclip-recovery-$tag
volume=$clone-state
has_volume=false
cleanup() {
  docker rm -fv "$clone" >/dev/null 2>&1 || true
  if "$has_volume"; then docker volume rm "$volume" >/dev/null; fi
  rm -rf -- "$work"
}
trap cleanup EXIT
db=/paperclip/instances/default/db
client=postgres:18-alpine
if [[ "$mode" = create ]]; then
  bundle="$work/bundle"
  mkdir "$bundle"
  image=$(docker inspect -f '{{.Config.Image}}' "$app")
  [[ "$image" =~ ^ghcr.io/paperclipai/paperclip@sha256:[a-f0-9]{64}$ ]]
  printf '%s\n' "$image" > "$bundle/image"
  [[ $(docker exec "$app" cat "$db/PG_VERSION") = 18 ]]
  port=$(docker exec "$app" sed -n '4p' "$db/postmaster.pid")
  [[ "$port" =~ ^[0-9]+$ ]]
  # A physical online backup includes the checkpoint and WAL needed for the clone.
  docker run --rm --network "container:$app" --memory=192m --cpus=0.5 -e PGPASSWORD=paperclip "$client" pg_basebackup -h 127.0.0.1 -p "$port" -U paperclip -D - -Ft -X fetch -z -c spread > "$bundle/db.tar.gz"
  docker exec "$app" tar -C /paperclip --exclude=./instances/default/db --exclude=./instances/default/logs --exclude=./instances/default/backups -czf - . > "$bundle/files.tar.gz"
  for item in compose.yaml tailnet.yaml pilot.env tailnet-proxy/Caddyfile; do
    [[ -f "$root/$item" && ! -L "$root/$item" ]]
  done
  tar -C "$root" -czf "$bundle/deployment.tar.gz" compose.yaml tailnet.yaml pilot.env tailnet-proxy/Caddyfile
  ownership=$(docker exec "$app" stat -c '%u:%g' "$db")
  [[ "$ownership" =~ ^[0-9]+:[0-9]+$ ]]
  printf '%s\n' "$ownership" > "$bundle/db-owner"
  (cd "$bundle" && sha256sum db-owner image db.tar.gz deployment.tar.gz files.tar.gz > SHA256SUMS)
else
  bundle="$source_bundle"
fi
# Require an exact manifest before reading a config or starting a container.
python3 - "$bundle" <<'PY'
import hashlib, pathlib, re, sys, tarfile
root = pathlib.Path(sys.argv[1])
expected = {"db-owner", "image", "db.tar.gz", "deployment.tar.gz", "files.tar.gz"}
manifest = root / "SHA256SUMS"
def stop():
    sys.exit("RESTORE=bundle_integrity_failed")
if manifest.is_symlink() or not manifest.is_file() or manifest.stat().st_size > 2048:
    stop()
seen = set()
for line in manifest.read_text(encoding="ascii").splitlines():
    match = re.fullmatch(r"([0-9a-f]{64})  ([a-z0-9.-]+)", line)
    if not match: stop()
    digest, name = match.groups()
    path = root / name
    if name not in expected or name in seen or path.is_symlink() or not path.is_file(): stop()
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024*1024), b""): h.update(chunk)
    if h.hexdigest() != digest: stop()
    seen.add(name)
if seen != expected: stop()
with tarfile.open(root / "deployment.tar.gz") as tar:
    entries = tar.getmembers()
    allowed = {"compose.yaml","tailnet.yaml","pilot.env","tailnet-proxy/Caddyfile"}
    if len(entries)!=len(allowed) or {e.name for e in entries}!=allowed or not all(e.isfile() for e in entries): stop()
PY
image=$(cat "$bundle/image")
[[ "$image" =~ ^ghcr.io/paperclipai/paperclip@sha256:[a-f0-9]{64}$ ]]
mkdir "$work/config"
tar -C "$work/config" -xzf "$bundle/deployment.tar.gz"
export PAPERCLIP_DIGEST="${image##*@}"
(cd "$work/config" && docker compose --env-file pilot.env -f compose.yaml -f tailnet.yaml config --quiet)
docker volume create "$volume" >/dev/null
has_volume=true
docker run --rm -i --network none --mount "source=$volume,target=/recovery" --entrypoint sh "$image" -ec 'cd /recovery; tar -xzf -' < "$bundle/files.tar.gz"
# Plain filesystem restore keeps the source UID/GID of the data directory.
ownership=$(cat "$bundle/db-owner")
[[ "$ownership" =~ ^[0-9]+:[0-9]+$ ]]
docker run --rm -i --network none --mount "source=$volume,target=/recovery" --entrypoint sh "$image" -ec 'dir=/recovery/instances/default/db; mkdir -p "$dir"; tar -C "$dir" -xzf -; chown -R "$1" "$dir"; chmod 700 "$dir"' sh "$ownership" < "$bundle/db.tar.gz"
docker run -d --name "$clone" --network none --memory 1280m --memory-swap 1280m --cpus 0.75 --mount "source=$volume,target=/paperclip" --env-file "$work/config/pilot.env" -e HOST=0.0.0.0 -e PAPERCLIP_HOME=/paperclip -e PAPERCLIP_DEPLOYMENT_MODE=authenticated -e PAPERCLIP_PUBLIC_URL=http://localhost:3100 -e HEARTBEAT_SCHEDULER_ENABLED=false "$image" >/dev/null
ready=0
for i in $(seq 1 60); do
  if docker exec "$clone" node -e "fetch('http://127.0.0.1:3100/api/health').then(r=>r.json()).then(d=>process.exit(d.status==='ok'&&d.bootstrapStatus==='ready'?0:1)).catch(()=>process.exit(1))" >/dev/null 2>&1; then ready=1; break; fi
  sleep 2
done
[[ "$ready" = 1 ]] || { echo 'RESTORE=clone_health_failed'; exit 1; }
cloneport=$(docker exec "$clone" sed -n '4p' "$db/postmaster.pid")
readback=$(docker run --rm --network "container:$clone" -e PGPASSWORD=paperclip "$client" psql -XAt -v ON_ERROR_STOP=1 -h 127.0.0.1 -p "$cloneport" -U paperclip -d paperclip -c "select count(distinct p.name) from projects p join companies c on c.id=p.company_id where c.name='LifeOS' and p.name in ('OVH und Paperclip','Reels und Wissen','CoolPod')")
[[ "$readback" = 3 ]]
if [[ "$mode" = restore ]]; then
  echo RESTORE=existing_bundle_ready projects=3 bootstrap=ready network=none
  exit 0
fi
curl -fsS --max-time 10 http://127.0.0.1:3100/api/health | python3 -c 'import json,sys; assert json.load(sys.stdin)["status"]=="ok"'
# Keep the manifest of the package that passed the isolated restore.
(cd "$bundle" && sha256sum --check --status SHA256SUMS)
dest="$store/$(date -u +%Y%m%dT%H%M%SZ)-bundle"
[[ ! -e "$dest" ]]
mv -T "$bundle" "$dest"
echo RESTORE=isolated_application_ready projects=3 production=healthy
