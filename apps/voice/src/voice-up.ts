/**
 * pnpm voice:up — one command for voice testing:
 *  1. opens a temporary public HTTPS tunnel to the local MCP server (:4100) with project-local cloudflared,
 *  2. registers that URL with ElevenLabs as a fresh MCP server (removes the previous MCPify one),
 *  3. creates the "MCPify Sahayak" agent the first time (saves ELEVENLABS_AGENT_ID in .env), else points it at the new server
 *     and updates its instructions and greeting from agent-config.json,
 *  4. keeps the tunnel open until Ctrl+C.
 * Nothing here spends voice characters; only talking to the agent does. Start `pnpm demo` first.
 *
 * `pnpm voice:up --url https://<host>/mcp` reuses a public MCP URL that already works (e.g. the one `pnpm telegram`
 * prints, or https://mcp.<domain>/mcp on AWS): no second tunnel, and the command exits once the agent is updated.
 */
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { ElevenLabs, type AgentConfig } from "./elevenlabs.js";

const ROOT = resolve(fileURLToPath(new URL("../../..", import.meta.url)));
const ENV = resolve(ROOT, ".env");
const SERVER_NAME = "MCPify (local tunnel)";

function setEnv(key: string, value: string) {
  const lines = readFileSync(ENV, "utf8").split("\n");
  const i = lines.findIndex((l) => l.startsWith(`${key}=`));
  if (i >= 0) lines[i] = `${key}=${value}`;
  else lines.push(`${key}=${value}`);
  writeFileSync(ENV, lines.join("\n"));
}

async function waitForMcp() {
  for (let i = 0; i < 30; i++) {
    const ok = await fetch("http://localhost:4100/health").then((r) => r.ok, () => false);
    if (ok) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("MCP server is not running on :4100. Start it first with `pnpm demo` in another terminal.");
}

function openTunnel(): Promise<{ url: string; stop(): void }> {
  return new Promise((res, rej) => {
    // pnpm installs a .cmd shim on Windows. A Unix-style shim cannot be
    // executed there, and an unhandled spawn error used to crash `voice:up`.
    const args = ["tunnel", "--url", "http://localhost:4100", "--http-host-header", "localhost:4100"];
    const bin = resolve(ROOT, "node_modules/.bin", process.platform === "win32" ? "cloudflared.cmd" : "cloudflared");
    // cmd.exe is required for a Windows .cmd shim. Invoke it explicitly rather
    // than `shell: true`, which triggers Node's unsafe-argument warning.
    const proc = process.platform === "win32"
      ? spawn(process.env.ComSpec ?? "cmd.exe", ["/d", "/s", "/c", `"${bin}" ${args.join(" ")}`], { stdio: ["ignore", "pipe", "pipe"] })
      : spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    const timer = setTimeout(() => rej(new Error("cloudflared did not print a URL within 30 s")), 30_000);
    const onData = (b: Buffer) => {
      const m = b.toString().match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
      if (m) {
        clearTimeout(timer);
        res({ url: m[0], stop: () => proc.kill("SIGINT") });
      }
    };
    proc.stdout.on("data", onData);
    proc.stderr.on("data", onData);
    proc.on("error", (error) => {
      clearTimeout(timer);
      rej(new Error(`could not start cloudflared: ${error.message}`));
    });
    proc.on("exit", (code) => rej(new Error(`cloudflared exited (${code})`)));
  });
}

/** `--url <https://…/mcp>` (or VOICE_MCP_URL): an MCP URL that is already public. */
function givenUrl(): string | undefined {
  const i = process.argv.indexOf("--url");
  const raw = (i >= 0 ? process.argv[i + 1] : undefined) ?? process.env.VOICE_MCP_URL;
  if (!raw) return undefined;
  const u = new URL(raw);
  if (u.protocol !== "https:") throw new Error("--url must be an https URL (ElevenLabs only reaches public HTTPS servers)");
  return u.pathname.endsWith("/mcp") ? u.toString() : new URL("/mcp", u).toString();
}

async function waitPublic(url: string, fresh = true) {
  if (fresh) await new Promise((r) => setTimeout(r, 8000)); // let the new hostname reach DNS before the first lookup (avoids a cached "not found")
  for (let i = 0; i < 40; i++) {
    const ok = await fetch(`${url}/health`, { signal: AbortSignal.timeout(5000) }).then((r) => r.ok, () => false);
    if (ok) return;
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error("the tunnel URL did not become reachable");
}

async function main() {
  try { process.loadEnvFile(ENV); } catch { /* handled below */ }
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new Error("ELEVENLABS_API_KEY is empty in .env");
  const el = new ElevenLabs(key);
  const given = givenUrl();
  let tunnel: { url: string; stop(): void } | undefined;
  let mcpUrl: string;
  if (given) {
    mcpUrl = given;
    await waitPublic(given.replace(/\/mcp\/?$/, ""), false);
    console.log(`[voice] using the public MCP URL you gave: ${mcpUrl}`);
  } else {
    await waitForMcp();
    const t = await openTunnel();
    tunnel = t;
    process.on("exit", () => t.stop());
    mcpUrl = `${t.url}/mcp`;
    console.log(`[voice] tunnel opened, waiting for it to be reachable…`);
    await waitPublic(t.url);
    console.log(`[voice] public MCP URL (temporary): ${mcpUrl}`);
  }

  const old = (await el.listMcpServers()).mcp_servers.filter((s) => s.config.name === SERVER_NAME);
  const server = await el.createMcpServer(mcpUrl, SERVER_NAME);
  console.log(`[voice] registered MCP server ${server.id} with ElevenLabs`);

  let agentId = process.env.ELEVENLABS_AGENT_ID;
  if (!agentId) {
    const config = JSON.parse(readFileSync(resolve(ROOT, "apps/voice/agent-config.json"), "utf8").replace("REPLACE_WITH_MCP_SERVER_ID", server.id));
    agentId = (await el.createAgent(config)).agent_id;
    setEnv("ELEVENLABS_AGENT_ID", agentId);
    console.log(`[voice] created agent "MCPify Sahayak" ${agentId} (saved to .env)`);
  } else {
    const config = JSON.parse(readFileSync(resolve(ROOT, "apps/voice/agent-config.json"), "utf8")) as AgentConfig;
    await el.updateAgent(agentId, config, [server.id]);
    console.log(`[voice] agent ${agentId} now uses the new MCP server, with the latest instructions and greeting`);
  }
  setEnv("PUBLIC_MCP_URL", mcpUrl);
  for (const s of old) console.log(`[voice] old registration ${s.id}: ${(await el.deleteMcpServer(s.id)) ? "removed" : "left (remove it in the dashboard if you like)"}`);

  console.log("\n[voice] Ready. Talk from the Sahayak button (Bus Pass portal, voice page) or the agent in the ElevenLabs dashboard.");
  if (!tunnel) {
    console.log("[voice] Talking uses your free ElevenLabs allowance: keep test calls short. Keep the process serving that URL running.\n");
    return;
  }
  console.log("[voice] Talking uses your free ElevenLabs allowance: keep test calls short. Press Ctrl+C to close the tunnel.\n");
  const t = tunnel;
  process.on("SIGINT", () => { t.stop(); console.log("[voice] tunnel closed"); process.exit(0); });
  await new Promise(() => undefined);
}

main().catch((e) => {
  const msg = (e as Error).message;
  console.error(`[voice] ${msg}`);
  if (msg.includes("convai_mcp_servers_disabled")) {
    console.error("[voice] MCP is switched off for your ElevenLabs workspace. In the ElevenLabs dashboard open Agents → Integrations (MCP servers),");
    console.error("[voice] read and accept the Model Context Protocol Server Terms, then run `pnpm voice:up` again. Nothing was created.");
  }
  process.exit(1);
});
