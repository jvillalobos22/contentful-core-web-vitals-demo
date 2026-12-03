import { CaseStudyCardLink } from "@/components/CaseStudyCardLink";
import type { BlockProps } from "./registry";
import { headingId } from "./heading-id";

export default function CaseStudyListBlock({ section, locale }: BlockProps<"sectionCaseStudyList">) {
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
