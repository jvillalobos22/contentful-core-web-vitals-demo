# Measurements: field-vitals

2026-12-03 · commit 3e3db93 (dirty) · lighthouse 13.6.0, mobile, simulate throttling, median of 3 runs

| Route | LCP | CLS | TBT | Perf | First-load JS (gzip) |
| --- | --- | --- | --- | --- | --- |
| /lab/ | 0.75 s | 0.000 | 67 ms | 100 | 99.9 KB |
| /lab/how-it-works/ | 0.66 s | 0.000 | 74 ms | 100 | 100.8 KB |
| /lab/work/medi-cal-public-website/ | 0.61 s | 0.000 | 110 ms | 99 | 99.9 KB |
| /lab/work/medi-cal-provider-portal/ | 0.72 s | 0.000 | 55 ms | 100 | 99.9 KB |
| /es/lab/ | 0.61 s | 0.000 | 98 ms | 99 | 99.9 KB |
| /es/lab/how-it-works/ | 0.61 s | 0.000 | 89 ms | 100 | 100.8 KB |
| /es/lab/work/medi-cal-public-website/ | 0.64 s | 0.000 | 63 ms | 100 | 99.9 KB |
| /es/lab/work/medi-cal-provider-portal/ | 0.65 s | 0.000 | 697 ms | 83 | 99.9 KB |

Budgets (LCP ≤ 2.5 s, CLS ≤ 0.1, TBT ≤ 200 ms): **FAIL**. Clean build: 24.6 s. web/src: 2255 LOC (1761 without fixtures). Runtime dependencies: 7.
