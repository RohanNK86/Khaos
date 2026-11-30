import Link from "next/link";
import { HubBar, ListingCard, NeedsApi } from "../../components/hub";
import { EmptyState, PageHeader, Stat } from "../../components/ui";
import { hub, hubMe } from "../../lib/hub";
import { requestSource } from "../../lib/server";

export default async function HubBrowse({ searchParams }: { searchParams: Promise<{ q?: string; sort?: string; author?: string }> }) {
  const q = await searchParams;
  const source = await requestSource();
  if (source.mock) return <NeedsApi />;
  const [me, listings] = await Promise.all([hubMe(), hub.list({ q: q.q, sort: q.sort, author: q.author })]);
  const sort = q.sort ?? "stars";
  return (
    <>
      <HubBar me={me} active="/hub" />
      <PageHeader
        title="Community tools"
        subtitle="Anyone can record a government website once and publish it here as an MCP tool. Star what works, install it into your own MCP, propose fixes when a site changes."
        actions={
          <Link href="/hub/publish" className="btn btn-primary no-underline">
            + Publish a tool
          </Link>
        }
      />
      <div className="mb-5 flex flex-wrap gap-3">
        <Stat label="tools" value={listings.length} />
        <Stat label="verified" value={listings.filter((l) => l.verified).length} />
        <Stat label="stars" value={listings.reduce((s, l) => s + l.stars, 0)} />
      </div>
      <form className="mb-6 flex flex-wrap items-center gap-3">
        <input name="q" defaultValue={q.q ?? ""} placeholder="Search tools, sites, tags, authors…" className="input min-w-72 flex-1" />
        <select name="sort" defaultValue={sort} className="input">
          <option value="stars">Most stars</option>
          <option value="runs">Most used</option>
          <option value="new">Newest</option>
        </select>
        {q.author && <input type="hidden" name="author" value={q.author} />}
        <button className="btn">Search</button>
        {(q.q || q.author) && (
          <Link href="/hub" className="underline">
            clear {q.author ? `@${q.author}` : "search"}
          </Link>
        )}
      </form>
      {listings.length === 0 ? (
        <EmptyState title={q.q || q.author ? "No tools match" : "No community tools yet"}>
          Be the first: <Link href="/hub/publish" className="underline">publish a tool</Link>, or ask for one on the{" "}
          <Link href="/hub/requests" className="underline">request board</Link>.
        </EmptyState>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {listings.map((l) => (
            <ListingCard key={l.toolId} l={l} />
          ))}
        </div>
      )}
    </>
  );
}
