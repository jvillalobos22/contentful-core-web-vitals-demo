import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";
import { BUILD_BUILDSPEC, DEPLOY_BUILDSPEC, SITE_DIR } from "./rebuild-buildspec.js";
import { METRIC_NAMESPACE, REBUILD_PIPELINE_NAME, RebuildStack, SOURCE_ARCHIVE_KEY } from "./rebuild-stack.js";
import { type Resource, refId, statementsOfRole, templates, testApp } from "./test-app.js";

const template = templates().rebuild;

const resourceId = (type: string, prefix: string) =>
  Object.keys(template.findResources(type)).find((id) => id.startsWith(prefix))!;
const buildId = resourceId("AWS::CodeBuild::Project", "BuildProject");
const deployId = resourceId("AWS::CodeBuild::Project", "DeployProject");
const pipelineId = resourceId("AWS::CodePipeline::Pipeline", "RebuildPipeline");
const sourceBucketId = resourceId("AWS::S3::Bucket", "SourceBucket");
const resource = (id: string) => template.toJSON().Resources[id] as Resource;
const pipeline = resource(pipelineId).Properties;
const stage = (name: string) => pipeline.Stages.find((s: Resource) => s.Name === name);
const json = (value: unknown) => JSON.stringify(value);

/** A cross-stack import of the resource whose logical id starts with `prefix`. */
const importOf = (stack: string, prefix: string) => ({
  "Fn::ImportValue": Match.stringLikeRegexp(`^${stack}:ExportsOutput(Ref|FnGetAtt)${prefix}`),
});

/** `{ "Fn::Join": [...arn:...:codepipeline:...:<pipeline>] }`, the pipeline's ARN. */
const isPipelineArn = (resourceArn: unknown) => json(resourceArn).includes(`:codepipeline:`) && json(resourceArn).includes(pipelineId);

describe("RebuildStack resources", () => {
  it("is one pipeline with two projects, the webhook function with a URL, the source bucket and its upload rule", () => {
    const types = Object.values(template.toJSON().Resources as Record<string, Resource>)
      .map((r) => r.Type)
      .filter((t) => t !== "AWS::CDK::Metadata")
      .sort();
    expect(types).toEqual(
      [
        "AWS::CodeBuild::Project",
        "AWS::CodeBuild::Project",
        "AWS::CodePipeline::Pipeline",
        "AWS::Events::Rule",
        ...Array(5).fill("AWS::IAM::Policy"),
        ...Array(5).fill("AWS::IAM::Role"),
        "AWS::Lambda::Function",
        "AWS::Lambda::Permission",
        "AWS::Lambda::Permission",
        "AWS::Lambda::Url",
        "AWS::Logs::LogGroup",
        "AWS::Logs::LogGroup",
        "AWS::S3::Bucket",
        "AWS::S3::Bucket",
        "AWS::S3::BucketPolicy",
        "AWS::S3::BucketPolicy",
      ].sort(),
    );
  });

  it("keeps both log groups 30 days, one shared by the two projects", () => {
    const groups = Object.values(template.findResources("AWS::Logs::LogGroup")) as Resource[];
    expect(groups.map((g) => g.Properties.RetentionInDays)).toEqual([30, 30]);
    for (const id of [buildId, deployId]) {
      expect(refId(resource(id).Properties.LogsConfig.CloudWatchLogs.GroupName)).toMatch(/^RebuildLogs/);
    }
  });
});

describe("RebuildStack pipeline", () => {
  it("is LabDemoRebuild, V2, SUPERSEDED (a burst collapses into the newest waiting execution)", () => {
    expect(pipeline).toMatchObject({ Name: REBUILD_PIPELINE_NAME, PipelineType: "V2", ExecutionMode: "SUPERSEDED" });
    template.hasOutput("RebuildPipelineName", {});
  });

  it("runs Source, then Build, then Deploy, passing the site artifact from Build to Deploy", () => {
    expect(pipeline.Stages.map((s: Resource) => s.Name)).toEqual(["Source", "Build", "Deploy"]);
    const [build] = stage("Build").Actions;
    const [deploy] = stage("Deploy").Actions;
    expect(build.Configuration.ProjectName).toEqual({ Ref: buildId });
    expect(deploy.Configuration.ProjectName).toEqual({ Ref: deployId });
    expect(deploy.InputArtifacts).toEqual(build.OutputArtifacts);
  });

  it("carries PUBLISHED_AT from the execution to the Deploy project, 0 when nothing sets it", () => {
    expect(pipeline.Variables).toEqual([expect.objectContaining({ Name: "PUBLISHED_AT", DefaultValue: "0" })]);
    const [deploy] = stage("Deploy").Actions;
    expect(JSON.parse(deploy.Configuration.EnvironmentVariables)).toEqual([
      { name: "PUBLISHED_AT", type: "PLAINTEXT", value: "#{variables.PUBLISHED_AT}" },
    ]);
  });

  it("uses no customer-managed KMS key for its artifacts", () => {
    template.resourceCountIs("AWS::KMS::Key", 0);
  });
});

describe("RebuildStack S3 source (default)", () => {
  it("reads source.zip from its own private, versioned, retained bucket", () => {
    const [source] = stage("Source").Actions;
    expect(source.ActionTypeId).toMatchObject({ Category: "Source", Provider: "S3" });
    expect(source.Configuration).toMatchObject({ S3Bucket: { Ref: sourceBucketId }, S3ObjectKey: SOURCE_ARCHIVE_KEY });
    template.hasResource("AWS::S3::Bucket", {
      DeletionPolicy: "Retain",
      Properties: Match.objectLike({
        VersioningConfiguration: { Status: "Enabled" },
        NotificationConfiguration: { EventBridgeConfiguration: { EventBridgeEnabled: true } },
        PublicAccessBlockConfiguration: Match.objectLike({ BlockPublicPolicy: true, RestrictPublicBuckets: true }),
      }),
    });
    template.hasOutput("SourceArchiveUri", {});
  });

  it("starts the pipeline when source.zip is uploaded, without polling", () => {
    const [source] = stage("Source").Actions;
    expect(source.Configuration.PollForSourceChanges).toBe(false);
    template.hasResourceProperties("AWS::Events::Rule", {
      EventPattern: {
        source: ["aws.s3"],
        "detail-type": ["Object Created"],
        detail: { bucket: { name: [{ Ref: sourceBucketId }] }, object: { key: [SOURCE_ARCHIVE_KEY] } },
      },
      Targets: [Match.objectLike({ Arn: Match.anyValue() })],
    });
    const rule = Object.values(template.findResources("AWS::Events::Rule"))[0] as Resource;
    expect(isPipelineArn(rule.Properties.Targets[0].Arn)).toBe(true);
    const eventStatements = statementsOfRole(template, "RebuildPipelineEventsRole");
    expect(eventStatements).toHaveLength(1);
    expect(eventStatements[0].Action).toBe("codepipeline:StartPipelineExecution");
    expect(isPipelineArn(eventStatements[0].Resource)).toBe(true);
  });
});

describe("RebuildStack Publish Webhook", () => {
  const [functionId] = Object.keys(template.findResources("AWS::Lambda::Function"));

  it("runs Node 22 on arm64 behind a public function URL (the shared secret is the auth)", () => {
    template.hasResourceProperties("AWS::Lambda::Function", { Runtime: "nodejs22.x", Architectures: ["arm64"] });
    template.resourceCountIs("AWS::Lambda::Url", 1);
    template.hasResourceProperties("AWS::Lambda::Url", {
      AuthType: "NONE",
      TargetFunctionArn: { "Fn::GetAtt": [functionId, "Arn"] },
    });
    template.hasOutput("WebhookUrl", {});
  });

  it("knows the pipeline by name and the webhook secret by ARN, never the secret's value", () => {
    template.hasResourceProperties("AWS::Lambda::Function", {
      Environment: {
        Variables: {
          PIPELINE_NAME: { Ref: pipelineId },
          WEBHOOK_SECRET_ARN: importOf("LabDemoSecretsStack", "WebhookSecret"),
        },
      },
    });
  });

  it("may read only the webhook secret, and start only this pipeline", () => {
    const [secret, start, ...rest] = statementsOfRole(template, "PublishWebhookServiceRole");
    expect(rest).toHaveLength(0);
    expect(secret.Action).toEqual(["secretsmanager:GetSecretValue", "secretsmanager:DescribeSecret"]);
    expect(json(secret.Resource)).toMatch(/^\{"Fn::ImportValue":"LabDemoSecretsStack:ExportsOutputRefWebhookSecret/);
    expect(start.Action).toBe("codepipeline:StartPipelineExecution");
    expect(isPipelineArn(start.Resource)).toBe(true);
  });
});

describe("RebuildStack projects", () => {
  it.each([
    ["Build", () => buildId, 20],
    ["Deploy", () => deployId, 10],
  ])("%s runs on a small standard:7.0 Linux build from the pipeline", (_, id, timeout) => {
    expect(resource(id()).Properties).toMatchObject({
      TimeoutInMinutes: timeout,
      Source: { Type: "CODEPIPELINE" },
      Environment: { ComputeType: "BUILD_GENERAL1_SMALL", Image: "aws/codebuild/standard:7.0", Type: "LINUX_CONTAINER" },
    });
  });

  it("Build runs npm ci and the build, and hands on the export as its artifact", () => {
    const buildspec = resource(buildId).Properties.Source.BuildSpec as string;
    expect(buildspec).toContain("nodejs: 22");
    expect(buildspec).toContain("npm ci");
    expect(buildspec).toContain("npm run build");
    expect(BUILD_BUILDSPEC.artifacts["base-directory"]).toBe(SITE_DIR);
    expect(buildspec).toContain(`base-directory: ${SITE_DIR}`);
  });

  it("Deploy syncs assets then Pages, invalidates, and reports publish→live, in that order", () => {
    const buildspec = resource(deployId).Properties.Source.BuildSpec as string;
    const commands = DEPLOY_BUILDSPEC.phases.build.commands;
    let from = 0;
    for (const command of commands) {
      const at = buildspec.indexOf(command.split("\n")[0]!, from);
      expect(at, command).toBeGreaterThanOrEqual(from);
      from = at;
    }
    expect(commands.join("\n")).toMatch(/--delete --exclude "_next\/static\/\*"/);
    expect(commands.join("\n")).toContain("PublishToLiveSeconds");
  });

  it("Build alone gets the space id and delivery token, from the delivery secret", () => {
    const delivery = (key: string) => ({
      "Fn::Join": ["", [importOf("LabDemoSecretsStack", "ContentfulDeliverySecret"), `:${key}`]],
    });
    template.hasResourceProperties("AWS::CodeBuild::Project", {
      Environment: Match.objectLike({
        EnvironmentVariables: [
          { Name: "CONTENTFUL_SPACE_ID", Type: "SECRETS_MANAGER", Value: delivery("spaceId") },
          { Name: "CONTENTFUL_DELIVERY_TOKEN", Type: "SECRETS_MANAGER", Value: delivery("deliveryToken") },
        ],
      }),
    });
    expect(json(resource(deployId).Properties.Environment)).not.toContain("SECRETS_MANAGER");
  });

  it("Deploy gets the deploy targets as plain values", () => {
    template.hasResourceProperties("AWS::CodeBuild::Project", {
      Environment: Match.objectLike({
        EnvironmentVariables: [
          { Name: "SITE_BUCKET", Type: "PLAINTEXT", Value: importOf("LabDemoSiteStack", "SiteBucket") },
          { Name: "DISTRIBUTION_ID", Type: "PLAINTEXT", Value: importOf("LabDemoSiteStack", "SiteDistribution") },
          { Name: "METRIC_NAMESPACE", Type: "PLAINTEXT", Value: METRIC_NAMESPACE },
        ],
      }),
    });
  });
});

describe("RebuildStack IAM", () => {
  const build = statementsOfRole(template, "BuildProjectRole");
  const deploy = statementsOfRole(template, "DeployProjectRole");
  const withAction = (statements: Resource[], action: string) =>
    statements.filter((s) => [s.Action].flat().includes(action));

  it("Build reads only the delivery secret and writes only the pipeline's artifacts", () => {
    const reads = withAction(build, "secretsmanager:GetSecretValue");
    expect(reads).toHaveLength(1);
    expect(json(reads[0].Resource)).toMatch(/^\{"Fn::ImportValue":"LabDemoSecretsStack:ExportsOutputRefContentfulDeliverySecret/);
    expect(json(build)).not.toMatch(/ContentfulPreviewSecret|WebhookSecret|SiteBucket|cloudfront/);
    for (const write of withAction(build, "s3:PutObject")) {
      expect(json(write.Resource)).toMatch(/RebuildPipelineArtifactsBucket/);
    }
  });

  it("Deploy holds no secret, writes objects only in the site bucket and only reads artifacts", () => {
    expect(json(deploy)).not.toContain("secretsmanager");
    for (const action of ["s3:PutObject", "s3:DeleteObject*"]) {
      const writes = withAction(deploy, action);
      expect(writes).toHaveLength(1);
      expect(json(writes[0].Resource)).toMatch(/LabDemoSiteStack:ExportsOutputFnGetAttSiteBucket/);
    }
  });

  it("Deploy creates and reads invalidations on this distribution only", () => {
    for (const action of ["cloudfront:CreateInvalidation", "cloudfront:GetInvalidation"]) {
      const [statement, ...rest] = withAction(deploy, action);
      expect(rest).toHaveLength(0);
      expect(json(statement.Resource)).toMatch(/:distribution\/.*LabDemoSiteStack:ExportsOutputRefSiteDistribution/);
    }
  });

  it("Deploy puts metrics only in its own namespace, its only wildcard", () => {
    const wildcards = deploy.filter((s) => [s.Resource].flat().includes("*"));
    expect(wildcards).toEqual([
      expect.objectContaining({
        Action: "cloudwatch:PutMetricData",
        Condition: { StringEquals: { "cloudwatch:namespace": "LabDemo/Rebuild" } },
      }),
    ]);
  });

  it("the pipeline reads only source.zip, and runs only its two projects", () => {
    const pipelineRole = statementsOfRole(template, "RebuildPipelineRole");
    expect(json(pipelineRole)).not.toMatch(/SiteBucket|secretsmanager|cloudfront/);
    const sourceReads = pipelineRole.filter((s) => json(s.Resource).includes(sourceBucketId));
    expect(sourceReads.map((s) => s.Action)).toEqual([["s3:GetObject*", "s3:GetBucket*", "s3:List*"]]);
    const codebuild = withAction(pipelineRole, "codebuild:StartBuild");
    expect(codebuild.map((s) => s.Resource)).toEqual([
      { "Fn::GetAtt": [buildId, "Arn"] },
      { "Fn::GetAtt": [deployId, "Arn"] },
    ]);
    expect(pipelineRole.filter((s) => [s.Resource].flat().includes("*"))).toEqual([]);
  });
});

describe("RebuildStack GitHub source", () => {
  it("pulls the branch through the CodeStar connection on push, and creates no source bucket or rule", () => {
    const { site, secrets } = testApp();
    const app = site.node.root as App;
    const connectionArn = "arn:aws:codeconnections:us-east-1:123456789012:connection/abc";
    const stack = new RebuildStack(app, "GithubVariant", {
      env: { region: "us-east-1" },
      siteBucket: site.bucket,
      distribution: site.distribution,
      contentfulDelivery: secrets.contentfulDelivery,
      webhookSecret: secrets.webhookSecret,
      source: { kind: "github", connectionArn, owner: "jvillalobos22", repo: "contentful-page-builder-demo", branch: "main" },
    });
    const github = Template.fromStack(stack);

    const [pipelineResource] = Object.values(github.findResources("AWS::CodePipeline::Pipeline")) as Resource[];
    const [source] = pipelineResource.Properties.Stages[0].Actions;
    expect(source.ActionTypeId).toMatchObject({ Category: "Source", Provider: "CodeStarSourceConnection" });
    expect(source.Configuration).toMatchObject({
      ConnectionArn: connectionArn,
      FullRepositoryId: "jvillalobos22/contentful-page-builder-demo",
      BranchName: "main",
    });
    expect(source.Configuration.DetectChanges).not.toBe(false);
    github.resourceCountIs("AWS::S3::Bucket", 1); // the artifact bucket only
    github.resourceCountIs("AWS::Events::Rule", 0);
    expect(json(github.toJSON())).toContain("codestar-connections:UseConnection");
  });
});
