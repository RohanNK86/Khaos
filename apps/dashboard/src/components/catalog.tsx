/** Per-website catalog pieces (§22): official tools, community tools, how to connect. Shared by /sites and /hub/sites. */
import Link from "next/link";
import type { ReactNode } from "react";
import type { CatalogOfficial, HubListingView, Site } from "@mcpify/contracts";
import { needsHuman, riskSummary } from "../lib/catalog";
import { scriptTag } from "../lib/format";
import { CopyButton } from "./CopyButton";
import { Avatar, TrustBadge } from "./hub";
import { StatusBadge } from "./ui";

/** Official tools: title, the MCP name agents see, status, version, risks. `ownerLinks` links titles to the owner tool page. */
export function OfficialTools({ official, ownerLinks }: { official: CatalogOfficial[]; ownerLinks: boolean }) {
  if (official.length === 0) return <p className="text-neutral-600">No official tools yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="tbl">
        <thead>
          <tr>
            <th>Tool</th>
            <th>MCP name (agents see)</th>
            <th>Status</th>
            <th>Risk</th>
          </tr>
        </thead>
        <tbody>
          {official.map(({ tool, mcpName, adoptedFrom }) => (
            <tr key={tool.id}>
              <td>
                {ownerLinks ? (
                  <Link href={`/tools/${tool.id}`} className="font-bold underline">
                    {tool.title}
                  </Link>
                ) : (
                  <span className="font-bold">{tool.title}</span>
                )}
                {adoptedFrom && (
                  <div className="text-sm">
                    from the <Link href={`/hub/tools/${adoptedFrom}`} className="underline">Hub</Link>
                  </div>
                )}
              </td>
              <td className="break-all font-mono text-sm">{mcpName}</td>
              <td className="whitespace-nowrap">
                <StatusBadge status={tool.status} /> v{tool.version}
              </td>
              <td className="text-sm">
                {riskSummary(tool)}
                {needsHuman(tool) && <div className="font-bold">a person does login/OTP</div>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Community (Hub) tools of one site. `action` renders an extra cell per row (e.g. "Add to my website"). */
export function CommunityTools({ community, action }: { community: HubListingView[]; action?: (l: HubListingView) => ReactNode }) {
  if (community.length === 0) return <p className="text-neutral-600">No community tools for this website yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="tbl">
        <thead>
          <tr>
            <th>Tool</th>
            <th>Author</th>
            <th>Trust</th>
            <th>★</th>
            {action && <th />}
          </tr>
        </thead>
        <tbody>
          {community.map((l) => (
            <tr key={l.toolId}>
              <td>
                <Link href={`/hub/tools/${l.toolId}`} className="font-bold underline">
                  {l.tool.title}
                </Link>
                <div className="font-mono text-sm">{l.tool.name}</div>
              </td>
              <td className="whitespace-nowrap">
                <span className="inline-flex items-center gap-2">
                  <Avatar login={l.author} url={l.authorAvatarUrl} size={20} />@{l.author}
                </span>
              </td>
              <td>
                <span className="flex flex-wrap gap-1">
                  <TrustBadge verified={l.verified} />
                  {l.adoptedAs && <AdoptedBadge />}
                </span>
              </td>
              <td>{l.stars}</td>
              {action && <td>{action(l)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AdoptedBadge() {
  return (
    <span className="badge bg-green-300" title="The site owner added this tool to their website as an official tool">
      Adopted by the site owner ✓
    </span>
  );
}

/** How agents reach a site's official tools: the main MCP endpoint and the mcpify.js script tag. */
export function ConnectInfo({ site, api, mcp }: { site: Site; api: string; mcp: string }) {
  const tag = scriptTag(api, site.slug);
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-bold uppercase">MCP endpoint (official tools of every site)</p>
      <pre className="code whitespace-pre-wrap break-all">{mcp}</pre>
      <p className="text-sm font-bold uppercase">Script tag for {site.slug} (WebMCP / mcpify.js)</p>
      <pre className="code whitespace-pre-wrap break-all">{tag}</pre>
      <div>
        <CopyButton text={tag} label="Copy script tag" />
      </div>
    </div>
  );
}
