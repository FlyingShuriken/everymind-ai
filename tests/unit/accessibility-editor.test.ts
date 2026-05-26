import { describe, it, expect, vi, beforeEach } from "vitest";

const { generateContent } = vi.hoisted(() => ({ generateContent: vi.fn() }));
vi.mock("@/lib/ai/vertex", () => ({
  genai: { models: { generateContent } },
  GEMINI_MODEL: "test-model",
}));

import { adaptForLearner } from "@/lib/ai/studio/agents/accessibility-editor";

const baseProfile = {
  disabilities: [] as string[],
  preferences: [] as string[],
  accessibilityNeeds: {
    fontSize: "default",
    highContrast: false,
    reducedMotion: false,
    screenReaderOptimized: false,
  },
};

const section = {
  title: "Mitosis",
  body: "See the diagram above. Mitosis has four phases.",
  summary: "Mitosis = cell division with four phases.",
  keyTerms: [{ term: "mitosis", definition: "cell division" }],
};

describe("accessibility-editor", () => {
  beforeEach(() => generateContent.mockReset());

  it("returns original content untouched when no disabilities are declared (no model call)", async () => {
    const out = await adaptForLearner(section, baseProfile);
    expect(out.body).toBe(section.body);
    expect(out.summary).toBe(section.summary);
    expect(out.audioDescription).toBeUndefined();
    expect(generateContent).not.toHaveBeenCalled();
  });

  it("calls the model and returns adapted content for blind learners", async () => {
    generateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        body: "Mitosis has four phases.",
        summary: "Mitosis is cell division with four phases.",
        audioDescription: "The original diagram showed four phases in a circle.",
      }),
    });
    const out = await adaptForLearner(section, {
      ...baseProfile,
      disabilities: ["blind"],
    });
    expect(out.body).not.toContain("See the diagram above");
    expect(out.audioDescription).toMatch(/four phases/);
    expect(generateContent).toHaveBeenCalledOnce();
  });

  it("supports multiple stacked disabilities", async () => {
    generateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        body: "Mitosis has four phases.\n\n#### Quick check\n> Quick check: name one phase.",
        summary: "Short sentences.",
      }),
    });
    const out = await adaptForLearner(section, {
      ...baseProfile,
      disabilities: ["adhd", "dyslexia"],
    });
    expect(out.body).toMatch(/Quick check/);
    expect(out.audioDescription).toBeUndefined();
  });
});
