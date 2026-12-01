import { apiUrl } from "../../../../../lib/source";

/** The CAPTCHA picture of a waiting run, proxied from the API so chat apps (WhatsApp) can fetch it from the public dashboard URL. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const res = await fetch(`${apiUrl({ API_URL: process.env.API_URL })}/runs/${encodeURIComponent(id)}/need/image`, { cache: "no-store" });
  if (!res.ok) return Response.json({ error: "no CAPTCHA picture for this run right now" }, { status: res.status });
  return new Response(res.body, { headers: { "content-type": "image/png", "cache-control": "no-store" } });
}
