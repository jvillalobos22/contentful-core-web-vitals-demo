import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { DISPATCH_EVENT_TYPE, type DispatchPayload } from "../lambda/github-dispatch-rebuild-trigger.js";

/** The Rebuild runs in GitHub Actions; these tests hold it to the Lambda's side of the contract. */
const source = readFileSync(new URL("../../.github/workflows/rebuild.yml", import.meta.url), "utf8");
const workflow = parse(source);
const steps: { uses?: string; run?: string; with?: Record<string, unknown>; env?: Record<string, string> }[] =
  workflow.jobs.rebuild.steps;

/** Index of the first step whose `uses` or `run` contains `text`. */
const stepIndex = (text: string) => {
  const index = steps.findIndex((s) => (s.uses ?? s.run ?? "").includes(text));
  expect(index, text).toBeGreaterThanOrEqual(0);
  return index;
};

describe("Rebuild workflow triggers", () => {
  it("runs on the Publish Webhook's dispatch type and by hand, nothing else", () => {
    expect(Object.keys(workflow.on).sort()).toEqual(["repository_dispatch", "workflow_dispatch"]);
    expect(workflow.on.repository_dispatch.types).toEqual([DISPATCH_EVENT_TYPE]);
  });

  it("reads only client_payload fields the Lambda sends", () => {
    const sent: (keyof DispatchPayload)[] = ["dispatch_id", "published_at", "topic"];
    const read = [...source.matchAll(/client_payload\.(\w+)/g)].map((m) => m[1]);
    expect(read.length).toBeGreaterThan(0);
    for (const field of read) expect(sent).toContain(field);
  });
});

describe("Rebuild workflow debounce", () => {
  it("runs one Rebuild at a time in a fixed group and never cancels one in progress", () => {
    // GitHub keeps at most one waiting run per group and cancels the older waiting run
    // when a newer one queues: that collapses a burst to the running run plus one more.
    expect(workflow.concurrency).toEqual({ group: "rebuild", "cancel-in-progress": false });
  });
});

describe("Rebuild workflow job", () => {
  it("may read the repo and request an OIDC token, nothing more", () => {
    expect(workflow.permissions).toEqual({ contents: "read", "id-token": "write" });
  });

  it("builds on Node 22 with the delivery token from Actions secrets", () => {
    expect(steps[stepIndex("actions/setup-node")]?.with?.["node-version"]).toBe(22);
    expect(steps[stepIndex("npm run build")]?.env).toEqual({
      CONTENTFUL_SPACE_ID: "${{ secrets.CONTENTFUL_SPACE_ID }}",
      CONTENTFUL_DELIVERY_TOKEN: "${{ secrets.CONTENTFUL_DELIVERY_TOKEN }}",
    });
  });

  it("deploys with the OIDC deploy role in us-east-1, with no stored AWS keys", () => {
    expect(steps[stepIndex("aws-actions/configure-aws-credentials")]?.with).toEqual({
      "role-to-assume": "${{ vars.AWS_DEPLOY_ROLE_ARN }}",
      "aws-region": "us-east-1",
    });
    expect(source).not.toMatch(/AWS_ACCESS_KEY_ID|AWS_SECRET_ACCESS_KEY/);
  });

  it("checks out, installs, builds, signs in, syncs assets then Pages, invalidates, waits, reports", () => {
    const order = [
      "actions/checkout",
      "actions/setup-node",
      "npm ci",
      "npm run build",
      "aws-actions/configure-aws-credentials",
      'aws s3 sync "$SITE_DIR/_next/static"',
      '--delete --exclude "_next/static/*"',
      "aws cloudfront create-invalidation",
      "PUBLISH_TO_LIVE_SECONDS",
    ].map(stepIndex);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(steps[stepIndex("create-invalidation")]?.run).toContain("aws cloudfront wait invalidation-completed");
  });

  it("reports publish→live from the dispatch's receive time, only for dispatched runs", () => {
    expect(workflow.jobs.rebuild.env.PUBLISHED_AT).toBe("${{ github.event.client_payload.published_at }}");
    expect(steps[stepIndex("PUBLISH_TO_LIVE_SECONDS")]).toMatchObject({ if: "env.PUBLISHED_AT != ''" });
  });
});
