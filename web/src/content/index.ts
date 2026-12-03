// The Content Source boundary. Everything outside web/src/content reads content through
// getContentSource() and the domain types; nothing else imports a Contentful client.
import { contentfulConfigFromEnv, createContentfulSource } from "./contentful-source";
import { createFixtureSource } from "./fixture-source";
import { fixtureSpace } from "./fixtures/space";
import type { ContentSource } from "./types";

export * from "./types";

let source: ContentSource | undefined;

export function getContentSource(): ContentSource {
  source ??=
    process.env.CONTENTFUL_SPACE_ID && process.env.CONTENTFUL_DELIVERY_TOKEN
      ? createContentfulSource(contentfulConfigFromEnv(process.env))
      : createFixtureSource(fixtureSpace);
  return source;
}
