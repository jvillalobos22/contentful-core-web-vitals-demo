import { MetricList } from "@/components/MetricList";
import { Picture } from "@/components/Picture";
import { RichTextBody } from "@/components/RichTextBody";
import type { CaseStudy, Locale } from "@/content/types";
import { pagePath } from "@/lib/paths";
import { strings } from "@/lib/strings";

export function CaseStudyView({ caseStudy, locale }: { caseStudy: CaseStudy; locale: Locale }) {
  const s = strings(locale);
  return (
    <article>
      <header className="border-b-2 border-ink">
        <div className="container-lab py-14 sm:py-20">
          <p className="label">
            <a href={pagePath("lab", locale)}>{s.lab}</a> / {s.caseStudy}
          </p>
          <h1 className="mt-4 max-w-4xl text-[2.6rem] sm:text-6xl lg:text-7xl">{caseStudy.title}</h1>
          <p className="mt-6 max-w-[60ch] text-xl text-graphite">{caseStudy.summary}</p>
          <dl className="mt-8 space-y-5">
            <div>
              <dt className="label">{s.role}</dt>
              <dd className="mt-1 font-display text-lg">{caseStudy.role}</dd>
            </div>
            <div>
              <dt className="label">{s.stack}</dt>
              <dd className="mt-2">
                <ul className="flex flex-wrap gap-2">
                  {caseStudy.stack.map((tech) => (
                    <li key={tech} className="border border-ink px-2 py-0.5 font-mono text-xs uppercase tracking-wider">
                      {tech}
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
          </dl>
          <Picture asset={caseStudy.heroImage} sizes="(min-width: 1200px) 1140px, calc(100vw - 40px)" priority className="frame mt-12 h-auto w-full" />
        </div>
      </header>
      <section aria-labelledby="results-heading" className="container-lab py-16">
        <h2 id="results-heading" className="mb-8 text-4xl">
          {s.results}
        </h2>
        <MetricList metrics={caseStudy.metrics} />
      </section>
      <div className="container-lab pb-20">
        <RichTextBody body={caseStudy.body} locale={locale} />
        <p className="mt-16">
          <a href={pagePath("lab", locale)} className="btn">
            <span aria-hidden="true">←</span> {s.backToLab}
          </a>
        </p>
      </div>
    </article>
  );
}
