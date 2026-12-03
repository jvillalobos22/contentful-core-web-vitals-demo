import { App } from "aws-cdk-lib";
import { describe, expect, it } from "vitest";
import { defineStacks } from "./app.js";
import { testApp } from "./test-app.js";
import { testTmpDir } from "./test-tmp.js";

/**
 * The CloudFormation stack names the deployed app uses. A stack id is its stack name, so
 * renaming one makes `cdk deploy --all` create a new stack beside the old one: for
 * LabDemoSiteStack, a new distribution on a new cloudfront.net name. All start with
 * LabDemo so they never collide with the owner's other stacks in the account. Never
 * update this list to make the test pass; restore the id in lib/app.ts instead.
 */
const STACK_NAMES = ["LabDemoGithubOidcStack", "LabDemoSecretsStack", "LabDemoSiteStack", "LabDemoRebuildStack"];

function synthApp() {
  return testApp().app.synth();
}

describe("the deployed app", () => {
  it("keeps its stack names, all prefixed LabDemo", () => {
    const assembly = synthApp();
    expect(assembly.stacks.map((s) => s.stackName).sort()).toEqual([...STACK_NAMES].sort());
    expect(assembly.stacks.map((s) => s.id).sort()).toEqual([...STACK_NAMES].sort());
    for (const name of STACK_NAMES) expect(name).toMatch(/^LabDemo/);
  });

  it("deploys every stack to us-east-1", () => {
    for (const stack of synthApp().stacks) expect(stack.environment.region).toBe("us-east-1");
  });

  it("deploys LabDemoRebuildStack after the secrets and the site it references", () => {
    const assembly = synthApp();
    const deps = (name: string) =>
      assembly
        .getStackByName(name)
        .dependencies.map((d) => d.id)
        .filter((id) => STACK_NAMES.includes(id))
        .sort();
    expect(deps("LabDemoRebuildStack")).toEqual(["LabDemoSecretsStack", "LabDemoSiteStack"]);
    expect(deps("LabDemoSiteStack")).toEqual([]);
    expect(deps("LabDemoSecretsStack")).toEqual([]);
  });

  it("has the site's distribution under its locked logical id", () => {
    const template = synthApp().getStackByName("LabDemoSiteStack").template;
    expect(Object.keys(template.Resources)).toContain("SiteDistribution3FF9535D");
  });

  it("refuses to synth without a budget alert email", () => {
    expect(() => defineStacks(new App({ outdir: testTmpDir("cdk.out-") }), { siteDir: "/nonexistent", env: {} })).toThrow(/BUDGET_ALERT_EMAIL/);
  });
});
