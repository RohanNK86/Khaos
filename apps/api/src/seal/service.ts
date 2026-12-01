/**
 * Human Seal (01-CONTRACTS §21): a commit step whose need has seal "human" only runs after a WebAuthn passkey
 * (Touch ID, Windows Hello, a phone passkey) signs the exact preview digest. An agent cannot press Submit.
 */
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type AuthenticatorTransportFuture, type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";
import type { Need, Run, SealStatus } from "@mcpify/contracts";
import { HttpError } from "../http.js";
import { AttemptLimiter, hashPassword, verifyPassword } from "./password.js";

export interface SealCredential {
  id: string;
  user: string;
  /** base64url */
  credentialId: string;
  /** base64url COSE public key */
  publicKey: string;
  counter: number;
  transports: string[];
  createdAt: string;
}

/** Where passkeys are kept (Postgres in the API, memory in unit tests). Public keys only. */
export interface SealCredentialRepo {
  add(c: SealCredential): Promise<void>;
  get(credentialId: string): Promise<SealCredential | undefined>;
  list(): Promise<SealCredential[]>;
  setCounter(credentialId: string, counter: number): Promise<void>;
  /** The seal password's salted scrypt hash (never the password itself). */
  getPasswordHash(user: string): Promise<string | undefined>;
  setPasswordHash(user: string, hash: string): Promise<void>;
}

export class MemorySealRepo implements SealCredentialRepo {
  private byId = new Map<string, SealCredential>();
  async add(c: SealCredential) { this.byId.set(c.credentialId, c); }
  async get(id: string) { return this.byId.get(id); }
  async list() { return [...this.byId.values()]; }
  async setCounter(id: string, counter: number) { const c = this.byId.get(id); if (c) c.counter = counter; }
  private passwords = new Map<string, string>();
  async getPasswordHash(user: string) { return this.passwords.get(user); }
  async setPasswordHash(user: string, hash: string) { this.passwords.set(user, hash); }
}

export interface SealConfig {
  /** HUMAN_SEAL=1 */
  enabled: boolean;
  /** HUMAN_SEAL_FALLBACK=code: a 6-digit code typed back on the seal page, for laptops without an authenticator. */
  fallback: "none" | "code";
  /** HUMAN_SEAL_PASSWORD (default on; "0" = off): a seal password, once set, may approve too. */
  password: boolean;
  rpId: string;
  origin: string;
  dashboardUrl: string;
}

export function sealConfigFromEnv(env: NodeJS.ProcessEnv = process.env): SealConfig {
  return {
    enabled: env.HUMAN_SEAL === "1",
    fallback: env.HUMAN_SEAL_FALLBACK === "code" ? "code" : "none",
    password: env.HUMAN_SEAL_PASSWORD !== "0",
    rpId: env.SEAL_RP_ID || "localhost",
    origin: (env.SEAL_ORIGIN || "http://localhost:3000").replace(/\/+$/, ""),
    dashboardUrl: (env.DASHBOARD_URL || env.HUB_WEB_URL || "http://localhost:3000").replace(/\/+$/, ""),
  };
}

type SealNeed = Extract<Need, { kind: "confirmation" }> & { digest: string };

/** The run's current need, if it is a confirmation that can be sealed. */
export function sealableNeed(run: Run): SealNeed {
  const need = run.need;
  if (run.status !== "awaiting_confirmation" || need?.kind !== "confirmation" || !need.digest) {
    throw new HttpError(409, `run ${run.id} is not waiting for a sealed confirmation (status ${run.status})`);
  }
  return need as SealNeed;
}

/** base64url of the digest bytes: the WebAuthn challenge the passkey signs. */
export const digestChallenge = (digestHex: string) => isoBase64URL.fromBuffer(Uint8Array.from(Buffer.from(digestHex, "hex")));

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
/** The seal password belongs to the single demo person (same as passkey registration). */
const PASSWORD_USER = "demo";
export const PASSWORD_CREDENTIAL_ID = "seal-password";

export class SealService {
  /** Registration challenges waiting for their response (challenge → expiry). */
  private pendingRegistrations = new Map<string, number>();
  /** Signs fallback codes so they are only derivable by this server. */
  private codeKey = randomBytes(32);
  /** Wrong seal passwords: 5 per run (or per password change) per 10 minutes. */
  private attempts = new AttemptLimiter(5, 10 * 60 * 1000);

  constructor(readonly config: SealConfig, private repo: SealCredentialRepo) {}

  sealUrl(runId: string): string {
    return `${this.config.dashboardUrl}/seal/${encodeURIComponent(runId)}`;
  }

  async status(): Promise<SealStatus> {
    return {
      enabled: this.config.enabled, registered: (await this.repo.list()).length, fallback: this.config.fallback,
      passwordEnabled: this.config.password, passwordSet: (await this.repo.getPasswordHash(PASSWORD_USER)) !== undefined,
    };
  }

  /** Set (or change) the seal password. Changing it needs the current one. Only a salted hash is stored. */
  async setPassword(password: string, currentPassword?: string): Promise<{ ok: true }> {
    if (!this.config.password) throw new HttpError(400, "the seal password is turned off (HUMAN_SEAL_PASSWORD=0)");
    const existing = await this.repo.getPasswordHash(PASSWORD_USER);
    if (existing) await this.checkPassword("change-password", existing, currentPassword ?? "", "the current seal password is wrong");
    await this.repo.setPasswordHash(PASSWORD_USER, await hashPassword(password));
    return { ok: true };
  }

  /** Approve with the seal password: bound to this run's CURRENT digest, rate-limited per run. */
  async verifyPasswordSeal(run: Run, password: string, digest: string): Promise<{ credentialId: string }> {
    if (!this.config.password) throw new HttpError(400, "the seal password is turned off (HUMAN_SEAL_PASSWORD=0)");
    const need = sealableNeed(run);
    const stored = await this.repo.getPasswordHash(PASSWORD_USER);
    if (!stored) throw new HttpError(400, "no seal password is set: set one on /seal/setup");
    if (digest !== need.digest) throw new HttpError(403, "the seal does not match this submission (the preview changed): reload the page");
    await this.checkPassword(`run:${run.id}`, stored, password, "wrong seal password");
    return { credentialId: PASSWORD_CREDENTIAL_ID };
  }

  private async checkPassword(key: string, stored: string, password: string, wrong: string): Promise<void> {
    if (this.attempts.blocked(key)) throw new HttpError(429, "too many wrong seal passwords: wait 10 minutes and try again");
    if (await verifyPassword(password, stored)) return;
    this.attempts.fail(key);
    throw new HttpError(403, wrong);
  }

  async registrationOptions(user: string) {
    const existing = await this.repo.list();
    const options = await generateRegistrationOptions({
      rpName: "MCPify Human Seal",
      rpID: this.config.rpId,
      userName: user,
      userDisplayName: user,
      attestationType: "none",
      excludeCredentials: existing.map((c) => ({ id: c.credentialId, transports: c.transports as AuthenticatorTransportFuture[] })),
      authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
    });
    this.sweep();
    this.pendingRegistrations.set(options.challenge, Date.now() + CHALLENGE_TTL_MS);
    return options;
  }

  async verifyRegistration(user: string, response: RegistrationResponseJSON): Promise<{ ok: true; credentialId: string }> {
    this.sweep();
    let result;
    try {
      result = await verifyRegistrationResponse({
        response,
        expectedChallenge: (c) => this.pendingRegistrations.delete(c),
        expectedOrigin: this.config.origin,
        expectedRPID: this.config.rpId,
        requireUserVerification: true,
      });
    } catch (e) {
      throw new HttpError(400, `passkey registration failed: ${(e as Error).message}`);
    }
    if (!result.verified) throw new HttpError(400, "passkey registration could not be verified");
    const { credential } = result.registrationInfo;
    await this.repo.add({
      id: randomUUID(), user, credentialId: credential.id, publicKey: isoBase64URL.fromBuffer(credential.publicKey),
      counter: credential.counter, transports: credential.transports ?? [], createdAt: new Date().toISOString(),
    });
    return { ok: true, credentialId: credential.id };
  }

  /** WebAuthn request options whose challenge is the run's preview digest (plus the fallback code when it is on). */
  async authenticationOptions(run: Run) {
    const need = sealableNeed(run);
    const creds = await this.repo.list();
    const options = await generateAuthenticationOptions({
      rpID: this.config.rpId,
      challenge: Uint8Array.from(Buffer.from(need.digest, "hex")),
      allowCredentials: creds.map((c) => ({ id: c.credentialId, transports: c.transports as AuthenticatorTransportFuture[] })),
      userVerification: "required",
    });
    return { ...options, ...(this.config.fallback === "code" ? { fallbackCode: this.fallbackCode(need.digest) } : {}) };
  }

  /** Verify a passkey assertion over the run's CURRENT digest. Returns the credential that sealed it. */
  async verifySeal(run: Run, response: AuthenticationResponseJSON): Promise<{ credentialId: string }> {
    const need = sealableNeed(run);
    const cred = await this.repo.get(response.id);
    if (!cred) throw new HttpError(403, "this passkey is not registered as a Human Seal");
    let result;
    try {
      result = await verifyAuthenticationResponse({
        response,
        expectedChallenge: digestChallenge(need.digest),
        expectedOrigin: this.config.origin,
        expectedRPID: this.config.rpId,
        credential: { id: cred.credentialId, publicKey: isoBase64URL.toBuffer(cred.publicKey), counter: cred.counter, transports: cred.transports as AuthenticatorTransportFuture[] },
        requireUserVerification: true,
      });
    } catch (e) {
      throw new HttpError(403, `the seal does not match this submission: ${(e as Error).message}`);
    }
    if (!result.verified) throw new HttpError(403, "the seal could not be verified");
    await this.repo.setCounter(cred.credentialId, result.authenticationInfo.newCounter);
    return { credentialId: cred.credentialId };
  }

  /** Fallback (not a passkey): the code shown on the seal page, typed back by the person. */
  verifyFallbackCode(run: Run, code: string): { credentialId: string } {
    if (this.config.fallback !== "code") throw new HttpError(400, "the fallback code is turned off (HUMAN_SEAL_FALLBACK=code)");
    const need = sealableNeed(run);
    if (code.trim() !== this.fallbackCode(need.digest)) throw new HttpError(403, "the code does not match this submission");
    return { credentialId: "fallback-code" };
  }

  private fallbackCode(digest: string): string {
    const h = createHmac("sha256", this.codeKey).update(digest).digest();
    return String(h.readUInt32BE(0) % 1_000_000).padStart(6, "0");
  }

  private sweep() {
    const now = Date.now();
    for (const [c, exp] of this.pendingRegistrations) if (exp < now) this.pendingRegistrations.delete(c);
  }
}
