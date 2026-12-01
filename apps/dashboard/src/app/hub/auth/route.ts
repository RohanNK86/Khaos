/** GitHub sign-in lands here with a one-time ticket from the API; we swap it for a session cookie. */
import { NextResponse, type NextRequest } from "next/server";
import { HUB_COOKIE, HUB_COOKIE_OPTS, hub } from "../../../lib/hub";
import { publicOrigin } from "../../../lib/hub-host";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const ticket = req.nextUrl.searchParams.get("ticket");
  const origin = publicOrigin(req.headers, req.url);
  try {
    if (!ticket) throw new Error("missing sign-in ticket");
    const { token } = await hub.exchange(ticket);
    const res = NextResponse.redirect(new URL("/hub/me", origin));
    res.cookies.set(HUB_COOKIE, token, HUB_COOKIE_OPTS);
    return res;
  } catch (e) {
    const url = new URL("/hub/login", origin);
    url.searchParams.set("error", e instanceof Error ? e.message : "sign-in failed");
    return NextResponse.redirect(url);
  }
}
