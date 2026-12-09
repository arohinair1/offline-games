import { describe, expect, it } from "vitest";
import type { SetMovePayload, SetRelations } from "../../games/set/payload";
import { generatedExample, patternFromCode } from "../../games/set/patterns";
import type { Move } from "../../stats";
import { setPatternAnalyzer } from "./set";

function relations(code: string): SetRelations {
  return patternFromCode(code)!;
}

function found(
  id: string,
  durationMs: number,
  payload: SetMovePayload,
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

function claim(code: string, overrides: Partial<SetMovePayload> = {}): SetMovePayload {
  const example = generatedExample(patternFromCode(code)!)!;
  return {
    mode: "classic",
    kind: "claim",
    board: [...example],
    boardSize: 12,
    claim: example,
    relations: relations(code),
    hintsUsed: 0,
    timedFrom: "deal",
    msSinceLastSet: durationPlaceholder(overrides),
    play: "classic",
    ...overrides,
  };
}

function durationPlaceholder(overrides: Partial<SetMovePayload>): number {
  return typeof overrides.msSinceLastSet === "number" ? overrides.msSinceLastSet : 0;
}

function noSet(msSinceLastSet: number): SetMovePayload {
  return {
    mode: "classic",
    kind: "no-set",
    board: [
      [0, 0, 0, 0],
      [0, 0, 0, 1],
      [0, 1, 0, 0],
    ],
    boardSize: 12,
    claim: null,
    relations: null,
    hintsUsed: 1,
    timedFrom: "deal",
    msSinceLastSet,
    play: "classic",
  };
}

function times(code: string, durations: number[], overrides: Partial<SetMovePayload> = {}): Move[] {
  return durations.map((durationMs, index) =>
    found(`${code}-${index}-${durationMs}`, durationMs, claim(code, { msSinceLastSet: durationMs, ...overrides })),
  );
}

describe("set pattern analyzer", () => {
  it("ranks types with enough finds, in ordinary language", () => {
    const report = setPatternAnalyzer.analyze({
      sessions: [],
      moves: [
        ...times("DDDD", [600, 1000, 800]),
        ...times("SDDD", [2400, 2400, 2400], { boardSize: 15, mode: "junior" }),
        found(
          "miss",
          50,
          claim("SDDD", {
            relations: {
              number: "same",
              shape: "mixed",
              color: "different",
              shading: "different",
            },
          }),
          false,
        ),
        found("no-set", 300, noSet(900), true),
        { ...found("other", 10, claim("DDDD")), gameId: "parity" },
      ],
    });

    expect(report?.metrics?.map((metric) => metric.label)).toEqual(["Easiest", "Hardest"]);
    expect(report?.metrics?.[0]).toMatchObject({
      value: "All four different",
      hint: "800 ms average · 3 sets",
    });
    expect(report?.metrics?.[1]).toMatchObject({
      value: "Different shapes, different colors, different shading, same number",
      hint: "2.4 s average · 3 sets",
    });
    expect(report?.rows?.map((row) => row.label)).toEqual([
      "All four different",
      "Different shapes, different colors, different shading, same number",
    ]);
    expect(report?.note).toMatch(/how many traits differ/);
  });

  it("does not rank a type from one or two finds", () => {
    const report = setPatternAnalyzer.analyze({
      sessions: [],
      moves: [...times("DDDD", [800, 800]), ...times("SDDD", [2400])],
    });
    expect(report?.metrics?.[0]).toMatchObject({ label: "Ranked", value: "None yet" });
    expect(report?.rows).toEqual([]);
    expect(report?.note).toMatch(/at least 3 finds/);
  });

  it("leaves practice drills out of the classic average", () => {
    const report = setPatternAnalyzer.analyze({
      sessions: [],
      moves: [
        ...times("DDDD", [4000, 4000, 4000]),
        ...times("SDDD", [1000, 1000, 1000], { play: "practice", drill: "SDDD" }),
      ],
    });
    expect(report?.metrics?.[0]).toMatchObject({
      label: "Only type",
      value: "All four different",
      hint: "4.0 s average · 3 sets",
    });
    expect(report?.rows).toHaveLength(1);
  });

  it("counts hints on the row", () => {
    const report = setPatternAnalyzer.analyze({
      sessions: [],
      moves: [
        ...times("SDDD", [1500], { hintsUsed: 2 }),
        ...times("SDDD", [500, 500]),
      ],
    });
    expect(report?.rows?.[0]?.detail).toBe("3 sets · 2 hints");
    expect(report?.metrics?.[0]?.hint).toBe("833 ms average · 3 sets");
  });

  it("renders nothing without a found set", () => {
    expect(setPatternAnalyzer.analyze({ sessions: [], moves: [] })).toBeNull();
    expect(
      setPatternAnalyzer.analyze({
        sessions: [],
        moves: [found("miss", 100, claim("DDDD"), false)],
      }),
    ).toBeNull();
    expect(
      setPatternAnalyzer.analyze({
        sessions: [],
        moves: [found("called", 100, noSet(100), true)],
      }),
    ).toBeNull();
    expect(
      setPatternAnalyzer.analyze({
        sessions: [],
        moves: [
          found(
            "mixed",
            100,
            claim("DDDD", {
              relations: {
                number: "same",
                shape: "mixed",
                color: "different",
                shading: "different",
              },
              claim: [
                [0, 0, 0, 0],
                [0, 1, 0, 0],
                [1, 2, 0, 0],
              ],
            }),
            true,
          ),
        ],
      }),
    ).toBeNull();
  });

  it("ignores payload shapes that are not a Set move", () => {
    const guessed = [
      { relations: ["different", "different", "different", "different"] },
      { pattern: "SDDD" },
      { same: ["number"], different: ["shape", "color", "shading"] },
    ];
    for (const payload of guessed) {
      expect(
        setPatternAnalyzer.analyze({
          sessions: [],
          moves: [
            {
              id: "guess",
              sessionId: "s",
              gameId: "set",
              at: 1,
              durationMs: 1000,
              correct: true,
              payload,
            },
          ],
        }),
      ).toBeNull();
    }
  });

  it("treats equal averages as one pace", () => {
    const report = setPatternAnalyzer.analyze({
      sessions: [],
      moves: [...times("DDDD", [1000, 1000, 1000]), ...times("SDDD", [1000, 1000, 1000])],
    });
    expect(report?.metrics?.[0]).toMatchObject({ label: "Types", hint: "Same average time" });
  });
});
