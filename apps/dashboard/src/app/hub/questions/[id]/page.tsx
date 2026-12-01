import Link from "next/link";
import { notFound } from "next/navigation";
import { HUB_CREDITS, HUB_EXPLAINER_MIN_VOTES } from "@mcpify/contracts";
import { ActionForm } from "../../../../components/ActionForm";
import { ExplainerPlayer, RefreshWhile } from "../../../../components/ExplainerPlayer";
import { Avatar, HubBar, NeedsApi, QuestionBadges } from "../../../../components/hub";
import { Card, PageHeader } from "../../../../components/ui";
import { ApiError } from "../../../../lib/api";
import { formatTime } from "../../../../lib/format";
import { hub, hubMe } from "../../../../lib/hub";
import { requestSource } from "../../../../lib/server";
import { acceptAnswer, answerQuestion, generateExplainer, starAnswer, voteQuestion } from "../../actions";

export default async function HubQuestion({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const source = await requestSource();
  if (source.mock) return <NeedsApi />;
  const [me, thread] = await Promise.all([
    hubMe(),
    hub.thread(id).catch((e: unknown) => {
      if (e instanceof ApiError && e.status === 404) notFound();
      throw e;
    }),
  ]);
  const { question: q, answers } = thread;
  const tool = q.toolId ? await source.client.getTool(q.toolId).catch(() => undefined) : undefined;
  const mine = me?.user.login === q.author;
  const canAccept = mine || me?.maintainer === true;
  const ex = q.explainer;

  return (
    <>
      <HubBar me={me} active="/hub/questions" />
      <RefreshWhile active={ex?.status === "generating"} />
      <PageHeader
        title={q.title}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <Avatar login={q.author} size={22} /> <b>@{q.author}</b> · {formatTime(q.createdAt)}
            <QuestionBadges q={q} />
          </span>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="flex flex-col gap-6">
          {q.body && (
            <Card>
              <p className="whitespace-pre-wrap text-lg">{q.body}</p>
              {(tool || q.siteUrl) && (
                <p className="mt-3 text-sm">
                  {tool && (
                    <>
                      About the tool <Link href={`/tools/${tool.id}`} className="font-bold underline">{tool.title}</Link>
                    </>
                  )}
                  {tool && q.siteUrl && " · "}
                  {q.siteUrl && <span className="break-all font-mono">{q.siteUrl}</span>}
                </p>
              )}
            </Card>
          )}

          {ex?.status === "ready" && ex.videoBlobId && (
            <Card title={`🎬 AI explainer (${Math.round(ex.durationSec ?? 0)} s)`}>
              <ExplainerPlayer explainer={ex} />
              <p className="mt-3 text-sm text-neutral-700">
                Script {ex.scriptBy === "ai" ? "written by MCPify's AI (Claude Haiku) from the answers below" : "built from the answers and the tool's steps"}
                {" "}· made for @{ex.requestedBy}&apos;s request · {ex.readyAt ? formatTime(ex.readyAt) : ""}. Check dates and rules on the official site.
              </p>
            </Card>
          )}
          {ex?.status === "generating" && (
            <Card title="🎬 Making the explainer video…">
              <p>MCPify is writing the script and recording the video. This page refreshes by itself (about a minute).</p>
            </Card>
          )}

          <Card title={`${answers.length} answer${answers.length === 1 ? "" : "s"}`}>
            <div className="flex flex-col gap-4">
              {answers.length === 0 && <p>No answers yet. Be the first to help.</p>}
              {answers.map((a) => (
                <article key={a.id} className={`border-2 border-ink p-3 ${a.accepted ? "bg-green-100" : "bg-white"}`} data-answer={a.id}>
                  <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
                    <Avatar login={a.author} size={20} /> <b>@{a.author}</b> · {formatTime(a.createdAt)}
                    {a.accepted && <span className="badge bg-green-300">✔ accepted</span>}
                    <span className="ml-auto font-bold">★ {a.stars}</span>
                  </div>
                  <p className="whitespace-pre-wrap">{a.body}</p>
                  {me && (
                    <div className="mt-2 flex flex-wrap gap-3">
                      {me.user.login !== a.author && (
                        <ActionForm action={starAnswer} hidden={{ id: a.id, questionId: q.id, on: a.starredByMe ? "0" : "1" }} label={a.starredByMe ? "★ Unstar" : "☆ Helpful"} />
                      )}
                      {canAccept && !a.accepted && <ActionForm action={acceptAnswer} hidden={{ id: a.id, questionId: q.id }} label="✔ Accept" />}
                    </div>
                  )}
                </article>
              ))}
            </div>
          </Card>

          {me ? (
            <Card title="Your answer">
              <ActionForm action={answerQuestion} hidden={{ id: q.id }} label="Post answer" variant="btn-primary">
                <textarea name="body" required minLength={2} maxLength={4000} rows={5} placeholder="Explain step by step. Never post passwords, OTPs or ID numbers." className="input w-full" />
              </ActionForm>
            </Card>
          ) : (
            <p>
              <Link href="/hub/login" className="underline">Sign in</Link> to answer.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-6">
          <Card title="Votes">
            <div className="mb-3 flex flex-wrap gap-4 text-lg font-bold">
              <span>★ {q.stars} stars</span>
              <span>🙋 {q.wants} need this</span>
            </div>
            {me && !mine ? (
              <div className="flex flex-col gap-3">
                <ActionForm action={voteQuestion} hidden={{ id: q.id, kind: "star", on: q.starredByMe ? "0" : "1" }} label={q.starredByMe ? "★ Unstar" : "☆ Good question"} />
                <ActionForm action={voteQuestion} hidden={{ id: q.id, kind: "want", on: q.wantedByMe ? "0" : "1" }} label={q.wantedByMe ? "🙋 I don't need it any more" : "🙋 I need this too"} />
              </div>
            ) : (
              !me && <p><Link href="/hub/login" className="underline">Sign in</Link> to vote.</p>
            )}
            <p className="mt-3 text-sm">
              The most-voted question with at least {HUB_EXPLAINER_MIN_VOTES} votes becomes the next AI explainer video.
              {q.upNext && <b> This one is up next.</b>}
            </p>
          </Card>

          {me?.maintainer && ex?.status !== "generating" && (
            <Card title="Maintainer">
              <ActionForm
                action={generateExplainer}
                hidden={{ id: q.id }}
                label={ex?.status === "ready" ? "Re-make the explainer video" : "Generate the explainer video"}
                variant={q.upNext ? "btn-primary" : ""}
                disabled={!answers.length && !q.toolId}
              />
              {!answers.length && !q.toolId && <p className="mt-2 text-sm">Needs at least one answer or a linked tool.</p>}
              {ex?.status === "failed" && <p className="mt-2 text-sm text-red-700">Last attempt failed: {ex.error}</p>}
            </Card>
          )}

          <Card title="Credits">
            <ul className="list-disc pl-5 text-sm">
              <li>+{HUB_CREDITS.answerAccepted} when the asker accepts your answer</li>
              <li>+{HUB_CREDITS.answerStar} for each ★ on your answer</li>
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
