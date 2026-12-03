import { readdir } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import type Migration from "contentful-migration";
import type { MigrationFunction } from "contentful-migration";
import type { EditorInterface, FieldItems, JsonValue, Model, ModelContentType, ModelField } from "./model.js";

export const MIGRATIONS_DIR = fileURLToPath(new URL("../migrations/", import.meta.url));
const MIGRATION_FILE = /^\d{4}-[a-z0-9-]+\.ts$/;

export interface MigrationModule {
  id: string;
  file: string;
  run: MigrationFunction;
}

export interface MigrationEffect {
  id: string;
  creates: string[];
  edits: string[];
  deletes: string[];
}

// Every file in migrations/ named NNNN-name.ts, in numeric order.
export async function loadMigrations(dir = MIGRATIONS_DIR): Promise<MigrationModule[]> {
  const files = (await readdir(dir)).filter((f) => MIGRATION_FILE.test(f)).sort();
  const modules: MigrationModule[] = [];
  for (const file of files) {
    const full = path.join(dir, file);
    const mod = (await import(pathToFileURL(full).href)) as { default?: unknown };
    if (typeof mod.default !== "function") throw new Error(`${file} must export a migration function as default`);
    modules.push({ id: file.replace(/\.ts$/, ""), file: full, run: mod.default as MigrationFunction });
  }
  return modules;
}

function unsupported(target: string, prop: PropertyKey): never {
  throw new Error(`The model recorder does not support ${target}.${String(prop)}(); add it to src/record.ts`);
}

// Throws on any method the recorder does not implement, so a migration using a new part of
// the contentful-migration API fails loudly instead of silently missing from model.json.
function strict<T extends object>(name: string, impl: T): T {
  return new Proxy(impl, {
    get(target, prop, receiver) {
      if (prop in target || typeof prop === "symbol") return Reflect.get(target, prop, receiver);
      return () => unsupported(name, prop);
    },
  });
}

const FIELD_SETTERS = ["name", "type", "linkType", "items", "validations", "required", "localized", "disabled", "omitted"] as const;
type FieldSetter = (typeof FIELD_SETTERS)[number];

function newField(id: string): ModelField {
  return { id, name: id, type: "Symbol", required: false, localized: false, disabled: false, omitted: false, validations: [] };
}

function toJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function applyFieldOptions(field: ModelField, init: object | undefined) {
  if (!init) return;
  for (const [key, value] of Object.entries(init)) {
    if (!(FIELD_SETTERS as readonly string[]).includes(key)) unsupported("createField options", key);
    setField(field, key as FieldSetter, value);
  }
}

function setField(field: ModelField, key: FieldSetter, value: unknown) {
  if (key === "items") {
    const items = toJson(value) as Partial<FieldItems>;
    field.items = { type: items.type ?? "Symbol", ...(items.linkType ? { linkType: items.linkType } : {}), validations: items.validations ?? [] };
    return;
  }
  (field as unknown as Record<string, unknown>)[key] = toJson(value);
}

function fieldBuilder(field: ModelField) {
  const builder: Record<string, unknown> = { id: field.id };
  for (const key of FIELD_SETTERS) {
    builder[key] = (value: unknown) => {
      setField(field, key, value);
      return proxy;
    };
  }
  const proxy = strict(`field(${field.id})`, builder);
  return proxy;
}

// Runs migration functions against a stub of the contentful-migration builder and returns
// the model they describe, plus what each migration created, edited or deleted.
export function recordModel(migrations: Array<Pick<MigrationModule, "id" | "run">>): { model: Model; effects: MigrationEffect[] } {
  const types = new Map<string, ModelContentType>();
  const editors = new Map<string, EditorInterface>();
  const effects: MigrationEffect[] = [];

  for (const { id, run } of migrations) {
    const effect: MigrationEffect = { id, creates: [], edits: [], deletes: [] };
    effects.push(effect);

    const contentTypeBuilder = (ct: ModelContentType) => {
      const editor = editors.get(ct.sys.id)!;
      const builder = strict(`contentType(${ct.sys.id})`, {
        id: ct.sys.id,
        name(name: string) {
          ct.name = name;
          return builder;
        },
        description(description: string) {
          ct.description = description;
          return builder;
        },
        displayField(fieldId: string) {
          ct.displayField = fieldId;
          return builder;
        },
        createField(fieldId: string, init?: object) {
          if (ct.fields.some((f) => f.id === fieldId)) throw new Error(`${id}: field ${ct.sys.id}.${fieldId} already exists`);
          const field = newField(fieldId);
          applyFieldOptions(field, init);
          ct.fields.push(field);
          return fieldBuilder(field);
        },
        editField(fieldId: string, init?: object) {
          const field = ct.fields.find((f) => f.id === fieldId);
          if (!field) throw new Error(`${id}: field ${ct.sys.id}.${fieldId} does not exist`);
          applyFieldOptions(field, init);
          return fieldBuilder(field);
        },
        deleteField(fieldId: string) {
          ct.fields = ct.fields.filter((f) => f.id !== fieldId);
          editor.controls = editor.controls.filter((c) => c.fieldId !== fieldId);
        },
        changeFieldControl(fieldId: string, widgetNamespace: string, widgetId: string, settings?: { [key: string]: JsonValue }) {
          if (!ct.fields.some((f) => f.id === fieldId)) throw new Error(`${id}: control for unknown field ${ct.sys.id}.${fieldId}`);
          editor.controls = editor.controls.filter((c) => c.fieldId !== fieldId);
          editor.controls.push({ fieldId, widgetNamespace, widgetId, ...(settings ? { settings: toJson(settings) } : {}) });
        },
      });
      return builder;
    };

    const migration = strict("migration", {
      createContentType(ctId: string, init?: { name?: string; description?: string; displayField?: string }) {
        if (types.has(ctId)) throw new Error(`${id}: content type ${ctId} already exists`);
        const ct: ModelContentType = {
          sys: { id: ctId, type: "ContentType" },
          name: init?.name ?? ctId,
          description: init?.description ?? "",
          displayField: init?.displayField ?? "",
          fields: [],
        };
        types.set(ctId, ct);
        editors.set(ctId, { sys: { contentType: { sys: { id: ctId } } }, controls: [] });
        effect.creates.push(ctId);
        return contentTypeBuilder(ct);
      },
      editContentType(ctId: string, init?: { name?: string; description?: string; displayField?: string }) {
        const ct = types.get(ctId);
        if (!ct) throw new Error(`${id}: content type ${ctId} does not exist`);
        Object.assign(ct, init ?? {});
        if (!effect.creates.includes(ctId) && !effect.edits.includes(ctId)) effect.edits.push(ctId);
        return contentTypeBuilder(ct);
      },
      deleteContentType(ctId: string) {
        types.delete(ctId);
        editors.delete(ctId);
        effect.deletes.push(ctId);
      },
    });

    run(migration as unknown as Migration);
  }

  return {
    model: { contentTypes: [...types.values()], editorInterfaces: [...editors.values()] },
    effects,
  };
}

export function serializeModel(model: Model): string {
  return `${JSON.stringify(model, null, 2)}\n`;
}
