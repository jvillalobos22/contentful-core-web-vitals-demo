import { fileURLToPath } from "node:url";
import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from "aws-cdk-lib";
import { CfnBudget } from "aws-cdk-lib/aws-budgets";
import {
  AllowedMethods,
  CachePolicy,
  Distribution,
  Function as CloudFrontFunction,
  FunctionCode,
  FunctionEventType,
  FunctionRuntime,
  HeadersFrameOption,
  HeadersReferrerPolicy,
  type ResponseCustomHeader,
  ResponseHeadersPolicy,
  ViewerProtocolPolicy,
} from "aws-cdk-lib/aws-cloudfront";
import { S3BucketOrigin } from "aws-cdk-lib/aws-cloudfront-origins";
import { LogGroup, RetentionDays } from "aws-cdk-lib/aws-logs";
import { BlockPublicAccess, Bucket, BucketEncryption } from "aws-cdk-lib/aws-s3";
import { BucketDeployment, Source } from "aws-cdk-lib/aws-s3-deployment";
import type { Construct } from "constructs";
import { FieldVitals } from "./field-vitals.js";

const ONE_YEAR = Duration.days(365);

/** Sent to browsers for HTML and everything else outside `_next/static/`: revalidate on every load. */
export const NO_CACHE = "no-cache";
/** Sent to browsers for Next's content-hashed `_next/static/*`. */
export const IMMUTABLE_ONE_YEAR = `public, max-age=${ONE_YEAR.toSeconds()}, immutable`;
/** Next's content-hashed build output. */
export const STATIC_ASSETS_PATH = "_next/static/*";
/**
 * How long the edge keeps a Page's HTML. Every Rebuild invalidates `/*`, so this only
 * bounds staleness when something writes the bucket without invalidating.
 */
export const HTML_EDGE_TTL = Duration.minutes(5);
/** `X-Robots-Tag` on every Preview response, so drafts stay out of search even if a page's meta is missing. */
export const PREVIEW_ROBOTS = "noindex, nofollow";
/** Next's static export writes its not-found page here. */
export const NOT_FOUND_PAGE = "/404.html";

export interface SiteStackProps extends StackProps {
  /** Where AWS Budgets sends the monthly cost alerts. Never hardcode it; see infra/README.md. */
  budgetAlertEmail: string;
  /** The built site (`web/dist`), uploaded on every deploy. Must exist at synth time. */
  siteDir: string;
  /** Monthly cost budget in USD. */
  monthlyBudgetUsd?: number;
}

/**
 * Static hosting for the /lab Pages: a private S3 bucket behind CloudFront (Origin Access
 * Control) on the distribution's own `cloudfront.net` name, no custom domain yet (ADR 0003),
 * plus a monthly cost budget. Rebuilds (`RebuildStack`) write the bucket and invalidate
 * the distribution; `cdk deploy` uploads the local `web/dist` once.
 *
 * The Preview (ADR 0005) is a second bucket and distribution built the same way, sharing
 * the cache policies and the page path function, with `X-Robots-Tag: noindex, nofollow`
 * on every response. Only the Preview build (`RebuildStack`) writes it.
 *
 * The distribution's construct id must never change: a replaced distribution gets a new
 * `cloudfront.net` name, and the Contentful webhook docs, links and measurements point at
 * the current one. A test locks its logical id.
 *
 * Cache-Control is set by CloudFront response headers policies, not S3 object metadata,
 * so neither the deployment nor a Rebuild's `aws s3 sync` sets per-file headers:
 * - `_next/static/*` (content-hashed) is immutable for a year, at the edge and in the browser.
 * - Everything else (Pages' HTML, RSC `.txt` payloads, icons) is `no-cache` in the browser
 *   and kept at the edge for `HTML_EDGE_TTL`, which each Rebuild's invalidation cuts short.
 */
export class SiteStack extends Stack {
  readonly bucket: Bucket;
  readonly distribution: Distribution;
  /** The Preview's own bucket and distribution: drafts, noindex, written only by the Preview build. */
  readonly previewBucket: Bucket;
  readonly previewDistribution: Distribution;

  constructor(scope: Construct, id: string, props: SiteStackProps) {
    super(scope, id, props);

    const htmlCache = new CachePolicy(this, "HtmlCache", {
      comment: "Pages: short edge TTL, invalidated by every Rebuild",
      defaultTtl: HTML_EDGE_TTL,
      minTtl: Duration.seconds(0),
      maxTtl: HTML_EDGE_TTL,
      enableAcceptEncodingGzip: true,
      enableAcceptEncodingBrotli: true,
    });

    const immutableCache = new CachePolicy(this, "ImmutableAssetsCache", {
      comment: "Content-hashed Next assets: cache at the edge for a year",
      defaultTtl: ONE_YEAR,
      minTtl: ONE_YEAR,
      maxTtl: ONE_YEAR,
      enableAcceptEncodingGzip: true,
      enableAcceptEncodingBrotli: true,
    });

    const pagePath = new CloudFrontFunction(this, "PagePathFunction", {
      comment: "Map Page URLs to Next static export .html files",
      runtime: FunctionRuntime.JS_2_0,
      code: FunctionCode.fromFile({
        filePath: fileURLToPath(new URL("./page-path-function.js", import.meta.url)),
      }),
    });

    /**
     * One hosted copy of the export: a private bucket, its response headers policies and a
     * distribution, sharing the cache policies and the page path function above. The ids
     * are passed in because the live site's are locked (class doc); `extraHeaders` go on
     * every response.
     */
    const hostSite = (
      ids: { bucket: string; htmlHeaders: string; immutableHeaders: string; distribution: string },
      { comment, extraHeaders = [] }: { comment: string; extraHeaders?: ResponseCustomHeader[] },
    ) => {
      // RETAIN (CDK's default, spelled out): the content is rebuildable, but deleting the
      // stack shouldn't fail on a non-empty bucket or need an auto-delete custom resource.
      // The portfolio's stack used DESTROY + autoDeleteObjects on a public website bucket;
      // this bucket is private and only CloudFront reads it.
      const bucket = new Bucket(this, ids.bucket, {
        blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
        encryption: BucketEncryption.S3_MANAGED,
        enforceSSL: true,
        removalPolicy: RemovalPolicy.RETAIN,
      });

      const origin = S3BucketOrigin.withOriginAccessControl(bucket);

      const htmlHeaders = new ResponseHeadersPolicy(this, ids.htmlHeaders, {
        comment: "Pages revalidate on every load",
        customHeadersBehavior: {
          customHeaders: [{ header: "Cache-Control", value: NO_CACHE, override: true }, ...extraHeaders],
        },
        securityHeadersBehavior: securityHeaders(),
      });

      const immutableHeaders = new ResponseHeadersPolicy(this, ids.immutableHeaders, {
        comment: "Content-hashed Next assets never change",
        customHeadersBehavior: {
          customHeaders: [{ header: "Cache-Control", value: IMMUTABLE_ONE_YEAR, override: true }, ...extraHeaders],
        },
        securityHeadersBehavior: securityHeaders(),
      });

      const distribution = new Distribution(this, ids.distribution, {
        comment,
        defaultRootObject: "index.html",
        defaultBehavior: {
          origin,
          viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          allowedMethods: AllowedMethods.ALLOW_GET_HEAD,
          cachePolicy: htmlCache,
          responseHeadersPolicy: htmlHeaders,
          compress: true,
          functionAssociations: [{ function: pagePath, eventType: FunctionEventType.VIEWER_REQUEST }],
        },
        additionalBehaviors: {
          [STATIC_ASSETS_PATH]: {
            origin,
            viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
            allowedMethods: AllowedMethods.ALLOW_GET_HEAD,
            cachePolicy: immutableCache,
            responseHeadersPolicy: immutableHeaders,
            compress: true,
          },
        },
        // OAC can't list the bucket, so a missing object is a 403, not a 404. Both become
        // the export's 404 page with a real 404 status. Distribution-wide is fine here
        // (unlike the workout tracker): the only non-S3 origin, the live site's `/rum`, never
        // answers 403 or 404.
        errorResponses: [403, 404].map((httpStatus) => ({
          httpStatus,
          responseHttpStatus: 404,
          responsePagePath: NOT_FOUND_PAGE,
          ttl: Duration.minutes(1),
        })),
      });
      return { bucket, distribution, htmlHeaders };
    };

    const site = hostSite(
      { bucket: "SiteBucket", htmlHeaders: "HtmlHeaders", immutableHeaders: "ImmutableHeaders", distribution: "SiteDistribution" },
      { comment: "Contentful + Next.js SSG demo (/lab)" },
    );
    this.bucket = site.bucket;
    this.distribution = site.distribution;

    // The Preview: drafts, so no search engine may index it, whatever the HTML says. Empty
    // until the first Preview build; nothing deploys the local `web/dist` here.
    ({ bucket: this.previewBucket, distribution: this.previewDistribution } = hostSite(
      {
        bucket: "PreviewBucket",
        htmlHeaders: "PreviewHtmlHeaders",
        immutableHeaders: "PreviewImmutableHeaders",
        distribution: "PreviewDistribution",
      },
      {
        comment: "Contentful + Next.js SSG demo Preview (drafts, noindex)",
        extraHeaders: [{ header: "X-Robots-Tag", value: PREVIEW_ROBOTS, override: true }],
      },
    ));

    new FieldVitals(this, "FieldVitals", { distribution: this.distribution, responseHeadersPolicy: site.htmlHeaders });

    // Uploads the local `web/dist` and invalidates everything. `prune: false` keeps the
    // previous build's `_next/static/*` for tabs still on old HTML. Its Lambda logs to an
    // explicit group kept a month (the auto-created group would never expire).
    // Note: this overwrites whatever the last Rebuild wrote with a local build; see
    // infra/README.md ("Redeploying SiteStack").
    new BucketDeployment(this, "SiteDeployment", {
      sources: [Source.asset(props.siteDir)],
      destinationBucket: this.bucket,
      distribution: this.distribution,
      distributionPaths: ["/*"],
      prune: false,
      memoryLimit: 512,
      logGroup: new LogGroup(this, "SiteDeploymentLogs", {
        retention: RetentionDays.ONE_MONTH,
        removalPolicy: RemovalPolicy.DESTROY,
      }),
    });

    // ACTUAL alerts fire after the money is spent; the FORECASTED one catches a runaway
    // (a webhook loop starting builds) while the month is still young. AWS Budgets is
    // account-wide here: it counts every service in the account, not only this demo.
    const monthlyBudgetUsd = props.monthlyBudgetUsd ?? 10;
    const budgetAlerts = [
      { notificationType: "ACTUAL", threshold: 80 },
      { notificationType: "ACTUAL", threshold: 100 },
      { notificationType: "FORECASTED", threshold: 100 },
    ];
    // No `budgetName`: CloudFormation replaces a budget whenever its alerts change, creating
    // the new one before deleting the old, so a fixed name fails with AlreadyExists
    // (learned in the workout tracker, its #81).
    new CfnBudget(this, "MonthlyCostBudget", {
      budget: {
        budgetType: "COST",
        timeUnit: "MONTHLY",
        budgetLimit: { amount: monthlyBudgetUsd, unit: "USD" },
      },
      notificationsWithSubscribers: budgetAlerts.map(({ notificationType, threshold }) => ({
        notification: {
          notificationType,
          comparisonOperator: "GREATER_THAN",
          threshold,
          thresholdType: "PERCENTAGE",
        },
        subscribers: [{ subscriptionType: "EMAIL", address: props.budgetAlertEmail }],
      })),
    });

    new CfnOutput(this, "SiteUrl", {
      description: "The demo's landing Page on the distribution's cloudfront.net name",
      value: `https://${this.distribution.distributionDomainName}/lab/`,
    });
    new CfnOutput(this, "DistributionDomainName", { value: this.distribution.distributionDomainName });
    new CfnOutput(this, "DistributionId", { value: this.distribution.distributionId });
    new CfnOutput(this, "BucketName", { value: this.bucket.bucketName });
    new CfnOutput(this, "PreviewUrl", {
      description: "The Preview's landing Page; paste its origin into Contentful's content preview URLs (docs/deploy.md, step 16)",
      value: `https://${this.previewDistribution.distributionDomainName}/lab/`,
    });
    new CfnOutput(this, "PreviewDistributionId", { value: this.previewDistribution.distributionId });
    new CfnOutput(this, "PreviewBucketName", { value: this.previewBucket.bucketName });
  }
}

function securityHeaders() {
  return {
    contentTypeOptions: { override: true },
    frameOptions: { frameOption: HeadersFrameOption.DENY, override: true },
    referrerPolicy: { referrerPolicy: HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN, override: true },
    strictTransportSecurity: {
      accessControlMaxAge: ONE_YEAR,
      includeSubdomains: true,
      override: true,
    },
  };
}
