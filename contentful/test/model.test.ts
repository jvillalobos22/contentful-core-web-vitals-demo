import { readFile } from "node:fs/promises";
import type { MigrationFunction } from "contentful-migration";
import { describe, expect, it } from "vitest";
import { linkContentTypes, type ModelField } from "../src/model.js";
import { loadMigrations, recordModel, serializeModel } from "../src/record.js";

const { model, effects } = recordModel(await loadMigrations());
const types = new Map(model.contentTypes.map((ct) => [ct.sys.id, ct]));

function field(typeId: string, fieldId: string): ModelField {
  const f = types.get(typeId)?.fields.find((x) => x.id === fieldId);
  if (!f) throw new Error(`missing ${typeId}.${fieldId}`);
  return f;
}

const SECTION_TYPES = [
  "sectionHero",
  "sectionFeatureGrid",
  "sectionCaseStudyList",
  "sectionRichText",
  "sectionMedia",
  "sectionMetrics",
  "sectionCta",
];

// The plan's content model table, field ids only. internalName is the one addition (an
// omitted editor label on the two Sections with no text field to display).
const PLAN: Record<string, string[]> = {
  page: ["title", "slug", "seo", "sections"],
  seo: ["metaTitle", "metaDescription", "ogImage", "noIndex"],
  sectionHero: ["heading", "subheading", "image", "cta", "layout"],
  sectionFeatureGrid: ["heading", "items", "columns"],
  sectionCaseStudyList: ["heading", "caseStudies", "limit"],
  sectionRichText: ["internalName", "body"],
  sectionMedia: ["image", "alt", "caption"],
  sectionMetrics: ["heading", "metrics", "layout"],
  sectionCta: ["internalName", "cta", "tone"],
  caseStudy: ["title", "slug", "summary", "role", "stack", "metrics", "heroImage", "body", "publishedDate"],
  featureItem: ["title", "body", "icon"],
  metric: ["label", "value", "context"],
  cta: ["label", "url", "style"],
};

describe("content model recorded from the migrations", () => {
  it("has the plan's 13 content types with the plan's field ids", () => {
    expect(model.contentTypes).toHaveLength(13);
    for (const [id, fields] of Object.entries(PLAN)) {
      expect(types.get(id)?.fields.map((f) => f.id), id).toEqual(fields);
    }
  });

  it("matches the committed model.json", async () => {
    const committed = await readFile(new URL("../model.json", import.meta.url), "utf8");
    expect(committed, "model.json is stale: run `npm run codegen`").toBe(serializeModel(model));
  });

  it("lets a Page's sections hold the seven Section types and nothing else", () => {
    const sections = field("page", "sections");
    expect(sections.type).toBe("Array");
    expect(sections.items?.linkType).toBe("Entry");
    expect(linkContentTypes(sections)?.sort()).toEqual([...SECTION_TYPES].sort());
  });

  it("requires alt text on sectionMedia", () => {
    expect(field("sectionMedia", "alt").required).toBe(true);
  });

  it("localizes only text fields, and never slugs, URLs or choice lists", () => {
    const localized = model.contentTypes.flatMap((ct) => ct.fields.filter((f) => f.localized).map((f) => ({ ct: ct.sys.id, f })));
    for (const { ct, f } of localized) {
      expect(["Symbol", "Text", "RichText"], `${ct}.${f.id}`).toContain(f.type);
      expect(f.validations.some((v) => "in" in v || "unique" in v), `${ct}.${f.id}`).toBe(false);
    }
    for (const [ct, id] of [["page", "slug"], ["caseStudy", "slug"], ["cta", "url"], ["caseStudy", "stack"]] as const) {
      expect(field(ct, id).localized, `${ct}.${id}`).toBe(false);
    }
    for (const ct of model.contentTypes) {
      for (const f of ct.fields.filter((x) => x.type === "Link" || x.type === "Array")) {
        expect(f.localized, `${ct.sys.id}.${f.id}`).toBe(false);
      }
    }
  });

  it("keeps page and case study slugs unique", () => {
    expect(field("page", "slug").validations).toContainEqual({ unique: true });
    expect(field("caseStudy", "slug").validations).toContainEqual({ unique: true });
  });

  it("accepts site paths and https URLs as cta.url, and nothing else", () => {
    const rule = field("cta", "url").validations.find((v) => "regexp" in v)!.regexp as { pattern: string };
    const re = new RegExp(rule.pattern);
    for (const ok of ["/", "/lab", "/lab/work/contentful-ssg?x=1#top", "https://www.contentful.com/"]) expect(re.test(ok), ok).toBe(true);
    for (const bad of ["http://example.com", "//evil.example", "lab/work", "javascript:alert(1)", "/has space", ""]) {
      expect(re.test(bad), bad).toBe(false);
    }
  });

  it("restricts every reference to the plan's target types", () => {
    const expected: Array<[string, string, string[]]> = [
      ["page", "seo", ["seo"]],
      ["sectionHero", "cta", ["cta"]],
      ["sectionFeatureGrid", "items", ["featureItem"]],
      ["sectionCaseStudyList", "caseStudies", ["caseStudy"]],
      ["sectionMetrics", "metrics", ["metric"]],
      ["sectionCta", "cta", ["cta"]],
      ["caseStudy", "metrics", ["metric"]],
    ];
    for (const [ct, id, targets] of expected) expect(linkContentTypes(field(ct, id)), `${ct}.${id}`).toEqual(targets);
    for (const ct of model.contentTypes) {
      for (const f of ct.fields) {
        const linksEntries = f.linkType === "Entry" || f.items?.linkType === "Entry";
        if (linksEntries) expect(linkContentTypes(f), `${ct.sys.id}.${f.id} accepts any entry`).toBeDefined();
      }
    }
  });

  it("limits the choice fields to the plan's lists", () => {
    const inOf = (ct: string, id: string) => field(ct, id).validations.find((v) => "in" in v)?.in;
    expect(inOf("sectionHero", "layout")).toEqual(["centered", "split"]);
    expect(inOf("sectionFeatureGrid", "columns")).toEqual([2, 3, 4]);
    expect(inOf("sectionCta", "tone")).toEqual(["primary", "quiet"]);
    expect(inOf("cta", "style")).toBeDefined();
    expect(inOf("featureItem", "icon")).toBeDefined();
  });

  it("embeds assets and Case Studies only in sectionRichText", () => {
    const rules = field("sectionRichText", "body").validations;
    const nodes = rules.find((v) => "nodes" in v)!.nodes as Record<string, Array<{ linkContentType: string[] }>>;
    expect(nodes["embedded-entry-block"]?.[0]?.linkContentType).toEqual(["caseStudy"]);
    expect(rules.find((v) => "enabledNodeTypes" in v)!.enabledNodeTypes).toContain("embedded-asset-block");
  });

  it("gives every content type a display field that exists and is text", () => {
    for (const ct of model.contentTypes) {
      const display = ct.fields.find((f) => f.id === ct.displayField);
      expect(display?.type, ct.sys.id).toBe("Symbol");
    }
  });

  it("creates each type before a later migration links to it", () => {
    const createdBy = new Map(effects.flatMap((e, i) => e.creates.map((id) => [id, i] as const)));
    for (const ct of model.contentTypes) {
      for (const f of ct.fields) {
        for (const target of linkContentTypes(f) ?? []) {
          expect(createdBy.get(target)!, `${ct.sys.id}.${f.id} -> ${target}`).toBeLessThanOrEqual(createdBy.get(ct.sys.id)!);
        }
      }
    }
  });

  it("fails loudly on a migration API the recorder does not implement", () => {
    const run: MigrationFunction = (m) => m.transformEntries({ contentType: "page", from: [], to: [], transformEntryForLocale: () => undefined });
    expect(() => recordModel([{ id: "9999-bad", run }])).toThrow(/does not support migration.transformEntries/);
  });
});
