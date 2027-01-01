#!/usr/bin/env bash
# Runs on the host as action "fix-codex-sandbox". Loads one AppArmor profile for the sandbox helper of Codex in Orca,
# only when AppArmor is proven to be the reason, and takes it back when the Orca command still fails in the sandbox.
# The general protection stays on. No service restarts, no model call. Prints states only: the log is public.
set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd)
account=lifeos-orca
home=/var/lib/lifeos-orca
helper=/opt/lifeos-orca-agents/codex/codex-resources/bwrap
target=/etc/apparmor.d/lifeos-codex-bwrap
backup=/var/backups/lifeos-codex-bwrap.$(date -u +%Y%m%dT%H%M%SZ)
orca=$home/.config/orca/cli/bin/orca

# As an agent inside the service runs it: same user, home and PATH, no new privileges.
sandbox() {
  (cd / && sudo -n -u "$account" -H env PATH="$home/.local/bin:/usr/local/bin:/usr/bin:/bin" \
    timeout -k 5 25 setpriv --no-new-privs sh -c 'cd "$1" && shift && exec codex sandbox "$@"' sh "$home/projects/project-life-mobile" "$@" </dev/null 2>&1)
}
orca_ok() { grep -q '^runtimeReachable: true' <<<"$(sandbox "$@" -- "$orca" status)"; }

# Codex starts the helper through a file number, so the process is not called bwrap. Count what this one try adds.
denials() { sudo -n journalctl --since -10min --no-pager -o cat 2>/dev/null | grep -E 'apparmor="?DENIED' | grep -cE 'unprivileged_userns|userns_create|net_admin'; }

sudo -n test -x "$helper" || { echo "SANDBOX_HELPER=missing"; exit 1; }
before=$(denials)
if sandbox -- true >/dev/null; then echo "SANDBOX_BEFORE=works"; else echo "SANDBOX_BEFORE=fails"; fi
restrict=$(sysctl -n kernel.apparmor_restrict_unprivileged_userns 2>/dev/null || echo unknown)
sleep 2
denied=$(($(denials) - before))
echo "APPARMOR_RESTRICTS=$restrict DENIED_NOW=$denied"
if [[ $restrict != 1 || $denied -lt 1 ]]; then
  orca_ok && echo "ORCA_IN_SANDBOX=works" || echo "ORCA_IN_SANDBOX=fails"
  echo "CAUSE=not_confirmed_nothing_changed"
  exit 0
fi
echo "CAUSE=apparmor_confirmed"

had=no
if sudo -n test -e "$target"; then had=yes; sudo -n cp -p "$target" "$backup" || exit 1; fi
echo "PROFILE_BACKUP=$([[ $had == yes ]] && echo saved || echo not_needed_file_is_new)"
undo() {
  if [[ $had == yes ]]; then
    sudo -n cp -p "$backup" "$target" && sudo -n apparmor_parser -r "$target" 2>/dev/null
  else
    sudo -n apparmor_parser -R "$target" 2>/dev/null
    sudo -n rm -f "$target"
  fi
  echo "PROFILE=taken_back"
}
sudo -n apparmor_parser -Q -K "$here/codex-bwrap.apparmor" >/dev/null 2>&1 || { echo "PROFILE=refused_by_parser_nothing_changed"; exit 1; }
trap 'undo; exit 1' INT TERM HUP
sudo -n install -m 644 -o root -g root "$here/codex-bwrap.apparmor" "$target" && sudo -n apparmor_parser -r "$target" 2>/dev/null ||
  { echo "PROFILE=not_loaded"; undo; exit 1; }
echo "PROFILE=loaded"

out=$(sandbox -- true); state=$?
echo "SANDBOX_AFTER=$([[ $state == 0 ]] && echo works || echo "fails_$state")"
# Error words only, no paths or ids.
[[ $state == 0 ]] || echo "SANDBOX_ERROR=$(head -1 <<<"$out" | tr -cd 'A-Za-z_: ' | cut -c1-120)"
probe=$home/sandbox-probe-$$
sandbox -- touch "$probe" >/dev/null
if sudo -n test -e "$probe"; then echo "SANDBOX_PROTECTS=no"; sudo -n rm -f "$probe"; undo; exit 1; fi
echo "SANDBOX_PROTECTS=yes"
plain=no; write=no
orca_ok && plain=yes
orca_ok -c 'sandbox_mode="workspace-write"' && write=yes
echo "ORCA_IN_SANDBOX=read_only:$plain workspace_write:$write"
if [[ $plain == no && $write == no ]]; then
  echo "ORCA_ERROR=$(sandbox -- "$orca" status | head -3 | tr '\n' ' ' | tr -cd 'A-Za-z_: ' | cut -c1-200)"
  undo
  exit 1
fi
echo "RESULT=fixed"
