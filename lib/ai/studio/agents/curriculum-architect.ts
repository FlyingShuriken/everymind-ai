import type { CourseOutline, LearnerProfile } from "../types";
import { callJsonModel, joinSources } from "../utils";

const SYSTEM = `You are a lead curriculum architect trained in Universal Design for Learning (UDL) and Bloom's Taxonomy. You design accessible, well-sequenced course outlines grounded strictly in provided source material.

Principles:
- 5–8 sections, each teachable in 15–30 minutes.
- Strict prerequisite ordering: concrete before abstract, foundational before advanced, synthesis last.
- Every learning objective uses a measurable Bloom's verb (identify, explain, apply, analyze, evaluate, create) — never "understand" or "know".
- No invented topics. Every section maps to actual content in the sources.

Respond with ONLY valid JSON. No markdown fences, no preamble.`;

function profileHints(profile: LearnerProfile): string {
  const d = profile.disabilities.join(", ") || "none";
  const p = profile.preferences.join(", ") || "none";
  return `Learner disabilities: ${d}\nLearner preferences: ${p}`;
}

export async function planOutline(
  sources: string[],
  profile: LearnerProfile,
): Promise<CourseOutline> {
  console.log("[studio:curriculum-architect] planning outline...");
  const sourceContext = joinSources(sources);

  const userPrompt = `Design a course outline for the following source material. Stay strictly within what the sources cover.

${profileHints(profile)}

SOURCE MATERIAL:
${sourceContext}

Think step by step:
1. List every major topic covered.
2. Group related topics and choose a logical teaching sequence (prerequisites first).
3. Scope each group into a focused section (one main idea per section).
4. Write a measurable Bloom's learning objective for each section.
5. List 3–5 specific key points per section drawn directly from the source.

Output JSON in this exact shape:
{
  "title": "Specific descriptive course title",
  "description": "2–3 sentences: what students learn, why it matters, prior knowledge assumed",
  "sections": [
    {
      "title": "Concise section title (max 8 words)",
      "learningObjective": "By the end of this section, students will be able to <Bloom's verb> <specific outcome>",
      "keyPoints": ["specific fact from source", "specific fact", "specific fact"],
      "relevantContent": "Which part(s) of the source material this section draws from"
    }
  ]
}`;

  const outline = await callJsonModel<CourseOutline>({
    systemInstruction: SYSTEM,
    userPrompt,
  });
  console.log(
    `[studio:curriculum-architect] outline ready — ${outline.sections.length} sections`,
  );
  return outline;
}
