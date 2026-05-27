import { generateLLMText } from "../llm";
import { parseAIJson } from "../parse-json";

/**
 * Run async tasks with a maximum concurrency.
 */
export async function withConcurrency<T>(
  tasks: (() => Promise<T>)[],
  limit: number,
): Promise<T[]> {
  const results: T[] = new Array(tasks.length);
  let index = 0;

  async function worker() {
    while (index < tasks.length) {
      const i = index++;
      results[i] = await tasks[i]();
    }
  }

  const workers = Array.from({ length: Math.min(limit, tasks.length) }, worker);
  await Promise.all(workers);
  return results;
}

/**
 * Default upper bound for a single JSON model call. Long-form sections
 * (500–900 words + key terms + summary) can easily exceed the per-model
 * default. Setting it explicitly avoids silent truncation that breaks JSON.
 */
const DEFAULT_MAX_OUTPUT_TOKENS = 16384;

/**
 * Call Gemini for a JSON response, with safe parsing and one retry on
 * parse failure. The retry includes the previous bad output as evidence
 * and asks the model to re-emit valid JSON.
 */
export async function callJsonModel<T>(args: {
  systemInstruction: string;
  userPrompt: string;
  model?: string;
  maxOutputTokens?: number;
  /** Provide a fallback value for the second pass to use if parsing keeps failing. */
  agentName?: string;
}): Promise<T> {
  const maxOutputTokens = args.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS;
  const label = args.agentName ?? "callJsonModel";

  // Attempt 1 — straight shot.
  const firstText = await generateLLMText({
    system: args.systemInstruction,
    prompt: args.userPrompt,
    json: true,
    maxOutputTokens,
  });
  try {
    return parseAIJson<T>(firstText);
  } catch (err) {
    console.warn(
      `[${label}] JSON parse failed on attempt 1 (${(err as Error).message}); retrying with corrective prompt`,
    );
  }

  // Attempt 2 — corrective retry. Quote the bad output (truncated) so the
  // model knows what went wrong, then ask it to re-emit STRICT JSON.
  const preview = firstText.slice(0, 1500);
  const correctivePrompt = `Your previous response was not valid JSON. Common failures: unescaped backslashes inside strings, control characters, truncation past the token budget, missing closing braces.

Here is a preview of what you produced (may be truncated):
"""
${preview}
"""

Re-emit the SAME content as STRICT, COMPLETE, VALID JSON. Do not include any markdown fences or commentary. If you need to shorten content to fit within the token budget, prefer a tighter body over an incomplete JSON document.

Original request:
${args.userPrompt}`;

  const secondText = await generateLLMText({
    system: args.systemInstruction,
    prompt: correctivePrompt,
    json: true,
    maxOutputTokens,
  });
  try {
    return parseAIJson<T>(secondText);
  } catch (err) {
    console.error(
      `[${label}] JSON parse failed on retry — propagating error`,
    );
    throw err;
  }
}

/**
 * Call Gemini for a plain-text response.
 */
export async function callTextModel(args: {
  systemInstruction: string;
  userPrompt: string;
  model?: string;
  maxOutputTokens?: number;
}): Promise<string> {
  return generateLLMText({
    system: args.systemInstruction,
    prompt: args.userPrompt,
    maxOutputTokens: args.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
  });
}

/**
 * Combine sources to a single grounding context, capped so prompts don't blow up.
 */
export function joinSources(sources: string[], cap = 60_000): string {
  const joined = sources
    .map((s, i) => `=== SOURCE ${i + 1} ===\n${s}`)
    .join("\n\n");
  if (joined.length <= cap) return joined;
  return joined.slice(0, cap) + "\n\n[...truncated...]";
}
