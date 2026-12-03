import { CfnOutput, DefaultStackSynthesizer, Stack, type StackProps } from "aws-cdk-lib";
import type { IDistribution } from "aws-cdk-lib/aws-cloudfront";
import { OidcProviderNative, PolicyStatement, Role, WebIdentityPrincipal } from "aws-cdk-lib/aws-iam";
import type { IBucket } from "aws-cdk-lib/aws-s3";
import type { Construct } from "constructs";

const GITHUB_OIDC_HOST = "token.actions.githubusercontent.com";
const STS_AUDIENCE = "sts.amazonaws.com";

/** The deploy role's name. Prefixed: IAM role names are account-wide, and the workout tracker owns `github-deploy`. */
export const DEPLOY_ROLE_NAME = "labdemo-github-deploy";

/** A GitHub account or repository: its current name and its permanent numeric ID. */
export interface GithubEntity {
  name: string;
  id: number;
}

export interface GithubOidcStackProps extends StackProps {
  /** Owner of the repository allowed to deploy. */
  owner: GithubEntity;
  /** Repository allowed to deploy. */
  repo: GithubEntity;
  /** The only branch whose workflows may assume the deploy role. */
  branch: string;
  /** The site bucket the Rebuild workflow syncs to. */
  siteBucket: IBucket;
  /** The distribution the Rebuild workflow invalidates. */
  distribution: IDistribution;
}

/**
 * The OIDC `sub` claim GitHub issues for a push-context workflow on `branch`, in GitHub's
 * immutable subject format (owner and repo IDs embedded, so the claim survives renames and
 * can't be name-squatted). The repo must opt in to that format; see infra/README.md.
 */
export function githubBranchSubject(owner: GithubEntity, repo: GithubEntity, branch: string): string {
  return `repo:${owner.name}@${owner.id}/${repo.name}@${repo.id}:ref:refs/heads/${branch}`;
}

/**
 * The deploy role GitHub Actions signs in with, copied from the workout tracker's
 * GithubOidcStack. Deployed once by hand (CI can't create the role it signs in with).
 * `.github/workflows/rebuild.yml` uses it to deploy a Rebuild; a future CI uses it for
 * `cdk deploy`. Rebuild runs (`repository_dispatch`, `workflow_dispatch`) run on the
 * default branch, so they carry the same `ref:refs/heads/main` subject the trust allows.
 *
 * It imports the account's GitHub OIDC provider instead of creating one: there is one
 * provider per URL per account, and the workout tracker's GithubOidcStack already owns it.
 */
export class GithubOidcStack extends Stack {
  constructor(scope: Construct, id: string, props: GithubOidcStackProps) {
    super(scope, id, props);

    const provider = OidcProviderNative.fromOidcProviderArn(
      this,
      "GithubOidcProvider",
      `arn:aws:iam::${this.account}:oidc-provider/${GITHUB_OIDC_HOST}`,
    );

    const repository = `${props.owner.name}/${props.repo.name}`;
    const deployRole = new Role(this, "GithubDeployRole", {
      roleName: DEPLOY_ROLE_NAME,
      description: `Assumed by GitHub Actions on ${repository}@${props.branch} to deploy a Rebuild or run cdk deploy`,
      assumedBy: new WebIdentityPrincipal(provider.oidcProviderArn, {
        StringEquals: {
          [`${GITHUB_OIDC_HOST}:aud`]: STS_AUDIENCE,
          [`${GITHUB_OIDC_HOST}:sub`]: githubBranchSubject(props.owner, props.repo, props.branch),
        },
      }),
    });

    // No AWS permissions of its own: `cdk deploy` hops to the bootstrap roles, which do the work.
    deployRole.addToPolicy(
      new PolicyStatement({
        actions: ["sts:AssumeRole"],
        resources: [`arn:aws:iam::${this.account}:role/cdk-${DefaultStackSynthesizer.DEFAULT_QUALIFIER}-*`],
      }),
    );

    // The Rebuild: `aws s3 sync --delete` lists the bucket, puts and deletes objects (it
    // compares by listing, never reads an object), then invalidates and waits.
    deployRole.addToPolicy(
      new PolicyStatement({ actions: ["s3:ListBucket"], resources: [props.siteBucket.bucketArn] }),
    );
    deployRole.addToPolicy(
      new PolicyStatement({
        actions: ["s3:PutObject", "s3:DeleteObject"],
        resources: [props.siteBucket.arnForObjects("*")],
      }),
    );
    props.distribution.grant(deployRole, "cloudfront:CreateInvalidation", "cloudfront:GetInvalidation");

    new CfnOutput(this, "DeployRoleArn", {
      value: deployRole.roleArn,
      description: "Set as the repo variable AWS_DEPLOY_ROLE_ARN (infra/README.md)",
    });
  }
}
