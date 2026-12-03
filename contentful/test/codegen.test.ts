import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { generateTypes } from "../src/codegen.js";
import type { Model } from "../src/model.js";
import { loadMigrations, recordModel } from "../src/record.js";

const { model } = recordModel(await loadMigrations());

describe("generated/types.ts", () => {
  it("matches a fresh generation from the migrations", async () => {
    const committed = await readFile(new URL("../generated/types.ts", import.meta.url), "utf8");
    expect(committed, "generated/types.ts is stale: run `npm run codegen`").toBe(generateTypes(model));
  });

  it("changes when a field is renamed, so a stale file fails the check above", () => {
    const renamed: Model = structuredClone(model);
    const page = renamed.contentTypes.find((ct) => ct.sys.id === "page")!;
    page.fields.find((f) => f.id === "title")!.id = "heading";
    const out = generateTypes(renamed);
    expect(out).not.toBe(generateTypes(model));
    expect(out).toMatch(/interface PageFields \{\n  heading: string;/);
  });

  it("turns choice lists into literal unions and leaves omitted fields out", () => {
    const out = generateTypes(model);
    expect(out).toContain('layout: EntryFieldTypes.Symbol<"centered" | "split">;');
    expect(out).toContain("columns: 2 | 3 | 4;");
    expect(out).not.toContain("internalName");
  });
});
