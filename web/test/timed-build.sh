#!/usr/bin/env bash
# A clean `next build` of web under the heavy-work lock, timed inside the lock.
#   bash web/test/timed-build.sh <build.log>     prints wall-clock ms; the log gets next's output
set -euo pipefail
LOG="${1:?usage: timed-build.sh <build.log>}"
cd "$(dirname "${BASH_SOURCE[0]}")/.."
exec 9>/tmp/contentful-demo-heavy.lock
flock 9
rm -rf dist .next
start=$(date +%s%N)
npx --no-install next build >"$LOG" 2>&1 || { cat "$LOG" >&2; exit 1; }
echo $(( ($(date +%s%N) - start) / 1000000 ))
