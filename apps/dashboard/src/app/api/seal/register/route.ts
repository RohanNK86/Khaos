import { body, json } from "../../../../lib/route";
import { requestSource } from "../../../../lib/server";

/** Passkey registration: GET = options for the browser, POST = the browser's registration response. */
export async function GET() {
  return json(async () => (await requestSource()).client.sealRegisterOptions("demo"));
}

export async function POST(req: Request) {
  const response = await body<Record<string, unknown>>(req);
  return json(async () => (await requestSource()).client.sealRegisterVerify(response));
}
