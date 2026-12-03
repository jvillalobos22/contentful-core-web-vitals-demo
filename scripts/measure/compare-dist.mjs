// Compares two static exports file by file, ignoring each build's id.
//   node scripts/measure/compare-dist.mjs <distA> <distB>
// Every .html and .txt (RSC payload) file must exist in both and match once the build id is
// replaced. RSC rows stream in the order their data resolves, which varies with fetch timing, so
// rows (`self.__next_f.push` scripts in HTML, lines in .txt) are compared as sorted sets; the rest
// of the HTML must match byte for byte. Exits 1 and lists the differences otherwise.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const [a, b] = process.argv.slice(2);
if (!a || !b) {
  console.error("usage: compare-dist.mjs <distA> <distB>");
  process.exit(2);
}

const files = (dir) =>
  readdirSync(dir, { recursive: true })
    .map(String)
    .filter((f) => /\.(html|txt)$/.test(f) && statSync(join(dir, f)).isFile())
    .sort();

const buildId = (dir) => {
  const manifest = readdirSync(join(dir, "_next/static")).find((d) => existsManifest(join(dir, "_next/static", d)));
  if (!manifest) throw new Error(`${dir}: no _buildManifest.js`);
  return manifest;
};
const existsManifest = (d) => {
  try {
    return readdirSync(d).includes("_buildManifest.js");
  } catch {
    return false;
  }
};

const PUSH = /<script>self\.__next_f\.push\(.*?\)<\/script>/g;
const normalize = (dir, id) => (file) => {
  const text = readFileSync(join(dir, file), "utf8").replaceAll(id, "BUILD_ID");
  if (file.endsWith(".txt")) return text.split("\n").sort().join("\n");
  return `${text.replace(PUSH, "")}\n${(text.match(PUSH) ?? []).sort().join("\n")}`;
};
const [idA, idB] = [buildId(a), buildId(b)];
const [listA, listB] = [files(a), files(b)];
const readA = normalize(a, idA);
const readB = normalize(b, idB);

const problems = [];
for (const f of listA.filter((f) => !listB.includes(f))) problems.push(`only in ${a}: ${f}`);
for (const f of listB.filter((f) => !listA.includes(f))) problems.push(`only in ${b}: ${f}`);
let same = 0;
for (const f of listA.filter((f) => listB.includes(f))) {
  if (readA(f) === readB(f)) same += 1;
  else problems.push(`differs: ${relative(".", join(a, f))}`);
}
console.log(`${same} of ${new Set([...listA, ...listB]).size} .html/.txt files identical (build ids ${idA} vs ${idB} ignored)`);
if (problems.length) {
  console.log(problems.join("\n"));
  process.exit(1);
}
