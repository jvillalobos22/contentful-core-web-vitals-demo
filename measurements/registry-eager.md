# Measurements: registry-eager

2026-12-02 · commit 90b4201 · lighthouse 13.6.0, mobile, simulate throttling, median of 3 runs

| Route | LCP | CLS | TBT | Perf | First-load JS (gzip) |
| --- | --- | --- | --- | --- | --- |
| /lab/ | 0.76 s | 0.000 | 35 ms | 100 | 99.3 KB |
| /lab/how-it-works/ | 0.76 s | 0.000 | 66 ms | 100 | 105.6 KB |
| /lab/work/medi-cal-public-website/ | 0.76 s | 0.000 | 40 ms | 100 | 99.3 KB |
| /lab/work/medi-cal-provider-portal/ | 0.76 s | 0.000 | 33 ms | 100 | 99.3 KB |
| /es/lab/ | 0.76 s | 0.000 | 32 ms | 100 | 99.3 KB |
| /es/lab/how-it-works/ | 0.76 s | 0.000 | 74 ms | 100 | 105.6 KB |
| /es/lab/work/medi-cal-public-website/ | 0.76 s | 0.000 | 38 ms | 100 | 99.3 KB |
| /es/lab/work/medi-cal-provider-portal/ | 0.76 s | 0.000 | 32 ms | 100 | 99.3 KB |

Budgets (LCP ≤ 2.5 s, CLS ≤ 0.1, TBT ≤ 200 ms): **pass**. Clean build: 22 s. web/src: 1893 LOC (1399 without fixtures). Runtime dependencies: 5.
