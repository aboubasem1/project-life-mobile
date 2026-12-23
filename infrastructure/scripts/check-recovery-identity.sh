#!/usr/bin/env bash
# Run offline on a trusted device with a separately stored native age identity.
# Reads an existing key only. Neither key nor recipient is printed.
set -euo pipefail
umask 077
if [[ $# != 2 ]]; then
  echo 'Usage: bash check-recovery-identity.sh IDENTITY_FILE PUBLIC_RECIPIENT_FILE' >&2
  exit 2
fi
command -v age >/dev/null && command -v age-keygen >/dev/null || { echo 'age and age-keygen required' >&2; exit 2; }
[[ -f "$1" && -r "$1" && -f "$2" && -r "$2" && ! "$1" -ef "$2" ]] || exit 2
recipient=$(cat < "$2")
[[ "$recipient" =~ ^age1[a-z0-9]{58}$ ]] || { echo 'Invalid recipient file' >&2; exit 2; }
actual=$(age-keygen -y < "$1" 2>/dev/null) || { echo 'Cannot read identity' >&2; exit 1; }
[[ "$actual" == "$recipient" ]] || { echo 'Recipient mismatch' >&2; exit 1; }
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
head -c 64 /dev/urandom > "$work/probe"
age -r "$recipient" < "$work/probe" > "$work/test.age" 2>/dev/null
age -d -i "$1" < "$work/test.age" 2>/dev/null | cmp -s "$work/probe" -
echo 'RECOVERY_IDENTITY=verified'
