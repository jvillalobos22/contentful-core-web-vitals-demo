// One server component per Section content type. Only a Metrics Section with layout "tabs"
// ships JavaScript to the browser, through the MetricTabs client component.
import { CaseStudyCardLink } from "@/components/CaseStudyCardLink";
import { CtaLink } from "@/components/CtaLink";
import { FeatureIcon } from "@/components/FeatureIcon";
import { MetricList } from "@/components/MetricList";
import { MetricTabs } from "@/components/MetricTabs";
import { Picture } from "@/components/Picture";
import { RichTextBody } from "@/components/RichTextBody";
import { BLOCKS, type Block } from "@contentful/rich-text-types";
import type { BlockProps } from "./registry";

const headingId = (sectionId: string) => `${sectionId}-heading`;

export function HeroBlock({ section, locale, isFirst }: BlockProps<"sectionHero">) {
  const split = section.layout === "split" && section.image;
  return (
    <section aria-labelledby={headingId(section.id)} className="border-b-2 border-ink">
      <div className={`container-lab grid items-center gap-10 py-14 sm:py-20 ${split ? "lg:grid-cols-[1.25fr_1fr]" : "text-center"}`}>
        <div className={split ? "" : "mx-auto max-w-3xl"}>
          <h1 id={headingId(section.id)} className="text-[2.6rem] sm:text-6xl lg:text-7xl">
            {section.heading}
          </h1>
          {section.subheading && <p className="mt-6 max-w-[56ch] text-xl text-graphite">{section.subheading}</p>}
          {section.cta && (
            <div className="mt-8">
              <CtaLink cta={section.cta} locale={locale} />
            </div>
          )}
        </div>
        {section.image && (
          <Picture
            asset={section.image}
            sizes={split ? "(min-width: 1024px) 460px, calc(100vw - 40px)" : "(min-width: 1200px) 1140px, 100vw"}
            priority={isFirst}
            className="frame h-auto w-full"
          />
        )}
      </div>
    </section>
  );
}

const COLUMNS = { 2: "sm:grid-cols-2", 3: "sm:grid-cols-2 lg:grid-cols-3", 4: "sm:grid-cols-2 lg:grid-cols-4" } as const;

export function FeatureGridBlock({ section }: BlockProps<"sectionFeatureGrid">) {
  return (
    <section aria-labelledby={section.heading ? headingId(section.id) : undefined} className="container-lab py-16 sm:py-24">
      {section.heading && (
        <h2 id={headingId(section.id)} className="text-4xl sm:text-5xl">
          {section.heading}
        </h2>
      )}
      <ul className={`mt-10 grid gap-6 ${COLUMNS[section.columns]}`}>
        {section.items.map((item) => (
          <li key={item.id} className="border-2 border-ink p-6">
            <span className="inline-flex h-11 w-11 items-center justify-center bg-accent text-on-accent">
              <FeatureIcon name={item.icon} />
            </span>
            <h3 className="mt-5 text-2xl">{item.title}</h3>
            <p className="mt-2 text-base">{item.body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function CaseStudyListBlock({ section, locale }: BlockProps<"sectionCaseStudyList">) {
  if (section.caseStudies.length === 0) return null;
  return (
    <section aria-labelledby={headingId(section.id)} className="border-y-2 border-ink bg-stone/60">
      <div className="container-lab py-16 sm:py-24">
        <h2 id={headingId(section.id)} className="text-4xl sm:text-5xl">
          {section.heading}
        </h2>
        <ul className="mt-10 grid gap-8 lg:grid-cols-2">
          {section.caseStudies.map((caseStudy) => (
            <li key={caseStudy.id}>
              <CaseStudyCardLink caseStudy={caseStudy} locale={locale} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const firstHeading = (blocks: readonly Block[]): string | undefined => {
  const heading = blocks.find((node) => node.nodeType === BLOCKS.HEADING_2 || node.nodeType === BLOCKS.HEADING_1);
  return heading?.content.map((n) => ("value" in n ? n.value : "")).join("");
};

export function RichTextBlock({ section, locale }: BlockProps<"sectionRichText">) {
  return (
    <section aria-label={firstHeading(section.body.document.content)} className="container-lab py-12 sm:py-16">
      <RichTextBody body={section.body} locale={locale} />
    </section>
  );
}

export function MediaBlock({ section }: BlockProps<"sectionMedia">) {
  return (
    <figure className="container-lab py-12 sm:py-16">
      <Picture asset={section.image} alt={section.alt} sizes="(min-width: 1200px) 1140px, calc(100vw - 40px)" className="frame mx-auto h-auto w-full max-w-4xl bg-white" />
      {section.caption && <figcaption className="label mx-auto mt-5 max-w-4xl normal-case tracking-normal">{section.caption}</figcaption>}
    </figure>
  );
}

export function MetricsBlock({ section }: BlockProps<"sectionMetrics">) {
  return (
    <section aria-labelledby={section.heading ? headingId(section.id) : undefined} className="container-lab py-12 sm:py-16">
      {section.heading && (
        <h2 id={headingId(section.id)} className="mb-10 text-4xl sm:text-5xl">
          {section.heading}
        </h2>
      )}
      {section.layout === "tabs" ? (
        <MetricTabs metrics={section.metrics} sectionId={section.id} labelledBy={section.heading ? headingId(section.id) : undefined} />
      ) : (
        <MetricList metrics={section.metrics} />
      )}
    </section>
  );
}

export function CtaBlock({ section, locale }: BlockProps<"sectionCta">) {
  const primary = section.tone === "primary";
  return (
    <section aria-label={section.cta.label} className={primary ? "border-t-2 border-ink bg-ink text-paper" : ""}>
      <div className={`container-lab flex justify-center ${primary ? "py-20" : "py-12"}`}>
        <CtaLink cta={section.cta} locale={locale} />
      </div>
    </section>
  );
}
