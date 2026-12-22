#!/bin/sh
# Run as the OVH user with access to the Paperclip Docker deployment.
set -eu
umask 077
app=lifeos-paperclip-pilot-paperclip-1
store="$HOME/.local/share/lifeos-paperclip-pilot/backups"
mkdir -p "$store"
exec 9>"$store/.restore-test.lock"
flock -n 9
major=$(docker exec "$app" cat /paperclip/instances/default/db/PG_VERSION)
port=$(docker exec "$app" sed -n '4p' /paperclip/instances/default/db/postmaster.pid)
[ "$major" = 18 ]
case "$port" in ''|*[!0-9]*) exit 2;; esac
available=$(df -Pm "$store" | awk 'END{print $4}')
[ "$available" -ge 2048 ]
awk '/MemAvailable:/{if ($2>=1024*1024) ok=1} END{exit !ok}' /proc/meminfo
docker pull postgres:18-alpine >/dev/null
image=$(docker image inspect postgres:18-alpine --format '{{index .RepoDigests 0}}')
working=$(mktemp -d "$store/.verify.XXXXXXXX")
name="paperclip-restore-${working##*.}"
created=0
cleanup() {
  if [ "$created" = 1 ]; then docker rm -fv "$name" >/dev/null; fi
  rm -rf -- "$working"
}
trap cleanup EXIT
# Embedded PostgreSQL uses application-local credentials. The client shares only its network namespace.
docker run --rm --network "container:$app" --memory=192m --cpus=0.5 -e PGPASSWORD=paperclip "$image" pg_dump -h 127.0.0.1 -p "$port" -U paperclip -d paperclip -Fc --no-owner --no-acl > "$working/paperclip.dump"
test -s "$working/paperclip.dump"
# All restored rows and roles stay inside a network-isolated, temporary PostgreSQL instance.
docker run -d --name "$name" --network none --memory=384m --cpus=0.6 --tmpfs /var/lib/postgresql:rw,size=320m -e POSTGRES_HOST_AUTH_METHOD=trust "$image" >/dev/null
created=1
i=0
until docker exec "$name" pg_isready -q -h 127.0.0.1 -U postgres; do
  i=$((i+1)); [ "$i" -lt 50 ] || exit 1; sleep 1
done
# The official image listens on TCP only after its initialization server shuts down.
docker exec -i "$name" pg_restore -h 127.0.0.1 -U postgres --exit-on-error --single-transaction --no-owner --no-acl -d postgres < "$working/paperclip.dump"
docker exec -i "$name" psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres <<'SQL'
DO $$
DECLARE
  target uuid;
  matched integer;
BEGIN
  SELECT id INTO STRICT target FROM companies WHERE name='LifeOS';
  SELECT count(*) INTO matched FROM (VALUES
    ('OVH und Paperclip','Pilotbetrieb dokumentieren'),
    ('Reels und Wissen','Ein Test-Reel vollständig verarbeiten'),
    ('CoolPod','Ersten vergleichbaren Kühltest planen')
  ) AS wanted(project_name,issue_title)
  WHERE EXISTS (SELECT 1 FROM projects p JOIN issues i ON i.project_id=p.id
    WHERE p.company_id=target AND i.company_id=target AND p.name=wanted.project_name AND i.title=wanted.issue_title);
  IF matched <> 3 THEN RAISE EXCEPTION 'Missing project/task pair'; END IF;
  IF NOT EXISTS (SELECT 1 FROM agents WHERE company_id=target AND name='LifeOS Statusprüfung') THEN
    RAISE EXCEPTION 'Missing status agent';
  END IF;
END $$;
SQL
curl -fsS --max-time 10 http://127.0.0.1:3100/api/health | python3 -c 'import json,sys; assert json.load(sys.stdin)["status"]=="ok"'
curl -fsS --max-time 10 https://vps-01d88277.vps.ovh.net/api/health | python3 -c 'import json,sys; assert json.load(sys.stdin)["ok"] is True'
(cd "$working" && sha256sum paperclip.dump > SHA256SUMS && sha256sum -c SHA256SUMS)
stamp=$(date -u +%Y%m%dT%H%M%SZ)
dest="$store/$stamp"
test ! -e "$dest"
mkdir "$dest"
mv "$working/paperclip.dump" "$working/SHA256SUMS" "$dest/"
printf 'RESTORE_OK projects=3 tasks=3 agent=1 backup_utc=%s bytes=%s\n' "$stamp" "$(stat -c %s "$dest/paperclip.dump")"
