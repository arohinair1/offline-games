import type { GameStatsAnalyzer, GameStatsReport } from "../../games/types";
import { buildTypeCatalog, formatFindTime, type TypeSummary } from "../../games/set/typeStats";

/**
 * Easiest and hardest Set types, in ordinary language.
 *
 * A found set is a correct claim whose four traits are each all the same or
 * all different. Time is the move's `durationMs` (how long that board was up).
 * Practice drills use the same payload with `play: "practice"` and stay out of
 * the ranking, so a drill cannot make a type look easy or hard.
 *
 * A type is ranked only after 3 classic or junior finds.
 */
export const setPatternAnalyzer: GameStatsAnalyzer = {
  id: "set-patterns",
  title: "Set types",
  description:
    "Which kinds of sets are fastest and slowest. A kind needs at least 3 finds before it is ranked. Practice drills stay separate.",
  analyze({ sessions, moves }): GameStatsReport | null {
    const catalog = buildTypeCatalog({ sessions, moves });
    if (catalog.classicFinds === 0 && catalog.practiceFinds === 0) return null;
    return {
      metrics: metricsFor(catalog.ranked),
      rows: catalog.ranked.map((type) => ({
        label: type.label,
        value: formatFindTime(type.classicMean ?? 0),
        detail: rowDetail(type),
      })),
      note: catalog.insight,
    };
  },
};

function metricsFor(ranked: readonly TypeSummary[]): GameStatsReport["metrics"] {
  const easiest = ranked[0];
  const hardest = ranked[ranked.length - 1];
  if (easiest == null || hardest == null) {
    return [{ label: "Ranked", value: "None yet", hint: "A type needs 3 finds" }];
  }
  if (ranked.length === 1) {
    return [{ label: "Only type", value: easiest.label, hint: hint(easiest) }];
  }
  if (easiest.classicMean === hardest.classicMean) {
    return [{ label: "Types", value: String(ranked.length), hint: "Same average time" }];
  }
  return [
    { label: "Easiest", value: easiest.label, hint: hint(easiest) },
    { label: "Hardest", value: hardest.label, hint: hint(hardest) },
  ];
}

function hint(type: TypeSummary): string {
  const noun = type.classicCount === 1 ? "set" : "sets";
  return `${formatFindTime(type.classicMean ?? 0)} average · ${type.classicCount} ${noun}`;
}

function rowDetail(type: TypeSummary): string {
  const noun = type.classicCount === 1 ? "set" : "sets";
  const count = `${type.classicCount} ${noun}`;
  if (type.hints <= 0) return count;
  const hints = type.hints === 1 ? "hint" : "hints";
  return `${count} · ${type.hints} ${hints}`;
}
