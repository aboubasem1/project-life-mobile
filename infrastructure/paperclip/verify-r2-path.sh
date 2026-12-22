#!/bin/sh
# Exercise the private backup path with a fresh, synthetic object.
set -eu
containers=$(docker ps -q --filter label=com.docker.compose.service=backup)
set -- $containers
[ "$#" -eq 1 ] || { echo "R2_CHECK=backup_container_ambiguous_or_missing"; exit 1; }
image=$(docker inspect -f '{{.Config.Image}}' "$1")
case "$image" in lifeos-backup:*) ;; *) echo R2_CHECK=unexpected_image; exit 1;; esac
backup=$1
project=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' "$backup")
set -- $(docker ps -q --filter "label=com.docker.compose.project=$project" --filter label=com.docker.compose.service=api)
account=''
if [ "$#" -eq 1 ]; then
  # The API also supports constructing the standard endpoint from its account ID.
  account=$(docker exec "$1" sh -c 'printf %s "${R2_ACCOUNT_ID:-}"')
fi
case "$account" in *[!0-9a-fA-F]*) account='';; esac
docker exec -i -e "PROBE_ACCOUNT=$account" "$backup" sh -s <<'PROBE'
set -eu
umask 077
if [ -z "${R2_ENDPOINT:-}" ] && [ "${#PROBE_ACCOUNT}" -eq 32 ]; then
  R2_ENDPOINT="https://$PROBE_ACCOUNT.r2.cloudflarestorage.com"
  echo R2_ENDPOINT_SOURCE=api_account_id
fi
missing=0
for field in R2_ENDPOINT R2_BUCKET AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY; do
  if ! printenv "$field" | grep -q .; then
    if [ "$field" = R2_ENDPOINT ] && [ -n "${R2_ENDPOINT:-}" ]; then continue; fi
    echo "R2_MISSING=$field"; missing=1
  fi
done
if [ "$missing" != 0 ]; then
  root=${LOCAL_BACKUP_ROOT:-/backups}
  if [ -d "$root/database/daily" ]; then
    count=$(find "$root/database/daily" -maxdepth 1 -name 'lifeos-*.dump' -type f | wc -l)
    echo "R2_LOCAL_DAILY_COUNT=$count"
  fi
  echo R2_CHECK=backup_configuration_incomplete; exit 2
fi
case "$R2_ENDPOINT" in https://*.r2.cloudflarestorage.com|https://*.r2.cloudflarestorage.com/) ;; *) echo R2_CHECK=unknown_endpoint; exit 2;; esac
tmp=$(mktemp -d)
id=$(cat /proc/sys/kernel/random/uuid)
key="backups/paperclip/checks/$id.txt"
remote=0
s3() { aws --endpoint-url "$R2_ENDPOINT" s3api "$@" 2>"$tmp/error"; }
cleanup() {
  code=$?
  if [ "$remote" = 1 ]; then
    if ! s3 delete-object --bucket "$R2_BUCKET" --key "$key" >/dev/null; then echo R2_CHECK=probe_cleanup_failed; code=1; fi
  fi
  rm -rf "$tmp"
  exit "$code"
}
trap cleanup EXIT
printf 'Paperclip restore path test %s\n' "$id" > "$tmp/source"
step() { label=$1; shift; if ! "$@" >/dev/null; then echo "R2_CHECK=${label}_failed"; exit 1; fi; }
step upload s3 put-object --bucket "$R2_BUCKET" --key "$key" --body "$tmp/source"
remote=1
step download s3 get-object --bucket "$R2_BUCKET" --key "$key" "$tmp/restored"
step verify cmp "$tmp/source" "$tmp/restored"
step cleanup s3 delete-object --bucket "$R2_BUCKET" --key "$key"
remote=0
echo R2_CHECK=write_read_compare_delete_passed
PROBE
