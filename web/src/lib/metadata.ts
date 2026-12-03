import type { Metadata } from "next";
import type { Locale, Seo } from "@/content/types";
import { ogImageUrl } from "./image-loader";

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
    robots: seo.noIndex ? { index: false, follow: false } : { index: true, follow: true },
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
