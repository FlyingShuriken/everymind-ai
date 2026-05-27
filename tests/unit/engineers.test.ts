import { describe, it, expect, vi, beforeEach } from "vitest";

const { generateLLMText } = vi.hoisted(() => ({ generateLLMText: vi.fn() }));
vi.mock("@/lib/ai/llm", () => ({
  generateLLMText,
}));

import { renderMermaid } from "@/lib/ai/studio/agents/mermaid-engineer";
import { renderManim } from "@/lib/ai/studio/agents/manim-engineer";

const spec = {
  kind: "mermaid" as const,
  concept: "show vector addition tip-to-tail",
  hint: "flowchart",
};

describe("mermaid-engineer", () => {
  beforeEach(() => generateLLMText.mockReset());

  it("strips ```mermaid fences from output", async () => {
    generateLLMText.mockResolvedValueOnce("```mermaid\ngraph TD\nA-->B\n```");
    const out = await renderMermaid(spec);
    expect(out.source).toBe("graph TD\nA-->B");
    expect(out.renderStatus).toBe("ready");
    expect(out.spec).toBe(spec);
  });

  it("strips generic ``` fences", async () => {
    generateLLMText.mockResolvedValueOnce("```\nflowchart LR\nA-->B\n```");
    const out = await renderMermaid(spec);
    expect(out.source).toBe("flowchart LR\nA-->B");
  });

  it("passes through unfenced output", async () => {
    generateLLMText.mockResolvedValueOnce("graph TD\nA-->B");
    const out = await renderMermaid(spec);
    expect(out.source).toBe("graph TD\nA-->B");
  });
});

describe("manim-engineer", () => {
  beforeEach(() => generateLLMText.mockReset());

  it("strips ```python fences and marks as code-only", async () => {
    generateLLMText.mockResolvedValueOnce(
      "```python\nfrom manim import *\n\nclass Demo(Scene):\n    def construct(self):\n        self.play(Write(Text('hi')))\n```",
    );
    const out = await renderManim({ ...spec, kind: "manim" });
    expect(out.source?.startsWith("from manim import *")).toBe(true);
    expect(out.source).toContain("class Demo(Scene):");
    expect(out.renderStatus).toBe("code-only");
  });

  it("strips ```py fences too", async () => {
    generateLLMText.mockResolvedValueOnce(
      "```py\nfrom manim import *\nclass X(Scene):\n    pass\n```",
    );
    const out = await renderManim({ ...spec, kind: "manim" });
    expect(out.source?.startsWith("from manim import *")).toBe(true);
  });
});
