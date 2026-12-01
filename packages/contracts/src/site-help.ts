/** "Ask about this site" in the extension (01-CONTRACTS §20): grounded answers from the page and the site's tools. */
import { z } from "zod";

/** A short piece of knowledge about the site: visible page text or a fact derived from a tool. */
export const SiteHelpPassageSchema = z.object({
  id: z.string().min(1).max(40),
  source: z.enum(["page", "tool"]),
  title: z.string().max(160).optional(),
  text: z.string().min(1).max(1200),
});

/** `POST /help/ask`: the extension sends the question and the best local passages; the answer may only use them. */
export const SiteHelpAskBodySchema = z.object({
  origin: z.string().min(1).max(300),
  question: z.string().trim().min(2).max(300),
  passages: z.array(SiteHelpPassageSchema).min(1).max(12),
});

export const SiteHelpAnswerSchema = z.object({
  answer: z.string(),
  /** Passage ids the answer is based on. */
  sources: z.array(z.string()),
  /** false: the passages did not contain the answer (the answer says so). */
  grounded: z.boolean(),
});

export type SiteHelpPassage = z.infer<typeof SiteHelpPassageSchema>;
export type SiteHelpAskBody = z.infer<typeof SiteHelpAskBodySchema>;
export type SiteHelpAnswer = z.infer<typeof SiteHelpAnswerSchema>;
