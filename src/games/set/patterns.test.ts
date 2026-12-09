import { describe, expect, it } from "vitest";
import { cardKey, findSetIndexes } from "./logic";
import {
  allPatterns,
  buildPracticeBoard,
  describePattern,
  differenceHeading,
  generatedExample,
  isPlayablePattern,
  patternCode,
  patternFromCode,
  patternOf,
} from "./patterns";
import type { SetCard } from "./payload";

describe("set type labels", () => {
  it("names every same/different combination in ordinary language", () => {
    const patterns = allPatterns();
    expect(patterns).toHaveLength(15);
    expect(patterns.map(patternCode)).toEqual([
      "DDDD",
      "DDDS",
      "DDSD",
      "DSDD",
      "SDDD",
      "DDSS",
      "DSDS",
      "DSSD",
      "SDDS",
      "SDSD",
      "SSDD",
      "DSSS",
      "SDSS",
      "SSDS",
      "SSSD",
    ]);
    expect(patterns.some((pattern) => patternCode(pattern) === "SSSS")).toBe(false);
    expect(describePattern(patternFromCode("DDDD")!)).toBe("All four different");
    expect(describePattern(patternFromCode("SDDS")!)).toBe(
      "Different shapes, different colors, same number, same shading",
    );
    expect(describePattern(patternFromCode("DSSS")!)).toBe(
      "Different numbers, same shape, same color, same shading",
    );
    expect(differenceHeading(4)).toBe("Four traits differ");
    expect(differenceHeading(1)).toBe("One trait differs");
    const names: Record<string, string> = {
      DDDD: "All four different",
      DDDS: "Different numbers, different shapes, different colors, same shading",
      DDSD: "Different numbers, different shapes, different shading, same color",
      DSDD: "Different numbers, different colors, different shading, same shape",
      SDDD: "Different shapes, different colors, different shading, same number",
      DDSS: "Different numbers, different shapes, same color, same shading",
      DSDS: "Different numbers, different colors, same shape, same shading",
      DSSD: "Different numbers, different shading, same shape, same color",
      SDDS: "Different shapes, different colors, same number, same shading",
      SDSD: "Different shapes, different shading, same number, same color",
      SSDD: "Different colors, different shading, same number, same shape",
      DSSS: "Different numbers, same shape, same color, same shading",
      SDSS: "Different shapes, same number, same color, same shading",
      SSDS: "Different colors, same number, same shape, same shading",
      SSSD: "Different shading, same number, same shape, same color",
    };
    for (const [code, name] of Object.entries(names)) {
      expect(describePattern(patternFromCode(code)!)).toBe(name);
    }
  });

  it("round-trips codes and rejects anything that is not a type", () => {
    for (const pattern of allPatterns()) {
      expect(patternFromCode(patternCode(pattern).toLowerCase())).toEqual(pattern);
    }
    expect(patternFromCode("weakest")).toBeNull();
    expect(patternFromCode("DDD")).toBeNull();
    expect(patternFromCode("DDDX")).toBeNull();
    expect(isPlayablePattern(patternFromCode("SSSS")!)).toBe(false);
    expect(isPlayablePattern(patternFromCode("SSSD")!)).toBe(true);
  });

  it("classifies a triple from its cards", () => {
    const cards: [SetCard, SetCard, SetCard] = [
      [2, 0, 0, 1],
      [2, 1, 1, 1],
      [2, 2, 2, 1],
    ];
    expect(patternCode(patternOf(cards)!)).toBe("SDDS");
    expect(patternOf([cards[0], cards[1], [0, 0, 0, 0]])).toBeNull();
  });

  it("draws a generated example of three distinct cards of that type", () => {
    for (const pattern of allPatterns()) {
      const example = generatedExample(pattern);
      expect(example).not.toBeNull();
      expect(new Set(example!.map(cardKey)).size).toBe(3);
      expect(patternOf(example!)).toEqual(pattern);
    }
    expect(generatedExample(patternFromCode("SSSS")!)).toBeNull();
  });
});

describe("practice boards", () => {
  it("deals nine cards whose only sets are three of the target type", () => {
    const playable = allPatterns().filter(isPlayablePattern);
    for (const pattern of playable) {
      for (let variant = 0; variant < 81; variant++) {
        const board = buildPracticeBoard(pattern, variant);
        expect(board, `${patternCode(pattern)} #${variant}`).not.toBeNull();
        expect(board).toHaveLength(9);
        expect(new Set(board!.map(cardKey)).size).toBe(9);
        const sets = findSetIndexes(board!);
        expect(sets, patternCode(pattern)).toHaveLength(3);
        expect(new Set(sets.flat()).size).toBe(9);
        for (const indexes of sets) {
          const claim = indexes.map((index) => board![index]!) as [SetCard, SetCard, SetCard];
          expect(patternOf(claim)).toEqual(pattern);
        }
        const gone = new Set(sets[0]!);
        const rest = board!.filter((_, index) => !gone.has(index));
        const left = findSetIndexes(rest);
        expect(left).toHaveLength(2);
        for (const indexes of left) {
          const claim = indexes.map((index) => rest[index]!) as [SetCard, SetCard, SetCard];
          expect(patternOf(claim)).toEqual(pattern);
        }
      }
    }
  });

  it("changes the cards when the variant changes", () => {
    const pattern = patternFromCode("DDDD")!;
    const first = buildPracticeBoard(pattern, 0)!.map(cardKey).sort().join("|");
    const second = buildPracticeBoard(pattern, 1)!.map(cardKey).sort().join("|");
    expect(first).not.toBe(second);
  });

  it("does not build a board for three identical cards", () => {
    expect(buildPracticeBoard(patternFromCode("SSSS")!, 0)).toBeNull();
  });
});
