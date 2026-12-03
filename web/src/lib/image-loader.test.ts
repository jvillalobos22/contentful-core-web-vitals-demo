import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import images from "../content/fixtures/images.json";
import { avifUrl, ogImageUrl } from "./image-loader";
import { FIXTURE_WIDTHS } from "./image-widths";

describe("image URLs", () => {
  it("asks Contentful's Images API for AVIF at the requested width", () => {
    const url = new URL(avifUrl("https://images.ctfassets.net/space/id/token/hero.png", 828));
    expect(url.hostname).toBe("images.ctfassets.net");
    expect(url.pathname).toBe("/space/id/token/hero.png");
    expect(Object.fromEntries(url.searchParams)).toEqual({ w: "828", q: "60", fm: "avif" });
  });

  it("accepts Contentful's protocol-relative URLs", () => {
    expect(avifUrl("//images.ctfassets.net/s/i/t/a.jpg", 640)).toBe("https://images.ctfassets.net/s/i/t/a.jpg?w=640&q=60&fm=avif");
  });

  it("picks the nearest pre-generated fixture width at or above the request", () => {
    expect(avifUrl("/fixtures/juan-headshot", 640)).toBe("/fixtures/juan-headshot-640.avif");
    expect(avifUrl("/fixtures/juan-headshot", 700)).toBe("/fixtures/juan-headshot-828.avif");
    expect(avifUrl("/fixtures/juan-headshot", 3840)).toBe("/fixtures/juan-headshot-1600.avif");
  });

  it("leaves other URLs alone", () => {
    expect(avifUrl("https://example.com/a.png", 640)).toBe("https://example.com/a.png");
  });

  it("serves social cards as WebP", () => {
    expect(ogImageUrl("/fixtures/juan-headshot")).toBe("/fixtures/juan-headshot-1280.webp");
    expect(ogImageUrl("https://images.ctfassets.net/s/i/t/a.jpg")).toContain("fm=webp");
  });

  it("has a file for every fixture image at every width and format", () => {
    const missing = Object.keys(images).flatMap((name) =>
      FIXTURE_WIDTHS.flatMap((width) =>
        (["avif", "webp"] as const)
          .map((format) => `${name}-${width}.${format}`)
          .filter((file) => !existsSync(fileURLToPath(new URL(`../../public/fixtures/${file}`, import.meta.url)))),
      ),
    );
    expect(missing).toEqual([]);
  });
});

// next/image also exports its client Image component, so importing the module (even getImageProps)
// ships 5.2 KB gzip on every Page with a client component (measurements/perf-before-after.md).
it("nothing in web/src imports next/image", () => {
  const src = fileURLToPath(new URL("..", import.meta.url));
  const importers = readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file) && !file.endsWith(".test.ts"))
    .filter((file) => /from\s+["']next\/image["']/.test(readFileSync(`${src}/${file}`, "utf8")));
  expect(importers).toEqual([]);
});
