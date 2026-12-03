import { CtaLink } from "@/components/CtaLink";
import { Picture } from "@/components/Picture";
import type { BlockProps } from "./registry";
import { headingId } from "./heading-id";

export default function HeroBlock({ section, locale, isFirst }: BlockProps<"sectionHero">) {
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
