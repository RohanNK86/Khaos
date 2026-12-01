import Link from "next/link";
import type { Tool } from "@mcpify/contracts";
import { ActionForm } from "../../../components/ActionForm";
import { CopyButton } from "../../../components/CopyButton";
import { HubBar, NeedsApi } from "../../../components/hub";
import { Card, EmptyState, PageHeader, RiskBadge } from "../../../components/ui";
import { formatTime } from "../../../lib/format";
import { guideCommands } from "../../../lib/guide";
import { hub, hubMe } from "../../../lib/hub";
import { publicApiUrl, requestSource } from "../../../lib/server";
import { publish } from "../actions";

/** "name = " lines for every input of the draft, so the contributor only types dummy values. */
function exampleTemplate(tool: Tool): string {
  const props = (tool.inputSchema.properties ?? {}) as Record<string, { title?: string; sensitive?: boolean }>;
  return Object.entries(props)
    .filter(([, p]) => !p.sensitive)
    .map(([k]) => `${k} = `)
    .join("\n");
}

function Command({ text }: { text: string }) {
  return (
    <div className="flex flex-wrap items-start gap-3">
      <pre className="code min-w-0 flex-1 whitespace-pre-wrap break-all">{text}</pre>
      <CopyButton text={text} />
    </div>
  );
}

export default async function HubPublish({ searchParams }: { searchParams: Promise<{ draft?: string; request?: string }> }) {
  const q = await searchParams;
  const source = await requestSource();
  if (source.mock) return <NeedsApi />;
  const [me, drafts, listings, requests, sites] = await Promise.all([
    hubMe(),
    source.client.listTools({ status: "draft" }),
    hub.list(),
    hub.requests(),
    source.client.listSites(),
  ]);
  const listed = new Set(listings.map((l) => l.toolId));
  const open = drafts.filter((d) => !listed.has(d.id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const chosen = open.find((d) => d.id === q.draft);
  const openRequests = requests.filter((r) => r.status === "open");
  const site = sites.find((x) => x.slug === "buspass") ?? sites[0];
  const cmd = guideCommands({ apiUrl: publicApiUrl(), slug: site?.slug ?? "<site>", origin: site?.origin ?? "<start url>", task: "check_pass_status" });

  return (
    <>
      <HubBar me={me} active="/hub/publish" />
      <PageHeader title="Publish a tool" subtitle="Record a task once on a website, compile it, and share it with everyone." />
      <div className="grid gap-6 lg:grid-cols-[2fr_3fr]">
        <Card title="1 · Record and compile (on your laptop)">
          <ol className="flex list-inside list-decimal flex-col gap-3">
            <li>
              Get MCPify once: <Command text={cmd.setup} />
            </li>
            <li>
              Record the task once in the browser that opens (dummy data), then press <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd>:
              <Command text={cmd.record} />
            </li>
            <li>
              Compile it into a draft (no AI key needed):
              <Command text={cmd.compile} />
            </li>
            <li>Pick the draft on the right and publish it.</li>
          </ol>
          <p className="mt-4 text-sm">
            Passwords, OTPs and CAPTCHAs are never stored in a recording. Unverified tools only run as dry runs until a maintainer verifies
            them.{" "}
            <Link href="/hub/guide" className="font-bold underline">
              Step-by-step guide →
            </Link>
          </p>
        </Card>

        <Card title="2 · Publish your draft">
          {!me ? (
            <p>
              <Link href="/hub/login" className="underline">Sign in</Link> to publish.
            </p>
          ) : open.length === 0 ? (
            <EmptyState title="No unpublished drafts">Compile a recording first (step 1); its draft shows up here.</EmptyState>
          ) : (
            <>
              <form className="mb-4 flex flex-wrap items-end gap-3">
                <label className="flex flex-1 flex-col font-bold">
                  Draft
                  <select name="draft" defaultValue={chosen?.id ?? ""} className="input mt-1">
                    <option value="" disabled>
                      Choose a compiled draft…
                    </option>
                    {open.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.title} · {d.name} · {formatTime(d.createdAt)}
                      </option>
                    ))}
                  </select>
                </label>
                {q.request && <input type="hidden" name="request" value={q.request} />}
                <button className="btn">Use this draft</button>
              </form>
              {chosen && (
                <>
                  <div className="mb-4 flex flex-wrap gap-2">
                    {chosen.steps.map((s) => (
                      <span key={s.id} className="flex items-center gap-1 border border-line bg-white px-2 py-1 text-sm">
                        {s.intent} <RiskBadge risk={s.risk} />
                      </span>
                    ))}
                  </div>
                  <ActionForm action={publish} hidden={{ draftToolId: chosen.id }} label="Publish to the Hub" variant="btn-primary">
                    <label className="flex w-full flex-col font-bold">
                      Summary
                      <input name="summary" required maxLength={500} defaultValue={chosen.description} className="input mt-1" />
                    </label>
                    <label className="flex w-full flex-col font-bold">
                      Tags (comma separated)
                      <input name="tags" placeholder="scholarship, karnataka, students" className="input mt-1" />
                    </label>
                    <label className="flex w-full flex-col font-bold">
                      Example inputs for the health check (dummy data only, one per line)
                      <textarea name="examples" rows={8} defaultValue={exampleTemplate(chosen)} className="input mt-1 font-mono" />
                    </label>
                    {openRequests.length > 0 && (
                      <label className="flex w-full flex-col font-bold">
                        Fulfils a request? (reward paid when the health check passes)
                        <select name="requestId" defaultValue={q.request ?? ""} className="input mt-1">
                          <option value="">No</option>
                          {openRequests.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.title} (+{r.reward})
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </ActionForm>
                </>
              )}
            </>
          )}
        </Card>
      </div>
    </>
  );
}
