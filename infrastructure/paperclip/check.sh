#!/bin/sh
# Read-only Linux host snapshot. No Docker changes, env dumps or uploads.
set -eu
fail() { echo "STOP: $1" >&2; exit 2; }
command -v docker >/dev/null || fail "Docker fehlt"
docker compose version >/dev/null || fail "Compose fehlt"
docker info >/dev/null 2>&1 || fail "Docker ist nicht erreichbar"
root=$(docker info --format '{{.DockerRootDir}}')
test -d "$root" || fail "Docker-Datenpfad nicht lokal"
cpu=$(nproc)
mem=$(awk '/^MemAvailable:/{print int($2/1024)}' /proc/meminfo)
disk=$(df -Pk "$root" | awk 'END{print int($4/1024)}')
load=$(awk '{print $2}' /proc/loadavg)
printf 'CPU=%s MemAvailableMiB=%s DockerFreeMiB=%s Load5=%s\n' "$cpu" "$mem" "$disk" "$load"
[ "$cpu" -ge 2 ] || fail "CPU"
[ "$mem" -ge 2048 ] || fail "RAM"
[ "$disk" -ge 10240 ] || fail "Speicher"
awk -v l="$load" -v n="$cpu" 'BEGIN{exit !(l<n*0.75)}' || fail "Last"
ports=$(ss -H -ltn 'sport = :3100') || fail "Portstatus fehlt"
[ -z "$ports" ] || fail "Port 3100 belegt"
echo "Pilotwerte erreicht. Unter Reel-Last wiederholen und LifeOS separat prüfen."
