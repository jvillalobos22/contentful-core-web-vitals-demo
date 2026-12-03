# Measurements: perf-no-next-image

2026-12-02 · commit 8b8a48c (dirty) · lighthouse 13.6.0, mobile, simulate throttling, median of 3 runs

| Route | LCP | CLS | TBT | Perf | First-load JS (gzip) |
| --- | --- | --- | --- | --- | --- |
| /lab/ | 0.77 s | 0.000 | 31 ms | 100 | 99.3 KB |
| /lab/how-it-works/ | 0.76 s | 0.000 | 62 ms | 100 | 100.2 KB |
| /lab/work/medi-cal-public-website/ | 0.76 s | 0.000 | 31 ms | 100 | 99.3 KB |
| /lab/work/medi-cal-provider-portal/ | 0.76 s | 0.000 | 33 ms | 100 | 99.3 KB |
| /es/lab/ | 0.76 s | 0.000 | 34 ms | 100 | 99.3 KB |
| /es/lab/how-it-works/ | 0.76 s | 0.000 | 67 ms | 100 | 100.2 KB |
| /es/lab/work/medi-cal-public-website/ | 0.76 s | 0.000 | 32 ms | 100 | 99.3 KB |
| /es/lab/work/medi-cal-provider-portal/ | 0.76 s | 0.000 | 35 ms | 100 | 99.3 KB |

Budgets (LCP ≤ 2.5 s, CLS ≤ 0.1, TBT ≤ 200 ms): **pass**. Clean build: 22.8 s. web/src: 1900 LOC (1406 without fixtures). Runtime dependencies: 5.
