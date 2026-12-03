import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Creates and removes the temp dir every test App and stand-in site dir is written to.
    globalSetup: ["./lib/test-tmp.ts"],
    // Test files share one module cache, so aws-cdk-lib loads once per worker, not once
    // per file (copied from the workout tracker's infra, where it cut the suite ~3x).
    // Safe while no infra test mocks modules or writes process.env: each builds its own App.
    isolate: false,
    // A full-app synth takes ~5 s alone and over 10 s while other builds load the machine.
    testTimeout: 30_000,
  },
});
