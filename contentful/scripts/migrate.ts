// Applies migrations/NNNN-*.ts to a Contentful environment, in order, skipping the ones the
// environment already reflects.
//
//   npm run migrate            apply what is missing
//   npm run migrate -- --plan  print what would run, change nothing
//
// Needs CONTENTFUL_SPACE_ID, CONTENTFUL_MANAGEMENT_TOKEN and optionally CONTENTFUL_ENVIRONMENT
// (default master). The rule for "already applied" is in planMigrations (src/migrate-plan.ts).
import { parseArgs } from "node:util";
import { createClient } from "contentful-management";
import { runMigration } from "contentful-migration";
import { planMigrations } from "../src/migrate-plan.js";
import { loadMigrations } from "../src/record.js";

const { values: flags } = parseArgs({ options: { plan: { type: "boolean", default: false } } });

const env = (name: string, fallback?: string): string => {
  const value = process.env[name] ?? fallback;
  if (!value) {
    console.error(`Set ${name}. See contentful/README.md.`);
    process.exit(2);
  }
  return value;
};

const spaceId = env("CONTENTFUL_SPACE_ID");
const environmentId = env("CONTENTFUL_ENVIRONMENT", "master");
const accessToken = env("CONTENTFUL_MANAGEMENT_TOKEN");

const cma = createClient({ accessToken }, { type: "plain", defaults: { spaceId, environmentId } });
const live = (await cma.contentType.getMany({ query: { limit: 1000 } })).items;
const migrations = await loadMigrations();
const plan = planMigrations(migrations, live);

for (const step of plan) console.log(`${step.id}: ${step.action}${step.reason ? ` (${step.reason})` : ""}`);

const blocked = plan.find((s) => s.action === "blocked");
if (blocked) {
  console.error(`Stopped at ${blocked.id}. Fix the environment by hand or in a new migration, then rerun.`);
  process.exit(1);
}
if (flags.plan) process.exit(0);

for (const step of plan.filter((s) => s.action === "run")) {
  const migration = migrations.find((m) => m.id === step.id)!;
  console.log(`Running ${step.id} on ${spaceId}/${environmentId}`);
  await runMigration({ migrationFunction: migration.run, spaceId, environmentId, accessToken, yes: true });
}
console.log("Content model is up to date.");
