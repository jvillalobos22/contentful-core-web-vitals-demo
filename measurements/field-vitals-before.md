# Measurements: field-vitals-before

2026-12-03 · commit 74226f0 · lighthouse 13.6.0, mobile, simulate throttling, median of 3 runs

| Route | LCP | CLS | TBT | Perf | First-load JS (gzip) |
| --- | --- | --- | --- | --- | --- |
| /lab/ | 0.61 s | 0.000 | 44 ms | 100 | 99.3 KB |
| /lab/how-it-works/ | 0.68 s | 0.000 | 62 ms | 100 | 100.2 KB |
| /lab/work/medi-cal-public-website/ | 0.68 s | 0.000 | 71 ms | 100 | 99.3 KB |
| /lab/work/medi-cal-provider-portal/ | 0.68 s | 0.000 | 35 ms | 100 | 99.3 KB |
| /es/lab/ | 0.60 s | 0.000 | 51 ms | 100 | 99.3 KB |
| /es/lab/how-it-works/ | 0.61 s | 0.000 | 76 ms | 100 | 100.2 KB |
| /es/lab/work/medi-cal-public-website/ | 0.68 s | 0.000 | 38 ms | 100 | 99.3 KB |
| /es/lab/work/medi-cal-provider-portal/ | 0.67 s | 0.000 | 55 ms | 100 | 99.3 KB |

Budgets (LCP ≤ 2.5 s, CLS ≤ 0.1, TBT ≤ 200 ms): **pass**. Clean build: 28.3 s. web/src: 2202 LOC (1708 without fixtures). Runtime dependencies: 6.
