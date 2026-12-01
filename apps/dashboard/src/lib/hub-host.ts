/**
 * The Hub as its own site (01-CONTRACTS §22). Pure routing decisions, used by `src/proxy.ts` and unit-tested.
 * - On the hub host (`HUB_HOST`, e.g. hub.example.org): `/` shows the Hub, owner pages redirect to the owner dashboard,
 *   and the owner navigation is hidden.
 * - Locally: `http://localhost:3000/hub?standalone=1` turns on the same Hub-only view (remembered in a cookie) for
 *   `/hub` pages; `?standalone=0` turns it off. Owner pages keep their navigation.
 */
export const HUB_ONLY_COOKIE = "mcpify_hub_only";
/** Request header set by the proxy for the root layout: "host" (on the hub host) or "standalone" (local hub-only view). */
export const HUB_VIEW_HEADER = "x-mcpify-hub-view";

export type HubView = "host" | "standalone";

export interface HubRouteInput {
  host: string;
  pathname: string;
  search?: string;
  /** `HUB_HOST`. */
  hubHost?: string;
  /** `?standalone=` value, if present. */
  standalone?: string | null;
  /** Value of the HUB_ONLY_COOKIE. */
  cookie?: string;
  /** Owner dashboard base URL (redirect target for owner pages on the hub host). */
  ownerBase?: string;
}

export interface HubRoute {
  view?: HubView;
  rewrite?: string;
  redirect?: string;
  cookie?: "set" | "clear";
}

const bareHost = (h: string) => h.trim().toLowerCase().replace(/:\d+$/, "");

export function isHubPath(pathname: string): boolean {
  return pathname === "/hub" || pathname.startsWith("/hub/");
}

export function isHubHost(host: string, hubHost?: string): boolean {
  return Boolean(hubHost) && bareHost(host) === bareHost(hubHost!);
}

export function hubRoute(i: HubRouteInput): HubRoute {
  if (isHubHost(i.host, i.hubHost)) {
    if (i.pathname === "/") return { view: "host", rewrite: "/hub" };
    if (isHubPath(i.pathname)) return { view: "host" };
    const owner = i.ownerBase && !isHubHost(new URL(i.ownerBase).host, i.hubHost) ? i.ownerBase.replace(/\/+$/, "") : "";
    return { redirect: owner ? `${owner}${i.pathname}${i.search ?? ""}` : "/hub" };
  }
  const cookie = i.standalone === "1" ? "set" : i.standalone === "0" ? "clear" : undefined;
  const on = i.standalone === "1" || (i.standalone !== "0" && i.cookie === "1");
  return { ...(on ? { view: "standalone" as const } : {}), ...(cookie ? { cookie } : {}) };
}

/** Hub-only header (no owner navigation) for this path? */
export function hubOnly(view: HubView | undefined, pathname: string): boolean {
  return view === "host" || (view === "standalone" && isHubPath(pathname));
}

/**
 * The origin the browser used. Behind a proxy (Caddy on the deployed box) Next's `request.url` says
 * `localhost:3000`, so absolute redirects are built from the forwarded host and scheme instead.
 */
export function publicOrigin(headers: Headers, requestUrl: string): string {
  const first = (name: string) => headers.get(name)?.split(",")[0]?.trim() || undefined;
  const fallback = new URL(requestUrl);
  const host = first("x-forwarded-host") ?? first("host") ?? fallback.host;
  const proto = first("x-forwarded-proto") ?? fallback.protocol.replace(/:$/, "");
  return `${proto}://${host}`;
}

/** The owner dashboard as browsers see it (`DASHBOARD_URL`, default localhost). */
export function ownerDashboardUrl(env: { DASHBOARD_URL?: string } = { DASHBOARD_URL: process.env.DASHBOARD_URL }): string {
  return (env.DASHBOARD_URL || "http://localhost:3000").replace(/\/+$/, "");
}
