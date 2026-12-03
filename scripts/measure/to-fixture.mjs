// Copies a measurement's headline numbers into the how-it-works Page's metric entries.
// Usage: node scripts/measure/to-fixture.mjs <label>   (then rebuild; the page shows the previous build's numbers)
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const label = process.argv[2] ?? "baseline";
const ROOT = resolve(fileURLToPath(import.meta.url), "../../..");
const report = JSON.parse(readFileSync(join(ROOT, "measurements", `${label}.json`), "utf8"));
const { worst } = report.lighthouse;

const fixture = {
  label,
  measuredOn: report.measuredOn,
  lcpMs: worst.lcpMs,
  cls: worst.cls,
  tbtMs: worst.tbtMs,
  firstLoadJsGzipBytes: report.firstLoadJs.maxGzipBytes,
  buildSeconds: report.build.cleanBuildSeconds,
};
writeFileSync(join(ROOT, "web/src/content/fixtures/measurements.json"), `${JSON.stringify(fixture, null, 2)}\n`);
console.log(fixture);
