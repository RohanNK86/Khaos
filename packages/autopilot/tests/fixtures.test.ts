import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { CascadeSchema, ToolSchema, type Tool } from "@mcpify/contracts";
import { conflicts, matchCascade, parsePersonas, parseSchemes, planStep, radar } from "../src/index.js";

const FIX = new URL("../../../fixtures/", import.meta.url);
const json = (path: string) => JSON.parse(readFileSync(new URL(path, FIX), "utf8")) as unknown;
const tools: Tool[] = readdirSync(new URL("tools/", FIX)).filter((f) => f.endsWith(".json")).map((f) => ToolSchema.parse(json(`tools/${f}`)));
const cascades = readdirSync(new URL("cascades/", FIX)).filter((f) => f.endsWith(".json")).map((f) => CascadeSchema.parse(json(`cascades/${f}`)));
const personas = Object.fromEntries(parsePersonas(json("personas.json")).map((p) => [p.id, p]));
const schemes = parseSchemes(json("schemes.json"));
const TODAY = new Date("2026-12-01T10:00:00Z");

describe("autopilot fixtures (A4)", () => {
  test("every fixture parses: tools, cascades, 4 listing-only schemes, 3 personas", () => {
    expect(tools.length).toBe(7); // 5 portal tools + 2 Demo Bazaar store tools (portal 4)
    expect(cascades.map((c) => c.id)).toEqual(["class12_passed"]);
    expect(schemes).toHaveLength(4);
    for (const s of schemes) expect(s.benefit?.demoData).toBe(true);
    expect(Object.keys(personas)).toEqual(["ravi", "asha", "imran"]);
  });

  test("radar(Ravi, tools) = ₹15,600 unclaimed: scholarship ₹12,000 + bus pass ₹3,600 (demo data)", () => {
    const r = radar(personas.ravi!.details, tools, TODAY);
    expect(r.unclaimedInr).toBe(15600);
    expect(r.items.filter((i) => i.verdict === "eligible").map((i) => i.toolName)).toEqual(["apply_scholarship", "renew_bus_pass"]);
    expect(r.items.every((i) => i.demoData)).toBe(true);
  });

  test("Asha is almost for the scholarship, ₹20,000 over the income limit", () => {
    const s = radar(personas.asha!.details, tools, TODAY).items.find((i) => i.toolName === "apply_scholarship")!;
    expect(s).toMatchObject({ verdict: "almost", gap: "₹20,000 over the income limit" });
  });

  test("Imran's history gives a name conflict", () => {
    expect(conflicts(personas.imran!.history!, TODAY).map((c) => c.kind)).toEqual(["name_variant"]);
  });

  test("listing-only schemes are ranked with the tools and flagged", () => {
    const r = radar(personas.ravi!.details, tools, TODAY, schemes);
    expect(r.items[0]).toMatchObject({ toolName: "first_year_laptop", verdict: "eligible", listingOnly: true });
    expect(r.unclaimedInr).toBe(15600 + 25000);
  });

  test("the class 12 cascade: Ravi's details fill the scholarship form; the fee and bus pass forms ask only for per-form details", () => {
    const c = matchCascade("I just passed my 12th", cascades).cascade!;
    expect(c.id).toBe("class12_passed");
    const byMcp = (n: string) => tools.find((t) => n.endsWith(`__${t.name}`))!;
    const [sch, fee, bus] = c.steps.map((s) => planStep(byMcp(s.toolName), personas.ravi!.details));
    expect(sch!.missing).toEqual([]);
    expect(sch!.inputs).toMatchObject({ applicant_name: "Ravi Demo", institution_name: "Demo Government College", course: "B.E", declaration: "true" });
    expect(fee!.missing).toEqual(["Name on card"]);
    expect(fee!.missingKeys).toEqual(["name_on_card"]);
    expect(bus!.missing).toEqual(["Route", "Valid from", "Valid to"]);
    expect(bus!.missingKeys).toEqual(["route", "key:from_date", "key:to_date"]);
  });

  test("missing details follow the form's step order even when the schema's keys are re-ordered (Postgres jsonb)", () => {
    const bus = tools.find((t) => t.name === "renew_bus_pass")!;
    const props = bus.inputSchema.properties as Record<string, unknown>;
    const reordered = { ...bus, inputSchema: { ...bus.inputSchema, properties: Object.fromEntries(Object.entries(props).reverse()) } };
    expect(planStep(reordered, personas.ravi!.details).missingKeys).toEqual(["route", "key:from_date", "key:to_date"]);
  });
});
