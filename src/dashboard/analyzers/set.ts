import type { GameStatsAnalyzer, GameStatsReport } from "../../games/types";
import { countPhrase, formatDuration, mean, meansDiffer, rankByMean } from "../format";

/**
 * Set types by attribute pattern, using time per found Set.
 *
 * The Set game is not required to be installed. A move counts when `correct`
 * is true, `durationMs` is the time to find it, and the payload says how each
 * attribute landed. Wrong attempts, "no set" calls, and mixed attributes are
 * skipped. Returns null when nothing qualifies.
 *
 * Accepted payloads (unknown fields are ignored):
 * - `relations`: four of `same` | `different` | `mixed`, in order
 *   number, shape, color, shading. `mixed` drops the move.
 * - `relations`, `attributes`, `attributePattern`, or `pattern` as an object
 *   keyed by those names (`count` is accepted for number). Values may be
 *   `same`, `all-same`, `different`, or `all-different`.
 * - the same four words in a comma-separated string, or `SDSD`.
 * - `same` and `different` arrays of attribute names that cover all four.
 * - three named cards on `claim` or `cards` (`{ number, shape, color, shading }`),
 *   when no explicit pattern is present. The pattern is derived.
 * `boardSize`, or `board.length`, is noted on the row. It does not split types.
 */

const ATTRIBUTES = ["number", "shape", "color", "shading"] as const;
type Attribute = (typeof ATTRIBUTES)[number];
type Relation = "same" | "different";
type Pattern = Record<Attribute, Relation>;

const LABELS: Record<Attribute, string> = {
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
    const groups = new Map<string, { durations: number[]; boards: number[] }>();
    for (const move of moves) {
      if (move.gameId !== "set" || move.correct !== true) continue;
      if (!Number.isFinite(move.durationMs) || move.durationMs < 0) continue;
      if (!isRecord(move.payload)) continue;
      const pattern = readPattern(move.payload);
      if (!pattern) continue;
      const key = ATTRIBUTES.map((attr) => `${attr}:${pattern[attr]}`).join("|");
      const group = groups.get(key) ?? { durations: [], boards: [] };
      group.durations.push(move.durationMs);
      const board = readBoardSize(move.payload);
      if (board != null) group.boards.push(board);
      groups.set(key, group);
    }
    if (groups.size === 0) return null;

    const ranked = rankByMean(
      [...groups.entries()].map(([key, group]) => {
        const average = mean(group.durations) ?? 0;
        return {
          label: patternLabel(key),
          mean: average,
          count: group.durations.length,
          detail: rowDetail(group.durations.length, group.boards),
        } satisfies Group;
      }),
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
    note: "Average time to find the Set. Wrong attempts are left out.",
  };
}

function hint(group: Group): string {
  return `${formatDuration(group.mean)} average · ${countPhrase(group.count, "set")}`;
}

function rowDetail(count: number, boards: readonly number[]): string {
  const parts = [countPhrase(count, "set")];
  const board = boardPhrase(boards);
  if (board) parts.push(board);
  return parts.join(" · ");
}

function boardPhrase(boards: readonly number[]): string | null {
  if (boards.length === 0) return null;
  const min = Math.min(...boards);
  const max = Math.max(...boards);
  return min === max ? `board ${min}` : `boards ${min}–${max}`;
}

function patternLabel(key: string): string {
  return key.split("|").map((part) => {
    const [name, relation] = part.split(":");
    const attr = name as Attribute;
    const word = LABELS[attr] ?? name;
    return `${word} ${relation ?? ""}`.trim();
  }).join(" · ");
}

function readPattern(payload: Record<string, unknown>): Pattern | null {
  for (const key of ["relations", "attributes", "attributePattern", "pattern"]) {
    if (payload[key] == null) continue;
    return readRelationValue(payload[key]);
  }
  if (Array.isArray(payload.same) || Array.isArray(payload.different)) {
    return readSameDifferent(payload);
  }
  const cards = cardTrio(payload);
  if (!cards) return null;
  return patternFromCards(cards);
}

function readRelationValue(value: unknown): Pattern | null {
  if (typeof value === "string") return patternFromString(value);
  if (Array.isArray(value)) return patternFromTuple(value);
  if (isRecord(value)) return patternFromMap(value);
  return null;
}

function patternFromTuple(values: readonly unknown[]): Pattern | null {
  if (values.length !== 4) return null;
  const relations = values.map((value) =>
    typeof value === "string" ? readRelationWord(value) : null,
  );
  if (relations.some((relation) => relation == null)) return null;
  return tupleToPattern(relations as Relation[]);
}

function patternFromString(value: string): Pattern | null {
  const compact = value.trim().toLowerCase();
  if (/^[sd]{4}$/.test(compact)) {
    return tupleToPattern(
      [...compact].map((symbol) => (symbol === "s" ? "same" : "different")),
    );
  }
  const parts = compact.split(/\s*[,/|]\s*/).filter((part) => part.length > 0);
  if (parts.length !== 4) return null;
  return patternFromTuple(parts);
}

function patternFromMap(value: Record<string, unknown>): Pattern | null {
  const pattern: Partial<Pattern> = {};
  for (const [key, item] of Object.entries(value)) {
    const attr = attributeName(key);
    if (!attr || typeof item !== "string") continue;
    const relation = readRelationWord(item);
    if (!relation || pattern[attr]) return null;
    pattern[attr] = relation;
  }
  if (ATTRIBUTES.some((attr) => pattern[attr] == null)) return null;
  return pattern as Pattern;
}

function readSameDifferent(payload: Record<string, unknown>): Pattern | null {
  if (!Array.isArray(payload.same) && !Array.isArray(payload.different)) return null;
  if (!Array.isArray(payload.same) || !Array.isArray(payload.different)) return null;
  const pattern: Partial<Pattern> = {};
  for (const [list, relation] of [
    [payload.same, "same"],
    [payload.different, "different"],
  ] as const) {
    for (const name of list) {
      if (typeof name !== "string") return null;
      const attr = attributeName(name);
      if (!attr || pattern[attr]) return null;
      pattern[attr] = relation;
    }
  }
  if (ATTRIBUTES.some((attr) => pattern[attr] == null)) return null;
  return pattern as Pattern;
}

function patternFromCards(cards: readonly unknown[]): Pattern | null {
  const parsed = cards.map(readNamedCard);
  if (parsed.some((card) => card == null)) return null;
  const pattern = {} as Pattern;
  for (const attr of ATTRIBUTES) {
    const values = parsed.map((card) => card?.[attr] ?? null);
    if (values.some((value) => value == null)) return null;
    const unique = new Set(values);
    if (unique.size === 1) pattern[attr] = "same";
    else if (unique.size === 3) pattern[attr] = "different";
    else return null;
  }
  return pattern;
}

function readNamedCard(value: unknown): Record<Attribute, string> | null {
  if (!isRecord(value)) return null;
  const card = {} as Record<Attribute, string>;
  for (const [key, item] of Object.entries(value)) {
    const attr = attributeName(key);
    if (!attr) continue;
    const normalized = normalizeAttrValue(item);
    if (normalized == null || card[attr] != null) return null;
    card[attr] = normalized;
  }
  if (ATTRIBUTES.some((attr) => card[attr] == null)) return null;
  return card;
}

function cardTrio(payload: Record<string, unknown>): unknown[] | null {
  const cards = payload.claim ?? payload.cards;
  if (!Array.isArray(cards) || cards.length !== 3) return null;
  return cards;
}

function tupleToPattern(relations: readonly Relation[]): Pattern {
  return {
    number: relations[0] ?? "same",
    shape: relations[1] ?? "same",
    color: relations[2] ?? "same",
    shading: relations[3] ?? "same",
  };
}

function readRelationWord(value: string): Relation | null {
  const word = value.trim().toLowerCase().replace(/[\s_]+/g, "-");
  if (word === "s" || word === "same" || word === "all-same" || word === "allsame" || word === "equal") {
    return "same";
  }
  if (
    word === "d" ||
    word === "different" ||
    word === "all-different" ||
    word === "alldifferent" ||
    word === "diff"
  ) {
    return "different";
  }
  return null;
}

function attributeName(value: string): Attribute | null {
  const word = value.trim().toLowerCase();
  if (word === "number" || word === "count" || word === "num") return "number";
  if (word === "shape") return "shape";
  if (word === "color" || word === "colour") return "color";
  if (word === "shading" || word === "shade" || word === "fill") return "shading";
  return null;
}

function normalizeAttrValue(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "string" && value.trim()) return value.trim().toLowerCase();
  return null;
}

function readBoardSize(payload: Record<string, unknown>): number | null {
  const direct = positiveInt(payload.boardSize);
  if (direct != null) return direct;
  if (Array.isArray(payload.board) && payload.board.length > 0) return payload.board.length;
  if (isRecord(payload.board)) return positiveInt(payload.board.size);
  return null;
}

function positiveInt(value: unknown): number | null {
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    return parsed > 0 ? parsed : null;
  }
  if (typeof value === "number" && Number.isInteger(value) && value > 0) return value;
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
