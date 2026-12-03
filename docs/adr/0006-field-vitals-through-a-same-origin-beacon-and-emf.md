# Field Vitals are sent with web-vitals and sendBeacon to a same-origin /rum Lambda that logs CloudWatch EMF

> Numbered 0006, leaving 0005 free: another branch (the Preview site) was in flight when this was written and may take the next number.

Every page reports LCP, INP and CLS from real visits. A `"use client"` `FieldVitals` component in the root layout imports `web/src/lib/field-vitals.ts` in `useEffect`, after hydration. That module runs web-vitals 6.2.3 without attribution and, each time the page is hidden, sends `{"p":"<path>","LCP":…,"INP":…,"CLS":…}` with `navigator.sendBeacon` to `/rum`. `/rum` is a behaviour on the site's own CloudFront distribution whose origin is a Lambda function URL (`infra/lib/field-vitals.ts`). The Lambda (`infra/lambda/field-vitals.ts`) rejects anything that is not a beacon (400, or 413 over 1 KB), clamps each value, and writes one CloudWatch Embedded Metric Format line: metrics `LCP`, `INP`, `CLS` in `LabDemo/FieldVitals` with one dimension, `Route` (`/lab/`, `/lab/[slug]/`, `/lab/work/[slug]/`), and the exact path as a log field. p75 per Route is a CloudWatch statistic; p75 per path is a Logs Insights query (infra/README.md, "Field Vitals").

Why: the plan asks for field INP, LCP and CLS at p75 (docs/plan.md, "What to measure for page speed") while keeping the site near zero JavaScript beyond the Next.js runtime. This adds 589 B gzip of first-load JS per route and a 3,238 B chunk after hydration, and LCP and TBT stay within noise (`measurements/field-vitals-before-after.md`).

## Considered options

- *CloudWatch RUM web client.* 43.4 KB gzip from the CDN (90.0 KB bundled from npm), three extra origins per visit (CDN, Cognito Identity, the RUM data plane), session cookies by default, and an app monitor plus a Cognito identity pool to run. It collects much more than this demo needs.
- *A Lambda function URL called directly.* Cross-origin: a CORS configuration, and a DNS, TCP and TLS setup to a second origin on every visit that sends a beacon. Same-origin `/rum` avoids both.
- *API Gateway in front of the Lambda.* Throttling and validation it would add are done by the Lambda's reserved concurrency and parser for less infrastructure and cost.
- *Origin Access Control on the function URL.* CloudFront signs a POST to a Lambda origin only if the viewer sends the body's SHA-256 in `x-amz-content-sha256`, and `sendBeacon` cannot set headers. The URL is public (auth NONE) and accepts exactly what `/rum` accepts.
- *Path as the metric dimension.* Every made-up path in a forged beacon would create three custom metrics at $0.30 a month each. Three Routes cap the metric count at 9; the path stays in the log line.
- *web-vitals as an inline or external module script instead of a client component.* No React involvement, but the file would sit outside `_next/static/` (revalidated on every view) or need its own build step and behaviour. The client component costs 589 B first-load and keeps the chunk content-hashed and cached for a year.
- *Next.js `useReportWebVitals`.* It is a hook imported statically into a client component, so Next's bundled web-vitals becomes first-load JS on every route instead of a chunk fetched after hydration.

## Consequences

- `CODING_STANDARDS.md`'s first-`"use client"` rule is met by the Measurement above; `FieldVitals` renders nothing and is not a Section.
- The sample rate is `NEXT_PUBLIC_FIELD_VITALS_SAMPLE_RATE` at build time (0 to 1, default 1: a low-traffic site keeps every visit).
- No cookies, no IP, no user agent, no id: CloudFront forwards no viewer headers, cookies or query strings to `/rum`, the beacon holds only the path and three numbers, and the Lambda logs nothing else. A path outside `/lab` or `/es/lab` (including one with a query string) is rejected.
- Reserved concurrency of 2 throttles a flood (429, which `sendBeacon` ignores). An account must keep 10 unreserved executions, so a new account with a 10-execution total cannot deploy this until its Lambda concurrency quota is raised.
- Field logs keep 90 days, metrics 15 months.
- Field p75 is quoted only once a Route has enough beacons to mean something (docs/plan.md, "Be honest about field data"); the README's query returns the count next to each p75.
- The local e2e server has no `/rum`, so beacons there get a 404; e2e intercepts them with `page.route`.
