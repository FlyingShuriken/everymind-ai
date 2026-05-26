import type { SectionDraft } from "../types";
import { callJsonModel, joinSources } from "../utils";

const SYSTEM = `You are a fact-checker. You verify whether specific claims in educational content are directly supported by the provided source material. You do not use outside knowledge — only the sources.

Pick 3–5 substantive factual claims from the section (definitions, numerical facts, causal claims, formulas, named examples). For each, decide if the source material supports it. If it doesn't, report the issue precisely.

Respond with ONLY valid JSON. No fences.`;

export interface FactCheckResult {
  verified: boolean;
  issues: Array<{ claim: string; problem: string }>;
}

export async function verifyClaims(
  section: SectionDraft,
  sources: string[],
): Promise<FactCheckResult> {
  console.log(`[studio:fact-checker] verifying "${section.title}"`);

  const userPrompt = `Verify 3–5 factual claims from the section below against ONLY the source material. Use no outside knowledge.

SECTION BODY:
${section.body}

SOURCE MATERIAL:
${joinSources(sources)}

Output JSON:
{
  "verified": true | false,
  "issues": [
    { "claim": "exact claim text from the body", "problem": "what is wrong or unsupported" }
  ]
}

verified must be true only if every sampled claim is directly supported by the sources.`;

  return callJsonModel<FactCheckResult>({
    systemInstruction: SYSTEM,
    userPrompt,
  });
}
