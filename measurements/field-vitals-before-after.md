# Field Vitals: what reporting costs a page

2026-12-03 · branch `feat/field-vitals` · Lighthouse 13.6.0, mobile, simulated throttling, median of 3 runs per URL per Measurement · first-load JS is gzip -9 of the files each page loads from `web/dist`

## Option comparison: CloudWatch RUM vs web-vitals and a beacon

Bytes measured on this machine, 2026-12-03. Prices are AWS list prices for us-east-1 (estimated, nothing deployed).

| | (a) CloudWatch RUM web client | (b) web-vitals 6.2.3 + `sendBeacon` to `/rum` → Lambda → EMF (picked) |
| --- | --- | --- |
| Client JS, gzip | 43,442 B from the CDN (`client.rum.us-east-1.amazonaws.com/1.x/cwr.js`, 150,568 B raw); 90,002 B bundled from npm (`aws-rum-web` 3.2.1, esbuild minified, 286,938 B raw) | 3,279 B for a minimal reporter bundled the same way; in the real build, 589 B first-load plus a 3,238 B chunk loaded after hydration |
| Extra origins per visit | 3: the CDN, Cognito Identity, the RUM data plane (plus STS unless the identity pool role is used directly) | 0: `/rum` is a behaviour on the site's own distribution |
| Cookies | `cwr_s` and `cwr_u` by default (can be turned off) | none |
| Per-route p75 | in the RUM console | CloudWatch metric `p75` per Route; Logs Insights `pct(…, 75)` per path |
| Monthly cost at 10,000 page views | about $0.70: RUM bills $1 per 100,000 events, and a page view is several events (session, page view, navigation timing, LCP, CLS, INP) | under $0.01 for Lambda, CloudFront requests and 3 MB of logs; custom metrics are 3 Routes × 3 metrics = 9, billed by the hour they receive data, at most $2.70 and inside the 10-metric free tier with the Rebuild's one |
| Infra | App monitor, Cognito identity pool, IAM role | One Lambda (function URL), one log group, one CloudFront behaviour |

(b) ships 3,827 B in the real build, 11 times fewer bytes than the CDN client, and needs no third-party connection, which matters more than bytes here: under slow 4G a new origin costs a DNS, TCP and TLS round trip each. (a)'s advantages (sessions, errors, HTTP telemetry) are not something this demo asks for.

## Before and after

Measurements: `perf-inline-css-rerun` (latest on main, commit `70b2838`), `field-vitals-before` (this branch's parent `74226f0`, same session), then `field-vitals` (`3e3db93` plus the uncommitted client) and `field-vitals-rerun` (`48b0379`). The order was B, A, B to spread machine drift. Load average was 4.5–5.0 on 4 cores; other agents were running.

| Route | First-load JS before | after | Δ | LCP before (inline-css-rerun / parent) | LCP after (run / rerun) | TBT before | TBT after |
| --- | ---: | ---: | ---: | --- | --- | --- | --- |
| `/lab/` | 101,681 B (4 files) | 102,270 B (5) | **+589 B** | 610 / 608 | 746 / 670 | 71 / 44 | 67 / 70 |
| `/lab/how-it-works/` | 102,605 B (5) | 103,194 B (6) | **+589 B** | 674 / 683 | 659 / 663 | 63 / 62 | 74 / 53 |
| `/lab/work/medi-cal-public-website/` | 101,681 B | 102,270 B | +589 B | 680 / 680 | 605 / 609 | 56 / 71 | 110 / 78 |
| `/lab/work/medi-cal-provider-portal/` | 101,681 B | 102,270 B | +589 B | 681 / 678 | 722 / 684 | 42 / 35 | 55 / 86 |
| `/es/lab/` | 101,681 B | 102,270 B | +589 B | 606 / 605 | 615 / 674 | 51 / 51 | 98 / 59 |
| `/es/lab/how-it-works/` | 102,605 B | 103,194 B | +589 B | 670 / 615 | 609 / 607 | 71 / 76 | 89 / 79 |
| `/es/lab/work/medi-cal-public-website/` | 101,681 B | 102,270 B | +589 B | 605 / 676 | 645 / 752 | 85 / 38 | 63 / 35 |
| `/es/lab/work/medi-cal-provider-portal/` | 101,681 B | 102,270 B | +589 B | 670 / 673 | 651 / 678 | 75 / 55 | **697** / 84 |

LCP and TBT in ms, median of 3. Across the 8 URLs: LCP median 670 / 675 ms before, 648 / 672 ms after; TBT median 67 / 53 ms before, 82 / 74 ms after; worst TBT 85 / 76 ms before, 697 / 86 ms after. CLS is 0.000 everywhere. The `field-vitals` run failed the TBT budget on one URL; the rerun passes every budget.

**First-load JS.** Every route gains one file, the root layout's client chunk (`FieldVitals` plus webpack's dynamic-import glue), 589 B gzip. The inline RSC payload grows 71 B and the HTML 109 B gzip. web-vitals itself (`214.*.js`, 3,238 B gzip, 8,401 B raw) is not first-load JS: the component imports it in `useEffect`, after hydration, and Lighthouse records the request at Low priority.

**LCP.** No change. The LCP element is text painted at FCP, held back only by the HTML (the CSS is inline, and Next's scripts are `async`), so a script that loads after hydration cannot move it. The after runs (605–752 ms) sit in the same 603–735 ms band the inline-CSS runs did.

**TBT.** Within noise, and not caused by the reporter:
- The 697 ms median came from runs of 151, 5,292 and 697 ms on one URL. In the 5,292 ms run, React DOM's chunk (`c7879cf7`) took 1,100 ms of bootup against 147 ms in the 151 ms run of the same URL and build, and a 2,211 ms task is "Unattributable". That is the host stalling, not page code. The rerun's median for that URL is 84 ms.
- In all 24 rerun page loads, the web-vitals chunk is in no long task and in no bootup-time entry.
- Medians on identical client code already differ by 14 ms between `perf-inline-css-rerun` (67) and `field-vitals-before` (53). The rerun's 74 ms is 7 ms above the older of the two. A 589 B chunk that only registers a component adds well under a 50 ms task, so it cannot add blocking time by itself.

No change to the loading strategy was needed.
