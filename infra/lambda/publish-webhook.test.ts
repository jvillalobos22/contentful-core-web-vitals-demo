import {
  BatchGetBuildsCommand,
  type CodeBuildClient,
  ListBuildsForProjectCommand,
  StartBuildCommand,
} from "@aws-sdk/client-codebuild";
import type { LambdaFunctionURLEvent } from "aws-lambda";
import { describe, expect, it } from "vitest";
import { codeBuildRebuildTrigger } from "./codebuild-rebuild-trigger.js";
import { createHandler, SECRET_HEADER, TOPIC_HEADER } from "./publish-webhook.js";

const SECRET = "s3cret-shared-with-contentful";
const PROJECT = "LabDemoRebuild";
const PREVIEW_PROJECT = "LabDemoPreview";
const PUBLISH = "ContentManagement.Entry.publish";

interface FakeBuild {
  id: string;
  project: string;
  buildStatus: string;
  currentPhase: string;
  token: string;
  env: string;
}

/**
 * CodeBuild as the trigger sees it: each project's builds newest first, and StartBuild's
 * idempotency (same token and parameters → the same build; same token, other parameters,
 * project included → an error; tokens are taken as account-wide, the stricter reading).
 * Tests move a build through phases by editing it.
 */
function fakeCodeBuild() {
  const builds: FakeBuild[] = [];
  const startCalls: StartBuildCommand["input"][] = [];
  const client = {
    async send(command: unknown) {
      // Yield like a network call, so concurrent invocations interleave.
      await Promise.resolve();
      if (command instanceof ListBuildsForProjectCommand) {
        expect([PROJECT, PREVIEW_PROJECT]).toContain(command.input.projectName);
        return { ids: builds.filter((b) => b.project === command.input.projectName).reverse().map((b) => b.id) };
      }
      if (command instanceof BatchGetBuildsCommand) {
        return { builds: builds.filter((b) => command.input.ids?.includes(b.id)) };
      }
      if (command instanceof StartBuildCommand) {
        startCalls.push(command.input);
        const token = command.input.idempotencyToken ?? "";
        const project = command.input.projectName ?? "";
        const env = JSON.stringify([project, command.input.environmentVariablesOverride]);
        const same = builds.find((b) => b.token === token);
        if (same && same.env !== env) throw new Error("IdempotentParameterMismatchException");
        if (same) return { build: same };
        const id = `${project}:${builds.filter((b) => b.project === project).length + 1}`;
        const build = { id, project, buildStatus: "IN_PROGRESS", currentPhase: "QUEUED", token, env };
        builds.push(build);
        return { build };
      }
      throw new Error(`unexpected command ${String(command)}`);
    },
  };
  return { client: client as unknown as CodeBuildClient, builds, startCalls };
}

function handlerOn(client: CodeBuildClient, now: Date) {
  return createHandler({
    webhookSecret: async () => SECRET,
    triggers: {
      live: codeBuildRebuildTrigger(client, PROJECT),
      preview: codeBuildRebuildTrigger(client, PREVIEW_PROJECT),
    },
    now: () => now,
  });
}

function setup(now = new Date("2026-12-02T10:00:03Z")) {
  const codeBuild = fakeCodeBuild();
  return { ...codeBuild, handler: handlerOn(codeBuild.client, now) };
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
    const { handler, startCalls } = setup();

    const response = await handler(event);

    expect(response.statusCode).toBe(401);
    expect(startCalls).toHaveLength(0);
  });
});

describe("publish webhook topics", () => {
  it.each([
    "ContentManagement.Entry.create",
    "ContentManagement.Asset.create",
    "ContentManagement.Entry.unknown_future_action",
    "",
  ])("answers 202 ignored and starts nothing for %j", async (topic) => {
    const { handler, startCalls } = setup();

    const response = await handler(publish(SECRET, topic));

    expect(response.statusCode).toBe(202);
    expect(JSON.parse(response.body)).toMatchObject({ ignored: true });
    expect(startCalls).toHaveLength(0);
  });

  it.each([
    "ContentManagement.Entry.publish",
    "ContentManagement.Asset.publish",
    "ContentManagement.Entry.unpublish",
  ])("starts a Rebuild, and no Preview build, for %s", async (topic) => {
    const { handler, builds } = setup();

    const response = await handler(publish(SECRET, topic));

    expect(response.statusCode).toBe(202);
    expect(JSON.parse(response.body)).toMatchObject({ target: "live" });
    expect(builds.map((b) => b.project)).toEqual([PROJECT]);
  });

  it.each([
    "ContentManagement.Entry.auto_save",
    "ContentManagement.Entry.save",
    "ContentManagement.Asset.auto_save",
    "ContentManagement.Entry.archive",
    "ContentManagement.Entry.unarchive",
    "ContentManagement.Entry.delete",
  ])("starts a Preview build, and no Rebuild, for %s", async (topic) => {
    const { handler, builds } = setup();

    const response = await handler(publish(SECRET, topic));

    expect(response.statusCode).toBe(202);
    expect(JSON.parse(response.body)).toEqual({ target: "preview", status: "started", buildId: `${PREVIEW_PROJECT}:1` });
    expect(builds.map((b) => b.project)).toEqual([PREVIEW_PROJECT]);
  });
});

describe("publish webhook rebuild", () => {
  it("starts exactly one build for one publish, on the project, with PUBLISHED_AT", async () => {
    const { handler, startCalls } = setup(new Date("2026-12-02T10:00:03Z"));

    const response = await handler(publish());

    expect(JSON.parse(response.body)).toEqual({ target: "live", status: "started", buildId: `${PROJECT}:1` });
    expect(startCalls).toHaveLength(1);
    expect(startCalls[0]?.projectName).toBe(PROJECT);
    // The 10 s window's start: 2026-12-02T10:00:00Z.
    expect(startCalls[0]?.environmentVariablesOverride).toEqual([
      { name: "PUBLISHED_AT", value: String(Date.parse("2026-12-02T10:00:00Z") / 1000), type: "PLAINTEXT" },
    ]);
  });

  it("collapses a concurrent burst of publishes into one build", async () => {
    const { handler, builds } = setup();

    const responses = await Promise.all(Array.from({ length: 8 }, () => handler(publish())));

    expect(builds).toHaveLength(1);
    for (const response of responses) {
      expect(JSON.parse(response.body).buildId).toBe(builds[0]?.id);
    }
  });

  it.each(["QUEUED", "PROVISIONING", "INSTALL", "PRE_BUILD"])(
    "coalesces a later publish into a build still in %s, which hasn't fetched content",
    async (phase) => {
      const first = setup(new Date("2026-12-02T10:00:03Z"));
      await first.handler(publish());
      first.builds[0]!.currentPhase = phase;

      const later = handlerOn(first.client, new Date("2026-12-02T10:00:45Z"));
      const response = await later(publish());

      expect(first.builds).toHaveLength(1);
      expect(JSON.parse(response.body)).toEqual({ target: "live", status: "coalesced", buildId: first.builds[0]?.id });
    },
  );

  it.each([
    ["is in BUILD, so it may have fetched content already", "IN_PROGRESS", "BUILD"],
    ["has finished", "SUCCEEDED", "COMPLETED"],
    ["has failed", "FAILED", "COMPLETED"],
  ])("starts a second build when the first %s", async (_, buildStatus, currentPhase) => {
    const first = setup(new Date("2026-12-02T10:00:03Z"));
    await first.handler(publish());
    Object.assign(first.builds[0]!, { buildStatus, currentPhase });

    const later = handlerOn(first.client, new Date("2026-12-02T10:01:30Z"));
    const response = await later(publish());

    expect(first.builds).toHaveLength(2);
    expect(JSON.parse(response.body)).toEqual({ target: "live", status: "started", buildId: `${PROJECT}:2` });
  });
});

describe("publish webhook Preview builds", () => {
  const autoSave = () => publish(SECRET, "ContentManagement.Entry.auto_save");

  it("collapses an editor's burst of auto-saves into one Preview build", async () => {
    const { handler, builds, client } = setup();

    await Promise.all(Array.from({ length: 8 }, () => handler(autoSave())));
    // Still typing: a later auto-save lands while that build is installing.
    builds[0]!.currentPhase = "INSTALL";
    const later = await handlerOn(client, new Date("2026-12-02T10:00:40Z"))(autoSave());

    expect(builds).toHaveLength(1);
    expect(JSON.parse(later.body)).toEqual({ target: "preview", status: "coalesced", buildId: `${PREVIEW_PROJECT}:1` });
  });

  it("never folds a save into a waiting Rebuild, or a publish into a waiting Preview build", async () => {
    const { builds, client } = setup();

    await handlerOn(client, new Date("2026-12-02T10:00:03Z"))(publish());
    builds[0]!.currentPhase = "INSTALL";
    await handlerOn(client, new Date("2026-12-02T10:00:20Z"))(autoSave());
    builds[1]!.currentPhase = "INSTALL";
    const response = await handlerOn(client, new Date("2026-12-02T10:00:40Z"))(publish());

    expect(builds.map((b) => b.id)).toEqual([`${PROJECT}:1`, `${PREVIEW_PROJECT}:1`]);
    expect(JSON.parse(response.body)).toEqual({ target: "live", status: "coalesced", buildId: `${PROJECT}:1` });
  });

  it("starts both builds when a publish and a save land in the same 10 s window", async () => {
    const { handler, builds, startCalls } = setup();

    const [live, preview] = await Promise.all([handler(publish()), handler(autoSave())]);

    expect(JSON.parse(live!.body)).toMatchObject({ target: "live", status: "started" });
    expect(JSON.parse(preview!.body)).toMatchObject({ target: "preview", status: "started" });
    expect(builds.map((b) => b.project).sort()).toEqual([PREVIEW_PROJECT, PROJECT]);
    expect(new Set(startCalls.map((c) => c.idempotencyToken)).size).toBe(2);
  });
});
