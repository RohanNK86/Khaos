import { planStep } from "@mcpify/autopilot";
import { body, json, stringMap } from "../../../../lib/route";
import { requestSource } from "../../../../lib/server";

/** "Fill and review": a dry run of one tool prefilled from the details (nothing is sent). */
export async function POST(req: Request) {
  const b = await body<{ toolId: string; details: unknown }>(req);
  return json(async () => {
    const { client } = await requestSource();
    const tool = await client.getTool(String(b.toolId ?? ""));
    const plan = planStep(tool, stringMap(b.details));
    if (plan.missing.length) return { missing: plan.missing };
    const run = await client.startRun({ toolId: tool.id, inputs: plan.inputs, dryRun: true });
    return { runId: run.id, status: run.status };
  });
}
