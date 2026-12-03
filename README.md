# Contentful page builder demo

A CMS-driven page builder demo for juanvillalobos.me (see docs/plan.md).

Decision log: docs/decisions.md

## Run it locally

Needs Node 20 or newer. Without Contentful credentials the site builds from the Fixture Space in `web/src/content/fixtures/`.

```sh
npm ci
npm run dev                # next dev on http://localhost:3000/lab
```

The checks, from the repo root:

```sh
npm run typecheck
npm test                   # Vitest: pure functions and the Content Source contract
npm run build              # static export into web/dist
npm run serve -w web       # serve web/dist on http://127.0.0.1:4310/lab/
flock /tmp/contentful-demo-heavy.lock npm run e2e   # Playwright against web/dist (build first)
npm run measure -- <label> # clean build + Lighthouse CI + first-load JS -> measurements/<label>.json
```

Routes: `/lab/` (landing Page), `/lab/how-it-works/`, `/lab/work/<slug>/` (Case Studies), and the same under `/es/lab/`. Set `NEXT_PUBLIC_PREVIEW=1` at build time to see a warning where a Section has no block.

Lighthouse uses `/usr/bin/google-chrome`; set `CHROME_PATH` to use another Chrome. The how-it-works numbers come from `web/src/content/fixtures/measurements.json`; refresh them with `npm run measure:to-fixture -- <label>` and rebuild.

To regenerate the fixture images from the portfolio repo: `npm run fixtures:images -w web -- /path/to/juanton-dev-portfolio`.
