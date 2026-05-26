import { describe, it, expect, vi, beforeEach } from "vitest";

const { generateContent } = vi.hoisted(() => ({ generateContent: vi.fn() }));
vi.mock("@/lib/ai/vertex", () => ({
  genai: { models: { generateContent } },
  GEMINI_MODEL: "test-model",
}));

import { renderMermaid } from "@/lib/ai/studio/agents/mermaid-engineer";
import { renderManim } from "@/lib/ai/studio/agents/manim-engineer";

const spec = {
  kind: "mermaid" as const,
  concept: "show vector addition tip-to-tail",
  hint: "flowchart",
};

describe("mermaid-engineer", () => {
  beforeEach(() => generateContent.mockReset());

  it("strips ```mermaid fences from output", async () => {
    generateContent.mockResolvedValueOnce({
      text: "```mermaid\ngraph TD\nA-->B\n```",
    });
    const out = await renderMermaid(spec);
    expect(out.source).toBe("graph TD\nA-->B");
    expect(out.renderStatus).toBe("ready");
    expect(out.spec).toBe(spec);
  });

  it("strips generic ``` fences", async () => {
    generateContent.mockResolvedValueOnce({
      text: "```\nflowchart LR\nA-->B\n```",
    });
    const out = await renderMermaid(spec);
    expect(out.source).toBe("flowchart LR\nA-->B");
  });

  it("passes through unfenced output", async () => {
    generateContent.mockResolvedValueOnce({ text: "graph TD\nA-->B" });
    const out = await renderMermaid(spec);
    expect(out.source).toBe("graph TD\nA-->B");
  });
});

describe("manim-engineer", () => {
  beforeEach(() => generateContent.mockReset());

  it("strips ```python fences and marks as code-only", async () => {
    generateContent.mockResolvedValueOnce({
      text: "```python\nfrom manim import *\n\nclass Demo(Scene):\n    def construct(self):\n        self.play(Write(Text('hi')))\n```",
    });
    const out = await renderManim({ ...spec, kind: "manim" });
    expect(out.source?.startsWith("from manim import *")).toBe(true);
    expect(out.source).toContain("class Demo(Scene):");
    expect(out.renderStatus).toBe("code-only");
  });

  it("strips ```py fences too", async () => {
    generateContent.mockResolvedValueOnce({
      text: "```py\nfrom manim import *\nclass X(Scene):\n    pass\n```",
    });
    const out = await renderManim({ ...spec, kind: "manim" });
    expect(out.source?.startsWith("from manim import *")).toBe(true);
  });
});
