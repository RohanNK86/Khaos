import { describe, expect, it } from "vitest";
import { hubOnly, hubRoute, isHubHost, ownerDashboardUrl, publicOrigin } from "./hub-host";

const HUB = "hub.example.org";

describe("hub host routing", () => {
  it("matches the hub host without port or case", () => {
    expect(isHubHost("HUB.example.org:443", HUB)).toBe(true);
    expect(isHubHost("app.example.org", HUB)).toBe(false);
    expect(isHubHost("localhost:3000", undefined)).toBe(false);
  });

  it("shows the Hub at / on the hub host and keeps /hub pages", () => {
    expect(hubRoute({ host: HUB, hubHost: HUB, pathname: "/" })).toEqual({ view: "host", rewrite: "/hub" });
    expect(hubRoute({ host: HUB, hubHost: HUB, pathname: "/hub/tools/x" })).toEqual({ view: "host" });
  });

  it("sends owner pages on the hub host to the owner dashboard", () => {
    expect(hubRoute({ host: HUB, hubHost: HUB, pathname: "/sites", search: "?a=1", ownerBase: "https://app.example.org/" })).toEqual({
      redirect: "https://app.example.org/sites?a=1",
    });
    expect(hubRoute({ host: HUB, hubHost: HUB, pathname: "/tools" })).toEqual({ redirect: "/hub" });
    // never redirect back to itself
    expect(hubRoute({ host: HUB, hubHost: HUB, pathname: "/tools", ownerBase: `https://${HUB}` })).toEqual({ redirect: "/hub" });
  });

  it("local standalone view: ?standalone=1 sets the cookie, =0 clears it", () => {
    expect(hubRoute({ host: "localhost:3000", hubHost: HUB, pathname: "/hub", standalone: "1" })).toEqual({ view: "standalone", cookie: "set" });
    expect(hubRoute({ host: "localhost:3000", pathname: "/hub/me", cookie: "1" })).toEqual({ view: "standalone" });
    expect(hubRoute({ host: "localhost:3000", pathname: "/hub", standalone: "0", cookie: "1" })).toEqual({ cookie: "clear" });
    expect(hubRoute({ host: "localhost:3000", pathname: "/" })).toEqual({});
  });

  it("hides the owner nav only on hub pages in standalone mode", () => {
    expect(hubOnly("host", "/anything")).toBe(true);
    expect(hubOnly("standalone", "/hub/sites")).toBe(true);
    expect(hubOnly("standalone", "/sites")).toBe(false);
    expect(hubOnly(undefined, "/hub")).toBe(false);
  });

  it("public origin: the host the browser used, not Next's internal localhost:3000", () => {
    const internal = "https://localhost:3000/hub/auth?ticket=x";
    expect(publicOrigin(new Headers({ host: HUB, "x-forwarded-proto": "https" }), internal)).toBe(`https://${HUB}`);
    expect(publicOrigin(new Headers({ host: "localhost:3000", "x-forwarded-host": `${HUB}, proxy`, "x-forwarded-proto": "https" }), internal)).toBe(`https://${HUB}`);
    // local laptop without a proxy: unchanged
    expect(publicOrigin(new Headers({ host: "localhost:3000" }), "http://localhost:3000/hub/auth")).toBe("http://localhost:3000");
    expect(publicOrigin(new Headers(), "http://localhost:3000/hub/auth")).toBe("http://localhost:3000");
  });

  it("owner dashboard URL defaults to localhost", () => {
    expect(ownerDashboardUrl({})).toBe("http://localhost:3000");
    expect(ownerDashboardUrl({ DASHBOARD_URL: "https://app.example.org/" })).toBe("https://app.example.org");
  });
});
