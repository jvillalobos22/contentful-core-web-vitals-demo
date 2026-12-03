import { describe, expect, it } from "vitest";
import { entry, shared, t } from "./cda";
import { runContentSourceContract } from "./contract.testkit";
import { createFixtureSource } from "./fixture-source";
import { fixtureSpace } from "./fixtures/space";

runContentSourceContract("Fixture Source", () => createFixtureSource(fixtureSpace));

describe("Fixture Source boundary", () => {
  it("names the entry and field when a required field is missing", async () => {
    const source = createFixtureSource({
      assets: [],
      entries: [entry("page-broken", "page", { slug: shared("broken"), title: t("Broken") })],
    });
    await expect(source.getPage("broken", "en")).rejects.toThrow('page-broken (page): field "seo" is required');
  });

  it("stores fixtures as plain data a seed script can push", () => {
    expect(JSON.parse(JSON.stringify(fixtureSpace))).toEqual(fixtureSpace);
  });
});
