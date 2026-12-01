import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "../../../components/ActionForm";
import { AdoptedBadge, CommunityTools, ConnectInfo, OfficialTools } from "../../../components/catalog";
import { Card, PageHeader, StatusBadge } from "../../../components/ui";
import { adoptable, mainMcpUrl } from "../../../lib/catalog";
import { hubMe } from "../../../lib/hub";
import { publicApiUrl, requestSource } from "../../../lib/server";
import { siteCatalog } from "../../../lib/site-catalog";
import { adopt } from "../../hub/actions";

/** One website: its official tools, the Hub's community tools for it ("Add to my website") and how to connect (§22). */
export default async function SitePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const source = await requestSource();
  const site = (await source.client.listSites()).find((s) => s.id === id);
  if (!site) notFound();
  const [{ official, community }, me] = await Promise.all([siteCatalog(source, site), source.mock ? undefined : hubMe()]);
  const canAdd = new Set(adoptable(community, official.map((o) => o.tool)).map((l) => l.toolId));

  const action = (l: (typeof community)[number]) => {
    if (l.adoptedAs) return <AdoptedBadge />;
    if (!canAdd.has(l.toolId)) return <span className="text-sm">an official tool with this name exists</span>;
    if (!me?.maintainer) return null;
    return (
      <ActionForm
        action={adopt}
        hidden={{ id: l.toolId, siteId: site.id }}
        label="Add to my website"
        variant="btn-primary"
        confirm={`Add "${l.tool.title}" by @${l.author} to ${site.name} as an official, approved tool? Agents will see it right away.`}
      />
    );
  };

  return (
    <>
      <PageHeader
        title={site.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <a href={site.origin} target="_blank" rel="noreferrer" className="font-bold underline">
              {site.origin}
            </a>
            · slug <code className="font-bold">{site.slug}</code> <StatusBadge status={site.mode} />
          </span>
        }
        actions={
          <Link href="/sites" className="btn no-underline">
            ← All sites
          </Link>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="flex flex-col gap-6">
          <Card title={`Official tools (${official.length})`}>
            <p className="mb-3 text-neutral-700">Approved ones are served by the MCP endpoint, <code>/sites/manifest</code> and mcpify.js.</p>
            <OfficialTools official={official} ownerLinks />
          </Card>
          <Card title={<span id="community">From the Hub: community tools ({community.length})</span>}>
            <p className="mb-3 text-neutral-700">
              People recorded these for your website. <b>Add to my website</b> makes an approved official copy (new id, same steps); the
              community listing stays as it is and its author earns credits.
            </p>
            {!source.mock && !me?.maintainer && community.length > 0 && (
              <p className="mb-3 border border-line bg-cream p-3">
                {me ? (
                  <>Signed in as @{me.user.login}, who is not a Hub maintainer: ask one to add tools (HUB_MAINTAINERS).</>
                ) : (
                  <>
                    <Link href="/hub/login" className="font-bold underline">Sign in to the Hub</Link> as a maintainer to add community tools to
                    your website.
                  </>
                )}
              </p>
            )}
            {source.mock ? <p className="text-neutral-600">The Hub needs the MCPify API (mock data has no community tools).</p> : <CommunityTools community={community} action={action} />}
          </Card>
        </div>
        <Card title="How agents connect">
          <ConnectInfo site={site} api={publicApiUrl()} mcp={mainMcpUrl()} />
        </Card>
      </div>
    </>
  );
}
