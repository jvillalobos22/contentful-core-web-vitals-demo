# infra

AWS infrastructure for the /lab demo, as a CDK v2 (TypeScript) app. Why S3 + CloudFront on the distribution's own `cloudfront.net` name: [ADR 0003](../docs/adr/0003-static-hosting-on-s3-cloudfront-default-domain.md). Layout and test style copy the workout tracker's `infra/`.

Every stack id starts with `LabDemo`, so nothing here collides with the portfolio's or the workout tracker's stacks in the same account. All stacks deploy to `us-east-1`.

## Stacks

| Stack | What it holds | Deployed by |
| --- | --- | --- |
| `LabDemoSiteStack` | Private S3 bucket behind CloudFront (Origin Access Control, HTTPS only), no custom domain. A viewer-request CloudFront Function maps Page URLs to the static export's files ([Page paths](#page-paths)). Caching per [Caching](#caching). Security headers (nosniff, `X-Frame-Options: DENY`, strict-origin-when-cross-origin, HSTS one year). A missing object (403 under OAC, or 404) gets `/404.html` with status 404. A `BucketDeployment` uploads the local `web/dist` on deploy. A monthly cost budget ([Budget alert email](#budget-alert-email)). Outputs `SiteUrl`, `DistributionDomainName`, `DistributionId`, `BucketName`. | Hand |
| `LabDemoSecretsStack` | Three Secrets Manager secrets, all `RETAIN`: `ContentfulPreviewSecret` (the Preview API token, read by nothing yet), `WebhookSecret` (48 random alphanumerics, generated), `GithubDispatchToken` (a fine-grained GitHub token the Publish Webhook sends `repository_dispatch` with). The delivery token isn't here: the Rebuild runs in GitHub Actions and reads it from the repo's Actions secrets. Outputs each ARN. | Hand |
| `LabDemoRebuildStack` | The AWS half of the publish path: the Publish Webhook (a Node 22 Lambda behind a public function URL) that sends a `repository_dispatch` to GitHub. Its log group keeps 30 days. Outputs `WebhookUrl`. The Rebuild itself is `.github/workflows/rebuild.yml`. See [Publish path](#publish-path). | Hand |
| `LabDemoGithubOidcStack` | The `labdemo-github-deploy` role the Rebuild workflow (and a later CI) deploys with. It trusts only `main` of `jvillalobos22/contentful-page-builder-demo`, by GitHub's immutable OIDC subject. It may assume the CDK bootstrap roles, list the site bucket, put and delete its objects, and create and read invalidations on this distribution; nothing else. It imports the account's existing GitHub OIDC provider (the workout tracker's `GithubOidcStack` owns it; an account has one per URL). The repo id is `0` until the repo exists on GitHub, so nothing can assume the role yet ([OIDC subject](#oidc-subject)). | Hand, after `LabDemoSiteStack` |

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
3. The Publish Webhook (`lambda/publish-webhook.ts`) answers `401` for a missing or wrong secret (compared in constant time), `202 {"ignored":true}` for any topic other than `*.publish` or `*.unpublish`, and otherwise asks its `RebuildTrigger` for a Rebuild and answers `202 {"status":"dispatched","buildId":"publish-<epoch ms>"}`.
4. The GitHub trigger (`lambda/github-dispatch-rebuild-trigger.ts`) POSTs `/repos/jvillalobos22/contentful-page-builder-demo/dispatches` with `event_type: contentful-publish` and `client_payload: {dispatch_id, published_at, topic}`, using the token in `GithubDispatchToken`, read fresh on every dispatch so a replaced token works without a redeploy. GitHub answers 204 with no run id; the run's name carries `dispatch_id`.
5. The Rebuild (`.github/workflows/rebuild.yml`) runs `npm ci`, `npm run build` with `CONTENTFUL_SPACE_ID` and `CONTENTFUL_DELIVERY_TOKEN` from Actions secrets, signs in to AWS with the OIDC deploy role, syncs `web/dist/_next/static` (never deleted, so old tabs keep their chunks), then syncs the rest with `--delete` (an unpublished Page disappears), invalidates `/*`, waits for the invalidation, and prints `PUBLISH_TO_LIVE_SECONDS` to the log and the run summary.

**Debounce.** The Lambda keeps no state and dispatches every publish. The workflow's `concurrency` group (`rebuild`, `cancel-in-progress: false`) collapses them: one Rebuild runs at a time, at most one waits, and a newer waiting run cancels the older one. The waiting run starts only after the running one finishes, so it fetches content after every publish it replaced. A burst therefore costs at most two Rebuilds (the one already running and the last one queued), and the newest publish is always live at the end. Nothing is cancelled mid-sync.

`published_at` is the exact receive time of the newest publish the run carries, so for a collapsed burst the figure is measured from the last publish, not the first. The Lambda logs every publish's receive time with its `dispatch_id`.

The webhook knows nothing about GitHub beyond `RebuildTrigger`.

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

3. Deploy the stacks with the budget email (the repo must be on GitHub first for step 6; see [OIDC subject](#oidc-subject)):

   ```sh
   export BUDGET_ALERT_EMAIL=you@example.com
   npx cdk deploy LabDemoSecretsStack LabDemoSiteStack LabDemoGithubOidcStack LabDemoRebuildStack
   ```

4. Create a fine-grained GitHub token (GitHub → Settings → Developer settings → Fine-grained tokens): repository access only `jvillalobos22/contentful-page-builder-demo`, permission Contents: read and write. Put it and the preview token into the secrets (ARNs are the `LabDemoSecretsStack` outputs). Note the token's expiry: dispatches fail with 401 once it lapses, until a new one is put here.

   ```sh
   aws secretsmanager put-secret-value --secret-id <GithubDispatchTokenArn> --secret-string '<github_pat_...>'
   aws secretsmanager put-secret-value --secret-id <ContentfulPreviewSecretArn> --secret-string '<preview-token>'
   ```

5. Set the repo's Actions secrets and variables (GitHub → Settings → Secrets and variables → Actions), from Contentful (Settings → API keys) and the stack outputs:

   ```sh
   gh secret set CONTENTFUL_SPACE_ID --body '<space-id>'
   gh secret set CONTENTFUL_DELIVERY_TOKEN --body '<delivery-token>'
   gh variable set AWS_DEPLOY_ROLE_ARN --body '<LabDemoGithubOidcStack DeployRoleArn>'
   gh variable set SITE_BUCKET --body '<LabDemoSiteStack BucketName>'
   gh variable set DISTRIBUTION_ID --body '<LabDemoSiteStack DistributionId>'
   ```

6. Start one Rebuild by hand to check it end to end (it reports no publish→live figure without `published_at`):

   ```sh
   gh workflow run rebuild.yml
   ```

7. Wire the Contentful webhook (Settings → Webhooks → Add webhook):
   - URL: the `WebhookUrl` output, method `POST`.
   - Triggers: Entry and Asset, `Publish` and `Unpublish`.
   - Headers: add a secret header `x-lab-webhook-secret` with the value from
     `aws secretsmanager get-secret-value --secret-id <WebhookSecretArn> --query SecretString --output text`.
   - Content type: the default.

8. Publish an entry, then read `Publish to live` in the run's summary (`gh run list --workflow rebuild.yml`, then `gh run view <id>`).

### Redeploying LabDemoSiteStack

`cdk deploy LabDemoSiteStack` uploads the local `web/dist` and invalidates the site, which overwrites the last Rebuild with whatever was built locally. Start a Rebuild afterwards (step 6) unless the local build used the real tokens.

## OIDC subject

The deploy role matches GitHub's immutable subject format, `repo:<owner>@<owner-id>/<repo>@<repo-id>:ref:refs/heads/main`, like the workout tracker. Once the repo is on GitHub:

```sh
gh api repos/jvillalobos22/contentful-page-builder-demo --jq '.owner.id, .id'
gh api repos/jvillalobos22/contentful-page-builder-demo/actions/oidc/customization/sub
# expect "use_immutable_subject":true and a sub_claim_prefix with both @<id> parts
```

Put the repo id into `lib/app.ts`, then `npx cdk deploy LabDemoGithubOidcStack`. Rebuild runs (`repository_dispatch` and `workflow_dispatch`) run on the default branch, so they carry this same `ref:refs/heads/main` subject. If the repo reports `use_immutable_subject: false`, GitHub issues the subject without the `@<id>` parts, and `githubBranchSubject` must change to match it.

## Everyday commands

From `infra/`, with the budget alert email supplied:

- `npx cdk synth`: render the templates. Needs no AWS credentials. Without `web/dist`, pass `-c siteDir=<dir with an index.html>`.
- `npx cdk diff`: compare against what is deployed (needs credentials).
- `npm test`: CDK assertion tests, the page path function test, the Publish Webhook tests and the Rebuild workflow's contract tests (`lib/rebuild-workflow.test.ts` parses `.github/workflows/rebuild.yml`). Assertion tests build the real app from `lib/app.ts` with a stand-in for `web/dist` and no Lambda bundling.
- `npm run typecheck`.

`cdk.json` runs the app with `node --import tsx bin/infra.ts`, so every `cdk` command needs `npm install` first.

## Cleanup

`cdk destroy` leaves the site bucket and the three secrets (all `RETAIN`). Revoke the GitHub token too. Delete them by hand if the demo is retired.
