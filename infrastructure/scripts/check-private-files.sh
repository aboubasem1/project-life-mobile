#!/usr/bin/env bash
# This repository is public. Stops CI and deployment when personal files are tracked by Git.
# Prints paths only. Personal data belongs in LifeOS, not here.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
found=$(git -c core.quotepath=off ls-files | grep -E '^(01_health|07_habits)/|(^|/)\.env(\.[^/]+)?$' | grep -vE '(^|/)\.env\.example$' || true)
[[ -z $found ]] || { printf 'Private files must not be in this public repository:\n%s\n' "$found" >&2; exit 1; }
echo "No private files tracked."
