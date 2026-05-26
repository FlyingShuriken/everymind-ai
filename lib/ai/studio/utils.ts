import { genai, GEMINI_MODEL } from "../vertex";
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
 * Call Gemini for a JSON response, with safe parsing.
 */
export async function callJsonModel<T>(args: {
  systemInstruction: string;
  userPrompt: string;
  model?: string;
}): Promise<T> {
  const response = await genai.models.generateContent({
    model: args.model ?? GEMINI_MODEL,
    contents: [{ role: "user", parts: [{ text: args.userPrompt }] }],
    config: {
      systemInstruction: args.systemInstruction,
      responseMimeType: "application/json",
    },
  });
  return parseAIJson<T>(response.text!);
}

/**
 * Call Gemini for a plain-text response.
 */
export async function callTextModel(args: {
  systemInstruction: string;
  userPrompt: string;
  model?: string;
}): Promise<string> {
  const response = await genai.models.generateContent({
    model: args.model ?? GEMINI_MODEL,
    contents: [{ role: "user", parts: [{ text: args.userPrompt }] }],
    config: { systemInstruction: args.systemInstruction },
  });
  return response.text ?? "";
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
