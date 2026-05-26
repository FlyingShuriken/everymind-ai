import type { LearnerProfile, VisualSpec } from "../types";
import { callJsonModel } from "../utils";

const SYSTEM = `You are a visual director for an accessible learning platform. You decide WHAT visual best teaches each concept and WHICH rendering medium to use.

Medium choice rules:
- mermaid → math relationships, algorithm flowcharts, system architectures, timelines, taxonomies, sequence diagrams, mind maps. Cheap, inline, screen-reader-friendly.
- manim → dynamic processes that benefit from animation: algorithm execution traces, equation derivations, geometric transformations, dataflow over time.
- imagen → photoreal, anatomical, historical, or otherwise pictorial subjects that mermaid/manim cannot express.
- none → when no visual would meaningfully aid learning, or when accessibility constraints rule out visuals.

Accessibility constraints (HARD RULES):
- If "blind" is in the learner's disabilities, EVERY visual.kind must be "none".
- Limit to AT MOST 2 visuals per section. Quality over quantity.
- Skip decorative visuals — every chosen visual must directly aid the learning objective.

Respond with ONLY valid JSON. No markdown fences.`;

export async function planVisualsForSection(args: {
  sectionTitle: string;
  sectionBody: string;
  profile: LearnerProfile;
}): Promise<VisualSpec[]> {
  if (args.profile.disabilities.includes("blind")) {
    console.log(
      `[studio:visual-director] blind learner — skipping visuals for "${args.sectionTitle}"`,
    );
    return [];
  }

  console.log(`[studio:visual-director] planning visuals for "${args.sectionTitle}"`);

  const userPrompt = `Plan up to 2 visuals for this section.

SECTION TITLE: ${args.sectionTitle}
LEARNER DISABILITIES: ${args.profile.disabilities.join(", ") || "none"}

SECTION BODY:
${args.sectionBody.slice(0, 6000)}

Think:
1. Identify the 1–2 highest-leverage concepts that would benefit from a visual.
2. For each, choose the right medium per the rules above.
3. Write a concrete concept description the engineer agent can render directly.
4. Add a hint with subtype (e.g. "flowchart", "sequenceDiagram", "timeline", "derivation animation").

Output JSON:
{
  "visuals": [
    {
      "kind": "mermaid" | "manim" | "imagen" | "none",
      "concept": "What this visual should show, in plain language",
      "hint": "Subtype or style guidance",
      "caption": "One-sentence caption for accessibility"
    }
  ]
}

If no visual would help, return {"visuals": []}.`;

  const out = await callJsonModel<{ visuals: VisualSpec[] }>({
    systemInstruction: SYSTEM,
    userPrompt,
  });
  return (out.visuals ?? []).slice(0, 2).filter((v) => v.kind !== "none");
}
