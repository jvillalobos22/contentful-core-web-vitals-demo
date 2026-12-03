// Runs the mock Contentful GraphQL API on a fixed port until SIGTERM, then writes its request stats.
//   npx tsx test/contentful-graphql/serve.ts --port 4010 --latency 150 --stats /tmp/stats.json
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { fixtureSpace } from "../../src/content/fixtures/space";
import { startMockContentful } from "./server";

const { values } = parseArgs({
  options: { port: { type: "string", default: "4010" }, latency: { type: "string", default: "0" }, stats: { type: "string" } },
});
const server = await startMockContentful(
  fixtureSpace,
  { deliveryToken: "mock-delivery-token", previewToken: "mock-preview-token", latencyMs: Number(values.latency) },
  Number(values.port),
);
console.log(`mock Contentful GraphQL API at ${server.endpoint} (latency ${values.latency} ms)`);

const stop = async () => {
  await server.close();
  if (values.stats) writeFileSync(values.stats, `${JSON.stringify(server.stats, null, 2)}\n`);
  console.log(JSON.stringify(server.stats));
  process.exit(0);
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
