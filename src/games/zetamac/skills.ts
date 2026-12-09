import type { Move } from "../../stats";
import { formatProblem } from "./logic";
import {
  classify,
  drillCategoryOf,
  factKey,
  playModeOf,
  problemFromPayload,
  SKILL_CATEGORIES,
} from "./taxonomy";

/** Rank a skill only after this many sprint tries, so a lucky pair cannot lead. */
export const MIN_SKILL_SAMPLES = 8;

/** Each half of a trend needs this many tries before it is shown. */
export const MIN_TREND_HALF = 4;

const SLOW_EXAMPLES = 3;

export interface SlowExample {
  label: string;
  durationMs: number;
}

export interface SkillRollup {
  id: string;
  label: string;
  /** Scored sprint tries: solves plus mistypes. */
  attempts: number;
  correct: number;
  incorrect: number;
  errorRate: number;
  /**
   * Mean time of correct sprint answers. Null until there are
   * `MIN_SKILL_SAMPLES` solves, so a handful of times cannot rank the skill.
   */
  meanMs: number | null;
  slowest: SlowExample[];
  /**
   * Higher is weaker. Seconds of mean time, plus 5 seconds for a 100% error
   * rate. Null until the speed is trustworthy.
   */
  weakness: number | null;
}

export interface SkillTrend {
  earlierMeanMs: number | null;
  recentMeanMs: number | null;
  earlierErrorRate: number;
  recentErrorRate: number;
}

interface Bucket {
  attempts: number;
  incorrect: number;
  correctMs: number[];
  slow: Map<string, SlowExample>;
}

/**
 * Sprint skills only. Drill rows are skipped so practice cannot move the
 * averages. One problem is added to every skill it matches.
 */
export function sprintSkillRollup(moves: readonly Move[]): { ranked: SkillRollup[]; hidden: number } {
  const buckets = new Map<string, Bucket>();
  for (const move of moves) {
    if (!isScoredZetamac(move) || playModeOf(move.payload) === "drill") continue;
    const problem = problemFromPayload(move.payload);
    if (!problem) continue;
    for (const skill of classify(problem)) {
      const bucket: Bucket = buckets.get(skill.id) ?? {
        attempts: 0,
        incorrect: 0,
        correctMs: [],
        slow: new Map(),
      };
      bucket.attempts += 1;
      if (move.correct === true) {
        bucket.correctMs.push(move.durationMs);
        const key = factKey(problem);
        const previous = bucket.slow.get(key);
        if (!previous || move.durationMs > previous.durationMs) {
          bucket.slow.set(key, { label: formatProblem(problem), durationMs: move.durationMs });
        }
      } else {
        bucket.incorrect += 1;
      }
      buckets.set(skill.id, bucket);
    }
  }

  const ranked: SkillRollup[] = [];
  let hidden = 0;
  for (const skill of SKILL_CATEGORIES) {
    const bucket = buckets.get(skill.id);
    if (!bucket || bucket.attempts === 0) continue;
    if (bucket.attempts < MIN_SKILL_SAMPLES) {
      hidden += 1;
      continue;
    }
    const correct = bucket.correctMs.length;
    const timed = correct >= MIN_SKILL_SAMPLES;
    const meanMs = timed ? average(bucket.correctMs) : null;
    const errorRate = bucket.incorrect / bucket.attempts;
    ranked.push({
      id: skill.id,
      label: skill.label,
      attempts: bucket.attempts,
      correct,
      incorrect: bucket.incorrect,
      errorRate,
      meanMs,
      slowest: [...bucket.slow.values()]
        .sort((a, b) => b.durationMs - a.durationMs || a.label.localeCompare(b.label))
        .slice(0, SLOW_EXAMPLES),
      weakness: meanMs == null ? null : meanMs / 1000 + errorRate * 5,
    });
  }

  ranked.sort((a, b) => compareWeakness(a, b));
  return { ranked, hidden };
}

/** The skill to open from "Drill my weakest". Null until something ranks. */
export function weakestSkillId(moves: readonly Move[]): string | null {
  const { ranked } = sprintSkillRollup(moves);
  return ranked[0]?.id ?? null;
}

/**
 * Earlier half of the tries versus the later half.
 * Sprint trends ignore drill rows. Drill trends use only rows tagged with
 * this skill, so a drill of one skill does not move another skill's line.
 */
export function skillTrend(
  moves: readonly Move[],
  categoryId: string,
  source: "sprint" | "drill",
): SkillTrend | null {
  const scored = moves.filter((move) => matchesTrend(move, categoryId, source));
  scored.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  if (scored.length < MIN_TREND_HALF * 2) return null;
  const mid = Math.floor(scored.length / 2);
  const earlier = scored.slice(0, mid);
  const recent = scored.slice(mid);
  if (earlier.length < MIN_TREND_HALF || recent.length < MIN_TREND_HALF) return null;
  return {
    earlierMeanMs: meanOfCorrect(earlier),
    recentMeanMs: meanOfCorrect(recent),
    earlierErrorRate: errorRateOf(earlier),
    recentErrorRate: errorRateOf(recent),
  };
}

function matchesTrend(move: Move, categoryId: string, source: "sprint" | "drill"): boolean {
  if (!isScoredZetamac(move)) return false;
  if (source === "drill") {
    return playModeOf(move.payload) === "drill" && drillCategoryOf(move.payload) === categoryId;
  }
  if (playModeOf(move.payload) === "drill") return false;
  const problem = problemFromPayload(move.payload);
  if (!problem) return false;
  return classify(problem).some((skill) => skill.id === categoryId);
}

function compareWeakness(a: SkillRollup, b: SkillRollup): number {
  const aTimed = a.weakness != null;
  const bTimed = b.weakness != null;
  if (aTimed !== bTimed) return aTimed ? -1 : 1;
  if (a.weakness != null && b.weakness != null && a.weakness !== b.weakness) {
    return b.weakness - a.weakness;
  }
  if (a.errorRate !== b.errorRate) return b.errorRate - a.errorRate;
  return a.label.localeCompare(b.label);
}

function isScoredZetamac(move: Move): boolean {
  return (
    move.gameId === "zetamac" &&
    (move.correct === true || move.correct === false) &&
    Number.isFinite(move.durationMs) &&
    move.durationMs >= 0
  );
}

function meanOfCorrect(moves: readonly Move[]): number | null {
  const times = moves.filter((move) => move.correct === true).map((move) => move.durationMs);
  return average(times);
}

function errorRateOf(moves: readonly Move[]): number {
  if (moves.length === 0) return 0;
  return moves.filter((move) => move.correct === false).length / moves.length;
}

function average(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
