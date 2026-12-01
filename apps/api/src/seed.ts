import { pathToFileURL } from "node:url";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CascadeSchema, SiteSchema, ToolSchema, type Cascade, type Site, type Tool } from "@mcpify/contracts";
import { parseSchemes, type SchemeListing } from "@mcpify/autopilot";
import { openDb } from "./db/client.js";
import { loadEnv, p } from "./paths.js";
import { Store } from "./store.js";

export interface Fixtures {
  sites: Site[];
  tools: Tool[];
}

const LOCAL_PORTALS = [
  ["http://localhost:5101", "PORTAL_SCHOLARSHIP_URL"],
  ["http://localhost:5102", "PORTAL_FEES_URL"],
  ["http://localhost:5103", "PORTAL_BUSPASS_URL"],
  ["http://localhost:5104", "PORTAL_SHOP_URL"],
] as const;

/**
 * Deployed demo portals: the fixtures say http://localhost:5101-5103; PORTAL_SCHOLARSHIP_URL / PORTAL_FEES_URL /
 * PORTAL_BUSPASS_URL / PORTAL_SHOP_URL (e.g. https://scholarship.example.xyz) replace them. Unset (laptops) = unchanged.
 */
export function portalUrlRewrite(env: NodeJS.ProcessEnv = process.env): (raw: string) => string {
  const map = LOCAL_PORTALS.flatMap(([local, key]) => (env[key] ? [[local, env[key]!.replace(/\/+$/, "")] as const] : []));
  return (raw) => map.reduce((s, [from, to]) => s.replaceAll(from, to), raw);
}

/** Read fixtures/sites.json and fixtures/tools/*.json. `rewrite` may edit the raw text (default: portalUrlRewrite; tests retarget ports). */
export function loadFixtures(rewrite: (raw: string) => string = portalUrlRewrite(), root = p("fixtures")): Fixtures {
  const sitesFile = join(root, "sites.json");
  const sites = existsSync(sitesFile) ? (JSON.parse(rewrite(readFileSync(sitesFile, "utf8"))) as unknown[]).map((s) => SiteSchema.parse(s)) : [];
  const toolDir = join(root, "tools");
  const tools: Tool[] = [];
  for (const f of existsSync(toolDir) ? readdirSync(toolDir).filter((x) => x.endsWith(".json")) : []) {
    const parsed = ToolSchema.safeParse(JSON.parse(rewrite(readFileSync(join(toolDir, f), "utf8"))));
    if (parsed.success) tools.push(parsed.data);
    else console.error(`[seed] skipping invalid tool ${f}: ${parsed.error.issues[0]?.message}`);
  }
  return { sites, tools };
}

export interface AutopilotFixtures {
  cascades: Cascade[];
  /** Listing-only schemes for the Radar (demo data). */
  schemes: SchemeListing[];
  /** Known-good demo canary inputs per MCP tool name (fixtures/canaries.json). */
  canaries: Record<string, Record<string, unknown>>;
}

/** fixtures/cascades/*.json (validated with CascadeSchema) and fixtures/schemes.json. */
export function loadAutopilotFixtures(root = p("fixtures")): AutopilotFixtures {
  const dir = join(root, "cascades");
  const cascades = (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")) : []).flatMap((f) => {
    const parsed = CascadeSchema.safeParse(JSON.parse(readFileSync(join(dir, f), "utf8")));
    if (parsed.success) return [parsed.data];
    console.error(`[seed] skipping invalid cascade ${f}: ${parsed.error.issues[0]?.message}`);
    return [];
  });
  const schemesFile = join(root, "schemes.json");
  const schemes = existsSync(schemesFile) ? parseSchemes(JSON.parse(readFileSync(schemesFile, "utf8"))) : [];
  const canariesFile = join(root, "canaries.json");
  const canaries = existsSync(canariesFile) ? ((JSON.parse(readFileSync(canariesFile, "utf8")) as { tools?: Record<string, Record<string, unknown>> }).tools ?? {}) : {};
  return { cascades, schemes, canaries };
}

/** Idempotent: upsert sites by id and tool versions by (id, version); stored tool statuses are kept. */
export async function seed(store: Store, fx: Fixtures): Promise<{ sites: number; tools: number }> {
  for (const site of fx.sites) await store.putSite(site);
  const known = new Set((await store.listSites()).map((s) => s.id));
  let tools = 0;
  for (const tool of fx.tools) {
    if (!known.has(tool.siteId)) {
      console.error(`[seed] skipping ${tool.name}: unknown site ${tool.siteId}`);
      continue;
    }
    await store.upsertToolVersion(tool);
    tools++;
  }
  return { sites: fx.sites.length, tools };
}

/** Startup: seed only when there are no tools at all. */
export async function seedIfEmpty(store: Store, fx: () => Fixtures = () => loadFixtures()): Promise<boolean> {
  if ((await store.countTools()) > 0) return false;
  const r = await seed(store, fx());
  console.log(`[api] empty database: seeded ${r.sites} site(s) and ${r.tools} tool(s) from fixtures/`);
  return true;
}

/** True when this file is the entry point (pathToFileURL: also correct on Windows). */
const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  loadEnv();
  const { db, close } = await openDb();
  const r = await seed(new Store(db), loadFixtures());
  console.log(`[seed] upserted ${r.sites} site(s) and ${r.tools} tool(s)`);
  await close();
}
