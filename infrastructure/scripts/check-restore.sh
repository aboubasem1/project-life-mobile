#!/usr/bin/env bash
# Feed a trusted custom-format LifeOS dump on stdin. Never connects to a host DB.
set -euo pipefail
umask 077
id=$(docker run -d --rm --network none --log-driver none --memory 1g --cpus 1 \
  --tmpfs /var/lib/postgresql/data:rw,nosuid,nodev,size=768m \
  -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=drill \
  postgres:17-alpine -c listen_addresses='')
trap 'docker rm -fv "$id" >/dev/null 2>&1 || true' EXIT
ready=false
for attempt in {1..60}; do
  if docker exec "$id" sh -c 'test "$(cat /proc/1/comm)" = postgres && pg_isready -U postgres -d drill' >/dev/null 2>&1; then
    ready=true
    break
  fi
  sleep 1
done
if [[ $ready != true ]]; then echo "Restore sandbox unavailable" >&2; exit 1; fi
if ! docker exec -i "$id" pg_restore --exit-on-error --single-transaction --no-owner --no-privileges -U postgres -d drill >/dev/null 2>&1; then
  echo "Restore failed" >&2
  exit 1
fi
if ! docker exec "$id" psql -X -U postgres -d drill -v ON_ERROR_STOP=1 \
  -c 'SELECT room_id FROM public.lifeos_sync_rooms LIMIT 1; SELECT 1 FROM public.lifeos_objects LIMIT 1; SELECT 1 FROM public.lifeos_reels LIMIT 1;' >/dev/null 2>&1; then
  echo "Required LifeOS tables unavailable" >&2
  exit 1
fi
echo "Isolated database restore and schema checks passed"
