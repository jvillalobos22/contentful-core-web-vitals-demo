#!/usr/bin/env bash
# Builds web against the mock Delivery API and writes the mock's request stats.
#   bash web/test/build-on-mock.sh <stats.json> [latencyMs]
# Prints the build's wall-clock ms (timed-build.sh takes the heavy-work lock).
set -euo pipefail
STATS="${1:?usage: build-on-mock.sh <stats.json> [latencyMs]}"
LATENCY="${2:-0}"
WEB="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT=4010

cd "$WEB"
../node_modules/.bin/tsx test/mock-cda.ts --port "$PORT" --latency "$LATENCY" --stats "$STATS" >/dev/null &
MOCK=$!
trap 'kill $MOCK 2>/dev/null || true' EXIT
until curl -fs "http://127.0.0.1:$PORT/spaces/mock/locales" >/dev/null; do sleep 0.2; done

ms=$(CONTENTFUL_SPACE_ID=mock CONTENTFUL_DELIVERY_TOKEN=mock CONTENTFUL_HOST="http://127.0.0.1:$PORT" bash test/timed-build.sh "$STATS.build.log")

kill -TERM $MOCK
wait $MOCK || true
trap - EXIT
# The readiness probe is not part of the build.
node -e '
const fs = require("fs"); const s = JSON.parse(fs.readFileSync(process.argv[1]));
const log = s.log.filter((r) => !r.path.endsWith("/locales"));
fs.writeFileSync(process.argv[1], JSON.stringify({ requests: log.length, bytes: log.reduce((a, r) => a + r.bytes, 0), gzipBytes: log.reduce((a, r) => a + r.gzipBytes, 0), log }, null, 2));
' "$STATS"
echo "$ms"
