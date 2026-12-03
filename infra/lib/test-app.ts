import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { App } from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import { defineStacks } from "./app.js";
import { testTmpDir } from "./test-tmp.js";

export const TEST_BUDGET_EMAIL = "owner@example.com";

/**
 * The real app as `bin/infra.ts` builds it, for assertion tests: a stand-in for `web/dist`
 * (tests run before, or without, the web build), a placeholder budget email, and no
 * Lambda bundling (`cdk synth` still bundles).
 */
export function testApp() {
  const siteDir = testTmpDir("site-");
  writeFileSync(join(siteDir, "index.html"), "<!doctype html>");
  const app = new App({
    outdir: testTmpDir("cdk.out-"),
    context: {
      budgetAlertEmail: TEST_BUDGET_EMAIL,
      "aws:cdk:bundling-stacks": [],
      "@aws-cdk/core:defaultCrossStackReferences": "strong",
    },
  });
  const stacks = defineStacks(app, { siteDir, env: {} });
  return { app, ...stacks };
}

export type Resource = any;

export function templates() {
  const { site, secrets, rebuild, githubOidc } = testApp();
  return {
    site: Template.fromStack(site),
    secrets: Template.fromStack(secrets),
    rebuild: Template.fromStack(rebuild),
    githubOidc: Template.fromStack(githubOidc),
  };
}

/** Logical id of a resource, from a `{ Ref }` or `{ "Fn::GetAtt": [id, ...] }`. */
export function refId(ref: any): string {
  return ref.Ref ?? ref["Fn::GetAtt"][0];
}

/** Every statement of every IAM policy attached to the role with this logical id prefix. */
export function statementsOfRole(template: Template, rolePrefix: string): any[] {
  const policies = Object.values(template.findResources("AWS::IAM::Policy")) as Resource[];
  return policies
    .filter((p) => p.Properties.Roles.some((r: any) => refId(r).startsWith(rolePrefix)))
    .flatMap((p) => p.Properties.PolicyDocument.Statement);
}
