import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";
import type { Ctx } from "../context.js";
import { HttpError, IdParams, parse } from "../http.js";

const User = z.string().min(1).max(64).default("demo");
/** Shape check only; the WebAuthn library verifies every field cryptographically. */
const Credential = z.object({ id: z.string().min(1), rawId: z.string().min(1), type: z.literal("public-key"), response: z.record(z.string(), z.unknown()) }).passthrough();
const RegisterVerify = z.union([z.object({ user: User, response: Credential }), Credential.transform((response) => ({ user: "demo", response }))]);
const SealBody = z.union([z.object({ code: z.string().min(1).max(12) }), Credential]);

/** Human Seal (01-CONTRACTS §21). */
export function sealRoutes(app: FastifyInstance, { runs, seal, store }: Ctx): void {
  app.get("/seal/status", async () => seal.status());

  app.post("/seal/register/options", async (req) => seal.registrationOptions(parse(z.object({ user: User }), req.body ?? {}).user));

  app.post("/seal/register/verify", async (req) => {
    const { user, response } = parse(RegisterVerify, req.body);
    return seal.verifyRegistration(user, response as unknown as RegistrationResponseJSON);
  });

  app.get("/runs/:id/seal/options", async (req) => seal.authenticationOptions(liveRun(runs, parse(IdParams, req.params, "params").id)));

  /** Verify the passkey over the run's current digest, then approve the step as the person. */
  app.post("/runs/:id/seal", async (req) => {
    const { id } = parse(IdParams, req.params, "params");
    const run = liveRun(runs, id);
    const body = parse(SealBody, req.body);
    try {
      const code = (body as { code?: unknown }).code;
      const sealed = typeof code === "string" ? seal.verifyFallbackCode(run, code) : await seal.verifySeal(run, body as unknown as AuthenticationResponseJSON);
      await audit(store, runs, id, "seal.approved", sealed.credentialId === "fallback-code" ? "fallback code (not a passkey)" : "passkey");
      return await runs.continue(id, { approve: true }, { sealed });
    } catch (e) {
      if (e instanceof HttpError && e.statusCode === 403) await audit(store, runs, id, "seal.rejected", e.message);
      throw e;
    }
  });
}

function liveRun(runs: Ctx["runs"], id: string) {
  const run = runs.get(id);
  if (!run) throw new HttpError(404, `run ${id} is not live (only a run waiting for its seal can be sealed)`);
  return run;
}

async function audit(store: Ctx["store"], runs: Ctx["runs"], runId: string, action: string, detail: string) {
  const siteId = runs.siteOf(runId);
  if (siteId) await store.audit({ siteId, toolId: runs.get(runId)?.toolId, runId, actor: "user", action, detail });
}
