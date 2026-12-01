import { body, json, stringMap } from "../../../../lib/route";
import { requestSource } from "../../../../lib/server";

/** Radar for the given details. The details are passed through to the API and never logged or stored here. */
export async function POST(req: Request) {
  const { details } = await body<{ details: unknown }>(req);
  return json(async () => (await requestSource()).client.radar(stringMap(details)));
}
