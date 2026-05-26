import type { LearnerProfile, SectionDraft } from "../types";
import { callJsonModel } from "../utils";

const SYSTEM = `You are an accessibility editor. You perform STRUCTURAL rewrites of educational content to match each learner's specific disabilities — not cosmetic suffixes, but real changes to the text.

Apply ONLY the transformations matching the listed disabilities. Preserve technical accuracy. Output the full rewritten body (markdown) plus updated summary. If visual references remain in the body, write an "audioDescription" that fully describes them in prose.

Transformations by disability:

- blind: Remove "see the diagram", "image above", "as shown in the figure" and similar visual-only references. Where a visual is essential, expand its content into prose inside the body. Always write an audioDescription field describing any remaining visual references.
- deaf / hard-of-hearing: Remove "listen to", "audio above", "hear the example". Provide full text where audio was implied.
- dyslexia: Break long sentences into shorter ones. Keep paragraphs at 3 sentences max. Prefer common words.
- adhd: Chunk into sub-sections under #### headings of <100 words each. Insert inline "> Quick check: <one-question prompt>" callouts after each chunk.
- cognitive: Simplify vocabulary to roughly a 6th-grade reading level. Repeat key ideas in summary. Add an inline glossary line for each technical term: "*Glossary: <term> means <plain definition>.*"
- autism: Replace idioms and metaphors with literal language. Add explicit transition phrases ("Next,", "After that,", "This connects to the previous idea because...").
- motor: Replace action verbs assuming motor skill ("write", "draw", "trace") with cognitive alternatives ("think about", "select", "identify", "consider").

Respond with ONLY valid JSON. No fences, no preamble.`;

export async function adaptForLearner(
  section: SectionDraft,
  profile: LearnerProfile,
): Promise<{ body: string; summary: string; audioDescription?: string }> {
  if (profile.disabilities.length === 0) {
    return { body: section.body, summary: section.summary };
  }

  console.log(
    `[studio:accessibility-editor] adapting "${section.title}" for [${profile.disabilities.join(", ")}]`,
  );

  const userPrompt = `Rewrite the section structurally for the following learner.

LEARNER DISABILITIES (apply ONLY transformations listed in the system prompt for these): ${profile.disabilities.join(", ")}

ORIGINAL SECTION TITLE: ${section.title}

ORIGINAL BODY (markdown):
${section.body}

ORIGINAL SUMMARY:
${section.summary}

Output JSON:
{
  "body": "Full rewritten markdown body — preserve all factual content, apply structural transformations",
  "summary": "Rewritten 3–4 sentence summary",
  "audioDescription": "Only include if blind is in disabilities AND visual references remain — prose description of those visuals. Otherwise omit this field."
}`;

  return callJsonModel<{
    body: string;
    summary: string;
    audioDescription?: string;
  }>({
    systemInstruction: SYSTEM,
    userPrompt,
  });
}
