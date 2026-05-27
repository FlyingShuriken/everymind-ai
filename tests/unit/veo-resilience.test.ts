import { describe, it, expect, vi, beforeEach } from "vitest";

const { generateVideos, getVideosOperation } = vi.hoisted(() => ({
  generateVideos: vi.fn(),
  getVideosOperation: vi.fn(),
}));

vi.mock("@/lib/ai/vertex", () => ({
  genai: {
    models: { generateVideos },
    operations: { getVideosOperation },
  },
  VEO_MODEL: "veo-test",
}));

vi.mock("@/lib/storage", () => ({
  storagePut: vi.fn().mockResolvedValue({ url: "stub://video.mp4" }),
}));

import { generateSectionVideo } from "@/lib/ai/veo";

beforeEach(() => {
  generateVideos.mockReset();
  getVideosOperation.mockReset();
  vi.useFakeTimers();
});

describe("generateSectionVideo polling resilience", () => {
  it("tolerates a transient ETIMEDOUT and continues polling", async () => {
    generateVideos.mockResolvedValue({ done: false });
    const completedOp = {
      done: true,
      response: {
        generatedVideos: [{ video: { videoBytes: Buffer.from("x").toString("base64") } }],
      },
    };
    const timeoutErr = Object.assign(new Error("fetch failed"), {
      code: "ETIMEDOUT",
    });
    getVideosOperation
      .mockRejectedValueOnce(timeoutErr) // transient
      .mockRejectedValueOnce(timeoutErr) // transient
      .mockResolvedValueOnce(completedOp); // success

    const promise = generateSectionVideo("T", "summary", "Course", 0);
    await vi.runAllTimersAsync();
    const url = await promise;
    expect(url).toBe("stub://video.mp4");
    expect(getVideosOperation).toHaveBeenCalledTimes(3);
  });

  it("gives up after MAX_CONSECUTIVE_FAILURES consecutive transient errors", async () => {
    generateVideos.mockResolvedValue({ done: false });
    const timeoutErr = new Error("ETIMEDOUT");
    getVideosOperation.mockRejectedValue(timeoutErr);

    const promise = generateSectionVideo("T", "summary", "Course", 0);
    // Attach a no-op catch handler immediately so the rejection isn't flagged
    // as "unhandled" while we're advancing fake timers. The real assertion is
    // the `expect(...).rejects` below.
    const caught = promise.catch((e) => e);
    await vi.runAllTimersAsync();
    const result = await caught;
    expect(result).toBeInstanceOf(Error);
    expect((result as Error).message).toMatch(/polling failed/i);
  });
});
