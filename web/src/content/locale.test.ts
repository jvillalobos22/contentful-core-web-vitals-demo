import { describe, expect, it } from "vitest";
import { caseStudyListCards, localized } from "./locale";
import type { CaseStudyCard } from "./types";

describe("localized", () => {
  it("returns the Spanish value when present", () => {
    expect(localized({ "en-US": "Hello", es: "Hola" }, "es")).toBe("Hola");
  });

  it("falls back to English when Spanish is missing or empty", () => {
    expect(localized({ "en-US": "Hello" }, "es")).toBe("Hello");
    expect(localized({ "en-US": "Hello", es: "" }, "es")).toBe("Hello");
  });

  it("returns undefined for a field that is not set", () => {
    expect(localized(undefined, "en")).toBeUndefined();
  });
});

describe("caseStudyListCards", () => {
  const card = (slug: string, publishedDate: string) => ({ slug, publishedDate }) as CaseStudyCard;
  const all = [card("old", "2020-01-01"), card("new", "2025-01-01"), card("mid", "2022-06-01")];

  it("takes the latest N by publishedDate when nothing is picked", () => {
    expect(caseStudyListCards([], all, 2).map((c) => c.slug)).toEqual(["new", "mid"]);
  });

  it("keeps the editor's picks in their order", () => {
    expect(caseStudyListCards([all[0]!, all[2]!], all, 1).map((c) => c.slug)).toEqual(["old", "mid"]);
  });
});
