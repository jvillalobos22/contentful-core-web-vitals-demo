# Rebuild variation: CodePipeline (V2)

Branch `var/rebuild-codepipeline`. The Publish Webhook Lambda starts an execution of the `LabDemoRebuild` V2 pipeline: Source (repo zip in S3, or GitHub through a CodeStar connection) → Build (CodeBuild: `npm ci`, `npm run build` with the delivery token) → Deploy (CodeBuild: two `aws s3 sync` runs, CloudFront invalidation, publish→live metric). The same pipeline deploys code changes. Measured with the yardstick of [rebuild-codebuild.md](rebuild-codebuild.md). Nothing has been deployed, so every runtime figure is an estimate, labelled as one.

## Summary

| | CodeBuild (`var/infra-codebuild`) | CodePipeline (this branch) |
| --- | --- | --- |
| `LabDemoRebuildStack` resources (measured) | 13 | 24 |
| Non-test LOC of the rebuild path (measured) | 292 | 339 |
| Containers per Rebuild | 1 | 2 (Build, Deploy) |
| Secrets to manage | 2 (webhook, delivery) | 2 (webhook, delivery) |
| Monthly cost at ~50 publishes (estimate) | about $2.10 | about $2.75 |
| Publish→live (estimate) | about 2-4 min | about 2.5-6 min |
| Burst of publishes within seconds | 1 build | at most 2 builds |
| Deploys on a code change | no (upload zip, then start a build by hand) | yes (zip upload, or git push on GitHub) |

## Resources (measured, `cdk synth`)

Counted with `jq '[.Resources[] | select(.Type != "AWS::CDK::Metadata")] | length'` over each template, synthesized with `npx cdk synth -c siteDir=<dir with index.html> --output /tmp/cdk.out-pipeline`:

| Stack | Resources |
| --- | --- |
| `LabDemoRebuildStack` (the rebuild path) | 24: 1 pipeline, 2 CodeBuild projects, 1 EventBridge rule, 5 IAM roles, 5 IAM policies, 1 Lambda, 1 function URL, 2 Lambda permissions, 2 log groups, 2 S3 buckets (source, pipeline artifacts), 2 bucket policies |
| `LabDemoSiteStack` | 16 (unchanged) |
| `LabDemoSecretsStack` | 3 (unchanged) |
| `LabDemoGithubOidcStack` | 2 (unchanged) |

The 11 extra resources are the pipeline itself, its role and policy, its artifact bucket and policy, a second CodeBuild project with its role and policy, and the upload rule with its role and policy. Two choices keep the count down. The pipeline runs its actions under its own role (`usePipelineRoleForActions`), which saves a role and policy per action. The source bucket sets the native `NotificationConfiguration.EventBridgeConfiguration`, while CDK's `eventBridgeEnabled: true` would add a custom resource, a Lambda, a role and a policy. `crossAccountKeys: false` avoids a customer-managed KMS key ($1/month). Bundled Lambda: 2.2 kB (2.6 kB before).

## Lines of code (measured)

Non-blank, non-comment lines, tests excluded. The same rule reproduces the CodeBuild file's 46, 141 and 26:

| File | CodeBuild | CodePipeline |
| --- | --- | --- |
| `infra/lambda/publish-webhook.ts` (handler, shared) | 79 | 79 |
| `infra/lambda/codebuild-rebuild-trigger.ts` → `pipeline-rebuild-trigger.ts` | 46 | 17 |
| `infra/lib/rebuild-stack.ts` | 141 | 207 |
| `infra/lib/rebuild-buildspec.ts` | 26 | 36 |
| **Total** | **292** | **339** |

The trigger shrinks to one `StartPipelineExecution` call, because the pipeline does the debouncing. The stack grows by the pipeline, the second project and the upload rule.

## Moving parts

1. Contentful webhook (URL and secret header, configured by hand).
2. Lambda function URL and the Publish Webhook Lambda.
3. Secrets Manager: the webhook secret (read by the Lambda) and the delivery secret (read by the Build project only).
4. The V2 pipeline, its artifact bucket and the `PUBLISHED_AT` pipeline variable.
5. Two CodeBuild projects on `aws/codebuild/standard:7.0`. Build holds the token and writes only artifacts. Deploy holds no secret and alone writes the site bucket.
6. Source: the repo zip in S3 plus an EventBridge rule that runs the pipeline on upload. With GitHub, a CodeStar connection approved once in the console. That is an OAuth grant AWS keeps, not a secret the owner rotates.
7. Site bucket and CloudFront invalidation.
8. CloudWatch: two log groups and the `LabDemo/Rebuild` `PublishToLiveSeconds` metric.

There are no new secrets. Debouncing is a pipeline setting (`ExecutionMode: SUPERSEDED`), not code.

## Why SUPERSEDED, not QUEUED

From the [CodePipeline docs](https://docs.aws.amazon.com/codepipeline/latest/userguide/concepts-how-it-works.html): in SUPERSEDED mode "a more recent execution can overtake an older one", and "executions are only superseded in between stages". QUEUED processes "executions one by one in the order that they are queued".

- **SUPERSEDED.** A burst of N publishes starts N executions. One enters Build, and the rest wait at the Build boundary. Each newer one replaces the waiting one, so at most 2 Builds run, and the second sees every publish. The newest content always deploys last, because the stages are locked in order.
- **QUEUED.** It runs N full Builds one after another. That costs N times the minutes, and the last editor waits about N Builds.
- **PARALLEL.** It runs N Builds at once, and they can finish out of order, so an older build could deploy last.

The CodeBuild variant coalesces a burst into 1 build by reading build phases, and the pipeline gives up that precision. A concurrent burst here runs up to 2 Builds, the second one possibly redundant (about 5 CodeBuild minutes, about $0.03). A publish that lands while a Build is running waits for that Build to finish before its own starts. The CodeBuild variant would start a second build beside it at once. In that case this variant adds about one Build's duration (1-2 min, estimate) to publish→live.

`StartPipelineExecution`'s `clientRequestToken` is not documented as an idempotency token ([API reference](https://docs.aws.amazon.com/codepipeline/latest/APIReference/API_StartPipelineExecution.html)), so the Lambda doesn't rely on it. It sends the exact receive time, which also makes `PUBLISHED_AT` exact (the CodeBuild variant rounds it down to a 10 s window).

## Expected monthly cost at ~50 publishes (estimate)

Assumes the worst case of one execution per publish with no superseding. Each execution is about 6 billed action minutes: Source 1, Build 3, Deploy 2, each rounded up to the minute ([pricing](https://aws.amazon.com/codepipeline/pricing/): "rounded up to the nearest minute"). The two CodeBuild actions are about 5 CodeBuild minutes.

| Item | Estimate |
| --- | --- |
| CodePipeline V2: 300 action minutes at $0.002, first 100 free ("shared between all V2 pipelines in the account") | $0.40 |
| CodeBuild: 250 min on `general1.small`, first 100 free, then $0.005/min | $0.75 |
| Secrets Manager: 3 secrets at $0.40/month (2 for this path, plus the preview token) | $1.20 |
| CloudWatch custom metric `PublishToLiveSeconds` | $0.30 |
| Lambda, S3 PUTs, artifact storage (about 5 MB per execution), invalidations, logs; AWS service events on EventBridge are free | under $0.10 |
| **Total** | **about $2.75/month** |

Code deploys add about $0.03 each (6 action minutes and 5 CodeBuild minutes past the free tiers). If another V2 pipeline in the account uses up the shared 100 free minutes, add $0.20. The artifact bucket has no lifecycle rule, so artifacts accumulate at about 250 MB a month (a fraction of a cent).

## Expected publish→live latency (estimate)

| Step | Estimate | Basis |
| --- | --- | --- |
| Contentful delivers the webhook, Lambda cold start, `StartPipelineExecution` | 1-3 s | guess |
| Source action (copy `source.zip` into the artifact bucket) | 5-20 s | guess; AWS publishes no figure |
| Stage transitions (Source→Build→Deploy, plus action start) | 5-30 s total | guess; AWS publishes no figure |
| Build: CodeBuild provisioning | 20-60 s | guess, same as the CodeBuild variant |
| Build: artifact download, `npm ci` with no cache, `npm run build`, artifact upload | 65-130 s | guess, same as the CodeBuild variant plus artifact I/O |
| Deploy: a second CodeBuild provisioning | 20-60 s | guess; the cost of splitting Build and Deploy |
| Deploy: artifact download, two `aws s3 sync` runs | 10-20 s | guess |
| Invalidation to complete, plus waiter polling | under 25 s at P95 ([AWS](https://aws.amazon.com/about-aws/whats-new/2026/04/cloudfront-invalidation-cache-tag/)) plus up to 20 s | |
| **Total** | **about 2.5-6 minutes** | about 30-120 s over the CodeBuild variant |

The extra time comes from the Source action, the stage transitions and the second container. Folding Deploy into the Build action would save the second provisioning (20-60 s). The cost is that the token-holding project would also write the site, and the three-stage shape would be lost. Both variants share the same cuts, CodeBuild's local npm cache and a pre-provisioned fleet.

## What it gives beyond the CodeBuild variant

- **Deploy on code change.** One pipeline serves publishes and code. Today an upload of `source.zip` runs it. Once the repo is on GitHub, a push to `main` runs it through the CodeStar connection, with no extra resources. In the CodeBuild variant the owner uploads and then starts a build by hand. The gap is smaller than it looks, though. On GitHub, the CodeBuild project could turn on its own push webhook (`webhook: true` with a branch filter) for the same effect at zero extra resources.
- **Token isolation.** The process that holds the Contentful token can't write the site, and the process that writes the site never sees the token. In the CodeBuild variant, one project does both.
- **A visible history.** The console shows each execution's stages, which execution superseded which, and the source revision that was deployed.
- **Room to grow.** A Lighthouse CI test stage or a manual approval for code deploys slots in as a stage. The plan's per-PR checks could run there instead of in GitHub Actions.
- **Matches the portfolio README's plan** of CodePipeline for automatic deploys.

## Recommendation

Pick the CodeBuild variant for the publish path, unless automatic code deploys from one pipeline are a goal in their own right. Measured, the CodeBuild variant has 11 fewer resources and 47 fewer lines. Estimated, it is about $0.65/month cheaper and about 30-120 s faster from publish to live. It also coalesces bursts more tightly (1 build against up to 2), which the plan names directly ("Several publishes close together trigger one build"). This variant's real wins are deploy on code change and token isolation. The first shrinks to a one-line `webhook: true` once the repo is on GitHub. The second is a security nicety for a demo whose only write target is a static site bucket.

Choose this variant if the owner wants the portfolio README's CodePipeline story told in this demo, or plans to add test and approval stages. In that case it is ready: tests, synth and IAM scoping are in place.

## How to measure for real

After deploying (infra/README.md), publish an entry about 5 times, a few minutes apart, and read `PublishToLiveSeconds` (CloudWatch, `LabDemo/Rebuild`) or `PUBLISH_TO_LIVE_SECONDS=` in each Deploy log. The per-stage split comes from `aws codepipeline list-action-executions --pipeline-name LabDemoRebuild`, which gives each action's start and end times and so the transition overhead the estimate guesses at. Then publish 5 entries within 10 s and check with `aws codepipeline list-pipeline-executions --pipeline-name LabDemoRebuild` that 5 executions started, at most 2 reached Build, and the rest show `Superseded`.
