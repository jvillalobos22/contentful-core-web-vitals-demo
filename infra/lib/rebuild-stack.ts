import { fileURLToPath } from "node:url";
import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from "aws-cdk-lib";
import { Architecture, FunctionUrlAuthType, Runtime } from "aws-cdk-lib/aws-lambda";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { LogGroup, RetentionDays } from "aws-cdk-lib/aws-logs";
import type { ISecret } from "aws-cdk-lib/aws-secretsmanager";
import type { Construct } from "constructs";

export interface RebuildStackProps extends StackProps {
  /** The shared secret the Contentful webhook sends (`SecretsStack.webhookSecret`). */
  webhookSecret: ISecret;
  /** The token `repository_dispatch` is sent with (`SecretsStack.githubDispatchToken`). */
  githubDispatchToken: ISecret;
  /** `owner/repo` whose `.github/workflows/rebuild.yml` runs the Rebuild. */
  repository: string;
}

/**
 * The AWS half of the publish path (docs/plan.md "Publish path"): a Contentful webhook
 * calls the Publish Webhook (a Lambda behind a public function URL that checks a shared
 * secret), which sends a `repository_dispatch` to GitHub
 * (`lambda/github-dispatch-rebuild-trigger.ts`). The Rebuild itself is
 * `.github/workflows/rebuild.yml`, which deploys with `GithubOidcStack`'s role.
 *
 * IAM: the Lambda may read only the webhook secret and the dispatch token.
 */
export class RebuildStack extends Stack {
  readonly webhook: NodejsFunction;

  constructor(scope: Construct, id: string, props: RebuildStackProps) {
    super(scope, id, props);

    this.webhook = new NodejsFunction(this, "PublishWebhook", {
      description: "Contentful Publish Webhook: checks the shared secret and dispatches a GitHub Actions Rebuild",
      entry: fileURLToPath(new URL("../lambda/publish-webhook.ts", import.meta.url)),
      handler: "handler",
      runtime: Runtime.NODEJS_22_X,
      architecture: Architecture.ARM_64,
      memorySize: 256,
      timeout: Duration.seconds(10),
      environment: {
        WEBHOOK_SECRET_ARN: props.webhookSecret.secretArn,
        GITHUB_TOKEN_SECRET_ARN: props.githubDispatchToken.secretArn,
        GITHUB_REPOSITORY: props.repository,
      },
      // The runtime ships the AWS SDK v3; NodejsFunction leaves @aws-sdk/* out by default.
      bundling: { minify: true },
      logGroup: new LogGroup(this, "PublishWebhookLogs", {
        retention: RetentionDays.ONE_MONTH,
        removalPolicy: RemovalPolicy.DESTROY,
      }),
    });

    props.webhookSecret.grantRead(this.webhook);
    props.githubDispatchToken.grantRead(this.webhook);

    // Public: Contentful can't sign IAM requests. The shared secret is the auth.
    const url = this.webhook.addFunctionUrl({ authType: FunctionUrlAuthType.NONE });

    new CfnOutput(this, "WebhookUrl", {
      description: "Paste into the Contentful webhook's URL (infra/README.md)",
      value: url.url,
    });
  }
}
