import type { RebuildTrigger } from "./publish-webhook.js";

/** The `repository_dispatch` type `.github/workflows/rebuild.yml` listens for. */
export const DISPATCH_EVENT_TYPE = "contentful-publish";

/** What the workflow reads from `github.event.client_payload`. */
export interface DispatchPayload {
  /** Names the request; the workflow puts it in the run name, so a log line finds its run. */
  dispatch_id: string;
  /** Epoch seconds the Publish Webhook received the publish; the run reports publish→live from it. */
  published_at: number;
  topic: string;
}

export interface GithubDispatchOptions {
  /** `owner/repo`. */
  repository: string;
  /** A fine-grained token with Contents: read and write on `repository` only. */
  token: () => Promise<string>;
  fetch?: typeof globalThis.fetch;
}

/**
 * Sends one `repository_dispatch` per publish and leaves debouncing to GitHub: the Rebuild
 * workflow's `concurrency` group runs one Rebuild at a time and keeps at most one waiting,
 * and a newer waiting run cancels the older one. The waiting run starts after the running
 * one finishes, so it fetches content after every publish it replaced. A burst therefore
 * costs at most two Rebuilds, and the newest publish is always in the last one.
 *
 * GitHub answers 204 with no run id, so the outcome is `dispatched`, named by `dispatch_id`.
 */
export function githubDispatchRebuildTrigger({
  repository,
  token,
  fetch = globalThis.fetch,
}: GithubDispatchOptions): RebuildTrigger {
  return {
    async requestRebuild({ receivedAt, topic }) {
      const payload: DispatchPayload = {
        dispatch_id: `publish-${receivedAt.getTime()}`,
        published_at: Math.floor(receivedAt.getTime() / 1000),
        topic,
      };
      const response = await fetch(`https://api.github.com/repos/${repository}/dispatches`, {
        method: "POST",
        headers: {
          accept: "application/vnd.github+json",
          authorization: `Bearer ${await token()}`,
          "content-type": "application/json",
          "user-agent": "lab-demo-publish-webhook",
          "x-github-api-version": "2022-11-28",
        },
        body: JSON.stringify({ event_type: DISPATCH_EVENT_TYPE, client_payload: payload }),
      });
      if (response.status !== 204) {
        throw new Error(`repository_dispatch to ${repository} failed: ${response.status} ${await response.text()}`);
      }
      return { status: "dispatched", buildId: payload.dispatch_id };
    },
  };
}
