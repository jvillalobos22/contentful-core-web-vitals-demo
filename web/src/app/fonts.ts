import localFont from "next/font/local";

// Same families as juanton-dev-portfolio, self-hosted from committed latin subsets (see src/fonts/README.md).
export const displayFont = localFont({
  src: "../fonts/space-grotesk-latin-wght-normal.woff2",
  weight: "300 700",
  display: "swap",
  variable: "--font-display",
});

export const bodyFont = localFont({
  src: "../fonts/source-serif-4-latin-wght-normal.woff2",
  weight: "200 900",
  display: "swap",
  variable: "--font-body",
  fallback: ["Georgia", "serif"],
  adjustFontFallback: "Times New Roman",
});

export const monoFont = localFont({
  src: "../fonts/jetbrains-mono-latin-wght-normal.woff2",
  weight: "100 800",
  display: "swap",
  variable: "--font-mono",
  preload: false,
  fallback: ["ui-monospace", "monospace"],
});

export const fontVariables = `${displayFont.variable} ${bodyFont.variable} ${monoFont.variable}`;
