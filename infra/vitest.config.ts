import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Test files share one module cache, so aws-cdk-lib loads once per worker, not once
    // per file (copied from the workout tracker's infra, where it cut the suite ~3x).
    // Safe while no infra test mocks modules or writes process.env: each builds its own App.
    isolate: false,
  },
});
