# Measurements: perf-inline-css

2026-12-02 · commit 70b2838 · lighthouse 13.6.0, mobile, simulate throttling, median of 3 runs

| Route | LCP | CLS | TBT | Perf | First-load JS (gzip) |
| --- | --- | --- | --- | --- | --- |
| /lab/ | 0.67 s | 0.000 | 43 ms | 100 | 99.3 KB |
| /lab/how-it-works/ | 0.67 s | 0.000 | 59 ms | 100 | 100.2 KB |
| /lab/work/medi-cal-public-website/ | 0.69 s | 0.000 | 64 ms | 100 | 99.3 KB |
| /lab/work/medi-cal-provider-portal/ | 0.69 s | 0.000 | 34 ms | 100 | 99.3 KB |
| /es/lab/ | 0.62 s | 0.000 | 46 ms | 100 | 99.3 KB |
| /es/lab/how-it-works/ | 0.68 s | 0.000 | 71 ms | 100 | 100.2 KB |
| /es/lab/work/medi-cal-public-website/ | 0.68 s | 0.000 | 78 ms | 100 | 99.3 KB |
| /es/lab/work/medi-cal-provider-portal/ | 0.69 s | 0.000 | 37 ms | 100 | 99.3 KB |

Budgets (LCP ≤ 2.5 s, CLS ≤ 0.1, TBT ≤ 200 ms): **pass**. Clean build: 22.6 s. web/src: 1900 LOC (1406 without fixtures). Runtime dependencies: 5.
