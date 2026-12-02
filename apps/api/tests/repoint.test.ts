/** `pnpm repoint` on Postgres: only tool versions and Hub links with old portal addresses change; a second run changes nothing. */
import { afterAll, beforeAll, expect, test } from "vitest";
import type { Tool } from "@mcpify/contracts";
import { dropDatabase, openDb, recreateDatabase, type DbHandle } from "../src/db/client.js";
import { hubRequests, tools } from "../src/db/schema.js";
import { portalRepointer, repointDatabase } from "../src/repoint-portals.js";
import { loadFixtures, seed } from "../src/seed.js";
import { Store } from "../src/store.js";
import { GOLDEN_APPLY } from "./helpers.js";

const DB = "mcpify_test_api_repoint";
const OLD = "https://scholarship.16-176-117-1.sslip.io";
const NEW = "https://scholarship.mcpifyscsr.xyz";
let h: DbHandle;

beforeAll(async () => {
  h = await openDb(await recreateDatabase(DB));
  const fx = loadFixtures((raw) => raw);
  await seed(new Store(h.db), fx);
  const golden = fx.tools.find((t) => t.id === GOLDEN_APPLY)!;
  const community: Tool = JSON.parse(JSON.stringify({ ...golden, id: "community-1", name: "track_my_application" }).replaceAll("http://localhost:5101", OLD));
  await new Store(h.db).upsertToolVersion(community);
  await h.db.insert(hubRequests).values({ id: "req-1", siteUrl: `${OLD}/`, title: "t", detail: "d", authorId: "u", reward: 10, status: "open" });
});

afterAll(async () => {
  await h.close();
  await dropDatabase(DB);
});

test("old and localhost scholarship addresses move to the current domain, once", async () => {
  const repoint = portalRepointer({ PORTAL_SCHOLARSHIP_URL: NEW });
  const first = await repointDatabase(h.db, repoint);
  expect(first.tools).toContain("track_my_application v1");
  expect(first.links).toBe(1);

  const rows = await h.db.select().from(tools);
  const text = JSON.stringify(rows.map((r) => r.json));
  expect(text).not.toContain(OLD);
  expect(text).not.toContain("http://localhost:5101");
  expect(JSON.stringify(rows.find((r) => r.id === "community-1")!.json)).toContain(NEW);
  expect((await h.db.select().from(hubRequests))[0]!.siteUrl).toBe(`${NEW}/`);

  expect(await repointDatabase(h.db, repoint)).toEqual({ tools: [], links: 0 });
});
