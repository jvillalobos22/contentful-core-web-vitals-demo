# Glossary

- **Page**: a Contentful `page` entry: title, slug, SEO, and an ordered list of Sections. Rendered at `/lab/<slug>` (the landing Page has slug `lab`'s root). _Avoid_: screen, view.
- **Section**: one block of a Page (`sectionHero`, `sectionFeatureGrid`, `sectionCaseStudyList`, `sectionRichText`, `sectionMedia`, `sectionMetrics`, `sectionCta`). Order in the Page's `sections` field is render order. _Avoid_: module, widget, component (in prose about content).
- **Block Registry**: the map from a Section's content type to the React component that renders it. An unknown type renders nothing in production and a visible warning in Preview.
- **Case Study**: a `caseStudy` entry with its own route `/lab/work/<slug>`. _Avoid_: project (the portfolio's markdown name), post.
- **Shared Block**: `featureItem`, `metric`, `cta`: small entries referenced by Sections.
- **Content Source**: the interface the site reads content through at build time. Two implementations: **Contentful Source** (real API) and **Fixture Source** (local data with the same shape). _Avoid_: provider, adapter, repository.
- **Locale**: `en` (default, routes `/lab/...`) or `es` (routes `/es/lab/...`). Missing Spanish text falls back to English.
- **Publish Webhook**: the Contentful webhook → Lambda function URL that checks a shared secret and starts a Rebuild.
- **Rebuild**: the build that fetches published content, runs `next build`, syncs `web/out` to S3 and invalidates CloudFront. Publishes close together collapse into one Rebuild.
- **Preview**: a separate static build reading the Content Preview API, marked noindex.
- **Variation**: a competing implementation of one fork, built on its own branch and measured with the shared harness (`scripts/measure.sh`).
- **Migration**: a numbered contentful-migration script in `contentful/migrations/` (`NNNN-what-changes.ts`). The content model is the sum of them; an applied Migration is never edited. _Avoid_: schema change, model script.
- **Recorded Model**: `contentful/model.json`, produced offline by running the Migrations against a stub of the migration builder. Generated types and fixture validation read it. _Avoid_: schema, export.
- **Seed**: loading fixture entries and assets into a Contentful environment with `contentful/scripts/seed.ts`; `--dry-run` only validates them against the Recorded Model. _Avoid_: import, sync.
