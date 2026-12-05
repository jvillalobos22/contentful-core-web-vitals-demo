import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";
import { REBUILD_BUILDSPEC } from "./rebuild-buildspec.js";
import { METRIC_NAMESPACE, PREVIEW_PROJECT_NAME, REBUILD_PROJECT_NAME, RebuildStack, SITE_DIR } from "./rebuild-stack.js";
import { type Resource, refId, statementsOfRole, templates, testApp } from "./test-app.js";

const template = templates().rebuild;

const projectIdOf = (prefix: string) => Object.keys(template.findResources("AWS::CodeBuild::Project")).find((id) => id.startsWith(prefix))!;
const projectId = projectIdOf("RebuildProject");
const previewProjectId = projectIdOf("PreviewProject");
const project = template.findResources("AWS::CodeBuild::Project")[projectId] as Resource;
const previewProject = template.findResources("AWS::CodeBuild::Project")[previewProjectId] as Resource;
const [functionId] = Object.keys(template.findResources("AWS::Lambda::Function"));

/** A cross-stack import of the resource whose logical id starts with `prefix`. */
const importOf = (stack: string, prefix: string) => ({
  "Fn::ImportValue": Match.stringLikeRegexp(`^${stack}:ExportsOutput(Ref|FnGetAtt)${prefix}`),
});

describe("RebuildStack resources", () => {
  it("is the Rebuild and Preview projects, one webhook function with a URL, their logs, and the source bucket", () => {
    const types = Object.values(template.toJSON().Resources as Record<string, Resource>)
      .map((r) => r.Type)
      .filter((t) => t !== "AWS::CDK::Metadata")
      .sort();
    expect(types).toEqual(
      [
        "AWS::CodeBuild::Project",
        "AWS::CodeBuild::Project",
        "AWS::IAM::Policy",
        "AWS::IAM::Policy",
        "AWS::IAM::Policy",
        "AWS::IAM::Role",
        "AWS::IAM::Role",
        "AWS::IAM::Role",
        "AWS::Lambda::Function",
        "AWS::Lambda::Permission",
        "AWS::Lambda::Permission",
        "AWS::Lambda::Url",
        "AWS::Logs::LogGroup",
        "AWS::Logs::LogGroup",
        "AWS::Logs::LogGroup",
        "AWS::S3::Bucket",
        "AWS::S3::BucketPolicy",
      ].sort(),
    );
  });

  it("keeps every log group 30 days, one per project", () => {
    const groups = Object.values(template.findResources("AWS::Logs::LogGroup")) as Resource[];
    expect(groups.map((g) => g.Properties.RetentionInDays)).toEqual([30, 30, 30]);
    expect(refId(project.Properties.LogsConfig.CloudWatchLogs.GroupName)).toMatch(/^RebuildLogs/);
    expect(refId(previewProject.Properties.LogsConfig.CloudWatchLogs.GroupName)).toMatch(/^PreviewLogs/);
  });
});

describe("RebuildStack Publish Webhook", () => {
  it("runs Node 22 on arm64 behind a public function URL (the shared secret is the auth)", () => {
    template.hasResourceProperties("AWS::Lambda::Function", { Runtime: "nodejs22.x", Architectures: ["arm64"] });
    template.resourceCountIs("AWS::Lambda::Url", 1);
    template.hasResourceProperties("AWS::Lambda::Url", {
      AuthType: "NONE",
      TargetFunctionArn: { "Fn::GetAtt": [functionId, "Arn"] },
    });
    template.hasOutput("WebhookUrl", {});
  });

  it("knows the projects by name and the webhook secret by ARN, never the secret's value", () => {
    template.hasResourceProperties("AWS::Lambda::Function", {
      Environment: {
        Variables: {
          PROJECT_NAME: { Ref: projectId },
          PREVIEW_PROJECT_NAME: { Ref: previewProjectId },
          WEBHOOK_SECRET_ARN: importOf("LabDemoSecretsStack", "WebhookSecret"),
        },
      },
    });
  });

  it("may read only the webhook secret, and start, list and read builds of the two projects only", () => {
    const [secret, codebuild, ...rest] = statementsOfRole(template, "PublishWebhookServiceRole");
    expect(rest).toHaveLength(0);
    expect(secret.Action).toEqual(["secretsmanager:GetSecretValue", "secretsmanager:DescribeSecret"]);
    expect(JSON.stringify(secret.Resource)).toMatch(/^\{"Fn::ImportValue":"LabDemoSecretsStack:ExportsOutputRefWebhookSecret/);
    expect(codebuild.Action).toEqual(["codebuild:StartBuild", "codebuild:ListBuildsForProject", "codebuild:BatchGetBuilds"]);
    expect(codebuild.Resource).toEqual([{ "Fn::GetAtt": [projectId, "Arn"] }, { "Fn::GetAtt": [previewProjectId, "Arn"] }]);
  });
});

describe("RebuildStack project", () => {
  it("is LabDemoRebuild on a small standard:7.0 Linux build, 20 minute timeout", () => {
    expect(REBUILD_PROJECT_NAME).toBe("LabDemoRebuild");
    expect(project.Properties).toMatchObject({
      Name: "LabDemoRebuild",
      TimeoutInMinutes: 20,
      Environment: { ComputeType: "BUILD_GENERAL1_SMALL", Image: "aws/codebuild/standard:7.0", Type: "LINUX_CONTAINER" },
    });
  });

  it("builds from source.zip in its own private, versioned, retained bucket by default", () => {
    expect(project.Properties.Source.Type).toBe("S3");
    template.hasResource("AWS::S3::Bucket", {
      DeletionPolicy: "Retain",
      Properties: Match.objectLike({
        VersioningConfiguration: { Status: "Enabled" },
        PublicAccessBlockConfiguration: Match.objectLike({ BlockPublicPolicy: true, RestrictPublicBuckets: true }),
      }),
    });
    template.hasOutput("SourceArchiveUri", {});
  });

  it("runs the inline buildspec: npm ci, build, sync assets then Pages, invalidate, report publish→live", () => {
    const buildspec = project.Properties.Source.BuildSpec as string;
    const commands = [...REBUILD_BUILDSPEC.phases.install.commands, ...REBUILD_BUILDSPEC.phases.build.commands];
    let from = 0;
    for (const command of commands) {
      const at = buildspec.indexOf(command.split("\n")[0]!, from);
      expect(at, command).toBeGreaterThanOrEqual(from);
      from = at;
    }
    expect(buildspec).toContain("nodejs: 22");
    expect(commands.join("\n")).toMatch(/--delete --exclude "_next\/static\/\*"/);
    expect(commands.join("\n")).toContain("PublishToLiveSeconds");
  });

  it("gets the space id and delivery token from the delivery secret, and the deploy targets as plain values", () => {
    const delivery = (key: string) => ({
      "Fn::Join": ["", [importOf("LabDemoSecretsStack", "ContentfulDeliverySecret"), `:${key}`]],
    });
    template.hasResourceProperties("AWS::CodeBuild::Project", {
      Environment: Match.objectLike({
        EnvironmentVariables: [
          { Name: "CONTENTFUL_SPACE_ID", Type: "SECRETS_MANAGER", Value: delivery("spaceId") },
          { Name: "CONTENTFUL_DELIVERY_TOKEN", Type: "SECRETS_MANAGER", Value: delivery("deliveryToken") },
          { Name: "SITE_DIR", Type: "PLAINTEXT", Value: SITE_DIR },
          { Name: "SITE_BUCKET", Type: "PLAINTEXT", Value: importOf("LabDemoSiteStack", "SiteBucket") },
          { Name: "DISTRIBUTION_ID", Type: "PLAINTEXT", Value: importOf("LabDemoSiteStack", "SiteDistribution") },
          { Name: "METRIC_NAMESPACE", Type: "PLAINTEXT", Value: METRIC_NAMESPACE },
        ],
      }),
    });
  });
});

describe("RebuildStack project IAM", () => {
  const statements = statementsOfRole(template, "RebuildProjectRole");
  const withAction = (action: string) => statements.filter((s) => [s.Action].flat().includes(action));
  const json = (value: unknown) => JSON.stringify(value);

  it("reads only the delivery secret, never the preview token or the webhook secret", () => {
    const reads = withAction("secretsmanager:GetSecretValue");
    expect(reads).toHaveLength(1);
    expect(json(reads[0].Resource)).toMatch(/^\{"Fn::ImportValue":"LabDemoSecretsStack:ExportsOutputRefContentfulDeliverySecret/);
    expect(json(statements)).not.toMatch(/ContentfulPreviewSecret|WebhookSecret/);
  });

  it("writes and deletes objects only in the site bucket", () => {
    for (const action of ["s3:PutObject", "s3:DeleteObject*"]) {
      const writes = withAction(action);
      expect(writes).toHaveLength(1);
      expect(json(writes[0].Resource)).toMatch(/LabDemoSiteStack:ExportsOutputFnGetAttSiteBucket/);
      expect(json(writes[0].Resource)).not.toContain("SourceBucket");
    }
  });

  it("creates and reads invalidations on this distribution only", () => {
    for (const action of ["cloudfront:CreateInvalidation", "cloudfront:GetInvalidation"]) {
      const [statement, ...rest] = withAction(action);
      expect(rest).toHaveLength(0);
      expect(json(statement.Resource)).toMatch(/:distribution\/.*LabDemoSiteStack:ExportsOutputRefSiteDistribution/);
    }
  });

  it("puts metrics only in its own namespace", () => {
    expect(withAction("cloudwatch:PutMetricData")).toEqual([
      expect.objectContaining({
        Resource: "*",
        Condition: { StringEquals: { "cloudwatch:namespace": "LabDemo/Rebuild" } },
      }),
    ]);
  });

  it("has no wildcard resource except the metric namespace", () => {
    const wildcards = statements.filter((s) => [s.Resource].flat().includes("*"));
    expect(wildcards.map((s) => s.Action)).toEqual(["cloudwatch:PutMetricData"]);
  });
});

describe("RebuildStack Preview project", () => {
  it("is LabDemoPreview, built like the Rebuild from the same source and buildspec", () => {
    expect(PREVIEW_PROJECT_NAME).toBe("LabDemoPreview");
    expect(previewProject.Properties.Name).toBe("LabDemoPreview");
    for (const key of ["Source", "Environment.ComputeType", "Environment.Image", "TimeoutInMinutes"]) {
      const at = (p: Resource) => key.split(".").reduce((v, k) => v[k], p.Properties);
      expect(at(previewProject), key).toEqual(at(project));
    }
  });

  it("builds a Preview from the preview secret, and deploys to the Preview's bucket and distribution", () => {
    const preview = (key: string) => ({
      "Fn::Join": ["", [importOf("LabDemoSecretsStack", "ContentfulPreviewSecret"), `:${key}`]],
    });
    template.hasResourceProperties("AWS::CodeBuild::Project", {
      Name: PREVIEW_PROJECT_NAME,
      Environment: Match.objectLike({
        EnvironmentVariables: [
          { Name: "CONTENTFUL_SPACE_ID", Type: "SECRETS_MANAGER", Value: preview("spaceId") },
          { Name: "CONTENTFUL_PREVIEW_TOKEN", Type: "SECRETS_MANAGER", Value: preview("previewToken") },
          { Name: "NEXT_PUBLIC_PREVIEW", Type: "PLAINTEXT", Value: "1" },
          { Name: "SITE_DIR", Type: "PLAINTEXT", Value: SITE_DIR },
          { Name: "SITE_BUCKET", Type: "PLAINTEXT", Value: importOf("LabDemoSiteStack", "PreviewBucket") },
          { Name: "DISTRIBUTION_ID", Type: "PLAINTEXT", Value: importOf("LabDemoSiteStack", "PreviewDistribution") },
        ],
      }),
    });
  });

  it("outputs its name", () => {
    template.hasOutput("PreviewProjectName", { Value: { Ref: previewProjectId } });
  });
});

describe("RebuildStack Preview project IAM", () => {
  const statements = statementsOfRole(template, "PreviewProjectRole");
  const withAction = (action: string) => statements.filter((s) => [s.Action].flat().includes(action));
  const json = (value: unknown) => JSON.stringify(value);

  it("reads only the preview secret, never the delivery token or the webhook secret", () => {
    const reads = withAction("secretsmanager:GetSecretValue");
    expect(reads).toHaveLength(1);
    expect(json(reads[0].Resource)).toMatch(/^\{"Fn::ImportValue":"LabDemoSecretsStack:ExportsOutputRefContentfulPreviewSecret/);
    expect(json(statements)).not.toMatch(/ContentfulDeliverySecret|WebhookSecret/);
  });

  it("writes and deletes objects only in the Preview bucket, never the live site's", () => {
    for (const action of ["s3:PutObject", "s3:DeleteObject*"]) {
      const writes = withAction(action);
      expect(writes).toHaveLength(1);
      expect(json(writes[0].Resource)).toMatch(/LabDemoSiteStack:ExportsOutputFnGetAttPreviewBucket/);
    }
    expect(json(statements)).not.toMatch(/SiteBucket|SiteDistribution/);
  });

  it("creates and reads invalidations on the Preview distribution only", () => {
    for (const action of ["cloudfront:CreateInvalidation", "cloudfront:GetInvalidation"]) {
      const [statement, ...rest] = withAction(action);
      expect(rest).toHaveLength(0);
      expect(json(statement.Resource)).toMatch(/:distribution\/.*LabDemoSiteStack:ExportsOutputRefPreviewDistribution/);
    }
  });

  it("puts no metrics and has no wildcard resource", () => {
    expect(withAction("cloudwatch:PutMetricData")).toEqual([]);
    expect(statements.filter((s) => [s.Resource].flat().includes("*"))).toEqual([]);
  });
});

describe("RebuildStack project IAM never reaches the Preview", () => {
  const statements = statementsOfRole(template, "RebuildProjectRole");

  it("cannot read the preview token, write the Preview bucket or invalidate the Preview distribution", () => {
    expect(JSON.stringify(statements)).not.toMatch(/ContentfulPreviewSecret|PreviewBucket|PreviewDistribution/);
  });
});

describe("RebuildStack GitHub source", () => {
  it("clones the given branch with no push webhook and creates no source bucket", () => {
    const { site, secrets } = testApp();
    const app = site.node.root as App;
    const stack = new RebuildStack(app, "GithubVariant", {
      env: { region: "us-east-1" },
      siteBucket: site.bucket,
      distribution: site.distribution,
      previewBucket: site.previewBucket,
      previewDistribution: site.previewDistribution,
      contentfulDelivery: secrets.contentfulDelivery,
      contentfulPreview: secrets.contentfulPreview,
      webhookSecret: secrets.webhookSecret,
      source: { kind: "github", owner: "jvillalobos22", repo: "contentful-core-web-vitals-demo", branch: "main" },
    });
    const github = Template.fromStack(stack);

    github.resourcePropertiesCountIs("AWS::CodeBuild::Project", {
      Source: Match.objectLike({ Type: "GITHUB", Location: "https://github.com/jvillalobos22/contentful-core-web-vitals-demo.git" }),
      SourceVersion: "main",
      Triggers: { Webhook: false },
    }, 2);
    github.resourceCountIs("AWS::S3::Bucket", 0);
  });
});
