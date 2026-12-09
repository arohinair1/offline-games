import { describe, expect, it } from "vitest";
import {
  classifyIds,
  columnsBorrow,
  columnsCarry,
  factKey,
  problemFromPayload,
  problemsForCategory,
  SKILL_CATEGORIES,
  type FactProblem,
} from "./taxonomy";

function problem(op: FactProblem["op"], a: number, b: number, expected?: number): FactProblem {
  const value =
    expected ??
    (op === "add" ? a + b : op === "sub" ? a - b : op === "mul" ? a * b : a / b);
  return { op, a, b, expected: value };
}

describe("skill taxonomy", () => {
  it("puts one problem in every skill it matches", () => {
    expect(classifyIds(problem("mul", 7, 12))).toEqual(
      expect.arrayContaining(["mul-by-7", "mul-by-12", "mul-single-two-digit"]),
    );
    expect(classifyIds(problem("mul", 12, 7))).toEqual(classifyIds(problem("mul", 7, 12)));
    expect(classifyIds(problem("add", 48, 39))).toEqual(
      expect.arrayContaining(["add-two-digit-carry", "add-ending-8-9"]),
    );
    expect(classifyIds(problem("add", 23, 15))).toContain("add-two-digit-no-carry");
    expect(classifyIds(problem("add", 23, 15))).not.toContain("add-two-digit-carry");
    expect(classifyIds(problem("sub", 52, 17))).toContain("sub-borrow");
    expect(classifyIds(problem("div", 63, 9))).toEqual(["div-by-9"]);
    expect(classifyIds(problem("add", 28, 15))).toEqual(
      expect.arrayContaining(["add-two-digit-carry", "add-ending-8-9"]),
    );
    expect(classifyIds(problem("sub", 30, 8)).sort()).toEqual(
      [
        "sub-borrow",
        "sub-ending-8-9",
        "sub-from-multiple-of-10",
        "sub-single-digit",
      ].sort(),
    );
  });

  it("keeps addition and multiplication facts in one order", () => {
    expect(factKey(problem("mul", 8, 9))).toBe(factKey(problem("mul", 9, 8)));
    expect(factKey(problem("add", 48, 39))).toBe(factKey(problem("add", 39, 48)));
    expect(factKey(problem("sub", 30, 8))).not.toBe(factKey(problem("sub", 8, 30)));
  });

  it("classifies the shown problem, not the typed answer", () => {
    const fromLog = problemFromPayload({
      op: "mul",
      a: 7,
      b: 12,
      answer: 80,
      expected: 84,
    });
    expect(fromLog && classifyIds(fromLog)).toEqual(
      expect.arrayContaining(["mul-by-7", "mul-by-12"]),
    );
    const withoutExpected = problemFromPayload({ op: "div", a: 63, b: 9, answer: 7 });
    expect(withoutExpected).toEqual({ op: "div", a: 63, b: 9, expected: 7 });
    expect(problemFromPayload({ op: "div", a: 10, b: 0, answer: 0 })).toBeNull();
    expect(problemFromPayload({ op: "add", a: 1.5, b: 2, answer: 3.5 })).toBeNull();
  });

  it("builds a drill set that stays inside each skill", () => {
    expect(SKILL_CATEGORIES.length).toBeGreaterThan(20);
    for (const skill of SKILL_CATEGORIES) {
      const pool = problemsForCategory(skill.id);
      const keys = new Set(pool.map((item) => factKey(item)));
      expect(pool.length, skill.id).toBeGreaterThanOrEqual(8);
      expect(keys.size, skill.id).toBeGreaterThanOrEqual(8);
      for (const item of pool) {
        expect(classifyIds(item), `${skill.id} ${item.a} ${item.op} ${item.b}`).toContain(skill.id);
        if (item.op === "add") expect(item.expected).toBe(item.a + item.b);
        if (item.op === "sub") expect(item.expected).toBe(item.a - item.b);
        if (item.op === "mul") expect(item.expected).toBe(item.a * item.b);
        if (item.op === "div") expect(item.a).toBe(item.b * item.expected);
      }
    }
  });

  it("detects carrying and borrowing by column", () => {
    expect(columnsCarry(48, 39)).toBe(true);
    expect(columnsCarry(50, 50)).toBe(true);
    expect(columnsCarry(23, 15)).toBe(false);
    expect(columnsBorrow(52, 17)).toBe(true);
    expect(columnsBorrow(200, 1)).toBe(true);
    expect(columnsBorrow(59, 23)).toBe(false);
    expect(columnsBorrow(8, 30)).toBe(false);
  });
});
