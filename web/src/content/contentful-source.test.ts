import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startMockCda, type MockCda } from "../../test/mock-cda";
import { contentfulConfigFromEnv, createContentfulSource } from "./contentful-source";
import { runContentSourceContract } from "./contract.testkit";
import { fixtureSpace } from "./fixtures/space";
import type { CdaEntry } from "./cda";

let mock: MockCda;
let broken: MockCda;

// A space where an editor renamed sectionHero's `heading` to `title` without a code change.
const renamed: CdaEntry[] = fixtureSpace.entries.map((e) => {
  if (e.sys.contentType.sys.id !== "sectionHero") return e;
  const { heading, ...rest } = e.fields;
  return { ...e, fields: heading ? { ...rest, title: heading } : rest };
});

beforeAll(async () => {
  mock = await startMockCda();
  broken = await startMockCda({ space: { ...fixtureSpace, entries: renamed } });
});
afterAll(async () => {
  await mock.close();
  await broken.close();
});

const sourceOn = (target: () => MockCda) =>
  createContentfulSource(contentfulConfigFromEnv({ CONTENTFUL_SPACE_ID: "mock", CONTENTFUL_DELIVERY_TOKEN: "token", CONTENTFUL_HOST: target().url }));

runContentSourceContract("Contentful Source on the mock Delivery API", () => {
  // The contract builds its source at collection time, before the mock listens: resolve lazily.
  let source: ReturnType<typeof sourceOn> | undefined;
  const lazy = () => (source ??= sourceOn(() => mock));
  return {
    listPageSlugs: () => lazy().listPageSlugs(),
    getPage: (slug, locale) => lazy().getPage(slug, locale),
    listCaseStudies: (locale) => lazy().listCaseStudies(locale),
    getCaseStudy: (slug, locale) => lazy().getCaseStudy(slug, locale),
  };
});

describe("Contentful Source", () => {
  it("returns the same content as the Fixture Source for every route", async () => {
    const { createFixtureSource } = await import("./fixture-source");
    const fixture = createFixtureSource(fixtureSpace);
    const contentful = sourceOn(() => mock);
    for (const locale of ["en", "es"] as const) {
      for (const slug of await fixture.listPageSlugs()) expect(await contentful.getPage(slug, locale)).toEqual(await fixture.getPage(slug, locale));
      expect(await contentful.listCaseStudies(locale)).toEqual(await fixture.listCaseStudies(locale));
    }
  });

  it("fetches each content type once per build, whatever the number of routes", async () => {
    mock.reset();
    const source = sourceOn(() => mock);
    for (const locale of ["en", "es"] as const) {
      for (const slug of await source.listPageSlugs()) await source.getPage(slug, locale);
      for (const { slug } of await source.listCaseStudies(locale)) await source.getCaseStudy(slug, locale);
    }
    expect(mock.stats.requests).toBe(2);
  });

  it("names the entry and field when a field the code reads is missing", async () => {
    await expect(sourceOn(() => broken).getPage("lab", "en")).rejects.toThrow('(sectionHero): field "heading" is required');
  });

  it("reads drafts from the Preview API in a Preview build", () => {
    const config = contentfulConfigFromEnv({ CONTENTFUL_SPACE_ID: "s", CONTENTFUL_DELIVERY_TOKEN: "d", CONTENTFUL_PREVIEW_TOKEN: "p", NEXT_PUBLIC_PREVIEW: "1" });
    expect(config).toMatchObject({ host: "preview.contentful.com", accessToken: "p", insecure: false });
    expect(contentfulConfigFromEnv({ CONTENTFUL_SPACE_ID: "s", CONTENTFUL_DELIVERY_TOKEN: "d" })).toMatchObject({ host: "cdn.contentful.com", accessToken: "d" });
    expect(() => contentfulConfigFromEnv({ CONTENTFUL_SPACE_ID: "s", CONTENTFUL_DELIVERY_TOKEN: "d", NEXT_PUBLIC_PREVIEW: "1" })).toThrow("CONTENTFUL_PREVIEW_TOKEN");
  });
});
