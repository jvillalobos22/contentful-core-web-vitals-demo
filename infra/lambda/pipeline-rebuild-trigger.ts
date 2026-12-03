import { type CodePipelineClient, StartPipelineExecutionCommand } from "@aws-sdk/client-codepipeline";
import type { RebuildTrigger } from "./publish-webhook.js";

/** The pipeline variable the Deploy stage reports publish→live from (`lib/rebuild-stack.ts`). */
export const PUBLISHED_AT_VARIABLE = "PUBLISHED_AT";

/**
 * Starts one execution of the Rebuild pipeline per publish, carrying the exact receive time
 * in epoch seconds. Debouncing is the pipeline's job: in SUPERSEDED mode a newer execution
 * replaces one still waiting to enter Build, so a burst of publishes runs at most two Builds
 * (the one already running and the newest waiting one), and the newest content deploys last.
 */
export function pipelineRebuildTrigger(client: CodePipelineClient, pipelineName: string): RebuildTrigger {
  return {
    async requestRebuild({ receivedAt }) {
      const { pipelineExecutionId } = await client.send(
        new StartPipelineExecutionCommand({
          name: pipelineName,
          variables: [{ name: PUBLISHED_AT_VARIABLE, value: String(Math.floor(receivedAt.getTime() / 1000)) }],
        }),
      );
      if (!pipelineExecutionId) throw new Error("StartPipelineExecution returned no execution id");
      return { status: "started", buildId: pipelineExecutionId };
    },
  };
}
