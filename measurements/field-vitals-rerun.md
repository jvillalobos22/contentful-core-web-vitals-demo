# Measurements: field-vitals-rerun

2026-12-03 · commit 48b0379 · lighthouse 13.6.0, mobile, simulate throttling, median of 3 runs

| Route | LCP | CLS | TBT | Perf | First-load JS (gzip) |
| --- | --- | --- | --- | --- | --- |
| /lab/ | 0.67 s | 0.000 | 70 ms | 100 | 99.9 KB |
| /lab/how-it-works/ | 0.66 s | 0.000 | 53 ms | 100 | 100.8 KB |
| /lab/work/medi-cal-public-website/ | 0.61 s | 0.000 | 78 ms | 100 | 99.9 KB |
| /lab/work/medi-cal-provider-portal/ | 0.68 s | 0.000 | 86 ms | 100 | 99.9 KB |
| /es/lab/ | 0.67 s | 0.000 | 59 ms | 100 | 99.9 KB |
| /es/lab/how-it-works/ | 0.61 s | 0.000 | 79 ms | 100 | 100.8 KB |
| /es/lab/work/medi-cal-public-website/ | 0.75 s | 0.000 | 35 ms | 100 | 99.9 KB |
| /es/lab/work/medi-cal-provider-portal/ | 0.68 s | 0.000 | 84 ms | 100 | 99.9 KB |

Budgets (LCP ≤ 2.5 s, CLS ≤ 0.1, TBT ≤ 200 ms): **pass**. Clean build: 20.8 s. web/src: 2255 LOC (1761 without fixtures). Runtime dependencies: 7.
