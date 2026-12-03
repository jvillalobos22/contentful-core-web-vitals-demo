import type { LambdaFunctionURLEvent } from "aws-lambda";
import { describe, expect, it } from "vitest";
import { createHandler, FIELD_VITALS_NAMESPACE, MAX_BEACON_BYTES } from "./field-vitals.js";

const NOW = Date.parse("2026-12-03T10:00:00Z");

function post(body: string, { base64 = false, method = "POST" } = {}): LambdaFunctionURLEvent {
  return {
    body: base64 ? Buffer.from(body).toString("base64") : body,
    isBase64Encoded: base64,
    headers: {},
    requestContext: { http: { method, sourceIp: "203.0.113.7", userAgent: "test" } },
  } as unknown as LambdaFunctionURLEvent;
}

async function send(event: LambdaFunctionURLEvent) {
  const lines: string[] = [];
  const response = await createHandler({ log: (line) => lines.push(line), now: () => NOW })(event);
  return { status: response.statusCode, lines };
}

describe("Field Vitals beacon endpoint", () => {
  it("turns a beacon into one EMF line with a value per metric under its route", async () => {
    const { status, lines } = await send(post('{"p":"/es/lab/how-it-works/","LCP":684,"INP":48,"CLS":0.0123}'));
    expect(status).toBe(204);
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? "")).toEqual({
      _aws: {
        Timestamp: NOW,
        CloudWatchMetrics: [
          {
            Namespace: FIELD_VITALS_NAMESPACE,
            Dimensions: [["Route"]],
            Metrics: [
              { Name: "LCP", Unit: "Milliseconds" },
              { Name: "INP", Unit: "Milliseconds" },
              { Name: "CLS", Unit: "None" },
            ],
          },
        ],
      },
      Route: "/lab/[slug]/",
      path: "/es/lab/how-it-works/",
      LCP: 684,
      INP: 48,
      CLS: 0.0123,
    });
  });

  it("reads a base64 body, which a function URL sends when there is no text content type", async () => {
    const { status, lines } = await send(post('{"p":"/lab/","CLS":0}', { base64: true }));
    expect(status).toBe(204);
    expect(JSON.parse(lines[0] ?? "")).toMatchObject({ Route: "/lab/", path: "/lab/", CLS: 0 });
  });

  it.each([
    ["/lab/", "/lab/"],
    ["/es/lab/", "/lab/"],
    ["/lab/how-it-works/", "/lab/[slug]/"],
    ["/lab/work/medi-cal-provider-portal/", "/lab/work/[slug]/"],
    ["/es/lab/work/medi-cal-public-website/", "/lab/work/[slug]/"],
  ])("files %s under the route %s, so metric count stays fixed", async (path, route) => {
    const { lines } = await send(post(JSON.stringify({ p: path, LCP: 700 })));
    expect(JSON.parse(lines[0] ?? "").Route).toBe(route);
  });

  it("clamps values into range instead of letting one skew p75", async () => {
    const { status, lines } = await send(post('{"p":"/lab/","LCP":9e9,"INP":-5,"CLS":50}'));
    expect(status).toBe(204);
    expect(JSON.parse(lines[0] ?? "")).toMatchObject({ LCP: 60_000, INP: 0, CLS: 10 });
  });

  it("logs nothing about the visitor", async () => {
    const { lines } = await send(post('{"p":"/lab/","LCP":700}'));
    expect(lines.join()).not.toContain("203.0.113.7");
    expect(Object.keys(JSON.parse(lines[0] ?? "")).sort()).toEqual(["LCP", "Route", "_aws", "path"]);
  });

  it.each([
    ["not JSON", "hello"],
    ["an array", "[1,2]"],
    ["no path", '{"LCP":700}'],
    ["a path outside /lab", '{"p":"/admin/","LCP":700}'],
    ["a path with a query", '{"p":"/lab/?email=a@b.c","LCP":700}'],
    ["no metric", '{"p":"/lab/"}'],
    ["an unknown metric", '{"p":"/lab/","FID":20}'],
    ["a string value", '{"p":"/lab/","LCP":"700"}'],
    ["a null value", '{"p":"/lab/","LCP":null}'],
  ])("rejects %s with 400 and logs nothing", async (_, body) => {
    const { status, lines } = await send(post(body));
    expect(status).toBe(400);
    expect(lines).toEqual([]);
  });

  it("rejects a body over the size limit with 413", async () => {
    const body = JSON.stringify({ p: "/lab/", LCP: 700, pad: "x".repeat(MAX_BEACON_BYTES) });
    const { status, lines } = await send(post(body));
    expect(status).toBe(413);
    expect(lines).toEqual([]);
  });

  it("answers anything but POST with 405", async () => {
    const { status } = await send(post('{"p":"/lab/","LCP":700}', { method: "GET" }));
    expect(status).toBe(405);
  });
});
