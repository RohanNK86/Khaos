import { describe, expect, test } from "vitest";
import { AdoptBodySchema, HUB_CREDITS, adoptedCreatedFrom, adoptedFrom } from "./index.js";

describe("catalog + adopt (§22)", () => {
  test("adoptedFrom reads the hub tool id back from createdFrom", () => {
    expect(adoptedFrom({ createdFrom: adoptedCreatedFrom("abc-123") })).toBe("abc-123");
    expect(adoptedFrom({ createdFrom: "rec-scholarship-apply-01" })).toBeUndefined();
    expect(adoptedFrom({})).toBeUndefined();
  });

  test("adopt body needs a site; adoption pays 75 credits", () => {
    expect(AdoptBodySchema.safeParse({}).success).toBe(false);
    expect(AdoptBodySchema.parse({ siteId: "s1" })).toEqual({ siteId: "s1" });
    expect(HUB_CREDITS.adopted).toBe(75);
  });
});
