import { defineConfig, devices } from "@playwright/test";

// e2e runs against the built static export (npm run build first), served like S3 + CloudFront would.
// Run only as: flock /tmp/contentful-demo-heavy.lock npm run e2e
const PORT = 4310;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: "retain-on-failure" },
  projects: [
    { name: "mobile-chromium", use: { ...devices["Pixel 7"] } },
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    command: `node e2e/serve.mjs ${PORT}`,
    url: `http://127.0.0.1:${PORT}/lab/`,
    reuseExistingServer: false,
  },
});
