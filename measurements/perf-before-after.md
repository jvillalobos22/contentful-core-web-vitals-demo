# Before and after: two deliberate fixes

2026-12-02 · branch `perf/before-after` · Lighthouse 13.6.0, mobile, simulated throttling, median of 3 runs per URL per Measurement · first-load JS is gzip -9 of the files each page loads from `web/dist`

The plan asks for one before-and-after fix we caused. Both fixes below are kept.

| Fix | Label (before → after) | Metric | Before | After | Delta |
| --- | --- | --- | ---: | ---: | ---: |
| Picture without `next/image` | `perf-before` → `perf-no-next-image` | First-load JS, `/lab/how-it-works/` (en and es) | 108,144 B (6 files) | 102,604 B (5 files) | **−5,540 B (−5.1%)** |
| | | First-load JS, the other 6 routes | 101,680 B | 101,680 B | 0 |
| Inline the stylesheet | `perf-no-next-image` (+`-rerun`) → `perf-inline-css` (+`-rerun`) | LCP = FCP, worst URL median | 766 / 780 ms | 688 / 681 ms | **−78 to −99 ms** |
| | | LCP, median across the 8 URLs | 760 ms | 680 ms | **−80 ms (−10%)** |
| | | TBT, worst URL median | 67 / 71 ms | 78 / 85 ms | +11 to +14 ms (accounting, see below) |
| | | HTML per page (gzip) | 5.5–6.6 KB | 10.4–12.7 KB | +4.9–6.1 KB |
| Both | `perf-before` → `perf-inline-css-rerun` | The how-it-works Page's headline numbers | LCP 0.77 s, TBT 70 ms, JS 105.6 KB | LCP 0.68 s, TBT 85 ms, JS 100.2 KB | |

Spread is the min–max over every run on that side. Budgets (LCP ≤ 2.5 s, CLS ≤ 0.1, TBT ≤ 200 ms) pass in all five Measurements, and CLS is 0.000 on every URL.

The machine was shared: load average was 3.6–5.2 on 4 cores during these runs. Only Lighthouse and Playwright ran under the heavy-work lock. The two sides of the CSS comparison were run A, B, B, A to spread the drift.

## Fix 1: `Picture` no longer imports `next/image`

**Why it cost bytes.** `next/image` exports `getImageProps` and the client `Image` component from the same module. `image-external.js` imports `image-component.js`, which is `"use client"`. Importing the module from a server component therefore adds `Image` to the route's client entry. A page loads that entry's chunks only when it renders some client component. `MetricTabs` is the only one, so only how-it-works paid: one 5.2 KB chunk (`data-nimg`, `getImgProps`, `useMergedRef`) that never rendered.

**The fix** (`83e708b`). `Picture` builds the AVIF srcset itself from `avifUrl` (`web/src/lib/image-loader.ts`) and `FIXTURE_WIDTHS`, and `next.config.ts` drops the custom `images` loader. A unit test fails if anything in `web/src` imports `next/image`, and it was checked against a planted import.

| Route | Before (files, gzip) | After (files, gzip) |
| --- | ---: | ---: |
| `/lab/how-it-works/`, `/es/lab/how-it-works/` | 6, 108,144 B | 5, 102,604 B |
| `/lab/`, `/es/lab/`, 4 Case Study routes | 4, 101,680 B | 4, 101,680 B |

Did it happen: no file in `web/dist/_next/static/chunks` contains `data-nimg` or `getImgProps` after the fix. The `<img>` markup keeps the same `src`, `width`, `height`, `sizes`, `loading` and `fetchPriority`. Two things change. Every image now lists all six widths in its srcset, where Next.js dropped 384w for `100vw` sizes. Next's `style="color:transparent"` is gone. Lighthouse's 412 px, DPR 1.75 viewport picks the same candidate either way, and e2e (44 tests, hero priority included) passes.

TBT on how-it-works moved 69/70 → 62/67 ms (en/es), inside its run-to-run spread (59–108 ms over both no-next-image runs). No TBT gain is claimed. The 5.2 KB chunk was mostly parsed, not executed.

`perf-no-next-image.json` records commit `8b8a48c` with `dirty: true`, because it was measured on the working tree that was then committed unchanged as `83e708b`.

## Fix 2: inline the stylesheet (`experimental.inlineCss`)

**Why LCP was 0.76 s.** The LCP element is text (the hero summary on `/lab/`), so LCP equals FCP on every URL. Under simulated slow 4G, first paint waited for the single render-blocking stylesheet. Lighthouse's render-blocking insight put that wait at 159 ms. Fonts are `font-display: swap`, so they do not hold the text paint.

**The fix** (`70b2838`). `experimental.inlineCss: true` works with `output: "export"` in Next.js 15.5.29 (the installed version). The exported HTML has no `<link rel="stylesheet">` and one `<style data-precedence="next">`.

| Route | LCP without (2 runs, spread) | LCP with (2 runs, spread) | TBT without | TBT with |
| --- | --- | --- | --- | --- |
| `/lab/` | 766 / 780 [761–1416] | 666 / 610 [605–701] | 31 / 38 [25–42] | 43 / 71 [37–123] |
| `/lab/how-it-works/` | 761 / 758 [755–767] | 673 / 674 [606–710] | 62 / 71 [59–108] | 59 / 63 [53–73] |
| `/lab/work/medi-cal-public-website/` | 760 / 761 [759–765] | 685 / 680 [603–712] | 31 / 32 [31–38] | 64 / 56 [31–79] |
| `/lab/work/medi-cal-provider-portal/` | 758 / 760 [756–761] | 686 / 681 [670–717] | 33 / 36 [32–37] | 34 / 42 [32–58] |
| `/es/lab/` | 756 / 759 [754–760] | 615 / 606 [603–717] | 34 / 36 [30–54] | 46 / 51 [46–189] |
| `/es/lab/how-it-works/` | 763 / 763 [759–768] | 682 / 670 [605–735] | 67 / 64 [38–78] | 71 / 71 [61–81] |
| `/es/lab/work/medi-cal-public-website/` | 757 / 757 [755–760] | 683 / 605 [603–705] | 32 / 33 [30–41] | 78 / 85 [34–105] |
| `/es/lab/work/medi-cal-provider-portal/` | 761 / 759 [756–764] | 688 / 670 [605–694] | 35 / 38 [30–66] | 37 / 75 [35–92] |

All values are ms. Every inline run (603–735 ms) paints before every run without it (754 ms and up). The gap is far larger than the noise.

**Why TBT went up.** TBT only counts long tasks between FCP and TTI. Without inline CSS, the runtime's 50–140 ms script tasks start at 604–720 ms, mostly before FCP at about 760 ms, so most of their time is not counted. With FCP at 605–690 ms, the same tasks fall inside the window. Main-thread work is 530–740 ms per run on both sides, and first-load JS is identical. The page does no more work. Lighthouse just starts counting it earlier. Every run stays under the 200 ms budget.

**What it costs.** Next.js puts the CSS in the page twice: once in `<style>` and once as a text chunk in the RSC payload. HTML grows 4.9–6.1 KB gzip per page, and the CSS is no longer cached between page views. That is roughly what the 4.4 KB stylesheet cost as a separate file, minus a round trip.

## Not done: hero image bytes and font preload

The LCP element is text painted at FCP, and fonts swap. Smaller hero images or another font preload cannot move LCP. An extra font preload would also compete with the HTML for bandwidth. Not measured, because no metric in the budget depends on them.

## Measurements

`measurements/perf-before.{json,md}`, `perf-no-next-image`, `perf-no-next-image-rerun`, `perf-inline-css`, `perf-inline-css-rerun`. The how-it-works Page shows `perf-inline-css-rerun` (`npm run measure:to-fixture -- perf-inline-css-rerun`).
