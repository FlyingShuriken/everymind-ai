import { describe, expect, it, vi } from "vitest";
import {
  DISABILITIES,
  isDisability,
  parseDisabilities,
} from "@/lib/types/disabilities";

describe("isDisability", () => {
  it("returns true for known disability values", () => {
    for (const d of DISABILITIES) {
      expect(isDisability(d)).toBe(true);
    }
  });

  it("returns false for unknown strings", () => {
    expect(isDisability("unknown")).toBe(false);
    expect(isDisability("")).toBe(false);
    expect(isDisability("ADHD")).toBe(false); // case-sensitive
  });

  it("returns false for non-string values", () => {
    expect(isDisability(null)).toBe(false);
    expect(isDisability(undefined)).toBe(false);
    expect(isDisability(123)).toBe(false);
    expect(isDisability({})).toBe(false);
    expect(isDisability([])).toBe(false);
  });
});

describe("parseDisabilities", () => {
  it("returns an empty array for non-array input", () => {
    expect(parseDisabilities(null)).toEqual([]);
    expect(parseDisabilities(undefined)).toEqual([]);
    expect(parseDisabilities("adhd")).toEqual([]);
    expect(parseDisabilities({})).toEqual([]);
  });

  it("returns the same array for all-valid input", () => {
    expect(parseDisabilities(["adhd", "dyslexia"])).toEqual([
      "adhd",
      "dyslexia",
    ]);
  });

  it("drops unknown string values and warns", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const out = parseDisabilities(["adhd", "made-up", "blind"]);
    expect(out).toEqual(["adhd", "blind"]);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("made-up"),
    );
    warn.mockRestore();
  });

  it("silently drops non-string values", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const out = parseDisabilities(["adhd", 42, null, undefined, "deaf"]);
    expect(out).toEqual(["adhd", "deaf"]);
    // Non-string values shouldn't trigger the warn
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("returns [] for empty array", () => {
    expect(parseDisabilities([])).toEqual([]);
  });
});
