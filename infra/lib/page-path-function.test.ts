import { existsSync, readdirSync, readFileSync } from "node:fs";
import { sep } from "node:path";
import { fileURLToPath } from "node:url";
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

type Response = { statusCode: number; headers: { location: { value: string } } };
const isResponse = (r: Request | Response): r is Response => "statusCode" in r;

/** The S3 key a URL ends up reading, following at most one redirect, as a browser would. */
function servedFile(uri: string): string {
  const first = handler(viewerRequest(uri)) as Request | Response;
  if (!isResponse(first)) return first.uri.slice(1);
  const second = handler(viewerRequest(new URL(first.headers.location.value, "https://x").pathname)) as Request | Response;
  if (isResponse(second)) throw new Error(`${uri} redirects twice`);
  return second.uri.slice(1);
}

describe("page path function", () => {
  it.each([
    ["/", "/index.html"],
    ["/lab/", "/lab/index.html"],
    ["/lab/how-it-works/", "/lab/how-it-works/index.html"],
    ["/es/lab/work/checkout-redesign/", "/es/lab/work/checkout-redesign/index.html"],
  ])("rewrites the Page URL %s to the exported file %s", (uri, file) => {
    expect((handler(viewerRequest(uri)) as Request).uri).toBe(file);
  });

  it.each([
    ["/lab", "/lab/"],
    ["/es/lab/work/checkout-redesign", "/es/lab/work/checkout-redesign/"],
  ])("redirects %s to its one URL %s, keeping the query string", (uri, target) => {
    const event = viewerRequest(uri);
    event.request.querystring = { utm_source: { value: "x" }, tag: { value: "a", multiValue: [{ value: "a" }, { value: "b" }] } };

    expect(handler(event)).toEqual({
      statusCode: 301,
      statusDescription: "Moved Permanently",
      headers: { location: { value: `${target}?utm_source=x&tag=a&tag=b` } },
    });
    const bare = viewerRequest(uri);
    bare.request.querystring = {};
    expect((handler(bare) as Response).headers.location.value).toBe(target);
  });

  it.each([
    "/index.html",
    "/404.html",
    "/lab/index.html",
    "/lab.txt",
    "/favicon.ico",
    "/_next/static/chunks/main-abc123.js",
    "/_next/static/media/font.woff2",
  ])("passes the file %s through unchanged", (uri) => {
    expect((handler(viewerRequest(uri)) as Request).uri).toBe(uri);
  });

  it("returns the request itself, with everything but the uri untouched", () => {
    const event = viewerRequest("/lab/");
    const { method, querystring, headers, cookies } = event.request;

    const result = handler(event);

    expect(result).toBe(event.request);
    expect(result).toEqual({ method, uri: "/lab/index.html", querystring, headers, cookies });
  });
});

// Every HTML file the export writes must be reachable from its clean URL, with or without
// the trailing slash. Reads the built web/dist when present (`npm run build` first), else
// the file list the export wrote when this test was written.
const DIST = fileURLToPath(new URL("../../web/dist", import.meta.url));
const EXPORTED_HTML = existsSync(DIST)
  ? readdirSync(DIST, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".html")).map((f) => f.split(sep).join("/"))
  : [
      "404.html",
      "404/index.html",
      "index.html",
      "lab/index.html",
      "lab/how-it-works/index.html",
      "lab/work/medi-cal-provider-portal/index.html",
      "es/lab/index.html",
      "es/lab/work/medi-cal-public-website/index.html",
    ];

describe(`every exported HTML file (${existsSync(DIST) ? "web/dist" : "fixture list"})`, () => {
  it.each(EXPORTED_HTML.map((file) => [file]))("serves %s from its clean URL", (file) => {
    const route = file === "index.html" ? "/" : file.endsWith("/index.html") ? `/${file.slice(0, -"index.html".length)}` : `/${file}`;
    expect(servedFile(route)).toBe(file);
    if (route !== "/" && route.endsWith("/")) expect(servedFile(route.slice(0, -1))).toBe(file);
  });
});
