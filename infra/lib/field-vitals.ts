import { fileURLToPath } from "node:url";
import { Duration, RemovalPolicy } from "aws-cdk-lib";
import {
  AllowedMethods,
  CachePolicy,
  type Distribution,
  type IResponseHeadersPolicy,
  ViewerProtocolPolicy,
} from "aws-cdk-lib/aws-cloudfront";
import { FunctionUrlOrigin } from "aws-cdk-lib/aws-cloudfront-origins";
import { Architecture, FunctionUrlAuthType, Runtime } from "aws-cdk-lib/aws-lambda";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { LogGroup, RetentionDays } from "aws-cdk-lib/aws-logs";
import { Construct } from "constructs";

/** Where `web/src/lib/field-vitals.ts` sends its beacon, on the site's own origin. */
export const FIELD_VITALS_PATH = "/rum";
/**
 * At most this many beacons are handled at once; more get a 429 the browser ignores.
 * One invocation takes a few ms, so 2 is hundreds of beacons a second, and it caps what
 * a flood of forged beacons can cost.
 */
export const FIELD_VITALS_CONCURRENCY = 2;

export interface FieldVitalsProps {
  distribution: Distribution;
  /** The Pages' headers policy, so `/rum` answers with the same security headers. */
  responseHeadersPolicy: IResponseHeadersPolicy;
}

/**
 * Field Vitals collection (ADR 0006): a Lambda behind the distribution's `/rum` behaviour
 * that turns each beacon into a CloudWatch Embedded Metric Format log line.
 *
 * The function URL is public (auth NONE) rather than behind Origin Access Control:
 * CloudFront signs a POST to a Lambda origin only when the viewer sends the body's
 * SHA-256 in `x-amz-content-sha256`, and `navigator.sendBeacon` cannot set headers. The
 * direct URL accepts exactly what `/rum` does, under the same validation and concurrency cap.
 */
export class FieldVitals extends Construct {
  readonly handler: NodejsFunction;

  constructor(scope: Construct, id: string, { distribution, responseHeadersPolicy }: FieldVitalsProps) {
    super(scope, id);

    this.handler = new NodejsFunction(this, "Handler", {
      description: "Field Vitals: validates a web-vitals beacon and logs it as CloudWatch EMF",
      entry: fileURLToPath(new URL("../lambda/field-vitals.ts", import.meta.url)),
      handler: "handler",
      runtime: Runtime.NODEJS_22_X,
      architecture: Architecture.ARM_64,
      memorySize: 128,
      timeout: Duration.seconds(3),
      reservedConcurrentExecutions: FIELD_VITALS_CONCURRENCY,
      bundling: { minify: true },
      // Three months, not one like the other groups: a low-traffic site needs a long
      // window before per-path p75 in Logs Insights means anything. Metrics keep 15 months.
      logGroup: new LogGroup(this, "Logs", {
        retention: RetentionDays.THREE_MONTHS,
        removalPolicy: RemovalPolicy.DESTROY,
      }),
    });

    const url = this.handler.addFunctionUrl({ authType: FunctionUrlAuthType.NONE });

    // No origin request policy: CloudFront forwards the body and no cookies, query
    // strings or viewer headers, so the Lambda never sees what it must not store.
    distribution.addBehavior(FIELD_VITALS_PATH, new FunctionUrlOrigin(url), {
      viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      allowedMethods: AllowedMethods.ALLOW_ALL,
      cachePolicy: CachePolicy.CACHING_DISABLED,
      responseHeadersPolicy,
    });
  }
}
