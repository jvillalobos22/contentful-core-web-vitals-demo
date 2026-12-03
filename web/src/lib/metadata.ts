import type { Metadata } from "next";
import type { Locale, Seo } from "@/content/types";
import { ogImageUrl } from "./image-loader";
import { isPreview } from "./preview";

/** Search engines skip the page and its links: every Preview page, and a Page whose SEO says noIndex. */
export const NOINDEX = { index: false, follow: false } as const;

const OG_LOCALE = { en: "en_US", es: "es_MX" } as const satisfies Record<Locale, string>;

/** SEO metadata for one route: title, description, canonical, hreflang (en, es, x-default), robots and Open Graph. */
export function routeMetadata(seo: Seo, locale: Locale, paths: Record<Locale, string>): Metadata {
  return {
    title: seo.metaTitle,
    description: seo.metaDescription,
    alternates: {
      canonical: paths[locale],
      languages: { en: paths.en, es: paths.es, "x-default": paths.en },
    },
    robots: seo.noIndex || isPreview() ? NOINDEX : { index: true, follow: true },
    openGraph: {
      type: "website",
      title: seo.metaTitle,
      description: seo.metaDescription,
      url: paths[locale],
      locale: OG_LOCALE[locale],
      images: seo.ogImage ? [{ url: ogImageUrl(seo.ogImage.url), alt: seo.ogImage.description }] : undefined,
    },
  };
}
