import Link from "next/link";
import { CommunityTools, OfficialTools } from "../../../components/catalog";
import { HubBar, NeedsApi } from "../../../components/hub";
import { Card, EmptyState, PageHeader, Stat } from "../../../components/ui";
import { hub, hubMe } from "../../../lib/hub";
import { requestSource } from "../../../lib/server";

/** Hub "Websites" tab (§22): discover MCP tools by website, official and community. */
export default async function HubSites() {
  const source = await requestSource();
  if (source.mock) return <NeedsApi />;
  const [me, sites] = await Promise.all([hubMe(), source.client.listSites()]);
  const catalogs = await Promise.all(sites.map((s) => hub.catalog(s.id)));
  const official = (c: (typeof catalogs)[number]) => c.official.filter((o) => o.tool.status === "approved");
  return (
    <>
      <HubBar me={me} active="/hub/sites" />
      <PageHeader
        title="Websites"
        subtitle="Every website with MCP tools: official ones from the site owner, and community ones people recorded and shared here."
      />
      <div className="mb-5 flex flex-wrap gap-3">
        <Stat label="websites" value={sites.length} />
        <Stat label="official tools" value={catalogs.reduce((n, c) => n + official(c).length, 0)} />
        <Stat label="community tools" value={catalogs.reduce((n, c) => n + c.community.length, 0)} />
      </div>
      {catalogs.length === 0 ? (
        <EmptyState title="No websites yet">
          <Link href="/hub/publish" className="underline">Publish a tool</Link> or ask for one on the{" "}
          <Link href="/hub/requests" className="underline">request board</Link>.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-6">
          {catalogs.map((c) => (
            <Card
              key={c.site.id}
              title={
                <span className="flex flex-wrap items-center gap-3">
                  <span id={c.site.slug}>{c.site.name}</span>
                  <span className="badge bg-green-300">{official(c).length} official</span>
                  <span className="badge bg-sky-200">{c.community.length} community</span>
                </span>
              }
            >
              <p className="mb-4 break-all">
                <a href={c.site.origin} target="_blank" rel="noreferrer" className="underline">
                  {c.site.origin}
                </a>
              </p>
              <div className="grid gap-6 lg:grid-cols-2">
                <div>
                  <p className="mb-2 text-sm font-bold uppercase">Official (from the site owner)</p>
                  <OfficialTools official={official(c)} ownerLinks={false} />
                </div>
                <div>
                  <p className="mb-2 text-sm font-bold uppercase">Community</p>
                  <CommunityTools community={c.community} />
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
