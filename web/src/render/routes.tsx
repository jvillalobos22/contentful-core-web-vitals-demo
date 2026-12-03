// Everything a route file needs, per Locale, so the files under src/app stay three lines long.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SectionBlock } from "@/blocks/registry";
import { CaseStudyView } from "./CaseStudyView";
import { SiteFrame } from "./SiteFrame";
import { getContentSource, LANDING_SLUG, type Locale } from "@/content";
import { routeMetadata } from "@/lib/metadata";
import { alternates, caseStudyPath, pagePath } from "@/lib/paths";

type SlugParams = { params: Promise<{ slug: string }> };

async function loadPage(slug: string, locale: Locale) {
  return (await getContentSource().getPage(slug, locale)) ?? notFound();
}

async function pageMetadata(slug: string, locale: Locale): Promise<Metadata> {
  const page = await loadPage(slug, locale);
  return routeMetadata(page.seo, locale, alternates((l) => pagePath(slug, l)));
}

async function PageView({ slug, locale }: { slug: string; locale: Locale }) {
  const page = await loadPage(slug, locale);
  const startsWithHero = page.sections[0]?.type === "sectionHero";
  return (
    <SiteFrame locale={locale} otherLocalePath={pagePath(slug, locale === "en" ? "es" : "en")}>
      {!startsWithHero && (
        <div className="container-lab border-b-2 border-ink pb-10 pt-14 sm:pt-20">
          <h1 className="text-[2.6rem] sm:text-6xl">{page.title}</h1>
        </div>
      )}
      {page.sections.map((section, index) => (
        <SectionBlock key={section.id} section={section} locale={locale} isFirst={index === 0} />
      ))}
    </SiteFrame>
  );
}

/** `/lab` and `/es/lab`. */
export function landingRoute(locale: Locale) {
  return {
    generateMetadata: () => pageMetadata(LANDING_SLUG, locale),
    Page: () => <PageView slug={LANDING_SLUG} locale={locale} />,
  };
}

/** `/lab/[slug]` and `/es/lab/[slug]`: every Page except the landing Page. */
export function pageRoute(locale: Locale) {
  return {
    generateStaticParams: async () =>
      (await getContentSource().listPageSlugs()).filter((slug) => slug !== LANDING_SLUG).map((slug) => ({ slug })),
    generateMetadata: async ({ params }: SlugParams) => pageMetadata((await params).slug, locale),
    Page: async ({ params }: SlugParams) => <PageView slug={(await params).slug} locale={locale} />,
  };
}

/** `/lab/work/[slug]` and `/es/lab/work/[slug]`. */
export function caseStudyRoute(locale: Locale) {
  const load = async (slug: string) => (await getContentSource().getCaseStudy(slug, locale)) ?? notFound();
  return {
    generateStaticParams: async () => (await getContentSource().listCaseStudies(locale)).map(({ slug }) => ({ slug })),
    generateMetadata: async ({ params }: SlugParams): Promise<Metadata> => {
      const { slug } = await params;
      const caseStudy = await load(slug);
      return routeMetadata(
        { metaTitle: `${caseStudy.title} | Juan Villalobos`, metaDescription: caseStudy.summary, ogImage: caseStudy.heroImage, noIndex: false },
        locale,
        alternates((l) => caseStudyPath(slug, l)),
      );
    },
    Page: async ({ params }: SlugParams) => {
      const { slug } = await params;
      return (
        <SiteFrame locale={locale} otherLocalePath={caseStudyPath(slug, locale === "en" ? "es" : "en")}>
          <CaseStudyView caseStudy={await load(slug)} locale={locale} />
        </SiteFrame>
      );
    },
  };
}
