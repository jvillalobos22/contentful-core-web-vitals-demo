import type { JsonValue, ModelContentType } from "./model.js";
import { recordModel, type MigrationModule } from "./record.js";

// The parts of a CMA content type the plan reads. ContentTypeProps from contentful-management
// fits it.
export interface LiveContentType {
  sys: { id: string };
  fields: Array<{
    id: string;
    type: string;
    linkType?: string;
    items?: { type: string; linkType?: string; validations?: unknown[] };
    required?: boolean;
    localized?: boolean;
    omitted?: boolean;
    validations?: unknown[];
  }>;
}

export interface PlanStep {
  id: string;
  action: "run" | "skip" | "blocked";
  reason?: string;
}

// No migration log is kept in the space: whether a migration has been applied is read from
// the content types themselves.
// - A migration that creates types is applied when all of them exist, unapplied when none
//   do, and blocked when only some do (a half-run or hand-made type; a person decides).
// - A migration that only edits or deletes is applied when every type it touches already
//   matches the model recorded up to and including it (field ids, order, types, flags and
//   validations); otherwise it runs. contentful-migration validates a plan before writing,
//   so a rerun that does not fit the space fails before any change.
export function planMigrations(migrations: Array<Pick<MigrationModule, "id" | "run">>, live: LiveContentType[]): PlanStep[] {
  const liveById = new Map(live.map((ct) => [ct.sys.id, ct]));
  const { effects } = recordModel(migrations);

  return effects.map((effect, index): PlanStep => {
    if (effect.creates.length > 0) {
      const existing = effect.creates.filter((id) => liveById.has(id));
      if (existing.length === effect.creates.length) return { id: effect.id, action: "skip", reason: "its content types exist" };
      if (existing.length === 0) return { id: effect.id, action: "run" };
      return { id: effect.id, action: "blocked", reason: `only some of its content types exist: ${existing.join(", ")}` };
    }
    const after = new Map(recordModel(migrations.slice(0, index + 1)).model.contentTypes.map((ct) => [ct.sys.id, ct]));
    const touched = [...effect.edits, ...effect.deletes];
    const pending = touched.filter((id) => !sameShape(after.get(id), liveById.get(id)));
    return pending.length === 0
      ? { id: effect.id, action: "skip", reason: "the space already matches it" }
      : { id: effect.id, action: "run", reason: `differs: ${pending.join(", ")}` };
  });
}

function canonical(value: unknown): JsonValue {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    const entries = Object.entries(value)
      .filter(([, v]) => v !== null && v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));
    return Object.fromEntries(entries.map(([k, v]) => [k, canonical(v)]));
  }
  return value as JsonValue;
}

function fieldShape(f: LiveContentType["fields"][number]) {
  return canonical({
    id: f.id,
    type: f.type,
    linkType: f.linkType,
    items: f.items ? { type: f.items.type, linkType: f.items.linkType, validations: f.items.validations ?? [] } : undefined,
    required: f.required ?? false,
    localized: f.localized ?? false,
    omitted: f.omitted ?? false,
    validations: f.validations ?? [],
  });
}

function sameShape(expected: ModelContentType | undefined, actual: LiveContentType | undefined): boolean {
  if (!expected || !actual) return !expected && !actual;
  return JSON.stringify(expected.fields.map(fieldShape)) === JSON.stringify(actual.fields.map(fieldShape));
}
