import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { parseFixtures, validateFixtures, type FixtureEntry } from "../src/fixtures.js";
import type { Model } from "../src/model.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const samplePath = path.join(root, "test/fixtures/sample.json");
const model = JSON.parse(await readFile(path.join(root, "model.json"), "utf8")) as Model;
const sample = JSON.parse(await readFile(samplePath, "utf8")) as { entries: FixtureEntry[]; assets: unknown[] };

function problemsAfter(edit: (doc: typeof sample) => void): string[] {
  const doc = structuredClone(sample);
  edit(doc);
  const { fixtures, problems } = parseFixtures(doc);
  return [...problems, ...validateFixtures(model, fixtures)].map((p) => `${p.where}: ${p.message}`);
}

const entry = (doc: typeof sample, id: string) => doc.entries.find((e) => e.sys.id === id)!;
const link = (id: string, linkType = "Entry") => ({ sys: { type: "Link", linkType, id } });

describe("fixture validation against model.json", () => {
  it("accepts the sample fixture", () => {
    expect(problemsAfter(() => {})).toEqual([]);
  });

  it.each<[string, (doc: typeof sample) => void, RegExp]>([
    ["an unknown field", (d) => (entry(d, "labHero").fields.headline = { "en-US": "x" }), /sectionHero has no field headline/],
    ["a missing required alt", (d) => delete entry(d, "labMedia").fields.alt, /labMedia\.alt: required/],
    ["a non-Section in sections", (d) => (entry(d, "labPage").fields.sections!["en-US"] as unknown[]).push(link("workCta")), /links to a cta; allowed: sectionHero/],
    ["a value outside the layout list", (d) => (entry(d, "labHero").fields.layout = { "en-US": "stacked" }), /"stacked" is not one of centered, split/],
    ["a cta.url that is neither a path nor https", (d) => (entry(d, "workCta").fields.url = { "en-US": "http://example.com" }), /does not match/],
    ["a Spanish value on a shared slug", (d) => (entry(d, "labPage").fields.slug!.es = "laboratorio"), /slug is not localized/],
    ["a link to a missing entry", (d) => (entry(d, "labPage").fields.seo = { "en-US": link("nope") }), /links to missing entry nope/],
    ["a non-image in sectionMedia", (d) => ((d.assets[0] as { fields: { file: { "en-US": { contentType: string } } } }).fields.file["en-US"].contentType = "application/pdf"), /must be an image/],
    ["a duplicate page slug", (d) => d.entries.push({ ...structuredClone(entry(d, "labPage")), sys: { ...entry(d, "labPage").sys, id: "labPage2" } }), /must be unique/],
    ["a string where columns needs an integer", (d) => (entry(d, "labFeatures").fields.columns = { "en-US": "3" }), /expected an integer/],
    ["an unknown locale", (d) => (entry(d, "labHero").fields.heading!.fr = "Pages"), /unknown locale fr/],
    [
      "an embedded entry that is not a Case Study",
      (d) => {
        const body = entry(d, "labStory").fields.body!["en-US"] as { content: Array<{ data: { target?: unknown } }> };
        body.content[1]!.data.target = link("lcpMetric");
      },
      /embedded-entry-block\): links to a metric; allowed: caseStudy/,
    ],
  ])("reports %s", (_name, edit, expected) => {
    expect(problemsAfter(edit).join("\n")).toMatch(expected);
  });

  it("lifts resolved (nested) links into their own items", () => {
    const doc = structuredClone(sample);
    const page = entry(doc, "labPage");
    page.fields.seo = { "en-US": doc.entries.find((e) => e.sys.id === "labSeo") };
    doc.entries = doc.entries.filter((e) => e.sys.id !== "labSeo");
    const { fixtures, problems } = parseFixtures(doc);
    expect(problems).toEqual([]);
    expect(fixtures.entries.map((e) => e.sys.id)).toContain("labSeo");
    expect(fixtures.entries.find((e) => e.sys.id === "labPage")!.fields.seo).toEqual({ "en-US": link("labSeo") });
    expect(validateFixtures(model, fixtures)).toEqual([]);
  });
});

describe("seed --dry-run", () => {
  const run = (...args: string[]) =>
    promisify(execFile)(process.execPath, ["--import", "tsx", "scripts/seed.ts", ...args], {
      cwd: root,
      env: { ...process.env, CONTENTFUL_MANAGEMENT_TOKEN: "", CONTENTFUL_SPACE_ID: "" },
    });

  it("passes the sample fixture with no network or credentials", async () => {
    const { stdout } = await run(samplePath, "--dry-run");
    expect(stdout).toMatch(/10 entries and 1 assets match model.json/);
  });

  it("exits non-zero and names each problem", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "seed-dry-run-"));
    const bad = structuredClone(sample);
    delete entry(bad, "labMedia").fields.alt;
    await writeFile(path.join(dir, "bad.json"), JSON.stringify(bad));
    const failure = await run(dir, "--dry-run").then(
      () => undefined,
      (e: { code: number; stderr: string }) => e,
    );
    await rm(dir, { recursive: true });
    expect(failure?.code).toBe(1);
    expect(failure?.stderr).toMatch(/sectionMedia labMedia\.alt: required, missing for en-US/);
  });
});
