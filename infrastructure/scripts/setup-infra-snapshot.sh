#!/bin/sh
set -eu
root=$1
case "$root" in /*) ;; *) exit 1 ;; esac
case "$root" in *[!A-Za-z0-9._/-]*|*//*|*/../*|*/..|*/./*|*/.|/) exit 1 ;; esac
directory="$root/shared/infra-metrics"
install -d -m 0755 "$directory"
# Run once immediately even if cron is not installed.
python3 "$root/current/infrastructure/scripts/infra-snapshot.py" "$directory"
command -v crontab >/dev/null 2>&1 || { echo "Host cron unavailable." >&2; exit 1; }
if command -v systemctl >/dev/null 2>&1 && ! systemctl is-active --quiet cron; then
  echo "Host cron not active." >&2; exit 1
fi
# Preserve unrelated entries, and only replace our exact marker.
tmp=$(mktemp)
trap 'rm -f "$tmp" "$tmp.old"' EXIT HUP INT TERM
if ! LC_ALL=C crontab -l > "$tmp.old" 2>"$tmp"; then
  grep -q '^no crontab for ' "$tmp" || { echo "Cannot read host crontab." >&2; exit 1; }
  : > "$tmp.old"
fi
awk '!/# lifeos-infrastructure-snapshot$/' "$tmp.old" > "$tmp"
printf '*/2 * * * * /usr/bin/python3 %s/current/infrastructure/scripts/infra-snapshot.py %s >/dev/null 2>&1 # lifeos-infrastructure-snapshot\n' "$root" "$directory" >> "$tmp"
crontab "$tmp"
echo "Private host metrics snapshot and cron configured."
