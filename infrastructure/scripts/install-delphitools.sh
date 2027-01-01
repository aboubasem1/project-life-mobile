#!/usr/bin/env bash
# Runs on the host as action "install-delphitools". Puts the program dt, built by the workflow from a pinned revision,
# to /usr/local/bin for the agents in Orca. The new file replaces the old one only after it worked as the Orca user.
# No service restarts, no model call. Prints states only: the log is public.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
account=lifeos-orca
home=/var/lib/lifeos-orca
bin=${DT_BIN_DIR:-/usr/local/bin}
target=$bin/dt
new=$bin/.dt-new
version='delphi 0.2.0'

as_orca() { (cd / && sudo -n -u "$account" -H env PATH="$home/.local/bin:/usr/local/bin:/usr/bin:/bin" timeout -k 5 25 "$@" </dev/null 2>/dev/null); }
works() { [[ $(as_orca "$1" --version) == "$version" ]] && grep -q '"ratio": 21' <<<"$(as_orca "$1" contrast '#000000' '#ffffff' -j)"; }

[[ -s $here/dt ]] || { echo "DT_FILE=missing"; exit 1; }
[[ $(uname -m) == x86_64 ]] || { echo "DT_PLATFORM=other_than_x86_64_nothing_changed"; exit 1; }
# Another program may be called dt as well. Never replace that.
if sudo -n test -e "$target"; then
  [[ $(as_orca "$target" --version) == delphi\ * ]] || { echo "DT_BEFORE=other_program_nothing_changed"; exit 1; }
  echo "DT_BEFORE=present"
else
  echo "DT_BEFORE=absent"
fi
trap 'sudo -n rm -f "$new"' EXIT
sudo -n install -m 755 -o root -g root "$here/dt" "$new"
works "$new" || { echo "DT_TEST=failed_nothing_changed"; exit 1; }
sudo -n mv -f "$new" "$target"
works "$target" && echo "DT=installed" || { echo "DT=not_working"; exit 1; }
echo "JQ=$(as_orca sh -c 'command -v jq' >/dev/null && echo present || echo missing)"
as_orca codex sandbox -- "$target" --version >/dev/null && echo "DT_IN_CODEX_SANDBOX=works" || echo "DT_IN_CODEX_SANDBOX=fails"
