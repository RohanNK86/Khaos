/** Next 16 Proxy (formerly Middleware): serves the Hub as its own site on HUB_HOST. Rules: lib/hub-host.ts. */
import { NextResponse, type NextRequest } from "next/server";
import { HUB_ONLY_COOKIE, HUB_VIEW_HEADER, hubRoute, ownerDashboardUrl, publicOrigin } from "./lib/hub-host";
import { recordEvent } from "./lib/metrics";

/** Random per-browser id so /observability can count active users (no personal data). */
const VISITOR_COOKIE = "mcpify_visitor";

export function proxy(request: NextRequest): NextResponse {
  const url = request.nextUrl;
  const visitor = request.cookies.get(VISITOR_COOKIE)?.value ?? crypto.randomUUID();
  // link prefetches are not user activity
  if (!request.headers.has("next-router-prefetch")) {
    recordEvent({ t: Date.now(), service: "dashboard", method: request.method, path: url.pathname.slice(0, 120), status: null, ms: null, client: visitor.slice(0, 10) });
  }
  const route = hubRoute({
    host: request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? url.host,
    pathname: url.pathname,
    search: url.search,
    hubHost: process.env.HUB_HOST,
    standalone: url.searchParams.get("standalone"),
    cookie: request.cookies.get(HUB_ONLY_COOKIE)?.value,
    ownerBase: process.env.DASHBOARD_URL ? ownerDashboardUrl() : undefined,
  });
  if (route.redirect) return withVisitor(NextResponse.redirect(new URL(route.redirect, publicOrigin(request.headers, request.url))), request, visitor);

  const headers = new Headers(request.headers);
  headers.delete(HUB_VIEW_HEADER);
  if (route.view) headers.set(HUB_VIEW_HEADER, route.view);
  const res = route.rewrite
    ? NextResponse.rewrite(new URL(route.rewrite, request.url), { request: { headers } })
    : NextResponse.next({ request: { headers } });
  if (route.cookie === "set") res.cookies.set(HUB_ONLY_COOKIE, "1", { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 30 });
  if (route.cookie === "clear") res.cookies.set(HUB_ONLY_COOKIE, "", { path: "/", maxAge: 0 });
  return withVisitor(res, request, visitor);
}

function withVisitor(res: NextResponse, request: NextRequest, visitor: string): NextResponse {
  if (!request.cookies.has(VISITOR_COOKIE)) res.cookies.set(VISITOR_COOKIE, visitor, { path: "/", sameSite: "lax", httpOnly: true, maxAge: 60 * 60 * 24 * 30 });
  return res;
}

export const config = {
  // pages only: not Next's assets, the dashboard's own API routes or files with an extension
  matcher: ["/((?!_next/|api/|favicon.ico|.*\\.[a-zA-Z0-9]+$).*)"],
};
