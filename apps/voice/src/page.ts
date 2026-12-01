import type { VoiceConfig } from "./server.js";

/** ElevenLabs Agents widget embed, as documented at elevenlabs.io/docs/agents-platform/customization/widget. */
export const WIDGET_SCRIPT = "https://unpkg.com/@elevenlabs/convai-widget-embed";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function widget(agentId: string): string {
  return `<div class="ready"><span class="dot"></span> Agent connected: <code>${esc(agentId)}</code></div>
<p class="hint">Press the call button (bottom right) and speak in Kannada, Hindi or English, for example:</p>
<ul class="say">
  <li>“ನನಗೆ ವಿದ್ಯಾರ್ಥಿ ವೇತನಕ್ಕೆ ಅರ್ಜಿ ಹಾಕಬೇಕು.”</li>
  <li>“मुझे स्कॉलरशिप के लिए आवेदन करना है।”</li>
  <li>“Check the status of application SSP-2026-000123.”</li>
</ul>`;
}

/**
 * The floating ElevenLabs call button (bottom right). It must be a direct child of <body>: the cards animate in with a
 * transform, and a transformed ancestor pins a position:fixed widget inside the card instead of the viewport corner.
 */
export function widgetEmbed(agentId: string): string {
  return `<elevenlabs-convai agent-id="${esc(agentId)}"></elevenlabs-convai>
<script src="${WIDGET_SCRIPT}" async type="text/javascript"></script>`;
}

function setup(): string {
  return `<div class="warn"><b>No agent configured.</b> Set <code>ELEVENLABS_AGENT_ID</code> in the root <code>.env</code> and restart.</div>
<ol class="steps">
  <li>Create the agent <b>MCPify Sahayak</b> in ElevenLabs (prompt and settings: <code>apps/voice/README.md</code>, or <code>agent-config.json</code> via the API).</li>
  <li>Expose the MCP server over HTTPS and set <code>PUBLIC_MCP_URL</code> (for example a <code>cloudflared</code> tunnel to <code>http://localhost:4100/mcp</code>).</li>
  <li>Add it as a custom MCP server on the agent; tool approval: fine-grained.</li>
  <li>Disable agent authentication (Advanced tab) so the widget can connect; allowlist <code>localhost:3100</code> (Security tab).</li>
  <li>Copy the agent id into <code>ELEVENLABS_AGENT_ID</code> and run <code>pnpm --filter @mcpify/voice dev</code>.</li>
</ol>`;
}

export function renderPage(c: VoiceConfig): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>MCPify · Sahayak voice</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@500;600;700&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root{--cream:#F7F7F2;--ink:#111111;--orange:#E96B3D;--accent:#E96B3D;--line:#BDBDB5;--hair:#E2E2DA;--muted:#6b6b66;--ok:#cad8bb;--bad:#eba99c}
*{box-sizing:border-box}::selection{background:var(--orange);color:var(--ink)}
@keyframes in{from{opacity:0;transform:translateY(4px)}}
html,body{height:100%}
body{margin:0;background-color:var(--cream);background-image:linear-gradient(to right,rgb(17 17 17/.035) 1px,transparent 1px),linear-gradient(to bottom,rgb(17 17 17/.035) 1px,transparent 1px);background-size:28px 28px;color:var(--ink);font-family:"IBM Plex Sans",system-ui,sans-serif;font-size:16px;display:flex;flex-direction:column;-webkit-font-smoothing:antialiased}
header{display:flex;align-items:center;gap:14px;padding:14px 24px;background:var(--ink);color:var(--cream)}
h1,h2{font-family:"Chakra Petch",sans-serif;font-weight:700;text-transform:uppercase;letter-spacing:.02em}
h1{font-size:24px;margin:0}h1 span{color:var(--orange)}
h2{font-size:18px;margin:-16px -16px 14px;padding:10px 16px;border-bottom:1px solid var(--hair)}
.tag{border:1px solid #3a3a3a;padding:2px 8px;font-family:"Chakra Petch",sans-serif;font-weight:700;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#a9a9a2}
main{flex:1;display:grid;grid-template-columns:minmax(300px,380px) 1fr;gap:20px;padding:20px 24px;min-height:0}
.card{background:#fff;border:1px solid var(--line);padding:16px;animation:in .38s cubic-bezier(.16,1,.3,1) both}
.side{display:flex;flex-direction:column;gap:20px;overflow:auto}
.frames{display:grid;grid-template-rows:3fr 2fr;gap:20px;min-height:0}
.frame{display:flex;flex-direction:column;padding:0;min-height:0}
.frame .bar{display:flex;justify-content:space-between;align-items:center;padding:7px 12px;background:var(--ink);color:var(--cream);font-family:"Chakra Petch",sans-serif;font-weight:700;font-size:13px;letter-spacing:.06em;text-transform:uppercase}
.frame .bar a{color:var(--orange);text-underline-offset:3px}
iframe{flex:1;width:100%;border:0;background:#fff;min-height:240px}
code{font-family:ui-monospace,Menlo,monospace;background:#efefe9;padding:0 4px}
.ready{font-weight:600;background:#e0e8d6;border:1px solid var(--line);padding:8px 10px}
.dot{display:inline-block;width:8px;height:8px;background:var(--orange);margin-right:6px;animation:pulse 2s ease-in-out infinite}
@keyframes pulse{50%{opacity:.35}}
.warn{background:#f6f2e2;border:1px solid var(--line);padding:10px}
.steps li,.flow li{margin:6px 0}.say li{margin:6px 0;font-weight:600}
.hint{margin:12px 0 4px}
@media (max-width:900px){main{grid-template-columns:1fr}.frames{grid-template-rows:auto auto}iframe{height:60vh}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
</style></head><body>
<header><h1>MCP<span>ify</span></h1><span class="tag">Sahayak · voice agent</span><span class="tag" style="background:var(--orange);border-color:var(--orange);color:var(--ink)">DEMO portals only</span></header>
<main>
  <div class="side">
    <section class="card"><h2>Talk to Sahayak</h2>${c.agentId ? widget(c.agentId) : setup()}</section>
    <section class="card"><h2>What happens</h2>
      <ol class="flow">
        <li>Sahayak calls the verified tool on our MCP server.</li>
        <li>Before anything is sent, it reads the preview back: <b>“Shall I submit?”</b></li>
        <li>You say the OTP; it is passed through, never stored.</li>
        <li>It reads out the Application ID and the signed receipt id.</li>
      </ol>
    </section>
  </div>
  <div class="frames">
    <section class="card frame"><div class="bar">Portal <a href="${esc(c.portalUrl)}" target="_blank" rel="noreferrer">open ↗</a></div>
      <iframe src="${esc(c.portalUrl)}" title="Demo portal"></iframe></section>
    <section class="card frame"><div class="bar">Live verified run <a href="${esc(c.liveUrl)}" target="_blank" rel="noreferrer">open ↗</a></div>
      <iframe src="${esc(c.liveUrl)}" title="Live run view"></iframe></section>
  </div>
</main>
${c.agentId ? widgetEmbed(c.agentId) : ""}
</body></html>`;
}
