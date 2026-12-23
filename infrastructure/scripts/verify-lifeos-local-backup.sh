#!/usr/bin/env bash
# Stream the latest local dump between containers on the same host.
set -euo pipefail
umask 077
stage=preflight
clone=''
pending_probe=0
finish() {
  result=$?
  if ((pending_probe)); then
    attachment remove "$probe_key" || { echo ATTACHMENT=cleanup_failed; result=1; }
  fi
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
stage=backup_route
docker exec "$backup" sh -ec '
  missing=0
  for field in R2_ENDPOINT R2_BUCKET AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY; do
    if ! printenv "$field" | grep -q .; then
      echo "BACKUP_MISSING=$field"
      missing=1
    fi
  done
  if [ "$missing" = 1 ]; then echo BACKUP_ROUTE=local; else echo BACKUP_ROUTE=r2; fi
'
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
  const {S3Client,GetObjectCommand,HeadObjectCommand,ListObjectsV2Command}=require("@aws-sdk/client-s3")
  const client=new S3Client({region:env("R2_REGION")||"auto",endpoint,credentials})
  try {
    phase="inventory"
    const Bucket=env("R2_BUCKET")||"lifeos-production"
    const counts={daily:0,weekly:0,monthly:0}
    let newest=null,token
    for(let page=0;page<10;page++){
      const list=await client.send(new ListObjectsV2Command({
        Bucket,Prefix:"backups/database/",ContinuationToken:token,MaxKeys:1000
      }))
      for(const item of list.Contents||[]){
        const m=/^backups\/database\/(daily|weekly|monthly)\/lifeos-(\d{4}-\d\d-\d\dT\d\d)-(\d\d)-(\d\d)Z\.dump$/.exec(item.Key)
        if(!m || !(item.Size>5)) continue
        const timestamp=Date.parse(m[2]+":"+m[3]+":"+m[4]+"Z")
        if(!Number.isFinite(timestamp) || timestamp>Date.now()) continue
        counts[m[1]]++
        if(!newest || timestamp>newest.timestamp) newest={key:item.Key,timestamp}
      }
      if(!list.IsTruncated) break
      token=list.NextContinuationToken
      if(!token || page===9) throw Error()
    }
    console.log("R2_INVENTORY=daily:"+counts.daily+" weekly:"+counts.weekly+" monthly:"+counts.monthly)
    if(newest){
      phase="archive_header"
      const header=await client.send(new GetObjectCommand({Bucket,Key:newest.key,Range:"bytes=0-4"}))
      if(header.ContentLength!==5){header.Body.destroy();throw Error()}
      if(await header.Body.transformToString()!=="PGDMP") throw Error()
      console.log("R2_NEWEST=pg_header_ok age_hours="+Math.floor((Date.now()-newest.timestamp)/3600000))
    } else {
      console.log("R2_NEWEST=no_matching_archive")
    }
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
check().catch(()=>{console.log("R2_CHECK=failed phase="+phase); process.exitCode=1})
' 2>/dev/null

# Exercise R2 with a synthetic archive only. Both databases use the
# disposable, network-isolated cluster. Never export the restored database.
stage=fixture
docker exec "$clone" createdb -U postgres -T template0 drill_source
docker exec "$clone" createdb -U postgres -T template0 drill_target
docker exec "$clone" psql -X -U postgres -d drill_source -v ON_ERROR_STOP=1 -c "CREATE TABLE probe(id int PRIMARY KEY); INSERT INTO probe VALUES (17),(23);" >/dev/null
# Only operate on this run's generated test key. No user object can be selected.
probe_id=$(cat /proc/sys/kernel/random/uuid)
[[ "$probe_id" =~ ^[0-9a-f-]{36}$ ]]
probe_key="backups/database/checks/$probe_id.attachment"
attachment() {
  timeout 75 docker exec "$api" node -e '
const {createHash}=require("node:crypto")
let phase="configuration"
async function run(){
  const env=k=>(process.env[k]||"").trim()
  const endpoint=env("R2_ENDPOINT") || "https://"+env("R2_ACCOUNT_ID")+".r2.cloudflarestorage.com"
  if (!/^https:\/\/[a-f0-9]{32}(\.eu|\.fedramp)?\.r2\.cloudflarestorage\.com\/?$/i.test(endpoint)) throw Error()
  const credentials={accessKeyId:env("R2_ACCESS_KEY_ID"),secretAccessKey:env("R2_SECRET_ACCESS_KEY")}
  if (!credentials.accessKeyId || !credentials.secretAccessKey) throw Error()
  phase="sdk"
  const {S3Client,GetObjectCommand,HeadObjectCommand,PutObjectCommand,DeleteObjectCommand}=require("@aws-sdk/client-s3")
  const client=new S3Client({region:env("R2_REGION")||"auto",endpoint,credentials})

  const Bucket=env("R2_BUCKET")
  if(!Bucket) throw Error()
  const send=cmd=>client.send(cmd,{abortSignal:AbortSignal.timeout(15000)})

  const [action,Key,bytes,digest]=process.argv.slice(1)
  if(!/^backups\/database\/checks\/[0-9a-f-]{36}\.attachment$/.test(Key))throw Error()
  try {
    if(action==="put"){
      const Body=Buffer.from("LifeOS recovery fixture "+Key)
      await send(new PutObjectCommand({Bucket,Key,Body,IfNoneMatch:"*"}))
    }else if(action==="check"){
      const obj=await send(new GetObjectCommand({Bucket,Key}))
      if(obj.ContentLength!==Number(bytes)||obj.ContentLength>256){obj.Body.destroy();throw Error()}
      const restored=Buffer.from(await obj.Body.transformToByteArray())
      if(restored.length!==Number(bytes)||createHash("sha256").update(restored).digest("hex")!==digest)throw Error()
    }else if(action==="remove"){
      await send(new DeleteObjectCommand({Bucket,Key}))
      try {await send(new HeadObjectCommand({Bucket,Key}));throw Error()}
      catch(e){if(e.$metadata?.httpStatusCode!==404)throw e}
    }else throw Error()
  } finally {client.destroy()}
}
run().catch(()=>{process.exitCode=1})
' "$@" >/dev/null 2>&1
}
stage=attachment_upload
attachment put "$probe_key"
pending_probe=1
stage=attachment_metadata
docker exec -i "$clone" psql -X -U postgres -d drill_source -v ON_ERROR_STOP=1 -v key="$probe_key" >/dev/null 2>&1 <<'SQL'
CREATE TABLE attachment_probe(storage_key text PRIMARY KEY, size_bytes bigint, checksum_sha256 text);
INSERT INTO attachment_probe SELECT :'key',octet_length(body),encode(sha256(body),'hex')
FROM (SELECT convert_to('LifeOS recovery fixture ' || :'key','UTF8') AS body) f;
SQL
stage=encrypted_r2_drill
docker exec "$clone" pg_dump -U postgres -Fc --no-owner --no-acl -t public.probe -t public.attachment_probe drill_source |
  timeout 100 docker exec -i "$api" node -e '
const {randomUUID,randomBytes,createCipheriv,createDecipheriv}=require("node:crypto")
let phase="configuration"
async function roundtrip() {
  const env=k=>(process.env[k]||"").trim()
  const endpoint=env("R2_ENDPOINT") || "https://"+env("R2_ACCOUNT_ID")+".r2.cloudflarestorage.com"
  if (!/^https:\/\/[a-f0-9]{32}(\.eu|\.fedramp)?\.r2\.cloudflarestorage\.com\/?$/i.test(endpoint)) throw Error()
  const credentials={accessKeyId:env("R2_ACCESS_KEY_ID"),secretAccessKey:env("R2_SECRET_ACCESS_KEY")}
  if (!credentials.accessKeyId || !credentials.secretAccessKey) throw Error()
  phase="sdk"
  const {S3Client,GetObjectCommand,HeadObjectCommand,PutObjectCommand,DeleteObjectCommand}=require("@aws-sdk/client-s3")
  const client=new S3Client({region:env("R2_REGION")||"auto",endpoint,credentials})

  const Bucket=env("R2_BUCKET")
  if(!Bucket) throw Error()
  const Key="backups/database/checks/"+randomUUID()+".test"
  const send=cmd=>client.send(cmd,{abortSignal:AbortSignal.timeout(15000)})
  const secret=randomBytes(32)
  let pending=false
  try {
    phase="fixture"
    const plain=require("node:fs").readFileSync(0)
    if(plain.length>1048576 || plain.subarray(0,5).toString()!=="PGDMP") throw Error()
    const iv=randomBytes(12)
    const enc=createCipheriv("aes-256-gcm",secret,iv)
    const body=Buffer.concat([iv,enc.update(plain),enc.final(),enc.getAuthTag()])
    phase="upload"
    await send(new PutObjectCommand({Bucket,Key,Body:body,IfNoneMatch:"*"}))
    pending=true
    phase="download"
    const res=await send(new GetObjectCommand({Bucket,Key}))
    if(res.ContentLength!==body.length){res.Body.destroy();throw Error()}
    const data=Buffer.from(await res.Body.transformToByteArray())
    phase="decrypt"
    const dec=createDecipheriv("aes-256-gcm",secret,data.subarray(0,12))
    dec.setAuthTag(data.subarray(-16))
    const restored=Buffer.concat([dec.update(data.subarray(12,-16)),dec.final()])
    if(!restored.equals(plain)) throw Error()
    phase="cleanup"
    await send(new DeleteObjectCommand({Bucket,Key}))
    try {
      await send(new HeadObjectCommand({Bucket,Key}))
      throw Error()
    } catch(err) {
      if(err.$metadata?.httpStatusCode!==404) throw err
    }
    pending=false
    process.stdout.write(restored)
  } finally {
    secret.fill(0)
    try {
      if(pending) await send(new DeleteObjectCommand({Bucket,Key}))
    } finally {client.destroy()}
  }
}
roundtrip().catch(()=>{console.error("R2_DRILL=failed phase="+phase);process.exitCode=1})
' |
  docker exec -i "$clone" pg_restore -U postgres -d drill_target --single-transaction --exit-on-error --no-owner --no-acl >/dev/null 2>&1
stage=fixture_check
rows=$(docker exec "$clone" psql -XAt -U postgres -d drill_target -v ON_ERROR_STOP=1 -c 'SELECT array_agg(id ORDER BY id) FROM public.probe')
[[ "$rows" == '{17,23}' ]]
echo R2_DRILL=synthetic_encrypted_restore_verified cleanup=confirmed

stage=attachment_lookup
meta=$(docker exec "$clone" psql -XAt -U postgres -d drill_target -v ON_ERROR_STOP=1 -c 'SELECT storage_key,size_bytes,checksum_sha256 FROM public.attachment_probe' 2>/dev/null)
IFS='|' read -r restored_key length checksum <<< "$meta"
[[ "$restored_key" == "$probe_key" && "$length" =~ ^[0-9]{1,3}$ && "$checksum" =~ ^[a-f0-9]{64}$ ]]
stage=attachment_read
attachment check "$restored_key" "$length" "$checksum"
stage=attachment_cleanup
attachment remove "$probe_key"
pending_probe=0
echo ATTACHMENT=synthetic_restored_reference_verified size=matched sha256=matched cleanup=confirmed
