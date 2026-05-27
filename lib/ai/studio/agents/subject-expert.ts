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
- Write for screen reading and classroom use, not as an essay block.
- Use ## subheadings to chunk major ideas and ### subheadings for examples, formulas, code, or checks.
- Keep paragraphs short: 1–3 sentences, then a blank line. Never produce a dense wall of text.
- Use bullets for grouped facts and numbered lists for procedures.
- For code, pseudocode, config, or commands, use fenced code blocks with a language tag.
- For math, use $inline$ LaTeX for short expressions and $$display$$ LaTeX on its own lines for equations.
- For comparisons or data, use markdown tables.
- For process flows or graphs, include a fenced \`\`\`mermaid block only when it clarifies the concept.
- Active voice, present tense.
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
3. Write the markdown body (500–900 words) using the domain-appropriate style above and the readability rules below.
4. Write a 3–4 sentence summary capturing the essential takeaways.
5. Extract bolded technical terms with plain-language definitions.

Markdown readability contract:
- Start with a short 2–3 sentence orientation paragraph.
- Use a blank line between every paragraph, list, table, code block, equation, and callout.
- Include at least 3 meaningful headings.
- Prefer concrete examples over abstract explanation.
- If the section contains code, use fenced code blocks. If it contains equations, put display equations on separate lines. If it contains a comparison, use a markdown table.
- Do not flatten all content into one paragraph. Do not escape newline characters except as required by JSON string encoding.

Output JSON:
{
  "title": "Exact section title",
  "domain": "math|cs|science|humanities|general",
  "body": "Full readable markdown content — 500–900 words with headings, paragraphs, lists, and code/equations/tables where appropriate",
  "summary": "3–4 sentences",
  "keyTerms": [{ "term": "Term", "definition": "Plain definition, 1–2 sentences." }]
}`;

  return callJsonModel<SectionDraft>({
    systemInstruction: SYSTEM,
    userPrompt,
  });
}
