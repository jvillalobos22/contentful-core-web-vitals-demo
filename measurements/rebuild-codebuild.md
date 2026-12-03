# Rebuild variation: CodeBuild

Branch `var/infra-codebuild`. The Publish Webhook Lambda starts a build of the `LabDemoRebuild` CodeBuild project, which builds the site, syncs it to S3 and invalidates CloudFront. To compare with the GitHub Actions `repository_dispatch` and CodePipeline variants. Nothing has been deployed, so every runtime figure below is an estimate, labelled as one.

## Resources (measured, `cdk synth`)

Counted with `jq '[.Resources[] | select(.Type != "AWS::CDK::Metadata")] | length'` over each template, synthesized with `npx cdk synth --output /tmp/cdk.out-infra-codebuild`:

| Stack | Resources |
| --- | --- |
| `LabDemoRebuildStack` (the rebuild path) | 13: 1 CodeBuild project, 1 Lambda, 1 function URL, 2 Lambda permissions, 2 IAM roles, 2 IAM policies, 2 log groups, 1 source bucket, 1 bucket policy |
| `LabDemoSiteStack` | 16 |
| `LabDemoSecretsStack` | 3 |
| `LabDemoGithubOidcStack` | 2 |

Of these, only `LabDemoRebuildStack` and the webhook secret are specific to this variation. Bundled Lambda: 2.6 kB (the AWS SDK comes from the runtime).

## Lines of code (measured)

Non-blank, non-comment lines, tests excluded:

| File | Lines |
| --- | --- |
| `infra/lambda/publish-webhook.ts` (handler, shared by every variant) | 79 |
| `infra/lambda/codebuild-rebuild-trigger.ts` (`RebuildTrigger` for CodeBuild) | 46 |
| `infra/lib/rebuild-stack.ts` | 141 |
| `infra/lib/rebuild-buildspec.ts` | 26 |
| **Total** | **292** |

A variant replaces `codebuild-rebuild-trigger.ts`, the buildspec and most of `rebuild-stack.ts`, and keeps `publish-webhook.ts` and its tests.

## Moving parts

1. Contentful webhook (URL and secret header, configured by hand).
2. Lambda function URL and the Publish Webhook Lambda.
3. Secrets Manager: the webhook secret (read by the Lambda) and the delivery secret (read by CodeBuild).
4. CodeBuild project and its build image (`aws/codebuild/standard:7.0`, Node 22).
5. Source: a repo zip in S3 that the owner **re-uploads by hand after every code change**. Until the repo moves to GitHub, a Rebuild builds the last uploaded code, not `main`. This is the variation's main weakness.
6. Site bucket and CloudFront invalidation.
7. CloudWatch: two log groups and the `LabDemo/Rebuild` `PublishToLiveSeconds` metric.

Debouncing lives in AWS, not in code we run: build state from `ListBuildsForProject` + `BatchGetBuilds`, plus a StartBuild idempotency token per 10 s window. There is no queue, table or timer.

## Expected monthly cost at ~50 publishes (estimate)

Assumes the worst case of one build per publish, no coalescing, at about 4 billed minutes each.

| Item | Estimate |
| --- | --- |
| CodeBuild: 200 min on `general1.small`, first 100 min free, then $0.005/min ([pricing](https://aws.amazon.com/codebuild/pricing/)) | $0.50 |
| Secrets Manager: 3 secrets at $0.40/month (2 for this path, plus the preview token) | $1.20 |
| CloudWatch custom metric `PublishToLiveSeconds` ($0.30/metric/month) | $0.30 |
| Lambda (50 invocations), S3 PUTs (about 10k), invalidations (50 paths, first 1,000 free), logs | under $0.10 |
| **Total** | **about $2.10/month** |

Hosting traffic is the same for every variant and isn't counted. The CodeBuild free tier (100 `general1.small` minutes a month) doesn't expire after 12 months, per the pricing page.

## Expected publish→live latency (estimate)

| Step | Estimate | Basis |
| --- | --- | --- |
| Contentful delivers the webhook, Lambda cold start, StartBuild | 1-3 s | guess |
| CodeBuild queue and provisioning (on-demand `general1.small`) | 20-60 s | guess; AWS publishes no figure |
| `DOWNLOAD_SOURCE` + `npm ci` with no cache | 30-60 s | guess for a Next 15 workspace |
| `npm run build` (about 12 Pages, 2 locales) | 30-60 s | guess |
| Two `aws s3 sync` runs | 5-10 s | guess |
| Invalidation to complete | under 25 s at P95 ([AWS, April 2026](https://aws.amazon.com/about-aws/whats-new/2026/04/cloudfront-invalidation-cache-tag/)) plus up to 20 s of waiter polling ([waiter](https://docs.aws.amazon.com/botocore/latest/reference/services/cloudfront/waiter/InvalidationCompleted.html)) | |
| **Total** | **about 2-4 minutes** | |

The build's own `PUBLISH_TO_LIVE_SECONDS` overstates by up to about 30 s: `PUBLISHED_AT` is rounded down to its 10 s window, and the waiter polls every 20 s. The Lambda logs the exact receive time with the build id for a precise check. The likely cuts are CodeBuild's local npm cache (`LocalCacheMode.CUSTOM` on `node_modules`) and a pre-provisioned fleet, which costs money while it is idle.

## How to measure for real

After deploying (infra/README.md), publish an entry about 5 times, a few minutes apart, and read `PublishToLiveSeconds` (CloudWatch, `LabDemo/Rebuild`) or `PUBLISH_TO_LIVE_SECONDS=` in each build log. Then publish 5 entries within 10 s and check that `aws codebuild list-builds-for-project --project-name LabDemoRebuild` shows one new build.
