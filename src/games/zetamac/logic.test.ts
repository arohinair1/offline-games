import { describe, expect, it } from "vitest";
import {
  classifyEntry,
  defaultSettings,
  digitsOnly,
  draftFromSettings,
  formatClock,
  formatDuration,
  generateProblem,
  loadSettings,
  movePayload,
  randomInt,
  sanitizeSettings,
  saveSettings,
  settingsFromDraft,
  slowestSolved,
  type ZetamacProblem,
} from "./logic";
import type { RangeBound, ZetamacOp, ZetamacSettings } from "./payload";

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function inRange(value: number, range: RangeBound): boolean {
  return Number.isInteger(value) && value >= range.min && value <= range.max;
}

function withOps(
  operations: ZetamacOp[],
  ranges?: ZetamacSettings["ranges"],
): ZetamacSettings {
  return {
    ...defaultSettings(),
    operations,
    ranges: ranges ?? defaultSettings().ranges,
  };
}

function expectInsideRanges(problem: ZetamacProblem, settings: ZetamacSettings) {
  expect(settings.operations).toContain(problem.op);
  expect(Number.isInteger(problem.a)).toBe(true);
  expect(Number.isInteger(problem.b)).toBe(true);
  expect(Number.isInteger(problem.expected)).toBe(true);
  if (problem.op === "add") {
    expect(inRange(problem.a, settings.ranges.addition.left)).toBe(true);
    expect(inRange(problem.b, settings.ranges.addition.right)).toBe(true);
    expect(problem.expected).toBe(problem.a + problem.b);
  }
  if (problem.op === "sub") {
    const { left, right } = settings.ranges.addition;
    expect(problem.a).toBe(problem.b + problem.expected);
    expect(problem.expected).toBeGreaterThanOrEqual(0);
    const reversed =
      (inRange(problem.b, left) && inRange(problem.expected, right)) ||
      (inRange(problem.b, right) && inRange(problem.expected, left));
    expect(reversed).toBe(true);
  }
  if (problem.op === "mul") {
    expect(inRange(problem.a, settings.ranges.multiplication.left)).toBe(true);
    expect(inRange(problem.b, settings.ranges.multiplication.right)).toBe(true);
    expect(problem.expected).toBe(problem.a * problem.b);
  }
  if (problem.op === "div") {
    const { left, right } = settings.ranges.multiplication;
    expect(problem.b).not.toBe(0);
    expect(problem.a).toBe(problem.b * problem.expected);
    const reversed =
      (inRange(problem.b, left) && inRange(problem.expected, right)) ||
      (inRange(problem.b, right) && inRange(problem.expected, left));
    expect(reversed).toBe(true);
  }
}

describe("Zetamac problem generation", () => {
  it("uses Zetamac's default ranges", () => {
    expect(defaultSettings()).toEqual({
      seconds: 120,
      operations: ["add", "sub", "mul", "div"],
      ranges: {
        addition: { left: { min: 2, max: 100 }, right: { min: 2, max: 100 } },
        multiplication: { left: { min: 2, max: 12 }, right: { min: 2, max: 100 } },
      },
    });
  });

  it("draws addition operands inside each side's range, including both ends", () => {
    const settings = withOps(["add"]);
    expect(generateProblem(settings, () => 0)).toEqual({ op: "add", a: 2, b: 2, expected: 4 });
    expect(generateProblem(settings, () => 1)).toEqual({
      op: "add",
      a: 100,
      b: 100,
      expected: 200,
    });
    const narrow = withOps(["add"], {
      addition: { left: { min: 3, max: 5 }, right: { min: 10, max: 12 } },
      multiplication: defaultSettings().ranges.multiplication,
    });
    expect(generateProblem(narrow, () => 0)).toEqual({ op: "add", a: 3, b: 10, expected: 13 });
    expect(generateProblem(narrow, () => 1)).toEqual({ op: "add", a: 5, b: 12, expected: 17 });
  });

  it("reverses addition for subtraction so the answer stays in range", () => {
    const settings = withOps(["sub"], {
      addition: { left: { min: 3, max: 5 }, right: { min: 10, max: 12 } },
      multiplication: defaultSettings().ranges.multiplication,
    });
    expect(generateProblem(settings, () => 0)).toEqual({ op: "sub", a: 13, b: 3, expected: 10 });
    expect(generateProblem(settings, () => 1)).toEqual({ op: "sub", a: 17, b: 12, expected: 5 });
  });

  it("draws multiplication factors inside each side's range, including both ends", () => {
    const settings = withOps(["mul"]);
    expect(generateProblem(settings, () => 0)).toEqual({ op: "mul", a: 2, b: 2, expected: 4 });
    expect(generateProblem(settings, () => 1)).toEqual({
      op: "mul",
      a: 12,
      b: 100,
      expected: 1200,
    });
  });

  it("reverses multiplication for division so the quotient is whole", () => {
    const settings = withOps(["div"], {
      addition: defaultSettings().ranges.addition,
      multiplication: { left: { min: 2, max: 4 }, right: { min: 10, max: 15 } },
    });
    expect(generateProblem(settings, () => 0)).toEqual({ op: "div", a: 20, b: 2, expected: 10 });
    expect(generateProblem(settings, () => 1)).toEqual({ op: "div", a: 60, b: 15, expected: 4 });
    expect(60 % 15).toBe(0);
  });

  it("stays inside custom ranges for every operation across many deals", () => {
    const settings = withOps(["add", "sub", "mul", "div"], {
      addition: { left: { min: 4, max: 9 }, right: { min: 30, max: 40 } },
      multiplication: { left: { min: 3, max: 6 }, right: { min: 11, max: 18 } },
    });
    const seen = new Set<ZetamacOp>();
    const random = mulberry32(2026);
    for (let i = 0; i < 400; i += 1) {
      const problem = generateProblem(settings, random);
      expectInsideRanges(problem, settings);
      seen.add(problem.op);
    }
    expect([...seen].sort()).toEqual(["add", "div", "mul", "sub"]);
  });

  it("only deals operations that are turned on", () => {
    const settings = withOps(["mul", "div"]);
    const random = mulberry32(7);
    for (let i = 0; i < 80; i += 1) {
      const problem = generateProblem(settings, random);
      expect(["mul", "div"]).toContain(problem.op);
      expectInsideRanges(problem, settings);
    }
  });

  it("keeps default Zetamac deals inside the published bounds", () => {
    const settings = defaultSettings();
    const random = mulberry32(120);
    for (let i = 0; i < 300; i += 1) {
      expectInsideRanges(generateProblem(settings, random), settings);
    }
  });
});

describe("Zetamac answers", () => {
  it("treats a matching prefix as still typing and anything else as a miss", () => {
    expect(classifyEntry("", 10)).toBe("empty");
    expect(classifyEntry("1", 10)).toBe("prefix");
    expect(classifyEntry("10", 10)).toBe("correct");
    expect(classifyEntry("2", 10)).toBe("incorrect");
    expect(classifyEntry("100", 10)).toBe("incorrect");
    expect(classifyEntry("01", 10)).toBe("incorrect");
    expect(classifyEntry("0", 0)).toBe("correct");
    expect(digitsOnly("a12x")).toBe("12");
    expect(digitsOnly("123456789")).toBe("12345678");
  });

  it("rolls inclusive bounds without stepping past the max", () => {
    expect(randomInt(() => 0, 2, 100)).toBe(2);
    expect(randomInt(() => 1, 2, 100)).toBe(100);
    expect(randomInt(() => 0.999999999, 2, 12)).toBe(12);
    expect(randomInt(() => Number.NaN, 2, 5)).toBe(2);
  });
});

describe("Zetamac settings", () => {
  it("rejects a draft that can't be played and accepts a custom one", () => {
    const draft = draftFromSettings(defaultSettings());
    expect(settingsFromDraft({ ...draft, seconds: "9" }).ok).toBe(false);
    expect(settingsFromDraft({ ...draft, addLeftMin: "50", addLeftMax: "10" }).ok).toBe(false);
    expect(settingsFromDraft({ ...draft, mulLeftMin: "0" }).ok).toBe(false);
    expect(
      settingsFromDraft({ ...draft, add: false, sub: false, mul: false, div: false }).ok,
    ).toBe(false);
    const custom = settingsFromDraft({ ...draft, seconds: "45", addRightMax: "40" });
    expect(custom.ok).toBe(true);
    if (custom.ok) {
      expect(custom.settings.seconds).toBe(45);
      expect(custom.settings.ranges.addition.right.max).toBe(40);
    }
  });

  it("repairs stored settings instead of dealing out of range", () => {
    const repaired = sanitizeSettings({
      seconds: 9000,
      operations: ["div", "nope", "add", "add"],
      ranges: {
        addition: { left: { min: 80, max: 2 }, right: { min: -4, max: 4.2 } },
        multiplication: { left: { min: 0, max: 8 }, right: { min: 3, max: 3 } },
      },
    });
    expect(repaired.seconds).toBe(600);
    expect(repaired.operations).toEqual(["add", "div"]);
    expect(repaired.ranges.addition.left).toEqual({ min: 2, max: 80 });
    expect(repaired.ranges.addition.right).toEqual({ min: 0, max: 4 });
    expect(repaired.ranges.multiplication.left.min).toBe(1);
    expect(sanitizeSettings(null)).toEqual(defaultSettings());
    expect(sanitizeSettings({ operations: [] }).operations).toEqual([]);
  });

  it("round-trips settings through storage", () => {
    const bag = new Map<string, string>();
    const storage = {
      getItem: (key: string) => bag.get(key) ?? null,
      setItem: (key: string, value: string) => {
        bag.set(key, value);
      },
    };
    const custom = {
      ...defaultSettings(),
      seconds: 30,
      operations: ["mul"] as ZetamacOp[],
    };
    saveSettings(custom, storage);
    expect(loadSettings(storage)).toEqual(custom);
    expect(loadSettings({ getItem: () => "{" })).toEqual(defaultSettings());
  });
});

describe("Zetamac logging shape", () => {
  it("copies the sprint settings onto the move payload", () => {
    const settings = defaultSettings();
    const problem: ZetamacProblem = { op: "mul", a: 3, b: 4, expected: 12 };
    const payload = movePayload(problem, 12, settings);
    settings.seconds = 10;
    expect(payload).toEqual({
      op: "mul",
      a: 3,
      b: 4,
      answer: 12,
      expected: 12,
      settings: defaultSettings(),
      mode: "sprint",
    });
    expect(JSON.parse(JSON.stringify(payload))).toEqual(payload);
  });

  it("lists the slowest solves and formats the clock", () => {
    const problem = (op: ZetamacOp, expected: number): ZetamacProblem => ({
      op,
      a: 2,
      b: 2,
      expected,
    });
    const rows = slowestSolved(
      [
        { problem: problem("add", 4), durationMs: 400, mistakes: 0 },
        { problem: problem("mul", 12), durationMs: 1800, mistakes: 1 },
        { problem: problem("sub", 2), durationMs: 900, mistakes: 0 },
      ],
      2,
    );
    expect(rows.map((row) => row.durationMs)).toEqual([1800, 900]);
    expect(formatClock(120000)).toBe("2:00");
    expect(formatClock(119000)).toBe("1:59");
    expect(formatClock(0)).toBe("0:00");
    expect(formatDuration(840)).toBe("840 ms");
    expect(formatDuration(1800)).toBe("1.8 s");
  });
});
