# Coding standards

Rules to check a diff against. Each names its source; the source holds the full rule. `AGENTS.md` (Definition of done, Gotchas) applies on top of these.

## Language

- **Every domain word is a `GLOSSARY.md` term, in code, comments, tests, ADRs and commit text.** An _Avoid_ word is a finding wherever it appears (AGENTS.md "Language and decisions").
- **A new domain term lands in `GLOSSARY.md` in the same change.** Why: the next agent names things from the glossary, not from your diff.

## Content Source boundary (ADR 0001)

- **Only `web/src/content/` imports a Contentful client or reads Delivery API shapes** (`sys`, `fields`, locale-keyed values). Blocks, routes and components take domain types from `@/content`. Why: two Contentful Source variations must swap in without touching a block.
- **Parse at the boundary, trust inside.** A Content Source throws on a malformed entry, naming the entry id and field; blocks never null-check a required field. Why: a broken entry should fail the build, not render half a page.
- **Every Content Source passes `contract.testkit.ts`.** A new behaviour of the contract (a new Section type, a new fallback rule) is added to the testkit, not to one source's tests.
- **Spanish falls back to English through `localized()`** in `web/src/content/locale.ts`, the one place that knows Contentful locale codes.

## Reuse before writing

| Need | Use | File |
|---|---|---|
| A Page or Case Study URL in a Locale | `pagePath`, `caseStudyPath` | `web/src/lib/paths.ts` |
| A Cta or rich text link pointed at the reader's Locale | `localizeHref` | `web/src/lib/paths.ts` |
| The same route in every Locale (hreflang, language switch) | `alternates` | `web/src/lib/paths.ts` |
| SEO metadata with hreflang, canonical, robots and Open Graph | `routeMetadata` | `web/src/lib/metadata.ts` |
| An image with srcset, width and height from the Asset | `Picture` | `web/src/components/Picture.tsx` |
| Rich text with embedded Assets and Case Studies | `RichTextBody` | `web/src/components/RichTextBody.tsx` |
| Interface text (navigation, labels) per Locale | `strings(locale)` | `web/src/lib/strings.ts` |
| A localized field with English fallback; latest N Case Studies | `localized`, `caseStudyListCards` | `web/src/content/locale.ts` |

- **Extend the existing helper; a second copy beside it is a finding.**

## Rendering and performance

- **Sections are server components.** `"use client"` needs a block that is interactive and a Measurement showing the first-load JS it adds. Why: the budget is near-zero JS beyond the Next.js runtime.
- **Images go through `Picture`, never a bare `<img>`; nothing imports `next/image`.** Width and height come from the Asset; only the first Section's image gets `priority`. Why: `next/image` exports a client component, and importing the module (even only `getImageProps`) ships it, 5.2 KB gzip, on every Page with a client component (`measurements/perf-before-after.md`); a missing size is layout shift.
- **Route files under `web/src/app/` stay thin**: they call `landingRoute`, `pageRoute` or `caseStudyRoute` from `web/src/render/routes.tsx` with a Locale. Why: en and es routes must stay identical.
- **Every Section type has a row in `BLOCK_REGISTRY`.** The mapped type makes a missing row a type error; do not cast around it.
- **Plain `<a>` for links, not `next/link`.** Why: static pages need no client router or prefetching, and both cost JavaScript.

## Tests

- **Vitest for pure functions and the Content Source contract; Playwright e2e for anything a visitor sees** (simple-iphone-workout-tracker ADR 0007). No component render or snapshot tests.
- **e2e locates by role, label or text** (`getByRole`, `getByLabel`, `getByText`). A position is only asserted when order is the behaviour (Sections in CMS order).
- **e2e runs against the built `web/dist`**, never `next dev`, and only as `flock /tmp/contentful-demo-heavy.lock npm run e2e`.

## Numbers

- **A performance claim cites a Measurement** (`measurements/<label>.json`): run count, spread and what limits the number. Why: a number without its run count and limiter cannot be compared across Variations.
