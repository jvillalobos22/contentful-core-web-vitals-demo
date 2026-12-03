import { readFileSync } from "node:fs";
import { Match, type Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";
import { FIELD_VITALS_PATH } from "./field-vitals.js";
import { HTML_EDGE_TTL, IMMUTABLE_ONE_YEAR, NO_CACHE, NOT_FOUND_PAGE, STATIC_ASSETS_PATH } from "./site-stack.js";
import { refId, type Resource, TEST_BUDGET_EMAIL, templates } from "./test-app.js";

const ONE_YEAR_SECONDS = 31_536_000;

/**
 * CloudFormation identifies the distribution by this logical id. If it changes, the
 * distribution is replaced and the site moves to a new cloudfront.net name. Never update
 * this constant to make the test pass; restore the construct id instead.
 */
const DISTRIBUTION_LOGICAL_ID = "SiteDistribution3FF9535D";

const template = templates().site;

function distributionConfig(t: Template): Record<string, any> {
  const [distribution] = Object.values(t.findResources("AWS::CloudFront::Distribution")) as Resource[];
  return distribution.Properties.DistributionConfig;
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

describe("SiteStack bucket", () => {
  it("blocks all public access, has no website endpoint, and is retained", () => {
    template.resourceCountIs("AWS::S3::Bucket", 1);
    template.hasResource("AWS::S3::Bucket", {
      DeletionPolicy: "Retain",
      Properties: Match.objectLike({
        PublicAccessBlockConfiguration: {
          BlockPublicAcls: true,
          BlockPublicPolicy: true,
          IgnorePublicAcls: true,
          RestrictPublicBuckets: true,
        },
        WebsiteConfiguration: Match.absent(),
      }),
    });
  });

  it("is read only by CloudFront through Origin Access Control", () => {
    template.resourceCountIs("AWS::CloudFront::OriginAccessControl", 1);
    template.hasResourceProperties("AWS::CloudFront::OriginAccessControl", {
      OriginAccessControlConfig: Match.objectLike({ OriginAccessControlOriginType: "s3", SigningBehavior: "always" }),
    });
    const [policy] = Object.values(template.findResources("AWS::S3::BucketPolicy")) as Resource[];
    const allows = policy.Properties.PolicyDocument.Statement.filter((s: any) => s.Effect === "Allow");
    expect(allows).toHaveLength(1);
    expect(allows[0].Principal).toEqual({ Service: "cloudfront.amazonaws.com" });
    expect(allows[0].Action).toBe("s3:GetObject");
    expect(allows[0].Condition.StringEquals["AWS:SourceArn"]).toBeDefined();
  });
});

describe("SiteStack distribution", () => {
  it("keeps its logical id, so changes update it in place instead of replacing it", () => {
    expect(Object.keys(template.findResources("AWS::CloudFront::Distribution"))).toEqual([DISTRIBUTION_LOGICAL_ID]);
  });

  it("serves only its cloudfront.net name: no aliases, no certificate, no DNS", () => {
    const config = distributionConfig(template);
    expect(config.Aliases).toBeUndefined();
    expect(config.ViewerCertificate).toBeUndefined();
    template.resourceCountIs("AWS::CertificateManager::Certificate", 0);
    template.resourceCountIs("AWS::Route53::RecordSet", 0);
  });

  it("redirects every behaviour to HTTPS", () => {
    const config = distributionConfig(template);
    for (const behavior of [config.DefaultCacheBehavior, ...config.CacheBehaviors]) {
      expect(behavior.ViewerProtocolPolicy).toBe("redirect-to-https");
    }
  });

  it("answers a missing object (403 under OAC, or 404) with the export's 404 page and a 404 status", () => {
    expect(NOT_FOUND_PAGE).toBe("/404.html");
    expect(distributionConfig(template).CustomErrorResponses).toEqual(
      [403, 404].map((code) => ({
        ErrorCode: code,
        ResponseCode: 404,
        ResponsePagePath: "/404.html",
        ErrorCachingMinTTL: 60,
      })),
    );
  });

  it("sends the security headers on every behaviour", () => {
    const config = distributionConfig(template);
    for (const behavior of [config.DefaultCacheBehavior, ...config.CacheBehaviors]) {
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
    expect(refId(props.DestinationBucketName)).toBe(Object.keys(template.findResources("AWS::S3::Bucket"))[0]);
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
    template.hasOutput("BucketName", { Value: { Ref: Object.keys(template.findResources("AWS::S3::Bucket"))[0] } });
    template.hasOutput("SiteUrl", {
      Value: { "Fn::Join": ["", ["https://", { "Fn::GetAtt": [DISTRIBUTION_LOGICAL_ID, "DomainName"] }, "/lab"]] },
    });
  });
});
