"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { hubOnly, type HubView } from "../lib/hub-host";
import { Nav } from "./Nav";

/**
 * Page frame: the owner dashboard (control-room sidebar with navigation) or, on the hub host / standalone view,
 * the Hub's own top bar. `site-header` is hidden by the citizen Seal page; keep the class on both.
 */
export function SiteShell({ view, ownerUrl, mock, children }: { view?: HubView; ownerUrl: string; mock?: { reason?: string }; children: ReactNode }) {
  const path = usePathname() ?? "";
  if (hubOnly(view, path)) {
    return (
      <>
        <header className="site-header flex flex-wrap items-center gap-4 bg-ink px-5 py-4 sm:px-8">
          <Link href="/hub" className="font-display text-[1.65rem] font-bold uppercase leading-none tracking-tight text-cream no-underline">
            MCPify <span className="text-orange">Hub</span>
          </Link>
          <span className="font-display text-[0.72rem] font-semibold uppercase tracking-[0.16em] text-[#8f8f88] max-sm:hidden">
            community MCP tools for any website
          </span>
          {/* a plain link: the owner dashboard is another site (or another layout) */}
          <a href={`${ownerUrl}/sites`} className="ml-auto font-bold text-cream underline">
            For website owners →
          </a>
        </header>
        <main>
          <div className="mx-auto max-w-[1440px] px-5 py-7 sm:px-8 lg:px-10 lg:py-9">{children}</div>
        </main>
      </>
    );
  }
  return (
    <div className="shell">
      <aside className="site-header sidebar">
        <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-5 max-lg:py-3">
          <Link href="/" className="font-display text-[1.65rem] font-bold uppercase leading-none tracking-tight text-cream no-underline">
            MCP<span className="text-orange">ify</span>
          </Link>
          {mock && (
            <span className="badge border-orange text-orange lg:hidden" title={mock.reason}>
              mock data
            </span>
          )}
        </div>
        <p className="px-5 pb-4 font-display text-[0.72rem] font-semibold uppercase tracking-[0.16em] text-[#8f8f88] max-lg:hidden">
          Owner dashboard
        </p>
        <Nav />
        <div className="mt-auto border-t border-[#2a2a2a] px-5 py-4 max-lg:hidden">
          {mock ? (
            <span className="badge border-orange text-orange" title={mock.reason}>
              mock data
            </span>
          ) : (
            <span className="badge border-[#3a3a3a] text-[#a9a9a2]">live api</span>
          )}
        </div>
      </aside>
      <main className="main">
        <div className="mx-auto max-w-[1440px] px-5 py-7 sm:px-8 lg:px-10 lg:py-9">{children}</div>
      </main>
    </div>
  );
}
