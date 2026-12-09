import type { ComponentType, LazyExoticComponent } from "react";
import { getGame } from "../games/registry";
import type {
  GameStatsAnalyzer,
  GameStatsInput,
  GameStatsReport,
  GameStatsViewProps,
} from "../games/types";
import { setPatternAnalyzer } from "./analyzers/set";
import { zetamacFactsAnalyzer } from "./analyzers/zetamac";

/**
 * Analysis that ships with the dashboard for games that are not installed yet.
 * A game replaces one by registering an analyzer with the same id.
 */
export const builtinAnalyzers: readonly { gameId: string; analyzer: GameStatsAnalyzer }[] = [
  { gameId: "set", analyzer: setPatternAnalyzer },
  { gameId: "zetamac", analyzer: zetamacFactsAnalyzer },
];

export function mergeAnalyzers(
  fromGame: readonly GameStatsAnalyzer[] | undefined,
  builtins: readonly { gameId: string; analyzer: GameStatsAnalyzer }[],
  gameId: string,
): GameStatsAnalyzer[] {
  const own = [...(fromGame ?? [])];
  const taken = new Set(own.map((analyzer) => analyzer.id));
  for (const entry of builtins) {
    if (entry.gameId !== gameId || taken.has(entry.analyzer.id)) continue;
    own.push(entry.analyzer);
  }
  return own;
}

export function analyzersFor(gameId: string): readonly GameStatsAnalyzer[] {
  return mergeAnalyzers(getGame(gameId)?.stats?.analyzers, builtinAnalyzers, gameId);
}

export function statsViewFor(
  gameId: string,
):
  | ComponentType<GameStatsViewProps>
  | LazyExoticComponent<ComponentType<GameStatsViewProps>>
  | undefined {
  return getGame(gameId)?.stats?.view;
}

export interface RanAnalyzer {
  analyzer: GameStatsAnalyzer;
  report: GameStatsReport;
}

/** Runs analyzers and drops empty or thrown results so one game cannot blank the page. */
export function runAnalyzers(
  analyzers: readonly GameStatsAnalyzer[],
  input: GameStatsInput,
): RanAnalyzer[] {
  const ran: RanAnalyzer[] = [];
  for (const analyzer of analyzers) {
    let report: GameStatsReport | null;
    try {
      report = analyzer.analyze(input);
    } catch {
      report = null;
    }
    const cleaned = cleanReport(report);
    if (cleaned) ran.push({ analyzer, report: cleaned });
  }
  return ran;
}

function cleanReport(report: GameStatsReport | null): GameStatsReport | null {
  if (!report) return null;
  const metrics = (report.metrics ?? [])
    .filter((metric) => isText(metric.label) && isText(metric.value))
    .map((metric) => ({
      label: metric.label,
      value: metric.value,
      hint: isText(metric.hint) ? metric.hint : undefined,
    }));
  const rows = (report.rows ?? [])
    .filter((row) => isText(row.label) && isText(row.value))
    .map((row) => ({
      label: row.label,
      value: row.value,
      detail: isText(row.detail) ? row.detail : undefined,
    }));
  const note = isText(report.note) ? report.note : undefined;
  if (metrics.length === 0 && rows.length === 0 && note == null) return null;
  return { metrics, rows, note };
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}
