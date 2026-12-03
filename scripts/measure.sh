#!/usr/bin/env bash
# The shared measurement harness: every Variation is compared with it.
#   npm run measure -- <label>
# Writes measurements/<label>.json (machine-readable) and measurements/<label>.md (table).
# Steps: clean `web` build (wall clock); Lighthouse CI (3 mobile runs per URL, under the heavy-work
# lock); then first-load JS per route from web/dist, LOC of web/src and runtime dependency count.
# Exits non-zero when a build fails, a Lighthouse budget is broken or a route's first-load JS is
# over its budget (scripts/measure/js-budget.mjs), after writing the report.
set -euo pipefail

LABEL="${1:?usage: npm run measure -- <label>}"
[[ "$LABEL" =~ ^[A-Za-z0-9._-]+$ ]] || { echo "label must match [A-Za-z0-9._-]+" >&2; exit 2; }

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WEB="$ROOT/web"
OUT="$ROOT/measurements"
LOCK=/tmp/contentful-demo-heavy.lock
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$OUT"

echo "==> [1/3] Clean build of web"
rm -rf "$WEB/dist" "$WEB/.next"
start_ns=$(date +%s%N)
if ! npm run build --workspace web >"$WORK/build.log" 2>&1; then
  cat "$WORK/build.log" >&2
  echo "build failed" >&2
  exit 1
fi
end_ns=$(date +%s%N)
build_ms=$(( (end_ns - start_ns) / 1000000 ))
echo "    ${build_ms} ms"

echo "==> [2/3] Lighthouse CI (waiting for $LOCK)"
rm -rf "$WEB/.lighthouseci"
(
  cd "$WEB"
  flock "$LOCK" npx --no-install lhci collect --config=./lighthouserc.cjs >"$WORK/lhci-collect.log" 2>&1
) || { cat "$WORK/lhci-collect.log" >&2; echo "lighthouse collect failed" >&2; exit 1; }
assert_status=0
(cd "$WEB" && npx --no-install lhci assert --config=./lighthouserc.cjs >"$WORK/lhci-assert.log" 2>&1) || assert_status=$?

echo "==> [3/3] First-load JS, code size, report"
node "$ROOT/scripts/measure/report.mjs" "$LABEL" "$build_ms" "$assert_status"
js_status=0
node "$ROOT/scripts/measure/js-budget.mjs" || js_status=$?

if [[ "$assert_status" -ne 0 ]]; then
  cat "$WORK/lhci-assert.log" >&2
  echo "Lighthouse budgets failed" >&2
fi
if [[ "$assert_status" -ne 0 || "$js_status" -ne 0 ]]; then
  exit 1
fi
