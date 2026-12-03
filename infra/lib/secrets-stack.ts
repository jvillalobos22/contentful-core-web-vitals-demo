import { CfnOutput, RemovalPolicy, Stack, type StackProps } from "aws-cdk-lib";
import { Secret } from "aws-cdk-lib/aws-secretsmanager";
import type { Construct } from "constructs";

/**
 * The AWS-side secrets of the publish path, split by who reads them:
 *
 * - `contentfulPreview`: the Content Preview API token as a plain string, read by the
 *   future Preview build only.
 * - `webhookSecret`: generated here; the Publish Webhook checks it and the owner pastes it
 *   into the Contentful webhook's header.
 * - `githubDispatchToken`: a fine-grained GitHub token (Contents: read and write on this
 *   repo only), read by the Publish Webhook to send `repository_dispatch`.
 *
 * The Contentful delivery token isn't here: the Rebuild runs in GitHub Actions and reads
 * it from the repo's Actions secrets (infra/README.md).
 *
 * The owner's secrets start as random placeholders and the owner overwrites them with
 * `put-secret-value` (infra/README.md). CloudFormation never regenerates them while their
 * definition is unchanged, so a redeploy keeps the owner's values.
 *
 * Every secret is RETAIN: deleting it would lose the owner's tokens (re-issued only by
 * hand) and break the live webhook until both sides are reconfigured. A retained secret
 * survives a stack delete and is deleted by hand. No `secretName`, so a redeploy after a
 * delete doesn't collide with the retained one.
 */
export class SecretsStack extends Stack {
  readonly contentfulPreview: Secret;
  readonly webhookSecret: Secret;
  readonly githubDispatchToken: Secret;

  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    this.contentfulPreview = new Secret(this, "ContentfulPreviewSecret", {
      description: "Contentful Content Preview API token (plain string), for the Preview build",
      removalPolicy: RemovalPolicy.RETAIN,
    });

    this.webhookSecret = new Secret(this, "WebhookSecret", {
      description: "Shared secret the Contentful Publish Webhook sends in x-lab-webhook-secret",
      removalPolicy: RemovalPolicy.RETAIN,
      // Header-safe: no punctuation or spaces to quote in Contentful's header field.
      generateSecretString: { passwordLength: 48, excludePunctuation: true },
    });

    this.githubDispatchToken = new Secret(this, "GithubDispatchToken", {
      description: "Fine-grained GitHub token (Contents: read and write, this repo only) for repository_dispatch",
      removalPolicy: RemovalPolicy.RETAIN,
    });

    new CfnOutput(this, "ContentfulPreviewSecretArn", { value: this.contentfulPreview.secretArn });
    new CfnOutput(this, "WebhookSecretArn", { value: this.webhookSecret.secretArn });
    new CfnOutput(this, "GithubDispatchTokenArn", { value: this.githubDispatchToken.secretArn });
  }
}
