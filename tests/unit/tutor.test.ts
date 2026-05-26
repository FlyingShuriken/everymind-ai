import { describe, it, expect, vi, beforeEach } from "vitest";

const { generateContentStream } = vi.hoisted(() => ({
  generateContentStream: vi.fn(),
}));
vi.mock("@/lib/ai/vertex", () => ({
  genai: { models: { generateContentStream } },
  GEMINI_MODEL: "test-model",
}));

import { streamTutorReply } from "@/lib/ai/tutor";

async function* fakeStream(chunks: string[]) {
  for (const c of chunks) yield { text: c };
}

const baseArgs = {
  course: { title: "Biology 101", description: "Intro to cell biology" },
  contents: [
    { title: "Cell structure", summary: "Cells have membranes." },
    { title: "Mitosis", summary: "Cells divide in 4 phases." },
  ],
  learnerProfile: null,
  history: [],
  userMessage: "Explain mitosis again",
};

describe("streamTutorReply", () => {
  beforeEach(() => generateContentStream.mockReset());

  it("streams text chunks from the model", async () => {
    generateContentStream.mockResolvedValueOnce(
      fakeStream(["Mit", "osis ", "is..."]),
    );
    const out: string[] = [];
    for await (const chunk of streamTutorReply(baseArgs)) out.push(chunk);
    expect(out.join("")).toBe("Mitosis is...");
  });

  it("includes course title and section summaries in the system prompt", async () => {
    generateContentStream.mockResolvedValueOnce(fakeStream(["ok"]));
    for await (const _ of streamTutorReply(baseArgs)) { void _; }
    const call = generateContentStream.mock.calls[0][0];
    expect(call.config.systemInstruction).toContain("Biology 101");
    expect(call.config.systemInstruction).toContain("Cell structure");
    expect(call.config.systemInstruction).toContain("Mitosis");
  });

  it("injects blind-specific accessibility guidance", async () => {
    generateContentStream.mockResolvedValueOnce(fakeStream(["ok"]));
    const args = {
      ...baseArgs,
      learnerProfile: { disabilities: ["blind"], preferences: [] },
    };
    for await (const _ of streamTutorReply(args)) { void _; }
    const sys = generateContentStream.mock.calls[0][0].config.systemInstruction;
    expect(sys.toLowerCase()).toMatch(/blind/);
    expect(sys.toLowerCase()).toMatch(/visual|see|look/);
  });

  it("falls back to friendly default when profile is null", async () => {
    generateContentStream.mockResolvedValueOnce(fakeStream(["ok"]));
    for await (const _ of streamTutorReply(baseArgs)) { void _; }
    const sys = generateContentStream.mock.calls[0][0].config.systemInstruction;
    expect(sys).toMatch(/No specific accessibility needs/i);
  });

  it("converts history into contents and appends the user message last", async () => {
    generateContentStream.mockResolvedValueOnce(fakeStream(["ok"]));
    const args = {
      ...baseArgs,
      history: [
        { role: "user" as const, text: "earlier q" },
        { role: "model" as const, text: "earlier a" },
      ],
    };
    for await (const _ of streamTutorReply(args)) { void _; }
    const contents = generateContentStream.mock.calls[0][0].contents;
    expect(contents).toHaveLength(3);
    expect(contents[0]).toEqual({
      role: "user",
      parts: [{ text: "earlier q" }],
    });
    expect(contents[2]).toEqual({
      role: "user",
      parts: [{ text: "Explain mitosis again" }],
    });
  });

  it("skips chunks with no text", async () => {
    async function* mixed() {
      yield { text: "hi " };
      yield { text: undefined };
      yield { text: "there" };
    }
    generateContentStream.mockResolvedValueOnce(mixed());
    const out: string[] = [];
    for await (const c of streamTutorReply(baseArgs)) out.push(c);
    expect(out.join("")).toBe("hi there");
  });
});
