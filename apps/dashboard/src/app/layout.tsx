import type { Metadata } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { SiteHeader } from "../components/SiteHeader";
import { HUB_VIEW_HEADER, ownerDashboardUrl, type HubView } from "../lib/hub-host";
import { requestSource } from "../lib/server";
import "./globals.css";

/** Set by src/proxy.ts: "host" on the hub host, "standalone" for the local Hub-only view. */
async function hubView(): Promise<HubView | undefined> {
  const v = (await headers()).get(HUB_VIEW_HEADER);
  return v === "host" || v === "standalone" ? v : undefined;
}

export async function generateMetadata(): Promise<Metadata> {
  return (await hubView()) === "host"
    ? { title: "MCPify Hub · community MCP tools", description: "MCP tools for any website, recorded and shared by people: star, install, ask, request." }
    : { title: "MCPify · Owner dashboard", description: "Verified tools, runs, repairs and receipts for your site." };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [source, view] = await Promise.all([requestSource(), hubView()]);
  return (
    <html lang="en">
      <body>
        <div className="shell">
          <SiteHeader view={view} ownerUrl={ownerDashboardUrl()} {...(source.mock ? { mock: { reason: source.reason } } : {})} />
          <main className="main">
            <div className="mx-auto max-w-[1440px] px-5 py-7 sm:px-8 lg:px-10 lg:py-9">{children}</div>
          </main>
        </div>
      </body>
    </html>
  );
}
