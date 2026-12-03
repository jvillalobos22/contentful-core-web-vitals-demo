# Page URLs end in a slash; CloudFront rewrites them to index.html and redirects the slashless form

Supersedes the page-path part of [ADR 0003](0003-static-hosting-on-s3-cloudfront-default-domain.md), which assumed `trailingSlash: false` (`/lab` served from `lab.html`).

The web foundation shipped `trailingSlash: true` ([ADR 0001](0001-static-export-with-a-content-source-boundary.md), decision log 2026-12-02), so the export writes every Page as `<route>/index.html`, plus `404.html` and `404/index.html`. Every link, canonical and hreflang URL the site emits ends in `/`. The viewer-request CloudFront Function (`infra/lib/page-path-function.js`) now:

- rewrites a URI ending in `/` to `<uri>index.html` (`/` → `/index.html`, `/lab/` → `/lab/index.html`);
- answers a slashless Page URL (`/lab`) with a 301 to `/lab/`, keeping the query string;
- passes a path whose last segment has a `.` through unchanged.

The distribution still maps 403 and 404 to `/404.html` with status 404; the export writes that file.

## Considered options

- *Rewrite `/lab` to `/lab/index.html` too.* No extra round trip, but every Page answers at two URLs. The canonical tag points at the slash form, so the slashless copy is a duplicate for crawlers. Relative URLs would also resolve differently under the two forms (the site uses none today, which is why it is a weaker argument).
- *Switch the web export back to `trailingSlash: false`.* The ADR 0003 function would then work unchanged, but the site's canonical URLs, hreflang, e2e assertions and the baseline Measurement all use the slash form, and `<route>/index.html` is what any static server resolves without a function.
- *Redirect slashless paths (chosen).* One URL per Page, matching the canonical tag. The cost is one 301 for a visitor who types `/lab`, cached by the browser.

## Consequences

- `page-path-function.test.ts` walks `web/dist` when it exists (a recorded list otherwise) and asserts each HTML file is served from its clean URL, with and without the trailing slash. A change to `trailingSlash` fails it.
- Links to the demo should use the slash form to skip the redirect.
