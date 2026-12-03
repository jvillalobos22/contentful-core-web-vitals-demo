import type { LambdaFunctionURLEvent } from "aws-lambda";
import { describe, expect, it } from "vitest";
import { DISPATCH_EVENT_TYPE, githubDispatchRebuildTrigger } from "./github-dispatch-rebuild-trigger.js";
import { createHandler, SECRET_HEADER, TOPIC_HEADER } from "./publish-webhook.js";

const SECRET = "s3cret-shared-with-contentful";
const TOKEN = "github_pat_fine_grained";
const REPOSITORY = "jvillalobos22/contentful-page-builder-demo";
const PUBLISH = "ContentManagement.Entry.publish";

interface Dispatch {
  url: string;
  headers: Record<string, string>;
  body: { event_type: string; client_payload: { dispatch_id: string; published_at: number; topic: string } };
}

/** The GitHub REST API as the trigger sees it: 204 for a dispatch, or `status` to fail it. */
function fakeGithub(status = 204) {
  const dispatches: Dispatch[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    // Yield like a network call, so concurrent invocations interleave.
    await Promise.resolve();
    dispatches.push({
      url,
      headers: init.headers as Record<string, string>,
      body: JSON.parse(init.body as string),
    });
    return new Response(status === 204 ? null : '{"message":"Bad credentials"}', { status });
  }) as typeof globalThis.fetch;
  return { fetch, dispatches };
}

function setup({ now = new Date("2026-12-02T10:00:03.250Z"), status = 204 } = {}) {
  const github = fakeGithub(status);
  const handler = createHandler({
    webhookSecret: async () => SECRET,
    trigger: githubDispatchRebuildTrigger({ repository: REPOSITORY, token: async () => TOKEN, fetch: github.fetch }),
    now: () => now,
  });
  return { ...github, handler };
}

function webhook(headers: Record<string, string>): LambdaFunctionURLEvent {
  return {
    version: "2.0",
    routeKey: "$default",
    rawPath: "/",
    rawQueryString: "",
    headers,
    body: JSON.stringify({ sys: { id: "landing", type: "Entry" } }),
    isBase64Encoded: false,
    requestContext: { http: { method: "POST" } },
  } as unknown as LambdaFunctionURLEvent;
}

const publish = (secret = SECRET, topic = PUBLISH) =>
  webhook({ [SECRET_HEADER]: secret, [TOPIC_HEADER]: topic, "content-type": "application/vnd.contentful.management.v1+json" });

describe("publish webhook secret", () => {
  it.each([
    ["a wrong secret", publish("wrong")],
    ["a secret that is a prefix of the real one", publish(SECRET.slice(0, -1))],
    ["no secret header", webhook({ [TOPIC_HEADER]: PUBLISH })],
  ])("answers 401 and dispatches nothing for %s", async (_, event) => {
    const { handler, dispatches } = setup();

    const response = await handler(event);

    expect(response.statusCode).toBe(401);
    expect(dispatches).toHaveLength(0);
  });
});

describe("publish webhook topics", () => {
  it.each([
    "ContentManagement.Entry.save",
    "ContentManagement.Entry.auto_save",
    "ContentManagement.Entry.create",
    "ContentManagement.Asset.archive",
    "",
  ])("answers 202 ignored and dispatches nothing for %j", async (topic) => {
    const { handler, dispatches } = setup();

    const response = await handler(publish(SECRET, topic));

    expect(response.statusCode).toBe(202);
    expect(JSON.parse(response.body)).toMatchObject({ ignored: true });
    expect(dispatches).toHaveLength(0);
  });

  it.each([
    "ContentManagement.Entry.publish",
    "ContentManagement.Asset.publish",
    "ContentManagement.Entry.unpublish",
  ])("dispatches a Rebuild for %s", async (topic) => {
    const { handler, dispatches } = setup();

    const response = await handler(publish(SECRET, topic));

    expect(response.statusCode).toBe(202);
    expect(dispatches).toHaveLength(1);
    expect(dispatches[0]?.body.client_payload.topic).toBe(topic);
  });
});

describe("publish webhook rebuild", () => {
  it("dispatches exactly once for one publish, to this repo, with the token and the receive time", async () => {
    const { handler, dispatches } = setup({ now: new Date("2026-12-02T10:00:03.250Z") });

    const response = await handler(publish());

    expect(response.statusCode).toBe(202);
    const receivedMs = Date.parse("2026-12-02T10:00:03.250Z");
    expect(JSON.parse(response.body)).toEqual({ status: "dispatched", buildId: `publish-${receivedMs}` });
    expect(dispatches).toHaveLength(1);
    expect(dispatches[0]?.url).toBe(`https://api.github.com/repos/${REPOSITORY}/dispatches`);
    expect(dispatches[0]?.headers.authorization).toBe(`Bearer ${TOKEN}`);
    expect(dispatches[0]?.body).toEqual({
      event_type: DISPATCH_EVENT_TYPE,
      client_payload: { dispatch_id: `publish-${receivedMs}`, published_at: Math.floor(receivedMs / 1000), topic: PUBLISH },
    });
  });

  it("dispatches every publish of a burst and leaves the collapse to the workflow's concurrency group", async () => {
    const { handler, dispatches } = setup();

    const responses = await Promise.all(Array.from({ length: 8 }, () => handler(publish())));

    // No state in the Lambda: GitHub keeps one Rebuild running and only the newest
    // waiting (.github/workflows/rebuild.yml, tested in lib/rebuild-workflow.test.ts).
    expect(dispatches).toHaveLength(8);
    for (const response of responses) {
      expect(response.statusCode).toBe(202);
      expect(JSON.parse(response.body).status).toBe("dispatched");
    }
  });

  it("fails the invocation when GitHub refuses the dispatch, so Contentful sees an error", async () => {
    const { handler } = setup({ status: 401 });

    await expect(handler(publish())).rejects.toThrow(/repository_dispatch .* failed: 401/);
  });
});
