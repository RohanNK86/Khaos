import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { ToolSchema, type Tool } from "./schemas.js";
import { fieldConcept, prefillFor, profileValues, reusableInputs, reusableValues, similarTools } from "./similar.js";

const dir = new URL("../../../fixtures/tools/", import.meta.url);
const tools = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => ToolSchema.parse(JSON.parse(readFileSync(new URL(f, dir), "utf8"))) as Tool);
const byName = (n: string) => tools.find((t) => t.name === n)!;

describe("field concepts", () => {
  test("the same detail under different names maps to one concept", () => {
    expect(fieldConcept("applicant_name")).toBe("name");
    expect(fieldConcept("student_name")).toBe("name");
    expect(fieldConcept("name")).toBe("name");
    expect(fieldConcept("institution_name")).toBe("institution");
    expect(fieldConcept("dob")).toBe("date_of_birth");
    expect(fieldConcept("phone_number")).toBe("mobile");
    expect(fieldConcept("route")).toBe("route");
    expect(fieldConcept("favourite_colour")).toBe("key:favourite_colour");
  });

  test("secrets, money and consent are never reused", () => {
    for (const k of ["password", "otp", "captcha", "card_number", "name_on_card", "cvv", "aadhaar_number", "bank_account", "upi_id", "declaration", "confirm_details"]) {
      expect(fieldConcept(k), k).toBeNull();
    }
  });

  test("reusable inputs skip files, yes/no boxes and auth steps", () => {
    const keys = reusableInputs(byName("apply_scholarship")).map((r) => r.key);
    expect(keys).toEqual(expect.arrayContaining(["applicant_name", "date_of_birth", "mobile", "course"]));
    expect(keys).not.toContain("income_certificate");
    expect(keys).not.toContain("declaration");
    expect(reusableInputs(byName("pay_semester_fee")).map((r) => r.key)).toEqual(["student_id"]);
  });
});

describe("values and prefill", () => {
  test("values come from inputs and outputs; masked values are dropped", () => {
    const v = reusableValues(byName("apply_scholarship"), { applicant_name: "Asha Demo", date_of_birth: "2005-04-12", mobile: "•••", declaration: true }, { application_id: "SSP-2026-000001" });
    expect(v).toEqual({ name: "Asha Demo", date_of_birth: "2005-04-12", application_id: "SSP-2026-000001" });
  });

  test("profile values keep personal details only (no application IDs, no consent)", () => {
    const v = profileValues(byName("apply_scholarship"), { applicant_name: "Asha Demo", course: "B.Sc", declaration: true }, { application_id: "SSP-2026-000001" });
    expect(v).toEqual({ name: "Asha Demo", course: "B.Sc" });
  });

  test("prefill maps concepts onto another form; enums only take a matching option", () => {
    const status = byName("check_application_status");
    expect(prefillFor(status, { application_id: "SSP-2026-000001", date_of_birth: "2005-04-12", name: "Asha" })).toEqual({
      application_id: "SSP-2026-000001", date_of_birth: "2005-04-12",
    });
    const apply = byName("apply_scholarship");
    expect(prefillFor(apply, { gender: "female", category: "Martian" })).toEqual({ gender: "Female" });
  });
});

test("similar forms after applying: status check is ready (ID + DOB known), bus pass reuses the DOB", () => {
  const apply = byName("apply_scholarship");
  const known = Object.keys(reusableValues(apply, { applicant_name: "Asha", date_of_birth: "2005-04-12", gender: "Female" }, { application_id: "SSP-2026-000001" }));
  const s = similarTools(apply, known, tools);
  expect(s[0]).toMatchObject({ title: byName("check_application_status").title, reuses: ["Application ID", "Date of birth"], stillNeeded: [] });
  expect(s.map((x) => x.toolId)).toContain(byName("renew_bus_pass").id);
  expect(s.map((x) => x.toolId)).not.toContain(apply.id);
  expect(similarTools(apply, [], tools)).toEqual([]);
});
