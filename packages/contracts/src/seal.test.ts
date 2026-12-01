import { describe, expect, test } from "vitest";
import { SealPasswordApproveSchema, SealPasswordSetSchema, SealStatusSchema } from "./index.js";

describe("Human Seal password shapes (§21)", () => {
  test("status lists passkeys and whether a password is set", () => {
    const s = { enabled: true, registered: 0, fallback: "none", passwordEnabled: true, passwordSet: false };
    expect(SealStatusSchema.parse(s)).toEqual(s);
    expect(SealStatusSchema.safeParse({ enabled: true, registered: 0, fallback: "none" }).success).toBe(false);
  });

  test("a seal password has at least 8 characters", () => {
    expect(SealPasswordSetSchema.safeParse({ password: "short" }).success).toBe(false);
    expect(SealPasswordSetSchema.parse({ password: "long enough", currentPassword: "old secret" })).toMatchObject({ password: "long enough" });
  });

  test("a password approval names the digest it approves", () => {
    expect(SealPasswordApproveSchema.safeParse({ password: "long enough" }).success).toBe(false);
    expect(SealPasswordApproveSchema.safeParse({ password: "long enough", digest: "xyz" }).success).toBe(false);
    expect(SealPasswordApproveSchema.safeParse({ password: "long enough", digest: "ab".repeat(32) }).success).toBe(true);
  });
});
