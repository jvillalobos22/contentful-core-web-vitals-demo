# Measurements: fetch-graphql

2026-12-03 · commit 12747f3 · lighthouse 13.6.0, mobile, simulate throttling, median of 3 runs

| Route | LCP | CLS | TBT | Perf | First-load JS (gzip) |
| --- | --- | --- | --- | --- | --- |
| /lab/ | 0.76 s | 0.000 | 32 ms | 100 | 99.3 KB |
| /lab/how-it-works/ | 0.76 s | 0.000 | 63 ms | 100 | 99.3 KB |
| /lab/work/medi-cal-public-website/ | 0.76 s | 0.000 | 35 ms | 100 | 99.3 KB |
| /lab/work/medi-cal-provider-portal/ | 0.76 s | 0.000 | 33 ms | 100 | 99.3 KB |
| /es/lab/ | 0.76 s | 0.000 | 36 ms | 100 | 99.3 KB |
| /es/lab/how-it-works/ | 0.76 s | 0.000 | 63 ms | 100 | 99.3 KB |
| /es/lab/work/medi-cal-public-website/ | 0.76 s | 0.000 | 37 ms | 100 | 99.3 KB |
| /es/lab/work/medi-cal-provider-portal/ | 0.76 s | 0.000 | 34 ms | 100 | 99.3 KB |

Budgets (LCP ≤ 2.5 s, CLS ≤ 0.1, TBT ≤ 200 ms): **pass**. Clean build: 19.7 s. web/src: 2191 LOC (1694 without fixtures). Runtime dependencies: 5.
