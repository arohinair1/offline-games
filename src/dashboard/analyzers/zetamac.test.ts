import { describe, expect, it } from "vitest";
import { defaultSettings } from "../../games/zetamac/logic";
import type { ZetamacMovePayload, ZetamacSettings } from "../../games/zetamac/payload";
import { MIN_SKILL_SAMPLES } from "../../games/zetamac/skills";
import type { Move, Session } from "../../stats";
import { zetamacFactsAnalyzer } from "./zetamac";

function problem(
  id: string,
  durationMs: number,
  payload: ZetamacMovePayload,
  correct: boolean | null = true,
  at = durationMs,
): Move {
  return {
    id,
    sessionId: "sprint",
    gameId: "zetamac",
    at,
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
  extra: { mode?: "sprint" | "drill"; category?: string } = {},
): ZetamacMovePayload {
  return {
    op,
    a,
    b,
    answer,
    expected,
    settings,
    ...(extra.mode ? { mode: extra.mode } : {}),
    ...(extra.category ? { category: extra.category } : {}),
  };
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

function repeat(
  prefix: string,
  count: number,
  durationMs: number,
  payload: ZetamacMovePayload,
  correct = true,
  atStart = 0,
): Move[] {
  return Array.from({ length: count }, (_, index) =>
    problem(`${prefix}-${index}`, durationMs, payload, correct, atStart + index + 1),
  );
}

describe("zetamac facts analyzer", () => {
  it("ranks skills by speed and errors, and counts a problem in each matching skill", () => {
    const fast = fact("add", 20, 4, 24);
    const slow = fact("add", 47, 36, 83);
    const report = zetamacFactsAnalyzer.analyze({
      sessions: [sprint(defaultSettings())],
      moves: [
        ...repeat("fast", MIN_SKILL_SAMPLES, 300, fast),
        ...repeat("slow", MIN_SKILL_SAMPLES, 2200, slow, true, 100),
        problem("miss", 80, fact("add", 47, 36, 83, 80), false, 200),
        { ...problem("other-game", 10, fast, true, 201), gameId: "parity" },
      ],
    });

    expect(report?.metrics?.map((metric) => [metric.label, metric.value])).toEqual([
      ["Fastest skill", "Adding a multiple of 10"],
      ["Slowest skill", "Two-digit addition with carrying"],
      ["Fewest errors", "Adding a multiple of 10"],
      ["Most errors", "Two-digit addition with carrying"],
    ]);
    expect(report?.metrics?.[0]?.hint).toBe("300 ms average · 0% errors · 8 tries");
    expect(report?.metrics?.[1]?.hint).toBe("2.2 s average · 11% errors · 9 tries");
    const carry = report?.rows?.find((row) => row.label === "Two-digit addition with carrying");
    const onto = report?.rows?.find((row) => row.label === "Adding a single digit to a larger number");
    expect(carry).toMatchObject({ value: "2.2 s", detail: "11% errors · 9 tries" });
    expect(onto).toMatchObject({ value: "300 ms", detail: "0% errors · 8 tries" });
    expect(report?.note).toContain("Sprint problems only");
    expect(report?.note).toContain("120s sprints · Addition, Subtraction, Multiplication, Division.");
  });

  it("keeps drill solves out of sprint averages and shows their own trend", () => {
    const slow = fact("mul", 12, 8, 96);
    const moves = [
      ...repeat("sprint", MIN_SKILL_SAMPLES, 2000, slow),
      ...repeat(
        "early",
        4,
        3000,
        fact("mul", 12, 8, 96, 96, defaultSettings(), { mode: "drill", category: "mul-by-12" }),
        true,
        50,
      ),
      ...repeat(
        "late",
        4,
        1500,
        fact("mul", 12, 8, 96, 96, defaultSettings(), { mode: "drill", category: "mul-by-12" }),
        true,
        80,
      ),
    ];
    const report = zetamacFactsAnalyzer.analyze({ sessions: [], moves });
    const skill = report?.rows?.find((row) => row.label === "Multiplying by 12");
    expect(skill?.value).toBe("2.0 s");
    expect(report?.rows?.find((row) => row.label === "Drills · Multiplying by 12")).toMatchObject({
      value: "3.0 s → 1.5 s",
    });
  });

  it("hides skills under the sample threshold and still reads rows with no mode", () => {
    const report = zetamacFactsAnalyzer.analyze({
      sessions: [],
      moves: repeat("few", MIN_SKILL_SAMPLES - 1, 400, fact("div", 63, 9, 7)),
    });
    expect(report?.metrics).toBeUndefined();
    expect(report?.rows).toBeUndefined();
    expect(report?.note).toContain("1 skill showed up fewer than 8 times");
  });

  it("does not treat an unscored row as a try", () => {
    expect(
      zetamacFactsAnalyzer.analyze({
        sessions: [],
        moves: [problem("ok", 700, fact("div", 56, 8, 7), null)],
      }),
    ).toBeNull();
  });

  it("renders nothing when no problem can be read", () => {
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

  it("says when sprint settings disagree and ignores drill session meta", () => {
    const report = zetamacFactsAnalyzer.analyze({
      sessions: [
        sprint(defaultSettings()),
        sprint({ mode: "drill", category: "mul-by-12", goal: "problems", count: 20 }, "drill"),
        sprint({ ...defaultSettings(), seconds: 60, operations: ["mul"] }, "other"),
      ],
      moves: repeat("a", MIN_SKILL_SAMPLES, 400, fact("add", 20, 4, 24)),
    });
    expect(report?.note).toContain("Sprint settings differ across sessions.");
  });

  it("notes custom ranges on a sprint payload", () => {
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
      moves: repeat("a", MIN_SKILL_SAMPLES, 900, fact("sub", 52, 17, 35, 35, narrow)),
    });
    expect(report?.rows?.some((row) => row.label === "Subtraction with borrowing")).toBe(true);
    expect(report?.note).toContain("60s sprints · Subtraction · custom ranges");
  });
});
