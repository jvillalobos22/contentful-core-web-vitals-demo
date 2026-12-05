import { type App, Tags } from "aws-cdk-lib";
import { GithubOidcStack } from "./github-oidc-stack.js";
import { RebuildStack, type RebuildSource } from "./rebuild-stack.js";
import { SecretsStack } from "./secrets-stack.js";
import { SiteStack } from "./site-stack.js";

export interface AppOptions {
  /** The built site (`web/dist`). Must exist at synth time. */
  siteDir: string;
  /** Where the account and the budget email are read from. Defaults to `process.env`. */
  env?: NodeJS.ProcessEnv;
}

/**
 * Every stack the app deploys. `bin/infra.ts` calls this; `app.test.ts` synthesizes it to
 * lock the stack ids. A stack id is the CloudFormation stack name, so renaming one deploys
 * a new stack beside the old one: for `LabDemoSiteStack`, a new distribution on a new
 * `cloudfront.net` name. Every id starts with `LabDemo` so none collides with the owner's
 * portfolio or workout tracker stacks in the same account.
 */
export function defineStacks(app: App, { siteDir, env: processEnv = process.env }: AppOptions) {
  const env = { account: processEnv.CDK_DEFAULT_ACCOUNT, region: "us-east-1" };
  Tags.of(app).add("project", "lab-demo");

  const githubOidc = new GithubOidcStack(app, "LabDemoGithubOidcStack", {
    env,
    // The owner id is from `gh api users/jvillalobos22 --jq .id`. The repo isn't on GitHub
    // yet, so its id is a placeholder no token can match: once it is, fill both from
    // `gh api repos/jvillalobos22/contentful-core-web-vitals-demo --jq '.owner.id, .id'`.
    owner: { name: "jvillalobos22", id: 5917138 },
    repo: { name: "contentful-core-web-vitals-demo", id: 0 },
    branch: "main",
  });

  // Kept out of the repo: `BUDGET_ALERT_EMAIL` or `-c budgetAlertEmail=...`.
  const budgetAlertEmail =
    processEnv.BUDGET_ALERT_EMAIL || (app.node.tryGetContext("budgetAlertEmail") as string | undefined);
  if (!budgetAlertEmail) {
    throw new Error(
      "LabDemoSiteStack needs a budget alert email: set BUDGET_ALERT_EMAIL or pass -c budgetAlertEmail=you@example.com",
    );
  }

  const secrets = new SecretsStack(app, "LabDemoSecretsStack", { env });

  const site = new SiteStack(app, "LabDemoSiteStack", { env, budgetAlertEmail, siteDir });

  // S3 archive until the repo is on GitHub (infra/README.md). Then:
  // { kind: "github", owner: "jvillalobos22", repo: "contentful-core-web-vitals-demo", branch: "main" }
  const source: RebuildSource = { kind: "s3" };

  // Strong cross-stack references to the bucket, distribution and secrets.
  // Order: LabDemoSecretsStack, LabDemoSiteStack → LabDemoRebuildStack.
  const rebuild = new RebuildStack(app, "LabDemoRebuildStack", {
    env,
    siteBucket: site.bucket,
    distribution: site.distribution,
    previewBucket: site.previewBucket,
    previewDistribution: site.previewDistribution,
    contentfulDelivery: secrets.contentfulDelivery,
    contentfulPreview: secrets.contentfulPreview,
    webhookSecret: secrets.webhookSecret,
    source,
  });

  return { githubOidc, secrets, site, rebuild };
}
