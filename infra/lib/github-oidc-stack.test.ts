import { describe, expect, it } from "vitest";
import { DEPLOY_ROLE_NAME } from "./github-oidc-stack.js";
import { type Resource, statementsOfRole, templates } from "./test-app.js";

const template = templates().githubOidc;

describe("GithubOidcStack", () => {
  it("imports the account's GitHub OIDC provider instead of creating a second one", () => {
    template.resourceCountIs("AWS::IAM::OIDCProvider", 0);
    template.resourceCountIs("Custom::AWSCDKOpenIdConnectProvider", 0);
  });

  it("has one deploy role, named apart from the workout tracker's github-deploy", () => {
    template.resourceCountIs("AWS::IAM::Role", 1);
    expect(DEPLOY_ROLE_NAME).toBe("labdemo-github-deploy");
    template.hasResourceProperties("AWS::IAM::Role", { RoleName: "labdemo-github-deploy" });
  });

  it("trusts only main of this repo, by its immutable OIDC subject, for sts.amazonaws.com", () => {
    const [role] = Object.values(template.findResources("AWS::IAM::Role")) as Resource[];
    const [statement] = role.Properties.AssumeRolePolicyDocument.Statement;
    expect(statement.Action).toBe("sts:AssumeRoleWithWebIdentity");
    expect(JSON.stringify(statement.Principal.Federated)).toContain(
      ":oidc-provider/token.actions.githubusercontent.com",
    );
    expect(statement.Condition).toEqual({
      StringEquals: {
        "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
        "token.actions.githubusercontent.com:sub":
          "repo:jvillalobos22@5917138/contentful-page-builder-demo@0:ref:refs/heads/main",
      },
    });
  });

  describe("deploy role permissions", () => {
    const statements = statementsOfRole(template, "GithubDeployRole");
    const json = (value: unknown) => JSON.stringify(value);

    it("is exactly: assume the CDK bootstrap roles, sync the site bucket, invalidate the distribution", () => {
      expect(statements.map((s) => s.Action)).toEqual([
        "sts:AssumeRole",
        "s3:ListBucket",
        ["s3:PutObject", "s3:DeleteObject"],
        ["cloudfront:CreateInvalidation", "cloudfront:GetInvalidation"],
      ]);
    });

    it("assumes only the CDK bootstrap roles", () => {
      expect(json(statements[0].Resource)).toMatch(/:role\/cdk-hnb659fds-\*"/);
    });

    it("lists only the site bucket and writes only its objects", () => {
      expect(json(statements[1].Resource)).toMatch(/^\{"Fn::ImportValue":"LabDemoSiteStack:ExportsOutputFnGetAttSiteBucket[^"]*Arn/);
      expect(json(statements[2].Resource)).toMatch(/LabDemoSiteStack:ExportsOutputFnGetAttSiteBucket[^"]*Arn.*"\/\*"/);
    });

    it("invalidates only this distribution", () => {
      expect(json(statements[3].Resource)).toMatch(/:distribution\/.*LabDemoSiteStack:ExportsOutputRefSiteDistribution/);
    });

    it("has no wildcard resource", () => {
      expect(statements.filter((s) => [s.Resource].flat().includes("*"))).toEqual([]);
    });
  });
});
