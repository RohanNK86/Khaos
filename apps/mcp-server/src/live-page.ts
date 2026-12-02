/** Live run view served at GET / (stands in for the dashboard during the demo). */
/** The live runs page; `__DASHBOARD_URL__` is replaced with the dashboard origin (seal links) when served. */
export const LIVE_PAGE = String.raw`<!doctype html><html><head><meta charset="utf-8"><title>MCPify · live runs</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@500;600;700&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root{--cream:#F7F7F2;--ink:#111111;--orange:#E96B3D;--accent:#E96B3D;--line:#BDBDB5;--hair:#E2E2DA;--muted:#6b6b66;--ok:#cad8bb;--bad:#eba99c}
*{box-sizing:border-box}::selection{background:var(--orange);color:var(--ink)}
@keyframes in{from{opacity:0;transform:translateY(4px)}}
body{margin:0;background-color:var(--cream);background-image:linear-gradient(to right,rgb(17 17 17/.035) 1px,transparent 1px),linear-gradient(to bottom,rgb(17 17 17/.035) 1px,transparent 1px);background-size:28px 28px;color:var(--ink);font-family:"IBM Plex Sans",system-ui,sans-serif;font-size:15px;-webkit-font-smoothing:antialiased}
header{display:flex;align-items:center;gap:14px;padding:14px 28px;background:var(--ink);color:var(--cream)}
h1,h3{font-family:"Chakra Petch",sans-serif;font-weight:700;text-transform:uppercase;letter-spacing:.02em}
h1{font-size:24px;margin:0}h1 span{color:var(--orange)}
h3{font-size:17px;padding-bottom:10px;border-bottom:1px solid var(--hair)}
.tag{border:1px solid #3a3a3a;padding:2px 8px;font-family:"Chakra Petch",sans-serif;font-weight:700;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#a9a9a2}
#clock{font-family:"Chakra Petch",sans-serif;font-weight:600;letter-spacing:.06em;font-variant-numeric:tabular-nums;color:#a9a9a2}
main{display:grid;grid-template-columns:300px 1fr;gap:20px;padding:20px 28px}
.card{background:#fff;border:1px solid var(--line);padding:14px 16px;animation:in .38s cubic-bezier(.16,1,.3,1) both}
.runs .r{padding:9px 10px;border:1px solid var(--line);margin-bottom:8px;cursor:pointer;background:var(--cream);transition:border-color .16s,background-color .2s}
.runs .r:hover{border-color:var(--ink)}
.runs .r.sel{background:var(--orange);border-color:var(--orange)}.r b{display:block;font-size:14px}.r small{font-size:12px;font-variant-numeric:tabular-nums}
.st{display:inline-block;padding:1px 6px;border:1px solid rgb(17 17 17/.28);font-family:"Chakra Petch",sans-serif;font-weight:700;font-size:11px;letter-spacing:.06em;text-transform:uppercase;vertical-align:middle}
.succeeded{background:var(--ok)}.failed{background:var(--bad)}.running{background:#ece2bf}.awaiting_confirmation,.awaiting_user_input{background:var(--orange)}
.dry_run_complete{background:#dde5e9}.stopped{background:#d6d6ce}
.step{display:grid;grid-template-columns:34px 1fr auto;gap:10px;align-items:start;padding:9px 0;border-bottom:1px solid var(--hair)}
.dot{width:24px;height:24px;border:1px solid var(--ink);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;transition:background-color .3s}
.passed .dot{background:var(--ok)}.failed .dot{background:var(--bad)}.awaiting .dot{background:var(--orange)}.blocked_dry_run .dot{background:#dde5e9}.skipped .dot{background:#d6d6ce}
.risk{font-family:"Chakra Petch",sans-serif;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;padding:1px 6px;border:1px solid rgb(17 17 17/.28)}.read{background:#e6e6df}.fill{background:#dde5e9}.commit{background:var(--orange)}.auth{background:var(--bad)}
.chk{font-size:12px;color:#444}.chk i{font-style:normal;font-weight:600}.ok{color:#3b5a28}.bad{color:#a3291c}
.need{background:var(--orange);border:1px solid var(--orange);padding:12px;margin:12px 0}
.sealbtn{display:inline-block;margin-top:10px;padding:10px 16px;background:var(--ink);color:var(--cream);font-weight:700;text-decoration:none;letter-spacing:.04em}.sealbtn:hover{outline:2px solid var(--ink);outline-offset:2px}
.need table{border-collapse:collapse}.need td{padding:2px 10px 2px 0}
.kpis{display:flex;flex-wrap:wrap;gap:0;margin:10px 0 14px;border:1px solid var(--line)}.kpi{flex:1;min-width:120px;border-right:1px solid var(--line);padding:6px 12px;background:#fff;font-family:"Chakra Petch",sans-serif;font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}.kpi:last-child{border-right:0}.kpi b{font-family:"Chakra Petch",sans-serif;font-weight:700;font-size:24px;letter-spacing:0;display:block;color:var(--ink);font-variant-numeric:tabular-nums}
.out{background:var(--ok);border:1px solid var(--line);padding:12px;margin-top:12px;font-size:18px}
code{font-family:ui-monospace,Menlo,monospace;background:#efefe9;padding:0 4px}
.saved{display:flex;flex-wrap:wrap;align-items:stretch;gap:0;margin:0 28px;border:1px solid var(--ink);border-top:0;background:#fff}
.saved>div{padding:8px 16px;border-right:1px solid var(--line);font-family:"Chakra Petch",sans-serif;font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.saved>div:last-child{border-right:0}.saved .lead{background:var(--ink);color:var(--cream);display:flex;flex-direction:column;justify-content:center}.saved .lead i{font-style:normal;color:var(--orange)}
.saved b{display:block;font-size:26px;letter-spacing:0;color:var(--ink);font-variant-numeric:tabular-nums}.saved .usd b{color:var(--orange)}
.saved .why{flex:1;min-width:220px;text-transform:none;letter-spacing:0;font-family:"IBM Plex Sans",sans-serif;font-size:12px;font-weight:400}
.est{font-size:12px;color:var(--muted);margin:-6px 0 12px}.est b{color:var(--ink)}
</style></head><body>
<header><h1>MCP<span>ify</span></h1><span class="tag">live runs</span><span style="margin-left:auto" id="clock"></span></header>
<div class="saved" title="Estimate, not a measurement"><div class="lead">Saved vs screenshot agents<i>estimate · MCP calls since <span id="since">-</span></i></div>
<div><b id="sv-tok">0</b>tokens saved</div><div class="usd"><b id="sv-usd">$0.00</b>cost saved</div><div><b id="sv-calls">0</b>MCP calls</div><div><b id="sv-runs">0</b>forms</div>
<div class="why" id="sv-why"></div></div>
<main><section class="card runs"><h3 style="margin-top:0">Runs</h3><div id="runs">No runs yet. Ask your agent to use a tool.</div></section>
<section class="card" id="detail"><h3 style="margin-top:0">Pick a run</h3></section></main>
<script>
const DASH=__DASHBOARD_URL__;
let sel=null, tools={};
const shown={tok:0,usd:0}, goal={tok:0,usd:0};
const fmt=n=>Math.round(n).toLocaleString("en-IN"), money=n=>"$"+n.toFixed(n<10?3:2);
async function savingsTick(){
  const t=await fetch("/api/savings").then(r=>r.json()).catch(()=>null); if(!t)return;
  goal.tok=t.tokensSaved; goal.usd=t.usdSaved;
  document.getElementById("sv-calls").textContent=t.mcpCalls; document.getElementById("sv-runs").textContent=t.runs;
  document.getElementById("since").textContent=new Date(t.since).toLocaleString([], {day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"});
  const a=t.assumptions;
  document.getElementById("sv-why").textContent="Compared with a screenshot agent on "+a.model+" ($"+a.inputUsdPerM+"/$"+a.outputUsdPerM+" per M tokens) filling the same form: 1 screenshot (~"+fmt(a.screenshotTokens)+" tokens) + 1 action per step, last "+a.screenshotsKept+" screenshots kept, ~"+fmt(a.fixedPromptTokens)+" prompt tokens per turn. MCPify: ~"+(a.mcpInputTokensPerCall+a.mcpOutputTokensPerCall)+" tokens per MCP call, 0 model calls in the engine.";
}
function animate(){
  for(const k of ["tok","usd"])shown[k]+=(goal[k]-shown[k])*0.12;
  if(Math.abs(goal.tok-shown.tok)<1)shown.tok=goal.tok; if(Math.abs(goal.usd-shown.usd)<0.0005)shown.usd=goal.usd;
  document.getElementById("sv-tok").textContent=fmt(shown.tok); document.getElementById("sv-usd").textContent=money(shown.usd);
  requestAnimationFrame(animate);
}
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const loc=l=>!l?"":l.kind==="role"?"role "+l.role+' "'+l.name+'"':l.kind==="near"?'near "'+l.anchorText+'"':l.kind+' "'+l.value+'"';
async function tick(){
  const runs=await fetch("/api/runs").then(r=>r.json());
  if(!sel&&runs[0])sel=runs[0].id;
  document.getElementById("runs").innerHTML=runs.length?runs.map(r=>'<div class="r '+(r.id===sel?"sel":"")+'" onclick="sel=\''+r.id+'\';tick()"><b>'+esc(r.toolName)+'</b><span class="st '+r.status+'">'+r.status.replace(/_/g," ")+'</span>'+(r.dryRun?' <span class="st">dry run</span>':'')+'<br><small>'+new Date(r.startedAt).toLocaleTimeString()+'</small></div>').join(""):"No runs yet. Ask your agent to use a tool.";
  const r=runs.find(x=>x.id===sel); if(!r)return;
  const byId=Object.fromEntries(r.trace.map(t=>[t.stepId,t]));
  const passed=r.trace.filter(t=>t.status==="passed").length, checks=r.trace.reduce((n,t)=>n+t.preResults.length+t.postResults.length,0);
  const dur=((r.endedAt?new Date(r.endedAt):new Date())-new Date(r.startedAt))/1000;
  let h='<h3 style="margin-top:0">'+esc(r.toolTitle)+' <span class="st '+r.status+'">'+r.status.replace(/_/g," ")+'</span></h3>';
  h+='<div class="kpis"><div class="kpi"><b>'+passed+'/'+r.steps.length+'</b>steps verified</div><div class="kpi"><b>'+checks+'</b>deterministic checks</div><div class="kpi"><b>0</b>model calls in the engine</div><div class="kpi"><b>'+dur.toFixed(1)+'s</b>elapsed</div><div class="kpi"><b>≈'+fmt(r.savings.tokensSaved)+'</b>tokens saved</div><div class="kpi"><b style="color:var(--orange)">≈'+money(r.savings.usdSaved)+'</b>cost saved</div></div>';
  const sv=r.savings;
  h+='<div class="est">Estimate'+(r.viaMcp?'':' (not started through MCP, so not in the counter)')+': a screenshot agent would use <b>≈'+fmt(sv.screenshotAgent.input+sv.screenshotAgent.output)+' tokens ('+money(sv.screenshotAgent.usd)+')</b> for these '+sv.steps+' steps; MCPify used <b>≈'+fmt(sv.mcpify.input+sv.mcpify.output)+' tokens ('+money(sv.mcpify.usd)+')</b> over '+sv.mcpCalls+' MCP call'+(sv.mcpCalls>1?'s':'')+'.</div>';
  if(r.need){h+='<div class="need"><b>'+(r.need.kind==="confirmation"?"Waiting for the user to confirm":"Waiting for the user: "+esc(r.need.prompt))+'</b>';
    if(r.need.preview)h+='<table>'+r.need.preview.map(p=>'<tr><td>'+esc(p.label)+'</td><td><b>'+esc(p.value)+'</b></td></tr>').join("")+'</table>';
    if(r.need.kind==="confirmation"&&r.need.seal==="human")h+='<a class="sealbtn" target="_blank" rel="noreferrer" href="'+esc(DASH+"/seal/"+encodeURIComponent(r.id))+'">Approve on the seal page &rarr;</a>'+(r.need.digest?' <small>seal code <b>'+esc((r.need.digest.slice(0,4)+" "+r.need.digest.slice(4,8)).toUpperCase())+'</b></small>':'');
    h+='</div>';}
  for(const s of r.steps){const t=byId[s.id];const st=t?t.status:"todo";
    const icon={passed:"✓",failed:"✗",awaiting:"…",blocked_dry_run:"⛔",skipped:"–"}[st]||"";
    const chk=t?[...t.preResults.map(c=>["pre",c]),...t.postResults.map(c=>["post",c])].map(([k,c])=>'<span class="'+(c.ok?"ok":"bad")+'">'+k+(c.ok?" ✓":" ✗")+(c.detail&&!c.ok?" "+esc(c.detail):c.detail&&k==="post"&&c.detail.includes("=")?" "+esc(c.detail):"")+'</span>').join(" · "):"";
    h+='<div class="step '+st+'"><div class="dot">'+icon+'</div><div><b>'+esc(s.intent)+'</b><div class="chk">'+(t&&t.usedLocator?'found by <i>'+esc(loc(t.usedLocator))+'</i> · ':'')+chk+(t&&t.error?'<div class="bad">'+esc(t.error)+'</div>':'')+(st==="blocked_dry_run"?'<div><b>DRY RUN: blocked, nothing sent</b></div>':'')+'</div></div><span class="risk '+s.risk+'">'+s.risk+'</span></div>';}
  if(r.dryRun&&r.blockedRequests.length)h+='<div class="need" style="background:#a7d3ff"><b>DRY RUN network guard: '+r.blockedRequests.length+' sending request(s) blocked</b>'+r.blockedRequests.map(b=>'<div><code>'+esc(b.method)+'</code> '+esc(b.url)+'</div>').join("")+'</div>';
  if(r.status==="succeeded")h+='<div class="out">'+Object.entries(r.outputs).map(([k,v])=>esc(k)+': <b>'+esc(v)+'</b>').join("<br>")+(r.receiptId?'<br><small>Signed receipt <code>'+esc(r.receiptId)+'</code> (Ed25519)</small>':'')+'</div>';
  document.getElementById("detail").innerHTML=h;
}
setInterval(tick,700);tick();setInterval(savingsTick,1500);savingsTick();requestAnimationFrame(animate);setInterval(()=>clock.textContent=new Date().toLocaleTimeString(),1000);
</script></body></html>`;
