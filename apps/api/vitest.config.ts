import { defineConfig } from "vitest/config";

// Every DB test file creates and force-drops its own database; Postgres serializes those, so under `pnpm -r test`
// (all packages at once, as CI runs it) a setup or teardown hook can wait well past vitest's 10 s default.
export default defineConfig({ test: { hookTimeout: 60_000 } });
