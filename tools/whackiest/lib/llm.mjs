// Optional Claude refinement. Everything works without it: if the SDK is not installed,
// no API key is set, or the call fails, callers get `null` and keep the heuristic result.
const DEFAULT_MODEL = 'claude-haiku-5-5';
const SECRET_LINE = /(api[_-]?key|secret|token|passw(or)?d|otp|bearer|private[_-]?key|BEGIN [A-Z ]*PRIVATE KEY)/i;

export function aiAvailable() {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

/** Drops any line that looks like it carries a credential before text leaves the machine. */
export function redact(text) {
  return text
    .split('\n')
    .map((l) => (SECRET_LINE.test(l) ? '[redacted line]' : l))
    .join('\n');
}

/**
 * Asks Claude for a JSON object matching `schema`. Returns the parsed object or null.
 * @param {{system: string, prompt: string, schema: object, maxTokens?: number, timeoutMs?: number}} req
 */
export async function askJson({ system, prompt, schema, maxTokens = 4000, timeoutMs = 60_000 }) {
  if (!aiAvailable()) return null;
  let Anthropic;
  try {
    ({ default: Anthropic } = await import('@anthropic-ai/sdk'));
  } catch {
    return null; // SDK not installed here: stay heuristic-only
  }
  try {
    const client = new Anthropic({ timeout: timeoutMs, maxRetries: 1 });
    const res = await client.messages.create({
      model: process.env.WHACKIEST_MODEL || DEFAULT_MODEL,
      max_tokens: maxTokens,
      system,
      output_config: { format: { type: 'json_schema', schema }, effort: 'low' },
      messages: [{ role: 'user', content: redact(prompt) }],
    });
    if (res.stop_reason === 'refusal' || res.stop_reason === 'max_tokens') return null;
    const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    return JSON.parse(text);
  } catch (err) {
    if (process.env.WHACKIEST_DEBUG) console.error('[whackiest] AI call failed:', err?.message ?? err);
    return null;
  }
}
