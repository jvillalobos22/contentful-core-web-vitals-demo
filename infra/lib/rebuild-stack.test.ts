import { Match } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";
import { type Resource, statementsOfRole, templates } from "./test-app.js";

const template = templates().rebuild;

const [functionId] = Object.keys(template.findResources("AWS::Lambda::Function"));

/** A cross-stack import of the resource whose logical id starts with `prefix`. */
const importOf = (stack: string, prefix: string) => ({
  "Fn::ImportValue": Match.stringLikeRegexp(`^${stack}:ExportsOutput(Ref|FnGetAtt)${prefix}`),
});

describe("RebuildStack resources", () => {
  it("is one webhook function with a URL and its log group: no build service in AWS", () => {
    const types = Object.values(template.toJSON().Resources as Record<string, Resource>)
      .map((r) => r.Type)
      .filter((t) => t !== "AWS::CDK::Metadata")
      .sort();
    expect(types).toEqual(
      [
        "AWS::IAM::Policy",
        "AWS::IAM::Role",
        "AWS::Lambda::Function",
        "AWS::Lambda::Permission",
        "AWS::Lambda::Permission",
        "AWS::Lambda::Url",
        "AWS::Logs::LogGroup",
      ].sort(),
    );
  });

  it("keeps the log group 30 days", () => {
    template.hasResourceProperties("AWS::Logs::LogGroup", { RetentionInDays: 30 });
  });
});

describe("RebuildStack Publish Webhook", () => {
  it("runs Node 22 on arm64 behind a public function URL (the shared secret is the auth)", () => {
    template.hasResourceProperties("AWS::Lambda::Function", { Runtime: "nodejs22.x", Architectures: ["arm64"] });
    template.hasResourceProperties("AWS::Lambda::Url", {
      AuthType: "NONE",
      TargetFunctionArn: { "Fn::GetAtt": [functionId, "Arn"] },
    });
    template.hasOutput("WebhookUrl", {});
  });

  it("knows the repository by name and both secrets by ARN, never their values", () => {
    template.hasResourceProperties("AWS::Lambda::Function", {
      Environment: {
        Variables: {
          WEBHOOK_SECRET_ARN: importOf("LabDemoSecretsStack", "WebhookSecret"),
          GITHUB_TOKEN_SECRET_ARN: importOf("LabDemoSecretsStack", "GithubDispatchToken"),
          GITHUB_REPOSITORY: "jvillalobos22/contentful-page-builder-demo",
        },
      },
    });
  });

  it("may read only the webhook secret and the dispatch token, and nothing else", () => {
    const statements = statementsOfRole(template, "PublishWebhookServiceRole");
    expect(statements).toHaveLength(2);
    for (const statement of statements) {
      expect(statement.Action).toEqual(["secretsmanager:GetSecretValue", "secretsmanager:DescribeSecret"]);
    }
    expect(statements.map((s) => JSON.stringify(s.Resource))).toEqual([
      expect.stringMatching(/^\{"Fn::ImportValue":"LabDemoSecretsStack:ExportsOutputRefWebhookSecret/),
      expect.stringMatching(/^\{"Fn::ImportValue":"LabDemoSecretsStack:ExportsOutputRefGithubDispatchToken/),
    ]);
    expect(JSON.stringify(statements)).not.toMatch(/ContentfulPreviewSecret/);
  });
});
