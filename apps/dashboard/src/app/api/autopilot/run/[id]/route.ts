import { body, json } from "../../../../../lib/route";
import { requestSource } from "../../../../../lib/server";

/** Answer a run's current need (a value, or approve=false to cancel). approve=true on a sealed step is refused by the API. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const b = await body<{ approve: boolean; value: string }>(req);
  return json(async () =>
    (await requestSource()).client.answerRun(id, {
      ...(typeof b.approve === "boolean" ? { approve: b.approve } : {}),
      ...(typeof b.value === "string" ? { value: b.value } : {}),
    }),
  );
}
