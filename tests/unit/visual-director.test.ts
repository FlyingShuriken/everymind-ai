import { describe, it, expect, vi, beforeEach } from "vitest";

const { generateContent } = vi.hoisted(() => ({ generateContent: vi.fn() }));
vi.mock("@/lib/ai/vertex", () => ({
  genai: { models: { generateContent } },
  GEMINI_MODEL: "test-model",
}));

import { planVisualsForSection } from "@/lib/ai/studio/agents/visual-director";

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

describe("visual-director", () => {
  beforeEach(() => {
    generateContent.mockReset();
  });

  it("returns empty array immediately for blind learners (hard rule)", async () => {
    const out = await planVisualsForSection({
      sectionTitle: "Photosynthesis",
      sectionBody: "Plants convert light to energy.",
      profile: { ...baseProfile, disabilities: ["blind"] },
    });
    expect(out).toEqual([]);
    expect(generateContent).not.toHaveBeenCalled();
  });

  it("caps visuals at 2 per section", async () => {
    generateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        visuals: [
          { kind: "mermaid", concept: "flow A", hint: "flowchart" },
          { kind: "mermaid", concept: "flow B", hint: "flowchart" },
          { kind: "manim", concept: "anim C", hint: "derivation" },
          { kind: "imagen", concept: "photo D" },
        ],
      }),
    });
    const out = await planVisualsForSection({
      sectionTitle: "x",
      sectionBody: "body",
      profile: baseProfile,
    });
    expect(out).toHaveLength(2);
  });

  it("filters out kind='none' entries", async () => {
    generateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        visuals: [
          { kind: "mermaid", concept: "real" },
          { kind: "none", concept: "skipped" },
        ],
      }),
    });
    const out = await planVisualsForSection({
      sectionTitle: "x",
      sectionBody: "body",
      profile: baseProfile,
    });
    expect(out).toHaveLength(1);
    expect(out[0].kind).toBe("mermaid");
  });

  it("returns [] when model returns empty visuals", async () => {
    generateContent.mockResolvedValueOnce({
      text: JSON.stringify({ visuals: [] }),
    });
    const out = await planVisualsForSection({
      sectionTitle: "x",
      sectionBody: "body",
      profile: baseProfile,
    });
    expect(out).toEqual([]);
  });
});
