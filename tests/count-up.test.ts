import { describe, expect, it } from "vitest";
import { easeProgress } from "@/client/useCountUp";

describe("easeProgress", () => {
  it("starts at 0 and ends at 1", () => {
    expect(easeProgress(0)).toBe(0);
    expect(easeProgress(1)).toBe(1);
  });

  it("clamps out-of-range progress", () => {
    expect(easeProgress(-1)).toBe(0);
    expect(easeProgress(2)).toBe(1);
  });

  it("increases monotonically in 0.1 steps", () => {
    let prev = -Infinity;
    for (let i = 0; i <= 10; i++) {
      const v = easeProgress(i / 10);
      expect(v).toBeGreaterThan(prev);
      prev = v;
    }
  });
});
