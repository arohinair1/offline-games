import { describe, expect, it } from "vitest";
import type { Move } from "../../stats";
import { setPatternAnalyzer } from "./set";

const allDifferent = ["different", "different", "different", "different"];
const numberSame = ["same", "different", "different", "different"];

function found(
  id: string,
  durationMs: number,
  payload: unknown,
  correct: boolean | null = true,
): Move {
  return {
    id,
    sessionId: "s",
    gameId: "set",
    at: durationMs,
    durationMs,
    correct,
    payload,
  };
}

describe("set pattern analyzer", () => {
  it("ranks attribute patterns by average time to find the Set", () => {
    const report = setPatternAnalyzer.analyze({
      sessions: [],
      moves: [
        found("easy-1", 600, { relations: allDifferent, boardSize: 12, claim: [[0, 0, 0, 0]] }),
        found("easy-2", 1000, { relations: allDifferent, boardSize: 12 }),
        found("hard", 2400, { relations: numberSame, boardSize: 9 }),
        found("miss", 50, { relations: ["same", "mixed", "different", "different"] }, false),
        found("no-set", 300, { relations: null, claim: null }, true),
        found("junk", 10, { relations: "not-a-pattern" }, true),
        { ...found("other", 10, { relations: allDifferent }), gameId: "parity" },
      ],
    });

    expect(report?.metrics?.map((metric) => metric.label)).toEqual(["Easiest", "Hardest"]);
    expect(report?.metrics?.[0]).toMatchObject({
      value: "Number different · Shape different · Color different · Shading different",
      hint: "800 ms average · 2 sets",
    });
    expect(report?.metrics?.[1]).toMatchObject({
      value: "Number same · Shape different · Color different · Shading different",
      hint: "2.4 s average · 1 set",
    });
    expect(report?.rows?.map((row) => row.detail)).toEqual(["2 sets · board 12", "1 set · board 9"]);
    expect(report?.note).toMatch(/Wrong attempts/);
  });

  it("reads object patterns, word lists, strings, and named cards", () => {
    const shapes: unknown[] = [
      {
        attributes: {
          number: "all-same",
          shape: "all-different",
          color: "all-different",
          shading: "all-different",
        },
      },
      { pattern: "SDDD" },
      {
        same: ["number"],
        different: ["shape", "colour", "fill"],
      },
      {
        claim: [
          { number: 1, shape: "oval", color: "red", shading: "open" },
          { count: 1, shape: "diamond", color: "green", shading: "solid" },
          { number: 1, shape: "squiggle", color: "purple", shading: "striped" },
        ],
      },
    ];
    for (const payload of shapes) {
      const report = setPatternAnalyzer.analyze({
        sessions: [],
        moves: [found("one", 1000, payload)],
      });
      expect(report?.metrics?.[0]?.label).toBe("Only type");
      expect(report?.metrics?.[0]?.value).toBe(
        "Number same · Shape different · Color different · Shading different",
      );
    }
  });

  it("notes board length and a mixed range of sizes", () => {
    const report = setPatternAnalyzer.analyze({
      sessions: [],
      moves: [
        found("a", 1000, { relations: allDifferent, board: Array.from({ length: 12 }, () => [0, 0, 0, 0]) }),
        found("b", 2000, { pattern: "DDDD", boardSize: "15" }),
      ],
    });
    expect(report?.rows?.[0]?.detail).toBe("2 sets · boards 12–15");
  });

  it("renders nothing without a found Set", () => {
    expect(setPatternAnalyzer.analyze({ sessions: [], moves: [] })).toBeNull();
    expect(
      setPatternAnalyzer.analyze({
        sessions: [],
        moves: [found("miss", 100, { relations: allDifferent }, false)],
      }),
    ).toBeNull();
    expect(
      setPatternAnalyzer.analyze({
        sessions: [],
        moves: [found("mixed", 100, { relations: ["same", "mixed", "different", "different"] })],
      }),
    ).toBeNull();
  });

  it("does not call a partial same/different list a Set", () => {
    expect(
      setPatternAnalyzer.analyze({
        sessions: [],
        moves: [
          found("partial", 1000, {
            same: ["number"],
            claim: [
              { number: 1, shape: 0, color: 0, shading: 0 },
              { number: 1, shape: 1, color: 1, shading: 1 },
              { number: 1, shape: 2, color: 2, shading: 2 },
            ],
          }),
        ],
      }),
    ).toBeNull();
  });

  it("treats equal averages as one pace", () => {
    const report = setPatternAnalyzer.analyze({
      sessions: [],
      moves: [
        found("a", 1000, { relations: allDifferent }),
        found("b", 1000, { relations: numberSame }),
      ],
    });
    expect(report?.metrics?.[0]).toMatchObject({ label: "Types", hint: "Same average time" });
  });
});
