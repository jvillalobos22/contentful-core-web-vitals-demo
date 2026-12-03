#!/usr/bin/env bash
# Runs a command against the mock Delivery API (a timed clean build by default) and writes the
# mock's request stats when it ends.
#   bash web/test/build-on-mock.sh <stats.json> [latencyMs] [command...]
#   bash web/test/build-on-mock.sh /tmp/m.json 0 npm run measure -- fetch-rest
# The default command prints the build's wall-clock ms (timed-build.sh takes the heavy-work lock).
set -euo pipefail
STATS="$(realpath "${1:?usage: build-on-mock.sh <stats.json> [latencyMs] [command...]}")"
LATENCY="${2:-0}"
shift $(( $# < 2 ? $# : 2 ))
CALLER="$PWD"
WEB="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$WEB"
[[ $# -gt 0 ]] || set -- bash "$WEB/test/timed-build.sh" "$STATS.build.log"

# Port 0: other worktrees run their own mocks, so never assume a fixed port is ours.
../node_modules/.bin/tsx test/mock-cda.ts --port 0 --latency "$LATENCY" --stats "$STATS" >"$STATS.url" &
MOCK=$!
trap 'kill $MOCK 2>/dev/null || true' EXIT
until grep -q "^mock CDA on " "$STATS.url" 2>/dev/null; do sleep 0.2; done
URL="$(sed -n 's/^mock CDA on //p' "$STATS.url")"

status=0
(cd "$CALLER" && CONTENTFUL_SPACE_ID=mock CONTENTFUL_DELIVERY_TOKEN=mock CONTENTFUL_HOST="$URL" "$@") || status=$?

kill -TERM $MOCK
wait $MOCK || true
trap - EXIT
rm -f "$STATS.url"
exit "$status"
