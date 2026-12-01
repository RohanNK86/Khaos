"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { hubOnly, type HubView } from "../lib/hub-host";
import { Nav } from "./Nav";

/**
 * Owner dashboard: the left sidebar (with its navigation). On the hub host / standalone view: the Hub's own top bar.
 * Both keep the `site-header` class: the citizen Seal page hides it.
 */
export function SiteHeader({ view, ownerUrl, mock }: { view?: HubView; ownerUrl: string; mock?: { reason?: string } }) {
  const path = usePathname() ?? "";
  if (hubOnly(view, path)) {
    return (
      <header className="site-header hub-topbar flex flex-wrap items-center gap-4 bg-ink px-5 py-3.5 text-cream sm:px-8">
        <Link href="/hub" className="font-display text-[1.65rem] font-bold uppercase leading-none tracking-tight text-cream no-underline">
          MCPify <span className="text-orange">Hub</span>
        </Link>
        <span className="badge border-[#3a3a3a] text-[#a9a9a2]">community MCP tools for any website</span>
        {/* a plain link: the owner dashboard is another site (or another layout) */}
        <a href={`${ownerUrl}/sites`} className="ml-auto font-display font-bold uppercase tracking-[0.05em] text-cream hover:text-orange">
          For website owners →
        </a>
      </header>
    );
  }
  return (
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
  );
}
