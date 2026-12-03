// Domain types every Content Source returns. Hand-written on purpose: they are the
// contract the Fixture Source and both Contentful Source variations must satisfy.
import type { Document } from "@contentful/rich-text-types";

export const LOCALES = ["en", "es"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

export interface Asset {
  id: string;
  /** Absolute (`https://images.ctfassets.net/...`) or a local fixture path (`/fixtures/<name>`). */
  url: string;
  width: number;
  height: number;
  title: string;
  description: string;
  contentType: string;
}

export interface Seo {
  metaTitle: string;
  metaDescription: string;
  ogImage: Asset | null;
  noIndex: boolean;
}

export const CTA_STYLES = ["primary", "secondary", "link"] as const;
export interface Cta {
  id: string;
  label: string;
  /** A site path (`/lab/...`) or an https URL. */
  url: string;
  style: (typeof CTA_STYLES)[number];
}

// The `in` list of featureItem.icon in contentful/model.json; model-agreement.test.ts keeps them equal.
export const FEATURE_ICONS = ["blocks", "code", "gauge", "globe", "image", "layout", "refresh", "zap"] as const;
export type FeatureIcon = (typeof FEATURE_ICONS)[number];
export interface FeatureItem {
  id: string;
  title: string;
  body: string;
  icon: FeatureIcon;
}

export interface Metric {
  id: string;
  label: string;
  value: string;
  context: string | null;
}

/** The `@contentful/rich-text-types` Document, unchanged from the CMS. */
export type RichTextDocument = Document;

/** A rich text field plus the entries and assets its embeds and links point at, keyed by sys.id. */
export interface RichText {
  document: RichTextDocument;
  assets: Record<string, Asset>;
  caseStudies: Record<string, CaseStudyCard>;
}

export interface CaseStudy {
  id: string;
  slug: string;
  title: string;
  summary: string;
  role: string;
  stack: string[];
  metrics: Metric[];
  heroImage: Asset;
  body: RichText;
  /** ISO date, `YYYY-MM-DD`. */
  publishedDate: string;
}

/** What a list or an embed needs to link to a Case Study. */
export type CaseStudyCard = Pick<CaseStudy, "id" | "slug" | "title" | "summary" | "role" | "heroImage" | "publishedDate">;

export interface SectionHero {
  type: "sectionHero";
  id: string;
  heading: string;
  subheading: string | null;
  image: Asset | null;
  cta: Cta | null;
  layout: "centered" | "split";
}

export interface SectionFeatureGrid {
  type: "sectionFeatureGrid";
  id: string;
  heading: string | null;
  items: FeatureItem[];
  columns: 2 | 3 | 4;
}

export interface SectionCaseStudyList {
  type: "sectionCaseStudyList";
  id: string;
  heading: string | null;
  /** Already resolved: the editor's picks, or the latest `limit` by publishedDate when none are picked. */
  caseStudies: CaseStudyCard[];
}

export interface SectionRichText {
  type: "sectionRichText";
  id: string;
  body: RichText;
}

export interface SectionMedia {
  type: "sectionMedia";
  id: string;
  image: Asset;
  alt: string;
  caption: string | null;
}

export interface SectionMetrics {
  type: "sectionMetrics";
  id: string;
  heading: string | null;
  metrics: Metric[];
  /** grid shows every Metric at once; tabs shows one at a time and is the one interactive block. */
  layout: "grid" | "tabs";
}

export interface SectionCta {
  type: "sectionCta";
  id: string;
  cta: Cta;
  tone: "primary" | "quiet";
}

/**
 * A Section whose content type this build does not know (an editor added a new block
 * type before the code shipped). The Block Registry renders it as nothing, or a warning in Preview.
 */
export interface SectionUnknown {
  type: "unknown";
  id: string;
  contentType: string;
}

export type KnownSection =
  | SectionHero
  | SectionFeatureGrid
  | SectionCaseStudyList
  | SectionRichText
  | SectionMedia
  | SectionMetrics
  | SectionCta;

export type Section = KnownSection | SectionUnknown;
export type SectionType = KnownSection["type"];

export const SECTION_TYPES = [
  "sectionHero",
  "sectionFeatureGrid",
  "sectionCaseStudyList",
  "sectionRichText",
  "sectionMedia",
  "sectionMetrics",
  "sectionCta",
] as const satisfies readonly SectionType[];

export interface Page {
  id: string;
  slug: string;
  title: string;
  seo: Seo;
  /** Render order. */
  sections: Section[];
}

/** The slug of the landing Page, served at `/lab`. */
export const LANDING_SLUG = "lab";

/**
 * How the site reads content at build time. Every method is called during `next build` only.
 * Text fields missing in `es` come back in English; a missing slug returns null.
 */
export interface ContentSource {
  /** Every Page slug, the landing Page's `lab` included. Slugs are shared across Locales. */
  listPageSlugs(): Promise<string[]>;
  getPage(slug: string, locale: Locale): Promise<Page | null>;
  /** Every Case Study, newest publishedDate first. */
  listCaseStudies(locale: Locale): Promise<CaseStudy[]>;
  getCaseStudy(slug: string, locale: Locale): Promise<CaseStudy | null>;
}
