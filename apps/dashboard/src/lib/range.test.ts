import { describe, expect, test } from "vitest";
import { byteRange } from "./range";

describe("byteRange", () => {
  test("start-end, open end, suffix; clamped to the size", () => {
    expect(byteRange("bytes=0-99", 1000)).toEqual({ start: 0, end: 99 });
    expect(byteRange("bytes=900-", 1000)).toEqual({ start: 900, end: 999 });
    expect(byteRange("bytes=-50", 1000)).toEqual({ start: 950, end: 999 });
    expect(byteRange("bytes=990-2000", 1000)).toEqual({ start: 990, end: 999 });
  });
  test("unsatisfiable or malformed → null", () => {
    expect(byteRange("bytes=1000-", 1000)).toBeNull();
    expect(byteRange("bytes=5-1", 1000)).toBeNull();
    expect(byteRange("bytes=-", 1000)).toBeNull();
    expect(byteRange("items=0-1", 1000)).toBeNull();
    expect(byteRange("bytes=0-1,5-6", 1000)).toBeNull();
  });
});
