/** Human Seal without Postgres: the seal service with a software passkey, and the real run gate on Portal 1. */
import { mkdtempSync, readFileSync } from "node:fs";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { SiteSchema, ToolSchema, previewDigest, type Run, type Site, type Tool } from "@mcpify/contracts";
import { createScholarshipPortal } from "@mcpify/portals";
import { FsBlobStore, LocalEd25519Signer } from "@mcpify/storage";
import { RunManager } from "../src/runs/run-manager.js";
import { hashPassword, verifyPassword } from "../src/seal/password.js";
import { MemorySealRepo, PASSWORD_CREDENTIAL_ID, SealService, digestChallenge, type SealConfig } from "../src/seal/service.js";
import { MemoryStore } from "./memory-store.js";
import { SoftAuthenticator } from "./soft-authenticator.js";

const CONFIG: SealConfig = { enabled: true, fallback: "none", password: true, rpId: "localhost", origin: "http://localhost:3000", dashboardUrl: "http://localhost:3000" };

function waitingRun(digest: string, id = "run-1"): Run {
  return {
    id, toolId: "t", toolVersion: 1, mode: "owner", dryRun: false, status: "awaiting_confirmation",
    need: { kind: "confirmation", stepId: "submit", preview: [], digest, seal: "human" },
    inputsRedacted: {}, outputs: {}, trace: [], startedAt: new Date().toISOString(),
  };
}

describe("SealService", () => {
  const preview = (income: string) => [{ label: "Annual family income (Rs)", value: income }];

  test("register a passkey, then it seals exactly one digest", async () => {
    const seal = new SealService(CONFIG, new MemorySealRepo());
    const key = new SoftAuthenticator();
    expect(await seal.status()).toEqual({ enabled: true, registered: 0, fallback: "none", passwordEnabled: true, passwordSet: false });
    const reg = await seal.verifyRegistration("demo", key.register(await seal.registrationOptions("demo")));
    expect(reg).toEqual({ ok: true, credentialId: key.id });
    expect((await seal.status()).registered).toBe(1);

    const d1 = await previewDigest({ runId: "r", stepId: "submit", toolId: "t", toolVersion: 1, preview: preview("180000") });
    const options = await seal.authenticationOptions(waitingRun(d1));
    expect(options.challenge).toBe(digestChallenge(d1));
    expect(options.allowCredentials?.map((c) => c.id)).toEqual([key.id]);
    const assertion = key.authenticate(options);
    expect(await seal.verifySeal(waitingRun(d1), assertion)).toEqual({ credentialId: key.id });

    // a changed preview (different income) is a different digest: the old assertion is rejected
    const d2 = await previewDigest({ runId: "r", stepId: "submit", toolId: "t", toolVersion: 1, preview: preview("190000") });
    expect(d2).not.toBe(d1);
    await expect(seal.verifySeal(waitingRun(d2), assertion)).rejects.toMatchObject({ statusCode: 403 });
    // replaying the same assertion fails the counter check
    await expect(seal.verifySeal(waitingRun(d1), assertion)).rejects.toMatchObject({ statusCode: 403 });
  });

  test("unknown passkeys, stale registration challenges, wrong origins and non-waiting runs are refused", async () => {
    const seal = new SealService(CONFIG, new MemorySealRepo());
    const stranger = new SoftAuthenticator();
    const d = "ab".repeat(32);
    await expect(seal.verifySeal(waitingRun(d), stranger.authenticate({ challenge: digestChallenge(d) }))).rejects.toMatchObject({ statusCode: 403 });
    await expect(seal.verifyRegistration("demo", stranger.register({ challenge: "bm90LWlzc3VlZA" } as never))).rejects.toMatchObject({ statusCode: 400 });
    await expect(seal.authenticationOptions({ ...waitingRun(d), status: "running" })).rejects.toMatchObject({ statusCode: 409 });
    const wrongOrigin = new SoftAuthenticator("http://evil.test");
    await expect(seal.verifyRegistration("demo", wrongOrigin.register(await seal.registrationOptions("demo")))).rejects.toMatchObject({ statusCode: 400 });
  });

  test("fallback code (not a passkey) only when turned on", async () => {
    const d = "cd".repeat(32);
    const off = new SealService(CONFIG, new MemorySealRepo());
    expect(() => off.verifyFallbackCode(waitingRun(d), "000000")).toThrow(/turned off/);
    const on = new SealService({ ...CONFIG, fallback: "code" }, new MemorySealRepo());
    const { fallbackCode } = (await on.authenticationOptions(waitingRun(d))) as { fallbackCode?: string };
    expect(fallbackCode).toMatch(/^\d{6}$/);
    expect(on.verifyFallbackCode(waitingRun(d), fallbackCode!)).toEqual({ credentialId: "fallback-code" });
    expect(() => on.verifyFallbackCode(waitingRun(d), fallbackCode === "000000" ? "111111" : "000000")).toThrow(/does not match/);
  });
});

describe("seal password", () => {
  test("only a salted scrypt hash is stored; it checks timing-safe and rejects wrong passwords", async () => {
    const h1 = await hashPassword("correct horse");
    const h2 = await hashPassword("correct horse");
    expect(h1).toMatch(/^scrypt\$/);
    expect(h1).not.toContain("correct horse");
    expect(h1).not.toBe(h2);
    expect(await verifyPassword("correct horse", h1)).toBe(true);
    expect(await verifyPassword("wrong horse", h1)).toBe(false);
    expect(await verifyPassword("correct horse", "garbage")).toBe(false);
  });

  test("approves only the current digest; changing needs the current password; turned off with HUMAN_SEAL_PASSWORD=0", async () => {
    const repo = new MemorySealRepo();
    const seal = new SealService(CONFIG, repo);
    const d = "ef".repeat(32);
    await expect(seal.verifyPasswordSeal(waitingRun(d), "correct horse", d)).rejects.toMatchObject({ statusCode: 400 });
    await seal.setPassword("correct horse");
    expect(await seal.status()).toMatchObject({ passwordEnabled: true, passwordSet: true });
    expect(await seal.verifyPasswordSeal(waitingRun(d), "correct horse", d)).toEqual({ credentialId: PASSWORD_CREDENTIAL_ID });
    await expect(seal.verifyPasswordSeal(waitingRun(d), "correct horse", "12".repeat(32))).rejects.toMatchObject({ statusCode: 403 });
    await expect(seal.setPassword("new password")).rejects.toMatchObject({ statusCode: 403 });
    await seal.setPassword("new password", "correct horse");
    await expect(seal.verifyPasswordSeal(waitingRun(d), "correct horse", d)).rejects.toMatchObject({ statusCode: 403 });
    const off = new SealService({ ...CONFIG, password: false }, repo);
    await expect(off.verifyPasswordSeal(waitingRun(d), "new password", d)).rejects.toMatchObject({ statusCode: 400 });
  });

  test("5 wrong tries per run per 10 minutes, then 429 (even for the right password)", async () => {
    const seal = new SealService(CONFIG, new MemorySealRepo());
    await seal.setPassword("correct horse");
    const d = "aa".repeat(32);
    for (let i = 0; i < 5; i++) await expect(seal.verifyPasswordSeal(waitingRun(d), "nope nope", d)).rejects.toMatchObject({ statusCode: 403 });
    await expect(seal.verifyPasswordSeal(waitingRun(d), "correct horse", d)).rejects.toMatchObject({ statusCode: 429 });
    expect(await seal.verifyPasswordSeal(waitingRun(d, "run-2"), "correct horse", d)).toEqual({ credentialId: PASSWORD_CREDENTIAL_ID });
  });
});

describe("run manager seal gate (Portal 1, real browser, no database)", () => {
  const TOKEN = { "x-lab-token": "changeme", "content-type": "application/json" };
  let portal: Server, base: string, tool: Tool, site: Site, store: MemoryStore, runs: RunManager;
  const inputs = {
    applicant_name: "Ravi Demo", date_of_birth: "2007-06-14", gender: "Male", mobile: "9876543210", email: "ravi.demo@example.com",
    course: "B.E", year_of_study: "1st Year", institution_name: "Demo Government College", annual_income: 180000, category: "OBC",
    declaration: true, income_certificate: "sample-income-certificate.pdf",
  };

  beforeAll(() => {
    portal = createScholarshipPortal().listen(0);
    const a = portal.address();
    base = `http://localhost:${typeof a === "object" && a ? a.port : 0}`;
    const fx = (f: string) => JSON.parse(readFileSync(new URL(`../../../fixtures/${f}`, import.meta.url), "utf8").replaceAll("http://localhost:5101", base)) as unknown;
    tool = ToolSchema.parse(fx("tools/scholarship.apply_scholarship.v1.json"));
    site = SiteSchema.parse((fx("sites.json") as Site[]).find((s) => s.slug === "scholarship"));
    store = new MemoryStore([site], [tool]);
    const dir = mkdtempSync(join(tmpdir(), "mcpify-seal-"));
    runs = new RunManager({
      store: store.asStore(), blobs: new FsBlobStore(join(dir, "blobs")), signer: new LocalEd25519Signer(join(dir, "keys")),
      headless: true, humanSeal: true, sealUrl: (id) => `http://localhost:3000/seal/${id}`,
    });
  });
  afterAll(async () => { await runs?.close(); portal?.close(); });

  const lab = async <T,>(path: string) => (await (await fetch(`${base}/__lab/${path}`, { headers: TOKEN })).json()) as T;

  test("approve=true from the agent is refused; a passkey seal over the digest submits; the receipt names the passkey", async () => {
    const seal = new SealService(CONFIG, new MemorySealRepo());
    const key = new SoftAuthenticator();
    await seal.verifyRegistration("demo", key.register(await seal.registrationOptions("demo")));

    let run: Run = await runs.start({ tool, site, inputs, mode: "owner", dryRun: false });
    expect(run).toMatchObject({ status: "awaiting_confirmation", need: { stepId: "send_otp", seal: "human" } });

    const refused = await runs.continue(run.id, { approve: true });
    expect(refused.status).toBe("awaiting_confirmation");
    expect(refused.sealUrl).toBe(`http://localhost:3000/seal/${run.id}`);
    expect(store.auditLog.some((e) => e.action === "seal.required")).toBe(true);
    expect((await lab<{ applications: unknown[] }>("state")).applications).toHaveLength(0);

    const sealStep = async (r: Run) => runs.continue(r.id, { approve: true }, { sealed: await seal.verifySeal(r, key.authenticate(await seal.authenticationOptions(r))) });
    run = await sealStep(run);
    expect(run).toMatchObject({ status: "awaiting_user_input", need: { param: "otp" } });
    run = await runs.continue(run.id, { value: (await lab<{ otp: string }>("otp?session=latest")).otp });
    expect(run).toMatchObject({ status: "awaiting_user_input", need: { param: "captcha" } });
    run = await runs.continue(run.id, { value: (await lab<{ captcha: string }>("captcha?session=latest")).captcha });
    expect(run).toMatchObject({ status: "awaiting_confirmation", need: { stepId: "submit_application", seal: "human" } });
    expect((await runs.continue(run.id, { approve: true })).sealUrl).toBeDefined();
    run = await sealStep(run);

    expect(run.status).toBe("succeeded");
    expect(run.outputs.application_id).toMatch(/^SSP-2026-\d{6}$/);
    expect(store.receipts[0]).toMatchObject({ runId: run.id, sealCredentialId: key.id });
    expect((await lab<{ applications: unknown[] }>("state")).applications).toHaveLength(1);
  }, 120_000);

  test("approve=false (cancel) is always allowed", async () => {
    const run = await runs.start({ tool, site, inputs, mode: "owner", dryRun: false });
    expect(run.status).toBe("awaiting_confirmation");
    expect((await runs.continue(run.id, { approve: false })).status).toBe("stopped");
  }, 120_000);

  test("dry runs never ask for a seal", async () => {
    const run = await runs.start({ tool, site, inputs, mode: "owner", dryRun: true });
    expect(run.status).toBe("dry_run_complete");
  }, 120_000);
});
