import Link from "next/link";
import { HUB_CREDITS } from "@mcpify/contracts";
import { Avatar, HubBar, NeedsApi } from "../../../components/hub";
import { Card, EmptyState, PageHeader } from "../../../components/ui";
import { hub, hubMe } from "../../../lib/hub";
import { requestSource } from "../../../lib/server";

const RULES: [string, string][] = [
  [`+${HUB_CREDITS.published}`, "your tool is published and passes its health check"],
  [`+${HUB_CREDITS.star}`, "each star from another person"],
  [`+${HUB_CREDITS.run}`, `each successful run by anyone (up to ${HUB_CREDITS.runCap} per tool; paused while its health check fails)`],
  [`+${HUB_CREDITS.verified}`, "a maintainer verifies your tool"],
  [`+${HUB_CREDITS.fixAccepted}`, "your fix to someone else's tool is accepted"],
  [`+${HUB_CREDITS.request}`, "you fulfil a request from the board"],
];

export default async function HubLeaderboard() {
  const source = await requestSource();
  if (source.mock) return <NeedsApi />;
  const [me, rows] = await Promise.all([hubMe(), hub.leaderboard()]);
  return (
    <>
      <HubBar me={me} active="/hub/leaderboard" />
      <PageHeader title="Leaderboard" subtitle="Credits reward tools that real people use and that keep working, not just uploads." />
      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        {rows.length === 0 ? (
          <EmptyState title="Nobody has credits yet">Publish a tool to get on the board.</EmptyState>
        ) : (
          <div className="card overflow-x-auto p-0">
            <table className="tbl text-lg">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Contributor</th>
                  <th>Credits</th>
                  <th>Tools</th>
                  <th>Stars</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.login} className={me?.user.login === r.login ? "bg-orange/20" : ""}>
                    <td className="font-display">{i === 0 ? "🏆" : i + 1}</td>
                    <td>
                      <span className="flex items-center gap-2">
                        <Avatar login={r.login} url={r.avatarUrl} />
                        <Link href={`/hub?author=${encodeURIComponent(r.login)}`} className="font-bold">
                          @{r.login}
                        </Link>
                      </span>
                    </td>
                    <td className="font-display">{r.credits}</td>
                    <td>{r.tools}</td>
                    <td>★ {r.stars}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Card title="How credits are earned">
          <table className="tbl">
            <tbody>
              {RULES.map(([n, why]) => (
                <tr key={why}>
                  <td className="whitespace-nowrap font-display">{n}</td>
                  <td>{why}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-sm">You cannot star your own tool. Health-check runs never count as usage.</p>
        </Card>
      </div>
    </>
  );
}
