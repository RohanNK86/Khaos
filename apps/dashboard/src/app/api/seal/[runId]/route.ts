import { body, json } from "../../../../lib/route";
import { requestSource } from "../../../../lib/server";

type Ctx = { params: Promise<{ runId: string }> };

/** WebAuthn options whose challenge is the run's preview digest. */
export async function GET(_req: Request, ctx: Ctx) {
  const { runId } = await ctx.params;
  return json(async () => (await requestSource()).client.sealOptions(runId));
}

/** The passkey assertion (or the fallback code); the API verifies it over the current digest before anything is sent. */
export async function POST(req: Request, ctx: Ctx) {
  const { runId } = await ctx.params;
  const assertion = await body<Record<string, unknown>>(req);
  return json(async () => (await requestSource()).client.seal(runId, assertion));
}
