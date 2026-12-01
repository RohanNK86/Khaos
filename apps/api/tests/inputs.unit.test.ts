import { describe, expect, test } from "vitest";
import { fitPattern, matchOption } from "../src/runs/inputs.js";

const ROUTES = ["Route 7: Old Bus Stand - Demo University", "Route 12: Railway Station - Demo Government College", "Route 21: Lake Circle - Demo Polytechnic"];

describe("forgiving inputs (voice and chat)", () => {
  test("a choice can be named by any words that point to exactly one option", () => {
    expect(matchOption(ROUTES, "Route 12")).toBe(ROUTES[1]);
    expect(matchOption(ROUTES, "route 12, railway station")).toBe(ROUTES[1]);
    expect(matchOption(ROUTES, "Lake Circle")).toBe(ROUTES[2]);
    expect(matchOption(["B.Sc", "B.Com", "B.A"], "BSc")).toBe("B.Sc");
    expect(matchOption(["Male", "Female", "Other"], "female")).toBe("Female");
  });

  test("ambiguous or unknown choices are still refused", () => {
    expect(matchOption(ROUTES, "Route")).toBeUndefined();
    expect(matchOption(ROUTES, "Demo")).toBeUndefined();
    expect(matchOption(ROUTES, "Route 99")).toBeUndefined();
    expect(matchOption(ROUTES, "")).toBeUndefined();
  });

  test("spoken IDs with spaces fit their format; wrong values still do not", () => {
    const pass = /^BPS-\d{4}-\d{6}$/;
    expect(fitPattern(pass, "BPS 2025 004217")).toBe("BPS-2025-004217");
    expect(fitPattern(pass, "bps-2025-004217")).toBe("BPS-2025-004217");
    expect(fitPattern(/^\d{10}$/, "98765 43210")).toBe("9876543210");
    expect(fitPattern(pass, "BPS 2025 0042")).toBeUndefined();
  });
});
