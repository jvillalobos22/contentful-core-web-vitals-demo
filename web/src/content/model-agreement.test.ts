// The site's closed lists must equal the Recorded Model's, or a value an editor can pick
// falls back silently (an icon) or never renders (a Section type).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FEATURE_ICONS, SECTION_TYPES } from "./types";

type Field = { id: string; validations?: Array<{ in?: unknown[] }>; items?: { validations?: Array<{ linkContentType?: string[] }> } };
const model = JSON.parse(readFileSync(new URL("../../../contentful/model.json", import.meta.url), "utf8")) as {
  contentTypes: Array<{ sys: { id: string }; fields: Field[] }>;
};
const field = (type: string, id: string) => model.contentTypes.find((ct) => ct.sys.id === type)!.fields.find((f) => f.id === id)!;

describe("the site agrees with contentful/model.json", () => {
  it("renders every featureItem icon the model allows, and no other", () => {
    const allowed = field("featureItem", "icon").validations!.flatMap((v) => v.in ?? []);
    expect([...FEATURE_ICONS].sort()).toEqual([...allowed].sort());
  });

  it("has a Section type for every content type a Page's sections accept", () => {
    const allowed = field("page", "sections").items!.validations!.flatMap((v) => v.linkContentType ?? []);
    expect([...SECTION_TYPES].sort()).toEqual([...allowed].sort());
  });
});
