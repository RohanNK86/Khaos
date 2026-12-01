import { compilerCommand, recorderCommand } from "./format";

/** Where contributors get MCPify (public repo). MCPIFY_REPO_URL overrides it for a fork. */
export function repoUrl(env: Record<string, string | undefined> = process.env): string {
  return env.MCPIFY_REPO_URL || "https://github.com/RohanNK86/Khaos.git";
}

/** A task name as the recorder accepts it: snake_case, starting with a letter. Empty when nothing usable is left. */
export function taskName(raw: string | undefined): string {
  const t = (raw ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return /^[a-z]/.test(t) ? t.slice(0, 60) : "";
}

/** Our own demo portals: fake sites, safe to really submit to while recording. */
export const DEMO_SLUGS = new Set(["scholarship", "fees", "buspass", "shop"]);

/**
 * Real websites are recorded as a dry run: the recorder then blocks every request that sends data (any form submit, even
 * "Next" or "Check status"), so you can only record up to the first send. Demo portals record normally.
 */
export function recordsAsDryRun(slug: string): boolean {
  return !DEMO_SLUGS.has(slug);
}

export interface GuideCommands {
  setup: string;
  record: string;
  compile: string;
  /** Windows PowerShell form of `record` (env var syntax differs). */
  recordWindows: string;
}

/**
 * The exact commands of the "Make a tool" guide. Recording and compiling talk to `apiUrl` (the server everyone uses),
 * so the draft shows up on the Hub's Publish page. Real websites are recorded as a dry run; compiling needs no AI key.
 */
export function guideCommands(o: { apiUrl: string; slug: string; origin: string; task: string; repo?: string }): GuideCommands {
  const repo = o.repo ?? repoUrl();
  const task = taskName(o.task) || "<task_name>";
  const recordArgs = `${recorderCommand(o.slug, task)} --url ${o.origin}${recordsAsDryRun(o.slug) ? " --dry-run" : ""}`;
  return {
    setup: [`git clone ${repo} mcpify && cd mcpify`, "corepack enable && pnpm install", "pnpm --filter @mcpify/portals exec playwright install chromium"].join("\n"),
    record: `API_URL=${o.apiUrl} ${recordArgs}`,
    recordWindows: `$env:API_URL="${o.apiUrl}"; ${recordArgs}`,
    compile: `API_URL=${o.apiUrl} ${compilerCommand("<recording file printed by the recorder>")} --no-llm`,
  };
}
