import { asc, eq } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { sealCredentials } from "../db/schema.js";
import type { SealCredential, SealCredentialRepo } from "./service.js";

/** Passkeys in the seal_credentials table (public keys only). */
export class PgSealRepo implements SealCredentialRepo {
  constructor(private db: Db) {}

  async add(c: SealCredential): Promise<void> {
    await this.db.insert(sealCredentials).values(c);
  }

  async get(credentialId: string): Promise<SealCredential | undefined> {
    const row = (await this.db.select().from(sealCredentials).where(eq(sealCredentials.credentialId, credentialId)))[0];
    return row && toCred(row);
  }

  async list(): Promise<SealCredential[]> {
    return (await this.db.select().from(sealCredentials).orderBy(asc(sealCredentials.createdAt))).map(toCred);
  }

  async setCounter(credentialId: string, counter: number): Promise<void> {
    await this.db.update(sealCredentials).set({ counter }).where(eq(sealCredentials.credentialId, credentialId));
  }
}

const toCred = (r: typeof sealCredentials.$inferSelect): SealCredential => ({ ...r, createdAt: new Date(r.createdAt).toISOString() });
