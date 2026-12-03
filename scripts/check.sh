#!/usr/bin/env bash
# The whole local gate, in order, stopping at the first failure:
#   npm run check
# clean install from the root lockfile, typecheck, unit tests (with the Fixture Space seed
# check), the web export, a CDK synth into a temp dir it removes, then Playwright e2e under
# the heavy-work lock (this machine runs one Playwright or Lighthouse job at a time).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CDK_OUT="$(mktemp -d /tmp/cdk.out-check-XXXXXX)"
trap 'rm -rf "$CDK_OUT"' EXIT
cd "$ROOT"

step() { printf '\n== %s\n' "$*"; }

step "npm ci";            npm ci
step "typecheck";         npm run typecheck
step "test";              npm test
step "build";             npm run build
step "cdk synth";         (cd infra && npx cdk synth -c budgetAlertEmail=owner@example.com --output "$CDK_OUT" --quiet)
step "e2e (locked)";      flock /tmp/contentful-demo-heavy.lock npm run e2e

printf '\nAll checks passed.\n'
