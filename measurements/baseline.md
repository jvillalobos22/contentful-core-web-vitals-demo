# Measurements: baseline

2026-12-02 · commit c47afc6 · lighthouse 13.6.0, mobile, simulate throttling, median of 3 runs

| Route | LCP | CLS | TBT | Perf | First-load JS (gzip) |
| --- | --- | --- | --- | --- | --- |
| /lab/ | 0.76 s | 0.000 | 36 ms | 100 | 99.5 KB |
| /lab/how-it-works/ | 0.76 s | 0.000 | 62 ms | 100 | 99.5 KB |
| /lab/work/medi-cal-public-website/ | 0.76 s | 0.000 | 38 ms | 100 | 99.5 KB |
| /lab/work/medi-cal-provider-portal/ | 0.76 s | 0.000 | 33 ms | 100 | 99.5 KB |
| /es/lab/ | 0.76 s | 0.000 | 33 ms | 100 | 99.5 KB |
| /es/lab/how-it-works/ | 0.76 s | 0.000 | 73 ms | 100 | 99.5 KB |
| /es/lab/work/medi-cal-public-website/ | 0.76 s | 0.000 | 35 ms | 100 | 99.5 KB |
| /es/lab/work/medi-cal-provider-portal/ | 0.76 s | 0.000 | 39 ms | 100 | 99.5 KB |

Budgets (LCP ≤ 2.5 s, CLS ≤ 0.1, TBT ≤ 200 ms): **pass**. Clean build: 17.7 s. web/src: 1827 LOC (1330 without fixtures). Runtime dependencies: 5.
