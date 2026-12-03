import { createHash, timingSafeEqual } from "node:crypto";
import { CodeBuildClient } from "@aws-sdk/client-codebuild";
import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import type { LambdaFunctionURLEvent } from "aws-lambda";
import { codeBuildRebuildTrigger } from "./codebuild-rebuild-trigger.js";

/** The header the Contentful webhook sends the shared secret in (docs/deploy.md, step 15). */
export const SECRET_HEADER = "x-lab-webhook-secret";
/** Contentful's own header, e.g. `ContentManagement.Entry.publish`. */
export const TOPIC_HEADER = "x-contentful-topic";

/** Which build a topic asks for: a Rebuild of the live site, or a Preview build. */
export type BuildTarget = "live" | "preview";

/**
 * Topic actions and the build each starts; any other action starts nothing.
 * - `live`: what the live site shows changed. Unpublish counts: an unpublished Page must
 *   disappear from the site, which only a Rebuild does.
 * - `preview`: a draft changed. The web app auto-saves while an editor types (`save` is
 *   the API's equivalent), so these arrive in bursts that the trigger debounces into one
 *   Preview build. Archive and delete apply only to unpublished entries, so they too
 *   change only drafts. Publish and unpublish change no draft, so they leave the Preview.
 */
const TARGET_BY_ACTION = new Map<string, BuildTarget>([
  ["publish", "live"],
  ["unpublish", "live"],
  ["save", "preview"],
  ["auto_save", "preview"],
  ["archive", "preview"],
  ["unarchive", "preview"],
  ["delete", "preview"],
]);

export interface RebuildRequest {
  /** When the Publish Webhook received the publish; the build reports publish→live from it. */
  receivedAt: Date;
  topic: string;
}

/** `started`: a new Rebuild. `coalesced`: a Rebuild that hasn't fetched content yet will include this publish. */
export interface RebuildOutcome {
  status: "started" | "coalesced";
  buildId: string;
}

/**
 * Starts a Rebuild, or folds the request into one already on its way. The only thing the
 * webhook knows about the rebuild mechanism: this branch implements it with CodeBuild
 * (`codebuild-rebuild-trigger.ts`); a GitHub Actions or CodePipeline variant swaps it.
 */
export interface RebuildTrigger {
  requestRebuild(request: RebuildRequest): Promise<RebuildOutcome>;
}

export interface PublishWebhookDeps {
  /** The shared secret the Contentful webhook must send. */
  webhookSecret: () => Promise<string>;
  /** One trigger per build: the Rebuild's project and the Preview's. */
  triggers: Record<BuildTarget, RebuildTrigger>;
  now?: () => Date;
}

/** The structured form of a function URL result, so callers can read status and body. */
interface WebhookResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

type Handler = (event: LambdaFunctionURLEvent) => Promise<WebhookResponse>;

export function createHandler({ webhookSecret, triggers, now = () => new Date() }: PublishWebhookDeps): Handler {
  return async (event) => {
    const receivedAt = now();
    const headers = event.headers ?? {};

    if (!secretMatches(headers[SECRET_HEADER], await webhookSecret())) {
      return json(401, { error: "bad secret" });
    }

    const topic = headers[TOPIC_HEADER] ?? "";
    const action = topic.slice(topic.lastIndexOf(".") + 1);
    const target = TARGET_BY_ACTION.get(action);
    if (!target) {
      return json(202, { ignored: true, topic });
    }

    const outcome = await triggers[target].requestRebuild({ receivedAt, topic });
    console.log(JSON.stringify({ topic, target, receivedAt: receivedAt.toISOString(), ...outcome }));
    return json(202, { target, ...outcome });
  };
}

/** Constant-time over equal-length digests, so neither the content nor the length leaks. */
function secretMatches(given: string | undefined, expected: string): boolean {
  if (given === undefined) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

function json(statusCode: number, body: unknown): WebhookResponse {
  return { statusCode, headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
}

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

/** The deployed handler, wired from the environment `RebuildStack` sets, on first invoke. */
let deployed: Handler | undefined;

export const handler: Handler = (event) => {
  deployed ??= fromEnvironment();
  return deployed(event);
};

function fromEnvironment(): Handler {
  const secretArn = requiredEnv("WEBHOOK_SECRET_ARN");
  const secrets = new SecretsManagerClient({});
  // Read once per container: the secret is generated at deploy and never rotated.
  let secret: Promise<string> | undefined;
  const webhookSecret = () =>
    (secret ??= secrets.send(new GetSecretValueCommand({ SecretId: secretArn })).then(({ SecretString }) => {
      if (!SecretString) throw new Error("webhook secret has no SecretString");
      return SecretString;
    }));

  const codeBuild = new CodeBuildClient({});
  return createHandler({
    webhookSecret,
    triggers: {
      live: codeBuildRebuildTrigger(codeBuild, requiredEnv("PROJECT_NAME")),
      preview: codeBuildRebuildTrigger(codeBuild, requiredEnv("PREVIEW_PROJECT_NAME")),
    },
  });
}
