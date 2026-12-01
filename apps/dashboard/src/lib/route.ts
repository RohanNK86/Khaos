/** Small helpers for the dashboard's JSON route handlers. */
import { ApiError } from "./api";
import { errorMessage } from "./server";

export async function json<T>(fn: () => Promise<T>): Promise<Response> {
  try {
    return Response.json(await fn());
  } catch (e) {
    return Response.json({ error: errorMessage(e) }, { status: e instanceof ApiError ? e.status : 502 });
  }
}

/** The JSON body of a request, or {} when there is none. */
export async function body<T extends object>(req: Request): Promise<Partial<T>> {
  try {
    return ((await req.json()) ?? {}) as Partial<T>;
  } catch {
    return {};
  }
}

/** Only string values survive (details are concept → text). */
export function stringMap(v: unknown): Record<string, string> {
  if (!v || typeof v !== "object") return {};
  return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, x]) => typeof x === "string" && x.trim()).map(([k, x]) => [k, (x as string).trim()]));
}
