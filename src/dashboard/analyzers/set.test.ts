import { describe, expect, it } from "vitest";
import type { SetMovePayload, SetRelations } from "../../games/set/payload";
import type { Move } from "../../stats";
import { setPatternAnalyzer } from "./set";

const allDifferent: SetRelations = {
  number: "different",
  shape: "different",
  color: "different",
  shading: "different",
};

const numberSame: SetRelations = {
  number: "same",
  shape: "different",
  color: "different",
  shading: "different",
};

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

function claim(
  relations: SetRelations,
  overrides: Partial<SetMovePayload> = {},
): SetMovePayload {
  return {
    mode: "classic",
    kind: "claim",
    board: [
      [0, 0, 0, 0],
      [1, 1, 1, 1],
      [2, 2, 2, 2],
    ],
    boardSize: 12,
    claim: [
      [0, 0, 0, 0],
      [1, 1, 1, 1],
      [2, 2, 2, 2],
    ],
    relations,
    hintsUsed: 0,
    timedFrom: "deal",
    msSinceLastSet: durationPlaceholder(overrides),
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
  };
}

describe("set pattern analyzer", () => {
  it("ranks attribute patterns by average time to find the Set", () => {
    const report = setPatternAnalyzer.analyze({
      sessions: [],
      moves: [
        found("easy-1", 600, claim(allDifferent, { msSinceLastSet: 600, timedFrom: "deal" })),
        found("easy-2", 1000, claim(allDifferent, { msSinceLastSet: 4000, timedFrom: "set" })),
        found("hard", 2400, claim(numberSame, { boardSize: 15, msSinceLastSet: 2400, mode: "junior" })),
        found(
          "miss",
          50,
          claim(
            {
              number: "same",
              shape: "mixed",
              color: "different",
              shading: "different",
            },
            { hintsUsed: 0 },
          ),
          false,
        ),
        found("no-set", 300, noSet(900), true),
        { ...found("other", 10, claim(allDifferent)), gameId: "parity" },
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
    expect(report?.rows?.map((row) => row.detail)).toEqual(["2 sets · board 12", "1 set · board 15"]);
    expect(report?.note).toMatch(/Misses and no-set calls/);
  });

  it("uses durationMs, not the time since the previous Set", () => {
    const report = setPatternAnalyzer.analyze({
      sessions: [],
      moves: [found("one", 800, claim(allDifferent, { msSinceLastSet: 9000, timedFrom: "added" }))],
    });
    expect(report?.metrics?.[0]).toMatchObject({
      label: "Only type",
      hint: "800 ms average · 1 set",
    });
  });

  it("counts hints on the row and reads board length from the card list", () => {
    const board = [
      [0, 0, 0, 0],
      [1, 0, 1, 0],
      [2, 0, 2, 0],
    ] as SetMovePayload["board"];
    const report = setPatternAnalyzer.analyze({
      sessions: [],
      moves: [
        found(
          "hinted",
          1500,
          claim(numberSame, { hintsUsed: 2, board, boardSize: 0, timedFrom: "set", msSinceLastSet: 1500 }),
        ),
        found("plain", 500, claim(numberSame, { boardSize: 12, msSinceLastSet: 500 })),
      ],
    });
    expect(report?.rows?.[0]?.detail).toBe("2 sets · boards 3–12 · 2 hints");
    expect(report?.metrics?.[0]?.hint).toBe("1.0 s average · 2 sets");
  });

  it("renders nothing without a found Set", () => {
    expect(setPatternAnalyzer.analyze({ sessions: [], moves: [] })).toBeNull();
    expect(
      setPatternAnalyzer.analyze({
        sessions: [],
        moves: [found("miss", 100, claim(allDifferent), false)],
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
            claim({
              number: "same",
              shape: "mixed",
              color: "different",
              shading: "different",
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
      moves: [
        found("a", 1000, claim(allDifferent, { msSinceLastSet: 1000 })),
        found("b", 1000, claim(numberSame, { msSinceLastSet: 1000 })),
      ],
    });
    expect(report?.metrics?.[0]).toMatchObject({ label: "Types", hint: "Same average time" });
  });
});
