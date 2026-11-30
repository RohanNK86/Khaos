import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm } from "../../../components/ActionForm";
import { CopyButton } from "../../../components/CopyButton";
import { HubBar, ListingCard, NeedsApi } from "../../../components/hub";
import { Card, EmptyState, PageHeader, Stat } from "../../../components/ui";
import { formatTime } from "../../../lib/format";
import { hub, hubMe, personalMcpUrl } from "../../../lib/hub";
import { requestSource } from "../../../lib/server";
import { rotateKey } from "../actions";

export default async function HubMePage() {
  const source = await requestSource();
  if (source.mock) return <NeedsApi />;
  const me = await hubMe();
  if (!me) redirect("/hub/login");
  const all = await hub.list({ sort: "new" });
  const installed = all.filter((l) => l.installedByMe);
  const mine = all.filter((l) => l.author === me.user.login);
  const url = personalMcpUrl(me.mcpKey);
  const claudeCmd = `claude mcp add --transport http mcpify-hub ${url}`;

  return (
    <>
      <HubBar me={me} active="/hub/me" />
      <PageHeader title={`@${me.user.login}`} subtitle={me.maintainer ? "Hub maintainer: you can verify tools." : "Contributor"} />
      <div className="mb-6 flex flex-wrap gap-3">
        <Stat label="credits" value={me.credits} />
        <Stat label="my tools" value={mine.length} />
        <Stat label="installed" value={installed.length} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="My MCP">
          <p className="mb-3">
            Your personal MCP endpoint: all official tools plus the community tools you installed. Keep it private, like a password.
          </p>
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-start gap-3">
              <pre className="code min-w-0 flex-1 whitespace-pre-wrap break-all">{url}</pre>
              <CopyButton text={url} label="Copy URL" />
            </div>
            <p className="font-bold">Add it to Claude Code:</p>
            <div className="flex flex-wrap items-start gap-3">
              <pre className="code min-w-0 flex-1 whitespace-pre-wrap break-all">{claudeCmd}</pre>
              <CopyButton text={claudeCmd} />
            </div>
            <ActionForm action={rotateKey} hidden={{}} label="Make a new URL" confirm="The current URL will stop working. Continue?" />
          </div>
        </Card>

        <Card title="Credits history">
          {me.ledger.length === 0 ? (
            <p>No credits yet. <Link href="/hub/publish" className="underline">Publish a tool</Link> or fix one.</p>
          ) : (
            <table className="tbl">
              <tbody>
                {me.ledger.map((e, i) => (
                  <tr key={i}>
                    <td className="whitespace-nowrap font-display">+{e.amount}</td>
                    <td>
                      {e.toolId ? <Link href={`/hub/tools/${e.toolId}`} className="underline">{e.reason}</Link> : e.reason}
                    </td>
                    <td className="whitespace-nowrap text-sm">{formatTime(e.at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>

      <h2 className="mb-3 mt-8 text-2xl">Installed in my MCP</h2>
      {installed.length === 0 ? (
        <EmptyState title="Nothing installed yet">
          <Link href="/hub" className="underline">Browse community tools</Link> and press “Install into my MCP”.
        </EmptyState>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{installed.map((l) => <ListingCard key={l.toolId} l={l} />)}</div>
      )}

      <h2 className="mb-3 mt-8 text-2xl">My tools</h2>
      {mine.length === 0 ? (
        <EmptyState title="You have not published a tool yet">
          <Link href="/hub/publish" className="underline">Publish one</Link>.
        </EmptyState>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{mine.map((l) => <ListingCard key={l.toolId} l={l} />)}</div>
      )}
    </>
  );
}
