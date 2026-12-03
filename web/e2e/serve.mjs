// A tiny static server for web/dist, resolving `/path/` to `/path/index.html` like S3 + CloudFront.
// Usage: node e2e/serve.mjs [port]
import { createReadStream, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(import.meta.url), "../../dist");
const PORT = Number(process.argv[2] ?? process.env.PORT ?? 4310);
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".avif": "image/avif",
  ".webp": "image/webp",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

const isFile = (path) => {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
};

function resolveFile(urlPath) {
  const path = join(ROOT, normalize(decodeURIComponent(urlPath)).replace(/^(\.\.[/\\])+/, ""));
  if (!path.startsWith(ROOT)) return null;
  for (const candidate of [path, join(path, "index.html"), `${path}.html`]) if (isFile(candidate)) return candidate;
  return null;
}

createServer((req, res) => {
  const urlPath = new URL(req.url ?? "/", "http://localhost").pathname;
  if (!urlPath.endsWith("/") && !extname(urlPath) && resolveFile(`${urlPath}/`)) {
    res.writeHead(301, { location: `${urlPath}/` }).end();
    return;
  }
  const file = resolveFile(urlPath);
  const status = file ? 200 : 404;
  const body = file ?? join(ROOT, "404.html");
  res.writeHead(status, { "content-type": TYPES[extname(body)] ?? "application/octet-stream" });
  createReadStream(body).pipe(res);
}).listen(PORT, "127.0.0.1", () => console.log(`Serving ${ROOT} at http://127.0.0.1:${PORT}`));
