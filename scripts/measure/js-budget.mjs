// Fails when a /lab route's first-load JS (gzip -9, from web/dist) is over its budget.
// Usage: node scripts/measure/js-budget.mjs   (after `npm run build`; run by check.sh, measure.sh and CI)
//
// Budgets are the `final` Measurement plus 2 KiB of headroom, rounded up to 100 B. The headroom
// absorbs a Next.js patch release, not a new client component: one costs 589 B to 6.5 KB here
// (measurements/field-vitals-before-after.md, registry-shape.md). Raising a budget ships with a
// Measurement that explains the bytes and a docs/decisions.md entry.
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { firstLoadJs } from "./first-load-js.mjs";

const ROOT = resolve(fileURLToPath(import.meta.url), "../../..");
const DIST = join(ROOT, "web", "dist");
const { ROUTES } = createRequire(import.meta.url)(join(ROOT, "web", "lighthouserc.cjs"));

/** Bytes, gzip -9. how-it-works is the one Page with a client block (MetricTabs). */
const FIRST_LOAD_JS_BUDGETS = {
  default: 104_400,
  "/lab/how-it-works/": 105_300,
  "/es/lab/how-it-works/": 105_300,
};

const budgetFor = (route) => FIRST_LOAD_JS_BUDGETS[route] ?? FIRST_LOAD_JS_BUDGETS.default;

const rows = ROUTES.map((route) => {
  const { gzipBytes, files } = firstLoadJs(DIST, route);
  return { route, files, gzipBytes, budget: budgetFor(route), over: gzipBytes > budgetFor(route) };
});

for (const { route, files, gzipBytes, budget, over } of rows) {
  console.log(`${over ? "OVER" : "ok  "} ${route.padEnd(42)} ${String(gzipBytes).padStart(7)} B / ${budget} B (${files} files)`);
}
const over = rows.filter((row) => row.over);
if (over.length > 0) {
  console.error(`First-load JS over budget on ${over.length} route(s); see scripts/measure/js-budget.mjs`);
  process.exit(1);
}
