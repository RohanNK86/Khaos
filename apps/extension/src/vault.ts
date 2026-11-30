/**
 * "My saved details": the user's reusable form details, opt-in, encrypted on this device only.
 * AES-GCM 256 with a key derived from the user's PIN (PBKDF2-SHA-256). The PIN and the key are never stored;
 * the unlocked key lives only in the open side panel's memory. Nothing here is sent to MCPify, the API or the LLM.
 * Which fields may be saved at all is decided by `reusableValues` in @mcpify/contracts (never passwords, OTPs,
 * CAPTCHAs, card/bank/Aadhaar numbers, files or consent boxes).
 */

export const VAULT_STORAGE_KEY = "mcpify_vault";
const ITERATIONS = 210_000;

export interface StoredVault {
  v: 1;
  salt: string;
  iv: string;
  data: string;
}

/** Concept → value, e.g. { name: "Asha Demo", date_of_birth: "2005-04-12" }. */
export type Details = Record<string, string>;

export interface Storage {
  get(): Promise<StoredVault | undefined>;
  set(v: StoredVault): Promise<void>;
  remove(): Promise<void>;
}

export class WrongPin extends Error {
  constructor() {
    super("Wrong PIN");
  }
}

const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export function validPin(pin: string): string | null {
  return /^\d{4,8}$/.test(pin) ? null : "Use a PIN of 4 to 8 digits.";
}

async function deriveKey(pin: string, salt: Uint8Array): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt: salt as BufferSource, iterations: ITERATIONS, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

async function seal(key: CryptoKey, salt: Uint8Array, details: Details): Promise<StoredVault> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(details))));
  return { v: 1, salt: b64(salt), iv: b64(iv), data: b64(data) };
}

/** An unlocked vault: read and change the details; every change is re-encrypted and saved. */
export class OpenVault {
  private constructor(
    private store: Storage,
    private key: CryptoKey,
    private salt: Uint8Array,
    private current: Details,
  ) {}

  /** New, empty vault protected by `pin` (replaces any old one). */
  static async create(store: Storage, pin: string): Promise<OpenVault> {
    const bad = validPin(pin);
    if (bad) throw new Error(bad);
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const vault = new OpenVault(store, await deriveKey(pin, salt), salt, {});
    await vault.save();
    return vault;
  }

  static async unlock(store: Storage, pin: string): Promise<OpenVault> {
    const stored = await store.get();
    if (!stored) throw new Error("No saved details on this device yet.");
    const salt = unb64(stored.salt);
    const key = await deriveKey(pin, salt);
    let plain: ArrayBuffer;
    try {
      plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(stored.iv) as BufferSource }, key, unb64(stored.data) as BufferSource);
    } catch {
      throw new WrongPin();
    }
    return new OpenVault(store, key, salt, JSON.parse(new TextDecoder().decode(plain)) as Details);
  }

  get details(): Details {
    return { ...this.current };
  }

  /** Concepts whose value would be added or changed by `incoming`. */
  changes(incoming: Details): Details {
    return Object.fromEntries(Object.entries(incoming).filter(([k, v]) => this.current[k] !== v));
  }

  async merge(incoming: Details): Promise<void> {
    this.current = { ...this.current, ...incoming };
    await this.save();
  }

  async forget(concept: string): Promise<void> {
    const { [concept]: _gone, ...rest } = this.current;
    this.current = rest;
    await this.save();
  }

  private async save(): Promise<void> {
    await this.store.set(await seal(this.key, this.salt, this.current));
  }
}

/** chrome.storage.local (on this device only; not synced). */
export const chromeStorage: Storage = {
  async get() {
    const r = await chrome.storage.local.get(VAULT_STORAGE_KEY);
    return r[VAULT_STORAGE_KEY] as StoredVault | undefined;
  },
  set: (v) => chrome.storage.local.set({ [VAULT_STORAGE_KEY]: v }),
  remove: () => chrome.storage.local.remove(VAULT_STORAGE_KEY),
};
