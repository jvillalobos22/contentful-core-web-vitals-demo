import { readFileSync } from "node:fs";
import { Match, type Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";
import { FIELD_VITALS_PATH } from "./field-vitals.js";
import { HTML_EDGE_TTL, IMMUTABLE_ONE_YEAR, NO_CACHE, NOT_FOUND_PAGE, PREVIEW_ROBOTS, STATIC_ASSETS_PATH } from "./site-stack.js";
import { refId, type Resource, TEST_BUDGET_EMAIL, templates } from "./test-app.js";

const ONE_YEAR_SECONDS = 31_536_000;

/**
 * CloudFormation identifies the distribution by this logical id. If it changes, the
 * distribution is replaced and the site moves to a new cloudfront.net name. Never update
 * this constant to make the test pass; restore the construct id instead.
 */
const DISTRIBUTION_LOGICAL_ID = "SiteDistribution3FF9535D";

const template = templates().site;

interface Site {
  name: string;
  bucket: string;
  distribution: string;
}

/** Logical ids of the live site's and the Preview's bucket and distribution. */
function site(prefix: "Site" | "Preview", name: string): Site {
  const only = (type: string, kind: string) => {
    const ids = Object.keys(template.findResources(type)).filter((id) => id.startsWith(`${prefix}${kind}`));
    expect(ids).toHaveLength(1);
    return ids[0]!;
  };
  return { name, bucket: only("AWS::S3::Bucket", "Bucket"), distribution: only("AWS::CloudFront::Distribution", "Distribution") };
}
const LIVE = site("Site", "the live site");
const PREVIEW = site("Preview", "the Preview");
const SITES = [LIVE, PREVIEW];

function distributionConfig(t: Template, of: Site = LIVE): Record<string, any> {
  return (t.findResources("AWS::CloudFront::Distribution")[of.distribution] as Resource).Properties.DistributionConfig;
}

function behaviors(of: Site): any[] {
  const config = distributionConfig(template, of);
  return [config.DefaultCacheBehavior, ...config.CacheBehaviors];
}

function responseHeaders(t: Template, behavior: any) {
  const policies = t.findResources("AWS::CloudFront::ResponseHeadersPolicy") as Record<string, Resource>;
  return policies[refId(behavior.ResponseHeadersPolicyId)].Properties.ResponseHeadersPolicyConfig;
}

function cacheControlFor(t: Template, behavior: any): string {
  const headers = responseHeaders(t, behavior).CustomHeadersConfig.Items;
  const cacheControl = headers.find((h: any) => h.Header === "Cache-Control");
  expect(cacheControl.Override).toBe(true);
  return cacheControl.Value;
}

function edgeTtls(t: Template, behavior: any) {
  const policies = t.findResources("AWS::CloudFront::CachePolicy") as Record<string, Resource>;
  const { DefaultTTL, MinTTL, MaxTTL } = policies[refId(behavior.CachePolicyId)].Properties.CachePolicyConfig;
  return { DefaultTTL, MinTTL, MaxTTL };
}

describe("SiteStack buckets", () => {
  it.each(SITES)("$name's blocks all public access, has no website endpoint, and is retained", (of) => {
    template.resourceCountIs("AWS::S3::Bucket", 2);
    const bucket = template.findResources("AWS::S3::Bucket")[of.bucket] as Resource;
    expect(bucket.DeletionPolicy).toBe("Retain");
    expect(bucket.Properties.PublicAccessBlockConfiguration).toEqual({
      BlockPublicAcls: true,
      BlockPublicPolicy: true,
      IgnorePublicAcls: true,
      RestrictPublicBuckets: true,
    });
    expect(bucket.Properties.WebsiteConfiguration).toBeUndefined();
  });

  it.each(SITES)("$name's is read only by its own distribution, through Origin Access Control", (of) => {
    template.resourceCountIs("AWS::CloudFront::OriginAccessControl", 2);
    template.hasResourceProperties("AWS::CloudFront::OriginAccessControl", {
      OriginAccessControlConfig: Match.objectLike({ OriginAccessControlOriginType: "s3", SigningBehavior: "always" }),
    });
    const policy = (Object.values(template.findResources("AWS::S3::BucketPolicy")) as Resource[]).find(
      (p) => refId(p.Properties.Bucket) === of.bucket,
    );
    const allows = policy.Properties.PolicyDocument.Statement.filter((s: any) => s.Effect === "Allow");
    expect(allows).toHaveLength(1);
    expect(allows[0].Principal).toEqual({ Service: "cloudfront.amazonaws.com" });
    expect(allows[0].Action).toBe("s3:GetObject");
    expect(JSON.stringify(allows[0].Condition.StringEquals["AWS:SourceArn"])).toContain(`{"Ref":"${of.distribution}"}`);
  });
});

describe("SiteStack distributions", () => {
  it("keeps the live one's logical id, so changes update it in place instead of replacing it", () => {
    expect(LIVE.distribution).toBe(DISTRIBUTION_LOGICAL_ID);
    expect(Object.keys(template.findResources("AWS::CloudFront::Distribution")).sort()).toEqual(
      [DISTRIBUTION_LOGICAL_ID, PREVIEW.distribution].sort(),
    );
  });

  it.each(SITES)("$name serves only its cloudfront.net name: no aliases, no certificate, no DNS", (of) => {
    const config = distributionConfig(template, of);
    expect(config.Aliases).toBeUndefined();
    expect(config.ViewerCertificate).toBeUndefined();
    template.resourceCountIs("AWS::CertificateManager::Certificate", 0);
    template.resourceCountIs("AWS::Route53::RecordSet", 0);
  });

  it.each(SITES)("$name redirects every behaviour to HTTPS", (of) => {
    for (const behavior of behaviors(of)) {
      expect(behavior.ViewerProtocolPolicy).toBe("redirect-to-https");
    }
  });

  it.each(SITES)("$name answers a missing object (403 under OAC, or 404) with the export's 404 page and a 404 status", (of) => {
    expect(NOT_FOUND_PAGE).toBe("/404.html");
    expect(distributionConfig(template, of).CustomErrorResponses).toEqual(
      [403, 404].map((code) => ({
        ErrorCode: code,
        ResponseCode: 404,
        ResponsePagePath: "/404.html",
        ErrorCachingMinTTL: 60,
      })),
    );
  });

  it.each(SITES)("$name sends the security headers on every behaviour", (of) => {
    for (const behavior of behaviors(of)) {
      expect(responseHeaders(template, behavior).SecurityHeadersConfig).toEqual({
        ContentTypeOptions: { Override: true },
        FrameOptions: { FrameOption: "DENY", Override: true },
        ReferrerPolicy: { ReferrerPolicy: "strict-origin-when-cross-origin", Override: true },
        StrictTransportSecurity: {
          AccessControlMaxAgeSec: ONE_YEAR_SECONDS,
          IncludeSubdomains: true,
          Override: true,
        },
      });
    }
  });
});

describe("SiteStack Preview", () => {
  const robotsHeader = (behavior: any) =>
    responseHeaders(template, behavior).CustomHeadersConfig.Items.find((h: any) => h.Header === "X-Robots-Tag");

  it("sends X-Robots-Tag: noindex, nofollow on every Preview response, Pages and assets", () => {
    expect(PREVIEW_ROBOTS).toBe("noindex, nofollow");
    for (const behavior of behaviors(PREVIEW)) {
      expect(robotsHeader(behavior)).toEqual({ Header: "X-Robots-Tag", Value: "noindex, nofollow", Override: true });
    }
  });

  it("never sends X-Robots-Tag on the live site", () => {
    for (const behavior of behaviors(LIVE)) expect(robotsHeader(behavior)).toBeUndefined();
  });

  it("caches like the live site, through the same cache policies and page path function", () => {
    // Field Vitals (`/rum`) is the live site's only: the Preview has no visitors to report.
    const live = behaviors(LIVE).filter((b: any) => b.PathPattern !== FIELD_VITALS_PATH);
    const preview = behaviors(PREVIEW);
    const caching = (b: any) => [b.PathPattern, b.CachePolicyId, b.FunctionAssociations];
    expect(preview.map(caching)).toEqual(live.map(caching));
    for (const [i, behavior] of preview.entries()) {
      expect(cacheControlFor(template, behavior)).toBe(cacheControlFor(template, live[i]));
    }
  });

  it("outputs its URL, distribution id and bucket name", () => {
    template.hasOutput("PreviewUrl", {
      Value: { "Fn::Join": ["", ["https://", { "Fn::GetAtt": [PREVIEW.distribution, "DomainName"] }, "/lab/"]] },
    });
    template.hasOutput("PreviewDistributionId", { Value: { Ref: PREVIEW.distribution } });
    template.hasOutput("PreviewBucketName", { Value: { Ref: PREVIEW.bucket } });
  });
});

describe("SiteStack page path function", () => {
  it("is one cloudfront-js-2.0 function with the code from page-path-function.js", () => {
    template.resourceCountIs("AWS::CloudFront::Function", 1);
    const [fn] = Object.values(template.findResources("AWS::CloudFront::Function")) as Resource[];
    expect(fn.Properties.FunctionConfig.Runtime).toBe("cloudfront-js-2.0");
    expect(fn.Properties.FunctionCode).toBe(readFileSync(new URL("./page-path-function.js", import.meta.url), "utf8"));
    expect(fn.Properties.AutoPublish).toBe(true);
  });

  it("runs on viewer request for the default behaviour, and not for _next/static/*", () => {
    const config = distributionConfig(template);
    const [functionId] = Object.keys(template.findResources("AWS::CloudFront::Function"));
    expect(config.DefaultCacheBehavior.FunctionAssociations).toEqual([
      { EventType: "viewer-request", FunctionARN: { "Fn::GetAtt": [functionId, "FunctionARN"] } },
    ]);
    const [assets] = config.CacheBehaviors;
    expect(assets.FunctionAssociations).toBeUndefined();
  });
});

describe("SiteStack caching", () => {
  it("serves Pages no-cache to browsers and keeps them at the edge for 5 minutes at most", () => {
    const config = distributionConfig(template);
    expect(config.CacheBehaviors.map((b: any) => b.PathPattern)).toEqual(["_next/static/*", FIELD_VITALS_PATH]);
    expect(cacheControlFor(template, config.DefaultCacheBehavior)).toBe("no-cache");
    expect(NO_CACHE).toBe("no-cache");
    expect(HTML_EDGE_TTL.toSeconds()).toBe(300);
    expect(edgeTtls(template, config.DefaultCacheBehavior)).toEqual({ DefaultTTL: 300, MinTTL: 0, MaxTTL: 300 });
  });

  it("serves _next/static/* immutable for one year, at the edge and in the browser", () => {
    const [assets] = distributionConfig(template).CacheBehaviors;
    expect(STATIC_ASSETS_PATH).toBe("_next/static/*");
    expect(cacheControlFor(template, assets)).toBe(`public, max-age=${ONE_YEAR_SECONDS}, immutable`);
    expect(IMMUTABLE_ONE_YEAR).toBe(`public, max-age=${ONE_YEAR_SECONDS}, immutable`);
    expect(edgeTtls(template, assets)).toEqual({
      DefaultTTL: ONE_YEAR_SECONDS,
      MinTTL: ONE_YEAR_SECONDS,
      MaxTTL: ONE_YEAR_SECONDS,
    });
  });
});

describe("SiteStack deployment", () => {
  it("uploads web/dist to the bucket, keeps old files, and invalidates every path", () => {
    template.resourceCountIs("Custom::CDKBucketDeployment", 1);
    const [deployment] = Object.values(template.findResources("Custom::CDKBucketDeployment")) as Resource[];
    const props = deployment.Properties;
    expect(props.SourceObjectKeys).toHaveLength(1);
    expect(refId(props.DestinationBucketName)).toBe(LIVE.bucket);
    expect(refId(props.DistributionId)).toBe(DISTRIBUTION_LOGICAL_ID);
    expect(props.DistributionPaths).toEqual(["/*"]);
    expect(props.Prune).toBe(false);
  });

  it("logs its Lambda to a group kept for 30 days", () => {
    // The other group is Field Vitals' (field-vitals.test.ts).
    template.resourceCountIs("AWS::Logs::LogGroup", 2);
    template.hasResource("AWS::Logs::LogGroup", {
      DeletionPolicy: "Delete",
      Properties: { RetentionInDays: 30 },
    });
    template.resourceCountIs("Custom::LogRetention", 0);
  });
});

describe("SiteStack budget", () => {
  it("emails the configured address at 80% and 100% of actual and 100% of forecast $10/month", () => {
    template.resourceCountIs("AWS::Budgets::Budget", 1);
    template.hasResourceProperties("AWS::Budgets::Budget", {
      Budget: Match.objectLike({
        BudgetType: "COST",
        TimeUnit: "MONTHLY",
        BudgetLimit: { Amount: 10, Unit: "USD" },
        BudgetName: Match.absent(),
      }),
      NotificationsWithSubscribers: [
        ["ACTUAL", 80],
        ["ACTUAL", 100],
        ["FORECASTED", 100],
      ].map(([type, threshold]) => ({
        Notification: {
          NotificationType: type,
          ComparisonOperator: "GREATER_THAN",
          Threshold: threshold,
          ThresholdType: "PERCENTAGE",
        },
        Subscribers: [{ SubscriptionType: "EMAIL", Address: TEST_BUDGET_EMAIL }],
      })),
    });
  });
});

describe("SiteStack outputs", () => {
  it("gives the distribution's domain and id, the bucket name, and the /lab URL", () => {
    template.hasOutput("DistributionDomainName", { Value: { "Fn::GetAtt": [DISTRIBUTION_LOGICAL_ID, "DomainName"] } });
    template.hasOutput("DistributionId", { Value: { Ref: DISTRIBUTION_LOGICAL_ID } });
    template.hasOutput("BucketName", { Value: { Ref: LIVE.bucket } });
    template.hasOutput("SiteUrl", {
      Value: { "Fn::Join": ["", ["https://", { "Fn::GetAtt": [DISTRIBUTION_LOGICAL_ID, "DomainName"] }, "/lab/"]] },
    });
  });
});
