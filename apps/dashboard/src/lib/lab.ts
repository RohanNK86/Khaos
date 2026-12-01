/** Server-only: the scholarship demo portal's Layout Lab (Injection Arena controls). */
export const SCHOLARSHIP_PORTAL_URL = (process.env.PORTAL_SCHOLARSHIP_URL || "http://localhost:5101").replace(/\/+$/, "");
const TOKEN = process.env.LAB_TOKEN || "changeme";

export interface LabState {
  mutations: string[];
  applications: unknown[];
  injected: string[];
  decoyClicked: boolean;
}

async function lab<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${SCHOLARSHIP_PORTAL_URL}/__lab/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "x-lab-token": TOKEN, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(3000),
  });
  const json = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `Layout Lab ${path} failed (${res.status})`);
  return json;
}

export const labState = () => lab<LabState>("state");
export const labMutations = (enable: string[], disable: string[]) => lab<{ mutations: string[] }>("mutations", { enable, disable });
export const labInject = (text: string) => lab<{ ok: boolean }>("inject", { text });
export const labReset = () => lab<{ ok: boolean }>("reset", {});
