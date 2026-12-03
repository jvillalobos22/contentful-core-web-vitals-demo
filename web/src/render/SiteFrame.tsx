import type { ReactNode } from "react";
import type { Locale } from "@/content/types";
import { pagePath } from "@/lib/paths";
import { strings } from "@/lib/strings";

interface SiteFrameProps {
  locale: Locale;
  /** This route in the other Locale, for the language switch. */
  otherLocalePath: string;
  children: ReactNode;
}

export function SiteFrame({ locale, otherLocalePath, children }: SiteFrameProps) {
  const s = strings(locale);
  const other: Locale = locale === "en" ? "es" : "en";
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-10 focus:bg-paper focus:p-2">
        {s.skipToContent}
      </a>
      <header className="border-b-2 border-ink">
        <div className="container-lab flex flex-wrap items-center justify-between gap-x-4 gap-y-3 py-4">
          <a href="https://juanvillalobos.me/" className="whitespace-nowrap font-display text-lg font-bold tracking-tight">
            {s.home}
            <span className="ml-1 inline-block h-2 w-2 bg-accent" aria-hidden="true" />
          </a>
          <nav aria-label={s.nav} className="flex items-center gap-4 whitespace-nowrap font-mono text-xs uppercase tracking-[0.12em]">
            <a href={pagePath("lab", locale)}>{s.lab}</a>
            <a href={pagePath("how-it-works", locale)}>{s.howItWorks}</a>
            <a href={otherLocalePath} hrefLang={other} lang={other} className="border-2 border-ink px-2 py-1">
              {s.otherLocale}
            </a>
          </nav>
        </div>
      </header>
      <main id="main">{children}</main>
      <footer className="border-t-2 border-ink">
        <div className="container-lab py-8">
          <p className="label normal-case tracking-normal">{s.footer}</p>
        </div>
      </footer>
    </>
  );
}
