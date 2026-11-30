import Link from "next/link";
import { ActionForm } from "../../../components/ActionForm";
import { HubBar, NeedsApi } from "../../../components/hub";
import { Card, EmptyState, PageHeader, StatusBadge } from "../../../components/ui";
import { formatTime } from "../../../lib/format";
import { hub, hubMe } from "../../../lib/hub";
import { requestSource } from "../../../lib/server";
import { createRequest } from "../actions";

export default async function HubRequests() {
  const source = await requestSource();
  if (source.mock) return <NeedsApi />;
  const [me, requests] = await Promise.all([hubMe(), hub.requests()]);
  return (
    <>
      <HubBar me={me} active="/hub/requests" />
      <PageHeader title="Request board" subtitle="Ask for a website you need. Whoever publishes a working tool for it earns the reward." />
      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="flex flex-col gap-4">
          {requests.length === 0 ? (
            <EmptyState title="No requests yet">Ask for the first one.</EmptyState>
          ) : (
            requests.map((r) => (
              <article key={r.id} className="card">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-xl">{r.title}</h2>
                  <StatusBadge status={r.status} />
                  <span className="badge bg-yellow-200">+{r.reward} credits</span>
                </div>
                <p className="mt-1 break-all font-mono text-sm">{r.siteUrl}</p>
                {r.detail && <p className="mt-2">{r.detail}</p>}
                <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
                  <span>
                    asked by <b>@{r.author}</b> · {formatTime(r.createdAt)}
                  </span>
                  {r.status === "open" ? (
                    <Link href={`/hub/publish?request=${r.id}`} className="btn ml-auto no-underline">
                      I&apos;ll build it
                    </Link>
                  ) : (
                    r.fulfilledBy && (
                      <Link href={`/hub/tools/${r.fulfilledBy}`} className="ml-auto font-bold underline">
                        See the tool →
                      </Link>
                    )
                  )}
                </div>
              </article>
            ))
          )}
        </div>
        <Card title="Ask for a website">
          {me ? (
            <ActionForm action={createRequest} hidden={{}} label="Post request" variant="btn-primary">
              <input name="title" required minLength={3} maxLength={120} placeholder="e.g. KSRTC student bus pass renewal" className="input w-full" />
              <input name="siteUrl" type="url" required placeholder="https://…" className="input w-full" />
              <textarea name="detail" rows={4} maxLength={1000} placeholder="Which task? Anything tricky (OTP, uploads)?" className="input w-full" />
            </ActionForm>
          ) : (
            <p>
              <Link href="/hub/login" className="underline">Sign in</Link> to post a request.
            </p>
          )}
        </Card>
      </div>
    </>
  );
}
