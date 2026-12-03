#!/usr/bin/env bash
# Times clean web builds from the Fixture Source and from the GraphQL Contentful Source against the
# mock API with injected latency, each build under the heavy-work lock, and checks every GraphQL
# build's dist against the fixture build's.
#   bash scripts/measure/graphql-build-runs.sh <runs> <latency-ms> <out.json>
set -euo pipefail

RUNS="${1:?usage: graphql-build-runs.sh <runs> <latency-ms> <out.json>}"
LATENCY="${2:?}"
OUT="${3:?}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
LOCK=/tmp/contentful-demo-heavy.lock
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

fixture_build() {
  rm -rf "$ROOT/web/dist" "$ROOT/web/.next"
  local start_ns end_ns
  start_ns=$(date +%s%N)
  env -u CONTENTFUL_SPACE_ID -u CONTENTFUL_DELIVERY_TOKEN npm run build --workspace web >"$WORK/fixture.log" 2>&1
  end_ns=$(date +%s%N)
  echo $(( (end_ns - start_ns) / 1000000 ))
}

fixture_ms=()
graphql_ms=()
exec 9>"$LOCK"
for i in $(seq "$RUNS"); do
  echo "==> fixture build $i/$RUNS (waiting for $LOCK)" >&2
  flock 9
  fixture_ms+=("$(fixture_build)")
  [[ $i -eq 1 ]] && cp -r "$ROOT/web/dist" "$WORK/dist-fixture"
  flock -u 9

  echo "==> GraphQL build $i/$RUNS at ${LATENCY} ms latency (waiting for $LOCK)" >&2
  flock 9
  bash "$ROOT/scripts/measure/build-against-graphql-mock.sh" "$LATENCY" "$WORK/stats-$i.json" >"$WORK/graphql-$i.log" 2>&1
  graphql_ms+=("$(sed -n 's/^build_ms=//p' "$WORK/graphql-$i.log")")
  if ! node "$ROOT/scripts/measure/compare-dist.mjs" "$WORK/dist-fixture" "$ROOT/web/dist" >"$WORK/compare-$i.txt" && [[ -n "${KEEP_FAILED_DIST:-}" ]]; then
    mkdir -p "$KEEP_FAILED_DIST"
    cp -r "$WORK/dist-fixture" "$KEEP_FAILED_DIST/fixture"
    cp -r "$ROOT/web/dist" "$KEEP_FAILED_DIST/graphql-$i"
  fi
  flock -u 9
  echo "    fixture ${fixture_ms[-1]} ms, GraphQL ${graphql_ms[-1]} ms, $(head -1 "$WORK/compare-$i.txt")" >&2
done

node - "$OUT" "$LATENCY" "${fixture_ms[*]}" "${graphql_ms[*]}" "$WORK" "$RUNS" <<'NODE'
const [out, latency, fixture, graphql, work, runs] = process.argv.slice(2);
const fs = require("node:fs");
const nums = (s) => s.split(" ").map(Number);
const stats = Array.from({ length: Number(runs) }, (_, i) => JSON.parse(fs.readFileSync(`${work}/stats-${i + 1}.json`, "utf8")));
const compare = Array.from({ length: Number(runs) }, (_, i) => fs.readFileSync(`${work}/compare-${i + 1}.txt`, "utf8").trim());
const median = (v) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];
const summary = (v) => ({ runs: v, medianMs: median(v), spreadMs: Math.max(...v) - Math.min(...v) });
fs.writeFileSync(
  out,
  `${JSON.stringify({ date: new Date().toISOString(), latencyMs: Number(latency), fixtureBuild: summary(nums(fixture)), graphqlBuild: summary(nums(graphql)), mockStats: stats, distComparison: compare }, null, 2)}\n`,
);
NODE
echo "wrote $OUT" >&2
