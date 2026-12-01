"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { hubOnly, type HubView } from "../lib/hub-host";
import { Nav } from "./Nav";

/** Top bar: the owner dashboard (with its navigation) or, on the hub host / standalone view, the Hub's own header. */
export function SiteHeader({ view, ownerUrl, mock }: { view?: HubView; ownerUrl: string; mock?: { reason?: string } }) {
  const path = usePathname() ?? "";
  if (hubOnly(view, path)) {
    return (
      <header className="site-header flex flex-wrap items-center gap-4 border-b-[3px] border-ink bg-cream px-8 py-4">
        <Link href="/hub" className="font-display text-3xl no-underline">
          MCPify <span className="text-accent">Hub</span>
        </Link>
        <span className="badge bg-white">community MCP tools for any website</span>
        {/* a plain link: the owner dashboard is another site (or another layout) */}
        <a href={`${ownerUrl}/sites`} className="ml-auto font-bold underline">
          For website owners →
        </a>
      </header>
    );
  }
  return (
    <header className="site-header flex flex-wrap items-center gap-4 border-b-[3px] border-ink bg-cream px-8 py-4">
      <Link href="/" className="font-display text-3xl no-underline">
        MCP<span className="text-accent">ify</span>
      </Link>
      <span className="badge bg-white">owner dashboard</span>
      {mock && (
        <span className="badge bg-yellow-200" title={mock.reason}>
          mock data
        </span>
      )}
      <div className="ml-auto">
        <Nav />
      </div>
    </header>
  );
}
