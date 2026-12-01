import { body, json } from "../../../../lib/route";
import { requestSource } from "../../../../lib/server";

/** Set or change the seal password. The API keeps only a salted hash; nothing here logs the body. */
export async function POST(req: Request) {
  const { password, currentPassword } = await body<{ password: string; currentPassword?: string }>(req);
  return json(async () => (await requestSource()).client.sealSetPassword({ password: String(password ?? ""), ...(currentPassword ? { currentPassword: String(currentPassword) } : {}) }));
}
