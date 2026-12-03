import type { CaseStudyCard, Locale } from "@/content/types";
import { caseStudyPath } from "@/lib/paths";
import { strings } from "@/lib/strings";
import { Picture } from "./Picture";

/** A Case Study as a card: in a sectionCaseStudyList and embedded in rich text. */
export function CaseStudyCardLink({ caseStudy, locale, headingLevel = 3 }: { caseStudy: CaseStudyCard; locale: Locale; headingLevel?: 2 | 3 }) {
  const Heading = `h${headingLevel}` as const;
  return (
    <article className="group relative flex h-full flex-col border-2 border-ink bg-paper transition hover:-translate-x-1 hover:-translate-y-1 hover:shadow-brutal-lg">
      <Picture asset={caseStudy.heroImage} alt="" sizes="(min-width: 1024px) 560px, 100vw" className="aspect-[16/9] w-full border-b-2 border-ink object-cover object-top" />
      <div className="flex flex-1 flex-col p-6">
        <p className="label">{caseStudy.role}</p>
        <Heading className="mt-3 text-2xl">
          <a href={caseStudyPath(caseStudy.slug, locale)} className="after:absolute after:inset-0">
            {caseStudy.title}
          </a>
        </Heading>
        <p className="mt-3 flex-1 text-base">{caseStudy.summary}</p>
        <p aria-hidden="true" className="mt-5 font-display text-sm font-semibold uppercase tracking-wider text-accent">
          {strings(locale).readCaseStudy} →
        </p>
      </div>
    </article>
  );
}
