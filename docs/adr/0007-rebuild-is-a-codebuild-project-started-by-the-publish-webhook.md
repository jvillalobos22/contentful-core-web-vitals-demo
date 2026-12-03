# A Rebuild is a CodeBuild project that the Publish Webhook starts, debounced in the trigger

A Contentful publish or unpublish reaches the Publish Webhook (a Lambda behind a public function URL that checks a shared secret in constant time). The webhook asks a `RebuildTrigger` for a Rebuild, and the one implementation, `infra/lambda/codebuild-rebuild-trigger.ts`, starts a build of the `LabDemoRebuild` CodeBuild project. The project runs the inline buildspec in `infra/lib/rebuild-buildspec.ts`: `npm ci`, `npm run build` with the delivery token from Secrets Manager, two `aws s3 sync` runs, a CloudFront invalidation it waits for, and a `PublishToLiveSeconds` metric. The trigger debounces in AWS, with no queue or table: a publish folds into a build that hasn't reached the `BUILD` phase yet, and otherwise `StartBuild` gets the idempotency token `<project>-<10 s window>`, so a concurrent burst starts one build. Until the repo is on GitHub, the project builds a zip of the repo that the owner uploads to the stack's source bucket.

Why: the plan's publish path names CodeBuild or CodePipeline (docs/plan.md, "Publish path"), and the owner keeps the repo local for now, so the build must run without GitHub. Three Variations were built and compared on synth output and line counts (measured) and on cost and latency (estimated with sources, nothing deployed): `measurements/rebuild-codebuild.md`, `rebuild-gha-dispatch.md` and `rebuild-codepipeline.md`.

| | CodeBuild (chosen) | GitHub Actions dispatch | CodePipeline V2 |
| --- | ---: | ---: | ---: |
| Rebuild-stack resources | 13 | 7 | 24 |
| Rebuild-path non-test LOC | 292 | 218 | 339 |
| Cost at ~50 publishes a month | ~$2.10 | ~$1.30 | ~$2.75 |
| Publish→live | 2–4 min | 1.5–3 min (3–6 if a run is going) | 2.5–6 min |
| Builds for a burst of publishes | 1 | ≤2 | ≤2 |

## Considered options

- *Lambda → GitHub `repository_dispatch` → an Actions workflow* (branch `var/rebuild-gha-dispatch`). The smallest and cheapest, and every Rebuild builds `main` as pushed. It cannot run at all until the repo is on GitHub, it needs a fine-grained GitHub token that expires (dispatches fail with 401 until it is renewed), and configuration splits across AWS and two GitHub secrets plus three variables. A burst costs up to two builds, because the first dispatch starts a run at once.
- *Lambda → a V2 CodePipeline in SUPERSEDED mode* (branch `var/rebuild-codepipeline`). Source, Build and Deploy stages, with the token-holding build kept apart from the project that writes the bucket, and the same pipeline would deploy code pushes. It costs 11 more resources, about $0.65 more a month and up to 2 more minutes per publish (stage transitions and a second container), for that one gain. CodeBuild gets deploy-on-push from its own GitHub webhook once the repo is pushed.
- *CodeBuild started directly (chosen).* One project, one buildspec, debouncing done by CodeBuild's build state and idempotency token. Its weakness is the source zip: until the repo moves to GitHub, a Rebuild builds the last uploaded code, not `main` (docs/deploy.md has the upload command).

## Consequences

- The webhook knows nothing about CodeBuild beyond the `RebuildTrigger` interface. Once the repo is on GitHub, the GitHub Actions Variation is the cheaper swap: replace the trigger and the `codebuild:*` grant, keep the handler and its tests.
- The Preview reuses the project definition and the trigger on a second project, `LabDemoPreview` ([ADR 0005](0005-preview-is-a-static-build-started-by-draft-saves.md)).
- `PublishToLiveSeconds` overstates by up to about 30 s: `PUBLISHED_AT` is the start of the 10 s window (a StartBuild token must carry identical parameters), and the invalidation waiter polls every 20 s. The Lambda logs the exact receive time next to the build id.
- Moving the source to GitHub is a change to `source` in `infra/lib/app.ts` and a redeploy (infra/README.md, "Moving the source to GitHub").
- Publish→live is an estimate until the owner deploys and measures it (docs/deploy.md, "Measure publish to live").
