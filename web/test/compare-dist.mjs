// Compares the HTML of two static exports, ignoring the build id.
//   node web/test/compare-dist.mjs <distA> <distB>
// Exits 1 when a page exists in only one export, or its text or markup differs.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const [a, b] = process.argv.slice(2);
if (!a || !b) throw new Error("usage: compare-dist.mjs <distA> <distB>");

const walk = (dir) => readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? walk(join(dir, name)) : [join(dir, name)]));
const pages = (dir) => new Set(walk(dir).filter((f) => f.endsWith(".html")).map((f) => relative(dir, f)));
// The build id is random per build, and the RSC payload chunks stream in the order data resolves
// (a network fetch reorders them), so compare markup outside scripts plus the sorted script bodies.
const normalize = (html) => {
  const id = html.match(/\\"b\\":\\"([^\\]+)\\"/)?.[1];
  const stable = id ? html.replaceAll(id, "BUILD_ID") : html;
  const scripts = [...stable.matchAll(/<script\b[^>]*>[\s\S]*?<\/script>/g)].map((m) => m[0]).sort();
  return `${stable.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "<script/>")}\n${scripts.join("\n")}`;
};
const text = (html) =>
  html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const left = pages(a);
const right = pages(b);
let failures = 0;
for (const page of new Set([...left, ...right])) {
  if (!left.has(page) || !right.has(page)) {
    console.log(`only in ${left.has(page) ? a : b}: ${page}`);
    failures++;
    continue;
  }
  const [htmlA, htmlB] = [readFileSync(join(a, page), "utf8"), readFileSync(join(b, page), "utf8")];
  const sameText = text(htmlA) === text(htmlB);
  const sameMarkup = normalize(htmlA) === normalize(htmlB);
  if (!sameText || !sameMarkup) failures++;
  console.log(`${sameText ? "same text" : "TEXT DIFFERS"}, ${sameMarkup ? "same markup" : "markup differs"}: ${page}`);
}
console.log(`${left.size} pages compared, ${failures} differ`);
process.exit(failures ? 1 : 0);
