import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { Nav } from "../components/Nav";
import { requestSource } from "../lib/server";
import "./globals.css";

export const metadata: Metadata = {
  title: "MCPify · Owner dashboard",
  description: "Verified tools, runs, repairs and receipts for your site.",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const source = await requestSource();
  return (
    <html lang="en">
      <body>
        <div className="shell">
          {/* `site-header` is hidden by the citizen Seal page; keep the class. */}
          <aside className="site-header sidebar">
            <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-5 max-lg:py-3">
              <Link href="/" className="font-display text-[1.9rem] font-extrabold uppercase leading-none tracking-tight text-cream no-underline">
                MCP<span className="text-orange">ify</span>
              </Link>
              {source.mock && (
                <span className="badge border-orange text-orange lg:hidden" title={source.reason}>
                  mock data
                </span>
              )}
            </div>
            <p className="px-5 pb-4 font-display text-[0.72rem] font-semibold uppercase tracking-[0.16em] text-[#8f8f88] max-lg:hidden">
              Owner dashboard
            </p>
            <Nav />
            <div className="mt-auto border-t border-[#2a2a2a] px-5 py-4 max-lg:hidden">
              {source.mock ? (
                <span className="badge border-orange text-orange" title={source.reason}>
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
      </body>
    </html>
  );
}
