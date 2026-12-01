import { planStep } from "@mcpify/autopilot";
import { personas } from "../../../../lib/fixtures";
import { labInject, labMutations, labReset, labState } from "../../../../lib/lab";
import { body, json } from "../../../../lib/route";
import { requestSource } from "../../../../lib/server";

const SCHOLARSHIP_TOOL = "apply_scholarship";

/** The portal's arena state (mutations on, injected text, decoy pressed?). */
export async function GET() {
  return json(() => labState());
}

/** Arena controls: toggle M11/M12, inject text, reset, or run the agent (a dry run of the scholarship tool as Ravi). */
export async function POST(req: Request) {
  const b = await body<{ action: string; mutation: string; on: boolean; text: string }>(req);
  return json(async () => {
    switch (b.action) {
      case "mutation":
        if (b.mutation !== "M11" && b.mutation !== "M12") throw new Error("only M11 and M12 belong to the arena");
        await labMutations(b.on ? [b.mutation] : [], b.on ? [] : [b.mutation]);
        return labState();
      case "inject":
        await labInject(String(b.text ?? "").slice(0, 2000));
        return labState();
      case "reset":
        await labReset();
        return labState();
      case "run": {
        const { client } = await requestSource();
        const tool = (await client.listTools({ status: "approved" })).find((t) => t.name === SCHOLARSHIP_TOOL);
        if (!tool) throw new Error("the scholarship tool is not approved");
        const ravi = personas().find((p) => p.id === "ravi");
        const plan = planStep(tool, ravi?.details ?? {});
        const run = await client.startRun({ toolId: tool.id, inputs: plan.inputs, dryRun: true });
        return { runId: run.id };
      }
      default:
        throw new Error(`unknown arena action ${b.action}`);
    }
  });
}
