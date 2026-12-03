# Glossary

- **Page**: a Contentful `page` entry: title, slug, SEO, and an ordered list of Sections. Rendered at `/lab/<slug>/`; the **landing Page** has slug `lab` and is served at `/lab/`. _Avoid_: screen, view.
- **Section**: one block of a Page (`sectionHero`, `sectionFeatureGrid`, `sectionCaseStudyList`, `sectionRichText`, `sectionMedia`, `sectionMetrics`, `sectionCta`). Order in the Page's `sections` field is render order. _Avoid_: module, widget, component (in prose about content).
- **Block Registry**: the map from a Section's content type to the React component that renders it. An unknown type renders nothing in production and a visible warning in Preview.
- **Case Study**: a `caseStudy` entry with its own route `/lab/work/<slug>`. _Avoid_: project (the portfolio's markdown name), post.
- **Shared Block**: `featureItem`, `metric`, `cta`: small entries referenced by Sections.
- **Content Source**: the interface the site reads content through at build time. Two implementations: **Contentful Source** (real API) and **Fixture Source** (local data with the same shape). _Avoid_: provider, adapter, repository.
- **Locale**: `en` (default, routes `/lab/...`) or `es` (routes `/es/lab/...`). Missing Spanish text falls back to English.
- **Publish Webhook**: the Contentful webhook → Lambda function URL that checks a shared secret and starts a Rebuild.
- **Rebuild**: the build that fetches published content, runs `next build`, syncs `web/dist` to S3 and invalidates CloudFront. Publishes close together collapse into one Rebuild.
- **Preview**: a separate static build reading the Content Preview API, marked noindex.
- **Variation**: a competing implementation of one fork, built on its own branch and measured with the shared harness (`scripts/measure.sh`).
- **Unknown Section**: a Section whose content type this build has no block for (domain type `SectionUnknown`, `type: "unknown"`). Renders nothing in production and a visible warning in Preview.
- **Asset**: a Contentful asset (an image) as the site sees it: url, width, height, title, description, contentType. Width and height always come from the Asset, never from CSS guesses.
- **Fixture Space**: the Fixture Source's content in `web/src/content/fixtures/space.ts`, stored as Delivery API entries and assets (`locale=*` shape) so the seed script can push it to a real space. _Avoid_: mock data, seed data (the seed script pushes it; it is not the script).
- **Content Source contract**: the Vitest suite in `web/src/content/contract.testkit.ts` that every Content Source must pass against the Fixture Space's content.
- **Measurement**: one labelled run of `scripts/measure.sh`, saved as `measurements/<label>.json` and `.md`: clean build time, first-load JS per route, Lighthouse medians per URL, LOC and runtime dependencies. _Avoid_: benchmark.
- **First-load JS**: the gzipped bytes of every JavaScript file a built page loads before it is interactive (its `<script src>` files except `nomodule` polyfills, plus client chunks its RSC payload names), computed from `web/dist`.
