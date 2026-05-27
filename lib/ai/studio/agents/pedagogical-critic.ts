import type { SectionDraft } from "../types";
import { callJsonModel } from "../utils";

const SYSTEM = `You are a pedagogical critic. You score educational content on a 0–10 rubric and decide whether it needs revision.

Rubric (sum, max 10):
- clarity (0–2): plain language, definitions on first use.
- alignment with learning objective (0–2): does the content teach the stated objective?
- example density (0–2): concrete examples per key point.
- scaffolding (0–2): logical progression, prerequisite handling.
- accessibility (0–2): readable markdown structure, short paragraphs, useful headings, lists/tables/code/equations where appropriate, no opaque jargon.

If score < 7, set needsRevision = true and provide specific actionable feedback.

Respond with ONLY valid JSON. No fences.`;

export interface CriticResult {
  score: number;
  feedback: string;
  needsRevision: boolean;
}

export async function scoreSection(
  section: SectionDraft,
  learningObjective: string,
): Promise<CriticResult> {
  console.log(`[studio:pedagogical-critic] scoring "${section.title}"`);

  const userPrompt = `Score this section on the 5-axis rubric.

LEARNING OBJECTIVE: ${learningObjective}

SECTION BODY:
${section.body}

SUMMARY: ${section.summary}

Reject dense output: if the body is mostly one or two long paragraphs, lacks meaningful headings, flattens code/equations/tables into prose, or would be hard to scan on a learning page, score accessibility/scaffolding low and require revision.

Output JSON:
{
  "score": 0,
  "feedback": "Specific actionable suggestions. Reference the rubric axes. Empty string if score >= 9.",
  "needsRevision": true
}

needsRevision is true iff score < 7.`;

  const result = await callJsonModel<CriticResult>({
    systemInstruction: SYSTEM,
    userPrompt,
  });
  console.log(
    `[studio:pedagogical-critic] "${section.title}" → ${result.score}/10${result.needsRevision ? " (needs revision)" : ""}`,
  );
  return result;
}
