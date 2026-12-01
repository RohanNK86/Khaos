import { body, json, stringMap } from "../../../../lib/route";
import { requestSource } from "../../../../lib/server";

/** Life event: match the sentence to a cascade and start it with the person's details. */
export async function POST(req: Request) {
  const b = await body<{ text: string; details: unknown; dryRun: boolean }>(req);
  return json(async () => {
    const { client } = await requestSource();
    const m = await client.matchCascade(String(b.text ?? ""));
    if (!m.cascade) return { matched: false as const, confidence: m.confidence };
    const run = await client.startCascade(m.cascade.id, stringMap(b.details), b.dryRun === true);
    return { matched: true as const, cascade: m.cascade, confidence: m.confidence, cascadeRunId: run.id };
  });
}
