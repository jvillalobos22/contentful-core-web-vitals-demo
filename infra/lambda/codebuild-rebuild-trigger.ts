import {
  BatchGetBuildsCommand,
  type CodeBuildClient,
  ListBuildsForProjectCommand,
  StartBuildCommand,
} from "@aws-sdk/client-codebuild";
import type { RebuildTrigger } from "./publish-webhook.js";

/**
 * Phases a build passes through before `npm run build` (the BUILD phase) fetches content
 * from Contentful. A build still in one of these will include any publish that lands now.
 */
const PHASES_BEFORE_CONTENT_FETCH = new Set([
  "SUBMITTED",
  "QUEUED",
  "PROVISIONING",
  "DOWNLOAD_SOURCE",
  "INSTALL",
  "PRE_BUILD",
]);

/**
 * Publishes received in the same window share one StartBuild idempotency token, so
 * concurrent webhook invocations that all saw no waiting build still start one build.
 */
export const START_WINDOW_MS = 10_000;

/** Only the newest builds can still be waiting; older ones finished long ago. */
const RECENT_BUILDS = 5;

/**
 * Debounces publishes into Rebuilds (or, on the Preview project, draft saves into Preview
 * builds) with two checks, each scoped to `projectName`:
 *
 * 1. A recent build that is IN_PROGRESS but hasn't reached BUILD will fetch content after
 *    this publish, so the publish is coalesced into it and nothing starts.
 * 2. Otherwise StartBuild runs with a token derived from the 10 s window the publish fell
 *    in. CodeBuild returns the same build for the same token and parameters (tokens live
 *    5 min), which closes the race where a burst of invocations all pass check 1 at once.
 *
 * A build already past PRE_BUILD may have fetched content before this publish, so a new
 * build starts beside it; the newer build finishes last and leaves the newer site.
 * `PUBLISHED_AT` is the window's start in epoch seconds (the token's parameters must be
 * identical), so the build's publish→live figure overstates by at most 10 s.
 */
export function codeBuildRebuildTrigger(client: CodeBuildClient, projectName: string): RebuildTrigger {
  return {
    async requestRebuild({ receivedAt }) {
      const { ids = [] } = await client.send(
        new ListBuildsForProjectCommand({ projectName, sortOrder: "DESCENDING" }),
      );
      const recent = ids.slice(0, RECENT_BUILDS);
      if (recent.length > 0) {
        const { builds = [] } = await client.send(new BatchGetBuildsCommand({ ids: recent }));
        const waiting = builds.find(
          (b) => b.buildStatus === "IN_PROGRESS" && PHASES_BEFORE_CONTENT_FETCH.has(b.currentPhase ?? ""),
        );
        if (waiting?.id) return { status: "coalesced", buildId: waiting.id };
      }

      const window = Math.floor(receivedAt.getTime() / START_WINDOW_MS);
      const { build } = await client.send(
        new StartBuildCommand({
          projectName,
          // Per project: the same token with another project would be a parameter mismatch.
          idempotencyToken: `${projectName}-${window}`,
          environmentVariablesOverride: [
            { name: "PUBLISHED_AT", value: String((window * START_WINDOW_MS) / 1000), type: "PLAINTEXT" },
          ],
        }),
      );
      if (!build?.id) throw new Error("StartBuild returned no build");
      return { status: "started", buildId: build.id };
    },
  };
}
