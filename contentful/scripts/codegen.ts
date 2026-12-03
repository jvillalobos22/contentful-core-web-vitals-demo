// Writes generated/types.ts from model.json. `test/codegen.test.ts` fails when the committed
// file and a fresh generation differ.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { generateTypes } from "../src/codegen.js";
import type { Model } from "../src/model.js";

const MODEL_PATH = fileURLToPath(new URL("../model.json", import.meta.url));
const OUT_DIR = fileURLToPath(new URL("../generated/", import.meta.url));

const model = JSON.parse(await readFile(MODEL_PATH, "utf8")) as Model;
await mkdir(OUT_DIR, { recursive: true });
await writeFile(new URL("types.ts", `file://${OUT_DIR}`), generateTypes(model));
console.log("Wrote generated/types.ts");
