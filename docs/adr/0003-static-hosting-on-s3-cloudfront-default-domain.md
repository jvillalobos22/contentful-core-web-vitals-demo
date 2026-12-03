# The /lab site is served from a private S3 bucket behind CloudFront, on the distribution's own domain for now

> The page-path mapping below (`/lab` → `lab.html`, `trailingSlash: false`) is superseded by [ADR 0004](0004-page-urls-end-in-a-slash.md). The rest stands.

The statically exported site (`web/dist`) lives in a private S3 bucket that only CloudFront reads, through Origin Access Control. It is served at the distribution's generated `dxxxx.cloudfront.net` name, with no Route 53 record, no ACM certificate and no change to the `juanvillalobos.me` zone. A viewer-request CloudFront Function maps Page URLs (`/lab/how-it-works`) to the export's files (`lab/how-it-works.html`). Content-hashed `_next/static/*` is immutable for a year. Pages are `no-cache` in the browser and kept at the edge for at most 5 minutes, and every Rebuild invalidates `/*`. All of it is defined in CDK under `infra/`, as stacks prefixed `LabDemo` in `us-east-1`.

Why: the plan keeps the demo a static export (docs/plan.md, "How the site renders"), so visitors never call Contentful and pages stay fast. The owner's site already runs on S3 + CloudFront from CDK (juanton-dev-portfolio), so the demo shows the same stack done carefully. Whether the demo ends up at `juanvillalobos.me/lab` or on a subdomain is still an open question in the plan. The default domain works for both answers and touches nothing the portfolio owns.

## Considered options

- *Public S3 website endpoint, as the portfolio's `DevopsStack` does.* It handles `index.html` lookups for free, but the bucket must be public and the endpoint is HTTP only. OAC with a private bucket and a small function is the current AWS default.
- *Distribution-wide error responses mapping 403/404 to `index.html`, as SPAs do.* This is a multi-page export, so an unknown path should get the real 404 page with status 404, not the landing Page. The distribution maps 403 and 404 to `/404.html` with status 404, which is safe here because nothing else (no API) sits behind the distribution.
- *`trailingSlash: true` in Next, so every Page is `<path>/index.html`.* That would need the same kind of rewrite, and `trailingSlash: false` gives cleaner URLs. The function assumes `false`, and a switch must change it (infra/README.md).
- *A custom domain now (subdomain zone, ACM, alias records, as the workout tracker's ADR 0006 does).* Blocked on the open subdomain-or-path question, and an `/lab` path would mean changing the portfolio's distribution, which this repo must not own. Easy to add later: a certificate and aliases on the same distribution keep its logical id.
- *Amplify Hosting or OpenNext on Lambda.* They bring live preview and on-demand revalidation, at the cost of more moving parts and spend. The plan chose a static preview site instead.

## Consequences

- The distribution's logical id is locked by a test: a replaced distribution gets a new `cloudfront.net` name, and the webhook docs, links and measurements point at the current one.
- The site bucket is `RETAIN`. Its content can be rebuilt, but a stack delete shouldn't fail on a non-empty bucket or need an auto-delete custom resource.
- `cdk deploy LabDemoSiteStack` uploads the local `web/dist` and overwrites the last Rebuild. The README says to start a Rebuild afterwards.
- The monthly budget alarm is account-wide (the portfolio and the tracker count too), at $10. A tag filter would scope it, but it silently reads $0 until the tag is activated in Billing.
- Moving to a custom domain later needs a new ADR that supersedes the "default domain" part of this one.
