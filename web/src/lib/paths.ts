import { LANDING_SLUG, LOCALES, type Locale } from "@/content/types";

export const SITE_URL = "https://juanvillalobos.me";

const prefix = (locale: Locale) => (locale === "es" ? "/es" : "");

/** `/lab/`, `/lab/how-it-works/`, `/es/lab/`, ... (trailing slash: see next.config.ts). */
export function pagePath(slug: string, locale: Locale): string {
  return `${prefix(locale)}/lab/${slug === LANDING_SLUG ? "" : `${slug}/`}`;
}

export function caseStudyPath(slug: string, locale: Locale): string {
  return `${prefix(locale)}/lab/work/${slug}/`;
}

/** The same route in every Locale, for hreflang links and the language switch. */
export function alternates(path: (locale: Locale) => string): Record<Locale, string> {
  return Object.fromEntries(LOCALES.map((locale) => [locale, path(locale)])) as Record<Locale, string>;
}

/** A Cta or rich text link as stored in the CMS (`/lab/...` or https) pointed at the reader's Locale. */
export function localizeHref(url: string, locale: Locale): string {
  if (!url.startsWith("/lab")) return url;
  const path = `${prefix(locale)}${url}`;
  return path.endsWith("/") || path.includes("#") || path.includes("?") ? path : `${path}/`;
}
