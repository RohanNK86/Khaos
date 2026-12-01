import { asc, eq } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { sealCredentials, sealPasswords } from "../db/schema.js";
import type { SealCredential, SealCredentialRepo } from "./service.js";

/** Passkeys in the seal_credentials table (public keys only) and the seal password hash in seal_passwords. */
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

  async getPasswordHash(user: string): Promise<string | undefined> {
    return (await this.db.select({ hash: sealPasswords.hash }).from(sealPasswords).where(eq(sealPasswords.user, user)))[0]?.hash;
  }

  async setPasswordHash(user: string, hash: string): Promise<void> {
    const updatedAt = new Date().toISOString();
    await this.db.insert(sealPasswords).values({ user, hash, updatedAt }).onConflictDoUpdate({ target: sealPasswords.user, set: { hash, updatedAt } });
  }
}

const toCred = (r: typeof sealCredentials.$inferSelect): SealCredential => ({ ...r, createdAt: new Date(r.createdAt).toISOString() });
