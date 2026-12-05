# Contentful demo

A small Contentful demo app for juanvillalobos.me/lab. I made this to showcase how to setup Contentful as a CMS and how I could use Core Web Vitals to track performance of the site in a deployed application that copies part of my portfolio site. Editors compose each Page in Contentful from seven typed Sections; Next.js reads them at build time through one Content Source, renders them with a Block Registry and exports static HTML in English and Spanish to S3 behind CloudFront. Publishing in Contentful starts a CodeBuild Rebuild, saving a draft starts a Preview build, and every page reports Field Vitals from real visits. Every /lab page is held to Core Web Vitals budgets in CI.

The plan is `docs/plan.md`; the words are in `GLOSSARY.md`; `/lab/how-it-works/` explains it for a reader who hasn't seen the code.

## Run it locally

Needs Node 20 or newer (the Rebuild uses 22).

```sh
npm ci
npm run dev                # next dev on http://localhost:3000/lab/
```

The site reads one of three content sources, picked by environment at build time:

- **The Fixture Space (default).** With no `CONTENTFUL_SPACE_ID`, builds read `web/src/content/fixtures/space.ts`: the same entries the seed script pushes to a real space.
- **A real space.** Set `CONTENTFUL_SPACE_ID` and `CONTENTFUL_DELIVERY_TOKEN` (or `CONTENTFUL_PREVIEW_TOKEN` with `NEXT_PUBLIC_PREVIEW=1` for drafts). Creating and seeding the space is steps 1-6 of `docs/deploy.md`.
- **The mock Delivery API.** `web/test/mock-cda.ts` serves the Fixture Space in the REST shapes contentful.js parses, on a free port, and points the build at it:

  ```sh
  bash web/test/build-on-mock.sh /tmp/mock-stats.json 0 npm run build   # 0 ms latency; stats include the request count
  ```

To see the static export the way S3 serves it: `npm run build`, then `npm run serve -w web` and open `http://127.0.0.1:4310/lab/`. Set `NEXT_PUBLIC_PREVIEW=1` at build time to see the Preview (noindex, and a warning where a Section has no block).

Routes: `/lab/` (landing Page), `/lab/how-it-works/`, `/lab/work/<slug>/` (Case Studies), and the same under `/es/lab/`.

## The gate

`npm run check` (`scripts/check.sh`) runs everything a change must pass, in order: `npm ci`, typecheck, unit tests (Vitest in every workspace, plus the seed dry run against the Recorded Model), a Preview build and a live build with their robots checks, the first-load JS budget per route, `cdk synth`, and Playwright e2e against `web/dist`.

Lighthouse stays out of `npm run check` because this machine is short on memory. Run it with `npm run measure -- <label>`: a clean build, Lighthouse CI (mobile, 3 runs per URL, median), first-load JS and code size into `measurements/<label>.{json,md}`. It fails when a page breaks a budget: LCP 2.5 s, CLS 0.1, TBT 200 ms, or the per-route JS budget in `scripts/measure/js-budget.mjs`. `npm run measure:to-fixture -- <label>` copies the headline numbers onto how-it-works. Lighthouse uses `/usr/bin/google-chrome`; set `CHROME_PATH` for another Chrome.

On this machine, run Playwright and Lighthouse one at a time: `flock /tmp/contentful-demo-heavy.lock npm run e2e` (`measure` takes the lock itself).

CI, in `.github/workflows/check.yml`, runs the same gate plus Lighthouse CI on every pull request and push to `main`, and fails on any budget. The repo is on GitHub (`jvillalobos22/contentful-core-web-vitals-demo`, private), so the workflow runs there.

## Where decisions live

- `docs/decisions.md`: the dated log. Every Variation compared and every pick, with its evidence and the branch that lost.
- `docs/adr/`: one record per architectural decision (static export and the Content Source boundary, content model as code, hosting, URLs, Preview, Field Vitals, Rebuild path, content fetch, Block Registry).
- `measurements/`: every Measurement and the comparisons built on them.
- `AGENTS.md` and `CODING_STANDARDS.md`: the rules a change is checked against.

## Deploy status

Live at <https://diofnk82bfv3a.cloudfront.net/lab/>, deployed on 2026-12-05 from commit `2b002a9`: `LabDemoSecretsStack`, `LabDemoSiteStack` and `LabDemoRebuildStack` in `us-east-1`. `LabDemoGithubOidcStack` is not deployed. The Contentful space is created, migrated and seeded, and the first Rebuild and the first Preview build succeeded (steps 1–13 of `docs/deploy.md`).

Still pending, in `docs/deploy.md`: checking the Publish Webhook (step 14), the Contentful webhook (15), content preview URLs (16), the first publish (17) and measuring publish to live. Until the webhook is wired, publishing in Contentful starts no Rebuild. The owner deploys from their own terminal with short-lived AWS SSO sessions; agents have no AWS credentials.

To regenerate the fixture images from the portfolio repo: `npm run fixtures:images -w web -- /path/to/juanton-dev-portfolio`.

## License

The code is MIT (`LICENSE`). The fonts in `web/src/fonts/` are under the SIL Open Font License 1.1: each one's copyright line and license text are in the `OFL-*.txt` files beside it.
