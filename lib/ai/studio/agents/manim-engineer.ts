import type { RenderedVisual, VisualSpec } from "../types";
import { callTextModel } from "../utils";

const SYSTEM = `You are a Manim (Community Edition) animation engineer. You output ONLY valid Python source code — no prose, no markdown fences.

Rules:
- Always start with: from manim import *
- Define exactly one Scene subclass with a construct(self) method.
- Use standard Manim primitives: Text, MathTex, Tex, Circle, Square, Arrow, NumberPlane, Axes, VGroup.
- Animations: self.play(Create(...)), self.play(Write(...)), self.play(Transform(a, b)), self.wait(...).
- Keep total runtime ~10–20 seconds (use self.wait sparingly).
- No external assets, no file I/O, no network calls.
- The code will NOT be executed here — it is stored for later rendering.`;

function stripFences(text: string): string {
  let t = text.trim();
  if (t.startsWith("```")) {
    t = t.replace(/^```(?:python|py)?\s*/i, "").replace(/\s*```$/i, "");
  }
  return t.trim();
}

export async function renderManim(spec: VisualSpec): Promise<RenderedVisual> {
  console.log(`[studio:manim-engineer] rendering: ${spec.concept.slice(0, 60)}`);

  const userPrompt = `Write a Manim Python scene that animates the following concept. Output ONLY Python code.

CONCEPT: ${spec.concept}
STYLE HINT: ${spec.hint ?? "choose appropriate animation primitives"}

Requirements:
- Single Scene subclass with construct(self).
- Self-contained — no external assets.
- ~10–20 seconds of meaningful animation that teaches the concept.`;

  const raw = await callTextModel({
    systemInstruction: SYSTEM,
    userPrompt,
  });

  const source = stripFences(raw);
  return {
    spec,
    source,
    renderStatus: "code-only",
  };
}
