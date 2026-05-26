import { describe, it, expect, vi, beforeEach } from "vitest";

const { generateContent } = vi.hoisted(() => ({ generateContent: vi.fn() }));
vi.mock("@/lib/ai/vertex", () => ({
  genai: { models: { generateContent } },
  GEMINI_MODEL: "test-model",
}));

import { generateCaptions } from "@/lib/ai/captions";

describe("generateCaptions", () => {
  beforeEach(() => {
    generateContent.mockReset();
  });

  it("returns minimal WEBVTT header for empty input", async () => {
    const out = await generateCaptions("", 10);
    expect(out).toBe("WEBVTT\n\n");
    expect(generateContent).not.toHaveBeenCalled();
  });

  it("emits a WebVTT document with cues and linear timing", async () => {
    generateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        cues: ["Welcome to the lesson", "Today we cover photosynthesis", "Let's begin"],
      }),
    });
    const out = await generateCaptions("Welcome to the lesson. Today we cover photosynthesis. Let's begin.", 30);
    expect(out.startsWith("WEBVTT\n\n")).toBe(true);
    expect(out).toMatch(/00:00:00\.000 --> 00:00:10\.000/);
    expect(out).toMatch(/00:00:10\.000 --> 00:00:20\.000/);
    expect(out).toMatch(/00:00:20\.000 --> 00:00:30\.000/);
    expect(out).toContain("Welcome to the lesson");
    expect(out).toContain("Today we cover photosynthesis");
  });

  it("falls back to a single cue when the model returns no cues", async () => {
    generateContent.mockResolvedValueOnce({
      text: JSON.stringify({ cues: [] }),
    });
    const out = await generateCaptions("Some narration text.", 5);
    expect(out).toMatch(/WEBVTT/);
    expect(out).toMatch(/00:00:00\.000 --> 00:00:05\.000/);
    expect(out).toContain("Some narration text.");
  });

  it("ensures minimum per-cue duration when duration < cue count", async () => {
    generateContent.mockResolvedValueOnce({
      text: JSON.stringify({ cues: ["a", "b", "c", "d"] }),
    });
    const out = await generateCaptions("a b c d", 1);
    // total is max(duration, cueCount) = 4; per = 1s
    expect(out).toMatch(/00:00:00\.000 --> 00:00:01\.000/);
    expect(out).toMatch(/00:00:03\.000 --> 00:00:04\.000/);
  });
});
