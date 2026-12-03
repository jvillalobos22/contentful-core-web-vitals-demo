import { fileURLToPath } from "node:url";
import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from "aws-cdk-lib";
import type { Distribution } from "aws-cdk-lib/aws-cloudfront";
import {
  BuildEnvironmentVariableType,
  BuildSpec,
  ComputeType,
  LinuxBuildImage,
  Project,
  Source,
} from "aws-cdk-lib/aws-codebuild";
import { PolicyStatement } from "aws-cdk-lib/aws-iam";
import { Architecture, FunctionUrlAuthType, Runtime } from "aws-cdk-lib/aws-lambda";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { LogGroup, RetentionDays } from "aws-cdk-lib/aws-logs";
import { BlockPublicAccess, Bucket, BucketEncryption, type IBucket } from "aws-cdk-lib/aws-s3";
import type { ISecret } from "aws-cdk-lib/aws-secretsmanager";
import type { Construct } from "constructs";
import { REBUILD_BUILDSPEC } from "./rebuild-buildspec.js";
import { DELIVERY_SECRET_KEYS } from "./secrets-stack.js";

/** The CodeBuild project's name, fixed so `aws codebuild start-build --project-name` is copy-pasteable. */
export const REBUILD_PROJECT_NAME = "LabDemoRebuild";
/** Where the owner uploads the repo archive when the source is S3 (infra/README.md). */
export const SOURCE_ARCHIVE_KEY = "source.zip";
/** CloudWatch namespace of the `PublishToLiveSeconds` metric each Rebuild reports. */
export const METRIC_NAMESPACE = "LabDemo/Rebuild";
/** The static export, relative to the repo root. */
export const SITE_DIR = "web/dist";

/**
 * Where the Rebuild gets the repo. `s3` (the default while the repo isn't on GitHub): a
 * zip of the repo the owner uploads to a bucket this stack owns. `github`: CodeBuild
 * clones the branch; the account needs GitHub credentials for CodeBuild first.
 */
export type RebuildSource = { kind: "s3" } | { kind: "github"; owner: string; repo: string; branch: string };

export interface RebuildStackProps extends StackProps {
  siteBucket: IBucket;
  distribution: Distribution;
  /** JSON `{ spaceId, deliveryToken }` (`SecretsStack.contentfulDelivery`). */
  contentfulDelivery: ISecret;
  /** The shared secret the Contentful webhook sends (`SecretsStack.webhookSecret`). */
  webhookSecret: ISecret;
  source: RebuildSource;
}

/**
 * The publish path (ADR 0003, docs/plan.md "Publish path"): a Contentful webhook calls the
 * Publish Webhook (a Lambda behind a public function URL that checks a shared secret),
 * which starts a CodeBuild Rebuild, debouncing publishes close together into one
 * (`lambda/codebuild-rebuild-trigger.ts`). The Rebuild runs `npm run build` with the
 * Contentful delivery token, syncs `web/dist` to the site bucket, invalidates the
 * distribution and reports publish→live seconds.
 *
 * IAM: the Lambda may read only the webhook secret and start/list/read builds of this
 * one project. The project may read only the delivery secret (never the preview token),
 * write only the site bucket, invalidate only this distribution, and put metrics only in
 * `METRIC_NAMESPACE`.
 */
export class RebuildStack extends Stack {
  readonly project: Project;
  readonly webhook: NodejsFunction;

  constructor(scope: Construct, id: string, props: RebuildStackProps) {
    super(scope, id, props);

    const { source, sourceBucket } = this.buildSource(props.source);

    this.project = new Project(this, "RebuildProject", {
      projectName: REBUILD_PROJECT_NAME,
      description: "Rebuilds the /lab site from published Contentful content and deploys it",
      source,
      buildSpec: BuildSpec.fromObjectToYaml(REBUILD_BUILDSPEC),
      environment: {
        buildImage: LinuxBuildImage.STANDARD_7_0,
        computeType: ComputeType.SMALL,
      },
      environmentVariables: {
        CONTENTFUL_SPACE_ID: {
          type: BuildEnvironmentVariableType.SECRETS_MANAGER,
          value: `${props.contentfulDelivery.secretArn}:${DELIVERY_SECRET_KEYS.spaceId}`,
        },
        CONTENTFUL_DELIVERY_TOKEN: {
          type: BuildEnvironmentVariableType.SECRETS_MANAGER,
          value: `${props.contentfulDelivery.secretArn}:${DELIVERY_SECRET_KEYS.deliveryToken}`,
        },
        SITE_DIR: { value: SITE_DIR },
        SITE_BUCKET: { value: props.siteBucket.bucketName },
        DISTRIBUTION_ID: { value: props.distribution.distributionId },
        METRIC_NAMESPACE: { value: METRIC_NAMESPACE },
      },
      timeout: Duration.minutes(20),
      logging: {
        cloudWatch: {
          logGroup: new LogGroup(this, "RebuildLogs", {
            retention: RetentionDays.ONE_MONTH,
            removalPolicy: RemovalPolicy.DESTROY,
          }),
        },
      },
    });

    // `aws s3 sync --delete` lists, puts and deletes; nothing else in the account.
    props.siteBucket.grantReadWrite(this.project);
    props.distribution.grantCreateInvalidation(this.project);
    props.distribution.grant(this.project, "cloudfront:GetInvalidation");
    this.project.addToRolePolicy(
      new PolicyStatement({
        actions: ["cloudwatch:PutMetricData"],
        // PutMetricData has no resource ARNs; the namespace condition is the scope.
        resources: ["*"],
        conditions: { StringEquals: { "cloudwatch:namespace": METRIC_NAMESPACE } },
      }),
    );

    this.webhook = new NodejsFunction(this, "PublishWebhook", {
      description: "Contentful Publish Webhook: checks the shared secret and starts a Rebuild",
      entry: fileURLToPath(new URL("../lambda/publish-webhook.ts", import.meta.url)),
      handler: "handler",
      runtime: Runtime.NODEJS_22_X,
      architecture: Architecture.ARM_64,
      memorySize: 256,
      timeout: Duration.seconds(10),
      environment: {
        PROJECT_NAME: this.project.projectName,
        WEBHOOK_SECRET_ARN: props.webhookSecret.secretArn,
      },
      // The runtime ships the AWS SDK v3; NodejsFunction leaves @aws-sdk/* out by default.
      bundling: { minify: true },
      logGroup: new LogGroup(this, "PublishWebhookLogs", {
        retention: RetentionDays.ONE_MONTH,
        removalPolicy: RemovalPolicy.DESTROY,
      }),
    });

    props.webhookSecret.grantRead(this.webhook);
    this.webhook.addToRolePolicy(
      new PolicyStatement({
        actions: ["codebuild:StartBuild", "codebuild:ListBuildsForProject", "codebuild:BatchGetBuilds"],
        resources: [this.project.projectArn],
      }),
    );

    // Public: Contentful can't sign IAM requests. The shared secret is the auth.
    const url = this.webhook.addFunctionUrl({ authType: FunctionUrlAuthType.NONE });

    new CfnOutput(this, "WebhookUrl", {
      description: "Paste into the Contentful webhook's URL (infra/README.md)",
      value: url.url,
    });
    new CfnOutput(this, "RebuildProjectName", { value: this.project.projectName });
    if (sourceBucket) {
      new CfnOutput(this, "SourceArchiveUri", {
        description: "Upload the repo archive here before the first Rebuild (infra/README.md)",
        value: `s3://${sourceBucket.bucketName}/${SOURCE_ARCHIVE_KEY}`,
      });
    }
  }

  private buildSource(source: RebuildSource) {
    if (source.kind === "github") {
      return {
        source: Source.gitHub({
          owner: source.owner,
          repo: source.repo,
          branchOrRef: source.branch,
          // Builds start only from the Publish Webhook, not from pushes.
          webhook: false,
        }),
        sourceBucket: undefined,
      };
    }
    // RETAIN: it holds only a reproducible zip, but a stack delete shouldn't fail on a
    // non-empty bucket. Versioned, so a bad upload can be rolled back to the last good one.
    const sourceBucket = new Bucket(this, "SourceBucket", {
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      encryption: BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      versioned: true,
      removalPolicy: RemovalPolicy.RETAIN,
    });
    return { source: Source.s3({ bucket: sourceBucket, path: SOURCE_ARCHIVE_KEY }), sourceBucket };
  }
}
