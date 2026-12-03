// Copies measured numbers into web/src/content/fixtures/measurements.json, which the how-it-works
// Page's metric entries read. Rebuild afterwards; on a real space, re-seed (docs/deploy.md).
//   node scripts/measure/to-fixture.mjs <label>                     a Measurement's headline numbers
//   node scripts/measure/to-fixture.mjs --publish-to-live 151,142,160   seconds from publish to live, one per publish
// Either keeps what the other wrote.
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const ROOT = resolve(fileURLToPath(import.meta.url), "../../..");
const FIXTURE = join(ROOT, "web/src/content/fixtures/measurements.json");
const { values, positionals } = parseArgs({ options: { "publish-to-live": { type: "string" } }, allowPositionals: true });
const [label] = positionals;
if (!label && !values["publish-to-live"]) {
  console.error("usage: to-fixture.mjs <label> | --publish-to-live <seconds,seconds,...>");
  process.exit(2);
}

const median = (sorted) => {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

const fixture = JSON.parse(readFileSync(FIXTURE, "utf8"));

if (label) {
  const report = JSON.parse(readFileSync(join(ROOT, "measurements", `${label}.json`), "utf8"));
  const { worst } = report.lighthouse;
  Object.assign(fixture, {
    label,
    measuredOn: report.measuredOn,
    lcpMs: worst.lcpMs,
    cls: worst.cls,
    tbtMs: worst.tbtMs,
    firstLoadJsGzipBytes: report.firstLoadJs.maxGzipBytes,
    buildSeconds: report.build.cleanBuildSeconds,
  });
}

if (values["publish-to-live"]) {
  const seconds = values["publish-to-live"].split(",").map(Number).sort((a, b) => a - b);
  if (seconds.some((s) => !Number.isFinite(s) || s <= 0)) {
    console.error("--publish-to-live takes positive seconds, comma-separated: 151,142,160");
    process.exit(2);
  }
  fixture.publishToLive = {
    medianSeconds: median(seconds),
    minSeconds: seconds[0],
    maxSeconds: seconds.at(-1),
    runs: seconds.length,
    measuredOn: new Date().toLocaleDateString("en-CA"),
  };
}

fixture.publishToLive ??= null;
writeFileSync(FIXTURE, `${JSON.stringify(fixture, null, 2)}\n`);
console.log(fixture);
