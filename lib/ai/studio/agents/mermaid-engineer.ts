import type { RenderedVisual, VisualSpec } from "../types";
import { callTextModel } from "../utils";

const SYSTEM = `You are a Mermaid diagram engineer. You output ONLY valid Mermaid source code — no prose, no fences, no commentary.

Rules:
- The first line must be a valid Mermaid header: graph TD, graph LR, flowchart TD, flowchart LR, sequenceDiagram, classDiagram, mindmap, or timeline.
- Use plain-text labels (no HTML, no images). Quote labels containing special characters.
- Keep node IDs short (A, B, C, or short snake_case).
- Aim for clarity: 5–15 nodes typically; never exceed 25.
- No styling directives unless essential (avoid classDef / style lines).`;

function stripFences(text: string): string {
  let t = text.trim();
  if (t.startsWith("```")) {
    t = t.replace(/^```(?:mermaid)?\s*/i, "").replace(/\s*```$/i, "");
  }
  return t.trim();
}

export async function renderMermaid(spec: VisualSpec): Promise<RenderedVisual> {
  console.log(`[studio:mermaid-engineer] rendering: ${spec.concept.slice(0, 60)}`);

  const userPrompt = `Render the following concept as a Mermaid diagram. Output ONLY the Mermaid source code.

CONCEPT: ${spec.concept}
STYLE HINT: ${spec.hint ?? "choose the most appropriate diagram type"}

Output the diagram. First line must be a valid Mermaid header.`;

  const raw = await callTextModel({
    systemInstruction: SYSTEM,
    userPrompt,
  });

  const source = stripFences(raw);
  return {
    spec,
    source,
    renderStatus: "ready",
  };
}
