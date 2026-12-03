// CloudFront Function (runtime cloudfront-js-2.0), viewer request, default behaviour only.
//
// Maps a Page's clean URL to the file Next's static export wrote for it. With
// `trailingSlash: false` the export writes `/lab` as `lab.html` and `/lab/how-it-works`
// as `lab/how-it-works.html`, and the root as `index.html`. So:
//   /                     -> /index.html
//   /lab, /lab/           -> /lab.html
//   /es/lab/work/foo      -> /es/lab/work/foo.html
// A path whose last segment has a "." is a file (`/_next/static/...js`, `/lab.txt`,
// `/favicon.ico`) and passes through unchanged. A Page that doesn't exist maps to a
// missing object, which the distribution answers with `/404.html`.
//
// Plain script, no exports: CloudFront calls the top-level handler. Tested by
// page-path-function.test.ts, which evaluates this file.
function handler(event) {
  var request = event.request;
  var uri = request.uri;

  if (uri.length > 1 && uri.charAt(uri.length - 1) === "/") {
    uri = uri.slice(0, -1);
  }
  var lastSegment = uri.slice(uri.lastIndexOf("/") + 1);

  if (uri === "" || uri === "/") {
    request.uri = "/index.html";
  } else if (lastSegment.indexOf(".") === -1) {
    request.uri = uri + ".html";
  }
  return request;
}
