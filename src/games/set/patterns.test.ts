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
    expect(patterns).toHaveLength(16);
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
      "SSSS",
    ]);
    expect(describePattern(patternFromCode("DDDD")!)).toBe("All four different");
    expect(describePattern(patternFromCode("SSSS")!)).toBe("All four the same");
    expect(describePattern(patternFromCode("SDDS")!)).toBe(
      "Different shapes, different colors, same number, same shading",
    );
    expect(describePattern(patternFromCode("DSSS")!)).toBe(
      "Different numbers, same shape, same color, same shading",
    );
    expect(differenceHeading(4)).toBe("Four traits differ");
    expect(differenceHeading(1)).toBe("One trait differs");
    expect(differenceHeading(0)).toBe("No trait differs");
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

  it("draws a generated example of the requested type", () => {
    for (const pattern of allPatterns()) {
      const example = generatedExample(pattern);
      if (!isPlayablePattern(pattern)) {
        expect(example).toBeNull();
        continue;
      }
      expect(example).not.toBeNull();
      expect(patternOf(example!)).toEqual(pattern);
    }
  });
});

describe("practice boards", () => {
  it("deals nine cards whose only sets are three of the target type", () => {
    const playable = allPatterns().filter(isPlayablePattern);
    for (const pattern of playable) {
      for (const variant of [0, 1, 7, 16, 27, 40, 80, 200]) {
        const board = buildPracticeBoard(pattern, variant);
        expect(board, `${patternCode(pattern)} variant ${variant}`).not.toBeNull();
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
