#!/bin/bash
# Installs the nightly care on the OVH host as root and runs it once. Safe to repeat.
set -euo pipefail
umask 022
here=$(cd "$(dirname "$0")" && pwd)
target=/opt/lifeos-maintenance
[[ $EUID -eq 0 ]] || { echo MAINTENANCE=needs_root; exit 1; }
install -d -m 755 "$target"
install -m 755 "$here/nightly.sh" "$target/nightly.sh"
install -m 644 "$here/find-keys.py" "$target/find-keys.py"
cat > /etc/systemd/system/lifeos-maintenance.service <<UNIT
[Unit]
Description=LifeOS nightly backup copy and clean-up
After=docker.service
[Service]
Type=oneshot
ExecStart=$target/nightly.sh
Nice=10
IOSchedulingClass=idle
TimeoutStartSec=20min
UNIT
cat > /etc/systemd/system/lifeos-maintenance.timer <<UNIT
[Unit]
Description=LifeOS nightly backup copy and clean-up
[Timer]
OnCalendar=*-*-* 03:45:00 Europe/Berlin
Persistent=true
[Install]
WantedBy=timers.target
UNIT
# Logs may use 500 MB in total.
mkdir -p /etc/systemd/journald.conf.d
printf '[Journal]\nSystemMaxUse=500M\n' > /etc/systemd/journald.conf.d/lifeos.conf
systemctl daemon-reload
systemctl restart systemd-journald
journalctl --vacuum-size=500M >/dev/null 2>&1
systemctl enable --now lifeos-maintenance.timer >/dev/null 2>&1
echo "TIMER=$(systemctl is-active lifeos-maintenance.timer)"
"$target/nightly.sh"
