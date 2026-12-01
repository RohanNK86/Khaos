import { body, json } from "../../../../lib/route";
import { requestSource } from "../../../../lib/server";

export async function GET() {
  return json(async () => (await requestSource()).client.watchdog());
}

/** Run the canary now (dry runs only). */
export async function POST(req: Request) {
  const { toolId } = await body<{ toolId: string }>(req);
  return json(async () => (await requestSource()).client.watchdogCheck(typeof toolId === "string" ? toolId : undefined));
}
