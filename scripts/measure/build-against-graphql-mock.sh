#!/usr/bin/env bash
# Builds web against the mock Contentful GraphQL API, the way a Rebuild builds against Contentful.
#   bash scripts/measure/build-against-graphql-mock.sh <latency-ms> <stats.json>
# Prints the build wall clock in ms on the last line. Run it under the heavy-work lock.
set -euo pipefail

LATENCY="${1:?usage: build-against-graphql-mock.sh <latency-ms> <stats.json>}"
STATS="${2:?usage: build-against-graphql-mock.sh <latency-ms> <stats.json>}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WEB="$ROOT/web"
PORT="${MOCK_PORT:-4010}"

# The tsx binary itself, not npx: npx does not pass SIGTERM on, which would orphan the server.
(cd "$WEB" && exec "$ROOT/node_modules/.bin/tsx" test/contentful-graphql/serve.ts --port "$PORT" --latency "$LATENCY" --stats "$STATS" >"$STATS.log" 2>&1) &
MOCK_PID=$!
trap 'kill "$MOCK_PID" 2>/dev/null || true' EXIT
for _ in $(seq 50); do
  curl -s -o /dev/null "http://127.0.0.1:$PORT/" && break
  sleep 0.2
done

rm -rf "$WEB/dist" "$WEB/.next"
start_ns=$(date +%s%N)
CONTENTFUL_SPACE_ID=mock-space \
CONTENTFUL_DELIVERY_TOKEN=mock-delivery-token \
CONTENTFUL_GRAPHQL_ENDPOINT="http://127.0.0.1:$PORT" \
  npm run build --workspace web
end_ns=$(date +%s%N)

kill -TERM "$MOCK_PID"
wait "$MOCK_PID" || true
trap - EXIT
echo "build_ms=$(( (end_ns - start_ns) / 1000000 ))"
