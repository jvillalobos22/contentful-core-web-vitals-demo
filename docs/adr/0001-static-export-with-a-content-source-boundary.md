# The site is a static export that reads content only through a Content Source

`web/` is a Next.js 15.5 App Router app built with `output: "export"` into `web/dist` and served as static files from S3 behind CloudFront. Content is read once, at build time, through the `ContentSource` interface in `web/src/content/types.ts` (`listPageSlugs`, `getPage`, `listCaseStudies`, `getCaseStudy`), which returns hand-written domain types: a Page with an ordered list of Sections typed as a discriminated union on `type`, Case Studies, Shared Blocks, Assets and rich text as the `@contentful/rich-text-types` Document plus its resolved embeds. `getContentSource()` returns the Fixture Source unless `CONTENTFUL_SPACE_ID` and `CONTENTFUL_DELIVERY_TOKEN` are set. Nothing outside `web/src/content/` knows Contentful's response shapes, so the two planned Contentful Source variations (GraphQL, and REST through contentful.js) can be built and measured against the same renderers, and the one that loses can be deleted without touching a block.

The contract is executable: `web/src/content/contract.testkit.ts` is a Vitest suite any source runs (every Page in both Locales, typed Sections in CMS order, Spanish falling back to English, latest-N Case Studies when none are picked, resolved embeds). The fixtures in `web/src/content/fixtures/space.ts` are stored as Delivery API entries (`locale=*` shape), so the contentful seed script can push them to a real space and a Contentful Source must then pass the same suite.

Rendering is server-only: a Block Registry maps each Section content type to a server component, unknown types render nothing (a warning when `NEXT_PUBLIC_PREVIEW=1`), and images are plain `<img>` tags with a srcset built from our own image URLs (`Picture`), so a page loads only the Next.js runtime. (Amended 2026-12-02: this first used `next/image`'s `getImageProps`; importing `next/image` put its client `Image` component, 5.2 KB gzip, on any Page with a client component. See `docs/decisions.md`.) One root layout per Locale (route groups `(en)` and `(es)`) puts the right `lang` on `<html>` in the static HTML.

## Considered options

- *Server rendering on AWS (Amplify Hosting or OpenNext on Lambda).* Gives Draft Mode and on-demand revalidation, but adds a runtime, cost and cold starts to a site whose content changes only when an editor publishes. The plan's publish path (webhook, Rebuild) covers updates without it.
- *Generated types from the content model as the domain types.* The plan keeps codegen so a renamed field fails the build, but generated types mirror one API's shape (GraphQL and REST differ in how links, locales and rich text embeds come back). Hand-written domain types are the seam both variations map into; codegen types stay inside each source.
- *Render straight from Contentful responses in components.* The least code, but every block would depend on one API's shape, and the Fixture Source would have to fake that API.
- *`next/image` component with `unoptimized: true`, as the portfolio does.* No srcset at the rendered width, and the component is a client component. A srcset built in `Picture` keeps the rendered-width images with no client JavaScript.

## Consequences

- `next build` needs the content at build time; a broken entry fails the build at the Content Source boundary (the Fixture Source names the entry and field) instead of shipping a broken page.
- No Draft Mode or API routes: Preview is a separate static build with `NEXT_PUBLIC_PREVIEW=1` reading the Preview API.
- `trailingSlash: true`: routes are written as `<route>/index.html`, which S3, CloudFront and the e2e static server resolve the same way. Links and canonical URLs end in `/`.
- A new Section type is a change in three places in one PR: the union in `types.ts`, the mapping in each Content Source, and a row in `BLOCK_REGISTRY` (a missing row is a type error).
- Field data (RUM) needs a client script; it is not part of this decision and would add first-load JS, measured with `scripts/measure.sh`.
