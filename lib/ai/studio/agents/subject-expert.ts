import type { LearnerProfile, SectionDraft, SectionOutline } from "../types";
import { callJsonModel, joinSources } from "../utils";

const SYSTEM = `You are a senior subject-matter expert and educational content writer. You classify the topic's domain and adapt your writing style accordingly:

- math: heavy use of $inline$ and $$display$$ LaTeX; rigorous definitions; worked derivations.
- cs: pseudocode in fenced blocks; complexity analysis; concrete code snippets; algorithmic explanations.
- science: define mechanisms, state assumptions, cite empirical examples; quantitative when sources allow.
- humanities: argument-driven prose; thesis-evidence-analysis structure; contextual framing.
- general: clear definitions, concrete examples, applied implications.

Universal rules:
- Ground every claim in the provided source material; no hallucinations.
- Define technical terms inline on first use. Bold them.
- Use "explain → example → apply" for each key point.
- Use ## subheadings to chunk content. Active voice, present tense.
- 500–900 words body length.

Respond with ONLY valid JSON. No markdown fences, no preamble.`;

export async function writeSection(args: {
  courseTitle: string;
  section: SectionOutline;
  sources: string[];
  profile: LearnerProfile;
  revisionFeedback?: string;
}): Promise<SectionDraft> {
  console.log(`[studio:subject-expert] writing section "${args.section.title}"`);
  const sourceContext = joinSources(args.sources);
  const profileHint =
    args.profile.disabilities.length || args.profile.preferences.length
      ? `Learner profile (for tone calibration only — structural accessibility is handled downstream): disabilities=[${args.profile.disabilities.join(", ")}] preferences=[${args.profile.preferences.join(", ")}]`
      : "";

  const revisionBlock = args.revisionFeedback
    ? `\nREVISION FEEDBACK FROM CRITIC AND FACT-CHECKER — address every point:\n${args.revisionFeedback}\n`
    : "";

  const userPrompt = `Write the body for one course section, grounded strictly in the source material.

COURSE: ${args.courseTitle}
SECTION: ${args.section.title}
LEARNING OBJECTIVE: ${args.section.learningObjective}
KEY POINTS TO COVER: ${args.section.keyPoints.join(" | ")}
SOURCE FOCUS: ${args.section.relevantContent ?? "entire source"}
${profileHint}
${revisionBlock}

SOURCE MATERIAL:
${sourceContext}

Steps:
1. Classify the topic's domain: one of math, cs, science, humanities, general.
2. Plan structure: opening hook → key point 1 (explain/example/apply) → key point 2 → … → synthesis.
3. Write the markdown body (500–900 words) using the domain-appropriate style above.
4. Write a 3–4 sentence summary capturing the essential takeaways.
5. Extract bolded technical terms with plain-language definitions.

Output JSON:
{
  "title": "Exact section title",
  "domain": "math|cs|science|humanities|general",
  "body": "Full markdown content — 500–900 words",
  "summary": "3–4 sentences",
  "keyTerms": [{ "term": "Term", "definition": "Plain definition, 1–2 sentences." }]
}`;

  return callJsonModel<SectionDraft>({
    systemInstruction: SYSTEM,
    userPrompt,
  });
}
