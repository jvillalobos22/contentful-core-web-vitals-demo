// First-load JS per route, read from the static export. Shared by the Measurement report
// (report.mjs) and the per-route budget check (js-budget.mjs).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

export const gzipBytes = (buffer) => gzipSync(buffer, { level: 9 }).length;

// Every .js file a page fetches before it is interactive: <script src> tags (except nomodule
// polyfills, which modern browsers skip) plus client chunks named in the inline RSC payload.
export function firstLoadJs(dist, route) {
  const html = readFileSync(join(dist, route, "index.html"), "utf8");
  const files = new Set();
  const noModule = new Set();
  for (const [tag, src] of html.matchAll(/<script\b[^>]*\bsrc="([^"]+\.js)"[^>]*>/g)) (/\bnoModule\b/i.test(tag) ? noModule : files).add(src);
  for (const [, chunk] of html.matchAll(/(?:\/_next\/)?(static\/chunks\/[\w\-/.()[\]%]+?\.js)/g)) files.add(`/_next/${chunk}`);
  noModule.forEach((src) => files.delete(src));
  const inline = [...html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join("");
  const sizes = [...files].map((src) => ({ src, gzipBytes: gzipBytes(readFileSync(join(dist, decodeURIComponent(src)))) }));
  return {
    route,
    files: sizes.length,
    gzipBytes: sizes.reduce((sum, f) => sum + f.gzipBytes, 0),
    inlineScriptGzipBytes: gzipBytes(Buffer.from(inline)),
    htmlGzipBytes: gzipBytes(Buffer.from(html)),
  };
}
