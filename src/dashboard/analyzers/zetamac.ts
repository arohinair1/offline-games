import { defaultSettings } from "../../games/zetamac/logic";
import type {
  RangeBound,
  ZetamacOp,
  ZetamacSettings,
} from "../../games/zetamac/payload";
import {
  MIN_SKILL_SAMPLES,
  skillTrend,
  sprintSkillRollup,
  type SkillRollup,
} from "../../games/zetamac/skills";
import { playModeOf, SKILL_CATEGORIES } from "../../games/zetamac/taxonomy";
import type { GameStatsAnalyzer, GameStatsReport, GameStatsRow } from "../../games/types";
import type { Move, Session } from "../../stats";
import { countPhrase, formatDuration, formatPercent } from "../format";

/**
 * Skill-level arithmetic, derived from each logged problem (`op`, `a`, `b`).
 *
 * A problem can match several skills, so one solve counts in each of them.
 * Speed is the mean `durationMs` of correct sprint answers. Error rate counts
 * rejected entries (`correct: false`) as well as solves. Drill rows are left
 * out of those averages and shown on their own earlier → later line.
 *
 * A skill needs `MIN_SKILL_SAMPLES` sprint tries before it is ranked, and that
 * many correct answers before its speed is trusted.
 */

const OP_LABEL: Record<ZetamacOp, string> = {
  add: "Addition",
  sub: "Subtraction",
  mul: "Multiplication",
  div: "Division",
};

export const zetamacFactsAnalyzer: GameStatsAnalyzer = {
  id: "zetamac-facts",
  title: "Skills",
  description:
    "Strongest and weakest skills by speed and errors. Drills stay out of the sprint averages.",
  analyze({ sessions, moves }): GameStatsReport | null {
    const { ranked, hidden } = sprintSkillRollup(moves);
    const trends = trendRows(moves);
    if (ranked.length === 0 && trends.length === 0 && hidden === 0) return null;
    const note = composeNote(sessions, moves, hidden);
    if (ranked.length === 0) {
      return trends.length > 0 ? { rows: trends, note } : { note };
    }
    return {
      metrics: [...speedMetrics(ranked), ...errorMetrics(ranked)],
      rows: [...ranked.map(skillRow), ...trends],
      note,
    };
  },
};

function skillRow(skill: SkillRollup): NonNullable<GameStatsReport["rows"]>[number] {
  return {
    label: skill.label,
    value: skill.meanMs == null ? "—" : formatDuration(skill.meanMs),
    detail: `${formatPercent(skill.errorRate)} errors · ${countPhrase(skill.attempts, "try", "tries")}`,
  };
}

function speedMetrics(ranked: readonly SkillRollup[]): NonNullable<GameStatsReport["metrics"]> {
  const timed = ranked
    .filter((skill) => skill.meanMs != null)
    .sort(
      (a, b) =>
        (a.meanMs ?? 0) - (b.meanMs ?? 0) ||
        b.attempts - a.attempts ||
        a.label.localeCompare(b.label),
    );
  const fastest = timed[0];
  const slowest = timed[timed.length - 1];
  if (!fastest || !slowest) return [];
  if (timed.length === 1) {
    return [{ label: "Skill", value: fastest.label, hint: hint(fastest) }];
  }
  if (fastest.meanMs === slowest.meanMs) {
    return [{ label: "Skills", value: String(timed.length), hint: "Same average time" }];
  }
  return [
    { label: "Fastest skill", value: fastest.label, hint: hint(fastest) },
    { label: "Slowest skill", value: slowest.label, hint: hint(slowest) },
  ];
}

function errorMetrics(ranked: readonly SkillRollup[]): NonNullable<GameStatsReport["metrics"]> {
  const ordered = [...ranked].sort(
    (a, b) => a.errorRate - b.errorRate || b.attempts - a.attempts || a.label.localeCompare(b.label),
  );
  const fewest = ordered[0];
  const most = ordered[ordered.length - 1];
  if (!fewest || !most) return [];
  if (ordered.length === 1 || fewest.errorRate === most.errorRate) {
    return [
      {
        label: ordered.length === 1 ? "Errors" : "Skills",
        value: ordered.length === 1 ? formatPercent(fewest.errorRate) : String(ordered.length),
        hint: ordered.length === 1 ? hint(fewest) : "Same error rate",
      },
    ];
  }
  return [
    { label: "Fewest errors", value: fewest.label, hint: hint(fewest) },
    { label: "Most errors", value: most.label, hint: hint(most) },
  ];
}

function hint(skill: SkillRollup): string {
  const time = skill.meanMs == null ? "not enough solves to time" : `${formatDuration(skill.meanMs)} average`;
  return `${time} · ${formatPercent(skill.errorRate)} errors · ${countPhrase(skill.attempts, "try", "tries")}`;
}

function trendRows(moves: readonly Move[]): GameStatsRow[] {
  const rows: GameStatsRow[] = [];
  for (const skill of SKILL_CATEGORIES) {
    const drills = skillTrend(moves, skill.id, "drill");
    if (drills?.earlierMeanMs != null && drills.recentMeanMs != null) {
      rows.push({
        label: `Drills · ${skill.label}`,
        value: `${formatDuration(drills.earlierMeanMs)} → ${formatDuration(drills.recentMeanMs)}`,
        detail: `${formatPercent(drills.earlierErrorRate)} → ${formatPercent(drills.recentErrorRate)} errors`,
      });
    }
    const sprint = skillTrend(moves, skill.id, "sprint");
    if (
      sprint?.earlierMeanMs != null &&
      sprint.recentMeanMs != null &&
      Math.abs(sprint.recentMeanMs - sprint.earlierMeanMs) >= 100
    ) {
      rows.push({
        label: `Sprints · ${skill.label}`,
        value: `${formatDuration(sprint.earlierMeanMs)} → ${formatDuration(sprint.recentMeanMs)}`,
        detail: "Sprint solves only",
      });
    }
  }
  return rows;
}

function composeNote(sessions: readonly Session[], moves: readonly Move[], hidden: number): string {
  const hiddenText =
    hidden === 0
      ? ""
      : ` ${countPhrase(hidden, "skill")} showed up fewer than ${MIN_SKILL_SAMPLES} times and ${hidden === 1 ? "is" : "are"} not ranked.`;
  const lead = `Sprint problems only, so drills do not change these averages. One problem can count as more than one skill. A skill needs ${MIN_SKILL_SAMPLES} tries before it ranks.${hiddenText}`;
  const settings = settingsNote(sessions, moves);
  return settings ? `${lead} ${settings}.` : lead;
}

function settingsNote(sessions: readonly Session[], moves: readonly Move[]): string | null {
  const notes = new Set<string>();
  for (const session of sessions) {
    if (session.gameId !== "zetamac" || playModeOf(session.meta) === "drill") continue;
    const note = describeSettings(readSettings(session.meta));
    if (note) notes.add(note);
  }
  for (const move of moves) {
    if (move.gameId !== "zetamac" || playModeOf(move.payload) === "drill" || !isRecord(move.payload)) {
      continue;
    }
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

function isOp(value: unknown): value is ZetamacOp {
  return value === "add" || value === "sub" || value === "mul" || value === "div";
}

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
