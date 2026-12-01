import { body, json, stringMap } from "../../../../../lib/route";
import { requestSource } from "../../../../../lib/server";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  return json(async () => (await requestSource()).client.getCascadeRun(id));
}

/** Details the person typed for what the cascade is missing. */
export async function POST(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const { details } = await body<{ details: unknown }>(req);
  return json(async () => {
    const { client } = await requestSource();
    await client.continueCascade(id, stringMap(details));
    return client.getCascadeRun(id);
  });
}
