import { describe, expect, it } from "vitest";
import { defaultSettings } from "../../games/zetamac/logic";
import type { ZetamacMovePayload, ZetamacSettings } from "../../games/zetamac/payload";
import type { Move, Session } from "../../stats";
import { zetamacFactsAnalyzer } from "./zetamac";

function problem(
  id: string,
  durationMs: number,
  payload: ZetamacMovePayload,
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

function fact(
  op: ZetamacMovePayload["op"],
  a: number,
  b: number,
  expected: number,
  answer = expected,
  settings: ZetamacSettings = defaultSettings(),
): ZetamacMovePayload {
  return { op, a, b, answer, expected, settings };
}

function sprint(meta: unknown, id = "sprint"): Session {
  return {
    id,
    gameId: "zetamac",
    startedAt: 1,
    endedAt: 120_000,
    durationMs: 120_000,
    meta: meta as Session["meta"],
  };
}

describe("zetamac facts analyzer", () => {
  it("ranks finished facts and operations, and drops rejected entries", () => {
    const settings = defaultSettings();
    const report = zetamacFactsAnalyzer.analyze({
      sessions: [sprint(settings)],
      moves: [
        problem("fast", 400, fact("add", 3, 4, 7)),
        problem("slow", 2500, fact("mul", 9, 8, 72)),
        problem("mistype", 40, fact("mul", 9, 8, 72, 71), false),
        problem("sub", 800, fact("sub", 12, 5, 7)),
        { ...problem("other", 10, fact("add", 1, 1, 2)), gameId: "parity" },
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
      "Times are correct answers only. Rejected entries are left out. 120s sprints · Addition, Subtraction, Multiplication, Division.",
    );
  });

  it("treats operand order as the same fact for addition and multiplication", () => {
    const report = zetamacFactsAnalyzer.analyze({
      sessions: [],
      moves: [
        problem("a", 400, fact("mul", 8, 7, 56)),
        problem("b", 800, fact("mul", 7, 8, 56)),
      ],
    });
    expect(report?.metrics?.[0]).toMatchObject({
      label: "Fact",
      value: "7 × 8",
      hint: "600 ms average · 2 correct",
    });
  });

  it("keeps subtraction order and notes custom ranges on the payload", () => {
    const narrow: ZetamacSettings = {
      seconds: 60,
      operations: ["sub"],
      ranges: {
        addition: { left: { min: 2, max: 20 }, right: { min: 2, max: 20 } },
        multiplication: defaultSettings().ranges.multiplication,
      },
    };
    const report = zetamacFactsAnalyzer.analyze({
      sessions: [],
      moves: [
        problem("a", 900, fact("sub", 9, 4, 5, 5, narrow)),
        problem("b", 500, fact("sub", 4, 9, -5, -5, narrow)),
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
    expect(report?.note).toContain("60s sprints · Subtraction · custom ranges");
  });

  it("does not treat an unscored or rejected row as a finished fact", () => {
    expect(
      zetamacFactsAnalyzer.analyze({
        sessions: [],
        moves: [problem("ok", 700, fact("div", 56, 8, 7), null)],
      }),
    ).toBeNull();
    expect(
      zetamacFactsAnalyzer.analyze({
        sessions: [],
        moves: [problem("bad", 100, fact("div", 56, 8, 7, 6), false)],
      }),
    ).toBeNull();
  });

  it("renders nothing when no finished fact can be read", () => {
    expect(zetamacFactsAnalyzer.analyze({ sessions: [], moves: [] })).toBeNull();
    expect(
      zetamacFactsAnalyzer.analyze({
        sessions: [sprint({ seconds: 120, operations: ["add"] })],
        moves: [
          problem("nope", 100, {
            op: "add",
            a: Number.NaN,
            b: 2,
            answer: 4,
            expected: 4,
            settings: defaultSettings(),
          }),
        ],
      }),
    ).toBeNull();
  });

  it("says when sprint settings disagree", () => {
    const report = zetamacFactsAnalyzer.analyze({
      sessions: [
        sprint(defaultSettings()),
        sprint({ ...defaultSettings(), seconds: 60, operations: ["mul"] }, "other"),
      ],
      moves: [problem("a", 400, fact("add", 2, 2, 4))],
    });
    expect(report?.note).toContain("Sprint settings differ across sessions.");
  });
});
