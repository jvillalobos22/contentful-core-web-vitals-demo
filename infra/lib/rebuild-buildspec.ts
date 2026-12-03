/**
 * The Rebuild pipeline's two buildspecs (CodeBuild 0.2), inline in the template so the
 * deployed projects and this file never drift and the tests can read them. Every command in
 * a phase runs in one bash shell; the first failing command fails the action, and a failed
 * Build stops the execution before Deploy, so nothing deploys after a failed build.
 */

/** The static export, relative to the repo root. */
export const SITE_DIR = "web/dist";

/**
 * Build: the only project that holds Contentful tokens, and it can't write the site.
 * Environment: `CONTENTFUL_SPACE_ID`, `CONTENTFUL_DELIVERY_TOKEN` from Secrets Manager.
 * Output: the static export as the pipeline artifact the Deploy stage reads.
 */
export const BUILD_BUILDSPEC = {
  version: "0.2",
  env: { shell: "bash" },
  phases: {
    install: {
      "runtime-versions": { nodejs: 22 },
      commands: ["npm ci"],
    },
    build: {
      // Fetches every published Page from Contentful and exports the site to SITE_DIR.
      commands: ["npm run build"],
    },
  },
  artifacts: { "base-directory": SITE_DIR, files: ["**/*"] },
};

/**
 * Deploy: runs in the unpacked static export, holds no tokens, and is the only project
 * that writes the site bucket.
 * Environment: `SITE_BUCKET`, `DISTRIBUTION_ID`, `METRIC_NAMESPACE`, and `PUBLISHED_AT`
 * (epoch seconds from the Publish Webhook, `0` for a code push or a manual run, which then
 * reports no publish→live figure).
 */
export const DEPLOY_BUILDSPEC = {
  version: "0.2",
  env: { shell: "bash" },
  phases: {
    build: {
      commands: [
        // Hashed assets first and never deleted: new HTML never points at a chunk that
        // isn't uploaded yet, and a tab on the old HTML keeps its chunks.
        'aws s3 sync _next/static "s3://$SITE_BUCKET/_next/static"',
        // Then the Pages. --delete drops unpublished Pages; the exclude keeps old chunks.
        'aws s3 sync . "s3://$SITE_BUCKET" --delete --exclude "_next/static/*"',
        'INVALIDATION_ID=$(aws cloudfront create-invalidation --distribution-id "$DISTRIBUTION_ID" --paths "/*" --query Invalidation.Id --output text)',
        // "Live" means every edge serves the new HTML, so wait for the invalidation.
        'aws cloudfront wait invalidation-completed --distribution-id "$DISTRIBUTION_ID" --id "$INVALIDATION_ID"',
        [
          'if [ "${PUBLISHED_AT:-0}" -gt 0 ]; then',
          "  PUBLISH_TO_LIVE_SECONDS=$(( $(date +%s) - PUBLISHED_AT ))",
          '  echo "PUBLISH_TO_LIVE_SECONDS=$PUBLISH_TO_LIVE_SECONDS"',
          '  aws cloudwatch put-metric-data --namespace "$METRIC_NAMESPACE" --metric-name PublishToLiveSeconds --unit Seconds --value "$PUBLISH_TO_LIVE_SECONDS"',
          "fi",
        ].join("\n"),
      ],
    },
  },
};
