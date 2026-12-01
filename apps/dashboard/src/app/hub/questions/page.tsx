import Link from "next/link";
import { HUB_EXPLAINER_MIN_VOTES, type HubQuestion } from "@mcpify/contracts";
import { ActionForm } from "../../../components/ActionForm";
import { HubBar, NeedsApi, QuestionRow } from "../../../components/hub";
import { Card, EmptyState, PageHeader } from "../../../components/ui";
import { hub, hubMe } from "../../../lib/hub";
import { requestSource } from "../../../lib/server";
import { askQuestion, generateExplainer } from "../actions";

export default async function HubQuestions({ searchParams }: { searchParams: Promise<{ q?: string; sort?: string; kind?: string; tool?: string }> }) {
  const q = await searchParams;
  const source = await requestSource();
  if (source.mock) return <NeedsApi />;
  const [me, questions, all, tools] = await Promise.all([
    hubMe(),
    hub.questions({ q: q.q, sort: q.sort, kind: q.kind }),
    hub.questions(),
    source.client.listTools({ status: "approved" }),
  ]);
  const upNext = all.find((x) => x.upNext);
  const videos = all.filter((x) => x.explainer?.status === "ready");
  return (
    <>
      <HubBar me={me} active="/hub/questions" />
      <PageHeader
        title="Questions & tutorials"
        subtitle={`Ask how to do something on a website or with a tool, answer others, and vote. The most wanted question (at least ${HUB_EXPLAINER_MIN_VOTES} stars or "I need this too") gets an AI explainer video from MCPify.`}
      />
      {upNext && <UpNext q={upNext} maintainer={me?.maintainer === true} />}
      {videos.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-2 font-display text-xl">🎬 Explainer videos</h2>
          <div className="flex flex-wrap gap-3">
            {videos.map((v) => (
              <Link key={v.id} href={`/hub/questions/${v.id}`} className="card max-w-xs no-underline hover:bg-cream">
                <span className="badge bg-green-300">video · {Math.round(v.explainer!.durationSec ?? 0)} s</span>
                <p className="mt-2 font-bold">{v.title}</p>
              </Link>
            ))}
          </div>
        </section>
      )}
      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="flex flex-col gap-4">
          <form className="flex flex-wrap items-center gap-3">
            <input name="q" defaultValue={q.q ?? ""} placeholder="Search questions…" className="input min-w-60 flex-1" />
            <select name="sort" defaultValue={q.sort ?? "top"} className="input">
              <option value="top">Most wanted</option>
              <option value="new">Newest</option>
              <option value="unanswered">Unanswered</option>
            </select>
            <select name="kind" defaultValue={q.kind ?? ""} className="input">
              <option value="">Questions + tutorials</option>
              <option value="question">Questions</option>
              <option value="tutorial">Tutorial requests</option>
            </select>
            <button className="btn">Search</button>
          </form>
          {questions.length === 0 ? (
            <EmptyState title={q.q || q.kind || q.sort === "unanswered" ? "Nothing matches" : "No questions yet"}>Ask the first one.</EmptyState>
          ) : (
            questions.map((x) => <QuestionRow key={x.id} q={x} />)
          )}
        </div>
        <Card title="Ask the community">
          {me ? (
            <ActionForm action={askQuestion} hidden={{}} label="Post" variant="btn-primary">
              <select name="kind" defaultValue="question" className="input w-full">
                <option value="question">A question</option>
                <option value="tutorial">A tutorial request (&quot;show me how to…&quot;)</option>
              </select>
              <input name="title" required minLength={8} maxLength={160} placeholder="e.g. How do I renew my bus pass?" className="input w-full" />
              <textarea name="body" rows={4} maxLength={4000} placeholder="Details: what you tried, where you got stuck. Never post passwords, OTPs or ID numbers." className="input w-full" />
              <select name="toolId" defaultValue={q.tool ?? ""} className="input w-full">
                <option value="">About a tool? (optional)</option>
                {tools.map((t) => (
                  <option key={t.id} value={t.id}>{t.title}</option>
                ))}
              </select>
              <input name="siteUrl" type="url" placeholder="Website (optional) https://…" className="input w-full" />
              <input name="tags" placeholder="tags, comma separated" className="input w-full" />
            </ActionForm>
          ) : (
            <p>
              <Link href="/hub/login" className="underline">Sign in</Link> to ask or answer.
            </p>
          )}
        </Card>
      </div>
    </>
  );
}

function UpNext({ q, maintainer }: { q: HubQuestion; maintainer: boolean }) {
  return (
    <section className="card mb-6 bg-orange">
      <p className="font-display text-xl">🎬 Up next for an AI explainer video</p>
      <p className="mt-1">
        <Link href={`/hub/questions/${q.id}`} className="font-bold underline">{q.title}</Link> · {q.votes} votes ({q.stars} ★, {q.wants} need it)
        {q.explainer?.status === "failed" && " · the last attempt failed"}
      </p>
      {maintainer && (
        <div className="mt-3">
          <ActionForm action={generateExplainer} hidden={{ id: q.id }} label="Generate the explainer video" disabled={q.answers === 0 && !q.toolId} />
        </div>
      )}
    </section>
  );
}
