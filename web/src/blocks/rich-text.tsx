import { RichTextBody } from "@/components/RichTextBody";
import { BLOCKS, type Block } from "@contentful/rich-text-types";
import type { BlockProps } from "./registry";

const firstHeading = (blocks: readonly Block[]): string | undefined => {
  const heading = blocks.find((node) => node.nodeType === BLOCKS.HEADING_2 || node.nodeType === BLOCKS.HEADING_1);
  return heading?.content.map((n) => ("value" in n ? n.value : "")).join("");
};

export default function RichTextBlock({ section, locale }: BlockProps<"sectionRichText">) {
  return (
    <section aria-label={firstHeading(section.body.document.content)} className="container-lab py-12 sm:py-16">
      <RichTextBody body={section.body} locale={locale} />
    </section>
  );
}
