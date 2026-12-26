#!/usr/bin/env bash
# Install Orca's official headless release without touching the LifeOS stack.
set -euo pipefail
umask 077
unit=/etc/systemd/system/lifeos-orca.service
prefix=/opt/lifeos-orca
account=lifeos-orca
port=6768
[[ ${1:-} == --install || ${1:-} == --install-loopback ]] || { echo "Usage: sudo bash $0 --install [or --install-loopback]"; exit 2; }
[[ $EUID -eq 0 ]] || { echo "Root required for the isolated system service."; exit 2; }
for cmd in curl sha256sum tar systemctl ss useradd getent; do command -v "$cmd" >/dev/null || { echo "Missing: $cmd"; exit 2; }; done
if [[ $1 == --install-loopback ]]; then
  ip=127.0.0.1
  dependency=""
else
  command -v tailscale >/dev/null || { echo "Missing: tailscale"; exit 2; }
  ip="$(tailscale ip -4 | head -n1)"
  [[ $ip =~ ^100\.([0-9]+)\.[0-9]+\.[0-9]+$ ]] && (( BASH_REMATCH[1] >= 64 && BASH_REMATCH[1] <= 127 )) || { echo "No Tailscale IPv4; refusing public bind."; exit 2; }
  dependency="Requires=tailscaled.service"
fi
if systemctl is-active --quiet lifeos-orca; then
  echo "Orca already active; no changes made."
  exit 0
fi
[[ ! -e "$unit" && ! -e "$prefix" ]] || { echo "Existing Orca installation found; inspect instead of overwriting."; exit 2; }
[[ -z "$(ss -H -ltn "sport = :$port")" ]] || { echo "Port $port already occupied."; exit 2; }
case "$(uname -m)" in x86_64) arch=x64;; aarch64) arch=arm64;; *) echo "Unsupported CPU"; exit 2;; esac
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
base="https://github.com/stablyai/orca/releases/${ORCA_RELEASE:+download/$ORCA_RELEASE}"
[[ -n ${ORCA_RELEASE:-} ]] || base=https://github.com/stablyai/orca/releases/latest/download
archive="orca-server-linux-$arch.tar.gz"
curl --fail --silent --show-error --location --proto '=https' --max-time 180 "$base/$archive" -o "$tmp/$archive"
curl --fail --silent --show-error --location --proto '=https' --max-time 30 "$base/orca-server-sha256sums.txt" -o "$tmp/checksums"
awk -v file="$archive" '$2 == file || $2 == "*"file {print}' "$tmp/checksums" > "$tmp/expected"
[[ $(wc -l < "$tmp/expected") -eq 1 ]] || { echo "Missing or ambiguous archive checksum"; exit 2; }
(cd "$tmp"; sha256sum --check expected)
if getent passwd "$account" >/dev/null; then
  echo "Existing $account user found; inspect instead of reusing automatically."
  exit 2
fi
useradd --system --user-group --create-home --home-dir /var/lib/lifeos-orca --shell /bin/bash "$account"
install -d -m 755 "$prefix"
tar --extract --gzip --file "$tmp/$archive" --directory "$prefix" --strip-components=1 --no-same-owner --no-same-permissions
chgrp -R "$account" "$prefix"
chmod -R g+rX,o-rwx "$prefix"
test -x "$prefix/bin/orca-ide"
runuser -u "$account" -- test -x "$prefix/bin/orca-ide"
cat > "$unit" <<UNIT
[Unit]
Description=LifeOS isolated Orca remote development server
After=network-online.target
Wants=network-online.target
$dependency

[Service]
Type=simple
User=$account
Group=$account
WorkingDirectory=/var/lib/lifeos-orca
Environment=HOME=/var/lib/lifeos-orca
UMask=0077
ExecStart=$prefix/bin/orca-ide serve --bind $ip --pairing-address $ip --port $port --refuse-public
Restart=on-failure
RestartSec=10
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full

[Install]
WantedBy=multi-user.target
UNIT
chmod 644 "$unit"
systemctl daemon-reload
systemctl enable --now lifeos-orca
for i in {1..20}; do
  if systemctl is-active --quiet lifeos-orca && ss -H -ltn "sport = :$port" | awk -v expected="$ip:$port" '$4 == expected {ok=1} END {exit !ok}'; then
    # Ensure no additional public listener appeared.
    if ss -H -ltn "sport = :$port" | awk -v expected="$ip:$port" '$4 != expected {bad=1} END {exit !bad}'; then
      systemctl disable --now lifeos-orca
      echo "Unexpected second listener; service stopped."
      exit 1
    fi
    echo "ORCA_OK: private listener $ip:$port. Pair locally: sudo journalctl -u lifeos-orca -n 40 --no-pager (do not share pairing URL)."
    exit 0
  fi
  sleep 1
done
systemctl disable --now lifeos-orca
echo "Orca startup not verified; service stopped. Inspect journal locally."
exit 1
