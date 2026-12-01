import { body, json } from "../../../../../lib/route";
import { requestSource } from "../../../../../lib/server";

type Ctx = { params: Promise<{ runId: string }> };

/** Approve with the seal password over the digest the person saw; the API checks it is still the run's current digest. */
export async function POST(req: Request, ctx: Ctx) {
  const { runId } = await ctx.params;
  const { password, digest } = await body<{ password: string; digest: string }>(req);
  return json(async () => (await requestSource()).client.sealWithPassword(runId, { password: String(password ?? ""), digest: String(digest ?? "") }));
}
