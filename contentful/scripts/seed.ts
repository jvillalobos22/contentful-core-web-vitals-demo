// Seeds a Contentful environment from fixtures: a .json file, a directory of .json files, or a
// TypeScript module whose exports are fixture documents (the Fixture Space,
// web/src/content/fixtures/space.ts, which `npm run cf:seed:check` at the root validates).
//
//   npm run seed -- <path> --dry-run          validate against model.json, no network
//   npm run seed -- <path> [--assets-dir dir]  create or update, then publish
//
// Needs CONTENTFUL_SPACE_ID, CONTENTFUL_MANAGEMENT_TOKEN and optionally CONTENTFUL_ENVIRONMENT
// (default master). Safe to rerun: each locale, asset and entry is compared with what the
// space holds and only the difference is written.
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { createClient, type PlainClientAPI } from "contentful-management";
import { parseFixtures, validateFixtures, type AssetFile, type FixtureAsset, type FixtureEntry, type Fixtures } from "../src/fixtures.js";
import { DEFAULT_LOCALE, type Model } from "../src/model.js";

const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: { "dry-run": { type: "boolean", default: false }, "assets-dir": { type: "string" } },
});

const fixturePath = positionals[0];
if (!fixturePath) {
  console.error("Usage: seed <fixture file or directory> [--dry-run] [--assets-dir <dir>]");
  process.exit(2);
}

async function readDocuments(target: string): Promise<unknown[]> {
  if (/\.m?ts$/.test(target)) return Object.values(await import(pathToFileURL(path.resolve(target)).href));
  const files = (await stat(target)).isDirectory()
    ? (await readdir(target)).filter((f) => f.endsWith(".json")).sort().map((f) => path.join(target, f))
    : [target];
  return Promise.all(files.map(async (f) => JSON.parse(await readFile(f, "utf8")) as unknown));
}

const isRemote = (url: string) => /^(https?:)?\/\//.test(url);

// A local asset file under the assets dir: the url itself, or else the widest pre-generated
// `<url>-<width><ext>` beside it, which is how web/public/fixtures holds the Fixture Space's images.
async function localFile(dir: string, file: AssetFile): Promise<string | undefined> {
  const exact = path.join(dir, file.url);
  if (await stat(exact).then((s) => s.isFile(), () => false)) return exact;
  const prefix = `${path.basename(exact)}-`;
  const ext = path.extname(file.fileName ?? "") || ".avif";
  const widest = (await readdir(path.dirname(exact)).catch(() => []))
    .filter((name) => name.startsWith(prefix) && name.endsWith(ext) && /^\d+$/.test(name.slice(prefix.length, -ext.length)))
    .sort((a, b) => Number(b.slice(prefix.length, -ext.length)) - Number(a.slice(prefix.length, -ext.length)))[0];
  return widest && path.join(path.dirname(exact), widest);
}

const model = JSON.parse(await readFile(new URL("../model.json", import.meta.url), "utf8")) as Model;
const { fixtures, problems: parseProblems } = parseFixtures(...(await readDocuments(fixturePath)));
const assetsDir = flags["assets-dir"] ?? ((await stat(fixturePath)).isDirectory() ? fixturePath : path.dirname(fixturePath));
const fileProblems = await Promise.all(
  fixtures.assets.flatMap((asset) =>
    Object.entries(asset.fields.file).map(async ([locale, file]) =>
      isRemote(file.url) || (await localFile(assetsDir, file)) ? [] : [{ where: `asset ${asset.sys.id}.file [${locale}]`, message: `no file for ${file.url} under ${assetsDir}` }],
    ),
  ),
);
const problems = [...parseProblems, ...validateFixtures(model, fixtures), ...fileProblems.flat()];

if (problems.length > 0) {
  for (const p of problems) console.error(`  ${p.where}: ${p.message}`);
  console.error(`${problems.length} problem(s) in ${fixturePath}`);
  process.exit(1);
}
console.log(`${fixturePath}: ${fixtures.entries.length} entries and ${fixtures.assets.length} assets match model.json`);
if (flags["dry-run"]) process.exit(0);

const env = (name: string, fallback?: string): string => {
  const value = process.env[name] ?? fallback;
  if (!value) {
    console.error(`Set ${name}. See contentful/README.md.`);
    process.exit(2);
  }
  return value;
};

function isNotFound(error: unknown): boolean {
  return error instanceof Error && (error.name === "NotFound" || /"status":\s*404/.test(error.message));
}

async function getOrUndefined<T>(load: () => Promise<T>): Promise<T | undefined> {
  try {
    return await load();
  } catch (error) {
    if (isNotFound(error)) return undefined;
    throw error;
  }
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const needsPublish = (sys: { version: number; publishedVersion?: number }) => sys.publishedVersion === undefined || sys.version > sys.publishedVersion + 1;

async function ensureLocales(cma: PlainClientAPI) {
  const { items } = await cma.locale.getMany({ query: { limit: 100 } });
  const fallback = items.find((l) => l.default);
  if (fallback?.code !== DEFAULT_LOCALE) {
    throw new Error(`The default locale is ${fallback?.code}; this model expects ${DEFAULT_LOCALE}. Change it in Settings > Locales first.`);
  }
  const es = items.find((l) => l.code === "es");
  if (!es) {
    await cma.locale.create({}, { name: "Spanish", code: "es", fallbackCode: DEFAULT_LOCALE, optional: true });
    console.log("locale es created, falling back to en-US");
  } else if (es.fallbackCode !== DEFAULT_LOCALE) {
    console.warn(`locale es falls back to ${es.fallbackCode ?? "nothing"}; the site expects ${DEFAULT_LOCALE}`);
  }
}

// A file field for the CMA: remote URLs are fetched by Contentful (`upload`), local files
// are uploaded first and linked (`uploadFrom`).
async function fileForCma(cma: PlainClientAPI, file: NonNullable<FixtureAsset["fields"]["file"][string]>, dir: string) {
  const url = file.url.startsWith("//") ? `https:${file.url}` : file.url;
  const fileName = file.fileName ?? path.basename(new URL(url, "file:///").pathname);
  if (/^https?:\/\//.test(url)) return { fileName, contentType: file.contentType, upload: url };
  const bytes = await readFile((await localFile(dir, file))!); // the dry-run step checked it exists
  const upload = (await cma.upload.create({}, { file: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) })) as {
    sys: { id: string };
  };
  return { fileName, contentType: file.contentType, uploadFrom: { sys: { type: "Link", linkType: "Upload", id: upload.sys.id } } };
}

async function upsertAsset(cma: PlainClientAPI, asset: FixtureAsset, dir: string) {
  const assetId = asset.sys.id;
  const title = asset.fields.title ?? { [DEFAULT_LOCALE]: assetId };
  const description = asset.fields.description;
  let current = await getOrUndefined(() => cma.asset.get({ assetId }));
  if (!current) {
    const file = Object.fromEntries(
      await Promise.all(Object.entries(asset.fields.file).map(async ([locale, f]) => [locale, await fileForCma(cma, f, dir)] as const)),
    );
    const created = await cma.asset.createWithId({ assetId }, { fields: { title, ...(description ? { description } : {}), file } });
    current = await cma.asset.processForAllLocales({}, created);
    console.log(`asset ${assetId} created`);
  } else if (!sameJson(current.fields.title, title) || !sameJson(current.fields.description, description)) {
    // The file is left alone: an asset id names one image. Give a new image a new id.
    current = await cma.asset.update({ assetId }, { ...current, fields: { ...current.fields, title, ...(description ? { description } : {}) } });
    console.log(`asset ${assetId} updated`);
  }
  if (needsPublish(current.sys)) {
    await cma.asset.publish({ assetId }, current);
    console.log(`asset ${assetId} published`);
  }
}

async function upsertEntry(cma: PlainClientAPI, entry: FixtureEntry) {
  const entryId = entry.sys.id;
  const contentTypeId = entry.sys.contentType.sys.id;
  let current = await getOrUndefined(() => cma.entry.get({ entryId }));
  if (!current) {
    current = await cma.entry.createWithId({ entryId, contentTypeId }, { fields: entry.fields });
    console.log(`${contentTypeId} ${entryId} created`);
  } else if (current.sys.contentType.sys.id !== contentTypeId) {
    throw new Error(`entry ${entryId} is a ${current.sys.contentType.sys.id} in the space but a ${contentTypeId} in the fixtures`);
  } else if (!sameJson(current.fields, entry.fields)) {
    current = await cma.entry.update({ entryId }, { ...current, fields: entry.fields });
    console.log(`${contentTypeId} ${entryId} updated`);
  }
  if (needsPublish(current.sys)) {
    await cma.entry.publish({ entryId }, current);
    console.log(`${contentTypeId} ${entryId} published`);
  }
}

async function seed(cma: PlainClientAPI, data: Fixtures, dir: string) {
  await ensureLocales(cma);
  for (const asset of data.assets) await upsertAsset(cma, asset, dir);
  for (const entry of data.entries) await upsertEntry(cma, entry);
  console.log(`Seeded ${data.assets.length} assets and ${data.entries.length} entries.`);
}

// Last, so the consts above are initialized before seed() reads them.
const client = createClient(
  { accessToken: env("CONTENTFUL_MANAGEMENT_TOKEN") },
  { type: "plain", defaults: { spaceId: env("CONTENTFUL_SPACE_ID"), environmentId: env("CONTENTFUL_ENVIRONMENT", "master") } },
);
await seed(client, fixtures, assetsDir);
