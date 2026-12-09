export const setGameId = "set" as const;

export type SetMode = "classic" | "junior";

/**
 * What the clock on `durationMs` is measuring from.
 * - `deal`: the opening layout
 * - `set`: the board after the previous Set was removed and refilled
 * - `added`: the board after cards were added because there was no Set
 */
export type SetTimedFrom = "deal" | "set" | "added";

/** How three cards compare on one attribute. `mixed` means the claim is not a Set. */
export type SetAttributeRelation = "same" | "different" | "mixed";

/**
 * Canonical card encoding. Four integers, each 0, 1, or 2, in this order:
 *
 * | Index | Attribute | 0 | 1 | 2 |
 * | --- | --- | --- | --- | --- |
 * | 0 | number | one | two | three |
 * | 1 | shape | diamond | oval | squiggle |
 * | 2 | color | red | green | purple |
 * | 3 | shading | solid | striped | open |
 *
 * Dashboard code should use this order, or the named `relations` object.
 * Do not reorder the tuple.
 */
export type SetCard = [number, number, number, number];

/** Attribute names, in the same order as `SetCard`. */
export const SET_ATTRIBUTES = ["number", "shape", "color", "shading"] as const;

export type SetAttribute = (typeof SET_ATTRIBUTES)[number];

/** Labels for values 0, 1, and 2 of each attribute. */
export const SET_VALUE_LABELS: Record<SetAttribute, readonly [string, string, string]> = {
  number: ["one", "two", "three"],
  shape: ["diamond", "oval", "squiggle"],
  color: ["red", "green", "purple"],
  shading: ["solid", "striped", "open"],
};

export type SetRelations = Record<SetAttribute, SetAttributeRelation>;

/**
 * One Set attempt. This is the move `payload` for `gameId: "set"`.
 *
 * The move's own fields carry the score and the primary clock:
 * - `correct`: for `kind: "claim"`, whether the three cards are a Set.
 *   For `kind: "no-set"`, whether the board really had no Set.
 * - `durationMs`: monotonic milliseconds since the board last changed.
 *   `timedFrom` says which change. A wrong attempt does not reset it.
 * - `at`: epoch milliseconds from `nowEpochMs()`, when the attempt was committed.
 *
 * `msSinceLastSet` does not reset when cards are added, so a run of
 * "no set" calls stays comparable with the time since the previous find.
 *
 * Session `meta` for this game is `SetSessionMeta`.
 *
 * `play` tags a normal deal (`"classic"`, including junior) versus a type
 * drill (`"practice"`). Moves logged before practice mode omit it; readers
 * treat a missing tag as classic. `drill` is the four-letter type code when
 * `play` is `"practice"`.
 *
 * @example A found Set, all four attributes named
 * ```json
 * {
 *   "mode": "classic",
 *   "kind": "claim",
 *   "board": [[0, 0, 0, 0], [1, 0, 1, 0], [2, 0, 2, 0]],
 *   "boardSize": 12,
 *   "claim": [[0, 0, 0, 0], [1, 0, 1, 0], [2, 0, 2, 0]],
 *   "relations": {
 *     "number": "different",
 *     "shape": "same",
 *     "color": "different",
 *     "shading": "same"
 *   },
 *   "hintsUsed": 0,
 *   "timedFrom": "deal",
 *   "msSinceLastSet": 4200
 * }
 * ```
 *
 * @example A wrong "no set" call
 * ```json
 * {
 *   "mode": "classic",
 *   "kind": "no-set",
 *   "board": [[0, 0, 0, 0], [1, 1, 1, 1], [2, 2, 2, 2]],
 *   "boardSize": 12,
 *   "claim": null,
 *   "relations": null,
 *   "hintsUsed": 1,
 *   "timedFrom": "deal",
 *   "msSinceLastSet": 5100
 * }
 * ```
 */
export interface SetMovePayload {
  /** `classic` is the 81-card deck. `junior` is solid shading only (27 cards). */
  mode: SetMode;
  /**
   * `claim`: the player submitted three cards.
   * `no-set`: the player said the board has no Set.
   */
  kind: "claim" | "no-set";
  /**
   * Cards on the table when the player acted, in reading order
   * (left to right, top to bottom). Same encoding as `SetCard`.
   */
  board: SetCard[];
  /** `board.length`. Grouping key so a dashboard can skip walking `board`. */
  boardSize: number;
  /**
   * The three cards submitted, in increasing board index (not tap order),
   * or null for a no-set call.
   */
  claim: [SetCard, SetCard, SetCard] | null;
  /**
   * One entry per attribute for a three-card claim.
   * A claim is a Set exactly when every value is `"same"` or `"different"`.
   * `"mixed"` is two of one value and one of another.
   * Null for a no-set call.
   */
  relations: SetRelations | null;
  /**
   * Hint presses since this board was dealt, since the last Set was taken,
   * or since cards were added — whichever happened most recently.
   * Each press reveals one more card of a Set, or announces that none exists.
   * Capped at 3 per board.
   */
  hintsUsed: number;
  /** Which board change `durationMs` on the move is measured from. */
  timedFrom: SetTimedFrom;
  /**
   * Milliseconds since the previous found Set in this deal, or since the
   * opening deal when none has been found. Does not reset when the board grows.
   */
  msSinceLastSet: number;
  /**
   * `classic` is a normal deal, including junior. `practice` is a drill on one
   * type of set. Omitted on moves logged before practice mode; those count as
   * classic so a drill does not rewrite old results.
   */
  play?: SetPlay;
  /**
   * When `play` is `practice`, the type being drilled: four letters, `D` for
   * different and `S` for same, in number, shape, color, shading order.
   */
  drill?: string;
}

/** A normal deal, or a drill that builds boards around one type of set. */
export type SetPlay = "classic" | "practice";

/**
 * Session `meta` written when a deal starts.
 * Classic is 81 cards dealt 12 at a time. Junior is 27 solid cards dealt 9 at a time.
 */
export interface SetSessionMeta {
  mode: SetMode;
  deckSize: number;
  dealSize: number;
  /**
   * `classic` is a normal deal (classic or junior). `practice` is a type drill.
   * Omitted on sessions logged before practice mode; those are classic.
   */
  play?: SetPlay;
  /** When `play` is `practice`, the four-letter type code. See `SetMovePayload.drill`. */
  drill?: string;
}

declare module "#aloft/stats-payloads" {
  interface GameMovePayloads {
    set: SetMovePayload;
  }
}
