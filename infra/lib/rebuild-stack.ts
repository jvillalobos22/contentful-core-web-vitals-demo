import { fileURLToPath } from "node:url";
import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from "aws-cdk-lib";
import type { Distribution } from "aws-cdk-lib/aws-cloudfront";
import {
  BuildEnvironmentVariableType,
  BuildSpec,
  ComputeType,
  LinuxBuildImage,
  PipelineProject,
  type PipelineProjectProps,
} from "aws-cdk-lib/aws-codebuild";
import { Artifact, ExecutionMode, Pipeline, PipelineType, Variable } from "aws-cdk-lib/aws-codepipeline";
import {
  CodeBuildAction,
  CodeStarConnectionsSourceAction,
  S3SourceAction,
  S3Trigger,
} from "aws-cdk-lib/aws-codepipeline-actions";
import { Rule } from "aws-cdk-lib/aws-events";
import { CodePipeline as PipelineTarget } from "aws-cdk-lib/aws-events-targets";
import { PolicyStatement } from "aws-cdk-lib/aws-iam";
import { Architecture, FunctionUrlAuthType, Runtime } from "aws-cdk-lib/aws-lambda";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { LogGroup, RetentionDays } from "aws-cdk-lib/aws-logs";
import { BlockPublicAccess, Bucket, BucketEncryption, type CfnBucket, type IBucket } from "aws-cdk-lib/aws-s3";
import type { ISecret } from "aws-cdk-lib/aws-secretsmanager";
import type { Construct } from "constructs";
import { PUBLISHED_AT_VARIABLE } from "../lambda/pipeline-rebuild-trigger.js";
import { BUILD_BUILDSPEC, DEPLOY_BUILDSPEC } from "./rebuild-buildspec.js";
import { DELIVERY_SECRET_KEYS } from "./secrets-stack.js";

/** The pipeline's name, fixed so `aws codepipeline start-pipeline-execution --name` is copy-pasteable. */
export const REBUILD_PIPELINE_NAME = "LabDemoRebuild";
/** Where the owner uploads the repo archive when the source is S3 (infra/README.md). */
export const SOURCE_ARCHIVE_KEY = "source.zip";
/** CloudWatch namespace of the `PublishToLiveSeconds` metric each Deploy reports. */
export const METRIC_NAMESPACE = "LabDemo/Rebuild";

/**
 * Where the pipeline gets the repo. Either way a code change runs the pipeline too.
 * `s3` (the default while the repo isn't on GitHub): a zip the owner uploads to a bucket
 * this stack owns; the upload starts an execution. `github`: a CodeStar connection (created
 * and approved once in the console); a push to the branch starts an execution.
 */
export type RebuildSource =
  | { kind: "s3" }
  | { kind: "github"; connectionArn: string; owner: string; repo: string; branch: string };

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
 * The publish path (docs/plan.md "Publish path", the CodePipeline option): a Contentful
 * webhook calls the Publish Webhook (a Lambda behind a public function URL that checks a
 * shared secret), which starts an execution of one V2 pipeline that code changes start too:
 *
 * Source (the repo) → Build (`npm run build` with the Contentful delivery token, outputs
 * the export) → Deploy (syncs it to the site bucket, invalidates the distribution, reports
 * publish→live seconds).
 *
 * SUPERSEDED, not QUEUED: a newer execution replaces one waiting between stages, so a burst
 * of publishes collapses into at most two Builds and the newest content always deploys
 * last. QUEUED would run one full Build per publish, in order.
 *
 * IAM: the Lambda may read only the webhook secret and start only this pipeline. The Build
 * project may read only the delivery secret and writes nothing outside its artifact. The
 * Deploy project holds no secret, writes only the site bucket, invalidates only this
 * distribution, and puts metrics only in `METRIC_NAMESPACE`.
 */
export class RebuildStack extends Stack {
  readonly pipeline: Pipeline;
  readonly webhook: NodejsFunction;

  constructor(scope: Construct, id: string, props: RebuildStackProps) {
    super(scope, id, props);

    const logGroup = new LogGroup(this, "RebuildLogs", {
      retention: RetentionDays.ONE_MONTH,
      removalPolicy: RemovalPolicy.DESTROY,
    });
    const project = (projectId: string, buildspec: object, rest: Partial<PipelineProjectProps>) =>
      new PipelineProject(this, projectId, {
        buildSpec: BuildSpec.fromObjectToYaml(buildspec),
        environment: { buildImage: LinuxBuildImage.STANDARD_7_0, computeType: ComputeType.SMALL },
        logging: { cloudWatch: { logGroup, prefix: projectId } },
        ...rest,
      });

    const buildProject = project("BuildProject", BUILD_BUILDSPEC, {
      description: "Builds the /lab site from published Contentful content",
      timeout: Duration.minutes(20),
      environmentVariables: {
        CONTENTFUL_SPACE_ID: {
          type: BuildEnvironmentVariableType.SECRETS_MANAGER,
          value: `${props.contentfulDelivery.secretArn}:${DELIVERY_SECRET_KEYS.spaceId}`,
        },
        CONTENTFUL_DELIVERY_TOKEN: {
          type: BuildEnvironmentVariableType.SECRETS_MANAGER,
          value: `${props.contentfulDelivery.secretArn}:${DELIVERY_SECRET_KEYS.deliveryToken}`,
        },
      },
    });

    const deployProject = project("DeployProject", DEPLOY_BUILDSPEC, {
      description: "Syncs the built /lab site to S3 and invalidates CloudFront",
      timeout: Duration.minutes(10),
      environmentVariables: {
        SITE_BUCKET: { value: props.siteBucket.bucketName },
        DISTRIBUTION_ID: { value: props.distribution.distributionId },
        METRIC_NAMESPACE: { value: METRIC_NAMESPACE },
      },
    });
    // `aws s3 sync --delete` lists, puts and deletes; nothing else in the account.
    props.siteBucket.grantReadWrite(deployProject);
    props.distribution.grantCreateInvalidation(deployProject);
    props.distribution.grant(deployProject, "cloudfront:GetInvalidation");
    deployProject.addToRolePolicy(
      new PolicyStatement({
        actions: ["cloudwatch:PutMetricData"],
        // PutMetricData has no resource ARNs; the namespace condition is the scope.
        resources: ["*"],
        conditions: { StringEquals: { "cloudwatch:namespace": METRIC_NAMESPACE } },
      }),
    );

    const sourceOutput = new Artifact("Source");
    const siteOutput = new Artifact("Site");
    const publishedAt = new Variable({
      variableName: PUBLISHED_AT_VARIABLE,
      defaultValue: "0",
      description: "Epoch seconds the Publish Webhook received the publish; 0 for a code change",
    });

    const { action: sourceAction, sourceBucket } = this.sourceAction(props.source, sourceOutput);

    this.pipeline = new Pipeline(this, "RebuildPipeline", {
      pipelineName: REBUILD_PIPELINE_NAME,
      pipelineType: PipelineType.V2,
      executionMode: ExecutionMode.SUPERSEDED,
      variables: [publishedAt],
      // Same account and region: no KMS key ($1/month) for the artifact bucket.
      crossAccountKeys: false,
      // One role for the pipeline and its actions instead of one per action.
      usePipelineRoleForActions: true,
      stages: [
        { stageName: "Source", actions: [sourceAction] },
        {
          stageName: "Build",
          actions: [
            new CodeBuildAction({ actionName: "Build", project: buildProject, input: sourceOutput, outputs: [siteOutput] }),
          ],
        },
        {
          stageName: "Deploy",
          actions: [
            new CodeBuildAction({
              actionName: "Deploy",
              project: deployProject,
              input: siteOutput,
              environmentVariables: { PUBLISHED_AT: { value: publishedAt.reference() } },
            }),
          ],
        },
      ],
    });

    if (sourceBucket) {
      // An upload of the archive starts an execution, like a push would on GitHub.
      new Rule(this, "SourceUploadRule", {
        description: "Runs the Rebuild pipeline when a new source archive is uploaded",
        eventPattern: {
          source: ["aws.s3"],
          detailType: ["Object Created"],
          detail: { bucket: { name: [sourceBucket.bucketName] }, object: { key: [SOURCE_ARCHIVE_KEY] } },
        },
        targets: [new PipelineTarget(this.pipeline)],
      });
    }

    this.webhook = new NodejsFunction(this, "PublishWebhook", {
      description: "Contentful Publish Webhook: checks the shared secret and starts a Rebuild",
      entry: fileURLToPath(new URL("../lambda/publish-webhook.ts", import.meta.url)),
      handler: "handler",
      runtime: Runtime.NODEJS_22_X,
      architecture: Architecture.ARM_64,
      memorySize: 256,
      timeout: Duration.seconds(10),
      environment: {
        PIPELINE_NAME: this.pipeline.pipelineName,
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
        actions: ["codepipeline:StartPipelineExecution"],
        resources: [this.pipeline.pipelineArn],
      }),
    );

    // Public: Contentful can't sign IAM requests. The shared secret is the auth.
    const url = this.webhook.addFunctionUrl({ authType: FunctionUrlAuthType.NONE });

    new CfnOutput(this, "WebhookUrl", {
      description: "Paste into the Contentful webhook's URL (infra/README.md)",
      value: url.url,
    });
    new CfnOutput(this, "RebuildPipelineName", { value: this.pipeline.pipelineName });
    if (sourceBucket) {
      new CfnOutput(this, "SourceArchiveUri", {
        description: "Upload the repo archive here; each upload runs the pipeline (infra/README.md)",
        value: `s3://${sourceBucket.bucketName}/${SOURCE_ARCHIVE_KEY}`,
      });
    }
  }

  private sourceAction(source: RebuildSource, output: Artifact) {
    if (source.kind === "github") {
      const { connectionArn, owner, repo, branch } = source;
      return {
        action: new CodeStarConnectionsSourceAction({ actionName: "Source", connectionArn, owner, repo, branch, output }),
        sourceBucket: undefined,
      };
    }
    // RETAIN: it holds only a reproducible zip, but a stack delete shouldn't fail on a
    // non-empty bucket. Versioned: the S3 source action requires it, and a bad upload can
    // be rolled back.
    const sourceBucket = new Bucket(this, "SourceBucket", {
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      encryption: BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      versioned: true,
      removalPolicy: RemovalPolicy.RETAIN,
    });
    // EventBridge notifications drive SourceUploadRule, without CloudTrail. Set on the
    // CloudFormation resource: `eventBridgeEnabled: true` adds a custom resource and its
    // Lambda for the same setting.
    (sourceBucket.node.defaultChild as CfnBucket).notificationConfiguration = {
      eventBridgeConfiguration: { eventBridgeEnabled: true },
    };
    return {
      action: new S3SourceAction({
        actionName: "Source",
        bucket: sourceBucket,
        bucketKey: SOURCE_ARCHIVE_KEY,
        output,
        trigger: S3Trigger.NONE,
      }),
      sourceBucket,
    };
  }
}
