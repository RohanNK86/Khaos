import { json } from "../../../../lib/route";
import { requestSource } from "../../../../lib/server";

export async function GET() {
  return json(async () => (await requestSource()).client.sealStatus());
}
