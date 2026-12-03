// The Fixture Source: reads a space of Delivery API shaped entries from memory and maps them
// to domain types. Any malformed field throws here, at the boundary, naming the entry and field.
import { BLOCKS, INLINES, type Node } from "@contentful/rich-text-types";
import type { CdaAsset, CdaEntry, CdaLink, CdaSpace } from "./cda";
import { caseStudyListCards, localized, newestFirst, toCard, type LocalizedValue } from "./locale";
import {
  CTA_STYLES,
  FEATURE_ICONS,
  type Asset,
  type CaseStudy,
  type ContentSource,
  type Cta,
  type FeatureItem,
  type Locale,
  type Metric,
  type Page,
  type RichText,
  type RichTextDocument,
  type Section,
  type Seo,
} from "./types";

export function createFixtureSource(space: CdaSpace): ContentSource {
  const entries = new Map(space.entries.map((e) => [e.sys.id, e]));
  const assets = new Map(space.assets.map((a) => [a.sys.id, a]));

  const fail = (entry: CdaEntry, field: string, problem: string): never => {
    throw new Error(`Fixture entry ${entry.sys.id} (${entry.sys.contentType.sys.id}): field "${field}" ${problem}`);
  };
  const contentType = (entry: CdaEntry) => entry.sys.contentType.sys.id;

  function linkedEntry(link: unknown, from: CdaEntry, field: string): CdaEntry {
    const id = (link as CdaLink<"Entry"> | undefined)?.sys?.id;
    const target = id === undefined ? undefined : entries.get(id);
    return target ?? fail(from, field, `links to a missing entry (${String(id)})`);
  }

  function mapAsset(id: string, locale: Locale): Asset {
    const asset: CdaAsset | undefined = assets.get(id);
    if (!asset) throw new Error(`Fixture asset ${id} is missing`);
    const file = localized(asset.fields.file, locale);
    if (!file) throw new Error(`Fixture asset ${id} has no file`);
    return {
      id,
      url: file.url.startsWith("//") ? `https:${file.url}` : file.url,
      width: file.details.image.width,
      height: file.details.image.height,
      title: localized(asset.fields.title, locale) ?? "",
      description: localized(asset.fields.description, locale) ?? "",
      contentType: file.contentType,
    };
  }

  /** Typed reads of one entry's fields in one Locale. */
  function read(entry: CdaEntry, locale: Locale) {
    const raw = (field: string) => localized(entry.fields[field] as LocalizedValue<unknown> | undefined, locale);
    const optionalText = (field: string): string | null => {
      const value = raw(field);
      if (value === undefined) return null;
      return typeof value === "string" ? value : fail(entry, field, "is not text");
    };
    const oneOf = <T extends string | number>(field: string, allowed: readonly T[], fallback?: T): T => {
      const value = raw(field) ?? fallback;
      return allowed.includes(value as T) ? (value as T) : fail(entry, field, `must be one of ${allowed.join(", ")}`);
    };
    return {
      text: (field: string): string => optionalText(field) ?? fail(entry, field, "is required"),
      optionalText,
      oneOf,
      number: (field: string): number | undefined => {
        const value = raw(field);
        return value === undefined || typeof value === "number" ? value : fail(entry, field, "is not a number");
      },
      boolean: (field: string): boolean => raw(field) === true,
      list: (field: string): string[] => {
        const value = raw(field) ?? [];
        return Array.isArray(value) && value.every((v) => typeof v === "string") ? value : fail(entry, field, "is not a text list");
      },
      entry: (field: string): CdaEntry | null => {
        const value = raw(field);
        return value === undefined ? null : linkedEntry(value, entry, field);
      },
      entries: (field: string): CdaEntry[] => {
        const value = raw(field) ?? [];
        return Array.isArray(value) ? value.map((link) => linkedEntry(link, entry, field)) : fail(entry, field, "is not a list of links");
      },
      asset: (field: string): Asset | null => {
        const id = (raw(field) as CdaLink<"Asset"> | undefined)?.sys?.id;
        return id === undefined ? null : mapAsset(id, locale);
      },
      richText: (field: string): RichText => {
        const document = raw(field) as RichTextDocument | undefined;
        if (document?.nodeType !== BLOCKS.DOCUMENT) return fail(entry, field, "is not a rich text document");
        return resolveRichText(document, locale);
      },
    };
  }

  function resolveRichText(document: RichTextDocument, locale: Locale): RichText {
    const resolved: RichText = { document, assets: {}, caseStudies: {} };
    const visit = (node: Node) => {
      const id = (node.data?.target as CdaLink<"Entry"> | undefined)?.sys?.id;
      if (id && node.nodeType === BLOCKS.EMBEDDED_ASSET) resolved.assets[id] = mapAsset(id, locale);
      if (id && [BLOCKS.EMBEDDED_ENTRY, INLINES.EMBEDDED_ENTRY, INLINES.ENTRY_HYPERLINK].includes(node.nodeType as BLOCKS)) {
        const target = entries.get(id);
        if (target && contentType(target) === "caseStudy") resolved.caseStudies[id] = toCard(mapCaseStudy(target, locale));
      }
      if ("content" in node && Array.isArray(node.content)) node.content.forEach(visit);
    };
    visit(document);
    return resolved;
  }

  const mapCta = (entry: CdaEntry, locale: Locale): Cta => {
    const f = read(entry, locale);
    return { id: entry.sys.id, label: f.text("label"), url: f.text("url"), style: f.oneOf("style", CTA_STYLES, "primary") };
  };

  const mapMetric = (entry: CdaEntry, locale: Locale): Metric => {
    const f = read(entry, locale);
    return { id: entry.sys.id, label: f.text("label"), value: f.text("value"), context: f.optionalText("context") };
  };

  const mapFeatureItem = (entry: CdaEntry, locale: Locale): FeatureItem => {
    const f = read(entry, locale);
    return { id: entry.sys.id, title: f.text("title"), body: f.text("body"), icon: f.oneOf("icon", FEATURE_ICONS, "blocks") };
  };

  function mapCaseStudy(entry: CdaEntry, locale: Locale): CaseStudy {
    const f = read(entry, locale);
    return {
      id: entry.sys.id,
      slug: f.text("slug"),
      title: f.text("title"),
      summary: f.text("summary"),
      role: f.text("role"),
      stack: f.list("stack"),
      metrics: f.entries("metrics").map((m) => mapMetric(m, locale)),
      heroImage: f.asset("heroImage") ?? fail(entry, "heroImage", "is required"),
      body: f.richText("body"),
      publishedDate: f.text("publishedDate"),
    };
  }

  const allCaseStudies = (locale: Locale) =>
    newestFirst(space.entries.filter((e) => contentType(e) === "caseStudy").map((e) => mapCaseStudy(e, locale)));

  function mapSection(entry: CdaEntry, locale: Locale): Section {
    const f = read(entry, locale);
    const id = entry.sys.id;
    const type = contentType(entry);
    switch (type) {
      case "sectionHero": {
        const cta = f.entry("cta");
        return {
          type,
          id,
          heading: f.text("heading"),
          subheading: f.optionalText("subheading"),
          image: f.asset("image"),
          cta: cta && mapCta(cta, locale),
          layout: f.oneOf("layout", ["centered", "split"] as const, "centered"),
        };
      }
      case "sectionFeatureGrid":
        return {
          type,
          id,
          heading: f.optionalText("heading"),
          items: f.entries("items").map((item) => mapFeatureItem(item, locale)),
          columns: f.oneOf("columns", [2, 3, 4] as const, 3),
        };
      case "sectionCaseStudyList":
        return {
          type,
          id,
          heading: f.optionalText("heading"),
          caseStudies: caseStudyListCards(
            f.entries("caseStudies").map((cs) => toCard(mapCaseStudy(cs, locale))),
            allCaseStudies(locale).map(toCard),
            f.number("limit"),
          ),
        };
      case "sectionRichText":
        return { type, id, body: f.richText("body") };
      case "sectionMedia":
        return {
          type,
          id,
          image: f.asset("image") ?? fail(entry, "image", "is required"),
          alt: f.text("alt"),
          caption: f.optionalText("caption"),
        };
      case "sectionMetrics":
        return {
          type,
          id,
          heading: f.optionalText("heading"),
          metrics: f.entries("metrics").map((m) => mapMetric(m, locale)),
          layout: f.oneOf("layout", ["grid", "tabs"] as const, "grid"),
        };
      case "sectionCta": {
        const cta = f.entry("cta") ?? fail(entry, "cta", "is required");
        return { type, id, cta: mapCta(cta, locale), tone: f.oneOf("tone", ["primary", "quiet"] as const, "primary") };
      }
      default:
        return { type: "unknown", id, contentType: type };
    }
  }

  function mapSeo(entry: CdaEntry, locale: Locale): Seo {
    const f = read(entry, locale);
    return {
      metaTitle: f.text("metaTitle"),
      metaDescription: f.text("metaDescription"),
      ogImage: f.asset("ogImage"),
      noIndex: f.boolean("noIndex"),
    };
  }

  const pageEntries = () => space.entries.filter((e) => contentType(e) === "page");
  const bySlug = (candidates: CdaEntry[], slug: string) => candidates.find((e) => localized(e.fields.slug as LocalizedValue<string>, "en") === slug);

  return {
    async listPageSlugs() {
      return pageEntries().map((e) => read(e, "en").text("slug"));
    },
    async getPage(slug, locale): Promise<Page | null> {
      const entry = bySlug(pageEntries(), slug);
      if (!entry) return null;
      const f = read(entry, locale);
      return {
        id: entry.sys.id,
        slug,
        title: f.text("title"),
        seo: mapSeo(f.entry("seo") ?? fail(entry, "seo", "is required"), locale),
        sections: f.entries("sections").map((section) => mapSection(section, locale)),
      };
    },
    async listCaseStudies(locale) {
      return allCaseStudies(locale);
    },
    async getCaseStudy(slug, locale) {
      const entry = bySlug(space.entries.filter((e) => contentType(e) === "caseStudy"), slug);
      return entry ? mapCaseStudy(entry, locale) : null;
    },
  };
}
