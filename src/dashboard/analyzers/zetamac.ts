import { defaultSettings } from "../../games/zetamac/logic";
import type {
  RangeBound,
  ZetamacMovePayload,
  ZetamacOp,
  ZetamacSettings,
} from "../../games/zetamac/payload";
import type { GameStatsAnalyzer, GameStatsReport } from "../../games/types";
import type { Move, Session } from "../../stats";
import { countPhrase, formatDuration, mean, meansDiffer, rankByMean } from "../format";

/**
 * Fastest and slowest arithmetic facts and operations.
 *
 * `correct: true` is a finished fact: group by `op` + `a` + `b` for facts,
 * and by `op` for operations. Addition and multiplication ignore operand
 * order, so 8 × 9 and 9 × 8 are one fact. `correct: false` is a rejected
 * entry and is left out. `correct: null` is not a Zetamac move.
 *
 * Time is `durationMs`, from the problem appearing to the correct answer.
 * Sprint settings on the session `meta` or `payload.settings` are noted.
 */

const OP_LABEL: Record<ZetamacOp, string> = {
  add: "Addition",
  sub: "Subtraction",
  mul: "Multiplication",
  div: "Division",
};

const OP_SYMBOL: Record<ZetamacOp, string> = {
  add: "+",
  sub: "−",
  mul: "×",
  div: "÷",
};

interface Fact {
  op: ZetamacOp;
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
    const operations = new Map<ZetamacOp, number[]>();
    for (const move of moves) {
      if (move.gameId !== "zetamac" || move.correct !== true) continue;
      if (!Number.isFinite(move.durationMs) || move.durationMs < 0) continue;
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
      metrics: [
        ...extremeMetrics("fact", "facts", rankedFacts),
        ...extremeMetrics("operation", "operations", rankedOps),
      ],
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
  return [
    { label: `Fastest ${singular}`, value: fastest.label, hint: hint(fastest) },
    { label: `Slowest ${singular}`, value: slowest.label, hint: hint(slowest) },
  ];
}

function hint(group: Bucket): string {
  return `${formatDuration(group.mean)} average · ${countPhrase(group.count, "correct", "correct")}`;
}

function composeNote(sessions: readonly Session[], moves: readonly Move[]): string {
  const settings = settingsNote(sessions, moves);
  const lead = "Times are correct answers only. Rejected entries are left out.";
  return settings ? `${lead} ${settings}.` : lead;
}

function readFact(payload: unknown): Fact | null {
  if (!isZetamacPayload(payload)) return null;
  if (payload.answer !== payload.expected) return null;
  const ordered =
    payload.op === "add" || payload.op === "mul"
      ? orderPair(payload.a, payload.b)
      : { a: payload.a, b: payload.b };
  return { op: payload.op, a: ordered.a, b: ordered.b };
}

function isZetamacPayload(value: unknown): value is ZetamacMovePayload {
  if (!isRecord(value)) return false;
  if (!isOp(value.op)) return false;
  return [value.a, value.b, value.answer, value.expected].every(isNumber);
}

function isOp(value: unknown): value is ZetamacOp {
  return value === "add" || value === "sub" || value === "mul" || value === "div";
}

function orderPair(a: number, b: number): { a: number; b: number } {
  return a > b ? { a: b, b: a } : { a, b };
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
    const note = describeSettings(readSettings(session.meta));
    if (note) notes.add(note);
  }
  for (const move of moves) {
    if (move.gameId !== "zetamac" || !isRecord(move.payload)) continue;
    const note = describeSettings(readSettings(move.payload.settings));
    if (note) notes.add(note);
  }
  if (notes.size === 0) return null;
  if (notes.size === 1) return [...notes][0] ?? null;
  return "Sprint settings differ across sessions";
}

function readSettings(value: unknown): ZetamacSettings | null {
  if (!isRecord(value)) return null;
  const seconds = isNumber(value.seconds) && value.seconds > 0 ? value.seconds : null;
  const operations = readOpList(value.operations);
  const ranges = readRanges(value.ranges);
  if (seconds == null || operations.length === 0 || !ranges) return null;
  return { seconds, operations, ranges };
}

function readOpList(value: unknown): ZetamacOp[] {
  if (!Array.isArray(value)) return [];
  const ops: ZetamacOp[] = [];
  for (const item of value) {
    if (isOp(item) && !ops.includes(item)) ops.push(item);
  }
  return ops;
}

function readRanges(value: unknown): ZetamacSettings["ranges"] | null {
  if (!isRecord(value)) return null;
  const addition = readPairOfRanges(value.addition);
  const multiplication = readPairOfRanges(value.multiplication);
  if (!addition || !multiplication) return null;
  return { addition, multiplication };
}

function readPairOfRanges(
  value: unknown,
): { left: RangeBound; right: RangeBound } | null {
  if (!isRecord(value)) return null;
  const left = readBound(value.left);
  const right = readBound(value.right);
  if (!left || !right) return null;
  return { left, right };
}

function readBound(value: unknown): RangeBound | null {
  if (!isRecord(value) || !isNumber(value.min) || !isNumber(value.max)) return null;
  return { min: value.min, max: value.max };
}

function describeSettings(settings: ZetamacSettings | null): string | null {
  if (!settings) return null;
  const parts = [
    `${trimNumber(settings.seconds)}s sprints`,
    settings.operations.map((op) => OP_LABEL[op]).join(", "),
  ];
  if (!sameRanges(settings.ranges, defaultSettings().ranges)) parts.push("custom ranges");
  return parts.join(" · ");
}

function sameRanges(left: ZetamacSettings["ranges"], right: ZetamacSettings["ranges"]): boolean {
  return (
    sameBound(left.addition.left, right.addition.left) &&
    sameBound(left.addition.right, right.addition.right) &&
    sameBound(left.multiplication.left, right.multiplication.left) &&
    sameBound(left.multiplication.right, right.multiplication.right)
  );
}

function sameBound(left: RangeBound, right: RangeBound): boolean {
  return left.min === right.min && left.max === right.max;
}

function trimNumber(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return String(Math.round(value * 10) / 10);
}

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
