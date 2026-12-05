# Agent instructions

A CMS-driven static site (SSG) demo for juanvillalobos.me, built with Contentful and Next.js: Contentful holds composable Sections, a Block Registry renders any Page an editor assembles, and the site is statically exported to S3 + CloudFront on AWS and rebuilt on publish. Every page is held to Core Web Vitals budgets and reports Field Vitals from real visits. Plan: `docs/plan.md`. Decisions so far: `docs/decisions.md` (log) and `docs/adr/` (records). Rules to check a diff against: `CODING_STANDARDS.md`.

Layout follows simple-iphone-workout-tracker (npm workspaces, `infra/` CDK app with assertion tests, ADRs, e2e-first tests) and the stack of juanton-dev-portfolio (Next.js 15 App Router, `output: "export"`, CDK to S3 + CloudFront).

## Language and decisions

- **Domain words**: read `GLOSSARY.md` before naming anything. Its _Avoid_ lists are binding.
- **Architecture**: read the relevant ADR in `docs/adr/` before changing content fetching, rendering, hosting or the rebuild path. A change that contradicts an ADR ships with a new ADR that supersedes it (same format as simple-iphone-workout-tracker's ADRs: title as the decision, context, considered options, consequences).
- **Decision log**: every variation compared and every pick lands as a dated entry in `docs/decisions.md` with the evidence and a link to the losing branch.

## Workspaces

- `web/`: the Next.js site (static export into `web/dist`). `web/src/content/` is the Content Source boundary; nothing else imports `contentful` or knows Delivery API shapes (ADR 0001). `web/src/blocks/registry.tsx` is the Block Registry; `web/src/app/` holds thin route files only.
- `contentful/`: content model as migration scripts, type codegen config, the seed script.
- `infra/`: the CDK app (S3 + CloudFront, Publish Webhook Lambda, Rebuild, Secrets Manager, budget).

## Definition of done

- `npm run typecheck`, `npm test`, `npm run build` pass at the root; `npm run e2e` passes for UI changes. `npm run check` (`scripts/check.sh`) runs the whole local gate in order: `npm ci`, typecheck, test, Preview and live builds, the first-load JS budget, `cdk synth`, locked e2e. `.github/workflows/check.yml` runs the same gate plus Lighthouse in CI.
- Vitest for pure functions and CDK assertions; UI behaviour is proven by Playwright e2e against the built `web/dist` (ADR-style rule from simple-iphone-workout-tracker ADR 0007).
- Every /lab page stays inside the Lighthouse budgets in `web/lighthouserc.cjs` (LCP ≤ 2.5 s, CLS ≤ 0.1, TBT ≤ 200 ms, mobile, median of 3) and the first-load JS budget per route in `scripts/measure/js-budget.mjs`. Raising a JS budget needs a Measurement and a decision entry.
- A Content Source change passes `web/src/content/contract.testkit.ts`. A Variation is measured with `npm run measure -- <label>` and its `measurements/<label>.json` is committed.

## Gotchas

- npm workspaces, not pnpm, with one root `package-lock.json`; never add a lockfile inside a workspace. Root `typecheck` and `test` use `--workspaces --if-present`, so a workspace without a script is skipped. Root `build` builds `web` only: it is what the Rebuild buildspec runs (`infra/lib/rebuild-buildspec.test.ts` checks this).
- Contentful scripts run from the root: `npm run codegen`, `cf:migrate`, `cf:seed`, `cf:seed:check` (the seed dry run of the Fixture Space, part of `npm test`).
- This machine is memory-tight: run Lighthouse and Playwright only as `flock /tmp/contentful-demo-heavy.lock <command>`, one at a time. Delete `/tmp/cdk.out*` your synths create.
- `npm run e2e` and `npm run measure` read `web/dist`: build first (measure does its own clean build).
- The Contentful space exists, but builds still use the Fixture Source unless `CONTENTFUL_SPACE_ID` is set (then `CONTENTFUL_DELIVERY_TOKEN`, or `CONTENTFUL_PREVIEW_TOKEN` with `NEXT_PUBLIC_PREVIEW=1`, is required).
- Agents have no AWS credentials: prove infra with `cdk synth` and assertion tests. The owner deploys from their own terminal with short-lived IAM Identity Center (SSO) sessions; the steps live in `docs/deploy.md`.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
