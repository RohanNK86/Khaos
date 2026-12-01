import Link from "next/link";
import type { ReactNode } from "react";
import type { HubHealth, HubListingView, HubMe, HubQuestion } from "@mcpify/contracts";
import { formatTime } from "../lib/format";
import { logout } from "../app/hub/actions";

const TABS = [
  ["/hub", "Browse"],
  ["/hub/sites", "Websites"],
  ["/hub/guide", "Make a tool"],
  ["/hub/publish", "Publish"],
  ["/hub/questions", "Q&A"],
  ["/hub/requests", "Requests"],
  ["/hub/leaderboard", "Leaderboard"],
  ["/hub/me", "My MCP"],
] as const;

/** Hub header: tabs + who is signed in. */
export function HubBar({ me, active }: { me?: HubMe; active: string }) {
  return (
    <div className="mb-6 flex flex-wrap items-center gap-3 border-b border-ink pb-4">
      <span className="font-display text-3xl font-extrabold uppercase">
        MCPify <span className="text-orange">Hub</span>
      </span>
      <nav className="flex flex-wrap gap-2">
        {TABS.map(([href, label]) => (
          <Link key={href} href={href} className={`border px-3 py-1 font-display font-bold uppercase tracking-[0.06em] no-underline transition-colors ${active === href ? "border-orange bg-orange" : "border-line bg-white hover:border-ink hover:bg-ink hover:text-cream"}`}>
            {label}
          </Link>
        ))}
      </nav>
      <div className="ml-auto flex items-center gap-3">
        {me ? (
          <>
            <Avatar login={me.user.login} url={me.user.avatarUrl} />
            <span className="font-bold">@{me.user.login}</span>
            <span className="badge bg-yellow-200">{me.credits} credits</span>
            <form action={logout}>
              <button className="btn">Sign out</button>
            </form>
          </>
        ) : (
          <Link href="/hub/login" className="btn btn-primary no-underline">
            Sign in
          </Link>
        )}
      </div>
    </div>
  );
}

export function Avatar({ login, url, size = 28 }: { login: string; url?: string; size?: number }) {
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element -- remote GitHub avatars, no image optimisation needed
    return <img src={url} alt="" width={size} height={size} className="rounded-full border border-ink" />;
  }
  return (
    <span className="inline-flex items-center justify-center rounded-full border border-ink bg-orange font-bold" style={{ width: size, height: size }}>
      {login.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function TrustBadge({ verified }: { verified: boolean }) {
  return verified ? (
    <span className="badge bg-green-300" title="A maintainer verified this tool: full runs are allowed">✔ verified</span>
  ) : (
    <span className="badge bg-yellow-200" title="Not verified yet: runs are dry runs only (fill and check, nothing is sent)">community · preview</span>
  );
}

const HEALTH: Record<HubHealth["status"], [string, string]> = {
  unchecked: ["bg-white", "not checked"],
  checking: ["bg-blue-200", "checking…"],
  passing: ["bg-green-300", "✔ passing"],
  failing: ["bg-red-300", "✖ failing"],
  needs_input: ["bg-yellow-200", "needs input"],
};

export function HealthBadge({ health }: { health: HubHealth }) {
  const [cls, label] = HEALTH[health.status];
  return (
    <span className={`badge ${cls}`} title={health.detail}>
      health: {label}
    </span>
  );
}

export function ListingCard({ l }: { l: HubListingView }) {
  return (
    <article className="card flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <Link href={`/hub/tools/${l.toolId}`} className="font-display text-xl underline">
            {l.tool.title}
          </Link>
          <div className="font-mono text-sm">{l.site.slug}/{l.tool.name}</div>
        </div>
        <span className="whitespace-nowrap text-lg font-bold" title="stars">
          ★ {l.stars}
        </span>
      </div>
      <p>{l.summary}</p>
      <div className="flex flex-wrap gap-2">
        <TrustBadge verified={l.verified} />
        <HealthBadge health={l.health} />
        {l.adoptedAs && <span className="badge bg-green-300">Adopted by the site owner ✓</span>}
        {l.tags.map((t) => (
          <Link key={t} href={`/hub?q=${encodeURIComponent(t)}`} className="badge bg-cream no-underline">
            #{t}
          </Link>
        ))}
      </div>
      <div className="mt-auto flex items-center gap-2 text-sm">
        <Avatar login={l.author} url={l.authorAvatarUrl} size={22} />
        <Link href={`/hub?author=${encodeURIComponent(l.author)}`} className="font-bold">
          @{l.author}
        </Link>
        <span className="ml-auto">
          {l.installs} installs · {l.runs} runs · {l.site.name}
        </span>
      </div>
    </article>
  );
}

/** Shown on Hub pages when the dashboard runs on mock data (the Hub needs the real API). */
export function NeedsApi({ children }: { children?: ReactNode }) {
  return (
    <div className="card bg-yellow-100">
      <p className="font-display text-xl">The Hub needs the MCPify API</p>
      <p className="mt-1">Start it with <code>pnpm demo:all</code> (or set API_URL). {children}</p>
    </div>
  );
}

/** One question in the Q&A list: votes, title, kind, answers, explainer state. */
export function QuestionRow({ q }: { q: HubQuestion }) {
  return (
    <article className={`card flex gap-4 ${q.upNext ? "border-accent" : ""}`}>
      <div className="flex w-16 shrink-0 flex-col items-center gap-1 text-center text-sm">
        <span className="text-2xl font-bold">{q.votes}</span>
        <span>votes</span>
        <span className={`badge ${q.answers ? (q.acceptedAnswerId ? "bg-green-300" : "bg-white") : "bg-yellow-200"}`}>
          {q.acceptedAnswerId ? "✔ " : ""}
          {q.answers} ans
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <Link href={`/hub/questions/${q.id}`} className="font-display text-lg underline">
          {q.title}
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <QuestionBadges q={q} />
          {q.tags.map((t) => (
            <span key={t} className="badge bg-cream">#{t}</span>
          ))}
          <span className="ml-auto">
            ★ {q.stars} · 🙋 {q.wants} · @{q.author} · {formatTime(q.createdAt)}
          </span>
        </div>
      </div>
    </article>
  );
}

export function QuestionBadges({ q }: { q: HubQuestion }) {
  return (
    <>
      <span className={`badge ${q.kind === "tutorial" ? "bg-sky-200" : "bg-white"}`}>{q.kind === "tutorial" ? "tutorial request" : "question"}</span>
      {q.upNext && <span className="badge bg-orange">🎬 up next for AI video</span>}
      {q.explainer?.status === "generating" && <span className="badge bg-blue-200">🎬 making video…</span>}
      {q.explainer?.status === "ready" && <span className="badge bg-green-300">🎬 video ready</span>}
    </>
  );
}
