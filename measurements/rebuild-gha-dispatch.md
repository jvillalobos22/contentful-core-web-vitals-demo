# Rebuild variation: GitHub Actions `repository_dispatch`

Branch `var/rebuild-gha-dispatch`. The Publish Webhook Lambda sends a `repository_dispatch` to GitHub, and `.github/workflows/rebuild.yml` builds the site, syncs it to S3 and invalidates CloudFront with the OIDC deploy role. There is no build service in AWS. It is compared with `measurements/rebuild-codebuild.md`, using the same yardstick.

**This path cannot run yet.** The repo is not on GitHub, so there is nothing to dispatch to, and GitHub only runs a `repository_dispatch` workflow when the file is on the default branch. The OIDC role's repo id is the placeholder `0`. Nothing has been deployed, so every runtime figure below is an estimate and is labelled as one.

## Resources (measured, `cdk synth`)

Counted with `jq '[.Resources[] | select(.Type != "AWS::CDK::Metadata")] | length'` over each template, from `npx cdk synth -c siteDir=<tmp> --output /tmp/cdk.out-gha`:

| Stack | This variation | CodeBuild variation |
| --- | --- | --- |
| `LabDemoRebuildStack` (the rebuild path) | **7**: 1 Lambda, 1 function URL, 2 Lambda permissions, 1 IAM role, 1 IAM policy, 1 log group | 13 |
| `LabDemoGithubOidcStack` | 2 (the same role and policy, with 3 more statements) | 2 |
| `LabDemoSecretsStack` | 3 (preview token, webhook secret, GitHub token; the delivery secret moved to GitHub) | 3 |
| `LabDemoSiteStack` | 16 (unchanged) | 16 |

The rebuild path also includes `.github/workflows/rebuild.yml`, which has no AWS resources. The bundled Lambda is 2.5 kB (2,573 bytes, measured), because the AWS SDK comes from the runtime and GitHub is called with the built-in `fetch`.

## Lines of code (measured)

These are non-blank, non-comment lines with tests excluded (`grep -cvE '^\s*($|//|/\*|\*|#)'`). This counter gives exactly 79, 46, 141 and 26 on the CodeBuild branch's files, so the two columns are comparable:

| File | This variation | CodeBuild variation |
| --- | --- | --- |
| `infra/lambda/publish-webhook.ts` (shared handler) | 81 | 79 |
| Trigger (`github-dispatch-rebuild-trigger.ts` / `codebuild-rebuild-trigger.ts`) | 42 | 46 |
| `infra/lib/rebuild-stack.ts` | 44 | 141 |
| Build definition (`.github/workflows/rebuild.yml` / `rebuild-buildspec.ts`) | 51 | 26 |
| **Total** | **218** | **292** |

The deploy role's new grants add 14 lines to `infra/lib/github-oidc-stack.ts` (49 → 63). Counting them gives 232.

## Moving parts

1. The Contentful webhook (its URL and secret header are configured by hand).
2. The Lambda function URL and the Publish Webhook Lambda.
3. Secrets Manager holds the webhook secret and the **GitHub token** (fine-grained, Contents: read and write on this repo only). The token expires, and dispatches fail with 401 until the owner puts in a new one. The Lambda reads it on every dispatch, so no redeploy is needed.
4. The GitHub REST `dispatches` endpoint.
5. The GitHub Actions workflow on a GitHub-hosted `ubuntu-latest` runner. It needs 2 Actions secrets and 3 Actions variables.
6. The GitHub OIDC provider (already in the account, owned by the workout tracker) and the `labdemo-github-deploy` role.
7. The site bucket and the CloudFront invalidation.
8. Logs: the Lambda log group (30 days) and the Actions run logs.

The CodeBuild variation lists 7 parts and this one lists 8. The difference that matters is elsewhere. **Every Rebuild builds `main` as pushed**, while the CodeBuild variation builds a repo zip that the owner re-uploads by hand after each code change, which is that variation's main weakness. The cost of this design is that configuration is split across AWS and GitHub, and one token expires.

### What collapses bursts

The Lambda keeps no state and dispatches every publish. The collapse comes from the workflow-level `concurrency: { group: rebuild, cancel-in-progress: false }` and GitHub's default `queue: single`. One run is in progress, and "at most one job or workflow run can be `pending` in the concurrency group". When a new run queues, "any existing `pending` job or workflow in the same concurrency group will be canceled and the new queued job or workflow will take its place" ([GitHub docs, concurrency](https://docs.github.com/en/actions/using-jobs/using-concurrency)). The waiting run starts only after the running one finishes, so it fetches content after every publish it replaced, and the newest publish is always live at the end. A run in progress is never cancelled, so a sync is never stopped halfway.

- **A burst costs at most 2 Rebuilds**: the one already running plus the last one queued. With CodeBuild, a burst inside one 10 s window costs 1 Rebuild, because of the idempotency token. With GitHub, the first dispatch of a burst starts a run at once, so the rest usually produce a second run even when the first run has not fetched content yet. That costs one extra build, about 2-3 minutes of runner time, and never costs correctness.
- A dispatch that loses to a newer one appears as a cancelled run, not as nothing.
- `published_at` is the exact receive time of the publish the surviving run carries, which is the newest one. For a collapsed burst, publish→live is therefore measured from the last publish. The Lambda logs every receive time with its `dispatch_id`, and the run name shows the `dispatch_id` too.

Tests (measured, `npx vitest run`, 74 passing): `lambda/publish-webhook.test.ts` checks a bad secret (401, no dispatch), ignored topics (202, no dispatch), one dispatch for one publish (URL, token, payload), a burst of 8 producing 8 dispatches, and GitHub refusing a dispatch failing the invocation. `lib/rebuild-workflow.test.ts` parses the workflow. It pins the dispatch type and payload fields against the Lambda's types, and also the concurrency block, the permissions, the OIDC sign-in and the step order. A deliberate mutation of the workflow (`cancel-in-progress: true` plus a renamed payload field) failed 3 of its 8 tests. The workflow is clean under `npx @action-validator/cli` and under `actionlint` (Docker image `rhysd/actionlint`, which includes shellcheck).

## Expected monthly cost at ~50 publishes (estimate)

The worst case is one run per publish at about 3 billed minutes each, which is 150 minutes. GitHub rounds each job up to the whole minute.

| Item | Private repo | Public repo |
| --- | --- | --- |
| Actions minutes. Linux 2-core is $0.006/min, so about $0.90 of usage ([runner pricing](https://docs.github.com/en/billing/reference/actions-runner-pricing)). GitHub Free includes $12/month of Actions usage on private repos, about 2,000 Linux minutes. Standard hosted runners are free on public repos ([billing](https://docs.github.com/en/billing/managing-billing-for-your-products/managing-billing-for-github-actions/about-billing-for-github-actions)). | $0 (inside the allowance, unless other workflows use it up) | $0 |
| Secrets Manager: 3 secrets at $0.40/month (2 for this path, plus the preview token) | $1.20 | $1.20 |
| CloudWatch custom metric | $0 (publish→live goes to the run summary instead) | $0 |
| Lambda (50 invocations plus 50 `GetSecretValue` calls), S3 PUTs (about 10k), invalidations (50 paths, first 1,000 free), logs | under $0.10 | under $0.10 |
| **Total** | **about $1.30/month** | **about $1.30/month** |

The CodeBuild variation costs about $2.10/month. If later CI (Lighthouse on every PR, which the plan suggests running in Actions) shares a private repo's allowance, the Rebuild's roughly 150 minutes are under 10% of it.

## Expected publish→live latency (estimate)

| Step | Estimate | Basis |
| --- | --- | --- |
| Contentful delivers the webhook, Lambda cold start, `GetSecretValue`, `POST /dispatches` | 1-3 s | guess |
| Dispatch to a hosted runner picking up the job | 5-30 s | guess; GitHub publishes no figure |
| Checkout, `setup-node` with the npm cache, `npm ci` | 20-40 s | guess; the npm cache is restored, while CodeBuild had none |
| `npm run build` (about 12 Pages, 2 locales) | 30-60 s | guess, the same as CodeBuild |
| OIDC sign-in and two `aws s3 sync` runs | 7-15 s | guess |
| Invalidation to complete | under 25 s at P95 ([AWS, April 2026](https://aws.amazon.com/about-aws/whats-new/2026/04/cloudfront-invalidation-cache-tag/)), plus up to 20 s of waiter polling ([waiter](https://docs.aws.amazon.com/botocore/latest/reference/services/cloudfront/waiter/InvalidationCompleted.html)) | |
| **Total, idle queue** | **about 1.5-3 minutes** | CodeBuild: about 2-4 minutes |
| **Total, a run already in progress** | up to one more full run, so about 3-6 minutes | the waiting run starts when the running one ends |

The run's `PUBLISH_TO_LIVE_SECONDS` overstates by up to about 20 s, which is waiter polling only, because `published_at` is the exact receive time. CodeBuild's figure overstates by up to about 30 s.

## Blockers today

1. **The repo is not on GitHub.** Nothing can be dispatched to, the workflow cannot run, and the OIDC trust has repo id `0`. After pushing, fill in the ids (infra/README.md, "OIDC subject") and redeploy `LabDemoGithubOidcStack`.
2. **There is no root `package.json`, `package-lock.json` or `web/` on this branch.** `npm ci`, `npm run build` and `setup-node`'s npm cache, which needs a root lockfile, would fail. The CodeBuild variation's buildspec has the same dependency.
3. The owner has to create the fine-grained token and set 2 Actions secrets and 3 Actions variables (infra/README.md, Deploy steps 4-5).
4. As in every variation, nothing is deployed and there is no Contentful space.

## Recommendation

Pick this variation once the repo is on GitHub. Measured: it has about half the rebuild-path resources in AWS (7 vs 13) and 25% less code (218 vs 292). Estimated: it costs about $0.80/month less. The reason that matters most is not in those numbers. A Rebuild always builds `main` as pushed, with no zip upload after every code change, and the same Actions setup can run the plan's per-PR Lighthouse checks.

What it costs:
- A token that expires and has to be renewed. A GitHub App installation token would remove the expiry, but adds a private key and a token exchange.
- Secrets split across two systems.
- Bursts cost up to 2 runs instead of 1.
- Dispatch returns no run id.
- It depends on GitHub Actions being available.

Pick CodeBuild instead if the repo must stay off GitHub. Its S3 zip source is the only path here that can work without GitHub.

## How to measure for real

After the setup in infra/README.md:
1. Publish an entry about 5 times, a few minutes apart, and read `Publish to live` in each run's summary (`gh run view <id>`).
2. Publish 5 entries within 10 s, and check that `gh run list --workflow rebuild.yml` shows at most 2 completed runs and the rest cancelled while still waiting.
