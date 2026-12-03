import { describe, expect, it } from "vitest";
import { entry, entryLink, shared, t } from "./cda";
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

  // The Recorded Model lets a Page hold only the seven Section types, so the Fixture Space
  // (which must seed) has no Unknown Section. This copy of it adds one.
  it("maps a Section type this build has no block for to an Unknown Section, in place", async () => {
    const testimonial = entry("landing-testimonial", "sectionTestimonial", { quote: t("Not built yet.") });
    const entries = fixtureSpace.entries.map((e) =>
      e.sys.id === "page-landing"
        ? { ...e, fields: { ...e.fields, sections: shared([entryLink(testimonial.sys.id), ...(e.fields.sections!["en-US"] as unknown[])]) } }
        : e,
    );
    const page = await createFixtureSource({ assets: fixtureSpace.assets, entries: [...entries, testimonial] }).getPage("lab", "en");
    expect(page!.sections[0]).toEqual({ type: "unknown", id: "landing-testimonial", contentType: "sectionTestimonial" });
    expect(page!.sections[1]!.type).toBe("sectionHero");
  });

  it("stores fixtures as plain data a seed script can push", () => {
    expect(JSON.parse(JSON.stringify(fixtureSpace))).toEqual(fixtureSpace);
  });
});
