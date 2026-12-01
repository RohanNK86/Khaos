"use server";
/** MCPify Hub mutations. Every call carries the signed-in user's session (httpOnly cookie) to the API. */
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ActionResult } from "../actions";
import { HUB_COOKIE, HUB_COOKIE_OPTS, hub } from "../../lib/hub";
import { errorMessage } from "../../lib/server";

const text = (form: FormData, name: string) => {
  const v = form.get(name);
  return typeof v === "string" ? v.trim() : "";
};

async function run(paths: string[], fn: () => Promise<string>): Promise<ActionResult> {
  try {
    const message = await fn();
    for (const p of paths) revalidatePath(p);
    return { ok: true, message };
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
}

const toolPaths = (id: string) => ["/hub", `/hub/tools/${id}`, "/hub/me", "/hub/leaderboard"];

export async function devLogin(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  try {
    const { token } = await hub.devLogin(text(form, "login"));
    (await cookies()).set(HUB_COOKIE, token, HUB_COOKIE_OPTS);
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
  redirect("/hub/me");
}

export async function logout(): Promise<void> {
  await hub.logout().catch(() => undefined);
  (await cookies()).set(HUB_COOKIE, "", { ...HUB_COOKIE_OPTS, maxAge: 0 });
  redirect("/hub");
}

export async function star(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const id = text(form, "id");
  const on = text(form, "on") === "1";
  return run(toolPaths(id), async () => ((await hub.star(id, on)).starredByMe ? "Starred" : "Star removed"));
}

export async function install(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const id = text(form, "id");
  const on = text(form, "on") === "1";
  return run(toolPaths(id), async () =>
    (await hub.install(id, on)).installedByMe ? "Installed: it is now in your personal MCP" : "Removed from your personal MCP",
  );
}

export async function check(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const id = text(form, "id");
  return run(toolPaths(id), async () => {
    const h = await hub.check(id);
    return `Health check: ${h.status.replace("_", " ")}${h.detail ? ` (${h.detail})` : ""}`;
  });
}

export async function verify(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const id = text(form, "id");
  return run(toolPaths(id), async () => `Verified by ${(await hub.verify(id)).verifiedBy}: full runs are now allowed`);
}

export async function proposeFix(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const id = text(form, "id");
  return run(toolPaths(id), async () => {
    await hub.proposeFix(id, { draftToolId: text(form, "draftToolId"), note: text(form, "note") });
    return "Fix proposed: the author or a maintainer will review it";
  });
}

export async function decideFix(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const id = text(form, "toolId");
  const accept = text(form, "accept") === "1";
  return run(toolPaths(id), async () => {
    await hub.decideFix(text(form, "fixId"), accept);
    return accept ? "Fix accepted: the tool has a new version, a health check is running" : "Fix rejected";
  });
}

export async function createRequest(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  return run(["/hub/requests", "/hub/publish"], async () => {
    const r = await hub.createRequest({ siteUrl: text(form, "siteUrl"), title: text(form, "title"), detail: text(form, "detail") });
    return `Request posted (reward ${r.reward} credits)`;
  });
}

// ── Q&A + AI explainers ────────────────────────────────────────────────────
const qPaths = (id: string) => ["/hub/questions", `/hub/questions/${id}`, "/hub/me", "/hub/leaderboard"];

export async function askQuestion(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  let id: string;
  try {
    const kind = text(form, "kind") === "tutorial" ? "tutorial" : "question";
    const toolId = text(form, "toolId") || undefined;
    const siteUrl = text(form, "siteUrl") || undefined;
    const tags = text(form, "tags").split(",").map((t) => t.trim()).filter(Boolean);
    id = (await hub.ask({ kind, title: text(form, "title"), body: text(form, "body"), tags, ...(toolId ? { toolId } : {}), ...(siteUrl ? { siteUrl } : {}) })).question.id;
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
  revalidatePath("/hub/questions");
  redirect(`/hub/questions/${id}`);
}

export async function answerQuestion(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const id = text(form, "id");
  return run(qPaths(id), async () => {
    await hub.answer(id, text(form, "body"));
    return "Answer posted";
  });
}

export async function voteQuestion(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const id = text(form, "id");
  const kind = text(form, "kind") === "want" ? "want" : "star";
  const v = text(form, "on") === "1";
  return run(qPaths(id), async () => {
    await hub.vote(id, kind, v);
    return v ? (kind === "star" ? "Starred" : "Noted: you need this too") : "Vote removed";
  });
}

export async function starAnswer(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const qid = text(form, "questionId");
  const v = text(form, "on") === "1";
  return run(qPaths(qid), async () => {
    await hub.starAnswer(text(form, "id"), v);
    return v ? "Starred" : "Star removed";
  });
}

export async function acceptAnswer(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const qid = text(form, "questionId");
  return run(qPaths(qid), async () => {
    await hub.accept(text(form, "id"));
    return "Accepted";
  });
}

export async function generateExplainer(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const id = text(form, "id");
  return run(qPaths(id), async () => {
    await hub.explainer(id);
    return "Making the explainer video: this page updates when it is ready (about a minute)";
  });
}

export async function rotateKey(_prev: ActionResult | null, _form: FormData): Promise<ActionResult> {
  return run(["/hub/me"], async () => {
    await hub.rotateKey();
    return "New personal MCP URL created; the old one no longer works";
  });
}

/** Publish a compiled draft. Example inputs come as "name = value" lines (dummy data only). */
export async function publish(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  let id: string;
  try {
    const exampleInputs: Record<string, string> = {};
    for (const line of text(form, "examples").split("\n")) {
      const at = line.indexOf("=");
      if (at > 0) exampleInputs[line.slice(0, at).trim()] = line.slice(at + 1).trim();
    }
    const tags = text(form, "tags").split(",").map((t) => t.trim()).filter(Boolean);
    const requestId = text(form, "requestId") || undefined;
    const listed = await hub.publish({ draftToolId: text(form, "draftToolId"), summary: text(form, "summary"), tags, exampleInputs, ...(requestId ? { requestId } : {}) });
    id = listed.toolId;
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
  revalidatePath("/hub");
  redirect(`/hub/tools/${id}`);
}

/** "Add to my website" (§22): the site owner makes an official copy of a community tool. */
export async function adopt(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const id = text(form, "id");
  const siteId = text(form, "siteId");
  return run([...toolPaths(id), "/sites", `/sites/${siteId}`, "/tools", "/hub/sites"], async () => {
    const { tool } = await hub.adopt(id, siteId);
    return `Added "${tool.title}" to your website as an official tool (v${tool.version}, approved)`;
  });
}
