import { requestSource } from "../../../../lib/server";
import { byteRange } from "../../../../lib/range";
import { apiUrl } from "../../../../lib/source";

/** Evidence blobs (DOM snapshots): proxied from the API, or a placeholder in mock mode. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { mock } = await requestSource();
  if (mock) {
    const body = `<!doctype html><title>Mock blob ${id}</title><body style="font-family:system-ui;background:#F7F7F2;color:#111;padding:2rem"><h1>Mock DOM snapshot</h1><p>Blob <code>${encodeURIComponent(id)}</code> would be served by <code>GET /blobs/:id</code> on the API.</p></body>`;
    return new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } });
  }
  const res = await fetch(`${apiUrl({ API_URL: process.env.API_URL })}/blobs/${encodeURIComponent(id)}`, { cache: "no-store" });
  const type = res.headers.get("content-type") ?? "application/octet-stream";
  const headers = { "content-type": type, "content-security-policy": "sandbox", "accept-ranges": "bytes" };
  const range = req.headers.get("range");
  // Videos (Hub explainers) need byte ranges for seeking; blobs are small enough to slice in memory.
  if (!res.ok || !range || !type.startsWith("video/")) return new Response(res.body, { status: res.status, headers });
  const bytes = new Uint8Array(await res.arrayBuffer());
  const r = byteRange(range, bytes.length);
  if (!r) return new Response(null, { status: 416, headers: { ...headers, "content-range": `bytes */${bytes.length}` } });
  return new Response(bytes.slice(r.start, r.end + 1), {
    status: 206,
    headers: { ...headers, "content-range": `bytes ${r.start}-${r.end}/${bytes.length}`, "content-length": String(r.end - r.start + 1) },
  });
}
