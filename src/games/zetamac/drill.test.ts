import { describe, expect, it } from "vitest";
import {
  describeDrillComparison,
  factWeight,
  generateDrillProblem,
  historiesForCategory,
  noteAttempt,
  parseDrillQuery,
  pickWeightedIndex,
  previousDrill,
  type FactHistory,
} from "./drill";
import { MIN_SKILL_SAMPLES, skillTrend, sprintSkillRollup, weakestSkillId } from "./skills";
import { factKey, type FactProblem } from "./taxonomy";
import type { Move } from "../../stats";
import { defaultSettings } from "./logic";

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function history(partial: Partial<FactHistory> & Pick<FactHistory, "attempts" | "incorrect">): FactHistory {
  return {
    attempts: partial.attempts,
    incorrect: partial.incorrect,
    correctMsSum: partial.correctMsSum ?? 0,
    correctCount: partial.correctCount ?? 0,
    lastCorrect: partial.lastCorrect ?? null,
  };
}

function move(
  id: string,
  durationMs: number,
  problem: FactProblem,
  correct: boolean,
  extra: { mode?: "sprint" | "drill"; category?: string; at?: number; sessionId?: string } = {},
): Move {
  return {
    id,
    sessionId: extra.sessionId ?? "sprint",
    gameId: "zetamac",
    at: extra.at ?? durationMs,
    durationMs,
    correct,
    payload: {
      ...problem,
      answer: correct ? problem.expected : 0,
      settings: defaultSettings(),
      ...(extra.mode ? { mode: extra.mode } : {}),
      ...(extra.category ? { category: extra.category } : {}),
    },
  };
}

describe("drill weighting", () => {
  it("pulls slow and missed facts ahead of unseen ones, and mastered facts behind", () => {
    const unseen = factWeight(undefined);
    const mastered = factWeight(
      history({
        attempts: 6,
        incorrect: 0,
        correctCount: 6,
        correctMsSum: 500 * 6,
        lastCorrect: true,
      }),
    );
    const weak = factWeight(
      history({
        attempts: 4,
        incorrect: 2,
        correctCount: 2,
        correctMsSum: 3000 * 2,
        lastCorrect: false,
      }),
    );
    const allWrong = factWeight(
      history({ attempts: 3, incorrect: 3, correctCount: 0, lastCorrect: false }),
    );
    expect(unseen).toBe(1);
    expect(mastered).toBeCloseTo(0.1925);
    expect(weak).toBeCloseTo(15);
    expect(allWrong).toBeCloseTo(12.5);
    expect(weak).toBeGreaterThan(unseen);
    expect(unseen).toBeGreaterThan(mastered);
    expect(allWrong).toBeGreaterThan(unseen);
  });

  it("samples facts in proportion to their weights", () => {
    expect(pickWeightedIndex([1, 3], () => 0)).toBe(0);
    expect(pickWeightedIndex([1, 3], () => 0.24)).toBe(0);
    expect(pickWeightedIndex([1, 3], () => 0.25)).toBe(1);
    expect(pickWeightedIndex([1, 3], () => 0.99)).toBe(1);
    expect(pickWeightedIndex([0, 0, 4], () => 0.1)).toBe(2);
  });

  it("deals weak facts inside the skill more often than mastered ones", () => {
    const weakProblem: FactProblem = { op: "mul", a: 7, b: 9, expected: 63 };
    const weakKey = factKey(weakProblem);
    const historyMap = new Map<string, FactHistory>();
    for (const problem of [
      { op: "mul" as const, a: 7, b: 2, expected: 14 },
      { op: "mul" as const, a: 7, b: 3, expected: 21 },
      { op: "mul" as const, a: 7, b: 4, expected: 28 },
      { op: "mul" as const, a: 7, b: 5, expected: 35 },
      { op: "mul" as const, a: 7, b: 6, expected: 42 },
      { op: "mul" as const, a: 7, b: 8, expected: 56 },
      { op: "mul" as const, a: 7, b: 10, expected: 70 },
      { op: "mul" as const, a: 7, b: 11, expected: 77 },
      { op: "mul" as const, a: 7, b: 12, expected: 84 },
    ]) {
      historyMap.set(
        factKey(problem),
        history({
          attempts: 6,
          incorrect: 0,
          correctCount: 6,
          correctMsSum: 500 * 6,
          lastCorrect: true,
        }),
      );
    }
    historyMap.set(
      weakKey,
      history({
        attempts: 4,
        incorrect: 2,
        correctCount: 2,
        correctMsSum: 3000 * 2,
        lastCorrect: false,
      }),
    );

    const random = mulberry32(7);
    let weakPicks = 0;
    const draws = 400;
    for (let i = 0; i < draws; i += 1) {
      const dealt = generateDrillProblem("mul-by-7", historyMap, random);
      expect(dealt.a === 7 || dealt.b === 7).toBe(true);
      expect(dealt.expected).toBe(dealt.a * dealt.b);
      if (factKey(dealt) === weakKey) weakPicks += 1;
    }
    expect(weakPicks).toBeGreaterThan(draws * 0.5);

    const avoided = generateDrillProblem("mul-by-7", historyMap, () => 0.99, weakKey);
    expect(factKey(avoided)).not.toBe(weakKey);
  });

  it("builds history from sprint and drill rows, ignoring other skills", () => {
    const slow: FactProblem = { op: "mul", a: 12, b: 8, expected: 96 };
    const other: FactProblem = { op: "add", a: 2, b: 2, expected: 4 };
    const map = historiesForCategory(
      [
        move("a", 400, slow, true, { at: 1 }),
        move("b", 200, slow, false, { at: 2, mode: "drill", category: "mul-by-12" }),
        move("c", 5000, other, false, { at: 3 }),
      ],
      "mul-by-12",
    );
    const fact = map.get(factKey(slow));
    expect(fact).toMatchObject({ attempts: 2, incorrect: 1, lastCorrect: false });
    expect(map.has(factKey(other))).toBe(false);
    expect(noteAttempt(fact, true, 800).lastCorrect).toBe(true);
  });

  it("reads the drill query and compares a drill with the previous one", () => {
    expect(parseDrillQuery("")).toEqual({ open: false, categoryId: null, weakest: false });
    expect(parseDrillQuery("?drill=weakest")).toEqual({
      open: true,
      categoryId: null,
      weakest: true,
    });
    expect(parseDrillQuery("?drill=div-by-9").categoryId).toBe("div-by-9");
    expect(parseDrillQuery("?drill=nope")).toEqual({
      open: true,
      categoryId: null,
      weakest: false,
    });

    const prior: FactProblem = { op: "div", a: 63, b: 9, expected: 7 };
    const earlier = previousDrill(
      [
        move("old", 2400, prior, true, {
          mode: "drill",
          category: "div-by-9",
          sessionId: "old",
          at: 1,
        }),
        move("miss", 100, prior, false, {
          mode: "drill",
          category: "div-by-9",
          sessionId: "old",
          at: 2,
        }),
        move("new", 900, prior, true, {
          mode: "drill",
          category: "div-by-9",
          sessionId: "new",
          at: 3,
        }),
      ],
      "div-by-9",
    );
    expect(earlier).toMatchObject({ sessionId: "new", meanMs: 900, errors: 0, solved: 1 });
    expect(describeDrillComparison({ meanMs: 1800, errors: 1 }, { meanMs: 2400, errors: 3 })).toEqual({
      speed: "600 ms faster than your last drill.",
      errors: "2 fewer mistypes.",
      tone: "faster",
    });
    expect(describeDrillComparison({ meanMs: 1800, errors: 0 }, null).tone).toBe("first");
  });
});

describe("sprint skill rollup", () => {
  it("ranks skills from sprint rows and leaves drill rows out", () => {
    const fast: FactProblem = { op: "add", a: 20, b: 4, expected: 24 };
    const slow: FactProblem = { op: "add", a: 47, b: 36, expected: 83 };
    const noisy: FactProblem = { op: "add", a: 5, b: 5, expected: 10 };
    const moves: Move[] = [];
    for (let i = 0; i < MIN_SKILL_SAMPLES; i += 1) {
      moves.push(move(`fast-${i}`, 300, fast, true, { at: i + 1 }));
      moves.push(move(`slow-${i}`, 2200, slow, true, { at: 100 + i }));
    }
    moves.push(move("miss-1", 100, slow, false, { at: 200 }));
    moves.push(move("miss-2", 100, slow, false, { at: 201 }));
    for (let i = 0; i < 3; i += 1) {
      moves.push(move(`noise-${i}`, 100, noisy, true, { at: 300 + i }));
    }
    for (let i = 0; i < MIN_SKILL_SAMPLES; i += 1) {
      moves.push(
        move(`drill-${i}`, 9000, slow, true, {
          at: 400 + i,
          mode: "drill",
          category: "add-two-digit-carry",
          sessionId: "drill",
        }),
      );
    }

    const { ranked, hidden } = sprintSkillRollup(moves);
    expect(hidden).toBe(1);
    const carry = ranked.find((skill) => skill.id === "add-two-digit-carry");
    const tens = ranked.find((skill) => skill.id === "add-multiple-of-10");
    expect(carry).toMatchObject({ attempts: 10, correct: 8, errorRate: 0.2, meanMs: 2200 });
    expect(tens).toMatchObject({ attempts: 8, correct: 8, errorRate: 0, meanMs: 300 });
    expect(ranked.map((skill) => skill.id)).not.toContain("add-single");
    expect(weakestSkillId(moves)).toBe("add-two-digit-carry");
    expect(carry?.slowest[0]?.label).toBe("47 + 36");
  });

  it("splits drill improvement from the sprint trend", () => {
    const problem: FactProblem = { op: "mul", a: 12, b: 8, expected: 96 };
    const moves: Move[] = [];
    for (let i = 0; i < 4; i += 1) {
      moves.push(
        move(`d-early-${i}`, 3000, problem, true, {
          at: i + 1,
          mode: "drill",
          category: "mul-by-12",
          sessionId: "d1",
        }),
      );
    }
    for (let i = 0; i < 4; i += 1) {
      moves.push(
        move(`d-late-${i}`, 1500, problem, true, {
          at: 10 + i,
          mode: "drill",
          category: "mul-by-12",
          sessionId: "d2",
        }),
      );
    }
    for (let i = 0; i < 8; i += 1) {
      moves.push(move(`s-${i}`, 2000, problem, true, { at: 20 + i }));
    }
    const drills = skillTrend(moves, "mul-by-12", "drill");
    const sprint = skillTrend(moves, "mul-by-12", "sprint");
    expect(drills).toMatchObject({ earlierMeanMs: 3000, recentMeanMs: 1500 });
    expect(sprint).toMatchObject({ earlierMeanMs: 2000, recentMeanMs: 2000 });
    expect(sprintSkillRollup(moves).ranked.find((skill) => skill.id === "mul-by-12")?.meanMs).toBe(
      2000,
    );
  });
});
