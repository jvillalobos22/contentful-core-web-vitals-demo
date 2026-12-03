import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import images from "../content/fixtures/images.json";
import imageLoader, { ogImageUrl } from "./image-loader";
import { FIXTURE_WIDTHS } from "./image-widths";

describe("imageLoader", () => {
  it("asks Contentful's Images API for AVIF at the requested width", () => {
    const url = new URL(imageLoader({ src: "https://images.ctfassets.net/space/id/token/hero.png", width: 828, quality: 70 }));
    expect(url.hostname).toBe("images.ctfassets.net");
    expect(url.pathname).toBe("/space/id/token/hero.png");
    expect(Object.fromEntries(url.searchParams)).toEqual({ w: "828", q: "70", fm: "avif" });
  });

  it("accepts Contentful's protocol-relative URLs and defaults the quality", () => {
    expect(imageLoader({ src: "//images.ctfassets.net/s/i/t/a.jpg", width: 640 })).toBe("https://images.ctfassets.net/s/i/t/a.jpg?w=640&q=60&fm=avif");
  });

  it("picks the nearest pre-generated fixture width at or above the request", () => {
    expect(imageLoader({ src: "/fixtures/juan-headshot", width: 640 })).toBe("/fixtures/juan-headshot-640.avif");
    expect(imageLoader({ src: "/fixtures/juan-headshot", width: 700 })).toBe("/fixtures/juan-headshot-828.avif");
    expect(imageLoader({ src: "/fixtures/juan-headshot", width: 3840 })).toBe("/fixtures/juan-headshot-1600.avif");
  });

  it("leaves other URLs alone", () => {
    expect(imageLoader({ src: "https://example.com/a.png", width: 640 })).toBe("https://example.com/a.png");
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
