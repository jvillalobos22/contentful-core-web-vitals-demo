# Going live

The ordered steps to put the /lab demo on Contentful and AWS, for the owner. Every step that can run offline was run on 2026-12-03. On 2026-12-05 the owner ran steps 1–13 against the real Contentful space and AWS account, from commit `2b002a9`: the site is live at <https://diofnk82bfv3a.cloudfront.net/lab/>. Steps 14–17 and "Measure publish to live" are still to run. Each step says how it was checked.

| Step | Checked how |
| --- | --- |
| `npm run cf:migrate -- --plan`, `npm run cf:seed` without credentials | Run. Both stop with `Set CONTENTFUL_SPACE_ID` / `Set CONTENTFUL_MANAGEMENT_TOKEN. See contentful/README.md.` |
| `npm run cf:seed:check` | Run: `36 entries and 6 assets match model.json` |
| A build that reads Contentful (step 6) | Run against the mock Delivery API (`web/test/build-on-mock.sh`, the REST shapes contentful.js parses): 6 requests, and `compare-dist.mjs` finds 11 of 11 pages identical to the Fixture build |
| The source archive (step 12) | Run: `git archive` → unzip into an empty directory → `npm ci && npm run build`, the Rebuild's commands. 11 HTML files in `web/dist` |
| `cdk list`, `cdk synth` | Run: 4 stacks. Output names and secret shapes below are read from the synthesized templates and `infra/lib/*.ts` |
| The `--secret-string` values (step 11) | Run with dummy values through `JSON.parse`: keys `spaceId` + `deliveryToken`, and `spaceId` + `previewToken` |
| Steps 1–13 against the real space and account | Run on 2026-12-05: space created, migrated and seeded; tokens in Secrets Manager; `source.zip` uploaded; the first Rebuild and the first Preview build `SUCCEEDED` |
| Steps 14–17, "Measure publish to live" | Not run yet |

Run every command from the repo root unless it says `cd infra`. Commands that read a stack output use this helper; paste it into the shell first:

```sh
out() { aws cloudformation describe-stacks --region us-east-1 --stack-name "$1" \
  --query "Stacks[0].Outputs[?OutputKey=='$2'].OutputValue" --output text; }
```

## Before you start

- Node 22 and npm (the Rebuild uses Node 22), then `npm ci`.
- The AWS CLI v2 ([install](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html)) and admin credentials for the account the portfolio uses.
- A Contentful account. Nothing has been signed up for.

## Contentful

### 1. Create the space

Sign up at [contentful.com](https://www.contentful.com/sign-up/) and create an empty space on the **Free** plan. Keep the default locale **English (United States), `en-US`**: the seed script refuses any other default. Don't add Spanish by hand; step 5 creates `es` with fallback to `en-US`. The Free plan allows two locales, and this demo uses both.

Optional: Settings → Environments → add a sandbox for trying model changes (the Free plan allows `master` plus one).

### 2. Create the tokens

- **CMA** (Content Management API), for `cf:migrate` and `cf:seed`: profile menu → Account settings → CMA tokens → Create personal access token, then add your organization under **Authorize access** on that token. Without it every call fails with `401 OrganizationAccessGrantRequired: Access token invalid`. It can change every space you own, so it stays on your machine and never goes into AWS.
- **CDA and CPA** (Content Delivery and Content Preview API), for builds: Settings → API keys → Add API key. One key shows the Space ID, the Content Delivery API access token and the Content Preview API access token.

### 3. Export them in this shell

`read -rs` keeps the tokens out of your shell history:

```sh
export CONTENTFUL_SPACE_ID=<space id>
read -rsp 'CMA token: ' CONTENTFUL_MANAGEMENT_TOKEN && echo && export CONTENTFUL_MANAGEMENT_TOKEN
read -rsp 'Delivery token: ' CONTENTFUL_DELIVERY_TOKEN && echo && export CONTENTFUL_DELIVERY_TOKEN
read -rsp 'Preview token: ' CONTENTFUL_PREVIEW_TOKEN && echo && export CONTENTFUL_PREVIEW_TOKEN
```

Leave `CONTENTFUL_ENVIRONMENT` unset (it defaults to `master`). If you set it for a sandbox, unset it before step 6, or the build reads the sandbox.

### 4. Apply the content model

```sh
npm run cf:migrate -- --plan   # lists the 5 migrations as "apply" on an empty space
npm run cf:migrate
```

Rerunning is safe: an applied Migration is skipped (contentful/README.md, "How migrate knows what is applied").

### 5. Seed the content

```sh
npm run cf:seed:check          # offline: the Fixture Space against the Recorded Model
npm run cf:seed
```

The seed creates the `es` locale (fallback `en-US`), uploads the 6 images from `web/public/fixtures`, and creates and publishes 36 entries: both Pages, both Case Studies and every Section and Shared Block. It writes only what differs from the space, so it is safe to rerun. A rerun also overwrites edits made in the web app to any seeded entry.

### 6. Build against the real space

```sh
env -u CONTENTFUL_SPACE_ID npm run build       # the Fixture build, for comparison
rm -rf /tmp/lab-dist-fixture && cp -r web/dist /tmp/lab-dist-fixture
npm run build                                  # CONTENTFUL_SPACE_ID is set, so this reads Contentful
node web/test/check-robots.mjs live
node web/test/compare-dist.mjs /tmp/lab-dist-fixture web/dist
```

`compare-dist` should print `same text` for all 11 pages. Pages with images will say `markup differs`, because image URLs now point at `images.ctfassets.net` instead of `/fixtures/` (inferred, not tested: the mock serves the fixture URLs), so the command exits 1. `TEXT DIFFERS` or `only in` is a real difference. Serve the build with `npm run serve -w web` and open `http://127.0.0.1:4310/lab/`.

The Preview the same way, then rebuild the live site so `web/dist` is the live build again:

```sh
NEXT_PUBLIC_PREVIEW=1 npm run build && node web/test/check-robots.mjs preview
npm run build && node web/test/check-robots.mjs live
```

Optional, under the machine's heavy-work rule: `npm run measure -- real-space` runs Lighthouse on a build that reads the space (the committed numbers are from the Fixture build).

## AWS

### 7. Credentials

On your machine, sign in with a short-lived IAM Identity Center (SSO) session, not stored access keys. Set up a profile once, then sign in for each session:

```sh
aws configure sso                # once: SSO start URL, region, account, admin role; name the profile
export AWS_PROFILE=<profile>
aws sso login                    # opens the browser; the session expires on its own
export AWS_DEFAULT_REGION=us-east-1
aws sts get-caller-identity      # the portfolio's account id
```

Run `aws sso logout` when you're done.

### 8. Bootstrap CDK (once per account and region)

The workout tracker may already have done this. Check, and bootstrap only if the stack is missing:

```sh
aws cloudformation describe-stacks --stack-name CDKToolkit --query 'Stacks[0].StackStatus' --output text \
  || (cd infra && npx cdk bootstrap "aws://$(aws sts get-caller-identity --query Account --output text)/us-east-1")
```

### 9. Check the Lambda concurrency quota

The Field Vitals Lambda reserves 2 concurrent executions, and AWS keeps 10 unreserved, so the account needs at least 12. New accounts sometimes have 10:

```sh
aws lambda get-account-settings --query AccountLimit.ConcurrentExecutions
```

Under 12: Service Quotas → AWS Lambda → Concurrent executions → request 1,000, and wait for it before step 10.

### 10. Deploy the stacks

`LabDemoSiteStack` uploads the local `web/dist` on deploy, so the live build from step 6 must be what's there (the robots check fails on a Preview build). `BUDGET_ALERT_EMAIL` gets the account-wide $10/month budget alerts.

```sh
npm run build && node web/test/check-robots.mjs live
export BUDGET_ALERT_EMAIL=<your email>
cd infra
npx cdk deploy LabDemoSecretsStack LabDemoSiteStack LabDemoRebuildStack
cd ..
```

CDK deploys them in dependency order: Secrets and Site, then Rebuild, which reads both. It asks to approve the IAM changes. Leave `LabDemoGithubOidcStack` out: its repo id is `0` until the repo is on GitHub (infra/README.md, "OIDC subject").

Check the site: `curl -sI "$(out LabDemoSiteStack SiteUrl)"` answers `200`.

### 11. Put the Contentful tokens into Secrets Manager

`LabDemoSecretsStack` created both secrets with random placeholder values. Overwrite them with the JSON each build reads (`infra/lib/secrets-stack.ts`):

```sh
aws secretsmanager put-secret-value --secret-id "$(out LabDemoSecretsStack ContentfulDeliverySecretArn)" \
  --secret-string "{\"spaceId\":\"$CONTENTFUL_SPACE_ID\",\"deliveryToken\":\"$CONTENTFUL_DELIVERY_TOKEN\"}"
aws secretsmanager put-secret-value --secret-id "$(out LabDemoSecretsStack ContentfulPreviewSecretArn)" \
  --secret-string "{\"spaceId\":\"$CONTENTFUL_SPACE_ID\",\"previewToken\":\"$CONTENTFUL_PREVIEW_TOKEN\"}"
```

The third secret, `WebhookSecretArn`, was generated on deploy; leave it as it is. A redeploy keeps all three values.

### 12. Upload the source for CodeBuild

Both CodeBuild projects build `source.zip` from the stack's source bucket. The zip holds the repo at its root (`package.json`, `package-lock.json`, `web/`, ...), which is what `git archive` writes. It takes committed files only, so commit first:

```sh
git archive --format=zip -o /tmp/lab-source.zip HEAD
aws s3 cp /tmp/lab-source.zip "$(out LabDemoRebuildStack SourceArchiveUri)"
```

Repeat after every code change: a Rebuild builds whatever zip was uploaded last. The bucket is versioned, so a bad upload can be rolled back.

### 13. The first Rebuild and Preview build

```sh
wait_build() {
  local id; id=$(aws codebuild start-build --project-name "$1" --query build.id --output text)
  echo "$id"
  while [ "$(aws codebuild batch-get-builds --ids "$id" --query 'builds[0].buildStatus' --output text)" = IN_PROGRESS ]; do sleep 15; done
  aws codebuild batch-get-builds --ids "$id" --query 'builds[0].buildStatus' --output text
}
wait_build LabDemoRebuild      # SUCCEEDED, about 2-4 minutes (estimated)
wait_build LabDemoPreview
curl -sI "$(out LabDemoSiteStack SiteUrl)" | head -1
curl -sI "$(out LabDemoSiteStack PreviewUrl)" | grep -i x-robots-tag   # noindex, nofollow
```

A failed build's log is in CloudWatch Logs, in the project's log group (CodeBuild → the build → Build logs). Until its first build, the Preview answers 404.

### 14. Check the Publish Webhook before Contentful calls it

A request without the secret gets `401`; one with it and a topic that starts nothing gets `202 {"ignored":true}` and starts no build:

```sh
WEBHOOK_URL=$(out LabDemoRebuildStack WebhookUrl)
WEBHOOK_SECRET=$(aws secretsmanager get-secret-value --secret-id "$(out LabDemoSecretsStack WebhookSecretArn)" --query SecretString --output text)
curl -s -o /dev/null -w '%{http_code}\n' -X POST "$WEBHOOK_URL"
curl -s -X POST "$WEBHOOK_URL" -H "x-lab-webhook-secret: $WEBHOOK_SECRET" -H 'x-contentful-topic: ContentManagement.Entry.create'
```

## Wire Contentful to AWS

### 15. The webhook

Settings → Webhooks → Add Webhook:

- **Name**: `Lab rebuild`.
- **URL**: `POST`, the value of `out LabDemoRebuildStack WebhookUrl`.
- **Triggers**: Select specific triggering events. For **Entry** and **Asset**, tick Auto save, Save, Archive, Unarchive, Publish, Unpublish and Delete (not Create). Publish and Unpublish start a Rebuild of the live site; the other five start a Preview build.
- **Filters**: Environment ID (`sys.environment.sys.id`) equals `master`, so work in a sandbox starts nothing.
- **Headers**: Add secret header, key `x-lab-webhook-secret`, value the secret from step 14 (`echo "$WEBHOOK_SECRET"`).
- **Content type and payload**: leave the defaults. The webhook reads only the `x-contentful-topic` header Contentful adds.

Save, then check Settings → Webhooks → Lab rebuild → Activity log after the next publish: each call should answer `202`.

### 16. Content preview URLs

Settings → Content preview → Add content preview, with `<preview>` the host of `out LabDemoSiteStack PreviewUrl` (`dxxxx.cloudfront.net`):

- **Name**: `Preview (English)`. Page: `https://<preview>/lab/{entry.fields.slug}/`. Case Study: `https://<preview>/lab/work/{entry.fields.slug}/`.
- **Name**: `Preview (Spanish)`. Page: `https://<preview>/es/lab/{entry.fields.slug}/`. Case Study: `https://<preview>/es/lab/work/{entry.fields.slug}/`.

The landing Page (slug `lab`) is the exception: its link opens `/lab/lab/`, a 404. Open `PreviewUrl` itself for it (ADR 0005).

### 17. Try the publish path

In Contentful, open the **Contentful SSG lab** Page, drag one Section above another in **Sections**, and publish. A Rebuild starts within seconds (`aws codebuild list-builds-for-project --project-name LabDemoRebuild --max-items 1`), and the landing Page shows the new order once it finishes. This is the screen recording the plan asks for (docs/plan.md, "Build order", step 4).

## Measure publish to live

The plan asks to measure it a few times and record it on how-it-works. Each Rebuild prints `PUBLISH_TO_LIVE_SECONDS=` in its log and puts the `PublishToLiveSeconds` metric in `LabDemo/Rebuild`. The figure overstates by up to about 30 s (ADR 0007).

1. Publish 5 times, waiting for each Rebuild to finish first so none is folded into another: reorder two Sections, publish, wait; reorder them back, publish, wait.
2. Read the values, one per publish (GNU `date`; on macOS use `date -u -v-1d +%FT%TZ`):

   ```sh
   aws cloudwatch get-metric-statistics --namespace LabDemo/Rebuild --metric-name PublishToLiveSeconds \
     --statistics Maximum --period 60 \
     --start-time "$(date -u -d '1 day ago' +%FT%TZ)" --end-time "$(date -u +%FT%TZ)" \
     --query 'sort_by(Datapoints,&Timestamp)[].Maximum' --output text
   ```

3. Record them in the Fixture Space and push it to the space:

   ```sh
   npm run measure:to-fixture -- --publish-to-live 151,142,160,148,155   # your five values
   npm run cf:seed
   ```

   The how-it-works **Publish to live** tab then shows the median and range. The seed publishes the changed metric entry, which starts a Rebuild, so the live page updates itself. Commit `web/src/content/fixtures/measurements.json` so the Fixture build agrees. (To skip the reseed, edit the `metric-publish-to-live` entry in the web app instead, in both locales.)

4. Add a dated line to docs/decisions.md with the values.

## Costs

Estimated, nothing deployed (sources in `measurements/rebuild-codebuild.md`, ADR 0005, ADR 0006):

| Item | Per month |
| --- | --- |
| Secrets Manager: 3 secrets at $0.40 | $1.20 |
| CodeBuild `general1.small`: first 100 minutes free, then $0.005/min. About 3 minutes per build; 50 publishes ≈ $0.50, and a 30-minute editing session's Preview builds about as much | $0–1.50 |
| CloudWatch custom metrics: `PublishToLiveSeconds` and 9 Field Vitals metrics, $0.30 each for the hours they get data; 10 are free account-wide | $0–3.00 |
| Lambda, S3, CloudFront, logs at portfolio traffic | under $0.10 |
| Contentful Free plan | $0 |
| **Total** | **about $1.50–5** |

The `$10` budget alerts at 80% and 100% of actual spend and at a 100% forecast. It is account-wide, so the portfolio and the workout tracker count toward it (infra/README.md, "Budget alert email").

## Teardown

Read the retained resources' names before the stacks go, because their outputs go with them:

```sh
SITE_BUCKET=$(out LabDemoSiteStack BucketName)
PREVIEW_BUCKET=$(out LabDemoSiteStack PreviewBucketName)
SOURCE_BUCKET=$(out LabDemoRebuildStack SourceArchiveUri | sed 's|^s3://||; s|/.*||')
SECRETS="$(out LabDemoSecretsStack ContentfulDeliverySecretArn) $(out LabDemoSecretsStack ContentfulPreviewSecretArn) $(out LabDemoSecretsStack WebhookSecretArn)"
cd infra && npx cdk destroy LabDemoRebuildStack LabDemoSiteStack LabDemoSecretsStack && cd ..
```

`cdk destroy` removes the distributions, Lambdas, CodeBuild projects, roles and log groups. It keeps the three buckets and three secrets (`RETAIN`). To delete them too:

```sh
aws s3 rb "s3://$SITE_BUCKET" --force
aws s3 rb "s3://$PREVIEW_BUCKET" --force
# The source bucket is versioned: delete every version, then the bucket.
aws s3api list-object-versions --bucket "$SOURCE_BUCKET" \
  --query '{Objects: Versions[].{Key: Key, VersionId: VersionId}}' --output json > /tmp/lab-source-versions.json
aws s3api delete-objects --bucket "$SOURCE_BUCKET" --delete file:///tmp/lab-source-versions.json
aws s3 rb "s3://$SOURCE_BUCKET"
for arn in $SECRETS; do aws secretsmanager delete-secret --secret-id "$arn" --recovery-window-in-days 7; done
```

Leave `CDKToolkit`: the workout tracker uses it. In Contentful, delete the webhook (Settings → Webhooks), then the space if the demo is retired (Settings → General settings → Remove space).

## Still open for the owner

- **Subdomain or `/lab` on the main site?** Today the demo is on its own `cloudfront.net` name (ADR 0003). A subdomain needs a Route 53 record, an ACM certificate in `us-east-1` and aliases on this distribution, which keeps its logical id. `juanvillalobos.me/lab` needs a behaviour on the portfolio's distribution pointing at this bucket, a change in the portfolio repo. Either answer gets a new ADR superseding ADR 0003's domain part.
- **Which case studies?** The Fixture Space holds the two Medi-Cal projects from the portfolio (Public Website, Provider Portal). Confirm them or name others; a change is an edit to `web/src/content/fixtures/space.ts` and a reseed, or an edit in the web app.
- **Now that the repo is on GitHub** (`jvillalobos22/contentful-core-web-vitals-demo`, private): `.github/workflows/check.yml` runs on pull requests and pushes to `main` (require its `check` job in branch protection). Two infra steps are still to do, both in infra/README.md: "Moving the source to GitHub" (no more step 12) and "OIDC subject" (fill the repo id, deploy `LabDemoGithubOidcStack`).
