import { describe, it, expect } from "vitest";
import { parseAIJson } from "@/lib/ai/parse-json";

describe("parseAIJson", () => {
  it("parses plain JSON", () => {
    expect(parseAIJson<{ a: number }>('{"a":1}')).toEqual({ a: 1 });
  });

  it("strips markdown code fences", () => {
    const raw = "```json\n{\"x\":true}\n```";
    expect(parseAIJson<{ x: boolean }>(raw)).toEqual({ x: true });
  });

  it("handles LaTeX-style invalid escape sequences", () => {
    // \a and \p are not valid JSON escapes; the parser must keep them as literal backslashes.
    // (\b would be a valid backspace escape, so we avoid it here.)
    const raw = '{"formula":"\\alpha + \\partial = \\gamma"}';
    const result = parseAIJson<{ formula: string }>(raw);
    expect(result.formula).toBe("\\alpha + \\partial = \\gamma");
  });

  it("escapes literal newlines inside strings", () => {
    const raw = '{"body":"line one\nline two"}';
    const result = parseAIJson<{ body: string }>(raw);
    expect(result.body).toBe("line one\nline two");
  });

  it("throws on truly malformed JSON", () => {
    expect(() => parseAIJson("not json at all }}")).toThrow();
  });
});
