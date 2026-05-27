import { describe, it, expect, vi, beforeEach } from "vitest";

const { generateContent } = vi.hoisted(() => ({ generateContent: vi.fn() }));
vi.mock("@/lib/ai/vertex", () => ({
  genai: { models: { generateContent } },
  GEMINI_MODEL: "test-model",
}));

// Mock the agent modules so we can simulate selective failures.
vi.mock("@/lib/ai/studio/agents/curriculum-architect", () => ({
  planOutline: vi.fn(),
}));
vi.mock("@/lib/ai/studio/agents/subject-expert", () => ({
  writeSection: vi.fn(),
}));
vi.mock("@/lib/ai/studio/agents/visual-director", () => ({
  planVisualsForSection: vi.fn(),
}));
vi.mock("@/lib/ai/studio/agents/mermaid-engineer", () => ({
  renderMermaid: vi.fn(),
}));
vi.mock("@/lib/ai/studio/agents/manim-engineer", () => ({
  renderManim: vi.fn(),
}));
vi.mock("@/lib/ai/studio/agents/pedagogical-critic", () => ({
  scoreSection: vi.fn(),
}));
vi.mock("@/lib/ai/studio/agents/fact-checker", () => ({
  verifyClaims: vi.fn(),
}));
vi.mock("@/lib/ai/studio/agents/accessibility-editor", () => ({
  adaptForLearner: vi.fn(),
}));
vi.mock("@/lib/ai/studio/agents/assessment-designer", () => ({
  designAssessments: vi.fn(),
}));

import { produceLearningExperience } from "@/lib/ai/studio/director";
import { planOutline } from "@/lib/ai/studio/agents/curriculum-architect";
import { writeSection } from "@/lib/ai/studio/agents/subject-expert";
import { planVisualsForSection } from "@/lib/ai/studio/agents/visual-director";
import { scoreSection } from "@/lib/ai/studio/agents/pedagogical-critic";
import { adaptForLearner } from "@/lib/ai/studio/agents/accessibility-editor";
import { designAssessments } from "@/lib/ai/studio/agents/assessment-designer";

const profile = {
  disabilities: [],
  preferences: [],
  accessibilityNeeds: {
    fontSize: "default",
    highContrast: false,
    reducedMotion: false,
    screenReaderOptimized: false,
  },
};

const outlineWithThree = {
  title: "Test Course",
  description: "Three sections.",
  sections: [
    { title: "S1", learningObjective: "Explain S1", keyPoints: ["a"] },
    { title: "S2", learningObjective: "Explain S2", keyPoints: ["b"] },
    { title: "S3", learningObjective: "Explain S3", keyPoints: ["c"] },
  ],
};

function draftFor(title: string) {
  return {
    title,
    domain: "general" as const,
    body: `# ${title}\nbody`,
    summary: "Sum.",
    keyTerms: [],
  };
}

beforeEach(() => {
  vi.mocked(planOutline).mockReset();
  vi.mocked(writeSection).mockReset();
  vi.mocked(planVisualsForSection).mockReset();
  vi.mocked(scoreSection).mockReset();
  vi.mocked(adaptForLearner).mockReset();
  vi.mocked(designAssessments).mockReset();
});

describe("director resilience", () => {
  it("isolates a single section's subject-expert failure and continues", async () => {
    vi.mocked(planOutline).mockResolvedValue(outlineWithThree);
    vi.mocked(writeSection)
      .mockResolvedValueOnce(draftFor("S1"))
      .mockRejectedValueOnce(new Error("synthetic JSON parse failure"))
      .mockResolvedValueOnce(draftFor("S3"));
    vi.mocked(planVisualsForSection).mockResolvedValue([]);
    vi.mocked(scoreSection).mockResolvedValue({
      score: 8,
      feedback: "ok",
      needsRevision: false,
    });
    vi.mocked(adaptForLearner).mockImplementation(async (draft) => ({
      body: draft.body,
      summary: draft.summary,
    }));
    vi.mocked(designAssessments).mockResolvedValue({
      quiz: { questions: [] },
      exercises: [],
    });

    const out = await produceLearningExperience({
      sources: ["src"],
      profile,
    });

    expect(out.sections).toHaveLength(3);
    expect(out.qualityReport.failedSections).toBe(1);
    // Failed section's draft has a placeholder body and zero quality score.
    const failed = out.sections.find((s) => s.qualityScore === 0);
    expect(failed).toBeDefined();
    expect(failed!.draft.body).toMatch(/could not be generated/i);
    // Other sections shipped fine.
    expect(
      out.sections.filter((s) => s.qualityScore === 8).length,
    ).toBe(2);
  });

  it("tolerates per-agent failures (critic, accessibility editor) and still ships", async () => {
    vi.mocked(planOutline).mockResolvedValue({
      ...outlineWithThree,
      sections: outlineWithThree.sections.slice(0, 1),
    });
    vi.mocked(writeSection).mockResolvedValue(draftFor("S1"));
    vi.mocked(planVisualsForSection).mockResolvedValue([]);
    vi.mocked(scoreSection).mockRejectedValue(new Error("critic down"));
    vi.mocked(adaptForLearner).mockRejectedValue(
      new Error("accessibility editor down"),
    );
    vi.mocked(designAssessments).mockResolvedValue({
      quiz: { questions: [] },
      exercises: [],
    });

    const out = await produceLearningExperience({
      sources: ["src"],
      profile,
    });

    expect(out.sections).toHaveLength(1);
    expect(out.qualityReport.failedSections).toBe(0);
    // Default neutral score when critic falls over.
    expect(out.sections[0].qualityScore).toBe(7);
    // Body falls back to unadapted draft body.
    expect(out.sections[0].draft.body).toContain("body");
  });

  it("ships an empty quiz if assessment designer fails", async () => {
    vi.mocked(planOutline).mockResolvedValue({
      ...outlineWithThree,
      sections: outlineWithThree.sections.slice(0, 1),
    });
    vi.mocked(writeSection).mockResolvedValue(draftFor("S1"));
    vi.mocked(planVisualsForSection).mockResolvedValue([]);
    vi.mocked(scoreSection).mockResolvedValue({
      score: 8,
      feedback: "ok",
      needsRevision: false,
    });
    vi.mocked(adaptForLearner).mockImplementation(async (draft) => ({
      body: draft.body,
      summary: draft.summary,
    }));
    vi.mocked(designAssessments).mockRejectedValue(new Error("LLM 500"));

    const out = await produceLearningExperience({
      sources: ["src"],
      profile,
    });

    expect(out.quiz.questions).toEqual([]);
    expect(out.exercises).toEqual([]);
    expect(out.sections).toHaveLength(1);
  });
});
