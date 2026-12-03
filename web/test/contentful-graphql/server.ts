// A local stand-in for the Contentful GraphQL Content API, serving the Fixture Space. Dev-only:
// the Contentful Source's contract test and the build measurement point CONTENTFUL_GRAPHQL_ENDPOINT
// at it. It follows Contentful's documented behaviour where the Contentful Source depends on it:
// locale argument inherited by linked entries, missing values falling back es → en-US, preview
// needing the preview token, the query cost header and the 11000 complexity limit.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { BLOCKS, INLINES, type Node } from "@contentful/rich-text-types";
import {
  buildSchema,
  getNamedType,
  graphql,
  isAbstractType,
  isObjectType,
  Kind,
  parse,
  valueFromASTUntyped,
  type DocumentNode,
  type GraphQLCompositeType,
  type GraphQLFieldResolver,
  type GraphQLSchema,
  type SelectionSetNode,
} from "graphql";
import model from "@lab/contentful/model.json";
import type { CdaAsset, CdaEntry, CdaSpace } from "../../src/content/cda";
import { contentTypeOf, spaceSchema, typeName, type ModelContentType, type SpaceSchema } from "./schema";

export const COMPLEXITY_LIMIT = 11000;
const DEFAULT_LIMIT = 100;
/** The Fixture Space's locales: `es` falls back to `en-US`, as the Seed creates it. */
const FALLBACK: Record<string, string | undefined> = { "en-US": undefined, es: "en-US" };

interface Scope {
  locale: string;
  useFallback: boolean;
}
interface EntryView extends Scope {
  kind: "entry";
  entry: CdaEntry;
}
interface AssetView extends Scope {
  kind: "asset";
  asset: CdaAsset;
}
interface RichTextView extends Scope {
  kind: "richText";
  json: Node;
}

const isView = (value: unknown): value is EntryView | AssetView | RichTextView => typeof value === "object" && value !== null && "kind" in value;

export function createMockContentful(space: CdaSpace) {
  const built = spaceSchema(model as { contentTypes: ModelContentType[] }, space);
  const schema = buildSchema(built.sdl);
  const ids = built.contentTypes.map((ct) => ct.sys.id);
  const entries = new Map(space.entries.map((e) => [e.sys.id, e]));
  const assets = new Map(space.assets.map((a) => [a.sys.id, a]));

  const value = (fields: Record<string, Partial<Record<string, unknown>> | undefined>, field: string, scope: Scope): unknown => {
    const values = fields[field];
    if (!values) return null;
    for (let code: string | undefined = scope.locale; code; code = scope.useFallback ? FALLBACK[code] : undefined) {
      if (values[code] !== undefined) return values[code];
    }
    return null;
  };
  const toEntry = (id: string | undefined, scope: Scope): EntryView | null => {
    const entry = id ? entries.get(id) : undefined;
    return entry ? { kind: "entry", entry, locale: scope.locale, useFallback: scope.useFallback } : null;
  };
  const toAsset = (id: string | undefined, scope: Scope): AssetView | null => {
    const asset = id ? assets.get(id) : undefined;
    return asset ? { kind: "asset", asset, locale: scope.locale, useFallback: scope.useFallback } : null;
  };
  const linkId = (link: unknown) => (link as { sys?: { id?: string } } | null)?.sys?.id;
  const page = <T>(items: T[], args: { skip?: number; limit?: number }) => {
    const skip = args.skip ?? 0;
    const limit = args.limit ?? DEFAULT_LIMIT;
    return { total: items.length, skip, limit, items: items.slice(skip, skip + limit) };
  };
  const scopeOf = (parent: Scope | undefined, args: { locale?: string; useFallbackLocale?: boolean }): Scope => {
    const locale = args.locale ?? parent?.locale ?? "en-US";
    if (!(locale in FALLBACK)) throw new Error(`UNKNOWN_LOCALE: ${locale}`);
    return { locale, useFallback: args.useFallbackLocale ?? parent?.useFallback ?? true };
  };

  function matches(view: EntryView, where: Record<string, unknown> | undefined): boolean {
    return Object.entries(where ?? {}).every(([key, expected]) => {
      if (key === "sys") {
        const sys = expected as { id?: string; id_in?: string[] };
        return (sys.id === undefined || sys.id === view.entry.sys.id) && (sys.id_in === undefined || sys.id_in.includes(view.entry.sys.id));
      }
      if (key.endsWith("_in")) return (expected as unknown[]).includes(value(view.entry.fields, key.slice(0, -3), view));
      return value(view.entry.fields, key, view) === expected;
    });
  }

  function sorted(views: EntryView[], order: string[] | undefined): EntryView[] {
    const keys = (order ?? []).map((o) => {
      const [, field, dir] = /^(.*)_(ASC|DESC)$/.exec(o)!;
      return { field: field!, sign: dir === "ASC" ? 1 : -1 };
    });
    const key = (v: EntryView, field: string) => String(field === "sys_id" ? v.entry.sys.id : value(v.entry.fields, field, v));
    return [...views].sort((a, b) => {
      for (const { field, sign } of keys) {
        const diff = key(a, field).localeCompare(key(b, field));
        if (diff !== 0) return diff * sign;
      }
      return 0;
    });
  }

  function richTextLinks(view: RichTextView) {
    const targets: Record<string, string[]> = {};
    const visit = (node: Node) => {
      const id = linkId(node.data?.target);
      if (id) (targets[node.nodeType] ??= []).includes(id) || targets[node.nodeType]!.push(id);
      if ("content" in node && Array.isArray(node.content)) node.content.forEach(visit);
    };
    visit(view.json);
    const resolve = <T>(nodeType: string, to: (id: string, scope: Scope) => T | null) => (targets[nodeType] ?? []).map((id) => to(id, view)).filter(Boolean);
    return {
      entries: {
        block: resolve(BLOCKS.EMBEDDED_ENTRY, toEntry),
        inline: resolve(INLINES.EMBEDDED_ENTRY, toEntry),
        hyperlink: resolve(INLINES.ENTRY_HYPERLINK, toEntry),
      },
      assets: { block: resolve(BLOCKS.EMBEDDED_ASSET, toAsset), hyperlink: resolve(INLINES.ASSET_HYPERLINK, toAsset) },
    };
  }

  const fieldResolver: GraphQLFieldResolver<unknown, unknown, Record<string, unknown>> = (parent, args, _context, info) => {
    const name = info.fieldName;
    if (info.parentType.name === "Query") {
      const scope = scopeOf(undefined, args);
      if (name === "asset") return toAsset(args.id as string, scope);
      if (name === "assetCollection") return page([...assets.keys()].map((id) => toAsset(id, scope)), args);
      const plural = name.endsWith("Collection");
      const contentType = contentTypeOf(getNamedType(info.returnType).name.replace(/Collection$/, ""), ids)!;
      const all = space.entries.filter((e) => e.sys.contentType.sys.id === contentType).map((e) => toEntry(e.sys.id, scope)!);
      if (!plural) return all.find((v) => v.entry.sys.id === args.id) ?? null;
      return page(sorted(all.filter((v) => matches(v, args.where as Record<string, unknown>)), args.order as string[]), args);
    }

    if (!isView(parent)) return (parent as Record<string, unknown>)[name];
    const view = parent;
    if (view.kind === "richText") return name === "json" ? view.json : richTextLinks(view);
    const scope = scopeOf(view, args);
    if (name === "sys") {
      const id = view.kind === "entry" ? view.entry.sys.id : view.asset.sys.id;
      return { id, spaceId: "mock", environmentId: "master", publishedAt: null };
    }
    if (view.kind === "asset") {
      const file = value(view.asset.fields, "file", scope) as { url: string; fileName: string; contentType: string; details: { size: number; image: { width: number; height: number } } } | null;
      if (name === "title" || name === "description") return value(view.asset.fields, name, scope);
      if (!file) return null;
      return { url: file.url, fileName: file.fileName, contentType: file.contentType, size: file.details.size, width: file.details.image.width, height: file.details.image.height }[name] ?? null;
    }

    const fieldId = name.endsWith("Collection") ? name.slice(0, -"Collection".length) : name;
    const raw = value(view.entry.fields, fieldId, scope);
    const returnType = getNamedType(info.returnType);
    if (name.endsWith("Collection")) {
      const links = (raw as unknown[] | null) ?? [];
      const to = returnType.name === "AssetCollection" ? toAsset : toEntry;
      return page(links.map((link) => to(linkId(link), scope)), args);
    }
    if (returnType.name === "Asset") return toAsset(linkId(raw), scope);
    if (isAbstractType(returnType) || (isObjectType(returnType) && returnType.getInterfaces().some((i) => i.name === "Entry"))) return toEntry(linkId(raw), scope);
    if (raw && schema.getType(`${returnType.name}Links`)) return { kind: "richText", json: raw as Node, ...scope } satisfies RichTextView;
    return raw;
  };
  const typeResolver = (view: unknown) => ((view as EntryView | AssetView).kind === "asset" ? "Asset" : typeName((view as EntryView).entry.sys.contentType.sys.id));

  async function execute(body: { query: string; variables?: Record<string, unknown> }) {
    let document: DocumentNode;
    try {
      document = parse(body.query);
    } catch (error) {
      return { cost: 0, result: { errors: [{ message: String(error) }] } };
    }
    const cost = queryCost(schema, built, document, body.variables ?? {});
    if (cost > COMPLEXITY_LIMIT) {
      return { cost, result: { errors: [{ message: `Query cannot be executed. The maximum allowed complexity for a query is ${COMPLEXITY_LIMIT} but it was ${cost}.`, extensions: { contentful: { code: "TOO_COMPLEX_QUERY" } } }] } };
    }
    const result = await graphql({ schema, source: body.query, variableValues: body.variables, fieldResolver, typeResolver });
    return { cost, result };
  }

  return { schema, sdl: built.sdl, execute, cost: (query: string, variables: Record<string, unknown> = {}) => queryCost(schema, built, parse(query), variables) };
}

/**
 * Contentful's documented query complexity: the most entries and assets a query could return. A
 * collection adds `limit` (default 100) per parent and multiplies what it holds; rich text `links`
 * add the field's link allowance per parent; a union counts its costliest member; a single link
 * counts 1 per parent. An upper bound where Contentful's docs leave the rule open.
 */
export function queryCost(schema: GraphQLSchema, built: SpaceSchema, document: DocumentNode, variables: Record<string, unknown>): number {
  const fragments = new Map(document.definitions.flatMap((d) => (d.kind === Kind.FRAGMENT_DEFINITION ? [[d.name.value, d] as const] : [])));

  function cost(selectionSet: SelectionSetNode, parent: GraphQLCompositeType, multiplier: number): number {
    // Group the selections by the concrete type they apply to; an abstract parent costs its dearest member.
    const members = isAbstractType(parent) ? schema.getPossibleTypes(parent) : [parent];
    return Math.max(0, ...members.map((member) => costFor(selectionSet, member, multiplier)));
  }

  function costFor(selectionSet: SelectionSetNode, type: GraphQLCompositeType, multiplier: number): number {
    let total = 0;
    for (const selection of selectionSet.selections) {
      if (selection.kind === Kind.INLINE_FRAGMENT || selection.kind === Kind.FRAGMENT_SPREAD) {
        const fragment = selection.kind === Kind.FRAGMENT_SPREAD ? fragments.get(selection.name.value)! : selection;
        const condition = fragment.typeCondition ? schema.getType(fragment.typeCondition.name.value) : type;
        const applies = condition === type || (condition && isAbstractType(condition) && isObjectType(type) && schema.isSubType(condition, type));
        if (applies) total += costFor(fragment.selectionSet, type, multiplier);
        continue;
      }
      if (!selection.selectionSet || !isObjectType(type)) continue;
      const field = type.getFields()[selection.name.value];
      if (!field) continue;
      const child = getNamedType(field.type) as GraphQLCompositeType;
      const limitArg = selection.arguments?.find((a) => a.name.value === "limit");
      if (child.name.endsWith("Collection")) {
        const limit = limitArg ? Number(valueFromASTUntyped(limitArg.value, variables)) : DEFAULT_LIMIT;
        total += multiplier * limit;
        const items = selection.selectionSet.selections.find((s) => s.kind === Kind.FIELD && s.name.value === "items");
        const itemType = isObjectType(child) ? (getNamedType(child.getFields().items!.type) as GraphQLCompositeType) : child;
        if (items?.kind === Kind.FIELD && items.selectionSet) total += cost(items.selectionSet, itemType, multiplier * limit);
      } else if (built.richTextAllowance[child.name] !== undefined) {
        const allowance = built.richTextAllowance[child.name]!;
        total += multiplier * allowance + cost(selection.selectionSet, child, multiplier * allowance);
      } else if (child.name === "Asset" || isAbstractType(child) || (isObjectType(child) && child.getInterfaces().some((i) => i.name === "Entry"))) {
        // Rich text link lists (`entries.block`, `assets.block`) are already priced by the allowance.
        if (!(isObjectType(type) && /(Entries|Assets)$/.test(type.name))) total += multiplier;
        total += cost(selection.selectionSet, child, multiplier);
      } else {
        total += cost(selection.selectionSet, child, multiplier);
      }
    }
    return total;
  }

  const operation = document.definitions.find((d) => d.kind === Kind.OPERATION_DEFINITION);
  if (!operation || operation.kind !== Kind.OPERATION_DEFINITION) return 0;
  return cost(operation.selectionSet, schema.getQueryType()!, 1);
}

export interface MockServerOptions {
  deliveryToken: string;
  previewToken: string;
  /** Milliseconds added to every response. */
  latencyMs?: number;
}

export interface MockServerStats {
  requests: number;
  responseBytes: number;
  maxCost: number;
  /** Per operation name: requests served and the highest query cost seen. */
  operations: Record<string, { requests: number; cost: number }>;
}

/** Serves `POST /content/v1/spaces/:space/environments/:env` on a free localhost port. */
export async function startMockContentful(space: CdaSpace, options: MockServerOptions, port = 0) {
  const mock = createMockContentful(space);
  const stats: MockServerStats = { requests: 0, responseBytes: 0, maxCost: 0, operations: {} };
  const server: Server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const send = async (status: number, payload: unknown, headers: Record<string, string> = {}) => {
      if (options.latencyMs) await new Promise((r) => setTimeout(r, options.latencyMs));
      const body = JSON.stringify(payload);
      stats.requests += 1;
      stats.responseBytes += Buffer.byteLength(body);
      res.writeHead(status, { "content-type": "application/json", ...headers }).end(body);
    };
    if (req.method !== "POST" || !/^\/content\/v1\/spaces\/[^/]+\/environments\/[^/]+\/?$/.test(req.url ?? "")) {
      return send(404, { errors: [{ message: "Not found" }] });
    }
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { query: string; variables?: Record<string, unknown>; operationName?: string };
    const token = req.headers.authorization?.replace(/^Bearer /, "") ?? "";
    const preview = /preview:\s*true/.test(body.query) || body.variables?.preview === true;
    if (!(preview ? [options.previewToken] : [options.deliveryToken, options.previewToken]).includes(token)) {
      return send(401, { errors: [{ message: "ACCESS_TOKEN_INVALID", extensions: { contentful: { code: "ACCESS_TOKEN_INVALID" } } }] });
    }
    const { cost, result } = await mock.execute(body);
    const name = body.operationName ?? /query\s+(\w+)/.exec(body.query)?.[1] ?? "anonymous";
    const operation = (stats.operations[name] ??= { requests: 0, cost: 0 });
    operation.requests += 1;
    operation.cost = Math.max(operation.cost, cost);
    stats.maxCost = Math.max(stats.maxCost, cost);
    return send(200, result, { "x-contentful-graphql-query-cost": String(cost) });
  });
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  const { port: bound } = server.address() as AddressInfo;
  return {
    /** The origin to put in CONTENTFUL_GRAPHQL_ENDPOINT. */
    endpoint: `http://127.0.0.1:${bound}`,
    stats,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
