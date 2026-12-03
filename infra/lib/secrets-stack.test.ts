import { Match } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";
import { type Resource, templates } from "./test-app.js";

const template = templates().secrets;

describe("SecretsStack", () => {
  it("holds the preview, webhook and GitHub dispatch secrets, and nothing else", () => {
    expect(Object.keys(template.toJSON().Resources).filter((id) => id !== "CDKMetadata").sort()).toEqual(
      Object.keys(template.findResources("AWS::SecretsManager::Secret")).sort(),
    );
    template.resourceCountIs("AWS::SecretsManager::Secret", 3);
  });

  it("retains every secret on stack delete or replacement, under a generated name", () => {
    for (const secret of Object.values(template.findResources("AWS::SecretsManager::Secret")) as Resource[]) {
      expect(secret.DeletionPolicy).toBe("Retain");
      expect(secret.UpdateReplacePolicy).toBe("Retain");
      expect(secret.Properties.Name).toBeUndefined();
      // Never a value in the template: generated, then overwritten by the owner.
      expect(secret.Properties.SecretString).toBeUndefined();
    }
  });

  it("generates a 48-character header-safe webhook secret", () => {
    template.hasResourceProperties("AWS::SecretsManager::Secret", {
      Description: Match.stringLikeRegexp("x-lab-webhook-secret"),
      GenerateSecretString: { PasswordLength: 48, ExcludePunctuation: true },
    });
  });

  it("outputs each secret's ARN for put-secret-value", () => {
    for (const name of ["ContentfulPreviewSecretArn", "WebhookSecretArn", "GithubDispatchTokenArn"]) {
      template.hasOutput(name, {});
    }
  });
});
