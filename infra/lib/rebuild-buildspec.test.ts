import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { REBUILD_BUILDSPEC } from "./rebuild-buildspec.js";
import { SITE_DIR } from "./rebuild-stack.js";

const repoFile = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const commands = [...REBUILD_BUILDSPEC.phases.install.commands, ...REBUILD_BUILDSPEC.phases.build.commands];

// The buildspec runs at the repo root against the real package.json and web export, so a
// renamed script or a moved distDir fails here instead of in CodeBuild.
describe("the Rebuild buildspec matches the repo", () => {
  it("runs only npm scripts the root package.json defines", () => {
    const scripts = (JSON.parse(repoFile("package.json")) as { scripts: Record<string, string> }).scripts;
    const used = commands.flatMap((c) => [...c.matchAll(/npm run ([\w:-]+)/g)].map((m) => m[1]!));
    expect(used).toEqual(["build"]);
    for (const name of used) expect(scripts).toHaveProperty(name);
    expect(scripts.build).toBe("npm --workspace web run build");
  });

  it("syncs the directory the web export writes", () => {
    const distDir = /distDir:\s*"([^"]+)"/.exec(repoFile("web/next.config.ts"))?.[1];
    expect(SITE_DIR).toBe(`web/${distDir}`);
  });

  it("installs from the root lockfile", () => {
    expect(REBUILD_BUILDSPEC.phases.install.commands).toEqual(["npm ci"]);
    expect(JSON.parse(repoFile("package-lock.json")).packages[""].workspaces).toEqual(["web", "contentful", "infra"]);
  });
});
