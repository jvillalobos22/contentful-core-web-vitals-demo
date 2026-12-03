import type { CaseStudy, CaseStudyCard, Locale } from "./types";

/** Contentful locale codes for each site Locale. `en-US` is the default (fallback) locale of a new space. */
export const CONTENTFUL_LOCALE = { en: "en-US", es: "es" } as const satisfies Record<Locale, string>;
export type ContentfulLocaleCode = (typeof CONTENTFUL_LOCALE)[Locale];

/** A field as Contentful returns it with `locale=*`: one value per locale code, default always present when set. */
export type LocalizedValue<T> = Partial<Record<ContentfulLocaleCode, T>>;

/** The field's value in `locale`, falling back to English when the Spanish value is missing or empty. */
export function localized<T>(field: LocalizedValue<T> | undefined, locale: Locale): T | undefined {
  if (!field) return undefined;
  const value = field[CONTENTFUL_LOCALE[locale]];
  if (value === undefined || value === null || value === "") return field[CONTENTFUL_LOCALE.en];
  return value;
}

export function newestFirst<T extends { publishedDate: string }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => b.publishedDate.localeCompare(a.publishedDate));
}

/** A sectionCaseStudyList's cards: the editor's picks in order, or the latest `limit` by publishedDate. */
export function caseStudyListCards(
  picks: readonly CaseStudyCard[],
  all: readonly CaseStudyCard[],
  limit: number | undefined,
): CaseStudyCard[] {
  if (picks.length > 0) return [...picks];
  return newestFirst(all).slice(0, limit ?? 3);
}

export function toCard({ id, slug, title, summary, role, heroImage, publishedDate }: CaseStudy): CaseStudyCard {
  return { id, slug, title, summary, role, heroImage, publishedDate };
}
