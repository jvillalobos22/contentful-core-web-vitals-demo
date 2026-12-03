import type { MigrationFunction } from "contentful-migration";

// A Metrics Section shows its numbers as a grid (every number at once) or as tabs (one number
// at a time, with how it was measured). Optional, so existing entries keep the grid.
const migration: MigrationFunction = (migration) => {
  const metrics = migration.editContentType("sectionMetrics");
  metrics.createField("layout", { name: "Layout", type: "Symbol", required: false, localized: false, validations: [{ in: ["grid", "tabs"] }] });
  metrics.changeFieldControl("layout", "builtin", "radio", { helpText: "grid = every number at once (default), tabs = one number at a time." });
};

export default migration;
