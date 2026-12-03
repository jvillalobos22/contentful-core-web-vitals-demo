// The Content Source boundary. Everything outside web/src/content reads content through
// getContentSource() and the domain types; nothing else imports a Contentful client.
import { createFixtureSource } from "./fixture-source";
import { fixtureSpace } from "./fixtures/space";
import type { ContentSource } from "./types";

export * from "./types";

let source: ContentSource | undefined;

export function getContentSource(): ContentSource {
  source ??= process.env.CONTENTFUL_SPACE_ID && process.env.CONTENTFUL_DELIVERY_TOKEN ? createContentfulSource() : createFixtureSource(fixtureSpace);
  return source;
}

// STUB: the Contentful Source. Two variations (GraphQL, and REST through contentful.js) will
// implement ContentSource here; each must pass src/content/contract.ts against a space seeded
// from src/content/fixtures/space.ts.
function createContentfulSource(): ContentSource {
  throw new Error("Contentful Source not built yet");
}
