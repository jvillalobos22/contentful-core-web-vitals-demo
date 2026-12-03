// Converts a few portfolio images into the Fixture Source's assets:
// web/public/fixtures/<name>-<width>.<avif|webp> plus a dimensions manifest.
// Rerun with: npm run fixtures:images -w web [-- /path/to/juanton-dev-portfolio]
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const WEB = resolve(fileURLToPath(import.meta.url), "../..");
const PORTFOLIO = resolve(process.argv[2] ?? join(WEB, "../../juanton-dev-portfolio"));
const OUT = join(WEB, "public/fixtures");
const MANIFEST = join(WEB, "src/content/fixtures/images.json");

// Keep in sync with FIXTURE_WIDTHS in src/lib/image-widths.ts (image-loader.test.ts checks every file exists).
const WIDTHS = [384, 640, 828, 1080, 1280, 1600];

const SOURCES = [
  { name: "juan-headshot", file: "public/images/headshot-3.jpg" },
  { name: "medi-cal-public-website", file: "public/images/projects/medi-cal-public-website.png" },
  {
    name: "medi-cal-public-website-hero",
    file: "public/images/projects/medi-cal-public-website.png",
    crop: { left: 0, top: 176, width: 1752, height: 712 },
  },
  { name: "medi-cal-provider-portal", file: "public/images/projects/medi-cal-provider-portal.png" },
  {
    name: "medi-cal-provider-portal-table",
    file: "public/images/projects/medi-cal-provider-portal.png",
    crop: { left: 452, top: 310, width: 1086, height: 330 },
  },
  { name: "portfolio-architecture", file: "public/images/juanton-dev-portfolio-architecture.png" },
];

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

const manifest = {};
for (const source of SOURCES) {
  const base = () => {
    const image = sharp(join(PORTFOLIO, source.file)).flatten({ background: "#ffffff" });
    return source.crop ? image.extract(source.crop) : image;
  };
  const { width: originalWidth, height: originalHeight } = await base().toBuffer({ resolveWithObject: true }).then((r) => r.info);
  const largest = Math.min(originalWidth, WIDTHS.at(-1));
  manifest[source.name] = {
    width: largest,
    height: Math.round((originalHeight * largest) / originalWidth),
  };
  // Every name in WIDTHS exists; widths past the original reuse the original size.
  for (const width of WIDTHS) {
    const resized = () => base().resize({ width: Math.min(width, originalWidth), withoutEnlargement: true });
    await resized().avif({ quality: 50, effort: 6 }).toFile(join(OUT, `${source.name}-${width}.avif`));
    await resized().webp({ quality: 72 }).toFile(join(OUT, `${source.name}-${width}.webp`));
  }
  console.log(`${source.name}: ${largest}x${manifest[source.name].height}`);
}

await writeFile(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
