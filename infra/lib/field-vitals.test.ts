import { describe, expect, it } from "vitest";
import { FIELD_VITALS_CONCURRENCY, FIELD_VITALS_PATH } from "./field-vitals.js";
import { refId, type Resource, templates } from "./test-app.js";

const template = templates().site;

function fieldVitalsFunction(): [string, Resource] {
  const functions = template.findResources("AWS::Lambda::Function") as Record<string, Resource>;
  const entry = Object.entries(functions).find(([id]) => id.startsWith("FieldVitalsHandler"));
  if (!entry) throw new Error("no FieldVitals handler in LabDemoSiteStack");
  return entry;
}

function rumBehavior() {
  const [distribution] = Object.values(template.findResources("AWS::CloudFront::Distribution")) as Resource[];
  const config = distribution.Properties.DistributionConfig;
  const behavior = config.CacheBehaviors.find((b: any) => b.PathPattern === FIELD_VITALS_PATH);
  const origin = config.Origins.find((o: any) => o.Id === behavior.TargetOriginId);
  return { behavior, origin };
}

describe("Field Vitals", () => {
  it("serves /rum from the site's own distribution, so beacons need no CORS or preconnect", () => {
    expect(FIELD_VITALS_PATH).toBe("/rum");
    const { behavior } = rumBehavior();
    expect(behavior.AllowedMethods).toContain("POST");
    // AWS managed CachingDisabled: nothing is cached and no cookie or query string is a cache key.
    expect(behavior.CachePolicyId).toBe("4135ea2d-6df8-44a3-9df3-4b5a84be39ad");
    // No origin request policy: no viewer cookies, query strings or headers reach the Lambda.
    expect(behavior.OriginRequestPolicyId).toBeUndefined();
    expect(behavior.FunctionAssociations).toBeUndefined();
  });

  it("sends /rum to the Field Vitals function URL", () => {
    const { origin } = rumBehavior();
    const [functionId] = fieldVitalsFunction();
    const urls = template.findResources("AWS::Lambda::Url") as Record<string, Resource>;
    const entry = Object.entries(urls).find(([, u]) => refId(u.Properties.TargetFunctionArn) === functionId);
    if (!entry) throw new Error("no function URL for the FieldVitals handler");
    const [urlId, url] = entry;
    expect(url.Properties.AuthType).toBe("NONE");
    expect(JSON.stringify(origin.DomainName)).toContain(urlId);
    expect(origin.CustomOriginConfig.OriginProtocolPolicy).toBe("https-only");
  });

  it("caps concurrency so a flood of beacons is throttled, not billed", () => {
    const [, fn] = fieldVitalsFunction();
    expect(FIELD_VITALS_CONCURRENCY).toBe(2);
    expect(fn.Properties.ReservedConcurrentExecutions).toBe(2);
    expect(fn.Properties.Runtime).toBe("nodejs22.x");
    expect(fn.Properties.MemorySize).toBe(128);
  });

  it("logs to its own group kept three months, deleted with the stack", () => {
    const [, fn] = fieldVitalsFunction();
    const groups = template.findResources("AWS::Logs::LogGroup") as Record<string, Resource>;
    const group = groups[refId(fn.Properties.LoggingConfig.LogGroup)];
    expect(group.Properties.RetentionInDays).toBe(90);
    expect(group.DeletionPolicy).toBe("Delete");
  });
});
