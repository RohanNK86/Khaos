"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const LINKS = [
  ["/autopilot", "Autopilot"],
  ["/sites", "Sites"],
  ["/tools", "Tools"],
  ["/record", "Record"],
  ["/runs", "Runs"],
  ["/repairs", "Repairs"],
  ["/receipts", "Receipts"],
  ["/audit", "Audit"],
  ["/hub", "Hub"],
  ["/weather", "Weather"],
  ["/arena", "Arena"],
  ["/seal/setup", "Seal"],
  ["/observability", "Observability"],
] as const;

/** 24×24 line icons, 1.6 stroke, drawn for this nav. */
const ICONS: Record<(typeof LINKS)[number][0], ReactNode> = {
  "/autopilot": <path d="M12 3v3M12 18v3M3 12h3M18 12h3M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z" />,
  "/sites": <path d="M3 5h18v14H3zM3 9h18M7 7h.01M10 7h.01" />,
  "/tools": <path d="M4 7h10M4 12h16M4 17h7M17 4v6M14 7h6" />,
  "/record": <path d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10ZM12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z" />,
  "/runs": <path d="M3 12h4l3-7 4 14 3-7h4" />,
  "/repairs": <path d="M14 6a4 4 0 0 0 5 5l-9 9-4-4 9-9a4 4 0 0 0-1-1Z" />,
  "/receipts": <path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3" />,
  "/audit": <path d="M4 5h16M4 10h16M4 15h10M4 20h6M17 15l2 2 3-4" />,
  "/hub": <path d="M12 3 3 8l9 5 9-5zM3 13l9 5 9-5" />,
  "/weather": <path d="M7 18h10a4 4 0 0 0 0-8 6 6 0 0 0-11.6 1.6A3.2 3.2 0 0 0 7 18Z" />,
  "/arena": <path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6zM9 12l2 2 4-4" />,
  "/seal/setup": <path d="M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5zM12 15v2" />,
  "/observability": <path d="M3 20h18M6 16v-4M10 16V8M14 16v-6M18 16V5" />,
};

export function Nav() {
  const path = usePathname() ?? "";
  return (
    <nav aria-label="Main" className="py-2">
      {LINKS.map(([href, label]) => {
        const active = path === href || path.startsWith(`${href}/`);
        return (
          <Link key={href} href={href} className="nav-link" aria-current={active ? "page" : undefined}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" aria-hidden>
              {ICONS[href]}
            </svg>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
