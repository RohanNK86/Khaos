import { afterEach, expect, test } from "vitest";
import { LlmError, createMessage, llmBudgetLeft, setClaudeForTests, type ClaudeLike } from "../src/index.js";

afterEach(() => {
  delete process.env.LLM_DAILY_CALL_LIMIT;
  setClaudeForTests(null);
});

test("LLM_DAILY_CALL_LIMIT caps model calls per day; past it calls fail as unavailable (fallbacks answer)", async () => {
  expect(llmBudgetLeft()).toBe(Infinity);
  process.env.LLM_DAILY_CALL_LIMIT = "2";
  let calls = 0;
  setClaudeForTests({ messages: { create: async () => { calls++; return { content: [], usage: {} }; } } } as unknown as ClaudeLike);
  const left = llmBudgetLeft();
  for (let i = 0; i < left; i++) await createMessage({ messages: [{ role: "user", content: "hi" }], max_tokens: 10 });
  expect(llmBudgetLeft()).toBe(0);
  await expect(createMessage({ messages: [{ role: "user", content: "hi" }], max_tokens: 10 })).rejects.toMatchObject({ reason: "unavailable" });
  await expect(createMessage({ messages: [{ role: "user", content: "hi" }], max_tokens: 10 })).rejects.toBeInstanceOf(LlmError);
  expect(calls).toBe(left);
  expect(llmBudgetLeft(new Date(Date.now() + 86_400_000))).toBe(2); // a new day resets the count
});
