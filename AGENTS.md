# Agent instructions

A CMS-driven page builder demo for juanvillalobos.me: Contentful holds composable Sections, a Block Registry renders any Page an editor assembles, statically exported to S3 + CloudFront and rebuilt on publish. Plan: `docs/plan.md`. Decisions so far: `docs/decisions.md` (log) and `docs/adr/` (records).

Layout follows simple-iphone-workout-tracker (npm workspaces, `infra/` CDK app with assertion tests, ADRs, e2e-first tests) and the stack of juanton-dev-portfolio (Next.js 15 App Router, `output: "export"`, CDK to S3 + CloudFront).

## Language and decisions

- **Domain words**: read `GLOSSARY.md` before naming anything. Its _Avoid_ lists are binding.
- **Architecture**: read the relevant ADR in `docs/adr/` before changing content fetching, rendering, hosting or the rebuild path. A change that contradicts an ADR ships with a new ADR that supersedes it (same format as simple-iphone-workout-tracker's ADRs: title as the decision, context, considered options, consequences).
- **Decision log**: every variation compared and every pick lands as a dated entry in `docs/decisions.md` with the evidence and a link to the losing branch.

## Workspaces

- `web/`: the Next.js site. `web/src/content/` is the Content Source boundary; nothing else imports `contentful`.
- `contentful/`: content model as migration scripts, type codegen config, the seed script.
- `infra/`: the CDK app (S3 + CloudFront, Publish Webhook Lambda, Rebuild, Secrets Manager, budget).

## Definition of done

- `npm run typecheck`, `npm test`, `npm run build` pass at the root; `npm run e2e` passes for UI changes.
- Vitest for pure functions and CDK assertions; UI behaviour is proven by Playwright e2e against the built `web/out` (ADR-style rule from simple-iphone-workout-tracker ADR 0007).
- Every /lab page stays inside the Lighthouse budgets in `web/lighthouserc.cjs` (LCP ≤ 2.5 s, CLS ≤ 0.1, TBT ≤ 200 ms, mobile, median of 3).

## Gotchas

- npm workspaces, not pnpm.
- This machine is memory-tight: run Lighthouse and Playwright only as `flock /tmp/contentful-demo-heavy.lock <command>`, one at a time. Delete `/tmp/cdk.out*` your synths create.
- No Contentful space exists yet: builds use the Fixture Source unless `CONTENTFUL_SPACE_ID` and `CONTENTFUL_DELIVERY_TOKEN` are set.
- No AWS credentials on the build machine: infra is proven by `cdk synth` and assertion tests; deploy steps live in `docs/deploy.md`.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
