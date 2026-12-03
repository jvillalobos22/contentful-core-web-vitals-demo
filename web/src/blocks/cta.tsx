import { CtaLink } from "@/components/CtaLink";
import type { BlockProps } from "./registry";

export default function CtaBlock({ section, locale }: BlockProps<"sectionCta">) {
  const primary = section.tone === "primary";
  return (
    <section aria-label={section.cta.label} className={primary ? "border-t-2 border-ink bg-ink text-paper" : ""}>
      <div className={`container-lab flex justify-center ${primary ? "py-20" : "py-12"}`}>
        <CtaLink cta={section.cta} locale={locale} />
      </div>
    </section>
  );
}
