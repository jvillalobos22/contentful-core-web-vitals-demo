# Block Registry shape: eager vs lazy

2026-12-02 · branch `var/registry-lazy` · Measurements `registry-eager`, `registry-lazy`, `registry-lazy-rerun` (same commit as `registry-lazy`) · Lighthouse 13.6.0, mobile, simulated throttling, median of 3 runs per URL

## The question

Does the Block Registry's shape change what a visitor downloads or waits for? With no interactive block, every Section is a server component and both shapes ship zero block JavaScript. So both Variations add one interactive block first.

- **The block**: a Metrics Section gains an optional `layout` field, `grid` (default) or `tabs` (Migration `0005-metrics-layout`). The how-it-works Page uses `tabs`: a WAI-ARIA tab list of the five measured numbers. Arrow keys, Home and End move between tabs, and each panel is labelled by its tab. `MetricTabs` is the site's only `"use client"` component. It renders only on `/lab/how-it-works/` and `/es/lab/how-it-works/`.
- **A, `registry-eager`** (commit `90b4201`): the current registry, a typed map from Section type to component. `sections.tsx` imports `MetricTabs` statically.
- **B, `registry-lazy`** (commit `a61a3bd`): one module per block. The registry maps each Section type to `() => import("./<block>")` and `SectionBlock` awaits it. The Metrics block loads `MetricTabs` with `next/dynamic` as an Island.

## First-load JS (gzip -9, from `web/dist`)

| Route | baseline | A eager | B lazy | B − A |
| --- | ---: | ---: | ---: | ---: |
| `/lab/`, `/es/lab/` | 101,929 B | 101,680 B | 101,680 B | 0 |
| both Case Studies, en and es | 101,929 B | 101,680 B | 101,680 B | 0 |
| `/lab/how-it-works/`, `/es/lab/how-it-works/` | 101,929 B | 108,144 B | 108,540 B | **+396 B** |

Pages without the tabs pay nothing in either Variation. In A, `/lab/` and the Case Studies load the same four files as before the tabs existed. Next.js App Router names a client chunk in a page's RSC payload only when that page renders the client component. The static import does not make every route pay for it. (`next build` prints 108 kB "First Load JS" for every route in A. That figure counts the route's whole client entry, not what a page loads.)

The 249 B that every page drops against the baseline appears in A and B alike, so the registry shape doesn't cause it.

Where the 6.5 KB on how-it-works goes (A, measured per file):

| File | gzip | Contents |
| --- | ---: | --- |
| `app/(en)/lab/[slug]/page-*.js` | 1,252 B | `MetricTabs` plus the custom image loader |
| `234-*.js` | 5,212 B | the `next/image` client component (`data-nimg`, `getImgProps`, `useMergedRef`), never rendered |

B moves the same code into `783-*.js` (5,595 B, which adds `next/dynamic`'s `PreloadChunks`) and the page chunk (1,265 B). `MetricTabs` is not split into a chunk of its own. A client reference in the RSC payload lists the chunks of its page's client entry, so `next/dynamic` inside a server component changes nothing about what loads.

## Lighthouse medians (mobile, 3 runs each; spread in brackets)

| Route | A TBT | B TBT | B rerun TBT | A LCP | B LCP | B rerun LCP |
| --- | --- | --- | --- | --- | --- | --- |
| `/lab/` | 35 ms [33–38] | 83 ms [69–153] | 33 ms [32–33] | 0.76 s | 0.80 s | 0.77 s |
| `/lab/how-it-works/` | 66 ms [43–69] | 68 ms [66–71] | 69 ms [67–71] | 0.76 s | 0.76 s | 0.76 s |
| `/es/lab/how-it-works/` | 74 ms [68–87] | 70 ms [69–72] | 71 ms [70–72] | 0.76 s | 0.76 s | 0.76 s |
| Case Studies and `/es/lab/` (worst median) | 40 ms [31–63] | 35 ms [33–41] | 51 ms [33–57] | 0.76 s | 0.76 s | 0.76 s |

All three runs pass the budgets (LCP ≤ 2.5 s, CLS ≤ 0.1, TBT ≤ 200 ms). CLS is 0.000 everywhere. B's 83 ms on `/lab/` is noise. That page's first-load JS is byte-identical to A's, the rerun on the same commit measured 33 ms, and the same run had one 2,044 ms TBT outlier on `/es/lab/work/medi-cal-provider-portal/`. Other agents were building on this machine, and only Lighthouse runs under the heavy-work lock. The how-it-works TBT (66–74 ms) was already 62–73 ms in the baseline, before any client block. The tabs did not add it.

## Build and code

| | baseline | A eager | B lazy |
| --- | ---: | ---: | ---: |
| Clean build | 17.7 s | 22.0 s | 19.5 s, rerun 23.5 s |
| `web/src` LOC without fixtures | 1,330 | 1,399 | 1,413 |
| Files in `web/src/blocks/` | 2 | 2 | 9 |

Build time is one clean build per run on a shared machine. B's two runs differ by 4 s, which is more than any A–B gap. Neither shape changes build time measurably.

## Recommendation

**Keep the eager registry (A).** The registry's shape does not move the numbers. With one interactive block on one Page:

- Pages without the block pay 0 B in both shapes. Next.js already loads client JavaScript per rendered client component, so the lazy registry adds no protection.
- On the Page with the block, B costs 396 B more (`next/dynamic`'s preload helper) and TBT and LCP do not change beyond noise.
- B adds 14 LOC, seven files, an async `SectionBlock` and a module loader per row, for no change a visitor can see.

The real cost is elsewhere. The first client component on a Page brings 5.2 KB of the `next/image` client component it never renders, four times the 1.25 KB the tabs cost. `Picture` imports `getImageProps` from `next/image`, which puts the client `Image` into every page's client entry. Any client reference loads that entry's chunks. Removing that import from the client graph would cut how-it-works by about 5 KB in either registry shape. It is a separate change, and this Variation does not make it.

The branch ends at A's code. B's commit is reverted, and its Measurements stay committed.
