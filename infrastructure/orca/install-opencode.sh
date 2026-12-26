#!/usr/bin/env bash
# Venice inside Orca through the OpenCode program that is already on the host. Runs as root.
# The program, its start script and the rules belong to root: every command and every change
# needs the owner's approval, and the "approve everything" start options are dropped.
# Only the models below can be chosen. The Venice key stays in the Orca user's own file.
set -euo pipefail
umask 022
account=lifeos-orca
home=/var/lib/lifeos-orca
prefix=/opt/lifeos-orca-opencode
sum=e92f7128630d206bd32ae5a8e9adfed106b1c97082ffdc591e742ae6a396d34f # OpenCode 2.6.7, linux-x64
key=$home/.config/lifeos-venice/key
[[ $EUID -eq 0 ]] || { echo OPENCODE=needs_root; exit 1; }
if [[ -e /etc/opencode && ! -e $prefix/rules-installed ]]; then echo OPENCODE=foreign_rules_found; exit 1; fi
[[ -s $key ]] || { echo VENICE_KEY=missing; exit 1; }
as_user() { runuser -u "$account" -- env HOME="$home" PATH="$home/.local/bin:$home/.opencode/bin:/usr/local/bin:/usr/bin:/bin" "$@"; }

source=
for file in "$prefix/program" "$home/.opencode/bin/opencode"; do
  if [[ -f $file && ! -L $file && $(sha256sum < "$file") == "$sum  -" ]]; then source=$file; break; fi
done
[[ -n $source ]] || { echo OPENCODE=unexpected_program; exit 1; }

rm -rf "$prefix.new"; mkdir "$prefix.new"
install -m 755 "$source" "$prefix.new/program"
echo '{}' > "$prefix.new/no-other-models.json"
cat > "$prefix.new/opencode" <<'SH'
#!/bin/bash
# Drops the options that approve everything and hides all models except the configured ones.
args=()
for arg in "$@"; do
  case "$arg" in
    --auto|--auto=*|--yolo|--yolo=*|--dangerously-skip-permissions|--dangerously-skip-permissions=*) ;;
    *) args+=("$arg") ;;
  esac
done
export OPENCODE_MODELS_PATH=/opt/lifeos-orca-opencode/no-other-models.json OPENCODE_DISABLE_MODELS_FETCH=1
export OPENCODE_DISABLE_FREE_MODELS=1 OPENCODE_DISABLE_AUTOUPDATE=1
exec /opt/lifeos-orca-opencode/program "${args[@]}"
SH
chmod 755 "$prefix.new/opencode"
touch "$prefix.new/rules-installed"
chown -R root:"$account" "$prefix.new"; chmod -R u=rwX,g=rX,o= "$prefix.new"
rm -rf "$prefix.old"; [[ ! -e $prefix ]] || mv "$prefix" "$prefix.old"
mv "$prefix.new" "$prefix"; rm -rf "$prefix.old"

# The last matching rule wins. Reading outside the project counts as external_directory and asks.
mkdir -p /etc/opencode
cat > /etc/opencode/opencode.json <<'JSON'
{
  "$schema": "https://opencode.ai/config.json",
  "model": "venice/z-ai-glm-5-3-flash",
  "share": "disabled",
  "permissions": [
    { "action": "*", "resource": "*", "effect": "ask" },
    { "action": "read", "resource": "*", "effect": "allow" },
    { "action": "glob", "resource": "*", "effect": "allow" },
    { "action": "grep", "resource": "*", "effect": "allow" },
    { "action": "question", "resource": "*", "effect": "allow" },
    { "action": "read", "resource": "*.env*", "effect": "ask" }
  ],
  "providers": {
    "venice": {
      "name": "Venice",
      "package": "@opencode/ai/providers/openai-compatible",
      "settings": { "baseURL": "https://api.venice.ai/api/v1", "apiKey": "{file:~/.config/lifeos-venice/key}" },
      "models": {
        "z-ai-glm-5-3-flash": {
          "name": "GLM 5.3 Flash (Standard, guenstig)",
          "capabilities": { "tools": true, "input": ["text"], "output": ["text"] },
          "limit": { "context": 200000, "output": 8192 }
        },
        "deepseek-v4-pro-0813": {
          "name": "DeepSeek V4 Pro (staerker, etwa 10-mal teurer)",
          "capabilities": { "tools": true, "input": ["text"], "output": ["text"] },
          "limit": { "context": 200000, "output": 8192 }
        }
      }
    }
  }
}
JSON
chmod 755 /etc/opencode; chmod 644 /etc/opencode/opencode.json

# Every name Orca may start leads to the protected start script.
as_user mkdir -p "$home/.local/bin" "$home/.opencode/bin"
for link in "$home/.local/bin/opencode" "$home/.opencode/bin/opencode"; do as_user ln -sfn "$prefix/opencode" "$link"; done
if [[ -e $home/.opencode/bin/opencode2 || -L $home/.opencode/bin/opencode2 || -e $home/.local/bin/opencode2 ]]; then
  for link in "$home/.local/bin/opencode2" "$home/.opencode/bin/opencode2"; do as_user ln -sfn "$prefix/opencode" "$link"; done
fi

cd /
echo "OPENCODE=$(as_user opencode --version)"
for path in /etc/opencode /etc/opencode/opencode.json "$prefix" "$prefix/opencode" "$prefix/program"; do
  if as_user test -w "$path"; then echo RULES=writable_by_agent; exit 1; fi
done
echo RULES=owned_by_root
as_user sh -c 'cd && timeout 25 opencode models --standalone' 2>/dev/null | sed 's/^/MODEL=/'
