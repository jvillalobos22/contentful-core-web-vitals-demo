import { describe, expect, it, vi } from "vitest";
import type { Seo } from "@/content/types";
import { routeMetadata } from "./metadata";
import { alternates, caseStudyPath, localizeHref, pagePath } from "./paths";

describe("paths", () => {
  it("serves the landing Page at /lab and other Pages beneath it, per Locale", () => {
    expect(pagePath("lab", "en")).toBe("/lab/");
    expect(pagePath("lab", "es")).toBe("/es/lab/");
    expect(pagePath("how-it-works", "es")).toBe("/es/lab/how-it-works/");
    expect(caseStudyPath("medi-cal-provider-portal", "en")).toBe("/lab/work/medi-cal-provider-portal/");
  });

  it("points site links at the reader's Locale and leaves other links alone", () => {
    expect(localizeHref("/lab/how-it-works", "es")).toBe("/es/lab/how-it-works/");
    expect(localizeHref("/lab", "en")).toBe("/lab/");
    expect(localizeHref("https://juanvillalobos.me/about", "es")).toBe("https://juanvillalobos.me/about");
  });
});

describe("routeMetadata", () => {
  const seo: Seo = { metaTitle: "Title", metaDescription: "Description", ogImage: null, noIndex: false };
  const paths = alternates((locale) => pagePath("how-it-works", locale));

  it("emits hreflang alternates for en, es and x-default", () => {
    expect(routeMetadata(seo, "es", paths).alternates).toEqual({
      canonical: "/es/lab/how-it-works/",
      languages: { en: "/lab/how-it-works/", es: "/es/lab/how-it-works/", "x-default": "/lab/how-it-works/" },
    });
  });

  it("respects noIndex", () => {
    expect(routeMetadata({ ...seo, noIndex: true }, "en", paths).robots).toEqual({ index: false, follow: false });
    expect(routeMetadata(seo, "en", paths).robots).toEqual({ index: true, follow: true });
  });

  it("marks every page noindex in a Preview build", () => {
    vi.stubEnv("NEXT_PUBLIC_PREVIEW", "1");
    try {
      expect(routeMetadata(seo, "en", paths).robots).toEqual({ index: false, follow: false });
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
