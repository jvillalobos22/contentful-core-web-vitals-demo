# Decision log

Dated, newest last. Each entry: decision, options tried (variation branches), evidence, why.

- 2026-12-02 Repository created from docs/plan.md (owner request).
- 2026-12-02 Run setup. The owner asked to run under `/pstack:poteto-mode`; that skill is user-invoke-only, so the coordinator worker could not load it. Delegates run as `pstack:poteto-agent` subagents (they read the skill themselves) on Opus, per `~/.claude/rules/pstack-models.md` ("feature: opus medium"). Integration branch: `swarm-subagents-page-builder`, fast-forwarded into `main` at milestones.
- 2026-12-02 Repo shape adopted from simple-iphone-workout-tracker: npm workspaces (`web`, `contentful`, `infra`), `AGENTS.md` + `GLOSSARY.md` + `docs/adr/`, CDK assertion tests in Vitest, e2e-first Playwright (its ADR 0007). Stack from juanton-dev-portfolio: Next.js 15 App Router, `output: "export"`, S3 + CloudFront via CDK. Decision-log-per-change habit from my-orchestration-agent's dated decisions.
