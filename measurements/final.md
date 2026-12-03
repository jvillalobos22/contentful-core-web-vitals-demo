# Measurements: final

2026-12-03 · commit 51ac9ab · lighthouse 13.6.0, mobile, simulate throttling, median of 3 runs

| Route | LCP | CLS | TBT | Perf | First-load JS (gzip) |
| --- | --- | --- | --- | --- | --- |
| /lab/ | 0.71 s | 0.000 | 35 ms | 100 | 99.9 KB |
| /lab/how-it-works/ | 0.67 s | 0.000 | 76 ms | 100 | 100.8 KB |
| /lab/work/medi-cal-public-website/ | 0.68 s | 0.000 | 43 ms | 100 | 99.9 KB |
| /lab/work/medi-cal-provider-portal/ | 0.67 s | 0.000 | 63 ms | 100 | 99.9 KB |
| /es/lab/ | 0.68 s | 0.000 | 85 ms | 100 | 99.9 KB |
| /es/lab/how-it-works/ | 0.70 s | 0.000 | 91 ms | 100 | 100.8 KB |
| /es/lab/work/medi-cal-public-website/ | 0.61 s | 0.000 | 94 ms | 99 | 99.9 KB |
| /es/lab/work/medi-cal-provider-portal/ | 0.71 s | 0.000 | 71 ms | 100 | 99.9 KB |

Budgets (LCP ≤ 2.5 s, CLS ≤ 0.1, TBT ≤ 200 ms): **pass**. Clean build: 20.6 s. web/src: 2356 LOC (1776 without fixtures). Runtime dependencies: 7.
