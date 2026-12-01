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
/*
Technical feasibility
- EC2 Ubuntu server — stable cloud host
- Docker containers — API, MCP, dashboard, portals run separately
- Elastic IP + domain — fixed public access
- HTTPS / TLS — secure website access
- Amazon Bedrock — managed Claude AI, no model hosting
- S3 storage — web-recording JSON, evidence, receipts
- PostgreSQL / RDS roadmap — workflow and audit data
- MCP architecture — AI safely uses verified website tools
- Voice + WhatsApp + web — multi-channel access
- Self-healing — detects small website layout changes
Reliability
- Docker restart policy — service restarts if it crashes
- Health checks — detects unhealthy services
- Watchdog every 5 minutes — fake-data dry-run checks
- Rules first, LLM second — safe repair approach
- Sandbox validation — test a repair before applying
- Human approval — no blind form submission
- Audit trail — every action and receipt is recorded
- S3 backup — evidence is stored separately
- CloudWatch logs — error monitoring and alerts
- IAM permissions — secure access, no exposed keys
*/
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
