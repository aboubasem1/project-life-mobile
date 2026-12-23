#!/usr/bin/env bash
# Stream the latest local dump between containers on the same host.
set -euo pipefail
umask 077
stage=preflight
clone=''
finish() {
  result=$?
  if [[ -n "$clone" ]]; then
    docker rm -fv "$clone" >/dev/null 2>&1 || { echo RESTORE=cleanup_failed; exit 1; }
  fi
  if ((result)); then echo "RESTORE=failed stage=$stage"; fi
  exit "$result"
}
trap finish EXIT
exec 8>"$HOME/.lifeos-database-drill.lock"
flock -n 8
service() {
  docker ps -q --filter label=com.docker.compose.project=lifeos --filter "label=com.docker.compose.service=$1"
}
backup=$(service backup)
db=$(service db)
[[ "$db" =~ ^[0-9a-f]{12}$ && "$backup" =~ ^[0-9a-f]{12}$ ]]
[[ $(docker inspect -f '{{.Config.Image}}' "$db") == postgres:17-alpine ]]
image=$(docker inspect -f '{{.Image}}' "$db")
stage=local_daily_dump
dump=$(docker exec "$backup" sh -ec 'cd "${LOCAL_BACKUP_ROOT:-/backups}/database/daily"; ls -1 lifeos-*.dump | sort | tail -1' 2>/dev/null)
[[ "$dump" =~ ^lifeos-[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}-[0-9]{2}-[0-9]{2}Z.dump$ ]]
info=$(docker exec "$backup" sh -ec 'cd "${LOCAL_BACKUP_ROOT:-/backups}/database/daily"; test ! -L "$1"; stat -c "%Y %s" "$1"' sh "$dump")
read -r modified bytes <<< "$info"
age=$(( $(date +%s) - modified ))
[[ $age -ge 60 && $bytes -gt 0 ]]
echo "DAILY_BACKUP_AGE_HOURS=$((age / 3600))"
stage=capacity
awk '/MemAvailable:/{if ($2>=1536*1024) ok=1} END{exit !ok}' /proc/meminfo
free=$(docker exec "$db" df -Pk /var/lib/postgresql/data | awk 'END{print $4}')
((free > 2097152 + bytes / 1024 * 12))
stage=start
clone=$(docker run --network none --log-driver none --memory 768m --cpus 0.6 -d --entrypoint sh "$image" -ec 'export POSTGRES_PASSWORD=$(cat /proc/sys/kernel/random/uuid); exec docker-entrypoint.sh postgres')
for i in {1..45}; do
  if docker exec "$clone" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 1
done
stage=restore
docker exec "$backup" sh -ec 'cd "${LOCAL_BACKUP_ROOT:-/backups}/database/daily"; cat "$1"' sh "$dump" 2>/dev/null |
  docker exec -i "$clone" pg_restore -U postgres -d postgres --single-transaction --exit-on-error --no-owner --no-acl >/dev/null 2>&1
stage=verify
result=$(docker exec -i "$clone" psql -XAt -U postgres -v ON_ERROR_STOP=1 2>/dev/null <<'SQL'
SELECT EXISTS(SELECT FROM lifeos_sync_rooms WHERE snapshot IS NOT NULL),
       EXISTS(SELECT FROM lifeos_objects WHERE status='ready'),
       NOT EXISTS(SELECT FROM lifeos_objects o LEFT JOIN lifeos_sync_rooms r USING(room_id) WHERE r.room_id IS NULL);
SQL
)
IFS='|' read -r snapshots objects integrity <<< "$result"
[[ "$integrity" == t ]]
echo "RESTORE=verified snapshots_present=$snapshots ready_objects_present=$objects references_valid=$integrity"
stage=production_database
docker exec "$db" sh -c 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"' >/dev/null
echo PRODUCTION_DATABASE=accepting_connections

# Read one bounded attachment using the application's own R2 configuration.
stage=sample_selection
sample=$(docker exec -i "$clone" psql -XAt -U postgres -v ON_ERROR_STOP=1 2>/dev/null <<'SQL'
SELECT json_build_array(storage_key, size_bytes, checksum_sha256)
FROM lifeos_objects o
WHERE status='ready' AND size_bytes BETWEEN 1 AND 16777216
  AND category IN ('profile','meals','labs','documents','captures','media','exports')
  AND split_part(storage_key,'/',1)=category AND storage_key NOT ILIKE '%reel%'
  AND original_name NOT ILIKE '%reel%' AND content_type NOT ILIKE 'video/%'
  AND NOT EXISTS (SELECT FROM lifeos_reels r WHERE r.object_id=o.id)
ORDER BY (checksum_sha256 IS NOT NULL) DESC, size_bytes, id LIMIT 1;
SQL
)
stage=snapshot_shape
shape=$(docker exec -i "$clone" psql -XAt -U postgres -v ON_ERROR_STOP=1 2>/dev/null <<'SQL'
SELECT bool_and(COALESCE(jsonb_typeof(snapshot->'revision')='number' AND snapshot ? 'updatedAt',false)),
       bool_or(COALESCE(jsonb_typeof(snapshot->'lifeOs')='object',false))
FROM lifeos_sync_rooms WHERE snapshot IS NOT NULL;
SQL
)
[[ "$shape" == 't|t' ]]
echo RESTORE=snapshot_revision_and_timestamp_present lifeos_payload=present
if [[ -z "$sample" ]]; then
  echo R2_SAMPLE=no_eligible_attachment
  stage=dump_digest
  digest=$(docker exec "$backup" sh -ec 'cd "${LOCAL_BACKUP_ROOT:-/backups}/database/daily"; sha256sum "$1"' sh "$dump" | cut -d' ' -f1)
  [[ "$digest" =~ ^[0-9a-f]{64}$ ]]
  sample=$(printf '["backups/database/daily/%s",%s,"%s"]' "$dump" "$bytes" "$digest")
fi
stage=api_read
api=$(service api)
[[ "$api" =~ ^[0-9a-f]{12}$ ]]
printf '%s\n' "$sample" | timeout 60 docker exec -i "$api" node -e '
const {createHash}=require("node:crypto")
let phase="configuration"
async function check() {
  const [Key,size,expected]=JSON.parse(require("node:fs").readFileSync(0,"utf8"))
  const dump=/^backups\/database\/daily\/lifeos-[0-9TZ-]+\.dump$/.test(Key)
  if (!dump && !/^[a-z]+\/[a-zA-Z0-9_-]+\/[0-9/-]+\/[a-f0-9-]+$/.test(Key)) throw Error()
  const env=k=>(process.env[k]||"").trim()
  const endpoint=env("R2_ENDPOINT") || "https://"+env("R2_ACCOUNT_ID")+".r2.cloudflarestorage.com"
  if (!/^https:\/\/[a-f0-9]{32}(\.eu|\.fedramp)?\.r2\.cloudflarestorage\.com\/?$/i.test(endpoint)) throw Error()
  const credentials={accessKeyId:env("R2_ACCESS_KEY_ID"),secretAccessKey:env("R2_SECRET_ACCESS_KEY")}
  if (!credentials.accessKeyId || !credentials.secretAccessKey) throw Error()
  phase="sdk"
  const {S3Client,GetObjectCommand,HeadObjectCommand}=require("@aws-sdk/client-s3")
  const client=new S3Client({region:env("R2_REGION")||"auto",endpoint,credentials})
  try {
    if(dump) {
      phase="head_dump"
      try {
        const head=await client.send(new HeadObjectCommand({Bucket:env("R2_BUCKET")||"lifeos-production",Key}))
        if(head.ContentLength!==size || size>268435456) throw Error()
      } catch(error) {
        if(error.$metadata?.httpStatusCode!==404) throw error
        console.log("R2_DUMP=exact_copy_missing")
        return
      }
    }
    phase="get"
    const response=await client.send(new GetObjectCommand({Bucket:env("R2_BUCKET")||"lifeos-production",Key}),{abortSignal:AbortSignal.timeout(45000)})
    phase="length"
    if(response.ContentLength!==size) { response.Body.destroy(); throw Error() }
    const hash=createHash("sha256")
    let bytes=0
    for await(const chunk of response.Body) {
      bytes+=chunk.length
      if(bytes>size) throw Error()
      hash.update(chunk)
    }
    if(bytes!==size) throw Error()
    phase="checksum"
    if(expected && hash.digest("hex")!==expected.toLowerCase()) throw Error()
    console.log((dump?"R2_DUMP":"R2_SAMPLE")+"=read_ok size=matched sha256="+(expected?"matched":"unavailable"))
  } finally {client.destroy()}
}
check().catch(()=>{console.log("R2_SAMPLE=failed phase="+phase); process.exitCode=1})
' 2>/dev/null
