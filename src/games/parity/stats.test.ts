import { describe, expect, it } from "vitest";
import type { Move } from "../../stats";
import { parityCalls } from "./stats";

function call(
  id: string,
  n: number,
  choice: "even" | "odd",
  correct: boolean,
  durationMs: number,
): Move {
  return {
    id,
    sessionId: "s",
    gameId: "parity",
    at: durationMs,
    durationMs,
    correct,
    payload: { n, choice },
  };
}

describe("parity calls analyzer", () => {
  it("splits even and odd calls", () => {
    const report = parityCalls.analyze({
      sessions: [],
      moves: [
        call("e1", 2, "even", true, 100),
        call("e2", 4, "even", true, 300),
        call("o1", 1, "odd", false, 200),
        call("o2", 3, "odd", true, 400),
        call("bad", 5, "odd", true, Number.NaN),
        { ...call("other", 8, "even", true, 10), gameId: "set", payload: { n: 8 } },
      ],
    });
    expect(report?.metrics).toEqual([
      { label: "Correct", value: "3 of 4" },
      { label: "Average", value: "250 ms" },
    ]);
    expect(report?.rows).toEqual([
      { label: "Even", value: "200 ms", detail: "2 of 2" },
      { label: "Odd", value: "300 ms", detail: "1 of 2" },
    ]);
  });

  it("renders nothing without a parity call", () => {
    expect(parityCalls.analyze({ sessions: [], moves: [] })).toBeNull();
    expect(
      parityCalls.analyze({
        sessions: [],
        moves: [call("bad", 2, "even", true, 10)].map((move) => ({ ...move, payload: { n: 2 } })),
      }),
    ).toBeNull();
  });
});
