# Measurements: fetch-rest

The Contentful Source over the REST Content Delivery API, through contentful.js 11.12.10 (`web/src/content/contentful-source.ts`). No Contentful space exists, so every number here comes from `web/test/mock-cda.ts`, a local Delivery API that serves the Fixture Space in the CDA response shape.

2026-12-02 · harness run at commit c18c199 (dirty: only `web/test/build-on-mock.sh`, committed right after) · lighthouse 13.6.0, mobile, simulate throttling, median of 3 runs · built against the mock with `bash web/test/build-on-mock.sh <stats> 0 npm run measure -- fetch-rest`

| Route | LCP | CLS | TBT | Perf | First-load JS (gzip) |
| --- | --- | --- | --- | --- | --- |
| /lab/ | 0.76 s | 0.000 | 36 ms | 100 | 99.3 KB |
| /lab/how-it-works/ | 0.76 s | 0.000 | 67 ms | 100 | 99.3 KB |
| /lab/work/medi-cal-public-website/ | 0.76 s | 0.000 | 47 ms | 100 | 99.3 KB |
| /lab/work/medi-cal-provider-portal/ | 0.76 s | 0.000 | 35 ms | 100 | 99.3 KB |
| /es/lab/ | 0.76 s | 0.000 | 33 ms | 100 | 99.3 KB |
| /es/lab/how-it-works/ | 0.76 s | 0.000 | 69 ms | 100 | 99.3 KB |
| /es/lab/work/medi-cal-public-website/ | 0.76 s | 0.000 | 34 ms | 100 | 99.3 KB |
| /es/lab/work/medi-cal-provider-portal/ | 0.76 s | 0.000 | 35 ms | 100 | 99.3 KB |

Budgets (LCP ≤ 2.5 s, CLS ≤ 0.1, TBT ≤ 200 ms): **pass**. Clean build: 20.1 s. web/src: 2123 LOC (1626 without fixtures). Runtime dependencies: 6.

## How it fetches

- One `getEntries` per content type, `page` (include 3) and `caseStudy` (include 2, ordered by `-fields.publishedDate`), with `locale=*`, through `client.withAllLocales.withoutUnresolvableLinks`. Both Locales are mapped from the one response.
- Every route in a build reads from those two memoized promises, so the cost is per Next build process, not per route.
- Include depth is the deepest link a Section reads: page → Section → Case Study card → its hero image. Setting `include` to 2 fails 7 contract tests; links past the depth come back unresolvable and `withoutUnresolvableLinks` drops them.
- Spanish falls back to English through `localized()`, as in the Fixture Source. The CDA applies fallback only to single-locale queries, and only when a locale has no value; an empty string or `null` set through the CMA blocks it ([Contentful: Setting locales, "Custom fallback locales" and "Empty fields"](https://www.contentful.com/developers/docs/tutorials/general/setting-locales/)). `localized()` treats `""` as missing, so a single-locale query would diverge from the Fixture Source on that edge.
- Rich text: contentful.js replaces each embed's `data.target` link with the resolved entry. The source maps targets into `assets` and `caseStudies` and puts plain links back into the Document, so the domain Document matches the Fixture Source's.
- Preview: `NEXT_PUBLIC_PREVIEW=1` switches to `preview.contentful.com` with `CONTENTFUL_PREVIEW_TOKEN`. `CONTENTFUL_HOST=http://host:port` points at a mock.

## Numbers

| Measure | Value | Runs and limiter |
| --- | --- | --- |
| HTTP requests per full build | 5 or 6 | 8 builds: two requests per Next process that reads content, 2 or 3 such processes per build |
| Response bytes per build | 145,097 to 183,513 B (28,084 to 35,103 B gzipped) | Mock sends uncompressed; the CDA serves gzip, so the gzipped figure is the wire estimate |
| Build time, 150 ms latency per request | 20.93 s median (20.88 to 20.95) vs 20.52 s Fixture Source (20.13 to 20.71) | 3 interleaved pairs under the heavy lock (`web/test/bench-builds.sh`). The +0.42 s matches 2 to 3 serial round trips per process with processes in parallel; the rest is `next build` |
| HTML vs the Fixture Source build | 11 of 11 pages identical | `web/test/compare-dist.mjs`: visible text and markup, ignoring the build id and the order RSC chunks stream in (a network fetch reorders them) |
| First-load JS | 101,681 B gzip on every route, unchanged | Fixture Source control at the same commit: 101,681 B. The baseline's 101,929 B predates this branch (guess: the lockfile sync in f650b8e resolved different package versions) |
| Non-test LOC | 320 lines in `contentful-source.ts` (275 non-blank, non-comment), +2 in `index.ts` | Mock and scripts excluded (337 lines in `web/test/`) |
| Added dependencies | runtime `contentful@11.12.10`; dev `@lab/contentful` (workspace link) | 0 new packages in the repo: contentful.js was already installed for the `contentful` workspace. Standalone: 48 packages, 17.6 MB |

An earlier interleaved run on a busier machine gave 23.7 s vs 22.9 s with 6 s of spread, so the 0.42 s delta only shows on a quiet machine.

### Fetch strategies, per build process (direct queries against the mock)

| Strategy | Requests | Bytes | Gzipped |
| --- | --- | --- | --- |
| **Chosen**: `locale=*`, one query per content type | 2 | 61,169 | 11,700 |
| One query per content type per locale (CDA applies fallback) | 4 | 86,504 | 14,682 |
| Whole-space snapshot (`/entries` include 0 + `/assets`) | 2 | 49,659 | 9,245 |

Per-locale queries double the requests and send 41% more bytes, because shared fields (slugs, links, images) repeat per locale. The snapshot is the smallest because page responses repeat included Case Studies, but it skips contentful.js link resolution and the skeleton types, so it would be a second copy of the Fixture Source's untyped mapper.

### A renamed field

- **Renamed in the model and regenerated** (`heading` → `title` on `TypeSectionHeroFields`): `npm run typecheck` and `next build` fail with `TS2345: Argument of type '"heading"' is not assignable to parameter of type 'Name'` at the line that reads it. Field names passed to `required`, `optional`, `links` and the rest are checked against the skeleton.
- **Renamed in the space before the code** (tested in `contentful-source.test.ts`): the build fails at the boundary with `Contentful entry <id> (sectionHero): field "heading" is required`. An optional field (say `subheading`) renders as empty instead, as in the Fixture Source.

## Recommendation

Keep this shape for the REST Variation: `withAllLocales` with one query per content type, fallback through `localized()`. It makes 5 or 6 requests per build however many routes there are, and adds no measurable build time at 150 ms per request. Its HTML is identical to the Fixture Source build. The Free plan's 100K calls a month allow about 16,000 Rebuilds. Against the GraphQL Variation, compare type safety at the query (GraphQL codegen) with this one at the field read, and the request count once a build renders hundreds of Pages. Then this design's per-process fetch of every Page is its scaling limit: every process downloads the whole Page graph. The source pages through results 1000 entries at a time, but the CDA also caps response size, which a large Page graph at include 3 would hit first.

## Not done

- No real space: the mock follows the CDA docs and contentful.js's parser, not a recorded response. Seeding a space and rerunning `contentful-source.test.ts` against it is the remaining check.
- The model's `featureItem.icon` values (`gauge`, `layout`, `refresh`, `zap`, ...) differ from the domain `FEATURE_ICONS` and the fixtures (`bolt`, `shield`). This predates the branch; both sources validate against `FEATURE_ICONS` at runtime.
