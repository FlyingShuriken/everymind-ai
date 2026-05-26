import { describe, it, expect, vi } from "vitest";

const { generateContent } = vi.hoisted(() => ({ generateContent: vi.fn() }));
vi.mock("@/lib/ai/vertex", () => ({
  genai: { models: { generateContent } },
  GEMINI_MODEL: "test-model",
}));

import { withConcurrency, joinSources } from "@/lib/ai/studio/utils";

describe("withConcurrency", () => {
  it("runs all tasks and preserves order", async () => {
    const tasks = [1, 2, 3, 4, 5].map((n) => () => Promise.resolve(n * 2));
    const out = await withConcurrency(tasks, 2);
    expect(out).toEqual([2, 4, 6, 8, 10]);
  });

  it("respects the concurrency limit", async () => {
    let active = 0;
    let peak = 0;
    const tasks = Array.from({ length: 6 }, () => async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      return active;
    });
    await withConcurrency(tasks, 2);
    expect(peak).toBeLessThanOrEqual(2);
    expect(peak).toBe(2);
  });

  it("handles empty task list", async () => {
    expect(await withConcurrency([], 3)).toEqual([]);
  });
});

describe("joinSources", () => {
  it("joins with index headers", () => {
    const out = joinSources(["alpha", "beta"]);
    expect(out).toContain("=== SOURCE 1 ===");
    expect(out).toContain("=== SOURCE 2 ===");
    expect(out).toContain("alpha");
    expect(out).toContain("beta");
  });

  it("truncates beyond the cap and marks it", () => {
    const big = "x".repeat(50);
    const out = joinSources([big, big, big], 30);
    expect(out.length).toBeLessThanOrEqual(30 + "\n\n[...truncated...]".length);
    expect(out).toContain("[...truncated...]");
  });
});
