import { type CodePipelineClient, StartPipelineExecutionCommand } from "@aws-sdk/client-codepipeline";
import type { LambdaFunctionURLEvent } from "aws-lambda";
import { describe, expect, it } from "vitest";
import { pipelineRebuildTrigger } from "./pipeline-rebuild-trigger.js";
import { createHandler, SECRET_HEADER, TOPIC_HEADER } from "./publish-webhook.js";

const SECRET = "s3cret-shared-with-contentful";
const PIPELINE = "LabDemoRebuild";
const PUBLISH = "ContentManagement.Entry.publish";

/** CodePipeline as the trigger sees it: every StartPipelineExecution starts a new execution. */
function fakeCodePipeline() {
  const starts: StartPipelineExecutionCommand["input"][] = [];
  const client = {
    async send(command: unknown) {
      // Yield like a network call, so concurrent invocations interleave.
      await Promise.resolve();
      if (!(command instanceof StartPipelineExecutionCommand)) throw new Error(`unexpected command ${String(command)}`);
      starts.push(command.input);
      return { pipelineExecutionId: `execution-${starts.length}` };
    },
  };
  return { client: client as unknown as CodePipelineClient, starts };
}

function setup(now = new Date("2026-12-02T10:00:03Z")) {
  const pipeline = fakeCodePipeline();
  const handler = createHandler({
    webhookSecret: async () => SECRET,
    trigger: pipelineRebuildTrigger(pipeline.client, PIPELINE),
    now: () => now,
  });
  return { ...pipeline, handler };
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
  ])("answers 401 and starts nothing for %s", async (_, event) => {
    const { handler, starts } = setup();

    const response = await handler(event);

    expect(response.statusCode).toBe(401);
    expect(starts).toHaveLength(0);
  });
});

describe("publish webhook topics", () => {
  it.each([
    "ContentManagement.Entry.save",
    "ContentManagement.Entry.auto_save",
    "ContentManagement.Entry.create",
    "ContentManagement.Asset.archive",
    "",
  ])("answers 202 ignored and starts nothing for %j", async (topic) => {
    const { handler, starts } = setup();

    const response = await handler(publish(SECRET, topic));

    expect(response.statusCode).toBe(202);
    expect(JSON.parse(response.body)).toMatchObject({ ignored: true });
    expect(starts).toHaveLength(0);
  });

  it.each([
    "ContentManagement.Entry.publish",
    "ContentManagement.Asset.publish",
    "ContentManagement.Entry.unpublish",
  ])("starts a Rebuild for %s", async (topic) => {
    const { handler, starts } = setup();

    const response = await handler(publish(SECRET, topic));

    expect(response.statusCode).toBe(202);
    expect(starts).toHaveLength(1);
  });
});

describe("publish webhook rebuild", () => {
  it("starts exactly one execution of the pipeline for one publish, with the exact PUBLISHED_AT", async () => {
    const { handler, starts } = setup(new Date("2026-12-02T10:00:03.900Z"));

    const response = await handler(publish());

    expect(JSON.parse(response.body)).toEqual({ status: "started", buildId: "execution-1" });
    expect(starts).toEqual([
      {
        name: PIPELINE,
        variables: [{ name: "PUBLISHED_AT", value: String(Date.parse("2026-12-02T10:00:03Z") / 1000) }],
      },
    ]);
  });

  // The burst collapses in the pipeline, not here: SUPERSEDED mode lets the newest waiting
  // execution replace older ones between stages (rebuild-stack.test.ts locks the mode). The
  // webhook's part is to hand every publish to the pipeline, none lost and none doubled.
  it("hands each publish of a concurrent burst to the pipeline exactly once", async () => {
    const { handler, starts } = setup();

    const responses = await Promise.all(Array.from({ length: 8 }, () => handler(publish())));

    expect(starts).toHaveLength(8);
    expect(responses.map((r) => JSON.parse(r.body).buildId).sort()).toEqual(
      Array.from({ length: 8 }, (_, i) => `execution-${i + 1}`).sort(),
    );
  });
});
