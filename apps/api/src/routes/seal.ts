import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";
import { SealPasswordApproveSchema, SealPasswordSetSchema, type Run } from "@mcpify/contracts";
import type { Ctx } from "../context.js";
import { HttpError, IdParams, parse } from "../http.js";
import { sealableNeed } from "../seal/service.js";

const User = z.string().min(1).max(64).default("demo");
/** Shape check only; the WebAuthn library verifies every field cryptographically. */
const Credential = z.object({ id: z.string().min(1), rawId: z.string().min(1), type: z.literal("public-key"), response: z.record(z.string(), z.unknown()) }).passthrough();
const RegisterVerify = z.union([z.object({ user: User, response: Credential }), Credential.transform((response) => ({ user: "demo", response }))]);
const SealBody = z.union([z.object({ code: z.string().min(1).max(12) }), Credential]);

/** Human Seal (01-CONTRACTS §21). */
export function sealRoutes(app: FastifyInstance, ctx: Ctx): void {
  const { runs, seal } = ctx;
  app.get("/seal/status", async () => seal.status());

  app.post("/seal/register/options", async (req) => seal.registrationOptions(parse(z.object({ user: User }), req.body ?? {}).user));

  app.post("/seal/register/verify", async (req) => {
    const { user, response } = parse(RegisterVerify, req.body);
    return seal.verifyRegistration(user, response as unknown as RegistrationResponseJSON);
  });

  /** Set or change the seal password (the body is never logged or stored; only a salted hash is). */
  app.post("/seal/password", async (req) => {
    const { password, currentPassword } = parse(SealPasswordSetSchema, req.body);
    return seal.setPassword(password, currentPassword);
  });

  app.get("/runs/:id/seal/options", async (req) => seal.authenticationOptions(liveRun(runs, parse(IdParams, req.params, "params").id)));

  /** Verify the passkey over the run's current digest, then approve the step as the person. */
  app.post("/runs/:id/seal", async (req) => {
    const { id } = parse(IdParams, req.params, "params");
    const body = parse(SealBody, req.body);
    const code = (body as { code?: unknown }).code;
    return approveSealed(ctx, id, typeof code === "string" ? "fallback code (not a passkey)" : "passkey", (r) =>
      typeof code === "string" ? Promise.resolve(seal.verifyFallbackCode(r, code)) : seal.verifySeal(r, body as unknown as AuthenticationResponseJSON));
  });

  /** Approve with the seal password, bound to the preview digest the person saw. Only the seal page calls this (never MCP). */
  app.post("/runs/:id/seal/password", async (req) => {
    const { id } = parse(IdParams, req.params, "params");
    const { password, digest } = parse(SealPasswordApproveSchema, req.body);
    return approveSealed(ctx, id, "seal password (not a passkey)", (r) => seal.verifyPasswordSeal(r, password, digest));
  });
}

/**
 * Verify a seal over the run's current digest, then approve the step as the person. The digest is checked again after
 * the (async) verification, so one approval can never land on a later step: each approval is single use.
 */
async function approveSealed(ctx: Ctx, id: string, method: string, verify: (run: Run) => Promise<{ credentialId: string }>) {
  const { runs, store } = ctx;
  const run = liveRun(runs, id);
  const digest = sealableNeed(run).digest;
  try {
    const sealed = await verify(run);
    const now = runs.get(id);
    if (!now || now.need?.kind !== "confirmation" || now.need.digest !== digest) throw new HttpError(409, "this step was already approved or has changed");
    await audit(store, runs, id, "seal.approved", method);
    return await runs.continue(id, { approve: true }, { sealed });
  } catch (e) {
    if (e instanceof HttpError && (e.statusCode === 403 || e.statusCode === 429)) await audit(store, runs, id, "seal.rejected", e.message);
    throw e;
  }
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
