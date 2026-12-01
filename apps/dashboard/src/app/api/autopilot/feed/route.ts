import { attackLog } from "../../../../lib/autopilot";
import { json } from "../../../../lib/route";
import { requestSource } from "../../../../lib/server";

/** Mission Control's right column: attack log, receipt chain, portal weather. */
export async function GET() {
  return json(async () => {
    const { client, mock } = await requestSource();
    const [runs, receipts, chain, weather, tools] = await Promise.all([
      client.listRuns({ limit: 30 }), client.listReceipts(5), client.verifyChain(), client.watchdog(), client.listTools(),
    ]);
    const titles = new Map(tools.map((t) => [t.id, t.title]));
    return {
      mock,
      attacks: attackLog(runs).slice(0, 12),
      receipts: receipts.map((r) => ({ id: r.id, tool: titles.get(r.toolId) ?? r.toolId, issuedAt: r.issuedAt, prevHash: r.prevHash, sealed: !!r.sealCredentialId })),
      chain,
      weather,
    };
  });
}
