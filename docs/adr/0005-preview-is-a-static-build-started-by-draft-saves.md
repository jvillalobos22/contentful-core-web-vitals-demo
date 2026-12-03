# The Preview is a second static build, started by draft saves and hosted on its own noindex distribution

The Preview is the same static export as the live site, built with `NEXT_PUBLIC_PREVIEW=1` so the Contentful Source reads drafts from the Content Preview API (`preview.contentful.com`). It deploys to its own private S3 bucket behind its own CloudFront distribution, defined in `SiteStack` with the same code as the live site. Every Preview response carries `X-Robots-Tag: noindex, nofollow`, and every Preview page carries `<meta name="robots" content="noindex…">`. An Unknown Section renders a visible warning there and nothing on the live site.

The Publish Webhook starts Preview builds. It routes by the Contentful topic's action:

- `publish` and `unpublish` start a Rebuild of the live site, as before.
- `auto_save`, `save`, `archive`, `unarchive` and `delete` start a Preview build. These change only drafts: archive and delete apply only to unpublished entries.

A Preview build runs on its own CodeBuild project, `LabDemoPreview`, with the Rebuild's buildspec and debounce. The editor edits a draft, waits for the build (2–4 minutes, estimated from the Rebuild's figures in `measurements/rebuild-codebuild.md`), and clicks **Open preview** in Contentful's sidebar, which opens the page on the Preview's `cloudfront.net` name.

Why: `docs/plan.md` ("Preview path") recommends a static preview site for the demo. A static export has no server, so Next.js Draft Mode is not available. Server rendering would bring live preview at the cost of a second hosting model that the live site doesn't use.

## Considered options

- *Server rendering on AWS (Amplify Hosting, or OpenNext on Lambda) with Draft Mode.* Drafts show on reload, with no build wait. It adds a second runtime, a request-time Contentful call holding the preview token, and a monthly cost that doesn't scale to zero as cleanly. Worth it only if live preview matters more than the demo's single static path.
- *A manual trigger: Contentful's preview URL points at the Lambda, which starts a build and redirects.* The shared secret would sit in a URL that every space user can read and that lands in browser history, and a GET would start a build. The editor still waits for the build after clicking, so it saves no time over starting on save.
- *Start on save (chosen).* The editor does nothing extra: by the time they finish typing, a build is on its way. Auto-saves arrive every few seconds while someone types. The trigger folds them into a build that hasn't fetched content yet, and a 10 s idempotency window collapses a concurrent burst into one build. Continuous typing can still start a new build about every 1–2 minutes, once the previous one passes `npm ci`. At about $0.015 per small-instance build (estimated: 3 minutes at $0.005 per minute), that bounds a 30-minute editing session near $0.50.
- *One CodeBuild project with a `PREVIEW` environment override per build.* Less code, but a project's IAM role is what may read a secret, so the one role would read both tokens and the live build could fetch drafts. Two projects keep the separation that `SecretsStack` set up when it gave the preview token its own secret. The project definition is shared code in `RebuildStack`, so the second project costs one call.
- *The Preview in its own stack.* Its distribution would need its own copies of the cache policies and the page path function, or cross-stack references to them. In `SiteStack` it reuses both. The live site's logical ids are unchanged; `site-stack.test.ts` locks the distribution's.

## Consequences

- The preview secret is JSON `{"spaceId","previewToken"}`, so the Preview build reads no other secret. `getContentSource()` now picks the Contentful Source whenever `CONTENTFUL_SPACE_ID` is set, and fails the build when the token for the mode is missing.
- Assertion tests check that each project reads only its own secret, writes only its own bucket and invalidates only its own distribution, and that the Rebuild role mentions nothing of the Preview.
- `scripts/check.sh` builds a Preview and checks every page says noindex, then builds the live site and checks that no /lab page does.
- Contentful's preview URL is per content type and only fills in fields, so the landing Page (slug `lab`) gets `/lab/lab/`, a 404. Its editor opens the `PreviewUrl` output instead.
- The Preview is only as fresh as its last build. A page opened before the build finishes shows the previous draft; Pages are `no-cache` in the browser, so a reload after the build shows the new one.
- Only the Rebuild reports `PublishToLiveSeconds`. The buildspec skips the metric when `METRIC_NAMESPACE` is unset, which it is on the Preview project.
