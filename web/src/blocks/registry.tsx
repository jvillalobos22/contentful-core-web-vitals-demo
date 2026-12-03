// The Block Registry: each Section content type maps to the module of the server component that
// renders it, loaded only when a Page has that Section. A block that needs interaction loads its
// client component as an island (see metrics.tsx). Adding a Section type means adding it to the
// Section union in content/types.ts, a module here and a row; the mapped type makes a missing row
// a type error.
import type { ReactNode } from "react";
import type { KnownSection, Locale, Section, SectionType } from "@/content/types";
import { strings } from "@/lib/strings";

export interface BlockProps<T extends SectionType> {
  section: Extract<KnownSection, { type: T }>;
  locale: Locale;
  /** The first Section on the page holds the LCP element, so its image loads with priority. */
  isFirst: boolean;
}

type BlockModule<T extends SectionType> = { default: (props: BlockProps<T>) => ReactNode };

export const BLOCK_REGISTRY: { [T in SectionType]: () => Promise<BlockModule<T>> } = {
  sectionHero: () => import("./hero"),
  sectionFeatureGrid: () => import("./feature-grid"),
  sectionCaseStudyList: () => import("./case-study-list"),
  sectionRichText: () => import("./rich-text"),
  sectionMedia: () => import("./media"),
  sectionMetrics: () => import("./metrics"),
  sectionCta: () => import("./cta"),
};

const isPreview = () => process.env.NEXT_PUBLIC_PREVIEW === "1";

export async function SectionBlock({ section, locale, isFirst }: { section: Section; locale: Locale; isFirst: boolean }) {
  if (section.type === "unknown") {
    if (!isPreview()) return null;
    return (
      <div role="alert" className="container-lab my-6 border-2 border-dashed border-accent p-4 font-mono text-sm text-accent">
        {strings(locale).unknownBlock(section.contentType, section.id)}
      </div>
    );
  }
  const { default: Block } = (await BLOCK_REGISTRY[section.type]()) as BlockModule<SectionType>;
  return <Block section={section} locale={locale} isFirst={isFirst} />;
}
