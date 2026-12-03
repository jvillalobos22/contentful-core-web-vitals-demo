import type { Cta, Locale } from "@/content/types";
import { localizeHref } from "@/lib/paths";

const STYLE_CLASS: Record<Cta["style"], string> = {
  primary: "btn btn-primary",
  secondary: "btn",
  link: "btn btn-link",
};

export function CtaLink({ cta, locale }: { cta: Cta; locale: Locale }) {
  return (
    <a href={localizeHref(cta.url, locale)} className={STYLE_CLASS[cta.style]}>
      {cta.label}
      <span aria-hidden="true">→</span>
    </a>
  );
}
