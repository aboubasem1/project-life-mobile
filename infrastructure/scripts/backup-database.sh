#!/bin/sh
# Without options: dump the LifeOS database, keep a copy on this server and one in R2.
# --check:           succeed only if R2 holds a LifeOS dump that is younger than 26 hours.
# --store-paperclip: save the archive given on stdin in R2. It must not contain any keys.
set -eu
umask 077

# Same rule as the API: the endpoint follows from the Cloudflare account when it is not set.
if [ -z "${R2_ENDPOINT:-}" ] && [ -n "${R2_ACCOUNT_ID:-}" ]; then
  R2_ENDPOINT="https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com"
fi
backup_tmp=$(mktemp -d)
trap 'rm -rf -- "$backup_tmp"' EXIT HUP INT TERM
timestamp=$(date -u +%Y-%m-%dT%H-%M-%SZ)
local_backup_root=${LOCAL_BACKUP_ROOT:-/backups}

r2_configured() {
  [ -n "${R2_ENDPOINT:-}" ] && [ -n "${R2_BUCKET:-}" ] \
    && [ -n "${AWS_ACCESS_KEY_ID:-}" ] && [ -n "${AWS_SECRET_ACCESS_KEY:-}" ]
}

aws_r2() {
  aws --endpoint-url "$R2_ENDPOINT" --cli-connect-timeout 15 --cli-read-timeout 60 "$@"
}

# upload FILE FOLDER: the copy counts only when R2 reports the same size.
upload() {
  key="backups/$2/$(basename "$1")"
  aws_r2 s3 cp "$1" "s3://$R2_BUCKET/$key" --only-show-errors
  stored=$(aws_r2 s3api head-object --bucket "$R2_BUCKET" --key "$key" --query ContentLength --output text)
  [ "$stored" = "$(wc -c < "$1" | tr -d ' ')" ] || { echo "R2 copy of $key is incomplete." >&2; return 1; }
}

# Keys in FOLDER, oldest first. Names start with the UTC time, so they sort by age.
list_r2() {
  aws_r2 s3api list-objects-v2 --bucket "$R2_BUCKET" --prefix "backups/$1/" \
    --query 'Contents[].Key' --output text | tr '\t' '\n' | sed '/^$/d;/^None$/d' | sort
}

prune_r2() {
  list_r2 "$1" > "$backup_tmp/keys"
  remove=$(($(wc -l < "$backup_tmp/keys") - $2))
  [ "$remove" -gt 0 ] || return 0
  head -n "$remove" "$backup_tmp/keys" | while IFS= read -r key; do
    case "$key" in
      "backups/$1/"*) aws_r2 s3 rm "s3://$R2_BUCKET/$key" --only-show-errors ;;
      *) echo "Refusing to prune unexpected R2 key." >&2; exit 1 ;;
    esac
  done
}

prune_local() {
  target="$local_backup_root/$1"
  find "$target" -maxdepth 1 -type f -name 'lifeos-*.dump' | sort -r | awk -v keep="$2" 'NR > keep' \
    | while IFS= read -r old_backup; do rm -f -- "$old_backup"; done
}

case "${1:-}" in
  '') ;;
  --check)
    r2_configured || { echo "R2 is not configured for backups." >&2; exit 1; }
    newest=$(list_r2 database/daily | tail -n 1)
    oldest_allowed="backups/database/daily/lifeos-$(date -u -d "@$(($(date +%s) - 93600))" +%Y-%m-%dT%H-%M-%SZ)"
    [ -n "$newest" ] && [ "$(printf '%s\n%s\n' "$oldest_allowed" "$newest" | sort | tail -n 1)" = "$newest" ] \
      || { echo "No recent database backup in R2." >&2; exit 1; }
    echo "Off-server backup is recent: $(basename "$newest")"
    exit 0 ;;
  --store-paperclip)
    r2_configured || { echo "R2 is not configured for backups." >&2; exit 1; }
    archive="$backup_tmp/paperclip-$timestamp.tar.gz"
    cat > "$archive"
    tar -tzf "$archive" > /dev/null
    upload "$archive" paperclip/daily
    if [ "$(date -u +%u)" = 7 ]; then upload "$archive" paperclip/weekly; fi
    prune_r2 paperclip/daily 7
    prune_r2 paperclip/weekly 4
    echo "Paperclip backup stored off the server: $timestamp"
    exit 0 ;;
  *) echo "Unknown option." >&2; exit 2 ;;
esac

for variable in PGHOST PGUSER PGPASSWORD PGDATABASE; do
  value=$(printenv "$variable" 2>/dev/null || true)
  if [ -z "$value" ]; then
    echo "$variable is required for database backups." >&2
    exit 1
  fi
done

backup_file="$backup_tmp/lifeos-$timestamp.dump"

pg_dump \
  --host "$PGHOST" \
  --port "${PGPORT:-5432}" \
  --username "$PGUSER" \
  --dbname "$PGDATABASE" \
  --format custom \
  --compress 9 \
  --no-owner \
  --no-privileges \
  --file "$backup_file"
pg_restore --list "$backup_file" > /dev/null

folders=daily
if [ "$(date -u +%u)" = 7 ]; then folders="$folders weekly"; fi
if [ "$(date -u +%d)" = 01 ]; then folders="$folders monthly"; fi

# The local copy comes first, so a problem with R2 never costs the backup itself.
for folder in $folders; do
  mkdir -p "$local_backup_root/database/$folder"
  cp "$backup_file" "$local_backup_root/database/$folder/"
done
for rule in daily:7 weekly:4 monthly:3; do
  mkdir -p "$local_backup_root/database/${rule%:*}"
  prune_local "database/${rule%:*}" "${rule#*:}"
done

if r2_configured; then
  for folder in $folders; do upload "$backup_file" "database/$folder"; done
  for rule in daily:7 weekly:4 monthly:3; do prune_r2 "database/${rule%:*}" "${rule#*:}"; done
  echo "Database backup completed on this server and in R2: $timestamp"
else
  echo "Database backup completed on this server only, R2 is not configured: $timestamp" >&2
fi
