/**
 * The Rebuild's buildspec (CodeBuild 0.2), inline in the template so the deployed project
 * and this file never drift and the tests can read it. Every command in a phase runs in
 * one bash shell, so variables carry from line to line; the first failing command fails
 * the build and skips the rest of the phase, so nothing deploys after a failed build.
 *
 * Environment, set by `RebuildStack` on the project:
 * - `CONTENTFUL_SPACE_ID`, `CONTENTFUL_DELIVERY_TOKEN`: from Secrets Manager at build start.
 * - `SITE_DIR`, `SITE_BUCKET`, `DISTRIBUTION_ID`, `METRIC_NAMESPACE`.
 * - `PUBLISHED_AT`: epoch seconds, set per build by the Publish Webhook; absent on a
 *   build started by hand, which then reports no publish→live figure.
 */
export const REBUILD_BUILDSPEC = {
  version: "0.2",
  env: { shell: "bash" },
  phases: {
    install: {
      "runtime-versions": { nodejs: 22 },
      commands: ["npm ci"],
    },
    build: {
      commands: [
        // Fetches every published Page from Contentful and exports the site to $SITE_DIR.
        "npm run build",
        // Hashed assets first and never deleted: new HTML never points at a chunk that
        // isn't uploaded yet, and a tab on the old HTML keeps its chunks.
        'aws s3 sync "$SITE_DIR/_next/static" "s3://$SITE_BUCKET/_next/static"',
        // Then the Pages. --delete drops unpublished Pages; the exclude keeps old chunks.
        'aws s3 sync "$SITE_DIR" "s3://$SITE_BUCKET" --delete --exclude "_next/static/*"',
        'INVALIDATION_ID=$(aws cloudfront create-invalidation --distribution-id "$DISTRIBUTION_ID" --paths "/*" --query Invalidation.Id --output text)',
        // "Live" means every edge serves the new HTML, so wait for the invalidation.
        'aws cloudfront wait invalidation-completed --distribution-id "$DISTRIBUTION_ID" --id "$INVALIDATION_ID"',
        [
          'if [ -n "${PUBLISHED_AT:-}" ]; then',
          "  PUBLISH_TO_LIVE_SECONDS=$(( $(date +%s) - PUBLISHED_AT ))",
          '  echo "PUBLISH_TO_LIVE_SECONDS=$PUBLISH_TO_LIVE_SECONDS"',
          '  aws cloudwatch put-metric-data --namespace "$METRIC_NAMESPACE" --metric-name PublishToLiveSeconds --unit Seconds --value "$PUBLISH_TO_LIVE_SECONDS"',
          "fi",
        ].join("\n"),
      ],
    },
  },
};
