import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

interface Request {
  method: string;
  uri: string;
  querystring: Record<string, unknown>;
  headers: Record<string, unknown>;
  cookies: Record<string, unknown>;
}

/**
 * Evaluates the function file the way CloudFront does, as a plain script with a top-level
 * `handler`, in a fresh context with no Node globals.
 */
function loadHandler(): (event: { request: Request }) => Request {
  const source = readFileSync(new URL("./page-path-function.js", import.meta.url), "utf8");
  const context: { handler?: (event: { request: Request }) => Request } = {};
  runInNewContext(source, context);
  if (typeof context.handler !== "function") throw new Error("no top-level handler");
  return context.handler;
}

function viewerRequest(uri: string) {
  const request: Request = {
    method: "GET",
    uri,
    querystring: { q: { value: "1" } },
    headers: { host: { value: "d111111abcdef8.cloudfront.net" } },
    cookies: {},
  };
  return { version: "1.0", context: { eventType: "viewer-request" }, viewer: {}, request };
}

const handler = loadHandler();

describe("page path function", () => {
  it.each([
    ["/", "/index.html"],
    ["/lab", "/lab.html"],
    ["/lab/", "/lab.html"],
    ["/lab/how-it-works", "/lab/how-it-works.html"],
    ["/lab/work/checkout-redesign", "/lab/work/checkout-redesign.html"],
    ["/es/lab", "/es/lab.html"],
    ["/es/lab/work/checkout-redesign/", "/es/lab/work/checkout-redesign.html"],
  ])("maps the Page URL %s to the exported file %s", (uri, file) => {
    expect(handler(viewerRequest(uri)).uri).toBe(file);
  });

  it.each([
    "/index.html",
    "/404.html",
    "/lab.html",
    "/lab.txt",
    "/favicon.ico",
    "/_next/static/chunks/main-abc123.js",
    "/_next/static/media/font.woff2",
  ])("passes the file %s through unchanged", (uri) => {
    expect(handler(viewerRequest(uri)).uri).toBe(uri);
  });

  it("returns the request itself, with everything but the uri untouched", () => {
    const event = viewerRequest("/lab");
    const { method, querystring, headers, cookies } = event.request;

    const result = handler(event);

    expect(result).toBe(event.request);
    expect(result).toEqual({ method, uri: "/lab.html", querystring, headers, cookies });
  });
});
