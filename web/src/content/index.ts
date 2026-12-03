// The Content Source boundary. Everything outside web/src/content reads content through
// getContentSource() and the domain types; nothing else imports a Contentful client.
import { contentfulConfigFromEnv, createContentfulSource } from "./contentful-source";
import { createFixtureSource } from "./fixture-source";
import { fixtureSpace } from "./fixtures/space";
import type { ContentSource } from "./types";

export * from "./types";

let source: ContentSource | undefined;

/**
 * The Contentful Source when a space is set (its token is the delivery token, or the preview
 * token in a Preview build, and a missing one fails the build); the Fixture Source otherwise.
 */
export function getContentSource(): ContentSource {
  source ??= process.env.CONTENTFUL_SPACE_ID ? createContentfulSource(contentfulConfigFromEnv(process.env)) : createFixtureSource(fixtureSpace);
  return source;
}
