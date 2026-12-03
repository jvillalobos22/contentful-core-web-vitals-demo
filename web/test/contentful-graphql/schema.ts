// The GraphQL schema the Contentful GraphQL Content API would generate for this space, built from
// the Recorded Model with Contentful's naming rules (docs: references/graphql/schema-generation):
// PascalCase type per content type, `<type>Collection` root fields, `<field>Collection` for link
// arrays, `<Type><Field>Item` unions, `<Type><Field>` rich text types with `json` and `links`.
// Dev-only: the mock server serves it, and a test validates the Contentful Source's queries against it.
import type { CdaSpace } from "../../src/content/cda";

interface ModelValidation {
  linkContentType?: string[];
  size?: { max?: number };
  enabledNodeTypes?: string[];
  nodes?: Record<string, ModelValidation[]>;
}
export interface ModelField {
  id: string;
  type: string;
  linkType?: string;
  omitted?: boolean;
  validations: ModelValidation[];
  items?: { type: string; linkType?: string; validations: ModelValidation[] };
}
export interface ModelContentType {
  sys: { id: string };
  fields: ModelField[];
}

export const typeName = (contentTypeId: string) => contentTypeId.replace(/[^A-Za-z0-9]/g, "").replace(/^./, (c) => c.toUpperCase());
export const contentTypeOf = (typename: string, ids: readonly string[]) => ids.find((id) => typeName(id) === typename);

const SCALARS: Record<string, string> = {
  Symbol: "String",
  Text: "String",
  Integer: "Int",
  Number: "Float",
  Boolean: "Boolean",
  Date: "DateTime",
  Object: "JSON",
  Location: "JSON",
};

/** The link node types Contentful counts in a rich text field's `links` complexity. */
const LINK_NODE_TYPES = ["embedded-asset-block", "embedded-entry-block", "embedded-entry-inline", "entry-hyperlink", "asset-hyperlink"];

/**
 * A rich text field's `links` complexity: the sum of the size caps of its enabled link node types,
 * or Contentful's default of 1000 when any enabled link node type is uncapped.
 */
function richTextLinkAllowance(field: ModelField): number {
  const enabled = field.validations.find((v) => v.enabledNodeTypes)?.enabledNodeTypes ?? LINK_NODE_TYPES;
  const nodes = field.validations.find((v) => v.nodes)?.nodes ?? {};
  let total = 0;
  for (const nodeType of LINK_NODE_TYPES.filter((n) => enabled.includes(n))) {
    const max = nodes[nodeType]?.find((v) => v.size?.max !== undefined)?.size?.max;
    if (max === undefined) return 1000;
    total += max;
  }
  return total;
}

export interface SpaceSchema {
  sdl: string;
  contentTypes: ModelContentType[];
  /** `links` complexity per rich text links type name, for the query cost estimate. */
  richTextAllowance: Record<string, number>;
}

/**
 * The schema for `model`, plus any content type the space holds that the model does not (an
 * editor's new Section type the build has no block for). Link fields accept every content type
 * the space actually links from them, as if the editor widened the validation too.
 */
export function spaceSchema(model: { contentTypes: ModelContentType[] }, space: CdaSpace): SpaceSchema {
  const known = new Set(model.contentTypes.map((ct) => ct.sys.id));
  const extra: ModelContentType[] = [];
  for (const entry of space.entries) {
    const id = entry.sys.contentType.sys.id;
    if (known.has(id)) continue;
    known.add(id);
    extra.push({ sys: { id }, fields: Object.keys(entry.fields).map((f) => ({ id: f, type: "Object", validations: [] })) });
  }
  const contentTypes = [...model.contentTypes, ...extra];
  const linkedTypes = observedLinks(space);

  const out: string[] = [
    "scalar JSON",
    "scalar DateTime",
    "type Sys { id: String! spaceId: String! environmentId: String! publishedAt: DateTime }",
    "interface Entry { sys: Sys! }",
    "type Asset { sys: Sys! title(locale: String): String description(locale: String): String contentType(locale: String): String fileName(locale: String): String url(locale: String): String size(locale: String): Int width(locale: String): Int height(locale: String): Int }",
    "type AssetCollection { total: Int! skip: Int! limit: Int! items: [Asset]! }",
    "input SysFilter { id: String id_in: [String] }",
  ];
  const query: string[] = ["asset(id: String!, preview: Boolean, locale: String): Asset", "assetCollection(skip: Int, limit: Int, preview: Boolean, locale: String): AssetCollection"];
  const richTextAllowance: Record<string, number> = {};

  for (const ct of contentTypes) {
    const T = typeName(ct.sys.id);
    const fields: string[] = ["sys: Sys!"];
    const filters: string[] = ["sys: SysFilter"];
    const orders: string[] = ["sys_id_ASC", "sys_id_DESC"];
    for (const field of ct.fields.filter((f) => !f.omitted)) {
      const F = typeName(field.id);
      const linkArgs = "(preview: Boolean, locale: String)";
      const targets = (validations: ModelValidation[]) => [
        ...new Set([...(validations.find((v) => v.linkContentType)?.linkContentType ?? []), ...(linkedTypes.get(`${ct.sys.id}.${field.id}`) ?? [])]),
      ];
      const entryType = (validations: ModelValidation[], unionName: string) => {
        const allowed = targets(validations);
        if (allowed.length === 0) return "Entry";
        if (allowed.length === 1) return typeName(allowed[0]!);
        out.push(`union ${unionName} = ${allowed.map(typeName).join(" | ")}`);
        return unionName;
      };
      if (field.type === "Link") {
        const type = field.linkType === "Asset" ? "Asset" : entryType(field.validations, `${T}${F}`);
        fields.push(`${field.id}${linkArgs}: ${type}`);
      } else if (field.type === "Array" && field.items?.type === "Link") {
        const collection = `${T}${F}Collection`;
        const item = field.items.linkType === "Asset" ? "Asset" : entryType(field.items.validations, `${T}${F}Item`);
        out.push(`type ${collection} { total: Int! skip: Int! limit: Int! items: [${item}]! }`);
        fields.push(`${field.id}Collection(skip: Int, limit: Int, preview: Boolean, locale: String): ${collection}`);
      } else if (field.type === "Array") {
        fields.push(`${field.id}(locale: String): [String]`);
      } else if (field.type === "RichText") {
        const R = `${T}${F}`;
        out.push(
          `type ${R} { json: JSON! links: ${R}Links! }`,
          `type ${R}Links { entries: ${R}Entries! assets: ${R}Assets! }`,
          `type ${R}Entries { inline: [Entry]! block: [Entry]! hyperlink: [Entry]! }`,
          `type ${R}Assets { block: [Asset]! hyperlink: [Asset]! }`,
        );
        richTextAllowance[`${R}Links`] = richTextLinkAllowance(field);
        fields.push(`${field.id}(locale: String): ${R}`);
      } else {
        const scalar = SCALARS[field.type] ?? "JSON";
        fields.push(`${field.id}(locale: String): ${scalar}`);
        if (scalar !== "JSON") {
          filters.push(`${field.id}: ${scalar}`, `${field.id}_in: [${scalar}]`);
          orders.push(`${field.id}_ASC`, `${field.id}_DESC`);
        }
      }
    }
    out.push(
      `type ${T} implements Entry { ${fields.join(" ")} }`,
      `type ${T}Collection { total: Int! skip: Int! limit: Int! items: [${T}]! }`,
      `input ${T}Filter { ${filters.join(" ")} }`,
      `enum ${T}Order { ${orders.join(" ")} }`,
    );
    const root = T.charAt(0).toLowerCase() + T.slice(1);
    query.push(
      `${root}(id: String!, preview: Boolean, locale: String): ${T}`,
      `${root}Collection(skip: Int, limit: Int, preview: Boolean, locale: String, where: ${T}Filter, order: [${T}Order]): ${T}Collection`,
    );
  }
  out.push(`type Query { ${query.join(" ")} }`);
  return { sdl: out.join("\n"), contentTypes, richTextAllowance };
}

/** `contentType.field` → the content types the space's entries actually link to from that field. */
function observedLinks(space: CdaSpace): Map<string, string[]> {
  const typeOf = new Map(space.entries.map((e) => [e.sys.id, e.sys.contentType.sys.id]));
  const links = new Map<string, string[]>();
  for (const entry of space.entries) {
    for (const [field, values] of Object.entries(entry.fields)) {
      for (const value of Object.values(values ?? {})) {
        for (const link of Array.isArray(value) ? value : [value]) {
          const target = (link as { sys?: { linkType?: string; id?: string } })?.sys;
          const type = target?.linkType === "Entry" ? typeOf.get(target.id!) : undefined;
          if (!type) continue;
          const key = `${entry.sys.contentType.sys.id}.${field}`;
          links.set(key, [...new Set([...(links.get(key) ?? []), type])]);
        }
      }
    }
  }
  return links;
}
