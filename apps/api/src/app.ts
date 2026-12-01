import { join } from "node:path";
import cors from "@fastify/cors";
import Fastify, { type FastifyInstance } from "fastify";
import { FsBlobStore, LocalEd25519Signer, type BlobStore, type Signer } from "@mcpify/storage";
import type { Ctx } from "./context.js";
import { openDb } from "./db/client.js";
import { installErrorHandling } from "./http.js";
import { QaService } from "./hub/qa.js";
import { HubService } from "./hub/service.js";
import { HubStore } from "./hub/store.js";
import { DATA, p } from "./paths.js";
import { CascadeManager } from "./cascades.js";
import { agentRoutes } from "./routes/agent.js";
import { autopilotRoutes } from "./routes/autopilot.js";
import { blobRoutes } from "./routes/blobs.js";
import { helpRoutes } from "./routes/help.js";
import { hubRoutes } from "./routes/hub.js";
import { receiptRoutes } from "./routes/receipts.js";
import { registryRoutes } from "./routes/registry.js";
import { repairRoutes } from "./routes/repairs.js";
import { runRoutes } from "./routes/runs.js";
import { sealRoutes } from "./routes/seal.js";
import { staticRoutes } from "./routes/static.js";
import { RunManager } from "./runs/run-manager.js";
import { setRepairHandler } from "./runs/repair-hook.js";
import { createSelfRepairHandler } from "./runs/self-repair.js";
import { PgSealRepo } from "./seal/pg-repo.js";
import { SealService, sealConfigFromEnv, type SealConfig } from "./seal/service.js";
import { loadAutopilotFixtures, seedIfEmpty, type AutopilotFixtures, type Fixtures } from "./seed.js";
import { Store } from "./store.js";
import { Watchdog } from "./watchdog.js";

export interface ApiOptions {
  databaseUrl?: string;
  blobs?: BlobStore;
  signer?: Signer;
  /** Chromium without a window (default: env HEADLESS=1). */
  headless?: boolean;
  showActions?: boolean;
  logger?: boolean;
  /** Fixtures used when the tools table is empty (default: fixtures/). */
  fixtures?: () => Fixtures;
  mcpifyJsPath?: string;
  /** Repair failed steps inside live runs (default on; env MCPIFY_SELF_REPAIR=0 turns it off). */
  selfRepair?: boolean;
  /** Hub: start a health check right after publish/fix (default on; tests call it themselves). */
  hubAutoCheck?: boolean;
  /** Human Seal settings (default: from env HUMAN_SEAL, HUMAN_SEAL_FALLBACK, SEAL_RP_ID, SEAL_ORIGIN, DASHBOARD_URL). */
  seal?: Partial<SealConfig>;
  /** Cascades and listing-only schemes (default: fixtures/cascades, fixtures/schemes.json). */
  autopilot?: () => AutopilotFixtures;
  /** Portal Watchdog timer (ms; default 0 = off). The real server sets it from WATCHDOG_INTERVAL_MS. */
  watchdogIntervalMs?: number;
  /** Hub explainer videos: scene length factor (tests use a small value). */
  //Hubs here are added
  explainerSpeed?: number; 
}

export interface Api {
  app: FastifyInstance;
  ctx: Ctx;
  close(): Promise<void>;
}

/** Build the HTTP API on an existing context (tests can pass their own). */
export async function buildApp(ctx: Ctx, opts: Pick<ApiOptions, "logger" | "mcpifyJsPath"> = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: opts.logger ?? false, bodyLimit: 10 * 1024 * 1024 });
  await app.register(cors, { origin: "*" });
  installErrorHandling(app);
  registryRoutes(app, ctx);
  runRoutes(app, ctx);
  sealRoutes(app, ctx);
  autopilotRoutes(app, ctx);
  receiptRoutes(app, ctx);
  repairRoutes(app, ctx);
  await blobRoutes(app, ctx);
  hubRoutes(app, ctx);
  agentRoutes(app);
  helpRoutes(app);
  staticRoutes(app, opts.mcpifyJsPath);
  return app;
}

/** Connect to Postgres, migrate, seed if empty, and build the app. */
export async function createApi(opts: ApiOptions = {}): Promise<Api> {
  const handle = await openDb(opts.databaseUrl);
  const store = new Store(handle.db);
  await seedIfEmpty(store, opts.fixtures);
  const blobs = opts.blobs ?? new FsBlobStore(process.env.BLOB_DIR ? p(process.env.BLOB_DIR) : join(DATA, "blobs"));
  const signer = opts.signer ?? new LocalEd25519Signer(process.env.KEY_DIR ? p(process.env.KEY_DIR) : join(DATA, "keys"));
  const headless = opts.headless ?? process.env.HEADLESS === "1";
  const seal = new SealService({ ...sealConfigFromEnv(), ...opts.seal }, new PgSealRepo(handle.db));
  const runs = new RunManager({ store, blobs, signer, headless, showActions: opts.showActions, humanSeal: seal.config.enabled, sealUrl: (id) => seal.sealUrl(id) });
  const hub = new HubStore(handle.db);
  const auto = (opts.autopilot ?? (() => loadAutopilotFixtures()))();
  const cascades = new CascadeManager({ store, runs, cascades: auto.cascades });
  // canaries run in their own headless browser (never on the demo screen); every canary is a dry run
  const canaryRuns = new RunManager({ store, blobs, signer, headless: true, showActions: false, humanSeal: false });
  const watchdog = new Watchdog({ store, runs: canaryRuns, canaries: auto.canaries, realSites: process.env.WATCHDOG_REAL_SITES === "1" });
  watchdog.startTimer(opts.watchdogIntervalMs ?? 0);
  const ctx: Ctx = {
    store, blobs, signer, runs, hub, hubService: new HubService(store, hub, runs, opts.hubAutoCheck ?? true),
    qa: new QaService(store, hub, blobs, opts.explainerSpeed ?? 1),
    seal, cascades, schemes: auto.schemes, watchdog,
  };
  if (opts.selfRepair ?? process.env.MCPIFY_SELF_REPAIR !== "0") setRepairHandler(createSelfRepairHandler(store, blobs));
  const app = await buildApp(ctx, opts);
  return {
    app,
    ctx,
    async close() {
      await app.close();
      watchdog.stop();
      await canaryRuns.close();
      await runs.close();
      await handle.close();
    },
  };
}
