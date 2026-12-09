import type { GameStatsAnalyzer, GameStatsReport } from "../../games/types";
import type { Move, Session } from "../../stats";
import { countPhrase, formatDuration, mean, meansDiffer, rankByMean } from "../format";

/**
 * Fastest and slowest arithmetic facts and operations.
 *
 * Zetamac does not have to be installed. A problem counts when the move is a
 * correct answer (`correct: true`, or unscored but not contradicted by
 * `expected`) and the payload names the operation and two operands. Time is
 * `durationMs`. Wrong keystrokes (`correct: false`) are left out.
 *
 * Accepted payloads:
 * - `{ op, a, b, answer, expected }` with `op` of add, sub, mul, or div
 * - `operation` or `operator` instead of `op` (`+`, `×`, `addition`, …)
 * - `operands: [a, b]`, or `left`/`right`
 * Settings are read from session `meta` (`seconds`, `operations`, `ranges`)
 * or from `payload.settings`. They are noted, not used to split facts.
 * Addition and multiplication treat operand order as the same fact.
 */

type Op = "add" | "sub" | "mul" | "div";

const OP_LABEL: Record<Op, string> = {
  add: "Addition",
  sub: "Subtraction",
  mul: "Multiplication",
  div: "Division",
};

const OP_SYMBOL: Record<Op, string> = {
  add: "+",
  sub: "−",
  mul: "×",
  div: "÷",
};

const OP_ALIASES: Record<string, Op> = {
  add: "add",
  addition: "add",
  plus: "add",
  "+": "add",
  sub: "sub",
  subtraction: "sub",
  subtract: "sub",
  minus: "sub",
  "-": "sub",
  mul: "mul",
  multiplication: "mul",
  multiply: "mul",
  times: "mul",
  "*": "mul",
  x: "mul",
  "×": "mul",
  div: "div",
  division: "div",
  divide: "div",
  "/": "div",
  "÷": "div",
};

interface Fact {
  op: Op;
  a: number;
  b: number;
}

interface Bucket {
  label: string;
  mean: number;
  count: number;
}

export const zetamacFactsAnalyzer: GameStatsAnalyzer = {
  id: "zetamac-facts",
  title: "Facts",
  description: "Fastest and slowest problems and operations, by time to a correct answer.",
  analyze({ sessions, moves }): GameStatsReport | null {
    const facts = new Map<string, { fact: Fact; durations: number[] }>();
    const operations = new Map<Op, number[]>();
    for (const move of moves) {
      if (move.gameId !== "zetamac" || !countsForSpeed(move)) continue;
      if (!Number.isFinite(move.durationMs) || move.durationMs < 0) continue;
      if (!isRecord(move.payload)) continue;
      const fact = readFact(move.payload);
      if (!fact) continue;
      const key = `${fact.op}|${fact.a}|${fact.b}`;
      const bucket = facts.get(key) ?? { fact, durations: [] };
      bucket.durations.push(move.durationMs);
      facts.set(key, bucket);
      const opDurations = operations.get(fact.op) ?? [];
      opDurations.push(move.durationMs);
      operations.set(fact.op, opDurations);
    }
    if (facts.size === 0) return null;

    const rankedFacts = rankByMean([...facts.values()].map(toBucket));
    const rankedOps = rankByMean(
      [...operations.entries()].map(([op, durations]) => ({
        label: OP_LABEL[op],
        mean: mean(durations) ?? 0,
        count: durations.length,
      })),
    );
    return {
      metrics: [...extremeMetrics("fact", "facts", rankedFacts), ...extremeMetrics("operation", "operations", rankedOps)],
      rows: rankedOps.map((group) => ({
        label: group.label,
        value: formatDuration(group.mean),
        detail: countPhrase(group.count, "correct", "correct"),
      })),
      note: composeNote(sessions, moves),
    };
  },
};

function toBucket(entry: { fact: Fact; durations: number[] }): Bucket {
  return {
    label: factLabel(entry.fact),
    mean: mean(entry.durations) ?? 0,
    count: entry.durations.length,
  };
}

function extremeMetrics(
  singular: string,
  plural: string,
  ranked: readonly Bucket[],
): NonNullable<GameStatsReport["metrics"]> {
  const fastest = ranked[0];
  const slowest = ranked[ranked.length - 1];
  if (!fastest || !slowest) return [];
  if (ranked.length === 1) {
    const title = singular.charAt(0).toUpperCase() + singular.slice(1);
    return [{ label: title, value: fastest.label, hint: hint(fastest) }];
  }
  if (!meansDiffer(ranked)) {
    const title = plural.charAt(0).toUpperCase() + plural.slice(1);
    return [{ label: title, value: String(ranked.length), hint: "Same average time" }];
  }
  const fastTitle = `Fastest ${singular}`;
  const slowTitle = `Slowest ${singular}`;
  return [
    { label: fastTitle, value: fastest.label, hint: hint(fastest) },
    { label: slowTitle, value: slowest.label, hint: hint(slowest) },
  ];
}

function hint(group: Bucket): string {
  return `${formatDuration(group.mean)} average · ${countPhrase(group.count, "correct", "correct")}`;
}

function composeNote(sessions: readonly Session[], moves: readonly Move[]): string {
  const settings = settingsNote(sessions, moves);
  const lead = "Times are correct answers only.";
  return settings ? `${lead} ${settings}.` : lead;
}

function countsForSpeed(move: Move): boolean {
  if (move.correct === true) return true;
  if (move.correct === false) return false;
  if (!isRecord(move.payload)) return true;
  const answer = readNumber(move.payload.answer ?? move.payload.given);
  const expected = readNumber(move.payload.expected);
  if (answer == null || expected == null) return true;
  return answer === expected;
}

function readFact(payload: Record<string, unknown>): Fact | null {
  const op = readOp(payload.op ?? payload.operation ?? payload.operator);
  const pair = readOperands(payload);
  if (!op || !pair) return null;
  const ordered = op === "add" || op === "mul" ? orderPair(pair.a, pair.b) : pair;
  return { op, a: ordered.a, b: ordered.b };
}

function readOperands(payload: Record<string, unknown>): { a: number; b: number } | null {
  const direct =
    readPair(payload.a, payload.b) ??
    readPair(payload.left, payload.right) ??
    readPair(payload.x, payload.y);
  if (direct) return direct;
  const operands = payload.operands;
  if (Array.isArray(operands)) return readPair(operands[0], operands[1]);
  if (isRecord(operands)) {
    return readPair(operands.a, operands.b) ?? readPair(operands.left, operands.right);
  }
  return null;
}

function readPair(left: unknown, right: unknown): { a: number; b: number } | null {
  const a = readNumber(left);
  const b = readNumber(right);
  if (a == null || b == null) return null;
  return { a, b };
}

function orderPair(a: number, b: number): { a: number; b: number } {
  return a > b ? { a: b, b: a } : { a, b };
}

function readOp(value: unknown): Op | null {
  if (typeof value !== "string") return null;
  return OP_ALIASES[value.trim().toLowerCase()] ?? null;
}

function factLabel(fact: Fact): string {
  return `${formatOperand(fact.a)} ${OP_SYMBOL[fact.op]} ${formatOperand(fact.b)}`;
}

function formatOperand(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return String(Math.round(value * 1000) / 1000);
}

function settingsNote(sessions: readonly Session[], moves: readonly Move[]): string | null {
  const notes = new Set<string>();
  for (const session of sessions) {
    if (session.gameId !== "zetamac") continue;
    const note = readSettings(session.meta);
    if (note) notes.add(note);
  }
  for (const move of moves) {
    if (move.gameId !== "zetamac" || !isRecord(move.payload)) continue;
    const note = readSettings(move.payload.settings);
    if (note) notes.add(note);
  }
  if (notes.size === 0) return null;
  if (notes.size === 1) return [...notes][0] ?? null;
  return "Sprint settings differ across sessions";
}

function readSettings(value: unknown): string | null {
  const direct = describeSettings(value);
  if (direct) return direct;
  if (isRecord(value)) return describeSettings(value.settings);
  return null;
}

function describeSettings(value: unknown): string | null {
  if (!isRecord(value)) return null;
  const seconds = positiveNumber(value.seconds ?? value.duration ?? value.timeLimit);
  const ops = readOpList(value.operations ?? value.ops);
  const customRanges = isRecord(value.ranges) && Object.keys(value.ranges).length > 0;
  if (seconds == null && ops.length === 0 && !customRanges) return null;
  const parts: string[] = [];
  if (seconds != null) parts.push(`${trimNumber(seconds)}s sprints`);
  if (ops.length > 0) parts.push(ops.map((op) => OP_LABEL[op]).join(", "));
  if (customRanges) parts.push("custom ranges");
  return parts.join(" · ");
}

function readOpList(value: unknown): Op[] {
  if (!Array.isArray(value)) return [];
  const ops: Op[] = [];
  for (const item of value) {
    const op = typeof item === "string" ? readOp(item) : null;
    if (op && !ops.includes(op)) ops.push(op);
  }
  return ops;
}

function positiveNumber(value: unknown): number | null {
  const parsed = readNumber(value);
  if (parsed == null || parsed <= 0) return null;
  return parsed;
}

function readNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function trimNumber(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return String(Math.round(value * 10) / 10);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
