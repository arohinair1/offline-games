import { describe, expect, it } from "vitest";
import type { Move, Session } from "../../stats";
import { zetamacFactsAnalyzer } from "./zetamac";

function problem(
  id: string,
  durationMs: number,
  payload: unknown,
  correct: boolean | null = true,
): Move {
  return {
    id,
    sessionId: "sprint",
    gameId: "zetamac",
    at: durationMs,
    durationMs,
    correct,
    payload,
  };
}

function sprint(meta: Session["meta"]): Session {
  return {
    id: "sprint",
    gameId: "zetamac",
    startedAt: 1,
    endedAt: 120_000,
    durationMs: 120_000,
    meta,
  };
}

describe("zetamac facts analyzer", () => {
  it("ranks facts and operations by correct answer time", () => {
    const report = zetamacFactsAnalyzer.analyze({
      sessions: [
        sprint({
          seconds: 120,
          operations: ["add", "sub", "mul", "div"],
          ranges: { add: [2, 100] },
        }),
      ],
      moves: [
        problem("fast", 400, { op: "add", a: 3, b: 4, answer: 7, expected: 7 }),
        problem("slow", 2500, { op: "mul", a: 9, b: 8, answer: 72, expected: 72 }),
        problem("mistype", 40, { op: "mul", a: 9, b: 8, answer: 71, expected: 72 }, false),
        problem("sub", 800, { op: "sub", a: 12, b: 5, answer: 7, expected: 7 }),
        problem("junk", 10, { op: "add" }),
        { ...problem("other", 10, { op: "add", a: 1, b: 1 }), gameId: "parity" },
      ],
    });

    expect(report?.metrics?.map((metric) => [metric.label, metric.value])).toEqual([
      ["Fastest fact", "3 + 4"],
      ["Slowest fact", "8 × 9"],
      ["Fastest operation", "Addition"],
      ["Slowest operation", "Multiplication"],
    ]);
    expect(report?.metrics?.[0]?.hint).toBe("400 ms average · 1 correct");
    expect(report?.metrics?.[1]?.hint).toBe("2.5 s average · 1 correct");
    expect(report?.rows?.map((row) => row.label)).toEqual([
      "Addition",
      "Subtraction",
      "Multiplication",
    ]);
    expect(report?.note).toBe(
      "Times are correct answers only. 120s sprints · Addition, Subtraction, Multiplication, Division · custom ranges.",
    );
  });

  it("treats operand order as the same fact for addition and multiplication", () => {
    const report = zetamacFactsAnalyzer.analyze({
      sessions: [],
      moves: [
        problem("a", 400, { operation: "multiplication", operands: [8, 7], answer: 56 }),
        problem("b", 800, { operator: "×", left: 7, right: 8, answer: 56, expected: 56 }),
      ],
    });
    expect(report?.metrics?.[0]).toMatchObject({
      label: "Fact",
      value: "7 × 8",
      hint: "600 ms average · 2 correct",
    });
  });

  it("keeps subtraction order and reads settings from the payload", () => {
    const report = zetamacFactsAnalyzer.analyze({
      sessions: [],
      moves: [
        problem("a", 900, {
          op: "sub",
          a: 9,
          b: 4,
          answer: 5,
          expected: 5,
          settings: { seconds: 60, operations: ["sub"] },
        }),
        problem("b", 500, { op: "sub", a: 4, b: 9, answer: -5, expected: -5 }),
      ],
    });
    expect(report?.rows).toEqual([
      expect.objectContaining({ label: "Subtraction", value: "700 ms" }),
    ]);
    expect(
      report?.metrics
        ?.filter((metric) => metric.label.toLowerCase().includes("fact"))
        .map((metric) => metric.value)
        .sort(),
    ).toEqual(["4 − 9", "9 − 4"]);
    expect(report?.note).toContain("60s sprints · Subtraction");
  });

  it("counts an unscored move only when it does not contradict the expected answer", () => {
    const counted = zetamacFactsAnalyzer.analyze({
      sessions: [],
      moves: [problem("ok", 700, { op: "div", a: 56, b: 8, answer: 7, expected: 7 }, null)],
    });
    expect(counted?.metrics?.[0]?.value).toBe("56 ÷ 8");

    const contradicted = zetamacFactsAnalyzer.analyze({
      sessions: [],
      moves: [problem("bad", 100, { op: "div", a: 56, b: 8, answer: 6, expected: 7 }, null)],
    });
    expect(contradicted).toBeNull();
  });

  it("renders nothing when no problem can be read", () => {
    expect(zetamacFactsAnalyzer.analyze({ sessions: [], moves: [] })).toBeNull();
    expect(
      zetamacFactsAnalyzer.analyze({
        sessions: [sprint({ seconds: 120, operations: ["add"] })],
        moves: [problem("nope", 100, { answer: 4 })],
      }),
    ).toBeNull();
  });

  it("says when sprint settings disagree", () => {
    const report = zetamacFactsAnalyzer.analyze({
      sessions: [
        sprint({ seconds: 120, operations: ["add"] }),
        { ...sprint({ seconds: 60, operations: ["mul"] }), id: "other" },
      ],
      moves: [problem("a", 400, { op: "add", a: 2, b: 2, answer: 4, expected: 4 })],
    });
    expect(report?.note).toContain("Sprint settings differ across sessions.");
  });
});
