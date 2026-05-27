import { describe, expect, it } from "vitest";
import { parseAIJson, safeJsonParse } from "@/lib/ai/parse-json";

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

describe("safeJsonParse", () => {
  it("parses valid JSON", () => {
    expect(safeJsonParse<{ a: number }>('{"a":1}', { a: 0 })).toEqual({ a: 1 });
    expect(safeJsonParse<number[]>("[1,2,3]", [])).toEqual([1, 2, 3]);
    expect(safeJsonParse<string>('"hello"', "")).toBe("hello");
  });

  it("returns fallback for malformed JSON", () => {
    expect(safeJsonParse<{ a: number }>("{not json", { a: 0 })).toEqual({
      a: 0,
    });
    expect(safeJsonParse<number[]>("[1,2,", [])).toEqual([]);
  });

  it("returns fallback for null/undefined", () => {
    expect(safeJsonParse<string[]>(null, ["fallback"])).toEqual(["fallback"]);
    expect(safeJsonParse<string[]>(undefined, ["fallback"])).toEqual([
      "fallback",
    ]);
  });

  it("returns fallback for empty string", () => {
    expect(safeJsonParse<Record<string, unknown>>("", {})).toEqual({});
  });

  it("preserves the typed fallback shape", () => {
    const fallback = { items: [] as string[] };
    const out = safeJsonParse<typeof fallback>("garbage", fallback);
    expect(out).toBe(fallback);
  });
});
