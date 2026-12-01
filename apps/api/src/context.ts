import type { BlobStore, Signer } from "@mcpify/storage";
import type { QaService } from "./hub/qa.js";
import type { HubService } from "./hub/service.js";
import type { HubStore } from "./hub/store.js";
import type { RunManager } from "./runs/run-manager.js";
import type { Store } from "./store.js";

/** Everything a route needs. */
export interface Ctx {
  store: Store;
  blobs: BlobStore;
  signer: Signer;
  runs: RunManager;
  hub: HubStore;
  hubService: HubService;
  qa: QaService;
}
