import { describe, expect, it } from "vitest";
import { formatDuration, isCorrect, nextNumber } from "./logic";

describe("parity rules", () => {
  it("judges even and odd, including zero", () => {
    expect(isCorrect(0, "even")).toBe(true);
    expect(isCorrect(0, "odd")).toBe(false);
    expect(isCorrect(7, "odd")).toBe(true);
    expect(isCorrect(8, "odd")).toBe(false);
  });

  it("draws a number from 0 to 99", () => {
    expect(nextNumber(() => 0)).toBe(0);
    expect(nextNumber(() => 0.999)).toBe(99);
    expect(nextNumber(() => 1)).toBe(99);
  });

  it("formats move durations for the summary", () => {
    expect(formatDuration(842)).toBe("842 ms");
    expect(formatDuration(1200)).toBe("1.2 s");
  });
});
