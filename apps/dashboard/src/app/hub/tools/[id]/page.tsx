import Link from "next/link";
import { notFound } from "next/navigation";
import { mcpToolName, hubMcpToolName } from "@mcpify/contracts";
import { ActionForm } from "../../../../components/ActionForm";
import { Avatar, HealthBadge, HubBar, NeedsApi, TrustBadge } from "../../../../components/hub";
import { AdoptedBadge } from "../../../../components/catalog";
import { StepCard } from "../../../../components/StepCard";
import { Card, KeyValues, PageHeader, StatusBadge } from "../../../../components/ui";
import { ApiError } from "../../../../lib/api";
import { formatTime } from "../../../../lib/format";
import { hub, hubMe } from "../../../../lib/hub";
import { ownerDashboardUrl } from "../../../../lib/hub-host";
import { requestSource } from "../../../../lib/server";
import { check, decideFix, install, proposeFix, star, verify } from "../../actions";

export default async function HubTool({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const source = await requestSource();
  if (source.mock) return <NeedsApi />;
  const me = await hubMe();
  const l = await hub.get(id).catch((e: unknown) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });
  const fixes = await hub.fixes(id);
  const mine = me?.user.login === l.author;
  const canManage = mine || me?.maintainer === true;
  const officialName = mcpToolName(l.site, l.tool);

  return (
    <>
      <HubBar me={me} active="/hub" />
      <PageHeader
        title={l.tool.title}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <Avatar login={l.author} url={l.authorAvatarUrl} size={22} />
            <Link href={`/hub?author=${encodeURIComponent(l.author)}`} className="font-bold">
              @{l.author}
            </Link>
            · {l.site.name} · published {formatTime(l.publishedAt)}
          </span>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="flex flex-col gap-6">
          <Card>
            <p className="text-lg">{l.summary}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <TrustBadge verified={l.verified} />
              <HealthBadge health={l.health} />
              {l.adoptedAs && <AdoptedBadge />}
              <span className="badge bg-white">v{l.tool.version}</span>
              {l.tags.map((t) => (
                <span key={t} className="badge bg-cream">#{t}</span>
              ))}
            </div>
            {l.health.detail && <p className="mt-3 text-neutral-700">Last check: {l.health.detail}{l.health.checkedAt ? ` (${formatTime(l.health.checkedAt)})` : ""}</p>}
            {l.adoptedAs && (
              <p className="mt-3 border border-green-300 bg-green-100 p-3">
                <b>Adopted by the site owner ✓</b> {l.site.name} added this tool to its website as an official tool: agents see it on the main
                MCP endpoint as <code>{officialName}</code>.
              </p>
            )}
            {!l.verified && (
              <p className="mt-3 border border-line bg-cream p-3">
                <b>Preview mode:</b> until a maintainer verifies it, this tool only runs as a dry run. It fills and checks every step, sends
                nothing, and the person presses the final button themselves.
              </p>
            )}
          </Card>

          <Card title={`Steps (${l.tool.steps.length})`}>
            <div className="flex flex-col gap-3">
              {l.tool.steps.map((s, i) => (
                <StepCard key={s.id} step={s} index={i} />
              ))}
            </div>
          </Card>
        </div>

        <div className="flex flex-col gap-6">
          <Card title="Use it">
            <div className="mb-3 flex flex-wrap gap-4 text-lg font-bold">
              <span>★ {l.stars} stars</span>
              <span>{l.installs} installs</span>
              <span>{l.runs} runs</span>
            </div>
            {me ? (
              <div className="flex flex-col gap-3">
                {!mine && (
                  <ActionForm action={star} hidden={{ id, on: l.starredByMe ? "0" : "1" }} label={l.starredByMe ? "★ Unstar" : "☆ Star"} />
                )}
                <ActionForm
                  action={install}
                  hidden={{ id, on: l.installedByMe ? "0" : "1" }}
                  label={l.installedByMe ? "Remove from my MCP" : "Install into my MCP"}
                  variant={l.installedByMe ? "" : "btn-primary"}
                />
                <p className="text-sm">
                  In your MCP it is called <code>{hubMcpToolName(l.site, l.tool, l.author)}</code> (the official one stays{" "}
                  <code>{officialName}</code>). Your MCP URL is on <Link href="/hub/me" className="underline">My MCP</Link>.
                </p>
              </div>
            ) : (
              <p>
                <Link href="/hub/login" className="underline">Sign in</Link> to star or install this tool.
              </p>
            )}
          </Card>

          {canManage && (
            <Card title={mine ? "Your tool" : "Maintainer"}>
              <div className="flex flex-col gap-3">
                <ActionForm action={check} hidden={{ id }} label="Run health check (dry run)" />
                {me?.maintainer && !l.verified && (
                  <ActionForm
                    action={verify}
                    hidden={{ id }}
                    label="Verify: allow full runs"
                    variant="btn-primary"
                    disabled={l.health.status !== "passing"}
                    confirm="Verify this tool? Agents will be able to submit real data with it (after the user confirms)."
                  />
                )}
                {l.verified && <p>Verified by @{l.verifiedBy}.</p>}
                {me?.maintainer && !l.adoptedAs && (
                  <p className="text-sm">
                    Own {l.site.name}?{" "}
                    <a href={`${ownerDashboardUrl()}/sites/${l.site.id}#community`} className="font-bold underline">
                      Add it to your website →
                    </a>
                  </p>
                )}
              </div>
            </Card>
          )}

          <Card title="Example inputs (dummy data)">
            <KeyValues entries={Object.entries(l.exampleInputs)} />
          </Card>

          <Card title={`Fixes (${fixes.length})`}>
            <p className="mb-3 text-sm">
              Site changed and the tool broke? Record the task again, compile it, and propose the new draft as a fix. If it is accepted it
              becomes the next version and you earn credits.
            </p>
            <div className="mb-4 flex flex-col gap-3">
              {fixes.map((f) => (
                <div key={f.id} className="border border-line bg-white p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <b>@{f.author}</b>
                    <StatusBadge status={f.status} />
                    <span className="text-sm">{formatTime(f.createdAt)}</span>
                  </div>
                  <p className="mt-1">{f.note}</p>
                  <p className="font-mono text-xs">draft {f.draftToolId}</p>
                  {canManage && f.status === "open" && (
                    <div className="mt-2 flex flex-wrap gap-3">
                      <ActionForm action={decideFix} hidden={{ toolId: id, fixId: f.id, accept: "1" }} label="Accept" variant="btn-primary" />
                      <ActionForm action={decideFix} hidden={{ toolId: id, fixId: f.id, accept: "0" }} label="Reject" variant="btn-danger" />
                    </div>
                  )}
                </div>
              ))}
            </div>
            {me && (
              <ActionForm action={proposeFix} hidden={{ id }} label="Propose fix">
                <input name="draftToolId" required placeholder="Draft tool id (printed by the compiler)" className="input w-full" />
                <input name="note" required placeholder="What changed on the site?" className="input w-full" />
              </ActionForm>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
