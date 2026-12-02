/**
 * pnpm --filter @mcpify/api repoint — after a domain change, point saved data at the current demo portals.
 * Rewrites old portal addresses (e.g. https://buspass.16-176-117-1.sslip.io, http://localhost:5103) to PORTAL_*_URL in:
 * every tool version (steps, startUrl) and the site links of Hub requests and questions.
 * Runs, receipts (signed), recordings and the audit log are history and stay as they were. Safe to run twice.
 */
import { and, eq, isNotNull } from "drizzle-orm";
import { pathToFileURL } from "node:url";
import type { Tool } from "@mcpify/contracts";
import { openDb, type Db } from "./db/client.js";
import { hubQuestions, hubRequests, tools } from "./db/schema.js";
import { loadEnv } from "./paths.js";
import { portalUrlRewrite } from "./seed.js";

const PORTAL_KEYS = ["PORTAL_SCHOLARSHIP_URL", "PORTAL_FEES_URL", "PORTAL_BUSPASS_URL", "PORTAL_SHOP_URL"] as const;

/** Replaces `https://<slug>.<any other host>` with the current portal origin, plus the localhost fixture origins. */
export function portalRepointer(env: NodeJS.ProcessEnv = process.env): (text: string) => string {
  const targets = PORTAL_KEYS.flatMap((k) => (env[k] ? [new URL(env[k]!)] : []));
  const local = portalUrlRewrite(env);
  return (text) =>
    targets.reduce((s, t) => {
      const slug = t.hostname.split(".")[0]!;
      const old = new RegExp(`https?://${slug}\\.[A-Za-z0-9-]+(?:\\.[A-Za-z0-9-]+)+(?::\\d+)?`, "g");
      return s.replace(old, (m) => (new URL(m).host === t.host ? m : t.origin));
    }, local(text));
}

/** Rewrites every tool version and Hub site link with `repoint`; returns what changed. */
export async function repointDatabase(db: Db, repoint: (text: string) => string): Promise<{ tools: string[]; links: number }> {
  const fixed: string[] = [];
  for (const row of await db.select().from(tools)) {
    const before = JSON.stringify(row.json);
    const after = repoint(before);
    if (after === before) continue;
    await db.update(tools).set({ json: JSON.parse(after) as Tool }).where(and(eq(tools.id, row.id), eq(tools.version, row.version)));
    fixed.push(`${row.name} v${row.version}`);
  }
  let links = 0;
  for (const r of await db.select().from(hubRequests)) {
    const url = repoint(r.siteUrl);
    if (url !== r.siteUrl) await db.update(hubRequests).set({ siteUrl: url }).where(eq(hubRequests.id, r.id)).then(() => links++);
  }
  for (const q of await db.select().from(hubQuestions).where(isNotNull(hubQuestions.siteUrl))) {
    const url = repoint(q.siteUrl!);
    if (url !== q.siteUrl) await db.update(hubQuestions).set({ siteUrl: url }).where(eq(hubQuestions.id, q.id)).then(() => links++);
  }
  return { tools: fixed, links };
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  loadEnv();
  const { db, close } = await openDb();
  const r = await repointDatabase(db, portalRepointer());
  await close();
  console.log(`[repoint] tools fixed: ${r.tools.length ? r.tools.join(", ") : "none"}; Hub links fixed: ${r.links}`);
}
