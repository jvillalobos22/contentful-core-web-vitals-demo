// The Contentful Source: reads published content (or drafts, in Preview) from the Content Delivery
// API through contentful.js at build time and maps it to domain types. Field access is typed by the
// skeletons generated from the content model, so a renamed field is a type error here.
//
// One build renders every Page and Case Study, so the source fetches each content type once, with
// every locale (`locale=*`) and links resolved to the depth the Sections need, and maps both Locales
// from that one response. Spanish falls back to English through `localized()`, the same rule as the
// Fixture Source; the CDA's own fallback does not apply with `locale=*`.
import { BLOCKS, INLINES, type Block, type Inline, type Node } from "@contentful/rich-text-types";
import { createClient, type Asset as CfAsset, type Entry, type EntrySkeletonType, type ResolvedField } from "contentful";
import type {
  TypeCaseStudySkeleton,
  TypeCtaSkeleton,
  TypeFeatureItemSkeleton,
  TypeMetricSkeleton,
  TypePageSkeleton,
  TypeSectionCaseStudyListSkeleton,
  TypeSectionCtaSkeleton,
  TypeSectionFeatureGridSkeleton,
  TypeSectionHeroSkeleton,
  TypeSectionMediaSkeleton,
  TypeSectionMetricsSkeleton,
  TypeSectionRichTextSkeleton,
  TypeSeoSkeleton,
} from "@lab/contentful/types";
import { caseStudyListCards, localized, type ContentfulLocaleCode, type LocalizedValue } from "./locale";
import {
  CTA_STYLES,
  FEATURE_ICONS,
  type Asset,
  type CaseStudy,
  type CaseStudyCard,
  type ContentSource,
  type Cta,
  type Locale,
  type Metric,
  type Page,
  type RichText,
  type RichTextDocument,
  type Section,
  type SectionType,
} from "./types";

type Modifiers = "WITH_ALL_LOCALES" | "WITHOUT_UNRESOLVABLE_LINKS";
type Cf<S extends EntrySkeletonType> = Entry<S, Modifiers, ContentfulLocaleCode>;
type CfAnyEntry = Cf<EntrySkeletonType>;

export interface ContentfulConfig {
  space: string;
  environment: string;
  accessToken: string;
  /** `cdn.contentful.com`, `preview.contentful.com`, or a mock's `host:port`. */
  host: string;
  insecure: boolean;
}

/**
 * Delivery API by default; the Preview API (drafts) when `NEXT_PUBLIC_PREVIEW=1`.
 * `CONTENTFUL_HOST` (`http://127.0.0.1:4010`) points the client at a local mock instead.
 */
export function contentfulConfigFromEnv(env: Record<string, string | undefined>): ContentfulConfig {
  const required = (name: string) => env[name] || (() => { throw new Error(`${name} must be set to read from Contentful`); })();
  const preview = env.NEXT_PUBLIC_PREVIEW === "1";
  const override = env.CONTENTFUL_HOST ? new URL(env.CONTENTFUL_HOST) : undefined;
  return {
    space: required("CONTENTFUL_SPACE_ID"),
    environment: env.CONTENTFUL_ENVIRONMENT || "master",
    accessToken: required(preview ? "CONTENTFUL_PREVIEW_TOKEN" : "CONTENTFUL_DELIVERY_TOKEN"),
    host: override?.host ?? (preview ? "preview.contentful.com" : "cdn.contentful.com"),
    insecure: override?.protocol === "http:",
  };
}

/** Links a Page needs resolved: page → Section → Shared Block or Case Study → its hero image. */
const PAGE_INCLUDE = 3;
/** caseStudy → metric, hero image, rich text embeds → an embedded Case Study's hero image. */
const CASE_STUDY_INCLUDE = 2;
const PAGE_SIZE = 1000;

export function createContentfulSource(config: ContentfulConfig): ContentSource {
  const client = createClient(config).withAllLocales.withoutUnresolvableLinks;

  async function fetchAll<S extends EntrySkeletonType>(query: Record<string, unknown>): Promise<Cf<S>[]> {
    const items: Cf<S>[] = [];
    for (;;) {
      const page = await client.getEntries<S, ContentfulLocaleCode>({ ...query, skip: items.length, limit: PAGE_SIZE });
      items.push(...page.items);
      if (page.items.length === 0 || items.length >= page.total) return items;
    }
  }

  // Per-build cache: every Page and Case Study route reads from these two requests.
  let pages: Promise<Cf<TypePageSkeleton>[]> | undefined;
  let caseStudies: Promise<Cf<TypeCaseStudySkeleton>[]> | undefined;
  const allPages = () => (pages ??= fetchAll<TypePageSkeleton>({ content_type: "page", include: PAGE_INCLUDE }));
  const allCaseStudies = () =>
    (caseStudies ??= fetchAll<TypeCaseStudySkeleton>({ content_type: "caseStudy", order: ["-fields.publishedDate"], include: CASE_STUDY_INCLUDE }));

  const fail = (entry: CfAnyEntry, field: string, problem: string): never => {
    throw new Error(`Contentful entry ${entry.sys.id} (${entry.sys.contentType.sys.id}): field "${field}" ${problem}`);
  };

  /** Typed reads of one entry's fields in one Locale. Field names are checked against the skeleton. */
  function read<S extends EntrySkeletonType>(entry: Cf<S>, locale: Locale) {
    type Name = keyof S["fields"] & string;
    type Value<K extends Name> = ResolvedField<S["fields"][K], Modifiers, ContentfulLocaleCode>;
    const value = <K extends Name>(field: K) => localized(entry.fields[field] as LocalizedValue<Value<K>> | undefined, locale);
    const required = <K extends Name>(field: K): NonNullable<Value<K>> => value(field) ?? fail(entry, field, "is required");
    return {
      value,
      required,
      /** A text field that may be left empty in the CMS. */
      optional: <K extends Name>(field: K): Value<K> | null => value(field) ?? null,
      oneOf: <K extends Name, T extends string | number>(field: K, allowed: readonly T[], fallback: T): T => {
        const v = value(field) ?? fallback;
        return allowed.includes(v as T) ? (v as T) : fail(entry, field, `must be one of ${allowed.join(", ")}`);
      },
      /** A list of links; unpublished targets are already dropped by `withoutUnresolvableLinks`. */
      links: <K extends Name>(field: K): NonNullable<Value<K>> extends Array<infer Item> ? NonNullable<Item>[] : never => {
        const v = value(field) ?? [];
        return (Array.isArray(v) ? v.filter((item) => item !== undefined) : fail(entry, field, "is not a list of links")) as never;
      },
      asset: <K extends Name>(field: K): Asset | null => {
        const v = value(field) as CfAsset<Modifiers, ContentfulLocaleCode> | undefined;
        return v ? mapAsset(v, locale) : null;
      },
      richText: <K extends Name>(field: K): RichText => {
        const document = value(field) as RichTextDocument | undefined;
        return document?.nodeType === BLOCKS.DOCUMENT ? resolveRichText(entry, field, document, locale) : fail(entry, field, "is not a rich text document");
      },
    };
  }

  function mapAsset(asset: CfAsset<Modifiers, ContentfulLocaleCode>, locale: Locale): Asset {
    const file = localized(asset.fields.file, locale);
    const size = file?.details.image;
    if (!file || !size) throw new Error(`Contentful asset ${asset.sys.id} has no image file`);
    return {
      id: asset.sys.id,
      url: file.url.startsWith("//") ? `https:${file.url}` : file.url,
      width: size.width,
      height: size.height,
      title: localized(asset.fields.title, locale) ?? "",
      description: localized(asset.fields.description, locale) ?? "",
      contentType: file.contentType,
    };
  }

  /**
   * contentful.js replaces each embed's `data.target` link with the resolved entry or asset (or
   * deletes it when unpublished). The domain Document keeps plain links; the targets go in the maps.
   */
  function resolveRichText(owner: CfAnyEntry, field: string, document: RichTextDocument, locale: Locale): RichText {
    const resolved: RichText = { document, assets: {}, caseStudies: {} };
    const embeds: string[] = [BLOCKS.EMBEDDED_ASSET, BLOCKS.EMBEDDED_ENTRY, INLINES.EMBEDDED_ENTRY, INLINES.ENTRY_HYPERLINK, INLINES.ASSET_HYPERLINK];
    const relink = <T extends Node>(node: T): T => {
      const content = "content" in node && Array.isArray(node.content) ? { content: node.content.map(relink) } : {};
      if (!embeds.includes(node.nodeType)) return { ...node, ...content };
      const target = node.data.target as CfAnyEntry | CfAsset<Modifiers, ContentfulLocaleCode> | undefined;
      if (!target) return fail(owner, field, `embeds an unpublished or missing ${node.nodeType}`);
      if (target.sys.type === "Asset") resolved.assets[target.sys.id] = mapAsset(target as CfAsset<Modifiers, ContentfulLocaleCode>, locale);
      else if (target.sys.contentType.sys.id === "caseStudy") resolved.caseStudies[target.sys.id] = mapCard(target as Cf<TypeCaseStudySkeleton>, locale);
      const link = { sys: { type: "Link", linkType: target.sys.type, id: target.sys.id } };
      return { ...node, ...content, data: { ...node.data, target: link } };
    };
    resolved.document = relink(document as Node) as RichTextDocument;
    return resolved;
  }

  const mapCta = (entry: Cf<TypeCtaSkeleton>, locale: Locale): Cta => {
    const f = read(entry, locale);
    return { id: entry.sys.id, label: f.required("label"), url: f.required("url"), style: f.oneOf("style", CTA_STYLES, "primary") };
  };

  const mapMetric = (entry: Cf<TypeMetricSkeleton>, locale: Locale): Metric => {
    const f = read(entry, locale);
    return { id: entry.sys.id, label: f.required("label"), value: f.required("value"), context: f.optional("context") };
  };

  function mapCard(entry: Cf<TypeCaseStudySkeleton>, locale: Locale): CaseStudyCard {
    const f = read(entry, locale);
    return {
      id: entry.sys.id,
      slug: f.required("slug"),
      title: f.required("title"),
      summary: f.required("summary"),
      role: f.required("role"),
      heroImage: f.asset("heroImage") ?? fail(entry, "heroImage", "is required"),
      publishedDate: f.required("publishedDate"),
    };
  }

  function mapCaseStudy(entry: Cf<TypeCaseStudySkeleton>, locale: Locale): CaseStudy {
    const f = read(entry, locale);
    return {
      ...mapCard(entry, locale),
      stack: f.value("stack") ?? [],
      metrics: f.links("metrics").map((m) => mapMetric(m, locale)),
      body: f.richText("body"),
    };
  }

  /** One mapper per Section type; the mapped type makes a missing row a type error. */
  type SectionSkeletons = {
    sectionHero: TypeSectionHeroSkeleton;
    sectionFeatureGrid: TypeSectionFeatureGridSkeleton;
    sectionCaseStudyList: TypeSectionCaseStudyListSkeleton;
    sectionRichText: TypeSectionRichTextSkeleton;
    sectionMedia: TypeSectionMediaSkeleton;
    sectionMetrics: TypeSectionMetricsSkeleton;
    sectionCta: TypeSectionCtaSkeleton;
  };
  type SectionMappers = {
    [T in SectionType]: (entry: Cf<SectionSkeletons[T]>, locale: Locale) => Promise<Extract<Section, { type: T }>>;
  };
  const SECTION_MAPPERS: SectionMappers = {
    async sectionHero(entry, locale) {
      const f = read(entry, locale);
      const cta = f.value("cta");
      return {
        type: "sectionHero",
        id: entry.sys.id,
        heading: f.required("heading"),
        subheading: f.optional("subheading"),
        image: f.asset("image"),
        cta: cta ? mapCta(cta, locale) : null,
        layout: f.oneOf("layout", ["centered", "split"] as const, "centered"),
      };
    },
    async sectionFeatureGrid(entry, locale) {
      const f = read(entry, locale);
      return {
        type: "sectionFeatureGrid",
        id: entry.sys.id,
        heading: f.optional("heading"),
        items: f.links("items").map((item: Cf<TypeFeatureItemSkeleton>) => {
          const i = read(item, locale);
          return { id: item.sys.id, title: i.required("title"), body: i.required("body"), icon: i.oneOf("icon", FEATURE_ICONS, "blocks") };
        }),
        columns: f.oneOf("columns", [2, 3, 4] as const, 3),
      };
    },
    async sectionCaseStudyList(entry, locale) {
      const f = read(entry, locale);
      const all = await allCaseStudies();
      return {
        type: "sectionCaseStudyList",
        id: entry.sys.id,
        heading: f.optional("heading"),
        caseStudies: caseStudyListCards(
          f.links("caseStudies").map((cs) => mapCard(cs, locale)),
          all.map((cs) => mapCard(cs, locale)),
          f.value("limit"),
        ),
      };
    },
    async sectionRichText(entry, locale) {
      return { type: "sectionRichText", id: entry.sys.id, body: read(entry, locale).richText("body") };
    },
    async sectionMedia(entry, locale) {
      const f = read(entry, locale);
      return {
        type: "sectionMedia",
        id: entry.sys.id,
        image: f.asset("image") ?? fail(entry, "image", "is required"),
        alt: f.required("alt"),
        caption: f.optional("caption"),
      };
    },
    async sectionMetrics(entry, locale) {
      const f = read(entry, locale);
      return {
        type: "sectionMetrics",
        id: entry.sys.id,
        heading: f.optional("heading"),
        metrics: f.links("metrics").map((m) => mapMetric(m, locale)),
        layout: f.oneOf("layout", ["grid", "tabs"] as const, "grid"),
      };
    },
    async sectionCta(entry, locale) {
      const f = read(entry, locale);
      return { type: "sectionCta", id: entry.sys.id, cta: mapCta(f.required("cta"), locale), tone: f.oneOf("tone", ["primary", "quiet"] as const, "primary") };
    },
  };

  function mapSection(entry: CfAnyEntry, locale: Locale): Promise<Section> {
    const type = entry.sys.contentType.sys.id;
    // The one cast: the Delivery API types a link to any of several types as their union, not by content type id.
    const mapper = (SECTION_MAPPERS as unknown as Record<string, ((e: CfAnyEntry, l: Locale) => Promise<Section>) | undefined>)[type];
    return mapper ? mapper(entry, locale) : Promise.resolve({ type: "unknown", id: entry.sys.id, contentType: type });
  }

  const slugOf = (entry: Cf<TypePageSkeleton> | Cf<TypeCaseStudySkeleton>) => localized(entry.fields.slug, "en");

  return {
    async listPageSlugs() {
      return (await allPages()).map((page) => slugOf(page) ?? fail(page, "slug", "is required"));
    },
    async getPage(slug, locale): Promise<Page | null> {
      const entry = (await allPages()).find((page) => slugOf(page) === slug);
      if (!entry) return null;
      const f = read(entry, locale);
      const seo = read<TypeSeoSkeleton>(f.required("seo"), locale);
      return {
        id: entry.sys.id,
        slug,
        title: f.required("title"),
        seo: {
          metaTitle: seo.required("metaTitle"),
          metaDescription: seo.required("metaDescription"),
          ogImage: seo.asset("ogImage"),
          noIndex: seo.value("noIndex") === true,
        },
        // Sections may be any content type an editor added; map by id, unknown types included.
        sections: await Promise.all(f.links("sections").map((section) => mapSection(section as CfAnyEntry, locale))),
      };
    },
    async listCaseStudies(locale) {
      return (await allCaseStudies()).map((cs) => mapCaseStudy(cs, locale));
    },
    async getCaseStudy(slug, locale) {
      const entry = (await allCaseStudies()).find((cs) => slugOf(cs) === slug);
      return entry ? mapCaseStudy(entry, locale) : null;
    },
  };
}
