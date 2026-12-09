import type { RangeBound, ZetamacOp, ZetamacSettings } from "./payload";

export const MIN_SECONDS = 10;
export const MAX_SECONDS = 600;
export const ADD_LO = 0;
export const ADD_HI = 999;
export const MUL_LO = 1;
export const MUL_HI = 999;
export const SLOWEST_SHOWN = 8;
export const SETTINGS_KEY = "aloft.zetamac.settings";

export const DURATION_PRESETS = [30, 60, 120, 300] as const;

const OPS: readonly ZetamacOp[] = ["add", "sub", "mul", "div"];

const SYMBOL: Record<ZetamacOp, string> = {
  add: "+",
  sub: "−",
  mul: "×",
  div: "÷",
};

const SPOKEN: Record<ZetamacOp, string> = {
  add: "plus",
  sub: "minus",
  mul: "times",
  div: "divided by",
};

export interface ZetamacProblem {
  op: ZetamacOp;
  a: number;
  b: number;
  expected: number;
}

export interface SolvedRow {
  problem: ZetamacProblem;
  durationMs: number;
  mistakes: number;
}

export function defaultSettings(): ZetamacSettings {
  return {
    seconds: 120,
    operations: ["add", "sub", "mul", "div"],
    ranges: {
      addition: { left: { min: 2, max: 100 }, right: { min: 2, max: 100 } },
      multiplication: { left: { min: 2, max: 12 }, right: { min: 2, max: 100 } },
    },
  };
}

/** Inclusive integer in `min..max`. `random` returns a number in [0, 1]. */
export function randomInt(random: () => number, min: number, max: number): number {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max < min) return min;
  const span = max - min + 1;
  const roll = random();
  const unit = Number.isFinite(roll) ? Math.min(0.999999999999, Math.max(0, roll)) : 0;
  return min + Math.floor(unit * span);
}

/**
 * Deal one problem.
 *
 * Addition draws each operand from its own range. Multiplication draws each
 * factor from its own range. Subtraction and division are those problems
 * reversed, so the result stays a non-negative whole number: the shown
 * total is the sum or product, and the answer is one of the two hidden parts.
 *
 * Random calls, in order: the operation (skipped when only one is on), the
 * left bound, the right bound, then for subtraction and division which side
 * is the answer.
 */
export function generateProblem(
  settings: ZetamacSettings,
  random: () => number = Math.random,
): ZetamacProblem {
  const ops = settings.operations;
  if (ops.length === 0) throw new Error("No operations enabled");
  const op = ops.length === 1 ? ops[0] : ops[randomInt(random, 0, ops.length - 1)];
  if (op !== "add" && op !== "sub" && op !== "mul" && op !== "div") {
    throw new Error("No operations enabled");
  }
  if (op === "add" || op === "sub") {
    const left = randomInt(random, settings.ranges.addition.left.min, settings.ranges.addition.left.max);
    const right = randomInt(
      random,
      settings.ranges.addition.right.min,
      settings.ranges.addition.right.max,
    );
    if (op === "add") return { op, a: left, b: right, expected: left + right };
    const answerIsRight = randomInt(random, 0, 1) === 0;
    return answerIsRight
      ? { op, a: left + right, b: left, expected: right }
      : { op, a: left + right, b: right, expected: left };
  }
  const left = randomInt(
    random,
    settings.ranges.multiplication.left.min,
    settings.ranges.multiplication.left.max,
  );
  const right = randomInt(
    random,
    settings.ranges.multiplication.right.min,
    settings.ranges.multiplication.right.max,
  );
  if (op === "mul") return { op, a: left, b: right, expected: left * right };
  const answerIsRight = randomInt(random, 0, 1) === 0;
  return answerIsRight
    ? { op, a: left * right, b: left, expected: right }
    : { op, a: left * right, b: right, expected: left };
}

export type EntryKind = "empty" | "prefix" | "correct" | "incorrect";

/** How the current digits relate to the answer. Empty and a proper prefix stay. */
export function classifyEntry(digits: string, expected: number): EntryKind {
  if (digits.length === 0) return "empty";
  if (!/^\d+$/.test(digits)) return "incorrect";
  const target = String(expected);
  if (digits === target) return "correct";
  if (target.startsWith(digits)) return "prefix";
  return "incorrect";
}

export function digitsOnly(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 8);
}

export function operationSymbol(op: ZetamacOp): string {
  return SYMBOL[op];
}

export function formatProblem(problem: Pick<ZetamacProblem, "op" | "a" | "b">): string {
  return `${problem.a} ${SYMBOL[problem.op]} ${problem.b}`;
}

export function speakProblem(problem: Pick<ZetamacProblem, "op" | "a" | "b">): string {
  return `${problem.a} ${SPOKEN[problem.op]} ${problem.b}`;
}

export function formatClock(remainingMs: number): string {
  const total = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "0 ms";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

export function slowestSolved(solved: readonly SolvedRow[], limit = SLOWEST_SHOWN): SolvedRow[] {
  return [...solved].sort((a, b) => b.durationMs - a.durationMs).slice(0, limit);
}

export function movePayload(
  problem: ZetamacProblem,
  answer: number,
  settings: ZetamacSettings,
  tag: { mode?: "sprint" | "drill"; category?: string } = {},
) {
  const mode = tag.mode ?? "sprint";
  return {
    op: problem.op,
    a: problem.a,
    b: problem.b,
    answer,
    expected: problem.expected,
    settings: cloneSettings(settings),
    mode,
    ...(mode === "drill" && tag.category ? { category: tag.category } : {}),
  };
}

export interface SettingsDraft {
  seconds: string;
  add: boolean;
  sub: boolean;
  mul: boolean;
  div: boolean;
  addLeftMin: string;
  addLeftMax: string;
  addRightMin: string;
  addRightMax: string;
  mulLeftMin: string;
  mulLeftMax: string;
  mulRightMin: string;
  mulRightMax: string;
}

export type DraftResult =
  | { ok: true; settings: ZetamacSettings }
  | { ok: false; message: string };

export function draftFromSettings(settings: ZetamacSettings): SettingsDraft {
  return {
    seconds: String(settings.seconds),
    add: settings.operations.includes("add"),
    sub: settings.operations.includes("sub"),
    mul: settings.operations.includes("mul"),
    div: settings.operations.includes("div"),
    addLeftMin: String(settings.ranges.addition.left.min),
    addLeftMax: String(settings.ranges.addition.left.max),
    addRightMin: String(settings.ranges.addition.right.min),
    addRightMax: String(settings.ranges.addition.right.max),
    mulLeftMin: String(settings.ranges.multiplication.left.min),
    mulLeftMax: String(settings.ranges.multiplication.left.max),
    mulRightMin: String(settings.ranges.multiplication.right.min),
    mulRightMax: String(settings.ranges.multiplication.right.max),
  };
}

export function settingsFromDraft(draft: SettingsDraft): DraftResult {
  const seconds = parseBound(draft.seconds, MIN_SECONDS, MAX_SECONDS);
  if (seconds == null) {
    return {
      ok: false,
      message: `Enter a duration from ${MIN_SECONDS} to ${MAX_SECONDS} seconds.`,
    };
  }
  const addition = readPair(
    draft.addLeftMin,
    draft.addLeftMax,
    draft.addRightMin,
    draft.addRightMax,
    ADD_LO,
    ADD_HI,
    "Addition operands are whole numbers from 0 to 999.",
    "An addition minimum is above its maximum.",
  );
  if (!addition.ok) return addition;
  const multiplication = readPair(
    draft.mulLeftMin,
    draft.mulLeftMax,
    draft.mulRightMin,
    draft.mulRightMax,
    MUL_LO,
    MUL_HI,
    "Multiplication factors are whole numbers from 1 to 999.",
    "A multiplication minimum is above its maximum.",
  );
  if (!multiplication.ok) return multiplication;
  const operations = OPS.filter((op) => {
    if (op === "add") return draft.add;
    if (op === "sub") return draft.sub;
    if (op === "mul") return draft.mul;
    return draft.div;
  });
  if (operations.length === 0) {
    return { ok: false, message: "Turn on at least one operation." };
  }
  return {
    ok: true,
    settings: {
      seconds,
      operations,
      ranges: { addition: addition.pair, multiplication: multiplication.pair },
    },
  };
}

export function sanitizeSettings(value: unknown): ZetamacSettings {
  const fallback = defaultSettings();
  if (!isRecord(value)) return fallback;
  const ranges = isRecord(value.ranges) ? value.ranges : {};
  const addition = isRecord(ranges.addition) ? ranges.addition : {};
  const multiplication = isRecord(ranges.multiplication) ? ranges.multiplication : {};
  const operations = sanitizeOps(value.operations);
  return {
    seconds: clampInt(value.seconds, MIN_SECONDS, MAX_SECONDS, fallback.seconds),
    operations,
    ranges: {
      addition: {
        left: sanitizeRange(addition.left, ADD_LO, ADD_HI, fallback.ranges.addition.left),
        right: sanitizeRange(addition.right, ADD_LO, ADD_HI, fallback.ranges.addition.right),
      },
      multiplication: {
        left: sanitizeRange(
          multiplication.left,
          MUL_LO,
          MUL_HI,
          fallback.ranges.multiplication.left,
        ),
        right: sanitizeRange(
          multiplication.right,
          MUL_LO,
          MUL_HI,
          fallback.ranges.multiplication.right,
        ),
      },
    },
  };
}

export function loadSettings(
  storage: Pick<Storage, "getItem"> | null = browserStorage(),
): ZetamacSettings {
  if (!storage) return defaultSettings();
  try {
    const raw = storage.getItem(SETTINGS_KEY);
    if (!raw) return defaultSettings();
    return sanitizeSettings(JSON.parse(raw) as unknown);
  } catch {
    return defaultSettings();
  }
}

export function saveSettings(
  settings: ZetamacSettings,
  storage: Pick<Storage, "setItem"> | null = browserStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(cloneSettings(settings)));
  } catch {
    // Private mode and quota failures still leave the sprint playable.
  }
}

function cloneSettings(settings: ZetamacSettings): ZetamacSettings {
  return {
    seconds: settings.seconds,
    operations: [...settings.operations],
    ranges: {
      addition: {
        left: { ...settings.ranges.addition.left },
        right: { ...settings.ranges.addition.right },
      },
      multiplication: {
        left: { ...settings.ranges.multiplication.left },
        right: { ...settings.ranges.multiplication.right },
      },
    },
  };
}

function readPair(
  leftMinRaw: string,
  leftMaxRaw: string,
  rightMinRaw: string,
  rightMaxRaw: string,
  lo: number,
  hi: number,
  invalid: string,
  reversed: string,
):
  | { ok: true; pair: { left: RangeBound; right: RangeBound } }
  | { ok: false; message: string } {
  const leftMin = parseBound(leftMinRaw, lo, hi);
  const leftMax = parseBound(leftMaxRaw, lo, hi);
  const rightMin = parseBound(rightMinRaw, lo, hi);
  const rightMax = parseBound(rightMaxRaw, lo, hi);
  if (leftMin == null || leftMax == null || rightMin == null || rightMax == null) {
    return { ok: false, message: invalid };
  }
  if (leftMin > leftMax || rightMin > rightMax) return { ok: false, message: reversed };
  return {
    ok: true,
    pair: { left: { min: leftMin, max: leftMax }, right: { min: rightMin, max: rightMax } },
  };
}

function parseBound(raw: string, lo: number, hi: number): number | null {
  const text = raw.trim();
  if (!/^\d+$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isInteger(value) || value < lo || value > hi) return null;
  return value;
}

function sanitizeOps(value: unknown): ZetamacOp[] {
  if (!Array.isArray(value)) return ["add", "sub", "mul", "div"];
  return OPS.filter((op) => value.includes(op));
}

function sanitizeRange(value: unknown, lo: number, hi: number, fallback: RangeBound): RangeBound {
  const record = isRecord(value) ? value : {};
  let min = clampInt(record.min, lo, hi, fallback.min);
  let max = clampInt(record.max, lo, hi, fallback.max);
  if (min > max) [min, max] = [max, min];
  return { min, max };
}

function clampInt(value: unknown, lo: number, hi: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(hi, Math.max(lo, Math.round(value)));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function browserStorage(): Storage | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage;
  } catch {
    return null;
  }
}
