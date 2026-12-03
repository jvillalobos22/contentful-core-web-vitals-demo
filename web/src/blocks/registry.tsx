// The Block Registry: each Section content type maps to the server component that renders it.
// Adding a Section type means adding it to the Section union in content/types.ts and a row here;
// the mapped type makes a missing row a type error.
import type { ReactNode } from "react";
import type { KnownSection, Locale, Section, SectionType } from "@/content/types";
import { strings } from "@/lib/strings";
import { CaseStudyListBlock, CtaBlock, FeatureGridBlock, HeroBlock, MediaBlock, MetricsBlock, RichTextBlock } from "./sections";

export interface BlockProps<T extends SectionType> {
  section: Extract<KnownSection, { type: T }>;
  locale: Locale;
  /** The first Section on the page holds the LCP element, so its image loads with priority. */
  isFirst: boolean;
}

export const BLOCK_REGISTRY: { [T in SectionType]: (props: BlockProps<T>) => ReactNode } = {
  sectionHero: HeroBlock,
  sectionFeatureGrid: FeatureGridBlock,
  sectionCaseStudyList: CaseStudyListBlock,
  sectionRichText: RichTextBlock,
  sectionMedia: MediaBlock,
  sectionMetrics: MetricsBlock,
  sectionCta: CtaBlock,
};

const isPreview = () => process.env.NEXT_PUBLIC_PREVIEW === "1";

export function SectionBlock({ section, locale, isFirst }: { section: Section; locale: Locale; isFirst: boolean }) {
  if (section.type === "unknown") {
    if (!isPreview()) return null;
    return (
      <div role="alert" className="container-lab my-6 border-2 border-dashed border-accent p-4 font-mono text-sm text-accent">
        {strings(locale).unknownBlock(section.contentType, section.id)}
      </div>
    );
  }
  const Block = BLOCK_REGISTRY[section.type] as (props: BlockProps<SectionType>) => ReactNode;
  return <Block section={section} locale={locale} isFirst={isFirst} />;
}
