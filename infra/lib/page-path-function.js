// CloudFront Function (runtime cloudfront-js-2.0), viewer request, default behaviour only.
//
// Maps a Page's URL to the file Next's static export wrote for it. The export uses
// `trailingSlash: true` (web/next.config.ts), so every Page is `<route>/index.html` and
// the site links, canonicals and hreflang all end in "/". So:
//   /, /lab/, /es/lab/work/foo/  -> rewritten to <uri>index.html
//   /lab, /es/lab/work/foo       -> 301 to /lab/, /es/lab/work/foo/ (query string kept)
// Slashless paths redirect rather than rewrite so each Page has one URL, the one its
// canonical tag names; a rewrite would serve the same Page at two URLs.
// A path whose last segment has a "." is a file (`/_next/static/...js`, `/404.html`,
// `/favicon.ico`) and passes through unchanged. A Page that doesn't exist maps to a
// missing object, which the distribution answers with `/404.html`.
//
// Plain script, no exports: CloudFront calls the top-level handler. Tested by
// page-path-function.test.ts, which evaluates this file.
function handler(event) {
  var request = event.request;
  var uri = request.uri;

  if (uri.charAt(uri.length - 1) === "/") {
    request.uri = uri + "index.html";
    return request;
  }
  if (uri.slice(uri.lastIndexOf("/") + 1).indexOf(".") !== -1) {
    return request;
  }
  return {
    statusCode: 301,
    statusDescription: "Moved Permanently",
    headers: { location: { value: uri + "/" + queryString(request.querystring) } },
  };
}

function queryString(querystring) {
  var parts = [];
  for (var key in querystring) {
    var values = querystring[key].multiValue || [querystring[key]];
    for (var i = 0; i < values.length; i++) parts.push(key + "=" + values[i].value);
  }
  return parts.length > 0 ? "?" + parts.join("&") : "";
}
