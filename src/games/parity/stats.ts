import type { Move } from "../../stats";
import type { GameStatsAnalyzer, GameStatsReport, GameStatsRow } from "../types";
import { formatDuration } from "./logic";
import type { ParityMovePayload } from "./payload";

/**
 * Reference stats extension. Other games can export an analyzer the same way
 * and set it on `stats.analyzers` in their game module.
 */
export const parityCalls: GameStatsAnalyzer = {
  id: "parity-calls",
  title: "Calls",
  description: "Even and odd numbers, by accuracy and time to answer.",
  analyze({ moves }): GameStatsReport | null {
    const calls = moves.filter(isCall);
    if (calls.length === 0) return null;
    const scored = calls.filter((move) => move.correct != null);
    const correct = scored.filter((move) => move.correct === true).length;
    const average = averageOf(calls.map((move) => move.durationMs));
    const metrics: { label: string; value: string }[] = [];
    if (scored.length > 0) {
      metrics.push({ label: "Correct", value: `${correct} of ${scored.length}` });
    }
    if (average != null) metrics.push({ label: "Average", value: formatDuration(average) });
    const rows = [
      sideRow(
        "Even",
        calls.filter((move) => move.payload.n % 2 === 0),
      ),
      sideRow(
        "Odd",
        calls.filter((move) => move.payload.n % 2 !== 0),
      ),
    ].filter((row) => row != null);
    return {
      metrics,
      rows,
      note: "Time from the number appearing to the call.",
    };
  },
};

function sideRow(label: string, calls: readonly Move<ParityMovePayload>[]): GameStatsRow | null {
  if (calls.length === 0) return null;
  const scored = calls.filter((move) => move.correct != null);
  const correct = scored.filter((move) => move.correct === true).length;
  const average = averageOf(calls.map((move) => move.durationMs));
  return {
    label,
    value: average == null ? "—" : formatDuration(average),
    detail: scored.length === 0 ? "unscored" : `${correct} of ${scored.length}`,
  };
}

function isCall(move: Move): move is Move<ParityMovePayload> {
  return (
    move.gameId === "parity" &&
    isParityPayload(move.payload) &&
    Number.isFinite(move.durationMs) &&
    move.durationMs >= 0
  );
}

function isParityPayload(value: unknown): value is ParityMovePayload {
  if (typeof value !== "object" || value === null) return false;
  const payload = value as Record<string, unknown>;
  return (
    typeof payload.n === "number" &&
    Number.isInteger(payload.n) &&
    (payload.choice === "even" || payload.choice === "odd")
  );
}

function averageOf(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
