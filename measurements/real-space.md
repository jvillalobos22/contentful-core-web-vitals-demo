# Measurements: real-space

2026-12-03 · commit f6b9392 (dirty) · lighthouse 13.6.0, mobile, simulate throttling, median of 3 runs

| Route | LCP | CLS | TBT | Perf | First-load JS (gzip) |
| --- | --- | --- | --- | --- | --- |
| /lab/ | 0.68 s | 0.000 | 42 ms | 100 | 99.9 KB |
| /lab/how-it-works/ | 0.66 s | 0.000 | 69 ms | 100 | 100.8 KB |
| /lab/work/medi-cal-public-website/ | 0.67 s | 0.000 | 53 ms | 100 | 99.9 KB |
| /lab/work/medi-cal-provider-portal/ | 0.68 s | 0.000 | 48 ms | 100 | 99.9 KB |
| /es/lab/ | 0.60 s | 0.000 | 44 ms | 100 | 99.9 KB |
| /es/lab/how-it-works/ | 0.67 s | 0.000 | 72 ms | 100 | 100.8 KB |
| /es/lab/work/medi-cal-public-website/ | 0.67 s | 0.000 | 55 ms | 100 | 99.9 KB |
| /es/lab/work/medi-cal-provider-portal/ | 0.69 s | 0.000 | 31 ms | 100 | 99.9 KB |

Budgets (LCP ≤ 2.5 s, CLS ≤ 0.1, TBT ≤ 200 ms): **pass**. Clean build: 19.3 s. web/src: 2356 LOC (1776 without fixtures). Runtime dependencies: 7.
