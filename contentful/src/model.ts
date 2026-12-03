// The content model as data: the shape of `model.json`. It follows the Content Management
// API's content type and editor interface JSON (the shape `contentful-export` writes), so
// `cf-content-types-generator model.json` reads it too.

export type FieldType =
  | "Symbol"
  | "Text"
  | "RichText"
  | "Integer"
  | "Number"
  | "Date"
  | "Boolean"
  | "Location"
  | "Object"
  | "Link"
  | "Array";

export type LinkType = "Entry" | "Asset";

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export type Validation = { [key: string]: JsonValue };

export interface FieldItems {
  type: FieldType;
  linkType?: LinkType;
  validations: Validation[];
}

export interface ModelField {
  id: string;
  name: string;
  type: FieldType;
  linkType?: LinkType;
  items?: FieldItems;
  required: boolean;
  localized: boolean;
  disabled: boolean;
  omitted: boolean;
  validations: Validation[];
}

export interface ModelContentType {
  sys: { id: string; type: "ContentType" };
  name: string;
  description: string;
  displayField: string;
  fields: ModelField[];
}

export interface EditorControl {
  fieldId: string;
  widgetNamespace: string;
  widgetId: string;
  settings?: { [key: string]: JsonValue };
}

export interface EditorInterface {
  sys: { contentType: { sys: { id: string } } };
  controls: EditorControl[];
}

export interface Model {
  contentTypes: ModelContentType[];
  editorInterfaces: EditorInterface[];
}

export const DEFAULT_LOCALE = "en-US";
export const LOCALES = [DEFAULT_LOCALE, "es"] as const;
export type LocaleCode = (typeof LOCALES)[number];

export function contentTypeById(model: Model): Map<string, ModelContentType> {
  return new Map(model.contentTypes.map((ct) => [ct.sys.id, ct]));
}

// The content type ids a link field (single or many) accepts, or undefined for "any".
export function linkContentTypes(field: Pick<ModelField, "validations" | "items">): string[] | undefined {
  const validations = field.items ? field.items.validations : field.validations;
  for (const v of validations) {
    const ids = v["linkContentType"];
    if (Array.isArray(ids)) return ids.map(String);
  }
  return undefined;
}

export function inValues(validations: Validation[]): Array<string | number> | undefined {
  for (const v of validations) {
    const values = v["in"];
    if (Array.isArray(values)) return values.filter((x): x is string | number => typeof x === "string" || typeof x === "number");
  }
  return undefined;
}
