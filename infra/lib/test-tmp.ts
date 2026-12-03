import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Every App a test builds writes a cloud assembly at construction, and testApp() writes a
// stand-in site dir. Both go under one directory that this Vitest globalSetup creates
// before the workers start (they inherit the env var) and removes when the run ends.
const ENV = "LAB_INFRA_TEST_TMP";

export default function setup() {
  process.env[ENV] = mkdtempSync(join(tmpdir(), "lab-infra-test-"));
  return () => rmSync(process.env[ENV]!, { recursive: true, force: true });
}

/** A fresh directory under the run's temp root (the OS temp dir if run without the setup). */
export function testTmpDir(prefix: string): string {
  const root = process.env[ENV] ?? tmpdir();
  mkdirSync(root, { recursive: true });
  return mkdtempSync(join(root, prefix));
}
