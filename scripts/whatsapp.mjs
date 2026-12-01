#!/usr/bin/env node
/**
 * `pnpm whatsapp` / `pnpm telegram`: everything the chat bot (n8n, WhatsApp or Telegram) needs, on this laptop, in one command.
 *  1. two free Cloudflare quick tunnels: the MCP server (:4100) and the dashboard (:3000, seal page + CAPTCHA pictures);
 *  2. the demo stack (API, portals, MCP server, dashboard) started with DASHBOARD_URL = the public dashboard URL,
 *     so seal links and CAPTCHA pictures in tool results open on a phone.
 * Prints the URL to paste into n8n's MCP Client Tool. Ctrl+C stops everything (tunnel URLs change on every start).
 * Stop `pnpm demo` / the dashboard first: this starts them itself.
 */
import { spawn } from "node:child_process";
import { createConnection } from "node:net";

const PORTS = { 3000: "dashboard", 4000: "API", 4100: "MCP server", 5101: "portal" };
const children = [];

const inUse = (port) => new Promise((done) => {
  const s = createConnection({ port, host: "127.0.0.1" });
  s.once("connect", () => { s.destroy(); done(true); });
  s.once("error", () => done(false));
});

function run(cmd, args, opts = {}) {
  const child = spawn(cmd, args, { stdio: opts.capture ? ["ignore", "pipe", "pipe"] : "inherit", env: { ...process.env, ...opts.env }, cwd: opts.cwd });
  children.push(child);
  return child;
}

/** One attempt at a quick tunnel: resolves with its https URL (cloudflared prints it on stderr). */
function tunnelOnce(port, hostHeader) {
  return new Promise((resolve, reject) => {
    const args = ["exec", "cloudflared", "tunnel", "--no-autoupdate", "--url", `http://localhost:${port}`, ...(hostHeader ? ["--http-host-header", `localhost:${port}`] : [])];
    const child = run("pnpm", args, { capture: true });
    let log = "";
    const timer = setTimeout(() => { child.kill("SIGINT"); reject(new Error(`no tunnel URL for :${port} after 60 s`)); }, 60_000);
    const onData = (buf) => {
      log = (log + buf.toString()).slice(-2000);
      const m = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(buf.toString());
      if (m) { clearTimeout(timer); resolve(m[0]); }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("exit", (code) => {
      clearTimeout(timer);
      const why = log.split("\n").filter((l) => /ERR|error|failed|429/i.test(l)).slice(-2).join("\n   ");
      reject(new Error(`cloudflared for :${port} exited (${code})${why ? `\n   ${why}` : ""}`));
    });
  });
}

/** Quick tunnels are rate-limited (HTTP 429 after many starts): retry with growing waits before giving up. */
async function tunnel(port, hostHeader) {
  const waits = [15, 30, 60, 120];
  for (let i = 0; ; i++) {
    try { return await tunnelOnce(port, hostHeader); } catch (err) {
      if (i >= waits.length) throw new Error(`${err.message}\n   Cloudflare's free quick tunnels are refusing new tunnels for now (rate limit). Wait 15-30 min and try again.`);
      console.log(`[chatbot] tunnel for :${port} failed (${err.message.split("\n").slice(-1)[0].trim()}); retrying in ${waits[i]} s…`);
      await new Promise((r) => setTimeout(r, waits[i] * 1000));
    }
  }
}

async function waitFor(url, ms = 180_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { if ((await fetch(url)).status < 500) return true; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 1500));
  }
  return false;
}

function stopAll() {
  for (const c of children) { try { c.kill("SIGINT"); } catch { /* already gone */ } }
}
process.on("SIGINT", () => { stopAll(); process.exit(0); });
process.on("SIGTERM", () => { stopAll(); process.exit(0); });

const busy = [];
for (const [port, name] of Object.entries(PORTS)) if (await inUse(Number(port))) busy.push(`${name} (:${port})`);
if (busy.length) {
  console.error(`Already running: ${busy.join(", ")}. Stop \`pnpm demo\` and the dashboard first (Ctrl+C in their terminals), then run this command again.`);
  process.exit(1);
}

console.log("[chatbot] opening two free Cloudflare tunnels…");
// one after the other: two simultaneous requests trip the quick-tunnel rate limit more often
let mcpBase, dashboardUrl;
try {
  mcpBase = await tunnel(4100, true);
  dashboardUrl = await tunnel(3000, false);
} catch (err) {
  console.error(`[chatbot] ${err.message}`);
  stopAll();
  process.exit(1);
}

console.log("[chatbot] starting MCPify with public seal links…");
const env = { DASHBOARD_URL: dashboardUrl };
await new Promise((done) => run("pnpm", ["build:web"]).on("exit", done));
run("pnpm", ["--parallel", "--filter", "@mcpify/api", "--filter", "@mcpify/portals", "--filter", "@mcpify/mcp-server", "start"], { env });
// production build: small minified files load reliably on a phone through the tunnel (the dev server's are huge)
console.log("[chatbot] building the dashboard (1-2 min)…");
const built = await new Promise((done) => run("pnpm", ["--filter", "@mcpify/dashboard", "build"]).on("exit", (code) => done(code === 0)));
if (!built) { console.error("[chatbot] dashboard build failed; see above"); stopAll(); process.exit(1); }
run("pnpm", ["--filter", "@mcpify/dashboard", "start"], { env });

const ok = (await waitFor("http://localhost:4000/health")) && (await waitFor("http://localhost:4100/")) && (await waitFor("http://localhost:3000/seal/setup"));
const line = "─".repeat(72);
console.log(`\n${line}
 MCPify for the chat bot (WhatsApp / Telegram) is ${ok ? "ready" : "starting (some parts are still loading)"}

 n8n → MCP Client Tool → Endpoint:   ${mcpBase}/mcp
 Seal links + CAPTCHA pictures:      ${dashboardUrl}
 Seal setup (set the seal password): ${dashboardUrl}/seal/setup
 OTPs of the demo portal:            http://localhost:5101/phone

 These URLs change every time you restart this command: paste the new MCP URL into n8n.
 Free quick tunnels can drop for a few seconds now and then: fine for building and testing;
 for demo day prefer the AWS URLs (infra/README.md).
 Anyone with the URLs can reach these demo services while this runs. Ctrl+C stops everything.
${line}\n`);
