# Contentful demo plan for the portfolio site

Dec 2, 2026 · @Juan Villalobos

## Goal

Build a small CMS-driven static site (SSG) on juanvillalobos.me with Contentful and Next.js: Contentful holds composable page sections, and the site renders any page an editor assembles from them, fast. It sets up a simple pattern for capturing Core Web Vitals to show the demo's speed, and it deploys on AWS to show system design and AWS experience. That answers the two gaps the role analysis named: recent CMS-driven page rendering and measured web performance.

What the finished demo should let you say, with proof:

- **CMS rendering:** pages are composed in the CMS from typed section blocks and rendered by a component registry, with preview and on-publish updates.
- **Page speed:** every CMS-driven page meets the Core Web Vitals "good" thresholds, checked on every pull request.
- **Bonus, i18n:** the same pages in English and Spanish, using the free plan's two locales.

Out of scope: a full site migration, paid Contentful features, and a custom CMS app. Keep it to three page types and about six pages.

## Stack and free plan fit

Your site is a Next.js 15 App Router project built as a static export and deployed with AWS CDK to an S3 bucket behind CloudFront, with Route 53 for the domain (from your juanton-dev-portfolio repo). Deploys run by hand with cdk deploy today, and the README plans CodePipeline for automatic deploys. Your pages, posts and projects are markdown files in the repo; the demo sits beside them under /lab and leaves them as they are.

Contentful's Free plan covers this demo with large headroom, read on Contentful's own pages today:

| Limit | Free plan | This demo needs |
| --- | --- | --- |
| API calls | 100K a month | A few hundred, because Contentful is read only when the site builds |
| CDN bandwidth | 50 GB a month | Well under 1 GB of images |
| Records | 10,000 | About 60 entries and assets |
| Content types | 25 | 13 |
| Locales | 2 | 2 (English, Spanish) |
| Environments | 2 | 1, plus 1 sandbox for model changes |

Two rules matter. Usage beyond the API and bandwidth limits is not allowed on Free, with no paid overage. And the plan is meant for learning and personal projects, not commercial work, which a personal portfolio fits. You would create the Contentful account yourself; nothing has been signed up for.

Sources: [Contentful pricing](https://www.contentful.com/pricing/), [Free plan FAQ](https://www.contentful.com/help/admin/billing-subscription/contentful-free-plan/), [Usage limits](https://www.contentful.com/help/admin/usage/usage-limit/).

## Pages

Three page types, about six pages, all under one route prefix so the demo never touches the rest of your site.

| Page | Route | What it proves |
| --- | --- | --- |
| Lab landing | /lab | A page assembled only from CMS section blocks: hero, feature grid, case study list, call to action |
| Case study (x2) | /lab/work/\[slug\] | Structured content with metrics and rich text with embedded images; reuse two case studies already on your site |
| How this page is built | /lab/how-it-works | The content model, the render path and the live Core Web Vitals numbers, written for a hiring manager |
| Spanish versions | /es/lab/... | Same entries in the second locale, with hreflang links |

The landing page is the centerpiece. In Contentful you reorder its sections or add one, publish, and an automatic rebuild puts the new page live on CloudFront with no manual step. That is the CMS-to-static-site story in one screen recording.

## Content model

Thirteen content types, about half the free plan's 25: a page and its SEO block, seven section blocks the page can hold, a case study, and three small shared blocks. Keep the model in code as migration scripts in the repo, so every change is reviewed like any other PR.

| Content type | Fields (type) | Notes |
| --- | --- | --- |
| page | title (text), slug (text, unique), seo (ref: seo), sections (refs, many) | sections only accept the seven section types below; order in the field is render order |
| seo | metaTitle, metaDescription (text), ogImage (asset), noIndex (boolean) | One per page |
| sectionHero | heading, subheading (text), image (asset), cta (ref: cta), layout (list: centered, split) | Its image is the LCP element, so it renders with priority |
| sectionFeatureGrid | heading (text), items (refs: featureItem), columns (list: 2, 3, 4) |  |
| sectionCaseStudyList | heading (text), caseStudies (refs: caseStudy), limit (number) | Manual picks, or latest N when empty |
| sectionRichText | body (rich text, embeds asset and caseStudy) |  |
| sectionMedia | image (asset), alt (text, required), caption (text) | Alt is required so accessibility is enforced in the CMS |
| sectionMetrics | heading (text), metrics (refs: metric) | Used on the how-it-works page for the live numbers |
| sectionCta | cta (ref: cta), tone (list: primary, quiet) |  |
| caseStudy | title, slug, summary, role (text), stack (text list), metrics (refs: metric), heroImage (asset), body (rich text), publishedDate (date) | Has its own route, not only a section |
| featureItem, metric, cta | featureItem: title, body, icon (list). metric: label, value, context. cta: label, url, style | Small shared blocks; cta.url validated as a site path or https URL |

Localize only text fields (titles, bodies, alt, captions); slugs and images stay shared so the Spanish pages reuse the same assets.

Generate TypeScript types from the model so a renamed field fails the build instead of a page.

## How the site renders CMS-driven pages

The demo stays a static export on S3 and CloudFront: Contentful is read at build time, and publishing in Contentful triggers a rebuild and redeploy. Visitors never call Contentful, which keeps pages fast and API calls far under the free limit.

A static export has no server, so on-demand revalidation, Draft Mode and API routes are not available. The publish and preview paths below work around that on AWS.

**Publish path**

1. An editor publishes a page or any entry it uses.
2. A Contentful webhook calls a small endpoint you own, such as a Lambda function URL that checks a shared secret.
3. The function starts a build in AWS CodeBuild, or a CodePipeline run if you build the automatic deploy your README plans.
4. The build runs next build, which fetches all published content, syncs dist to the S3 bucket and invalidates CloudFront.
5. Several publishes close together trigger one build, not one each.

**Preview path**

- **Static preview site (recommended for the demo):** a second build reads the Content Preview API and deploys to a separate preview site marked noindex, started from Contentful when an editor wants to check a draft. Simple and cheap, but each preview waits for a build.
- **Server rendering on AWS:** run the site on a server, for example with AWS Amplify Hosting or the open-source OpenNext adapter on Lambda, to get live Draft Mode and on-demand updates. More moving parts and cost; worth it only if live preview matters to you.

**The block registry**

- At build time, one GraphQL query per page fetches the page, its SEO and every section with its fields, and generateStaticParams lists every slug and locale. Fetch only the fields components use, to stay under Contentful's GraphQL query complexity limit.
- A map from each section's content type to a React component renders the sections in order. An unknown type renders nothing in production and a visible warning on the preview site, so a new block in the CMS never breaks a live page.
- Sections are server components. Only blocks that need interaction ship client JavaScript, which protects INP.

**Images, locales and secrets**

- Your config turns Next.js image optimization off for the export. Point next/image at Contentful's Images API with a custom loader instead, so images arrive as AVIF or WebP at the rendered width. Width and height come from the asset, which prevents layout shift; the hero image loads with priority for LCP.
- Routes carry the locale (/lab and /es/lab), the query passes it to Contentful, and each page emits hreflang links. Missing Spanish text falls back to English.
- The delivery and preview tokens live only in the build environment, for example CodeBuild reading them from Secrets Manager, and the webhook secret lives in the Lambda. Nothing runs at request time, so no token can reach the browser.

## What to measure for page speed

Hold every /lab page to the Core Web Vitals "good" line at the 75th percentile: LCP 2.5 s or less, INP 200 ms or less, CLS 0.1 or less ([web.dev](https://web.dev/articles/vitals)). Prove it in the lab on every PR, and collect field data from real visits.

| Measure | Target | How | When |
| --- | --- | --- | --- |
| LCP | 2.5 s or less | Lighthouse CI, mobile preset, 3 runs, median | Every PR, fails the check if over |
| CLS | 0.1 or less | Lighthouse CI, same runs | Every PR |
| Total Blocking Time (lab stand-in for INP) | 200 ms or less | Lighthouse CI | Every PR |
| INP, LCP, CLS from real visits | Same as above, p75 | web-vitals library through Next.js reportWebVitals, sent to Amazon CloudWatch RUM or a small API Gateway and Lambda endpoint | Ongoing |
| First-load JavaScript per route | Set a budget from the baseline, then hold it | Next.js build output, checked in CI | Every PR |
| Hero image bytes | Set from the baseline | Lighthouse network report | Every PR |
| TTFB | 800 ms or less | Lighthouse and field data | Ongoing |
| Publish to live | Measure it; no target yet | Time from Contentful publish to the updated page | A few times, recorded on how-it-works |

**Where the per-PR checks run.** Your repo has no CI yet, and pull requests get no deployed preview on S3. That is fine: Lighthouse CI can audit the built dist folder directly, so each PR runs next build and then Lighthouse against the static files. Run it in GitHub Actions, where the repo lives, or in AWS CodeBuild if you want everything in AWS; the same CodeBuild project can later run the publish rebuild.

**Make the numbers tell a story.** Record a baseline of your current hand-coded homepage before you start. Then show that the CMS-driven /lab pages match or beat it, and record one deliberate before-and-after fix, such as moving the hero image to AVIF with priority loading. A delta you caused is stronger resume material than a passing score.

**Be honest about field data.** A portfolio gets little traffic, so Google's CrUX data will likely be empty and your own field sample will be small. Lead with the lab numbers and the CI budgets, and quote field p75 only once you have enough visits to mean something.

## Build order and resume line

Each step ends in something you can show, so you can stop after any of them and still have proof.

1. Record the performance baseline of your current homepage and add a CI pipeline with Lighthouse CI, since the repo has none yet.
2. Create the Contentful space and write the content model as migration scripts.
3. Build the block registry and the /lab landing page, static at build time.
4. Add the publish webhook, the Lambda and the CodeBuild rebuild that deploys to S3 and CloudFront; record a short screen capture of reordering sections live.
5. Add the two case studies and the Spanish locale.
6. Add the preview site.
7. Add field reporting, then write the how-it-works page with the measured numbers.

A good fit for your agentic workflow: write a short spec per step and let agents open the PRs, with Lighthouse CI as the gate they must pass.

Draft resume line, to use only once the work exists and the numbers are real:

> Built a CMS-driven static site on Contentful and Next.js: 13 typed content blocks rendered through a component registry, English and Spanish, statically exported to S3 and CloudFront and rebuilt on every publish. Held LCP \[X\] s, INP \[Y\] ms and CLS \[Z\] on every page, enforced by Lighthouse CI budgets on each pull request.

## Open questions

- [ ] Static preview site, or server rendering on AWS for live preview? The plan assumes the static preview site.
- [ ] Should the demo live under /lab on the main site, or on a subdomain? A subpath shares the domain's authority and is simpler to link from the resume.
- [ ] Which two existing case studies should move into the CMS first?
