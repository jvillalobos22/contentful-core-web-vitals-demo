// Checks the robots meta of a built export, so a Preview can't ship indexable and the live site
// can't ship noindex:
//   node web/test/check-robots.mjs preview   # after NEXT_PUBLIC_PREVIEW=1 npm run build
//   node web/test/check-robots.mjs live      # after npm run build (Fixture Space: no Page is noIndex)
// Preview: every HTML file says noindex. Live: no /lab or /es/lab page does.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const mode = process.argv[2];
if (mode !== "preview" && mode !== "live") throw new Error("usage: check-robots.mjs preview|live");
const dist = fileURLToPath(new URL("../dist", import.meta.url));

const pages = readdirSync(dist, { recursive: true })
  .filter((file) => file.endsWith(".html"))
  .map((file) => {
    const html = readFileSync(join(dist, file), "utf8");
    const robots = /<meta name="robots" content="([^"]*)"/.exec(html)?.[1] ?? "";
    return { file: relative(dist, join(dist, file)), noindex: robots.split(/,\s*/).includes("noindex") };
  });

const checked = mode === "preview" ? pages : pages.filter(({ file }) => /^(es\/)?lab\//.test(file));
const wrong = checked.filter(({ noindex }) => noindex !== (mode === "preview"));
if (checked.length === 0 || wrong.length > 0) {
  console.error(`${mode} build: ${wrong.length} of ${checked.length} pages have the wrong robots meta`, wrong.map((p) => p.file));
  process.exit(1);
}
console.log(`${mode} build: ${checked.length} pages ${mode === "preview" ? "all" : "none"} noindex`);
