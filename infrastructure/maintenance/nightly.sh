#!/bin/bash
# Nightly care of the OVH host, started by lifeos-maintenance.timer as root.
# 1. Paperclip and Hermes: tasks, agents, skills and memories go to R2. Keys never do.
# 2. Old LifeOS versions and build leftovers go. The newest three versions stay for a rollback.
# Volumes, databases, backups and foreign containers are never touched. Prints counts only.
set -uo pipefail
umask 077
app=lifeos-paperclip-pilot-paperclip-1
root=/opt/lifeos
failed=0
work=$(mktemp -d); trap 'rm -rf -- "$work"' EXIT

paperclip() {
  local dump
  # Paperclip writes this dump itself every hour.
  dump=$(docker exec "$app" sh -c 'cd /paperclip && find instances/default/data/backups -name "paperclip-*.sql.gz" -mmin -180 | sort | tail -1')
  [[ $dump =~ ^instances/default/data/backups/paperclip-[0-9-]+\.sql\.gz$ ]] || { echo PAPERCLIP=no_recent_dump; return 1; }
  docker exec "$app" sh -c 'cd /paperclip && set -- "$1"; for p in .hermes/SOUL.md .hermes/config.yaml .hermes/memories .hermes/skills .hermes/cron instances/default/companies instances/default/skills instances/default/data/storage; do [ ! -e "$p" ] || set -- "$@" "$p"; done; tar -czf - "$@"' sh "$dump" > "$work/paperclip.tar.gz" || { echo PAPERCLIP=archive_failed; return 1; }
  docker exec "$app" sh -c 'cd /paperclip && tar -cf - .hermes/.env .hermes/lifeos-key .hermes/auth.json instances/default/secrets' > "$work/keys.tar" 2>/dev/null
  python3 -I "$(dirname "$0")/find-keys.py" "$work/paperclip.tar.gz" "$work/keys.tar" || { echo PAPERCLIP=refused_key_found_or_not_checked; return 1; }
  docker exec -i lifeos-backup-1 backup-database.sh --store-paperclip < "$work/paperclip.tar.gz" >/dev/null || { echo PAPERCLIP=upload_failed; return 1; }
  echo "PAPERCLIP=stored_off_server SIZE_KB=$(($(stat -c %s "$work/paperclip.tar.gz") / 1024))"
}

clean() {
  exec 9> "$root/deploy.lock"
  flock -n 9 || { echo CLEAN=skipped_deployment_running; return 0; }
  local -A keep=()
  local tag image removed=0 folders=0
  tag=$(basename "$(readlink -f "$root/current")")
  [[ $tag =~ ^[0-9a-f]{40}$ ]] || { echo CLEAN=refused_no_current_version; return 1; }
  keep[$tag]=1
  while read -r image; do keep[${image##*:}]=1; done < <(docker ps -a --format '{{.Image}}' | grep '^lifeos-')
  while read -r tag; do keep[$tag]=1; done < <(docker image ls lifeos-api --format '{{.CreatedAt}}|{{.Tag}}' | sort -r | cut -d'|' -f2 | grep -E '^[0-9a-f]{40}$' | head -3)
  while read -r image; do
    tag=${image##*:}
    [[ $image =~ ^lifeos-(api|web|backup):[0-9a-f]{40}$ && -z ${keep[$tag]:-} ]] || continue
    # Without --force Docker refuses an image that a container still uses.
    docker image rm "$image" >/dev/null 2>&1 && removed=$((removed + 1))
  done < <(docker image ls --format '{{.Repository}}:{{.Tag}}')
  for folder in "$root"/releases/*; do
    tag=$(basename "$folder")
    [[ $tag =~ ^[0-9a-f]{40}$ && -d $folder && ! -L $folder && -z ${keep[$tag]:-} ]] || continue
    rm -rf -- "$folder" && folders=$((folders + 1))
  done
  docker builder prune -af --filter until=48h >/dev/null 2>&1
  echo "CLEAN=done VERSIONS_KEPT=${#keep[@]} IMAGES_REMOVED=$removed FOLDERS_REMOVED=$folders"
}

paperclip || failed=1
clean || failed=1
docker exec lifeos-backup-1 backup-database.sh --check >/dev/null 2>&1 && echo DATABASE=recent_copy_off_server || { echo DATABASE=no_recent_copy_off_server; failed=1; }
df -h --output=used,avail,pcent / | tail -1 | sed 's/^ */DISK=/'
exit $failed
