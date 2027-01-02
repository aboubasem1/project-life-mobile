#!/usr/bin/env bash
# Runs on the host as action "yo-auto-check", "yo-auto-on" or "yo-auto-off". See yo-auto.py for the rules.
# "on" installs a small timer under the Orca account and takes itself back when it cannot read Orca's limit notes.
set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd)
account=lifeos-orca
program=/usr/local/lib/lifeos-yo-auto/yo-auto.py
unit=/etc/systemd/system/lifeos-yo-auto

as_orca() { (cd / && sudo -n -u "$account" -H python3 -B - "$1" < "$here/yo-auto.py"); }
remove() {
  sudo -n systemctl disable --now lifeos-yo-auto.timer >/dev/null 2>&1
  sudo -n rm -f "$unit.service" "$unit.timer" "$program"
  sudo -n systemctl daemon-reload
}
timer_state() { echo "YO_AUTO=$(systemctl is-active lifeos-yo-auto.timer 2>/dev/null || true)"; }

case ${1:-} in
check)
  as_orca check
  timer_state
  if [[ -e $unit.service ]]; then echo "LAST_RUN=$(systemctl show lifeos-yo-auto.service -p Result --value)"; fi
  sudo -n journalctl -u lifeos-yo-auto.service --since -2d --no-pager -o cat 2>/dev/null | grep -E '^BOT=[A-Za-z]+ (switched|refused)' | tail -5 || true
  ;;
on)
  report=$(as_orca check)
  echo "$report"
  # A limit was reached before, so a right reading must know at least one. Without it the rules cannot be trusted.
  grep -qE '^LIMIT_SOURCE=ok .*notes=[1-9]' <<<"$report" || { echo "YO_AUTO=not_installed"; exit 1; }
  trap 'remove; echo "YO_AUTO=taken_back"; exit 1' INT TERM HUP
  sudo -n install -d -m 755 -o root -g root "$(dirname "$program")" &&
    sudo -n install -d -m 700 -o "$account" -g "$account" /var/lib/lifeos-yo-auto &&
    sudo -n install -m 755 -o root -g root "$here/yo-auto.py" "$program" &&
    sudo -n tee "$unit.service" >/dev/null <<UNIT &&
[Unit]
Description=LifeOS: move Orca bots away from an agent at its usage limit
[Service]
Type=oneshot
User=$account
ExecStart=/usr/bin/python3 -B $program run
TimeoutStartSec=300
NoNewPrivileges=yes
ProtectSystem=strict
ReadWritePaths=/var/lib/lifeos-orca /var/lib/lifeos-yo-auto /tmp
MemoryMax=400M
Nice=10
UNIT
    sudo -n tee "$unit.timer" >/dev/null <<UNIT &&
[Unit]
Description=LifeOS: check the usage limits of the Orca bots
[Timer]
OnBootSec=3min
OnUnitInactiveSec=2min
AccuracySec=20s
[Install]
WantedBy=timers.target
UNIT
    sudo -n systemctl daemon-reload && as_orca seed >/dev/null &&
    sudo -n systemctl start lifeos-yo-auto.service && sudo -n systemctl enable --now lifeos-yo-auto.timer >/dev/null 2>&1 ||
    { remove; echo "YO_AUTO=taken_back"; exit 1; }
  # The service is more restricted than this check, so look at what it saw itself.
  if sudo -n journalctl -u lifeos-yo-auto.service --since -3min --no-pager -o cat 2>/dev/null | grep -q 'state=not-found'; then
    remove; echo "YO_AUTO=taken_back_service_cannot_reach_orca"; exit 1
  fi
  as_orca check | grep '^BOT='
  timer_state
  ;;
off) remove; timer_state ;;
*) echo "Unknown mode"; exit 2 ;;
esac
