import type { SchemeListing } from "@mcpify/autopilot";
import type { BlobStore, Signer } from "@mcpify/storage";
import type { CascadeManager } from "./cascades.js";
import type { QaService } from "./hub/qa.js";
import type { HubService } from "./hub/service.js";
import type { HubStore } from "./hub/store.js";
import type { RunManager } from "./runs/run-manager.js";
import type { SealService } from "./seal/service.js";
import type { Watchdog } from "./watchdog.js";
import type { Store } from "./store.js";

/** Everything a route needs. */
//Hey this is a context
export interface Ctx {
  store: Store;
  blobs: BlobStore;
  signer: Signer;
  runs: RunManager;
  hub: HubStore;
  hubService: HubService;
  seal: SealService;
  cascades: CascadeManager;
  /** Listing-only schemes shown on the Radar (fixtures/schemes.json, demo data). */
  schemes: SchemeListing[];
  watchdog: Watchdog;
  qa: QaService;
}
