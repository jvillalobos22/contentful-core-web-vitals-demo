// A local stand-in for the Content Delivery API that serves the Fixture Space, so the Contentful
// Source can be tested and built with no space. Dev-only: nothing under src/ imports it.
//
//   npx tsx test/mock-cda.ts [--port 4010] [--latency 150] [--stats measurements.json]
//   CONTENTFUL_HOST=http://127.0.0.1:4010 CONTENTFUL_SPACE_ID=mock CONTENTFUL_DELIVERY_TOKEN=mock npm run build
//
// Serves /spaces/:space[/environments/:env]/{entries,assets,locales}[/:id] in the CDA response shape
// (sys.type Array, total/skip/limit, items, includes.Entry/Asset, errors for unresolvable links) with
// the query parameters the Contentful Source uses: content_type, fields.<id>, sys.id, sys.id[in],
// locale (a code or *), include, limit, skip, order. A single locale applies the CDA fallback rule:
// es falls back to en-US only when es has no value at all. Every request is counted with its bytes.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { gzipSync } from "node:zlib";
import type { CdaAsset, CdaEntry, CdaSpace } from "../src/content/cda";
import { fixtureSpace } from "../src/content/fixtures/space";

const LOCALES = [
  { code: "en-US", name: "English (United States)", default: true, fallbackCode: null },
  { code: "es", name: "Spanish", default: false, fallbackCode: "en-US" },
];
const DEFAULT_LOCALE = "en-US";
const STAMP = "2026-12-01T00:00:00.000Z";

export interface MockCdaStats {
  requests: number;
  bytes: number;
  gzipBytes: number;
  log: Array<{ path: string; bytes: number; gzipBytes: number }>;
}

export interface MockCda {
  url: string;
  stats: MockCdaStats;
  reset(): void;
  close(): Promise<void>;
}

type Item = CdaEntry | CdaAsset;
type Json = Record<string, unknown>;

class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

const isLink = (value: unknown): value is { sys: { type: "Link"; linkType: "Entry" | "Asset"; id: string } } =>
  typeof value === "object" && value !== null && (value as { sys?: { type?: string } }).sys?.type === "Link";

/** Every Entry or Asset link anywhere in a value, rich text targets included. */
function linksIn(value: unknown, out: Array<{ linkType: string; id: string }> = []) {
  if (isLink(value)) out.push({ linkType: value.sys.linkType, id: value.sys.id });
  else if (Array.isArray(value)) value.forEach((v) => linksIn(v, out));
  else if (typeof value === "object" && value !== null) Object.values(value).forEach((v) => linksIn(v, out));
  return out;
}

function serialize(item: Item, spaceId: string, locale: string): Json {
  const sys: Json = {
    space: { sys: { type: "Link", linkType: "Space", id: spaceId } },
    environment: { sys: { type: "Link", linkType: "Environment", id: "master" } },
    id: item.sys.id,
    type: item.sys.type,
    createdAt: STAMP,
    updatedAt: STAMP,
    revision: 1,
    ...(item.sys.type === "Entry" ? { contentType: item.sys.contentType } : {}),
    ...(locale === "*" ? {} : { locale }),
  };
  const fields: Json = {};
  for (const [name, values] of Object.entries(item.fields as Record<string, Record<string, unknown> | undefined>)) {
    if (!values) continue;
    if (locale === "*") fields[name] = values;
    else {
      const value = locale in values ? values[locale] : values[DEFAULT_LOCALE];
      if (value !== undefined) fields[name] = value;
    }
  }
  return { metadata: { tags: [], concepts: [] }, sys, fields };
}

function fieldValue(item: Item, path: string): unknown {
  if (path.startsWith("sys.")) return (item.sys as Json)[path.slice(4)];
  if (path.startsWith("fields.")) return (item.fields as Record<string, Record<string, unknown> | undefined>)[path.slice(7)]?.[DEFAULT_LOCALE];
  throw new HttpError(400, `unsupported order or filter ${path}`);
}

function query(all: Item[], params: URLSearchParams, kind: "Entry" | "Asset"): Item[] {
  let items = all.filter((i) => i.sys.type === kind);
  for (const [key, value] of params) {
    if (key === "content_type") items = items.filter((i) => i.sys.type === "Entry" && i.sys.contentType.sys.id === value);
    else if (key === "sys.id") items = items.filter((i) => i.sys.id === value);
    else if (key === "sys.id[in]") items = items.filter((i) => value.split(",").includes(i.sys.id));
    else if (key.startsWith("fields.")) {
      if (!params.has("content_type")) throw new HttpError(400, "filtering on fields requires content_type");
      items = items.filter((i) => String(fieldValue(i, key)) === value);
    } else if (!["locale", "include", "limit", "skip", "order", "access_token"].includes(key)) throw new HttpError(400, `unsupported parameter ${key}`);
  }
  const order = params.get("order");
  if (order) {
    const keys = order.split(",").map((k) => (k.startsWith("-") ? { path: k.slice(1), dir: -1 } : { path: k, dir: 1 }));
    items = [...items].sort((a, b) => {
      for (const { path, dir } of keys) {
        const cmp = String(fieldValue(a, path) ?? "").localeCompare(String(fieldValue(b, path) ?? ""));
        if (cmp !== 0) return cmp * dir;
      }
      return 0;
    });
  }
  return items;
}

function collection(space: CdaSpace, spaceId: string, kind: "Entry" | "Asset", params: URLSearchParams): Json {
  const locale = params.get("locale") ?? DEFAULT_LOCALE;
  if (locale !== "*" && !LOCALES.some((l) => l.code === locale)) throw new HttpError(400, `unknown locale ${locale}`);
  const limit = Number(params.get("limit") ?? 100);
  const skip = Number(params.get("skip") ?? 0);
  const include = Number(params.get("include") ?? 1);
  if (!(limit >= 0 && limit <= 1000)) throw new HttpError(400, "limit must be 0..1000");
  if (!(include >= 0 && include <= 10)) throw new HttpError(400, "include must be 0..10");

  const all: Item[] = [...space.entries, ...space.assets];
  const byKey = new Map(all.map((i) => [`${i.sys.type}!${i.sys.id}`, i]));
  const matched = query(all, params, kind);
  const items = matched.slice(skip, skip + limit);

  // Breadth-first over links, `include` levels deep, as the CDA does.
  const seen = new Set(items.map((i) => `${i.sys.type}!${i.sys.id}`));
  const included: Item[] = [];
  const unresolved = new Map<string, { linkType: string; id: string }>();
  let frontier: Item[] = items;
  for (let depth = 0; depth < include; depth++) {
    const next: Item[] = [];
    for (const link of frontier.flatMap((i) => linksIn(i.fields))) {
      const key = `${link.linkType}!${link.id}`;
      const target = byKey.get(key);
      if (!target) unresolved.set(key, link);
      else if (!seen.has(key)) {
        seen.add(key);
        included.push(target);
        next.push(target);
      }
    }
    frontier = next;
  }

  const body: Json = {
    sys: { type: "Array" },
    total: matched.length,
    skip,
    limit,
    items: items.map((i) => serialize(i, spaceId, locale)),
  };
  if (kind === "Entry" && include > 0) {
    body.includes = {
      Entry: included.filter((i) => i.sys.type === "Entry").map((i) => serialize(i, spaceId, locale)),
      Asset: included.filter((i) => i.sys.type === "Asset").map((i) => serialize(i, spaceId, locale)),
    };
  }
  if (unresolved.size > 0) {
    body.errors = [...unresolved.values()].map((details) => ({ sys: { id: "notResolvable", type: "error" }, details: { type: "Link", ...details } }));
  }
  return body;
}

function route(space: CdaSpace, url: URL): Json {
  const match = url.pathname.match(/^\/spaces\/([^/]+)(?:\/environments\/[^/]+)?\/(entries|assets|locales)(?:\/([^/]+))?\/?$/);
  if (!match) throw new HttpError(404, `no route for ${url.pathname}`);
  const [, spaceId, resource, id] = match as unknown as [string, string, string, string | undefined];
  if (resource === "locales") return { sys: { type: "Array" }, total: LOCALES.length, skip: 0, limit: 100, items: LOCALES.map((l) => ({ sys: { id: l.code, type: "Locale" }, ...l })) };
  const kind = resource === "entries" ? "Entry" : "Asset";
  if (id) {
    const one = collection(space, spaceId, kind, new URLSearchParams({ "sys.id": id, locale: url.searchParams.get("locale") ?? DEFAULT_LOCALE, include: "0" }));
    const item = (one.items as Json[])[0];
    if (!item) throw new HttpError(404, `${kind} ${id} not found`);
    return item;
  }
  return collection(space, spaceId, kind, url.searchParams);
}

export function startMockCda(options: { port?: number; latencyMs?: number; space?: CdaSpace } = {}): Promise<MockCda> {
  const { port = 0, latencyMs = 0, space = fixtureSpace } = options;
  const stats: MockCdaStats = { requests: 0, bytes: 0, gzipBytes: 0, log: [] };

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    if (latencyMs > 0) await new Promise((resolve) => setTimeout(resolve, latencyMs));
    const url = new URL(req.url ?? "/", "http://mock");
    let status = 200;
    let payload: Json;
    try {
      payload = route(space, url);
    } catch (error) {
      status = error instanceof HttpError ? error.status : 500;
      payload = { sys: { type: "Error", id: status === 404 ? "NotFound" : "BadRequest" }, message: String((error as Error).message) };
    }
    const body = Buffer.from(JSON.stringify(payload));
    const gzipBytes = gzipSync(body).length;
    stats.requests += 1;
    stats.bytes += body.length;
    stats.gzipBytes += gzipBytes;
    stats.log.push({ path: `${url.pathname}${url.search}`, bytes: body.length, gzipBytes });
    res.writeHead(status, { "content-type": "application/vnd.contentful.delivery.v1+json", "content-length": body.length });
    res.end(body);
  };

  const server = createServer((req, res) => void handle(req, res));
  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => {
      const { port: bound } = server.address() as AddressInfo;
      resolve({
        url: `http://127.0.0.1:${bound}`,
        stats,
        reset: () => Object.assign(stats, { requests: 0, bytes: 0, gzipBytes: 0, log: [] }),
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

// CLI: run the mock until SIGINT/SIGTERM, then write its request stats.
if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = (name: string) => {
    const i = process.argv.indexOf(`--${name}`);
    return i === -1 ? undefined : process.argv[i + 1];
  };
  const mock = await startMockCda({ port: Number(arg("port") ?? 4010), latencyMs: Number(arg("latency") ?? 0) });
  console.log(`mock CDA on ${mock.url}`);
  const stop = async () => {
    const out = arg("stats");
    if (out) writeFileSync(out, JSON.stringify(mock.stats, null, 2));
    await mock.close();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}
