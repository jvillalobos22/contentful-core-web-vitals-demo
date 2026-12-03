# The Contentful Source fetches over the REST Delivery API with contentful.js, one all-locales query per content type per build process

`web/src/content/contentful-source.ts` reads Contentful through contentful.js v11's `client.withAllLocales.withoutUnresolvableLinks`: one `getEntries` for `page` (include 3) and one for `caseStudy` (include 2, newest first), each with `locale=*`, memoized for the life of the Next build process. Every route of both Locales maps from those two responses. Fields are read through the skeleton types generated from the Recorded Model (`@lab/contentful/types`), and Spanish falls back to English in `localized()`, as in the Fixture Source. With `NEXT_PUBLIC_PREVIEW=1` the same code reads `preview.contentful.com` with the preview token.

**This departs from `docs/plan.md`**, which says "one GraphQL query per page fetches the page, its SEO and every section". The plan's goal behind that line still holds: few API calls, and only content the site uses. A full build makes 5 or 6 requests, against the Free plan's 100,000 a month.

Why: both Variations were built behind the Content Source boundary ([ADR 0001](0001-static-export-with-a-content-source-boundary.md)), both pass the Content Source contract against a local mock of their API built from the Fixture Space, and both export HTML identical to the Fixture Source build (11 of 11 pages). Measured against those mocks (`measurements/fetch-rest.md`, `measurements/fetch-graphql.md` on branch `var/fetch-graphql`; no real space exists):

| | REST, contentful.js (chosen) | GraphQL, plain `fetch` |
| --- | ---: | ---: |
| Requests per full build | 5–6 | 13 |
| Response bytes per build (uncompressed) | 145–184 KB | 63 KB |
| Clean build at 150 ms per request, vs the Fixture build | 20.9 s vs 20.5 s | 20.1 s vs 19.4 s |
| Non-test LOC | 320 | 398 |
| First-load JS | unchanged | unchanged |
| A renamed field fails | `typecheck`, at the line that reads it | the build, as an API validation error |
| Model change needed | none | a Migration capping linked entries per field, to keep a Page query under the 11,000 complexity limit |

Build time differs by less than the machine's 3–5 s spread for both.

## Considered options

- *GraphQL Content API, one query per Page and Case Study per Locale* (branch `var/fetch-graphql`, as the plan wrote it). Fetches only the fields components use, so a third of the bytes. Query strings are untyped, so a renamed field surfaces only when the build calls the API, and the model needed caps on linked entries so the query cost (2,400 after caps) stays under the complexity limit. More requests, because each route asks for itself.
- *REST, one query per content type per Locale.* The CDA applies locale fallback itself, but requests double and bytes grow 41%, because shared fields (slugs, links, images) repeat per Locale.
- *A whole-space snapshot (`/entries` include 0 plus `/assets`).* The fewest bytes, but it skips contentful.js's link resolution and the skeleton types, so it would be a second untyped mapper beside the Fixture Source's.
- *REST, `locale=*`, one query per content type (chosen).* Fewest requests, compile-time field checks from the codegen the repo already has, no model caps.

## Consequences

- Every build process downloads the whole Page graph. That is the design's scaling limit: at hundreds of Pages the CDA's response-size cap at include 3 would hit before the 1,000-entry paging does. Not a concern at about six Pages.
- Bytes per build are about 2.5 times GraphQL's (28–35 KB gzipped on the wire). Visitors never see them: content is read only at build time.
- The include depth is load-bearing: page → Section → Case Study card → its hero image. `include: 2` fails 7 contract tests.
- `localized()` treats `""` as missing; the CDA's own fallback doesn't. Single-locale queries would diverge from the Fixture Source on that edge, which is one more reason to fetch `locale=*`.
- The mock follows the CDA docs and contentful.js's parser, not a recorded response. docs/deploy.md has the owner build against the real space and compare.
