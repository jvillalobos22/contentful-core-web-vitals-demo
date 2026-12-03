import { DEFAULT_LOCALE, LOCALES, contentTypeById, inValues, linkContentTypes, type FieldType, type Model, type ModelField, type Validation } from "./model.js";

// Fixtures in the Content Delivery API's shape with every locale (`locale=*`): each item has
// sys.id, entries have sys.contentType.sys.id, and every field value is keyed by locale.
// Links are { sys: { type: "Link", linkType, id } }.

export type Localized<T = unknown> = { [locale: string]: T };

export interface FixtureLink {
  sys: { type: "Link"; linkType: "Entry" | "Asset"; id: string };
}

export interface FixtureEntry {
  sys: { id: string; type: "Entry"; contentType: { sys: { id: string } } };
  fields: { [fieldId: string]: Localized };
}

export interface AssetFile {
  url: string;
  fileName?: string;
  contentType: string;
  details?: { size?: number; image?: { width: number; height: number } };
}

export interface FixtureAsset {
  sys: { id: string; type: "Asset" };
  fields: { title?: Localized<string>; description?: Localized<string>; file: Localized<AssetFile> };
}

export interface Fixtures {
  entries: FixtureEntry[];
  assets: FixtureAsset[];
}

export interface Problem {
  where: string;
  message: string;
}

type Obj = { [key: string]: unknown };
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

function sysOf(v: unknown): Obj | undefined {
  return isObj(v) && isObj(v.sys) ? v.sys : undefined;
}

function isLink(v: unknown): v is FixtureLink {
  const sys = sysOf(v);
  return !!sys && sys.type === "Link" && (sys.linkType === "Entry" || sys.linkType === "Asset") && typeof sys.id === "string";
}

function isItem(v: unknown): v is Obj & { sys: Obj; fields: Obj } {
  const sys = sysOf(v);
  return !!sys && typeof sys.id === "string" && sys.type !== "Link" && isObj((v as Obj).fields);
}

// Accepts the shapes a fixture file is likely to have: a bare array of items, { entries, assets },
// or a CDA collection { items, includes: { Entry, Asset } }. Items nested inside fields
// (already-resolved links) are lifted out and replaced by links, so seeding never depends on
// how the file was written.
export function parseFixtures(...documents: unknown[]): { fixtures: Fixtures; problems: Problem[] } {
  const problems: Problem[] = [];
  const top: unknown[] = [];
  const collect = (v: unknown) => {
    if (Array.isArray(v)) top.push(...v);
    else if (isObj(v)) {
      for (const key of ["entries", "assets", "items"]) if (Array.isArray(v[key])) top.push(...(v[key] as unknown[]));
      if (isObj(v.includes)) for (const list of Object.values(v.includes)) if (Array.isArray(list)) top.push(...list);
      if (isItem(v)) top.push(v);
    }
  };
  documents.forEach(collect);

  const fixtures: Fixtures = { entries: [], assets: [] };
  const seen = new Map<string, unknown>();

  const lift = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(lift);
    if (isItem(value)) {
      add(value);
      const linkType = sysOf(value)?.contentType ? "Entry" : "Asset";
      return { sys: { type: "Link", linkType, id: value.sys.id } };
    }
    if (isObj(value) && !isLink(value)) {
      if (value.nodeType === undefined) return value;
      // Rich text: lift resolved targets in embedded nodes.
      const node: Obj = { ...value };
      if (isObj(node.data) && node.data.target !== undefined) node.data = { ...node.data, target: lift(node.data.target) };
      if (Array.isArray(node.content)) node.content = node.content.map(lift);
      return node;
    }
    return value;
  };

  function add(item: Obj & { sys: Obj; fields: Obj }) {
    const id = item.sys.id as string;
    if (seen.has(id)) {
      if (seen.get(id) !== item) problems.push({ where: id, message: "sys.id is used by more than one item" });
      return;
    }
    seen.set(id, item);
    const fields: { [k: string]: Localized } = {};
    for (const [fieldId, byLocale] of Object.entries(item.fields)) {
      if (!isObj(byLocale)) {
        problems.push({ where: `${id}.${fieldId}`, message: "field value must be an object keyed by locale, like { \"en-US\": ... }" });
        continue;
      }
      fields[fieldId] = Object.fromEntries(Object.entries(byLocale).map(([locale, v]) => [locale, lift(v)]));
    }
    const ctId = sysOf(item.sys.contentType)?.id;
    if (typeof ctId === "string") {
      fixtures.entries.push({ sys: { id, type: "Entry", contentType: { sys: { id: ctId } } }, fields });
    } else if (item.sys.type === "Asset" || "file" in fields) {
      fixtures.assets.push({ sys: { id, type: "Asset" }, fields: fields as FixtureAsset["fields"] });
    } else {
      problems.push({ where: id, message: "item is neither an entry (sys.contentType) nor an asset (fields.file)" });
    }
  }

  for (const item of top) {
    if (isItem(item)) add(item);
    else problems.push({ where: "fixtures", message: `skipped an item with no sys.id and fields: ${JSON.stringify(item).slice(0, 80)}` });
  }
  return { fixtures, problems };
}

const RICH_TEXT_BASE_NODES = new Set(["document", "paragraph", "text", "list-item"]);

// Checks fixtures against the model the way the Content Management API checks a publish:
// known content types and field ids, locales, required fields, field types, validations
// (in, regexp, size, range, unique, link targets and their content types, rich text nodes).
export function validateFixtures(model: Model, fixtures: Fixtures): Problem[] {
  const problems: Problem[] = [];
  const types = contentTypeById(model);
  const entries = new Map(fixtures.entries.map((e) => [e.sys.id, e]));
  const assets = new Map(fixtures.assets.map((a) => [a.sys.id, a]));
  const uniques = new Map<string, Map<unknown, string>>();
  const report = (where: string, message: string) => problems.push({ where, message });

  const checkLink = (where: string, value: unknown, linkType: string | undefined, validations: Validation[]) => {
    if (!isLink(value)) return report(where, "expected a link { sys: { type: \"Link\", linkType, id } }");
    if (value.sys.linkType !== linkType) return report(where, `expected a link to an ${linkType}, got ${value.sys.linkType}`);
    if (linkType === "Asset") {
      const asset = assets.get(value.sys.id);
      if (!asset) return report(where, `links to missing asset ${value.sys.id}`);
      const groups = validations.flatMap((v) => (Array.isArray(v.linkMimetypeGroup) ? v.linkMimetypeGroup : []));
      const mime = asset.fields.file?.[DEFAULT_LOCALE]?.contentType ?? "";
      if (groups.includes("image") && !mime.startsWith("image/")) report(where, `asset ${value.sys.id} must be an image, is ${mime || "untyped"}`);
      return;
    }
    const target = entries.get(value.sys.id);
    if (!target) return report(where, `links to missing entry ${value.sys.id}`);
    const allowed = linkContentTypes({ validations, items: undefined });
    const targetType = target.sys.contentType.sys.id;
    if (allowed && !allowed.includes(targetType)) report(where, `links to a ${targetType}; allowed: ${allowed.join(", ")}`);
  };

  const checkScalar = (where: string, value: unknown, type: FieldType, validations: Validation[]) => {
    switch (type) {
      case "Symbol":
      case "Text":
        if (typeof value !== "string") return report(where, `expected a string (${type})`);
        if (type === "Symbol" && value.length > 256) report(where, "Symbol is longer than 256 characters");
        break;
      case "Integer":
        if (!Number.isInteger(value)) return report(where, "expected an integer");
        break;
      case "Number":
        if (typeof value !== "number") return report(where, "expected a number");
        break;
      case "Boolean":
        if (typeof value !== "boolean") return report(where, "expected a boolean");
        break;
      case "Date":
        if (typeof value !== "string" || Number.isNaN(Date.parse(value))) return report(where, "expected an ISO 8601 date string");
        break;
      case "RichText":
        return checkRichText(where, value, validations);
      default:
        return;
    }
    const allowed = inValues(validations);
    if (allowed && !allowed.includes(value as string | number)) report(where, `${JSON.stringify(value)} is not one of ${allowed.join(", ")}`);
    for (const v of validations) {
      if (isObj(v.size) && typeof value === "string") {
        const { min, max } = v.size as { min?: number; max?: number };
        if ((min !== undefined && value.length < min) || (max !== undefined && value.length > max)) {
          report(where, `length ${value.length} is outside ${min ?? 0}..${max ?? "∞"}`);
        }
      }
      if (isObj(v.range) && typeof value === "number") {
        const { min, max } = v.range as { min?: number; max?: number };
        if ((min !== undefined && value < min) || (max !== undefined && value > max)) report(where, `${value} is outside ${min ?? "-∞"}..${max ?? "∞"}`);
      }
      if (isObj(v.regexp) && typeof value === "string") {
        const { pattern, flags } = v.regexp as { pattern: string; flags?: string | null };
        if (!new RegExp(pattern, flags ?? undefined).test(value)) report(where, `${JSON.stringify(value)} does not match ${pattern}`);
      }
    }
  };

  const checkRichText = (where: string, doc: unknown, validations: Validation[]) => {
    if (!isObj(doc) || doc.nodeType !== "document") return report(where, "expected a rich text document (nodeType \"document\")");
    const enabled = validations.find((v) => Array.isArray(v.enabledNodeTypes))?.enabledNodeTypes as string[] | undefined;
    const marks = validations.find((v) => Array.isArray(v.enabledMarks))?.enabledMarks as string[] | undefined;
    const nodeRules = (validations.find((v) => isObj(v.nodes))?.nodes ?? {}) as Record<string, Validation[]>;
    const walk = (node: unknown) => {
      if (!isObj(node)) return;
      const type = String(node.nodeType);
      if (enabled && !RICH_TEXT_BASE_NODES.has(type) && !enabled.includes(type)) report(where, `rich text node ${type} is not enabled`);
      if (type === "text" && marks && Array.isArray(node.marks)) {
        for (const m of node.marks) {
          const markType = isObj(m) ? String(m.type) : "";
          if (!marks.includes(markType)) report(where, `rich text mark ${markType} is not enabled`);
        }
      }
      const target = isObj(node.data) ? node.data.target : undefined;
      if (target !== undefined) {
        const linkType = type.includes("asset") ? "Asset" : "Entry";
        checkLink(`${where} (${type})`, target, linkType, nodeRules[type] ?? []);
      }
      if (Array.isArray(node.content)) node.content.forEach(walk);
    };
    walk(doc);
  };

  const checkValue = (where: string, value: unknown, field: ModelField) => {
    if (field.type === "Link") return checkLink(where, value, field.linkType, field.validations);
    if (field.type === "Array") {
      if (!Array.isArray(value)) return report(where, "expected an array");
      for (const v of field.validations) {
        if (isObj(v.size)) {
          const { min, max } = v.size as { min?: number; max?: number };
          if ((min !== undefined && value.length < min) || (max !== undefined && value.length > max)) {
            report(where, `has ${value.length} items, allowed ${min ?? 0}..${max ?? "∞"}`);
          }
        }
      }
      const items = field.items!;
      value.forEach((item, i) =>
        items.type === "Link" ? checkLink(`${where}[${i}]`, item, items.linkType, items.validations) : checkScalar(`${where}[${i}]`, item, items.type, items.validations),
      );
      return;
    }
    checkScalar(where, value, field.type, field.validations);
  };

  for (const entry of fixtures.entries) {
    const ctId = entry.sys.contentType.sys.id;
    const ct = types.get(ctId);
    const at = `${ctId} ${entry.sys.id}`;
    if (!ct) {
      report(at, `unknown content type ${ctId}`);
      continue;
    }
    for (const fieldId of Object.keys(entry.fields)) {
      if (!ct.fields.some((f) => f.id === fieldId)) report(`${at}.${fieldId}`, `${ctId} has no field ${fieldId}`);
    }
    for (const field of ct.fields) {
      const where = `${at}.${field.id}`;
      const byLocale = entry.fields[field.id] ?? {};
      for (const locale of Object.keys(byLocale)) {
        if (!(LOCALES as readonly string[]).includes(locale)) report(where, `unknown locale ${locale}; use ${LOCALES.join(" or ")}`);
        else if (!field.localized && locale !== DEFAULT_LOCALE) report(where, `${field.id} is not localized; give only ${DEFAULT_LOCALE}`);
      }
      const value = byLocale[DEFAULT_LOCALE];
      const empty = value === undefined || value === null || value === "" || (Array.isArray(value) && value.length === 0);
      if (field.required && empty) report(where, `required, missing for ${DEFAULT_LOCALE}`);
      for (const [locale, v] of Object.entries(byLocale)) {
        if (v !== undefined && v !== null) checkValue(locale === DEFAULT_LOCALE ? where : `${where} [${locale}]`, v, field);
      }
      if (!empty && field.validations.some((v) => v.unique === true)) {
        const key = `${ctId}.${field.id}`;
        const seen = uniques.get(key) ?? new Map<unknown, string>();
        uniques.set(key, seen);
        const other = seen.get(value);
        if (other) report(where, `${JSON.stringify(value)} is also used by ${other}; ${field.id} must be unique`);
        else seen.set(value, entry.sys.id);
      }
    }
  }

  for (const asset of fixtures.assets) {
    const where = `Asset ${asset.sys.id}`;
    const file = asset.fields.file?.[DEFAULT_LOCALE];
    if (!isObj(file)) {
      report(`${where}.file`, `required, missing for ${DEFAULT_LOCALE}`);
      continue;
    }
    for (const key of ["url", "contentType"] as const) {
      if (typeof file[key] !== "string" || file[key] === "") report(`${where}.file.${key}`, "required string");
    }
  }

  return problems;
}
