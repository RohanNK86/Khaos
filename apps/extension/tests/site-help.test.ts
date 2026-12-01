import { describe, expect, test } from "vitest";
import { bundledTools } from "../src/tools-source.js";
import { localAnswer, pageFaq, pagePassages, searchPassages, siteFaq, toolPassages } from "../src/site-help.js";

const src = bundledTools("http://localhost:5101");
const PAGE = `State Scholarship Portal
Applications for 2026-27 close on 31 December 2026. There is no application fee.
Frequently asked questions
Who can apply?
Students in a recognised college with a family income below ₹2,50,000 a year.
How long does verification take?
Usually 15 working days after you submit.
Contact
Helpline: 1800-000-000 (10am to 5pm) or email help@scholarship.example`;

describe("passages", () => {
  test("tool facts: what you need, documents, OTP, outputs, steps", () => {
    const texts = toolPassages(src.tools).map((p) => p.text).join("\n");
    expect(texts).toMatch(/you need: .*Applicant name/i);
    expect(texts).toMatch(/Documents to upload: Income certificate/i);
    expect(texts).toMatch(/application id/i);
  });

  test("page text is chunked (~400 chars) and tiny chunks are dropped", () => {
    const ps = pagePassages(PAGE + "\n" + "word ".repeat(200));
    expect(ps.length).toBeGreaterThan(1);
    expect(ps.every((p) => p.text.length <= 1200 && p.source === "page")).toBe(true);
    expect(pagePassages("ok")).toEqual([]);
  });
});

describe("search", () => {
  const all = [...toolPassages(src.tools), ...pagePassages(PAGE)];

  test("everyday words find the right passage (synonyms, stems)", () => {
    expect(searchPassages("what documents do I need to apply?", all)[0]!.passage.text).toMatch(/Income certificate/);
    expect(searchPassages("what's the deadline", all)[0]!.passage.text).toMatch(/31 December 2026/);
    expect(searchPassages("how do I contact them", all)[0]!.passage.text).toMatch(/Helpline/);
    expect(searchPassages("will it ask for an OTP?", all).length).toBeGreaterThan(0);
  });

  test("nothing relevant → no hits; local answer is the best sentences", () => {
    expect(searchPassages("zebra quantum", all)).toEqual([]);
    expect(searchPassages("the a of", all)).toEqual([]);
    const q = "is there an application fee?";
    expect(localAnswer(q, searchPassages(q, pagePassages(PAGE)))).toMatch(/no application fee/);
    expect(localAnswer(q, [])).toBeNull();
  });
});

describe("FAQ", () => {
  test("the page's own questions are picked up with their answers", () => {
    expect(pageFaq(PAGE)).toEqual([
      { q: "Who can apply?", a: "Students in a recognised college with a family income below ₹2,50,000 a year." },
      { q: "How long does verification take?", a: "Usually 15 working days after you submit. Contact Helpline: 1800-000-000 (10am to 5pm) or email help@scholarship.example" },
    ]);
  });

  test("built from the tools first, then the page; capped", () => {
    const faq = siteFaq(src.site, src.tools, PAGE);
    expect(faq[0]).toEqual({ q: `How do I ${src.tools[0]!.title.charAt(0).toLowerCase()}${src.tools[0]!.title.slice(1)}?`, a: expect.stringContaining("Tools tab") });
    expect(faq.some((x) => /What do I need for/.test(x.q) && /Income certificate/.test(x.a))).toBe(true);
    expect(faq.some((x) => x.q === "Is my data sent anywhere?" && x.a.includes(src.site!.name))).toBe(true);
    expect(faq.length).toBeLessThanOrEqual(10);
    expect(siteFaq(null, [], PAGE).map((x) => x.q)).toEqual(["Who can apply?", "How long does verification take?"]);
  });
});
