#!/usr/bin/env bash
# Runs on the host as action "gate-check", "gate-on" or "gate-off": the service behind coding jobs from YO, see gate.py.
# "on" installs it, proves the way from LifeOS with one short real job and takes everything back when that fails.
# The log is public: states only, no brief and no answer.
set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd)
account=lifeos-orca
home=/var/lib/lifeos-orca
name=lifeos-gate
program=/usr/local/lib/lifeos-gate/gate.py
unit=/etc/systemd/system/$name.service
sockets=/var/lib/lifeos-gate-socket
state=/var/lib/lifeos-gate
tools=/opt/lifeos-gate-tools
api=${LIFEOS_API:-}

# One request from inside the LifeOS API, the only caller the gate answers. Prints the fields named in $3.
from_lifeos() {
  docker exec -e M="$1" -e P="$2" -e F="$3" -e B="${4:-}" "$api" node -e '
    const r = require("node:http").request({ socketPath: "/run/lifeos-gate/gate.sock", method: process.env.M, path: process.env.P, timeout: 15000 }, s => {
      let t = ""; s.on("data", d => t += d).on("end", () => { try { const j = JSON.parse(t); console.log(process.env.F.split(",").map(k => JSON.stringify(j[k] ?? null)).join(" ")) } catch { process.exit(1) } process.exit(s.statusCode === 200 ? 0 : 1) }) })
    r.on("error", () => process.exit(1)).on("timeout", () => r.destroy()); r.end(process.env.B)' 2>/dev/null
}
# Node and npm for the type check and the tests, only on the path of the gate. Fixed versions with their checksums, unpacked
# without running any install script. Root owns them, so an agent cannot change them.
unpack() {
  local file
  file=$(mktemp) || return 1
  curl -fsSL --proto '=https' --max-time 180 -o "$file" "$2" &&
    [[ sha512-$(openssl dgst -sha512 -binary "$file" | base64 -w0) == "$3" ]] &&
    sudo -n install -d -m 755 "$1" &&
    sudo -n tar -xzf "$file" -C "$1" --strip-components=1 --no-same-owner --no-same-permissions
  local code=$?
  rm -f -- "$file"
  return $code
}
install_tools() {
  [[ $(uname -m) == x86_64 ]] || return 1
  sudo -n rm -rf "$tools.new" &&
    unpack "$tools.new/node" https://registry.npmjs.org/node-linux-x64/-/node-linux-x64-22.24.0.tgz \
      'sha512-vZYPlB3Ivt4JXaj4/JyQy3FOgL8BrEwEoNMhjDA5NgzfkuuoYq3alI41jqdAMjOXbTp1Uc4mLtkU4YJFeVkKIw==' &&
    unpack "$tools.new/npm" https://registry.npmjs.org/npm/-/npm-10.9.11.tgz \
      'sha512-PakPh1DVnNuaxWehZ9dDQcvBAmpJq7knHiDWKGSxT58V11cDVCZzLh2N+pjMUaT2aKbjzfpbgtc8MXMegN7IjA==' &&
    sudo -n install -d -m 755 "$tools.new/bin" &&
    sudo -n ln -s ../node/bin/node "$tools.new/bin/node" &&
    sudo -n ln -s ../npm/bin/npm-cli.js "$tools.new/bin/npm" &&
    sudo -n ln -s ../npm/bin/npx-cli.js "$tools.new/bin/npx" &&
    sudo -n chmod -R a+rX,go-w "$tools.new" &&
    sudo -n rm -rf "$tools" && sudo -n mv "$tools.new" "$tools"
}
remove() {
  sudo -n systemctl disable --now $name >/dev/null 2>&1
  sudo -n rm -rf "$unit" "$(dirname "$program")" "$sockets/gate.sock" "$state" "$tools" "$tools.new"
  sudo -n systemctl daemon-reload
}
fail() { echo "GATE_STEP=$1"; remove; echo "GATE=taken_back"; exit 1; }

case ${1:-} in
check)
  echo "GATE=$(systemctl is-active $name 2>/dev/null || true)"
  echo "FROM_LIFEOS=$(from_lifeos GET /health ok,waiting || echo unreachable)"
  from_lifeos GET /health agents | grep -oE '"name":"[a-z]+","installed":(true|false),"blockedUntil":(null|[0-9]+)' | sed -E 's/"name":"([a-z]+)","installed":(true|false),"blockedUntil":(.*)/GATE_AGENT=\1 installed=\2 limit_until=\3/'
  sudo -n journalctl -u $name --since -2d --no-pager -o cat 2>/dev/null | grep -E '^(AGENT=[a-z]+ (limit|failed exit=-?[0-9]+)|JOB=error [A-Za-z]+|REQUEST=error [A-Za-z]+)$' | tail -5 || true
  ;;
on)
  [[ -n $api ]] || { echo "GATE=lifeos_not_running"; exit 1; }
  docker exec "$api" test -d /run/lifeos-gate || { echo "GATE=lifeos_has_no_socket_folder"; exit 1; }
  # Without the sandbox rules Claude Code would refuse every step.
  sudo -n grep -q '"autoAllowBashIfSandboxed": true' /etc/claude-code/managed-settings.json || { echo "GATE=needs_autonomy_on"; exit 1; }
  for tool in git python3; do sudo -n -u "$account" -H sh -c "command -v $tool" >/dev/null || { echo "GATE=missing_$tool"; exit 1; }; done
  caller=$(docker exec "$api" id -u)
  [[ $caller =~ ^[1-9][0-9]*$ && $caller != "$(id -u "$account")" ]] || { echo "GATE=unexpected_caller"; exit 1; }
  trap 'fail interrupted' INT TERM HUP
  install_tools || fail tools
  for tool in node npm; do sudo -n -u "$account" -H env PATH="$tools/bin:/usr/bin:/bin" "$tool" --version >/dev/null 2>&1 || fail "tools_$tool"; done
  echo "TOOLS=ready"
  sudo -n install -d -m 755 -o root -g root "$(dirname "$program")" &&
    sudo -n install -m 755 -o root -g root "$here/gate.py" "$program" &&
    sudo -n install -d -m 755 -o "$account" -g "$account" "$sockets" &&
    sudo -n install -d -m 700 -o "$account" -g "$account" "$state" &&
    sudo -n tee "$unit" >/dev/null <<UNIT || fail install
[Unit]
Description=LifeOS: gate between YO and the coding agents
After=network-online.target
Wants=network-online.target
[Service]
User=$account
Environment=HOME=$home GATE_CALLER=$caller GATE_PATH=$home/.local/bin:$tools/bin:/usr/local/bin:/usr/bin:/bin
ExecStart=/usr/bin/python3 -B $program
Restart=on-failure
RestartSec=10
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ReadWritePaths=$home $state $sockets
MemoryHigh=1400M
MemoryMax=1700M
CPUWeight=50
TasksMax=400
[Install]
WantedBy=multi-user.target
UNIT
  sudo -n systemctl daemon-reload && sudo -n systemctl enable $name >/dev/null 2>&1 && sudo -n systemctl restart $name || fail start
  for _ in $(seq 1 20); do from_lifeos GET /health ok >/dev/null && break; sleep 1; done
  from_lifeos GET /health ok >/dev/null || fail not_reachable_from_lifeos
  echo "FROM_LIFEOS=reachable"
  # No other account may get an answer, above all not the one of the agents.
  if sudo -n -u "$account" python3 -c "import socket; s=socket.socket(socket.AF_UNIX); s.settimeout(5); s.connect('$sockets/gate.sock'); s.sendall(b'GET /health HTTP/1.0\r\n\r\n'); raise SystemExit(0 if s.recv(50) else 1)" 2>/dev/null; then fail answers_agents; fi
  echo "AGENTS_REFUSED=yes"
  job=$(cat /proc/sys/kernel/random/uuid)
  from_lifeos POST /jobs state "{\"id\":\"$job\",\"brief\":\"Lege die Datei yo-probe.txt mit dem Wort bereit an. Sonst nichts, keine Tests.\"}" >/dev/null || fail job_not_started
  seen=
  for _ in $(seq 1 70); do
    seen=$(from_lifeos GET "/jobs/$job" state,agent,files)
    [[ $seen == '"queued"'* || $seen == '"running"'* || -z $seen ]] || break
    sleep 5
  done
  from_lifeos DELETE "/jobs/$job" state >/dev/null
  echo "JOB=$(grep -oE '^"[a-z]+" ("[a-z]+"|null)' <<<"$seen" | tr -d '"')"
  [[ $seen == '"done"'* && $seen == *'"path":"yo-probe.txt"'* ]] || fail real_job
  echo "GATE=on"
  ;;
off) remove; echo "GATE=off" ;;
*) echo "Unknown mode"; exit 2 ;;
esac
