# infra

AWS infrastructure for the /lab demo, as a CDK v2 (TypeScript) app. Why S3 + CloudFront on the distribution's own `cloudfront.net` name: [ADR 0003](../docs/adr/0003-static-hosting-on-s3-cloudfront-default-domain.md). This branch runs the Rebuild as a CodePipeline; how it compares with the CodeBuild variant: [measurements/rebuild-codepipeline.md](../measurements/rebuild-codepipeline.md). Layout and test style copy the workout tracker's `infra/`.

Every stack id starts with `LabDemo`, so nothing here collides with the portfolio's or the workout tracker's stacks in the same account. All stacks deploy to `us-east-1`.

## Stacks

| Stack | What it holds | Deployed by |
| --- | --- | --- |
| `LabDemoSiteStack` | Private S3 bucket behind CloudFront (Origin Access Control, HTTPS only), no custom domain. A viewer-request CloudFront Function maps Page URLs to the static export's files ([Page paths](#page-paths)). Caching per [Caching](#caching). Security headers (nosniff, `X-Frame-Options: DENY`, strict-origin-when-cross-origin, HSTS one year). A missing object (403 under OAC, or 404) gets `/404.html` with status 404. A `BucketDeployment` uploads the local `web/dist` on deploy. A monthly cost budget ([Budget alert email](#budget-alert-email)). Outputs `SiteUrl`, `DistributionDomainName`, `DistributionId`, `BucketName`. | Hand |
| `LabDemoSecretsStack` | Three Secrets Manager secrets, all `RETAIN`: `ContentfulDeliverySecret` (JSON `{"spaceId","deliveryToken"}`, read by the Rebuild), `ContentfulPreviewSecret` (the Preview API token, read by nothing yet; kept apart so the Rebuild can't read drafts), `WebhookSecret` (48 random alphanumerics, generated). Outputs each ARN. | Hand |
| `LabDemoRebuildStack` | The publish path: the Publish Webhook (a Node 22 Lambda behind a public function URL) and the `LabDemoRebuild` V2 CodePipeline (Source → Build → Deploy, two CodeBuild projects). Source is a zip of the repo in this stack's versioned `SourceBucket` (default; an upload runs the pipeline), or GitHub through a CodeStar connection (a push runs it). Both log groups keep 30 days. Outputs `WebhookUrl`, `RebuildPipelineName`, `SourceArchiveUri`. See [Publish path](#publish-path). | Hand |
| `LabDemoGithubOidcStack` | The `labdemo-github-deploy` role a later CI deploys with. It trusts only `main` of `jvillalobos22/contentful-page-builder-demo`, by GitHub's immutable OIDC subject, and may only assume the CDK bootstrap roles. It imports the account's existing GitHub OIDC provider (the workout tracker's `GithubOidcStack` owns it; an account has one per URL). The repo id is `0` until the repo exists on GitHub, so nothing can assume the role yet ([OIDC subject](#oidc-subject)). | Hand, once CI exists |

`lib/app.test.ts` locks the stack names, and `lib/site-stack.test.ts` locks the distribution's logical id: a replaced distribution moves the site to a new `cloudfront.net` name.

### Page paths

Next's static export with `trailingSlash: false` writes `/lab` as `lab.html` and `/lab/how-it-works` as `lab/how-it-works.html`. S3 has no index or extension lookup behind OAC, so `lib/page-path-function.js` (a `cloudfront-js-2.0` function on the default behaviour's viewer request) rewrites the URI:

- `/` → `/index.html`
- `/lab` and `/lab/` → `/lab.html`
- `/es/lab/work/foo` → `/es/lab/work/foo.html`
- a path whose last segment has a `.` (`/_next/static/...`, `/lab.txt`, `/favicon.ico`) passes through unchanged.

If the web workspace switches to `trailingSlash: true`, this function must map to `<path>/index.html` instead. `lib/page-path-function.test.ts` evaluates the file the way CloudFront does.

### Caching

CloudFront sets `Cache-Control`, so neither the deployment nor a Rebuild's `aws s3 sync` sets per-file headers:

- `_next/static/*` (content-hashed): `public, max-age=31536000, immutable`, at the edge for a year.
- Everything else (Pages, RSC `.txt` payloads, icons): `no-cache` in the browser, at the edge for at most 5 minutes. Each Rebuild invalidates `/*`, so the TTL only bounds staleness when something writes the bucket without invalidating.

## Publish path

1. An editor publishes (or unpublishes) an entry or asset in Contentful.
2. The Contentful webhook POSTs to `WebhookUrl` with the header `x-lab-webhook-secret: <WebhookSecret>`.
3. The Publish Webhook (`lambda/publish-webhook.ts`) answers `401` for a missing or wrong secret (compared in constant time), `202 {"ignored":true}` for any topic other than `*.publish` or `*.unpublish`, and otherwise asks its `RebuildTrigger` for a Rebuild and answers `202 {"status":"started","buildId":"<pipeline execution id>"}`.
4. The pipeline trigger (`lambda/pipeline-rebuild-trigger.ts`) calls `StartPipelineExecution` on `LabDemoRebuild` once per publish, with the pipeline variable `PUBLISHED_AT` set to the receive time in epoch seconds.
5. The pipeline runs in **SUPERSEDED** mode. CodePipeline supersedes an execution only between stages, never mid-stage: an execution waiting to enter Build or Deploy is replaced by any newer one. A burst of publishes runs at most two Builds (the one already running and the newest waiting one), and the newest content deploys last. QUEUED would run one full Build per publish, in order, so the last publish of a burst of N would wait about N Builds.
6. **Source** takes the latest `source.zip` (or the branch head on GitHub). **Build** (`BUILD_BUILDSPEC` in `lib/rebuild-buildspec.ts`) runs `npm ci` and `npm run build` with `CONTENTFUL_SPACE_ID` and `CONTENTFUL_DELIVERY_TOKEN` from the delivery secret, and hands `web/dist` on as an artifact. **Deploy** (`DEPLOY_BUILDSPEC`) syncs `_next/static` (never deleted, so old tabs keep their chunks), then the rest with `--delete` (an unpublished Page disappears), invalidates `/*`, waits for the invalidation, and prints and puts `PublishToLiveSeconds` in the `LabDemo/Rebuild` CloudWatch namespace unless `PUBLISHED_AT` is `0`.

The same pipeline deploys code. Uploading `source.zip` sends an S3 EventBridge event, and the `SourceUploadRule` starts an execution with `PUBLISHED_AT` left at `0`. With a GitHub source, a push to the branch starts it instead.

Only Build can read the Contentful token, and it writes nothing but pipeline artifacts. Only Deploy can write the site bucket and invalidate the distribution, and it holds no secret.

The invalidation waiter polls every 20 s, so the publish→live figure overstates by up to 20 s. The Lambda logs the exact receive time next to the execution id.

The webhook knows nothing about CodePipeline beyond `RebuildTrigger`.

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
     --secret-string '<preview-token>'
   ```

5. Upload the repo (`SourceArchiveUri` output). The upload itself runs the pipeline, so this is also how code changes deploy: repeat it after every change. The first execution, started when the stack is created, fails at Source because no zip exists yet; that is expected.

   ```sh
   git archive --format=zip -o /tmp/source.zip HEAD
   aws s3 cp /tmp/source.zip <SourceArchiveUri>
   ```

6. Watch that execution end to end (it reports no publish→live figure, since `PUBLISHED_AT` is `0`). To start one by hand:

   ```sh
   aws codepipeline start-pipeline-execution --name LabDemoRebuild
   ```

7. Wire the Contentful webhook (Settings → Webhooks → Add webhook):
   - URL: the `WebhookUrl` output, method `POST`.
   - Triggers: Entry and Asset, `Publish` and `Unpublish`.
   - Headers: add a secret header `x-lab-webhook-secret` with the value from
     `aws secretsmanager get-secret-value --secret-id <WebhookSecretArn> --query SecretString --output text`.
   - Content type: the default.

8. Publish an entry, then read the result in the Deploy action's log (`PUBLISH_TO_LIVE_SECONDS=`) or the `LabDemo/Rebuild` → `PublishToLiveSeconds` metric.

### Redeploying LabDemoSiteStack

`cdk deploy LabDemoSiteStack` uploads the local `web/dist` and invalidates the site, which overwrites the last Rebuild with whatever was built locally. Start a Rebuild afterwards (step 6) unless the local build used the real tokens.

### Moving the source to GitHub

Once the repo is on GitHub, create a GitHub connection once in the console (Developer Tools → Settings → Connections) and approve it, set `source` in `lib/app.ts` to `{ kind: "github", connectionArn: "<connection ARN>", owner: "jvillalobos22", repo: "contentful-page-builder-demo", branch: "main" }`, and redeploy `LabDemoRebuildStack`. Step 5 goes away: a push to `main` runs the pipeline. The source bucket is retained; delete it by hand.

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

`cdk destroy` leaves the site bucket, the source bucket, the pipeline's artifact bucket and the three secrets (all `RETAIN`). Delete them by hand if the demo is retired.
