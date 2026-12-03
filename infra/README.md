# infra

AWS infrastructure for the /lab demo, as a CDK v2 (TypeScript) app. Why S3 + CloudFront on the distribution's own `cloudfront.net` name, and why a CodeBuild Rebuild: [ADR 0003](../docs/adr/0003-static-hosting-on-s3-cloudfront-default-domain.md). Layout and test style copy the workout tracker's `infra/`.

Every stack id starts with `LabDemo`, so nothing here collides with the portfolio's or the workout tracker's stacks in the same account. All stacks deploy to `us-east-1`.

## Stacks

| Stack | What it holds | Deployed by |
| --- | --- | --- |
| `LabDemoSiteStack` | Private S3 bucket behind CloudFront (Origin Access Control, HTTPS only), no custom domain. A viewer-request CloudFront Function maps Page URLs to the static export's files ([Page paths](#page-paths)). Caching per [Caching](#caching). Security headers (nosniff, `X-Frame-Options: DENY`, strict-origin-when-cross-origin, HSTS one year). A missing object (403 under OAC, or 404) gets `/404.html` with status 404. A `BucketDeployment` uploads the local `web/dist` on deploy. A monthly cost budget ([Budget alert email](#budget-alert-email)). The Preview's own bucket and distribution, built by the same code, with `X-Robots-Tag: noindex, nofollow` on every response ([Preview path](#preview-path)). Outputs `SiteUrl`, `DistributionDomainName`, `DistributionId`, `BucketName`, `PreviewUrl`, `PreviewDistributionId`, `PreviewBucketName`. | Hand |
| `LabDemoSecretsStack` | Three Secrets Manager secrets, all `RETAIN`: `ContentfulDeliverySecret` (JSON `{"spaceId","deliveryToken"}`, read by the Rebuild), `ContentfulPreviewSecret` (JSON `{"spaceId","previewToken"}`, read by the Preview build only, so the Rebuild can't read drafts), `WebhookSecret` (48 random alphanumerics, generated). Outputs each ARN. | Hand |
| `LabDemoRebuildStack` | The publish and preview paths: the Publish Webhook (a Node 22 Lambda behind a public function URL), the `LabDemoRebuild` CodeBuild project and the `LabDemoPreview` one. Both projects build from a zip of the repo in this stack's versioned `SourceBucket` (default), or GitHub. Every log group keeps 30 days. Outputs `WebhookUrl`, `RebuildProjectName`, `PreviewProjectName`, `SourceArchiveUri`. See [Publish path](#publish-path) and [Preview path](#preview-path). | Hand |
| `LabDemoSiteStack` | Private S3 bucket behind CloudFront (Origin Access Control, HTTPS only), no custom domain. A viewer-request CloudFront Function maps Page URLs to the static export's files ([Page paths](#page-paths)). Caching per [Caching](#caching). Security headers (nosniff, `X-Frame-Options: DENY`, strict-origin-when-cross-origin, HSTS one year). A missing object (403 under OAC, or 404) gets `/404.html` with status 404. `/rum` goes to the Field Vitals Lambda ([Field Vitals](#field-vitals)). A `BucketDeployment` uploads the local `web/dist` on deploy. A monthly cost budget ([Budget alert email](#budget-alert-email)). Outputs `SiteUrl`, `DistributionDomainName`, `DistributionId`, `BucketName`. | Hand |
| `LabDemoSecretsStack` | Three Secrets Manager secrets, all `RETAIN`: `ContentfulDeliverySecret` (JSON `{"spaceId","deliveryToken"}`, read by the Rebuild), `ContentfulPreviewSecret` (the Preview API token, read by nothing yet; kept apart so the Rebuild can't read drafts), `WebhookSecret` (48 random alphanumerics, generated). Outputs each ARN. | Hand |
| `LabDemoRebuildStack` | The publish path: the Publish Webhook (a Node 22 Lambda behind a public function URL) and the `LabDemoRebuild` CodeBuild project. Source is a zip of the repo in this stack's versioned `SourceBucket` (default), or GitHub. Both log groups keep 30 days. Outputs `WebhookUrl`, `RebuildProjectName`, `SourceArchiveUri`. See [Publish path](#publish-path). | Hand |
| `LabDemoGithubOidcStack` | The `labdemo-github-deploy` role a later CI deploys with. It trusts only `main` of `jvillalobos22/contentful-page-builder-demo`, by GitHub's immutable OIDC subject, and may only assume the CDK bootstrap roles. It imports the account's existing GitHub OIDC provider (the workout tracker's `GithubOidcStack` owns it; an account has one per URL). The repo id is `0` until the repo exists on GitHub, so nothing can assume the role yet ([OIDC subject](#oidc-subject)). | Hand, once CI exists |

`lib/app.test.ts` locks the stack names, and `lib/site-stack.test.ts` locks the live distribution's logical id: a replaced distribution moves the site to a new `cloudfront.net` name.

### Page paths

Next's static export uses `trailingSlash: true` (`web/next.config.ts`), so every Page is `<route>/index.html` and the site's links, canonicals and hreflang end in `/`. S3 has no index lookup behind OAC, so `lib/page-path-function.js` (a `cloudfront-js-2.0` function on the default behaviour's viewer request) does it ([ADR 0004](../docs/adr/0004-page-urls-end-in-a-slash.md)):

- `/`, `/lab/`, `/es/lab/work/foo/` → rewritten to `<uri>index.html`
- `/lab`, `/es/lab/work/foo` → 301 to the same path with a trailing `/`, query string kept
- a path whose last segment has a `.` (`/_next/static/...`, `/404.html`, `/favicon.ico`) passes through unchanged.

`lib/page-path-function.test.ts` evaluates the file the way CloudFront does, and checks that every HTML file in `web/dist` (or a recorded file list when there is no build) is served from its clean URL.

### Caching

CloudFront sets `Cache-Control`, so neither the deployment nor a Rebuild's `aws s3 sync` sets per-file headers:

- `_next/static/*` (content-hashed): `public, max-age=31536000, immutable`, at the edge for a year.
- Everything else (Pages, RSC `.txt` payloads, icons): `no-cache` in the browser, at the edge for at most 5 minutes. Each Rebuild invalidates `/*`, so the TTL only bounds staleness when something writes the bucket without invalidating.

## Field Vitals

Real visits report LCP, INP and CLS ([ADR 0006](../docs/adr/0006-field-vitals-through-a-same-origin-beacon-and-emf.md)). Each page loads web-vitals after hydration and, when hidden, beacons `{"p":"/es/lab/how-it-works/","LCP":684,"INP":48,"CLS":0.0123}` to `/rum` on the same distribution. That behaviour forwards no cookies, query strings or viewer headers, caches nothing, and goes to the `FieldVitals` Lambda (`lib/field-vitals.ts`, `lambda/field-vitals.ts`, reserved concurrency 2, logs kept 90 days). It answers `204`, or `400` for anything that isn't a beacon for a `/lab` or `/es/lab` path, `413` over 1 KB, `405` for a method other than POST. A valid beacon becomes one Embedded Metric Format line: metrics `LCP` and `INP` (Milliseconds) and `CLS` (None) in the `LabDemo/FieldVitals` namespace, dimension `Route` (`/lab/`, `/lab/[slug]/` or `/lab/work/[slug]/`, Locale dropped), plus the exact `path`.

The sample rate is `NEXT_PUBLIC_FIELD_VITALS_SAMPLE_RATE` (0 to 1, default 1) at build time: set it in the Rebuild's environment to lower it.

**p75 per Route** (CloudWatch metrics, 15 months), e.g. LCP on Pages over the last week:

```sh
aws cloudwatch get-metric-statistics --namespace LabDemo/FieldVitals --metric-name LCP \
  --dimensions Name=Route,Value=/lab/[slug]/ --extended-statistics p75 --period 604800 \
  --start-time "$(date -u -d '7 days ago' +%FT%TZ)" --end-time "$(date -u +%FT%TZ)"
```

In the console: CloudWatch → Metrics → `LabDemo/FieldVitals` → `Route`, pick the three metrics, statistic `p75`, period 1 day or 1 week. Metrics Insights (`SELECT …`) has no percentiles, so use the statistic, not a query. `SampleCount` is the number of beacons behind each p75.

**p75 per path** (Logs Insights on the `FieldVitals` log group, 90 days):

```
filter ispresent(Route)
| stats count(LCP) as lcp_n, pct(LCP, 75) as lcp_p75,
        count(INP) as inp_n, pct(INP, 75) as inp_p75,
        count(CLS) as cls_n, pct(CLS, 75) as cls_p75
  by path
| sort lcp_n desc
```

Replace `by path` with `by Route` for the Route view over the same window. Quote a p75 only next to its count: a portfolio gets few visits (docs/plan.md, "Be honest about field data").

No CloudWatch dashboard is defined: the account's first three are free and this demo would not be the only one, so a fourth costs $3 a month to show what the two queries above show.

Cost (estimated): Lambda, CloudFront requests and log ingestion are under a cent a month at 10,000 page views. Custom metrics are 3 Routes × 3 metrics = 9, billed only for the hours they receive data, at most $2.70 a month, and within the free tier's 10 together with the Rebuild's `PublishToLiveSeconds`. The Route dimension has three values whatever a beacon claims, so forged beacons cannot add metrics.

**Deploy note.** Reserved concurrency needs 10 unreserved executions left in the account. A new account whose total Lambda concurrency is 10 fails the deploy with `ReservedConcurrentExecutions ... below its minimum value`; request a higher quota (Service Quotas → Lambda → Concurrent executions) first.

## Publish path

1. An editor publishes (or unpublishes) an entry or asset in Contentful.
2. The Contentful webhook POSTs to `WebhookUrl` with the header `x-lab-webhook-secret: <WebhookSecret>`.
3. The Publish Webhook (`lambda/publish-webhook.ts`) answers `401` for a missing or wrong secret (compared in constant time). For `*.publish` or `*.unpublish` it asks the live `RebuildTrigger` for a Rebuild and answers `202 {"target":"live","status":"started"|"coalesced","buildId"}`. Draft topics go to the Preview ([Preview path](#preview-path)). Any other topic gets `202 {"ignored":true}`.
4. The CodeBuild trigger (`lambda/codebuild-rebuild-trigger.ts`) debounces:
   - If one of the project's 5 newest builds is `IN_PROGRESS` and still before the `BUILD` phase (queued, provisioning, downloading source, `npm ci`), it hasn't fetched content yet, so the publish is **coalesced** into it and nothing starts.
   - Otherwise it calls `StartBuild` with the idempotency token `<project name>-<10 s window>`. Concurrent invocations in the same window get the same build back from CodeBuild, so a burst that all missed the first check still starts one build.
   - A build already in `BUILD` or later may have fetched content before this publish, so a second build starts beside it. The newer build finishes last.
5. The Rebuild (buildspec inline in `lib/rebuild-buildspec.ts`) runs `npm ci`, `npm run build` with `CONTENTFUL_SPACE_ID` and `CONTENTFUL_DELIVERY_TOKEN` from the delivery secret, syncs `web/dist/_next/static` (never deleted, so old tabs keep their chunks), then syncs the rest with `--delete` (an unpublished Page disappears), invalidates `/*`, waits for the invalidation, and prints and puts `PublishToLiveSeconds` in the `LabDemo/Rebuild` CloudWatch namespace.

`PUBLISHED_AT` is the start of the 10 s window, not the exact receive time (a StartBuild token must carry identical parameters), and the invalidation waiter polls every 20 s, so the figure overstates by up to about 30 s. The Lambda logs the exact receive time next to the build id for a precise comparison.

The webhook knows nothing about CodeBuild beyond its two `RebuildTrigger`s. A GitHub Actions `repository_dispatch` or CodePipeline variant replaces `codebuild-rebuild-trigger.ts` and the `codebuild:*` grant, and keeps the handler and its tests.

## Preview path

The Preview is a second static build of the site from Contentful drafts, on its own noindex distribution. Why it is a static build started by saves, and not server rendering: [ADR 0005](../docs/adr/0005-preview-is-a-static-build-started-by-draft-saves.md).

1. An editor changes a draft. The Contentful web app sends `auto_save` as they type; the API sends `save`. Archive, unarchive and delete count too, because they apply only to unpublished entries.
2. The same Contentful webhook POSTs to `WebhookUrl` with the same secret header.
3. The Publish Webhook asks the Preview `RebuildTrigger` for a build and answers `202 {"target":"preview","status":"started"|"coalesced","buildId"}`. The trigger debounces exactly like the Rebuild's, on the `LabDemoPreview` project only: a burst of auto-saves becomes one build, and a save never folds into a waiting Rebuild.
4. The Preview build runs the Rebuild's buildspec with `NEXT_PUBLIC_PREVIEW=1`, and `CONTENTFUL_SPACE_ID` and `CONTENTFUL_PREVIEW_TOKEN` from the preview secret. The Contentful Source reads `preview.contentful.com`. Every page gets a noindex robots meta, and an Unknown Section shows a warning. The build syncs to the Preview bucket, invalidates the Preview distribution and waits for it. It reports no `PublishToLiveSeconds`: the buildspec skips the metric without `METRIC_NAMESPACE`.
5. The editor clicks **Open preview** in the entry's sidebar ([step 8 of Deploy](#deploy)). The page shows the draft once the build is done, about 2–4 minutes after the last save (estimated, like the Rebuild's). Pages are `no-cache` in the browser, so a reload after the build shows it.

IAM keeps the two builds apart, and `lib/rebuild-stack.test.ts` checks it: `LabDemoRebuild` reads only the delivery secret, and writes and invalidates only the live site. `LabDemoPreview` reads only the preview secret, and writes and invalidates only the Preview. Neither role names the other's secret, bucket or distribution.

## Budget alert email

The address is kept out of the repo. `lib/app.ts` reads it from, in order:

1. the `BUDGET_ALERT_EMAIL` environment variable, or
2. CDK context: `npx cdk synth -c budgetAlertEmail=you@example.com`.

Synthesis fails with a clear error if neither is set. The budget is $10/month, alerting at 80% and 100% of actual spend and when the forecast passes 100%. It is **account-wide**: it counts the portfolio and the workout tracker too, so raise `monthlyBudgetUsd` in `lib/site-stack.ts` if the account already spends near $10. A cost-allocation-tag filter (every resource here is tagged `project=lab-demo`) would scope it to this demo, but a tag that isn't activated in Billing silently matches $0, so it is left out.

## Deploy

Needs admin credentials for the account (the `default` profile). Nothing here has been deployed yet.

1. At the repo root, install and build the site (synth packages `web/dist`). Build with the real Contentful tokens if they exist, or the deploy uploads the Fixture Source's pages until the first Rebuild:

   ```sh
   npm install
   npm run build
   ```

2. From `infra/`, bootstrap CDK in the account (skip if the workout tracker already did):

   ```sh
   npx cdk bootstrap aws://<account-id>/us-east-1
   ```

3. Deploy the secrets, site and rebuild stacks with the budget email:

   ```sh
   export BUDGET_ALERT_EMAIL=you@example.com
   npx cdk deploy LabDemoSecretsStack LabDemoSiteStack LabDemoRebuildStack
   ```

4. Put the Contentful values (from Contentful: Settings → API keys) into the secrets. ARNs are the `LabDemoSecretsStack` outputs:

   ```sh
   aws secretsmanager put-secret-value --secret-id <ContentfulDeliverySecretArn> \
     --secret-string '{"spaceId":"<space-id>","deliveryToken":"<delivery-token>"}'
   aws secretsmanager put-secret-value --secret-id <ContentfulPreviewSecretArn> \
     --secret-string '{"spaceId":"<space-id>","previewToken":"<preview-token>"}'
   ```

5. Upload the repo for the Rebuild (`SourceArchiveUri` output). Repeat after every code change: the Rebuild builds whatever zip was uploaded last.

   ```sh
   git archive --format=zip -o /tmp/source.zip HEAD
   aws s3 cp /tmp/source.zip <SourceArchiveUri>
   ```

6. Start one Rebuild and one Preview build by hand to check them end to end (neither reports a publish→live figure without `PUBLISHED_AT`). Until the first Preview build, the Preview distribution answers 404:

   ```sh
   aws codebuild start-build --project-name LabDemoRebuild
   aws codebuild start-build --project-name LabDemoPreview
   ```

7. Wire the Contentful webhook (Settings → Webhooks → Add webhook):
   - URL: the `WebhookUrl` output, method `POST`.
   - Triggers: Entry and Asset, `Publish`, `Unpublish`, `Auto save`, `Save`, `Archive`, `Unarchive` and `Delete`. The first two start a Rebuild; the rest start a Preview build.
   - Headers: add a secret header `x-lab-webhook-secret` with the value from
     `aws secretsmanager get-secret-value --secret-id <WebhookSecretArn> --query SecretString --output text`.
   - Content type: the default.

8. Add the Preview to Contentful (Settings → Content preview → Add content preview), with the `PreviewUrl` output's origin as `<preview>`:
   - Page: `https://<preview>/lab/{entry.fields.slug}/`, and a second platform for Spanish with `https://<preview>/es/lab/{entry.fields.slug}/`.
   - Case Study: `https://<preview>/lab/work/{entry.fields.slug}/` (and `/es/lab/work/...` for Spanish).

   The landing Page (slug `lab`) is the exception: its link opens `/lab/lab/`, a 404. Open `PreviewUrl` for it instead.

9. Publish an entry, then read the result in the build log (`PUBLISH_TO_LIVE_SECONDS=`) or the `LabDemo/Rebuild` → `PublishToLiveSeconds` metric. Edit a draft, wait for the `LabDemoPreview` build, and click **Open preview**.

### Redeploying LabDemoSiteStack

`cdk deploy LabDemoSiteStack` uploads the local `web/dist` and invalidates the site, which overwrites the last Rebuild with whatever was built locally. Start a Rebuild afterwards (step 6) unless the local build used the real tokens. It never writes the Preview bucket.

### Moving the source to GitHub

Once the repo is on GitHub, connect CodeBuild to GitHub once in the console (CodeBuild → Settings → Source providers), set `source` in `lib/app.ts` to `{ kind: "github", owner: "jvillalobos22", repo: "contentful-page-builder-demo", branch: "main" }`, and redeploy `LabDemoRebuildStack`. Step 5 goes away. The source bucket is retained; delete it by hand.

## OIDC subject

The deploy role matches GitHub's immutable subject format, `repo:<owner>@<owner-id>/<repo>@<repo-id>:ref:refs/heads/main`, like the workout tracker. Once the repo is on GitHub:

```sh
gh api repos/jvillalobos22/contentful-page-builder-demo --jq '.owner.id, .id'
gh api repos/jvillalobos22/contentful-page-builder-demo/actions/oidc/customization/sub
# expect "use_immutable_subject":true and a sub_claim_prefix with both @<id> parts
```

Put the repo id into `lib/app.ts`, then `npx cdk deploy LabDemoGithubOidcStack`. If the repo reports `use_immutable_subject: false`, GitHub issues the subject without the `@<id>` parts, and `githubBranchSubject` must change to match it.

## Everyday commands

From `infra/`, with the budget alert email supplied:

- `npx cdk synth`: render the templates. Needs no AWS credentials. Without `web/dist`, pass `-c siteDir=<dir with an index.html>`.
- `npx cdk diff`: compare against what is deployed (needs credentials).
- `npm test`: CDK assertion tests, the page path function test and the Publish Webhook tests. Assertion tests build the real app from `lib/app.ts` with a stand-in for `web/dist` and no Lambda bundling.
- `npm run typecheck`.

`cdk.json` runs the app with `node --import tsx bin/infra.ts`, so every `cdk` command needs `npm install` first.

## Cleanup

`cdk destroy` leaves the site bucket, the Preview bucket, the source bucket and the three secrets (all `RETAIN`). Delete them by hand if the demo is retired.
