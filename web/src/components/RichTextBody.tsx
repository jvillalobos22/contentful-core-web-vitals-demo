import { documentToReactComponents, type Options } from "@contentful/rich-text-react-renderer";
import { BLOCKS, INLINES, type Block, type Inline } from "@contentful/rich-text-types";
import type { ReactNode } from "react";
import type { Locale, RichText } from "@/content/types";
import { caseStudyPath, localizeHref } from "@/lib/paths";
import { CaseStudyCardLink } from "./CaseStudyCardLink";
import { Picture } from "./Picture";

const targetId = (node: Block | Inline) => (node.data.target as { sys: { id: string } } | undefined)?.sys.id ?? "";

/** Renders a rich text field with its embedded assets and Case Studies. Embeds that did not resolve render nothing. */
export function RichTextBody({ body, locale, className = "rich-text" }: { body: RichText; locale: Locale; className?: string }) {
  const options: Options = {
    renderNode: {
      [BLOCKS.EMBEDDED_ASSET]: (node) => {
        const asset = body.assets[targetId(node)];
        if (!asset) return null;
        return (
          <figure className="my-10">
            <Picture asset={asset} sizes="(min-width: 800px) 760px, 100vw" className="frame h-auto w-full" />
            {asset.title && <figcaption className="label mt-4">{asset.title}</figcaption>}
          </figure>
        );
      },
      [BLOCKS.EMBEDDED_ENTRY]: (node) => {
        const caseStudy = body.caseStudies[targetId(node)];
        return caseStudy ? (
          <div className="my-10 max-w-xl">
            <CaseStudyCardLink caseStudy={caseStudy} locale={locale} />
          </div>
        ) : null;
      },
      [INLINES.ENTRY_HYPERLINK]: (node, children: ReactNode) => {
        const caseStudy = body.caseStudies[targetId(node)];
        return caseStudy ? <a href={caseStudyPath(caseStudy.slug, locale)}>{children}</a> : children;
      },
      [INLINES.HYPERLINK]: (node, children: ReactNode) => <a href={localizeHref(String(node.data.uri), locale)}>{children}</a>,
    },
  };
  return <div className={className}>{documentToReactComponents(body.document, options)}</div>;
}
