import type { Move } from "../../stats";
import { formatDuration } from "./logic";
import {
  drillCategoryOf,
  factKey,
  playModeOf,
  problemFromPayload,
  problemsForCategory,
  skillById,
  type FactProblem,
} from "./taxonomy";

export const DRILL_PROBLEM_GOAL = 20;
export const DRILL_SECOND_GOAL = 60;

/** Neutral time used when a fact has errors but no correct answer yet. */
const PRIOR_MS = 1500;

export interface FactHistory {
  attempts: number;
  incorrect: number;
  correctMsSum: number;
  correctCount: number;
  lastCorrect: boolean | null;
}

export interface DrillScore {
  sessionId: string;
  meanMs: number;
  solved: number;
  errors: number;
}

export interface DrillComparison {
  speed: string;
  errors: string | null;
  tone: "faster" | "slower" | "same" | "first";
}

interface FactGroup {
  key: string;
  problems: FactProblem[];
}

const groupCache = new Map<string, readonly FactGroup[]>();

/**
 * Weight for how soon a fact should return.
 *
 * Unseen facts sit at 1. A fast, clean fact that was just answered correctly
 * drops below that, so new facts still appear. Errors, a slow correct time,
 * and a miss on the latest try pull a fact forward. The latest-try term is
 * the spaced part: a success waits, a miss comes back.
 */
export function factWeight(history: FactHistory | undefined): number {
  if (!history || history.attempts <= 0) return 1;
  const errorRate = history.incorrect / history.attempts;
  const mean = history.correctCount > 0 ? history.correctMsSum / history.correctCount : PRIOR_MS;
  const speed = Math.max(0.35, mean / PRIOR_MS);
  const latest = history.lastCorrect === false ? 2.5 : history.lastCorrect === true ? 0.55 : 1;
  return (1 + errorRate * 4) * speed * latest;
}

export function noteAttempt(
  history: FactHistory | undefined,
  correct: boolean,
  durationMs: number,
): FactHistory {
  const base = history ?? {
    attempts: 0,
    incorrect: 0,
    correctMsSum: 0,
    correctCount: 0,
    lastCorrect: null,
  };
  return {
    attempts: base.attempts + 1,
    incorrect: base.incorrect + (correct ? 0 : 1),
    correctMsSum: base.correctMsSum + (correct ? durationMs : 0),
    correctCount: base.correctCount + (correct ? 1 : 0),
    lastCorrect: correct,
  };
}

/** Sprint and drill rows both count. Only facts in this skill's drill set are kept. */
export function historiesForCategory(
  moves: readonly Move[],
  categoryId: string,
): Map<string, FactHistory> {
  const keys = new Set(problemsForCategory(categoryId).map((problem) => factKey(problem)));
  const map = new Map<string, FactHistory>();
  const ordered = [...moves].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  for (const move of ordered) {
    if (move.gameId !== "zetamac" || (move.correct !== true && move.correct !== false)) continue;
    if (!Number.isFinite(move.durationMs) || move.durationMs < 0) continue;
    const problem = problemFromPayload(move.payload);
    if (!problem) continue;
    const key = factKey(problem);
    if (!keys.has(key)) continue;
    map.set(key, noteAttempt(map.get(key), move.correct === true, move.durationMs));
  }
  return map;
}

/**
 * Pick a problem from the skill. `random` is called twice: once for the fact,
 * once for which order to show when the fact has more than one.
 * `avoidKey` skips the fact just answered when another fact is available.
 */
export function generateDrillProblem(
  categoryId: string,
  history: ReadonlyMap<string, FactHistory>,
  random: () => number = Math.random,
  avoidKey: string | null = null,
): FactProblem {
  const groups = groupsFor(categoryId);
  if (groups.length === 0) throw new Error(`No drill problems for ${categoryId}`);
  const weights = groups.map((group) => {
    if (group.key === avoidKey && groups.length > 1) return 0;
    return factWeight(history.get(group.key));
  });
  const group = groups[pickWeightedIndex(weights, random)] ?? groups[0];
  const roll = random();
  const index =
    group.problems.length <= 1
      ? 0
      : Math.floor(Math.min(0.999999999999, Math.max(0, roll)) * group.problems.length);
  return group.problems[index] ?? group.problems[0];
}

export function pickWeightedIndex(weights: readonly number[], random: () => number): number {
  if (weights.length === 0) return 0;
  let total = 0;
  for (const weight of weights) {
    if (weight > 0) total += weight;
  }
  const roll = Math.min(0.999999999999, Math.max(0, random()));
  if (!(total > 0)) return Math.min(weights.length - 1, Math.floor(roll * weights.length));
  let mark = roll * total;
  for (let index = 0; index < weights.length; index += 1) {
    const weight = weights[index] > 0 ? weights[index] : 0;
    mark -= weight;
    if (mark < 0) return index;
  }
  return weights.length - 1;
}

/** The most recent drill of this skill that solved at least one problem. */
export function previousDrill(moves: readonly Move[], categoryId: string): DrillScore | null {
  const bySession = new Map<string, { solvedMs: number[]; errors: number; lastAt: number }>();
  for (const move of moves) {
    if (move.gameId !== "zetamac" || (move.correct !== true && move.correct !== false)) continue;
    if (playModeOf(move.payload) !== "drill" || drillCategoryOf(move.payload) !== categoryId) continue;
    if (!Number.isFinite(move.durationMs) || move.durationMs < 0) continue;
    const bucket = bySession.get(move.sessionId) ?? { solvedMs: [], errors: 0, lastAt: move.at };
    if (move.correct === true) bucket.solvedMs.push(move.durationMs);
    else bucket.errors += 1;
    bucket.lastAt = Math.max(bucket.lastAt, move.at);
    bySession.set(move.sessionId, bucket);
  }
  const finished = [...bySession.entries()].filter(([, bucket]) => bucket.solvedMs.length > 0);
  if (finished.length === 0) return null;
  finished.sort((a, b) => a[1].lastAt - b[1].lastAt);
  const [sessionId, last] = finished[finished.length - 1];
  return {
    sessionId,
    meanMs: last.solvedMs.reduce((sum, value) => sum + value, 0) / last.solvedMs.length,
    solved: last.solvedMs.length,
    errors: last.errors,
  };
}

export function describeDrillComparison(
  current: { meanMs: number | null; errors: number },
  prior: { meanMs: number | null; errors: number } | null,
): DrillComparison {
  if (current.meanMs == null) {
    return { speed: "No problems solved.", errors: null, tone: "same" };
  }
  if (!prior || prior.meanMs == null) {
    return { speed: "First drill for this skill.", errors: null, tone: "first" };
  }
  const delta = prior.meanMs - current.meanMs;
  const gap = Math.abs(delta);
  let speed: string;
  let tone: DrillComparison["tone"];
  if (gap < 50) {
    speed = "About the same speed as your last drill.";
    tone = "same";
  } else if (delta > 0) {
    speed = `${formatDuration(gap)} faster than your last drill.`;
    tone = "faster";
  } else {
    speed = `${formatDuration(gap)} slower than your last drill.`;
    tone = "slower";
  }
  const errorDelta = prior.errors - current.errors;
  let errors: string;
  if (errorDelta > 0) {
    errors = errorDelta === 1 ? "1 fewer mistype." : `${errorDelta} fewer mistypes.`;
  } else if (errorDelta < 0) {
    const count = -errorDelta;
    errors = count === 1 ? "1 more mistype." : `${count} more mistypes.`;
  } else {
    errors = "Same number of mistypes.";
  }
  return { speed, errors, tone };
}

export function parseDrillQuery(search: string): {
  open: boolean;
  categoryId: string | null;
  weakest: boolean;
} {
  const value = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search).get("drill");
  if (!value) return { open: false, categoryId: null, weakest: false };
  if (value === "weakest") return { open: true, categoryId: null, weakest: true };
  if (skillById(value)) return { open: true, categoryId: value, weakest: false };
  return { open: true, categoryId: null, weakest: false };
}

function groupsFor(categoryId: string): readonly FactGroup[] {
  const cached = groupCache.get(categoryId);
  if (cached) return cached;
  const map = new Map<string, FactProblem[]>();
  for (const problem of problemsForCategory(categoryId)) {
    const key = factKey(problem);
    const list = map.get(key);
    if (list) list.push(problem);
    else map.set(key, [problem]);
  }
  const groups = [...map.entries()].map(([key, problems]) => ({ key, problems }));
  groupCache.set(categoryId, groups);
  return groups;
}
