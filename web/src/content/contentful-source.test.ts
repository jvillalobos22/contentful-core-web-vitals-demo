import { buildSchema, parse, validate } from "graphql";
import { afterAll, describe, expect, it } from "vitest";
import model from "@lab/contentful/model.json";
import { COMPLEXITY_LIMIT, createMockContentful, startMockContentful } from "../../test/contentful-graphql/server";
import { spaceSchema, type ModelContentType } from "../../test/contentful-graphql/schema";
import { entry, shared, t } from "./cda";
import { contentfulConfigFromEnv, createContentfulSource, QUERIES, type ContentfulConfig } from "./contentful-source";
import { runContentSourceContract } from "./contract.testkit";
import { createFixtureSource } from "./fixture-source";
import { fixtureSpace } from "./fixtures/space";
import { LOCALES } from "./types";

const tokens = { deliveryToken: "delivery-token", previewToken: "preview-token" };
const mock = await startMockContentful(fixtureSpace, tokens);
afterAll(() => mock.close());

const config = (overrides: Partial<ContentfulConfig> = {}): ContentfulConfig => ({
  spaceId: "space",
  environment: "master",
  accessToken: tokens.deliveryToken,
  preview: false,
  endpoint: mock.endpoint,
  ...overrides,
});

runContentSourceContract("Contentful Source (GraphQL)", () => createContentfulSource(config()));

describe("Contentful Source (GraphQL) queries", () => {
  const schema = createMockContentful(fixtureSpace).schema;

  it.each(Object.entries(QUERIES))("%s is valid against the Recorded Model's schema", (_name, query) => {
    expect(validate(schema, parse(query)).map((e) => e.message)).toEqual([]);
  });

  it.each(Object.entries(QUERIES))("%s stays under the complexity limit", (_name, query) => {
    expect(createMockContentful(fixtureSpace).cost(query)).toBeLessThanOrEqual(COMPLEXITY_LIMIT);
  });

  it("fails validation, naming the field, when a Migration renames a field the source reads", () => {
    const renamed = structuredClone(model) as { contentTypes: ModelContentType[] };
    renamed.contentTypes.find((ct) => ct.sys.id === "sectionHero")!.fields.find((f) => f.id === "subheading")!.id = "tagline";
    const errors = validate(buildSchema(spaceSchema(renamed, fixtureSpace).sdl), parse(QUERIES.Page)).map((e) => e.message);
    expect(errors).toEqual([expect.stringContaining('Cannot query field "subheading" on type "SectionHero".')]);
  });
});

describe("Contentful Source (GraphQL) at the boundary", () => {
  it("reads the Preview API with the preview token, and refuses the delivery token for it", async () => {
    expect(await createContentfulSource(config({ preview: true, accessToken: tokens.previewToken })).getPage("lab", "en")).not.toBeNull();
    await expect(createContentfulSource(config({ preview: true })).getPage("lab", "en")).rejects.toThrow("ACCESS_TOKEN_INVALID");
  });

  it("names the entry and field when a required field is missing", async () => {
    const broken = await startMockContentful(
      { assets: [], entries: [entry("page-broken", "page", { slug: shared("broken"), title: t("Broken") })] },
      tokens,
    );
    try {
      await expect(createContentfulSource(config({ endpoint: broken.endpoint })).getPage("broken", "en")).rejects.toThrow(
        'Contentful entry page-broken (page): field "seo" is required',
      );
    } finally {
      await broken.close();
    }
  });

  it("returns exactly what the Fixture Source returns for the space it serves", async () => {
    const graphqlSource = createContentfulSource(config());
    const fixtureSource = createFixtureSource(fixtureSpace);
    expect(await graphqlSource.listPageSlugs()).toEqual(await fixtureSource.listPageSlugs());
    for (const locale of LOCALES) {
      for (const slug of await fixtureSource.listPageSlugs()) {
        expect(await graphqlSource.getPage(slug, locale), `${slug} in ${locale}`).toEqual(await fixtureSource.getPage(slug, locale));
      }
      expect(await graphqlSource.listCaseStudies(locale)).toEqual(await fixtureSource.listCaseStudies(locale));
    }
  });

  it("sends one request for repeated reads of the same Page", async () => {
    const source = createContentfulSource(config());
    const before = mock.stats.requests;
    await Promise.all([source.getPage("lab", "es"), source.getPage("lab", "es")]);
    expect(mock.stats.requests - before).toBe(1);
  });

  it("asks for the preview token in a preview build", () => {
    expect(() => contentfulConfigFromEnv({ CONTENTFUL_SPACE_ID: "s", CONTENTFUL_DELIVERY_TOKEN: "d", NEXT_PUBLIC_PREVIEW: "1" } as unknown as NodeJS.ProcessEnv)).toThrow(
      "CONTENTFUL_PREVIEW_TOKEN",
    );
  });
});
