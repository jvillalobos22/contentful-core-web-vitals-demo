// Writes model.json from the migrations, with no network.
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { loadMigrations, recordModel, serializeModel } from "../src/record.js";

const MODEL_PATH = fileURLToPath(new URL("../model.json", import.meta.url));

const { model } = recordModel(await loadMigrations());
await writeFile(MODEL_PATH, serializeModel(model));
console.log(`Wrote ${model.contentTypes.length} content types to model.json`);
