import { describe, it, expect, vi, beforeEach } from "vitest";

const { streamLLMText } = vi.hoisted(() => ({
  streamLLMText: vi.fn(),
}));
vi.mock("@/lib/ai/llm", () => ({
  streamLLMText,
}));

import { streamTutorReply } from "@/lib/ai/tutor";

async function* fakeStream(chunks: string[]) {
  for (const c of chunks) yield c;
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
  beforeEach(() => streamLLMText.mockReset());

  it("streams text chunks from the model", async () => {
    streamLLMText.mockReturnValueOnce(fakeStream(["Mit", "osis ", "is..."]));
    const out: string[] = [];
    for await (const chunk of streamTutorReply(baseArgs)) out.push(chunk);
    expect(out.join("")).toBe("Mitosis is...");
  });

  it("includes course title and section summaries in the system prompt", async () => {
    streamLLMText.mockReturnValueOnce(fakeStream(["ok"]));
    for await (const _ of streamTutorReply(baseArgs)) { void _; }
    const call = streamLLMText.mock.calls[0][0];
    expect(call.system).toContain("Biology 101");
    expect(call.system).toContain("Cell structure");
    expect(call.system).toContain("Mitosis");
  });

  it("injects blind-specific accessibility guidance", async () => {
    streamLLMText.mockReturnValueOnce(fakeStream(["ok"]));
    const args = {
      ...baseArgs,
      learnerProfile: { disabilities: ["blind"], preferences: [] },
    };
    for await (const _ of streamTutorReply(args)) { void _; }
    const sys = streamLLMText.mock.calls[0][0].system;
    expect(sys.toLowerCase()).toMatch(/blind/);
    expect(sys.toLowerCase()).toMatch(/visual|see|look/);
  });

  it("falls back to friendly default when profile is null", async () => {
    streamLLMText.mockReturnValueOnce(fakeStream(["ok"]));
    for await (const _ of streamTutorReply(baseArgs)) { void _; }
    const sys = streamLLMText.mock.calls[0][0].system;
    expect(sys).toMatch(/No specific accessibility needs/i);
  });

  it("converts history into contents and appends the user message last", async () => {
    streamLLMText.mockReturnValueOnce(fakeStream(["ok"]));
    const args = {
      ...baseArgs,
      history: [
        { role: "user" as const, text: "earlier q" },
        { role: "model" as const, text: "earlier a" },
      ],
    };
    for await (const _ of streamTutorReply(args)) { void _; }
    const messages = streamLLMText.mock.calls[0][0].messages;
    expect(messages).toHaveLength(3);
    expect(messages[0]).toEqual({
      role: "user",
      text: "earlier q",
    });
    expect(messages[2]).toEqual({
      role: "user",
      text: "Explain mitosis again",
    });
  });

  it("skips chunks with no text", async () => {
    async function* mixed() {
      yield "hi ";
      yield "";
      yield "there";
    }
    streamLLMText.mockReturnValueOnce(mixed());
    const out: string[] = [];
    for await (const c of streamTutorReply(baseArgs)) out.push(c);
    expect(out.join("")).toBe("hi there");
  });
});
