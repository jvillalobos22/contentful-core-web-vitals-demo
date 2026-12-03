// Builds measurements/<label>.json and .md from what scripts/measure.sh left on disk.
// Usage: node scripts/measure/report.mjs <label> <buildMs> <lighthouseAssertExitCode>
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const [label, buildMsArg, assertStatusArg] = process.argv.slice(2);
const ROOT = resolve(fileURLToPath(import.meta.url), "../../..");
const WEB = join(ROOT, "web");
const DIST = join(WEB, "dist");
const BUDGETS = { lcpMs: 2500, cls: 0.1, tbtMs: 200 };
const { ROUTES } = createRequire(import.meta.url)(join(WEB, "lighthouserc.cjs"));

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const gzipBytes = (buffer) => gzipSync(buffer, { level: 9 }).length;
const git = (...args) => execFileSync("git", ["-C", ROOT, ...args], { encoding: "utf8" }).trim();

// ---- First-load JS per route ------------------------------------------------------------
// Every .js file a page fetches before it is interactive: <script src> tags (except nomodule
// polyfills, which modern browsers skip) plus client chunks named in the inline RSC payload.
function firstLoadJs(route) {
  const html = readFileSync(join(DIST, route, "index.html"), "utf8");
  const files = new Set();
  const noModule = new Set();
  for (const [tag, src] of html.matchAll(/<script\b[^>]*\bsrc="([^"]+\.js)"[^>]*>/g)) (/\bnoModule\b/i.test(tag) ? noModule : files).add(src);
  for (const [, chunk] of html.matchAll(/(?:\/_next\/)?(static\/chunks\/[\w\-/.()[\]%]+?\.js)/g)) files.add(`/_next/${chunk}`);
  noModule.forEach((src) => files.delete(src));
  const inline = [...html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join("");
  const sizes = [...files].map((src) => ({ src, gzipBytes: gzipBytes(readFileSync(join(DIST, decodeURIComponent(src)))) }));
  return {
    route,
    files: sizes.length,
    gzipBytes: sizes.reduce((sum, f) => sum + f.gzipBytes, 0),
    inlineScriptGzipBytes: gzipBytes(Buffer.from(inline)),
    htmlGzipBytes: gzipBytes(Buffer.from(html)),
  };
}

// ---- Lighthouse medians per URL -------------------------------------------------------------
function lighthouse() {
  const dir = join(WEB, ".lighthouseci");
  const lhrs = readdirSync(dir)
    .filter((f) => /^lhr-[\d-]+\.json$/.test(f))
    .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")));
  const byRoute = Object.fromEntries(ROUTES.map((route) => [route, []]));
  for (const lhr of lhrs) byRoute[new URL(lhr.requestedUrl).pathname]?.push(lhr);
  const urls = ROUTES.map((route) => {
    const runs = byRoute[route];
    if (runs.length === 0) throw new Error(`no Lighthouse runs for ${route}`);
    const series = {
      lcpMs: runs.map((r) => r.audits["largest-contentful-paint"].numericValue),
      cls: runs.map((r) => r.audits["cumulative-layout-shift"].numericValue),
      tbtMs: runs.map((r) => r.audits["total-blocking-time"].numericValue),
      fcpMs: runs.map((r) => r.audits["first-contentful-paint"].numericValue),
      performance: runs.map((r) => r.categories.performance.score * 100),
      accessibility: runs.map((r) => r.categories.accessibility?.score * 100),
    };
    const runtimeErrors = runs.filter((r) => r.runtimeError).map((r) => r.runtimeError.code);
    return {
      route,
      runs: runs.length,
      median: Object.fromEntries(Object.entries(series).map(([k, v]) => [k, Math.round(median(v) * 1000) / 1000])),
      spread: Object.fromEntries(Object.entries(series).map(([k, v]) => [k, [Math.min(...v), Math.max(...v)].map((x) => Math.round(x * 1000) / 1000)])),
      runtimeErrors,
    };
  });
  const worst = {
    lcpMs: Math.max(...urls.map((u) => u.median.lcpMs)),
    cls: Math.max(...urls.map((u) => u.median.cls)),
    tbtMs: Math.max(...urls.map((u) => u.median.tbtMs)),
    performance: Math.min(...urls.map((u) => u.median.performance)),
  };
  const sample = lhrs[0];
  return {
    tool: `lighthouse ${sample.lighthouseVersion}`,
    userAgent: sample.environment.hostUserAgent,
    formFactor: sample.configSettings.formFactor,
    throttlingMethod: sample.configSettings.throttlingMethod,
    budgets: BUDGETS,
    budgetsPassed: Number(assertStatusArg) === 0,
    worst,
    urls,
  };
}

// ---- Code size ----------------------------------------------------------------------------
function code() {
  const isTest = (f) => /\.(test|testkit)\.[jt]sx?$/.test(f);
  const sources = walk(join(WEB, "src")).filter((f) => /\.(tsx?|css|mjs)$/.test(f) && !isTest(f));
  const loc = (files) => files.reduce((n, f) => n + readFileSync(f, "utf8").split("\n").filter((l) => l.trim()).length, 0);
  const deps = Object.keys(JSON.parse(readFileSync(join(WEB, "package.json"), "utf8")).dependencies ?? {});
  return {
    webSrcLoc: loc(sources),
    webSrcLocExcludingFixtures: loc(sources.filter((f) => !relative(WEB, f).startsWith("src/content/fixtures/"))),
    runtimeDependencies: deps.length,
    runtimeDependencyNames: deps,
  };
}

const jsRoutes = ROUTES.map(firstLoadJs);
const report = {
  label,
  measuredAt: new Date().toISOString(),
  measuredOn: new Date().toLocaleDateString("en-CA"),
  git: { commit: git("rev-parse", "HEAD"), branch: git("rev-parse", "--abbrev-ref", "HEAD"), dirty: git("status", "--porcelain", "--", ".", ":!measurements") !== "" },
  machine: { node: process.version, cpus: os.cpus().length, totalMemoryMb: Math.round(os.totalmem() / 2 ** 20), freeMemoryMb: Math.round(os.freemem() / 2 ** 20) },
  build: { cleanBuildSeconds: Math.round(Number(buildMsArg) / 100) / 10 },
  firstLoadJs: { compression: "gzip -9", maxGzipBytes: Math.max(...jsRoutes.map((r) => r.gzipBytes)), routes: jsRoutes },
  lighthouse: lighthouse(),
  code: code(),
};

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
const table = [
  `# Measurements: ${label}`,
  "",
  `${report.measuredOn} · commit ${report.git.commit.slice(0, 7)}${report.git.dirty ? " (dirty)" : ""} · ${report.lighthouse.tool}, ${report.lighthouse.formFactor}, ${report.lighthouse.throttlingMethod} throttling, median of ${report.lighthouse.urls[0].runs} runs`,
  "",
  "| Route | LCP | CLS | TBT | Perf | First-load JS (gzip) |",
  "| --- | --- | --- | --- | --- | --- |",
  ...report.lighthouse.urls.map((u, i) =>
    `| ${u.route} | ${(u.median.lcpMs / 1000).toFixed(2)} s | ${u.median.cls.toFixed(3)} | ${Math.round(u.median.tbtMs)} ms | ${Math.round(u.median.performance)} | ${kb(jsRoutes[i].gzipBytes)} |`,
  ),
  "",
  `Budgets (LCP ≤ 2.5 s, CLS ≤ 0.1, TBT ≤ 200 ms): **${report.lighthouse.budgetsPassed ? "pass" : "FAIL"}**. Clean build: ${report.build.cleanBuildSeconds} s. web/src: ${report.code.webSrcLoc} LOC (${report.code.webSrcLocExcludingFixtures} without fixtures). Runtime dependencies: ${report.code.runtimeDependencies}.`,
  "",
].join("\n");

writeFileSync(join(ROOT, "measurements", `${label}.json`), `${JSON.stringify(report, null, 2)}\n`);
writeFileSync(join(ROOT, "measurements", `${label}.md`), table);
console.log(table);
