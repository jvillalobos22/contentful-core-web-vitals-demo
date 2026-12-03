import type { MigrationFunction } from "contentful-migration";
import { describe, expect, it } from "vitest";
import { planMigrations, type LiveContentType } from "../src/migrate-plan.js";
import { loadMigrations, recordModel, type MigrationModule } from "../src/record.js";

const migrations = await loadMigrations();
const { model } = recordModel(migrations);
const liveAfter = (ids: string[]): LiveContentType[] => model.contentTypes.filter((ct) => ids.includes(ct.sys.id));
const actions = (live: LiveContentType[], list: Array<Pick<MigrationModule, "id" | "run">> = migrations) => planMigrations(list, live).map((s) => `${s.id}: ${s.action}`);

describe("planMigrations", () => {
  it("runs every migration on an empty environment", () => {
    expect(actions([])).toEqual(migrations.map((m) => `${m.id}: run`));
  });

  it("skips every migration once the model is in place", () => {
    expect(planMigrations(migrations, model.contentTypes).every((s) => s.action === "skip")).toBe(true);
  });

  it("runs only what a half-seeded environment is missing", () => {
    const first = recordModel(migrations.slice(0, 1)).model.contentTypes.map((ct) => ct.sys.id);
    const plan = actions(liveAfter(first));
    expect(plan[0]).toMatch(/: skip$/);
    expect(plan.slice(1).every((line) => line.endsWith(": run"))).toBe(true);
  });

  it("blocks a migration whose content types exist only in part", () => {
    const plan = planMigrations(migrations, liveAfter(["cta"]));
    expect(plan[0]).toMatchObject({ action: "blocked", reason: expect.stringContaining("cta") });
  });

  it("runs an edit-only migration until the space matches it, then skips it", () => {
    const addField: MigrationFunction = (m) => {
      m.editContentType("metric").createField("unit", { name: "Unit", type: "Symbol" });
    };
    const list = [...migrations, { id: "0099-metric-unit", run: addField }];
    expect(actions(model.contentTypes, list).at(-1)).toBe("0099-metric-unit: run");
    const after = recordModel(list).model.contentTypes;
    expect(actions(after, list).at(-1)).toBe("0099-metric-unit: skip");
  });
});
