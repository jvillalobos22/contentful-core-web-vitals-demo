import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { fontVariables } from "@/app/fonts";
import { FieldVitals } from "@/components/FieldVitals";
import type { Locale } from "@/content/types";
import { NOINDEX } from "@/lib/metadata";
import { SITE_URL } from "@/lib/paths";
import { isPreview } from "@/lib/preview";
import "@/app/globals.css";

// Pages set their own robots (routeMetadata); this covers the rest of a Preview, such as 404.html.
export const rootMetadata: Metadata = { metadataBase: new URL(SITE_URL), ...(isPreview() && { robots: NOINDEX }) };
export const rootViewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fafaf8" },
    { media: "(prefers-color-scheme: dark)", color: "#0d0d0d" },
  ],
};

/** One root layout per Locale (route groups), so `<html lang>` is right in the static HTML. */
export function RootLayout({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <html lang={locale} className={fontVariables}>
      <body>
        {children}
        <FieldVitals />
      </body>
    </html>
  );
}
