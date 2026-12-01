/** Human Seal request/response shapes (01-CONTRACTS §21). Passwords travel only to the seal page's endpoints, never to MCP. */
import { z } from "zod";

export const SEAL_PASSWORD_MIN = 8;
const Password = z.string().min(SEAL_PASSWORD_MIN, `the seal password needs at least ${SEAL_PASSWORD_MIN} characters`).max(256);

/** GET /seal/status: which approval methods are set up. */
export const SealStatusSchema = z.object({
  enabled: z.boolean(),
  /** Number of passkeys (fingerprint / face). */
  registered: z.number().int().min(0),
  fallback: z.enum(["none", "code"]),
  /** HUMAN_SEAL_PASSWORD (default on): the seal password may approve. */
  passwordEnabled: z.boolean(),
  /** A seal password has been set. */
  passwordSet: z.boolean(),
});

/** POST /seal/password: set or change the seal password (`currentPassword` is required once one is set). */
export const SealPasswordSetSchema = z.object({
  password: Password,
  currentPassword: z.string().min(1).max(256).optional(),
});

/** POST /runs/:id/seal/password: approve the run's current sealed step; `digest` = the preview digest the person saw. */
export const SealPasswordApproveSchema = z.object({
  password: z.string().min(1).max(256),
  digest: z.string().regex(/^[0-9a-f]{64}$/, "digest must be a sha256 hex string"),
});

export type SealStatus = z.infer<typeof SealStatusSchema>;
export type SealPasswordSet = z.infer<typeof SealPasswordSetSchema>;
export type SealPasswordApprove = z.infer<typeof SealPasswordApproveSchema>;
