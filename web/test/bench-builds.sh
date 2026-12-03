#!/usr/bin/env bash
# Interleaved clean builds: Fixture Source vs the Contentful Source on the mock with injected latency.
#   bash web/test/bench-builds.sh <outDir> [runs=3] [latencyMs=150]
# Writes <outDir>/fixture-<n>.log, mock-<n>.json (request stats) and prints one line per build.
set -euo pipefail
OUT="${1:?usage: bench-builds.sh <outDir> [runs] [latencyMs]}"
RUNS="${2:-3}"
LATENCY="${3:-150}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
mkdir -p "$OUT"
for i in $(seq 1 "$RUNS"); do
  echo "fixture run $i: $(bash "$HERE/timed-build.sh" "$OUT/fixture-$i.log") ms"
  echo "mock ${LATENCY}ms run $i: $(bash "$HERE/build-on-mock.sh" "$OUT/mock-$i.json" "$LATENCY") ms"
done
