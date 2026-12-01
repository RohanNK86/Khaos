import Link from "next/link";
import { CommunityTools, ConnectInfo, OfficialTools } from "../../components/catalog";
import { Card, EmptyState, PageHeader, StatusBadge } from "../../components/ui";
import { mainMcpUrl } from "../../lib/catalog";
import { publicApiUrl, requestSource } from "../../lib/server";
import { siteCatalog } from "../../lib/site-catalog";

/** Every website with all of its MCP tools (official + community) and how agents connect (§22). */
export default async function SitesPage() {
  const source = await requestSource();
  const [sites, tools] = await Promise.all([source.client.listSites(), source.client.listTools()]);
  const catalogs = await Promise.all(sites.map((s) => siteCatalog(source, s, tools)));
  const api = publicApiUrl();
  const mcp = mainMcpUrl();
  return (
    <>
      <PageHeader
        title="Sites"
        subtitle="Every website with all of its MCP tools. Approved official tools appear to agents automatically; community tools come from the Hub."
      />
      {sites.length === 0 ? (
        <EmptyState title="No sites yet">
          Register one with <code>POST /sites</code> or run the recorder against your portal.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-6">
          {catalogs.map(({ site, official, community }) => {
            const count = (s: string) => official.filter((o) => o.tool.status === s).length;
            return (
              <Card
                key={site.id}
                title={
                  <span className="flex flex-wrap items-center gap-3">
                    <Link href={`/sites/${site.id}`} className="underline">
                      {site.name}
                    </Link>
                    <StatusBadge status={site.mode} />
                    <Link href={`/sites/${site.id}`} className="btn ml-auto text-base no-underline">
                      Open catalog →
                    </Link>
                  </span>
                }
              >
                <p className="mb-3">
                  <a href={site.origin} target="_blank" rel="noreferrer" className="font-bold underline">
                    {site.origin}
                  </a>{" "}
                  · slug <code className="font-bold">{site.slug}</code>
                </p>
                <div className="mb-4 flex flex-wrap gap-3">
                  <Link href={`/tools?site=${site.id}`} className="badge bg-green-300 py-1 text-base">
                    {count("approved")} approved
                  </Link>
                  <Link href={`/tools?site=${site.id}`} className="badge bg-yellow-200 py-1 text-base">
                    {count("draft")} draft
                  </Link>
                  {count("disabled") > 0 && <span className="badge bg-neutral-300 py-1 text-base">{count("disabled")} disabled</span>}
                  <Link href={`/sites/${site.id}#community`} className="badge bg-sky-200 py-1 text-base">
                    {community.length} community (Hub)
                  </Link>
                </div>
                <div className="grid gap-6 xl:grid-cols-[3fr_2fr]">
                  <div className="flex flex-col gap-4">
                    <div>
                      <p className="mb-2 text-sm font-bold uppercase">Official tools</p>
                      <OfficialTools official={official} ownerLinks />
                    </div>
                    <div>
                      <p className="mb-2 text-sm font-bold uppercase">Community tools from the Hub</p>
                      <CommunityTools community={community} />
                    </div>
                  </div>
                  <ConnectInfo site={site} api={api} mcp={mcp} />
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
