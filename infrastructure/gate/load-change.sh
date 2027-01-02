#!/usr/bin/env bash
# Puts a change from YO onto the checked out `main`. Used twice by the workflow "YO change", so what is published was checked.
# The values come from outside and reach this script only as variables. The log is public: no content of the change.
set -euo pipefail
[[ $REQUEST_ID =~ ^yo-[0-9a-f]{12}$ ]] || { echo "Invalid name"; exit 1; }
[[ $BASE =~ ^[0-9a-f]{40}$ ]] && git merge-base --is-ancestor "$BASE" HEAD || { echo "Unknown base"; exit 1; }
file=$(mktemp)
trap 'rm -f -- "$file"' EXIT
base64 -d <<<"$PATCH" | gunzip | head -c 3000000 > "$file"
git -c core.hooksPath=/dev/null apply --index --3way "$file" 2>/dev/null || { echo "The change no longer fits main"; exit 1; }
! git diff --cached --quiet || { echo "Empty change"; exit 1; }
if git diff --cached --raw | awk '{print $2}' | grep -qvE '^(100644|100755|000000)$'; then echo "Blocked link or submodule"; exit 1; fi
if git diff --cached --name-only | grep -qE '^\.github/workflows/|(^|/)\.env($|\.)'; then echo "Blocked file"; exit 1; fi
echo "CHANGE=loaded files=$(git diff --cached --name-only | wc -l)"
