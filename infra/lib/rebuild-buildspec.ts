/**
 * The buildspec (CodeBuild 0.2) of the Rebuild and the Preview build, inline in the
 * template so the deployed projects and this file never drift and the tests can read it.
 * Every command in a phase runs in one bash shell, so variables carry from line to line;
 * the first failing command fails the build and skips the rest of the phase, so nothing
 * deploys after a failed build.
 *
 * Environment, set by `RebuildStack` on each project:
 * - Rebuild: `CONTENTFUL_SPACE_ID`, `CONTENTFUL_DELIVERY_TOKEN` from the delivery secret.
 *   Preview: `CONTENTFUL_SPACE_ID`, `CONTENTFUL_PREVIEW_TOKEN` from the preview secret,
 *   and `NEXT_PUBLIC_PREVIEW=1`. Secrets are read at build start.
 * - `SITE_DIR`, `SITE_BUCKET`, `DISTRIBUTION_ID`; `METRIC_NAMESPACE` on the Rebuild only.
 * - `PUBLISHED_AT`: epoch seconds, set per build by the Publish Webhook; absent on a
 *   build started by hand. Without it or `METRIC_NAMESPACE`, no publish→live figure.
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
          'if [ -n "${PUBLISHED_AT:-}" ] && [ -n "${METRIC_NAMESPACE:-}" ]; then',
          "  PUBLISH_TO_LIVE_SECONDS=$(( $(date +%s) - PUBLISHED_AT ))",
          '  echo "PUBLISH_TO_LIVE_SECONDS=$PUBLISH_TO_LIVE_SECONDS"',
          '  aws cloudwatch put-metric-data --namespace "$METRIC_NAMESPACE" --metric-name PublishToLiveSeconds --unit Seconds --value "$PUBLISH_TO_LIVE_SECONDS"',
          "fi",
        ].join("\n"),
      ],
    },
  },
};
