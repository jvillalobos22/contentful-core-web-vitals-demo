// The Content Source contract. Any ContentSource (Fixture, or a Contentful Source reading a space
// seeded from fixtures/space.ts) must pass it: call runContentSourceContract from a *.test.ts file.
import { BLOCKS, type Node } from "@contentful/rich-text-types";
import { describe, expect, it } from "vitest";
import { LANDING_SLUG, LOCALES, SECTION_TYPES, type ContentSource, type Page, type RichText, type Section } from "./types";

const embeddedAssetIds = (node: Node): string[] => [
  ...(node.nodeType === BLOCKS.EMBEDDED_ASSET ? [(node.data.target as { sys: { id: string } }).sys.id] : []),
  ...("content" in node && Array.isArray(node.content) ? node.content.flatMap(embeddedAssetIds) : []),
];

function expectResolvedEmbeds(body: RichText) {
  for (const id of embeddedAssetIds(body.document)) {
    const asset = body.assets[id];
    expect(asset, `embedded asset ${id}`).toBeDefined();
    expect(asset!.width).toBeGreaterThan(0);
    expect(asset!.height).toBeGreaterThan(0);
  }
}

function sectionOf<T extends Section["type"]>(page: Page, type: T): Extract<Section, { type: T }> {
  const section = page.sections.find((s) => s.type === type);
  if (!section) throw new Error(`${page.slug} has no ${type}`);
  return section as Extract<Section, { type: T }>;
}

export function runContentSourceContract(name: string, makeSource: () => ContentSource) {
  describe(`${name} satisfies the Content Source contract`, () => {
    const source = makeSource();

    it("lists the landing Page and how-it-works", async () => {
      expect(await source.listPageSlugs()).toEqual(expect.arrayContaining([LANDING_SLUG, "how-it-works"]));
    });

    it("resolves every Page in both Locales with SEO and typed Sections", async () => {
      for (const slug of await source.listPageSlugs()) {
        for (const locale of LOCALES) {
          const page = await source.getPage(slug, locale);
          expect(page, `${slug} in ${locale}`).not.toBeNull();
          expect(page!.slug).toBe(slug);
          expect(page!.title).not.toBe("");
          expect(page!.seo.metaTitle).not.toBe("");
          expect(page!.seo.metaDescription).not.toBe("");
          expect(page!.sections.length).toBeGreaterThan(0);
          for (const section of page!.sections) {
            expect([...SECTION_TYPES, "unknown"]).toContain(section.type);
            if (section.type === "sectionRichText") expectResolvedEmbeds(section.body);
          }
        }
      }
    });

    it("keeps the landing Page's Sections in CMS order", async () => {
      const page = await source.getPage(LANDING_SLUG, "en");
      expect(page!.sections.map((s) => (s.type === "unknown" ? `unknown:${s.contentType}` : s.type))).toEqual([
        "sectionHero",
        "sectionFeatureGrid",
        "sectionCaseStudyList",
        "sectionRichText",
        "sectionCta",
      ]);
    });

    it("serves Spanish text in es and falls back to English where Spanish is missing", async () => {
      const [en, es] = await Promise.all([source.getPage(LANDING_SLUG, "en"), source.getPage(LANDING_SLUG, "es")]);
      expect(sectionOf(es!, "sectionHero").heading).toBe("Páginas hechas de bloques, no de plantillas");
      expect(sectionOf(en!, "sectionHero").heading).toBe("Pages built from blocks, not templates");

      const esItem = sectionOf(es!, "sectionFeatureGrid").items.find((i) => i.id === "feature-safe-to-extend");
      const enItem = sectionOf(en!, "sectionFeatureGrid").items.find((i) => i.id === "feature-safe-to-extend");
      expect(esItem!.title).toBe("Seguro de ampliar");
      expect(esItem!.body).toBe(enItem!.body);
    });

    it("fills a case study list with no picks with the latest N by publishedDate", async () => {
      for (const locale of LOCALES) {
        const list = sectionOf((await source.getPage(LANDING_SLUG, locale))!, "sectionCaseStudyList");
        const all = await source.listCaseStudies(locale);
        const dates = all.map((cs) => cs.publishedDate);
        expect(dates).toEqual([...dates].sort().reverse());
        expect(list.caseStudies.map((cs) => cs.slug)).toEqual(all.slice(0, 2).map((cs) => cs.slug));
        expect(list.caseStudies[0]!.slug).toBe("medi-cal-provider-portal");
      }
    });

    it("resolves a Case Study embedded in rich text", async () => {
      const story = sectionOf((await source.getPage(LANDING_SLUG, "es"))!, "sectionRichText");
      expect(story.body.caseStudies["case-study-medi-cal-provider-portal"]?.title).toBe("Portal de proveedores de Medi-Cal");
    });

    it("resolves every Case Study in both Locales with metrics, a sized hero image and embedded assets", async () => {
      for (const locale of LOCALES) {
        for (const { slug } of await source.listCaseStudies(locale)) {
          const caseStudy = await source.getCaseStudy(slug, locale);
          expect(caseStudy, `${slug} in ${locale}`).not.toBeNull();
          expect(caseStudy!.metrics.length).toBeGreaterThan(0);
          expect(caseStudy!.stack.length).toBeGreaterThan(0);
          expect(caseStudy!.heroImage.width).toBeGreaterThan(0);
          expect(caseStudy!.heroImage.height).toBeGreaterThan(0);
          expect(embeddedAssetIds(caseStudy!.body.document).length).toBeGreaterThan(0);
          expectResolvedEmbeds(caseStudy!.body);
        }
      }
    });

    it("reads a Metrics Section's layout in both Locales", async () => {
      for (const locale of LOCALES) {
        const metrics = sectionOf((await source.getPage("how-it-works", locale))!, "sectionMetrics");
        expect(metrics.layout).toBe("tabs");
        expect(metrics.metrics.length).toBeGreaterThan(1);
      }
    });

    it("returns null for a slug that does not exist", async () => {
      expect(await source.getPage("no-such-page", "en")).toBeNull();
      expect(await source.getCaseStudy("no-such-case-study", "es")).toBeNull();
    });
  });
}
