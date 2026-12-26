#!/usr/bin/env bash
# Claude Code and Codex for the isolated Orca user. Runs as root on the OVH host.
# Pinned npm packages are checked against their published SHA-512. The rules in /etc
# belong to root, so neither Orca nor an agent can switch the approval prompts off.
set -euo pipefail
umask 022
account=lifeos-orca
prefix=/opt/lifeos-orca-agents
home=/var/lib/lifeos-orca
[[ $EUID -eq 0 && $(uname -m) == x86_64 ]] || { echo AGENTS=unsupported_host; exit 1; }
marker="managed for lifeos-orca"
for file in /etc/claude-code/managed-settings.json /etc/codex/requirements.toml; do
  if [[ -e $file && ! -e $prefix/rules-installed ]]; then echo AGENTS=foreign_rules_found; exit 1; fi
done
tmp=$(mktemp -d); trap 'rm -rf -- "$tmp"' EXIT
fetch() {
  curl -fsSL --proto '=https' --max-time 150 "https://registry.npmjs.org/$2" -o "$tmp/$1.tgz"
  [[ $(openssl dgst -sha512 -binary "$tmp/$1.tgz" | base64 -w0) == "$3" ]] || { echo "AGENTS=checksum_mismatch_$1"; exit 1; }
  mkdir "$tmp/$1"; tar -xzf "$tmp/$1.tgz" -C "$tmp/$1" --strip-components=1 --no-same-owner
}
fetch claude @anthropic-ai/claude-code-linux-x64/-/claude-code-linux-x64-2.1.358.tgz \
  hJzq7K+oWwLZAe6VlpCAvk2WE3ZQKybzSveBE3a+9VD5ICQHkoc+J5wu1aiabJuTafMImHES9i9CQYI6LfF1KA== &
first=$!
fetch codex @openai/codex/-/codex-0.180.0-linux-x64.tgz \
  J4NDVus5omTCK+onN+a8KFUcXmP2ddc3FB/FPikrGQfIU5eJyMZ/5gu5bvp49+9pbbvx2YwO6VDMqmT+arcyQg== &
wait "$first"; wait $!

mkdir -p /etc/claude-code /etc/codex
cat > /etc/claude-code/managed-settings.json <<'JSON'
{
  "permissions": {
    "defaultMode": "default",
    "disableBypassPermissionsMode": "disable",
    "disableAutoMode": "disable"
  },
  "env": { "DISABLE_AUTOUPDATER": "1" }
}
JSON
cat > /etc/codex/requirements.toml <<TOML
# $marker
allowed_approval_policies = ["untrusted", "on-request"]
allowed_sandbox_modes = ["read-only", "workspace-write"]
TOML

rm -rf "$prefix.new"; mkdir "$prefix.new"
install -m 755 "$tmp/claude/claude" "$prefix.new/claude"
cp -r "$tmp/codex/vendor/x86_64-unknown-linux-musl" "$prefix.new/codex"
touch "$prefix.new/rules-installed"
chown -R root:"$account" "$prefix.new"; chmod -R u=rwX,g=rX,o= "$prefix.new"
rm -rf "$prefix"; mv "$prefix.new" "$prefix"
as_user() { runuser -u "$account" -- env HOME="$home" PATH="$home/.local/bin:$home/.opencode/bin:/usr/local/bin:/usr/bin:/bin" "$@"; }
as_user mkdir -p "$home/.local/bin"
as_user ln -sfn "$prefix/claude" "$home/.local/bin/claude"
as_user ln -sfn "$prefix/codex/bin/codex" "$home/.local/bin/codex"

# Orca must find the programs, and a busy agent must not take memory from LifeOS.
mkdir -p /etc/systemd/system/lifeos-orca.service.d
cat > /etc/systemd/system/lifeos-orca.service.d/agents.conf <<UNIT
[Service]
Environment=PATH=$home/.local/bin:$home/.opencode/bin:/usr/local/bin:/usr/bin:/bin
MemoryHigh=1700M
MemoryMax=2G
CPUWeight=50
UNIT
systemctl daemon-reload
systemctl restart lifeos-orca
for _ in $(seq 1 30); do
  systemctl is-active --quiet lifeos-orca && [[ -n $(ss -H -ltn 'sport = :6768') ]] && break
  sleep 1
done
cd /
echo "CLAUDE=$(as_user claude --version)"
echo "CODEX=$(as_user codex --version 2>/dev/null)"
for path in /etc/claude-code/managed-settings.json /etc/codex/requirements.toml "$prefix/claude"; do
  if as_user test -w "$path"; then echo RULES=writable_by_agent; exit 1; fi
  as_user test -r "$path" || { echo RULES=not_readable; exit 1; }
done
echo RULES=owned_by_root
work=$(as_user mktemp -d)
as_user setpriv --no-new-privs sh -c "cd '$work' && codex sandbox -- true" >/dev/null 2>&1 && echo CODEX_SANDBOX=works || echo CODEX_SANDBOX=unavailable
as_user rm -r "$work"
echo "TOOLS=$(for t in git gh node npm bwrap; do as_user sh -c "command -v $t" >/dev/null && printf '%s ' "$t"; done)"
echo AGENTS=installed
