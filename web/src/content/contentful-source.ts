// The Contentful Source, GraphQL variation: one Contentful GraphQL Content API query per Page or
// Case Study at build time, with plain fetch. Result types are hand-written per query and keyed to
// the generated model types, so a field renamed by a Migration is a type error here after codegen;
// the query text is checked against the Recorded Model's schema in contentful-source.test.ts.
//
// Locales: the `locale` argument is inherited by linked entries, and a value missing in `es` comes
// back from its fallback locale (`en-US`, set by the Seed). Contentful falls back only for missing
// values, not empty strings, so an empty Spanish field renders empty.
import type * as Model from "@lab/contentful/types";
import { BLOCKS } from "@contentful/rich-text-types";
import { CONTENTFUL_LOCALE, caseStudyListCards } from "./locale";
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
  type RichText,
  type RichTextDocument,
  type Section,
} from "./types";

export interface ContentfulConfig {
  spaceId: string;
  environment: string;
  accessToken: string;
  preview: boolean;
  /** Origin of the GraphQL Content API; a local mock in tests. */
  endpoint: string;
}

/** Reads the build environment. Preview builds (`NEXT_PUBLIC_PREVIEW=1`) need the preview token. */
export function contentfulConfigFromEnv(env: NodeJS.ProcessEnv): ContentfulConfig {
  const preview = env.NEXT_PUBLIC_PREVIEW === "1";
  const accessToken = preview ? env.CONTENTFUL_PREVIEW_TOKEN : env.CONTENTFUL_DELIVERY_TOKEN;
  if (!env.CONTENTFUL_SPACE_ID || !accessToken) {
    throw new Error(`Contentful Source needs CONTENTFUL_SPACE_ID and ${preview ? "CONTENTFUL_PREVIEW_TOKEN" : "CONTENTFUL_DELIVERY_TOKEN"}`);
  }
  return {
    spaceId: env.CONTENTFUL_SPACE_ID,
    environment: env.CONTENTFUL_ENVIRONMENT || "master",
    accessToken,
    preview,
    endpoint: env.CONTENTFUL_GRAPHQL_ENDPOINT || "https://graphql.contentful.com",
  };
}

// ---- queries ----------------------------------------------------------------------------------
// Limits match the size caps in contentful/migrations/0005-cap-linked-entries.ts.

const SECTIONS_LIMIT = 20;
const LIST_LIMIT = 12;
const PAGE_SIZE = 100;

const ASSET = /* GraphQL */ `fragment AssetFields on Asset { sys { id } url width height title description contentType }`;
const CTA = /* GraphQL */ `fragment CtaFields on Cta { sys { id } label url style }`;
const METRIC = /* GraphQL */ `fragment MetricFields on Metric { sys { id } label value context }`;
const CARD = /* GraphQL */ `fragment CardFields on CaseStudy { sys { id } slug title summary role publishedDate heroImage { ...AssetFields } }`;
const CASE_STUDY = /* GraphQL */ `
  fragment CaseStudyFields on CaseStudy {
    ...CardFields
    stack
    metricsCollection(limit: ${LIST_LIMIT}) { total items { ...MetricFields } }
    body { json links { assets { block { ...AssetFields } } } }
  }
  ${CARD} ${METRIC} ${ASSET}`;

export const QUERIES = {
  PageSlugs: /* GraphQL */ `
    query PageSlugs($skip: Int!, $preview: Boolean!) {
      pageCollection(skip: $skip, limit: ${PAGE_SIZE}, preview: $preview) { total items { sys { id } slug } }
    }`,
  Page: /* GraphQL */ `
    query Page($slug: String!, $locale: String!, $preview: Boolean!) {
      pageCollection(where: { slug: $slug }, limit: 1, locale: $locale, preview: $preview) {
        items {
          sys { id }
          title
          seo { sys { id } metaTitle metaDescription noIndex ogImage { ...AssetFields } }
          sectionsCollection(limit: ${SECTIONS_LIMIT}) {
            total
            items {
              __typename
              ... on Entry { sys { id } }
              ... on SectionHero { heading subheading layout image { ...AssetFields } cta { ...CtaFields } }
              ... on SectionFeatureGrid { heading columns itemsCollection(limit: ${LIST_LIMIT}) { total items { sys { id } title body icon } } }
              ... on SectionCaseStudyList { heading limit caseStudiesCollection(limit: ${LIST_LIMIT}) { total items { ...CardFields } } }
              ... on SectionRichText {
                body {
                  json
                  links {
                    assets { block { ...AssetFields } }
                    entries { block { ...LinkedCard } hyperlink { ...LinkedCard } }
                  }
                }
              }
              ... on SectionMedia { alt caption image { ...AssetFields } }
              ... on SectionMetrics { heading metricsCollection(limit: ${LIST_LIMIT}) { total items { ...MetricFields } } }
              ... on SectionCta { tone cta { ...CtaFields } }
            }
          }
        }
      }
      latest: caseStudyCollection(order: [publishedDate_DESC], limit: ${LIST_LIMIT}, locale: $locale, preview: $preview) {
        items { ...CardFields }
      }
    }
    fragment LinkedCard on Entry { sys { id } ... on CaseStudy { ...CardFields } }
    ${CARD} ${CTA} ${METRIC} ${ASSET}`,
  CaseStudy: /* GraphQL */ `
    query CaseStudy($slug: String!, $locale: String!, $preview: Boolean!) {
      caseStudyCollection(where: { slug: $slug }, limit: 1, locale: $locale, preview: $preview) { items { ...CaseStudyFields } }
    }
    ${CASE_STUDY}`,
  CaseStudies: /* GraphQL */ `
    query CaseStudies($skip: Int!, $locale: String!, $preview: Boolean!) {
      caseStudyCollection(skip: $skip, limit: ${PAGE_SIZE}, order: [publishedDate_DESC], locale: $locale, preview: $preview) {
        total
        items { ...CaseStudyFields }
      }
    }
    ${CASE_STUDY}`,
} as const;

// ---- result types -----------------------------------------------------------------------------
// Each picks its field names from the generated model types: a renamed field fails typecheck here.

/** GraphQL returns every field as nullable; text comes back as plain strings. */
type Scalars<T, K extends keyof T> = { [P in K]-?: (NonNullable<T[P]> extends string ? string : NonNullable<T[P]>) | null };
type Links<T, K extends keyof T, R> = { [P in K]-?: R | null };
type Collections<T, K extends keyof T & string, R> = { [P in K as `${P}Collection`]-?: { total: number; items: (R | null)[] } | null };
type Sys = { sys: { id: string } };

type AssetResult = Sys & { url: string | null; width: number | null; height: number | null; title: string | null; description: string | null; contentType: string | null };
type CtaResult = Sys & Scalars<Model.CtaFields, "label" | "url" | "style">;
type MetricResult = Sys & Scalars<Model.MetricFields, "label" | "value" | "context">;
type FeatureItemResult = Sys & Scalars<Model.FeatureItemFields, "title" | "body" | "icon">;
type CardResult = Sys &
  Scalars<Model.CaseStudyFields, "slug" | "title" | "summary" | "role" | "publishedDate"> &
  Links<Model.CaseStudyFields, "heroImage", AssetResult>;
type RichTextResult<Links> = { json: RichTextDocument; links: Links };
type CaseStudyResult = CardResult &
  Scalars<Model.CaseStudyFields, "stack"> &
  Collections<Model.CaseStudyFields, "metrics", MetricResult> &
  Links<Model.CaseStudyFields, "body", RichTextResult<{ assets: { block: (AssetResult | null)[] } }>>;
type LinkedCardResult = Sys & Partial<CardResult>;

type RichTextLinks = {
  assets: { block: (AssetResult | null)[] };
  entries: { block: (LinkedCardResult | null)[]; hyperlink: (LinkedCardResult | null)[] };
};
/** One result type per Section content type, keyed by its GraphQL `__typename`. */
interface SectionResults {
  SectionHero: Scalars<Model.SectionHeroFields, "heading" | "subheading" | "layout"> &
    Links<Model.SectionHeroFields, "image", AssetResult> &
    Links<Model.SectionHeroFields, "cta", CtaResult>;
  SectionFeatureGrid: Scalars<Model.SectionFeatureGridFields, "heading" | "columns"> & Collections<Model.SectionFeatureGridFields, "items", FeatureItemResult>;
  SectionCaseStudyList: Scalars<Model.SectionCaseStudyListFields, "heading" | "limit"> & Collections<Model.SectionCaseStudyListFields, "caseStudies", CardResult>;
  SectionRichText: Links<Model.SectionRichTextFields, "body", RichTextResult<RichTextLinks>>;
  SectionMedia: Scalars<Model.SectionMediaFields, "alt" | "caption"> & Links<Model.SectionMediaFields, "image", AssetResult>;
  SectionMetrics: Scalars<Model.SectionMetricsFields, "heading"> & Collections<Model.SectionMetricsFields, "metrics", MetricResult>;
  SectionCta: Scalars<Model.SectionCtaFields, "tone"> & Links<Model.SectionCtaFields, "cta", CtaResult>;
}
/** A Section as it comes back: its own fields only when `__typename` is a known Section type. */
type SectionResult = Sys & { __typename: string };
const sectionAs = <T extends keyof SectionResults>(section: SectionResult, _typename: T) => section as SectionResult & SectionResults[T];

type PageResult = Sys &
  Scalars<Model.PageFields, "title"> &
  Links<Model.PageFields, "seo", Sys & Scalars<Model.SeoFields, "metaTitle" | "metaDescription" | "noIndex"> & Links<Model.SeoFields, "ogImage", AssetResult>> &
  Collections<Model.PageFields, "sections", SectionResult>;

interface QueryResults {
  PageSlugs: { pageCollection: { total: number; items: ((Sys & { slug: string | null }) | null)[] } };
  Page: { pageCollection: { items: (PageResult | null)[] }; latest: { items: (CardResult | null)[] } };
  CaseStudy: { caseStudyCollection: { items: (CaseStudyResult | null)[] } };
  CaseStudies: { caseStudyCollection: { total: number; items: (CaseStudyResult | null)[] } };
}

// ---- the source -------------------------------------------------------------------------------

export function createContentfulSource(config: ContentfulConfig): ContentSource {
  const url = `${config.endpoint}/content/v1/spaces/${config.spaceId}/environments/${config.environment}`;
  // generateMetadata and the page both ask for the same Page: one request per query and variables.
  const cache = new Map<string, Promise<unknown>>();

  function query<N extends keyof QueryResults>(name: N, variables: Record<string, unknown>): Promise<QueryResults[N]> {
    const vars = { ...variables, preview: config.preview };
    const key = `${name}:${JSON.stringify(vars)}`;
    if (!cache.has(key)) cache.set(key, post(name, vars));
    return cache.get(key) as Promise<QueryResults[N]>;
  }

  async function post(name: keyof QueryResults, variables: Record<string, unknown>) {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${config.accessToken}` },
      body: JSON.stringify({ query: QUERIES[name], variables, operationName: name }),
    });
    const body = (await response.json().catch(() => null)) as { data?: unknown; errors?: { message: string }[] } | null;
    if (!response.ok || body?.errors?.length || !body?.data) {
      const messages = body?.errors?.map((e) => e.message).join("; ") ?? "no JSON body";
      throw new Error(`Contentful GraphQL ${name} ${JSON.stringify(variables)} failed (HTTP ${response.status}): ${messages}`);
    }
    return body.data;
  }

  async function paged<T>(fetchPage: (skip: number) => Promise<{ total: number; items: (T | null)[] }>): Promise<T[]> {
    const items: T[] = [];
    for (let skip = 0, total = 1; skip < total; skip += PAGE_SIZE) {
      const page = await fetchPage(skip);
      total = page.total;
      items.push(...present(page.items));
    }
    return items;
  }

  const variables = (locale: Locale, extra: Record<string, unknown>) => ({ ...extra, locale: CONTENTFUL_LOCALE[locale] });

  return {
    async listPageSlugs() {
      const pages = await paged(async (skip) => (await query("PageSlugs", { skip })).pageCollection);
      return pages.map((page) => parser(page.sys.id, "page").text("slug", page.slug));
    },
    async getPage(slug, locale) {
      const data = await query("Page", variables(locale, { slug }));
      const page = data.pageCollection.items[0];
      if (!page) return null;
      const entry = parser(page.sys.id, "page");
      const seo = entry.link("seo", page.seo);
      const seoFields = parser(seo.sys.id, "seo");
      const latest = present(data.latest.items).map(mapCard);
      return {
        id: page.sys.id,
        slug,
        title: entry.text("title", page.title),
        seo: {
          metaTitle: seoFields.text("metaTitle", seo.metaTitle),
          metaDescription: seoFields.text("metaDescription", seo.metaDescription),
          ogImage: seo.ogImage && mapAsset(seo.ogImage),
          noIndex: seo.noIndex === true,
        },
        sections: entry.collection("sections", page.sectionsCollection, SECTIONS_LIMIT).map((s) => mapSection(s, latest)),
      };
    },
    async listCaseStudies(locale) {
      return (await paged(async (skip) => (await query("CaseStudies", variables(locale, { skip }))).caseStudyCollection)).map(mapCaseStudy);
    },
    async getCaseStudy(slug, locale) {
      const caseStudy = (await query("CaseStudy", variables(locale, { slug }))).caseStudyCollection.items[0];
      return caseStudy ? mapCaseStudy(caseStudy) : null;
    },
  };
}

// ---- mapping: parse at the boundary, naming the entry and field ------------------------------

const present = <T>(items: (T | null)[]): T[] => items.filter((item): item is T => item !== null);

function fail(id: string, contentType: string, field: string, problem: string): never {
  throw new Error(`Contentful entry ${id} (${contentType}): field "${field}" ${problem}`);
}

function parser(id: string, contentType: string) {
  const problem = (field: string, what: string) => fail(id, contentType, field, what);
  return {
    text: (field: string, value: string | null | undefined): string => (value === null || value === undefined || value === "" ? problem(field, "is required") : value),
    optionalText: (_field: string, value: string | null | undefined): string | null => (value === undefined || value === "" ? null : value),
    oneOf: <T extends string | number>(field: string, value: unknown, allowed: readonly T[], fallback: T): T =>
      value === null || value === undefined ? fallback : allowed.includes(value as T) ? (value as T) : problem(field, `must be one of ${allowed.join(", ")}`),
    link: <T>(field: string, value: T | null): T => value ?? problem(field, "is required"),
    collection: <T>(field: string, value: { total: number; items: (T | null)[] } | null, limit: number): T[] => {
      if (!value) return [];
      if (value.total > limit) problem(field, `links ${value.total} entries; the Contentful Source reads at most ${limit}`);
      return present(value.items);
    },
    richText: (field: string, value: RichTextResult<unknown> | null): RichTextDocument =>
      value?.json?.nodeType === BLOCKS.DOCUMENT ? value.json : problem(field, "is not a rich text document"),
  };
}

function mapAsset(asset: AssetResult): Asset {
  const { id } = asset.sys;
  if (!asset.url || !asset.width || !asset.height || !asset.contentType) throw new Error(`Contentful asset ${id} has no image file`);
  return {
    id,
    url: asset.url.startsWith("//") ? `https:${asset.url}` : asset.url,
    width: asset.width,
    height: asset.height,
    title: asset.title ?? "",
    description: asset.description ?? "",
    contentType: asset.contentType,
  };
}

const mapCta = (cta: CtaResult): Cta => {
  const f = parser(cta.sys.id, "cta");
  return { id: cta.sys.id, label: f.text("label", cta.label), url: f.text("url", cta.url), style: f.oneOf("style", cta.style, CTA_STYLES, "primary") };
};

const mapMetric = (metric: MetricResult): Metric => {
  const f = parser(metric.sys.id, "metric");
  return { id: metric.sys.id, label: f.text("label", metric.label), value: f.text("value", metric.value), context: f.optionalText("context", metric.context) };
};

function mapCard(card: CardResult): CaseStudyCard {
  const f = parser(card.sys.id, "caseStudy");
  return {
    id: card.sys.id,
    slug: f.text("slug", card.slug),
    title: f.text("title", card.title),
    summary: f.text("summary", card.summary),
    role: f.text("role", card.role),
    heroImage: mapAsset(f.link("heroImage", card.heroImage)),
    publishedDate: f.text("publishedDate", card.publishedDate).slice(0, 10),
  };
}

function mapCaseStudy(caseStudy: CaseStudyResult): CaseStudy {
  const f = parser(caseStudy.sys.id, "caseStudy");
  const body = f.link("body", caseStudy.body);
  return {
    ...mapCard(caseStudy),
    stack: present(caseStudy.stack ?? []),
    metrics: f.collection("metrics", caseStudy.metricsCollection, LIST_LIMIT).map(mapMetric),
    body: { document: f.richText("body", body), assets: assetsById(body.links.assets.block), caseStudies: {} },
  };
}

const assetsById = (assets: (AssetResult | null)[]) => Object.fromEntries(present(assets).map((a) => [a.sys.id, mapAsset(a)]));

/** `SectionHero` → `sectionHero`: Contentful's type name is the PascalCase content type id. */
const contentTypeOf = (typename: string) => typename.charAt(0).toLowerCase() + typename.slice(1);

function mapSection(section: SectionResult, latest: CaseStudyCard[]): Section {
  const id = section.sys.id;
  const type = contentTypeOf(section.__typename);
  const f = parser(id, type);
  switch (section.__typename) {
    case "SectionHero": {
      const s = sectionAs(section, "SectionHero");
      return {
        type: "sectionHero",
        id,
        heading: f.text("heading", s.heading),
        subheading: f.optionalText("subheading", s.subheading),
        image: s.image && mapAsset(s.image),
        cta: s.cta && mapCta(s.cta),
        layout: f.oneOf("layout", s.layout, ["centered", "split"] as const, "centered"),
      };
    }
    case "SectionFeatureGrid": {
      const s = sectionAs(section, "SectionFeatureGrid");
      return {
        type: "sectionFeatureGrid",
        id,
        heading: f.optionalText("heading", s.heading),
        items: f.collection("items", s.itemsCollection, LIST_LIMIT).map((item) => {
          const i = parser(item.sys.id, "featureItem");
          return { id: item.sys.id, title: i.text("title", item.title), body: i.text("body", item.body), icon: i.oneOf("icon", item.icon, FEATURE_ICONS, "blocks") };
        }),
        columns: f.oneOf("columns", s.columns, [2, 3, 4] as const, 3),
      };
    }
    case "SectionCaseStudyList": {
      const s = sectionAs(section, "SectionCaseStudyList");
      const picks = f.collection("caseStudies", s.caseStudiesCollection, LIST_LIMIT).map(mapCard);
      return { type: "sectionCaseStudyList", id, heading: f.optionalText("heading", s.heading), caseStudies: caseStudyListCards(picks, latest, s.limit ?? undefined) };
    }
    case "SectionRichText": {
      const s = sectionAs(section, "SectionRichText");
      return { type: "sectionRichText", id, body: richText(f.richText("body", s.body), s.body!.links) };
    }
    case "SectionMedia": {
      const s = sectionAs(section, "SectionMedia");
      return { type: "sectionMedia", id, image: mapAsset(f.link("image", s.image)), alt: f.text("alt", s.alt), caption: f.optionalText("caption", s.caption) };
    }
    case "SectionMetrics": {
      const s = sectionAs(section, "SectionMetrics");
      return { type: "sectionMetrics", id, heading: f.optionalText("heading", s.heading), metrics: f.collection("metrics", s.metricsCollection, LIST_LIMIT).map(mapMetric) };
    }
    case "SectionCta": {
      const s = sectionAs(section, "SectionCta");
      return { type: "sectionCta", id, cta: mapCta(f.link("cta", s.cta)), tone: f.oneOf("tone", s.tone, ["primary", "quiet"] as const, "primary") };
    }
    default:
      return { type: "unknown", id, contentType: type };
  }
}

function richText(document: RichTextDocument, links: RichTextLinks): RichText {
  const cards = present([...links.entries.block, ...links.entries.hyperlink]).filter((entry): entry is CardResult => entry.slug !== undefined);
  return { document, assets: assetsById(links.assets.block), caseStudies: Object.fromEntries(cards.map((card) => [card.sys.id, mapCard(card)])) };
}
