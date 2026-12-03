import { CfnOutput, RemovalPolicy, Stack, type StackProps } from "aws-cdk-lib";
import { Secret } from "aws-cdk-lib/aws-secretsmanager";
import type { Construct } from "constructs";

/** JSON keys of the delivery secret, read by the Rebuild (`RebuildStack`). */
export const DELIVERY_SECRET_KEYS = { spaceId: "spaceId", deliveryToken: "deliveryToken" } as const;
/** JSON keys of the preview secret, read by the Preview build (`RebuildStack`). */
export const PREVIEW_SECRET_KEYS = { spaceId: "spaceId", previewToken: "previewToken" } as const;

/**
 * The secrets the publish path needs, split by who reads them:
 *
 * - `contentfulDelivery`: JSON `{ "spaceId", "deliveryToken" }`, read by the Rebuild.
 * - `contentfulPreview`: JSON `{ "spaceId", "previewToken" }`, read by the Preview build
 *   only. Its own secret so the published-site build can't read drafts, and it carries the
 *   space id too so the Preview build reads nothing else.
 * - `webhookSecret`: generated here; the Publish Webhook checks it and the owner pastes it
 *   into the Contentful webhook's header.
 *
 * The Contentful secrets start as random placeholders and the owner overwrites them with
 * `put-secret-value` (docs/deploy.md, step 11). CloudFormation never regenerates them while their
 * definition is unchanged, so a redeploy keeps the owner's values.
 *
 * Every secret is RETAIN: deleting it would lose the owner's tokens (re-issued only by
 * hand in Contentful) and break the live webhook until both sides are reconfigured. A
 * retained secret survives a stack delete and is deleted by hand. No `secretName`, so a
 * redeploy after a delete doesn't collide with the retained one.
 */
export class SecretsStack extends Stack {
  readonly contentfulDelivery: Secret;
  readonly contentfulPreview: Secret;
  readonly webhookSecret: Secret;

  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    this.contentfulDelivery = new Secret(this, "ContentfulDeliverySecret", {
      description: `Contentful space id and Delivery API token: JSON {"${DELIVERY_SECRET_KEYS.spaceId}","${DELIVERY_SECRET_KEYS.deliveryToken}"}`,
      removalPolicy: RemovalPolicy.RETAIN,
    });

    this.contentfulPreview = new Secret(this, "ContentfulPreviewSecret", {
      description: `Contentful space id and Content Preview API token, for the Preview build: JSON {"${PREVIEW_SECRET_KEYS.spaceId}","${PREVIEW_SECRET_KEYS.previewToken}"}`,
      removalPolicy: RemovalPolicy.RETAIN,
    });

    this.webhookSecret = new Secret(this, "WebhookSecret", {
      description: "Shared secret the Contentful Publish Webhook sends in x-lab-webhook-secret",
      removalPolicy: RemovalPolicy.RETAIN,
      // Header-safe: no punctuation or spaces to quote in Contentful's header field.
      generateSecretString: { passwordLength: 48, excludePunctuation: true },
    });

    new CfnOutput(this, "ContentfulDeliverySecretArn", { value: this.contentfulDelivery.secretArn });
    new CfnOutput(this, "ContentfulPreviewSecretArn", { value: this.contentfulPreview.secretArn });
    new CfnOutput(this, "WebhookSecretArn", { value: this.webhookSecret.secretArn });
  }
}
