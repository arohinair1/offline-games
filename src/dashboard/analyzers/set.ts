import { SET_ATTRIBUTES, type SetAttribute, type SetMovePayload, type SetRelations } from "../../games/set/payload";
import type { GameStatsAnalyzer, GameStatsReport } from "../../games/types";
import type { Move } from "../../stats";
import { countPhrase, formatDuration, mean, meansDiffer, rankByMean } from "../format";

/**
 * Easiest and hardest Set types, by attribute pattern.
 *
 * A found Set is `correct: true`, `kind: "claim"`, and `relations` of `same`
 * or `different` on number, shape, color, and shading. `mixed` is not a Set.
 * `kind: "no-set"` is not a Set, even when the call was right.
 *
 * Time is the move's `durationMs`: how long that board was up. `msSinceLastSet`
 * also covers earlier boards, so it is not the pattern clock. Hinted finds
 * stay in the average; the row counts `hintsUsed`.
 */

const LABELS: Record<SetAttribute, string> = {
  number: "Number",
  shape: "Shape",
  color: "Color",
  shading: "Shading",
};

interface Group {
  label: string;
  mean: number;
  count: number;
  detail: string;
}

export const setPatternAnalyzer: GameStatsAnalyzer = {
  id: "set-patterns",
  title: "Set types",
  description: "Easiest and hardest attribute patterns, by average time to find the Set.",
  analyze({ moves }): GameStatsReport | null {
    const groups = new Map<string, { durations: number[]; boards: number[]; hints: number }>();
    for (const move of moves) {
      const found = readFoundSet(move);
      if (!found) continue;
      const key = patternKey(found.relations);
      const group = groups.get(key) ?? { durations: [], boards: [], hints: 0 };
      group.durations.push(move.durationMs);
      if (found.boardSize != null) group.boards.push(found.boardSize);
      group.hints += found.hintsUsed;
      groups.set(key, group);
    }
    if (groups.size === 0) return null;

    const ranked = rankByMean(
      [...groups.entries()].map(([key, group]) => ({
        label: patternLabel(key),
        mean: mean(group.durations) ?? 0,
        count: group.durations.length,
        detail: rowDetail(group.durations.length, group.boards, group.hints),
      })),
    );
    return report(ranked);
  },
};

function report(ranked: readonly Group[]): GameStatsReport | null {
  const easiest = ranked[0];
  const hardest = ranked[ranked.length - 1];
  if (easiest == null || hardest == null) return null;
  const metrics =
    ranked.length === 1
      ? [{ label: "Only type", value: easiest.label, hint: hint(easiest) }]
      : meansDiffer(ranked)
        ? [
            { label: "Easiest", value: easiest.label, hint: hint(easiest) },
            { label: "Hardest", value: hardest.label, hint: hint(hardest) },
          ]
        : [{ label: "Types", value: String(ranked.length), hint: "Same average time" }];
  return {
    metrics,
    rows: ranked.map((group) => ({
      label: group.label,
      value: formatDuration(group.mean),
      detail: group.detail,
    })),
    note: "Average time to find the Set, from when the board last changed. Misses and no-set calls are left out.",
  };
}

function hint(group: Group): string {
  return `${formatDuration(group.mean)} average · ${countPhrase(group.count, "set")}`;
}

function rowDetail(count: number, boards: readonly number[], hints: number): string {
  const parts = [countPhrase(count, "set")];
  const board = boardPhrase(boards);
  if (board) parts.push(board);
  if (hints > 0) parts.push(countPhrase(hints, "hint"));
  return parts.join(" · ");
}

function boardPhrase(boards: readonly number[]): string | null {
  if (boards.length === 0) return null;
  const min = Math.min(...boards);
  const max = Math.max(...boards);
  return min === max ? `board ${min}` : `boards ${min}–${max}`;
}

function patternKey(relations: SetRelations): string {
  return SET_ATTRIBUTES.map((attribute) => `${attribute}:${relations[attribute]}`).join("|");
}

function patternLabel(key: string): string {
  return key
    .split("|")
    .map((part) => {
      const [name, relation] = part.split(":");
      const word = LABELS[name as SetAttribute] ?? name;
      return `${word} ${relation ?? ""}`.trim();
    })
    .join(" · ");
}

interface FoundSet {
  relations: SetRelations;
  boardSize: number | null;
  hintsUsed: number;
}

function readFoundSet(move: Move): FoundSet | null {
  if (move.gameId !== "set" || move.correct !== true) return null;
  if (!Number.isFinite(move.durationMs) || move.durationMs < 0) return null;
  if (!isSetPayload(move.payload) || move.payload.kind !== "claim") return null;
  const relations = readRelations(move.payload.relations);
  if (!relations) return null;
  return {
    relations,
    boardSize: readBoardSize(move.payload),
    hintsUsed: readHints(move.payload.hintsUsed),
  };
}

function isSetPayload(value: unknown): value is SetMovePayload {
  if (!isRecord(value)) return false;
  return value.kind === "claim" || value.kind === "no-set";
}

function readRelations(value: unknown): SetRelations | null {
  if (!isRecord(value)) return null;
  const relations = {} as SetRelations;
  for (const attribute of SET_ATTRIBUTES) {
    const relation = value[attribute];
    if (relation !== "same" && relation !== "different") return null;
    relations[attribute] = relation;
  }
  return relations;
}

function readBoardSize(payload: SetMovePayload): number | null {
  if (typeof payload.boardSize === "number" && Number.isInteger(payload.boardSize) && payload.boardSize > 0) {
    return payload.boardSize;
  }
  if (Array.isArray(payload.board) && payload.board.length > 0) return payload.board.length;
  return null;
}

function readHints(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
