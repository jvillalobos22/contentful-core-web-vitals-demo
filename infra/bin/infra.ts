import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { App } from "aws-cdk-lib";
import { defineStacks } from "../lib/app.js";

const app = new App();
const siteDirOverride = app.node.tryGetContext("siteDir") as string | undefined;

// The stacks, their ids and their wiring live in lib/app.ts, so app.test.ts can lock them.
defineStacks(app, {
  // Built by `npm run build` at the repo root; synth fails if it is missing.
  // `-c siteDir=<dir>` points it elsewhere, e.g. to synth before the web build exists.
  siteDir: siteDirOverride
    ? resolve(siteDirOverride)
    : fileURLToPath(new URL("../../web/dist", import.meta.url)),
});
