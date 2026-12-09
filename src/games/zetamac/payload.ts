/**
 * Zetamac move log.
 *
 * Game id: `zetamac` (route `/play/zetamac`).
 *
 * Every solved problem and every rejected intermediate entry is one move.
 * `durationMs` is `performance.now()` at the keystroke minus `performance.now()`
 * when that problem appeared (thinking and typing, not a paused wall clock).
 *
 * - `correct: true` — the player finished the problem. `answer === expected`.
 *   `durationMs` is the time to the correct answer. These rows are the facts:
 *   group by `op` for fastest and slowest operations, or by `op` + `a` + `b`
 *   for fastest and slowest individual facts.
 * - `correct: false` — the typed digits were not a prefix of the answer, so
 *   the field cleared. `answer` is the integer value of those digits (leading
 *   zeros are not kept). `durationMs` is the time from the problem appearing
 *   until that entry. A backspace or a still-correct prefix is not a move.
 * - `correct: null` is not used.
 *
 * `settings` is the sprint this problem was dealt from. The session `meta`
 * is the same `ZetamacSettings` object: `{ seconds, operations, ranges }`.
 * Subtraction is an addition from `ranges.addition` reversed (the minuend is
 * the sum, and `b` / `expected` are the two addends). Division is a
 * multiplication from `ranges.multiplication` reversed (the dividend is the
 * product, and `b` / `expected` are the two factors, so the quotient is whole).
 */
export const zetamacGameId = "zetamac" as const;

export type ZetamacOp = "add" | "sub" | "mul" | "div";

export interface RangeBound {
  min: number;
  max: number;
}

/**
 * Sprint settings. Stored on the session as `meta` and copied onto each move
 * as `payload.settings`.
 */
export interface ZetamacSettings {
  /** Length of the sprint in seconds. Default 120. */
  seconds: number;
  /**
   * Operations that can be dealt, in canonical order
   * `add`, `sub`, `mul`, `div`. Default is all four.
   */
  operations: ZetamacOp[];
  ranges: {
    /**
     * Addition operands. Defaults are 2–100 on both sides.
     * Subtraction draws an addition from these bounds and reverses it.
     */
    addition: { left: RangeBound; right: RangeBound };
    /**
     * Multiplication factors. Defaults are 2–12 by 2–100.
     * Division draws a multiplication from these bounds and reverses it.
     */
    multiplication: { left: RangeBound; right: RangeBound };
  };
}

/** Session `meta` for a Zetamac sprint. Same fields as `payload.settings`. */
export type ZetamacSessionMeta = ZetamacSettings;

export interface ZetamacMovePayload {
  op: ZetamacOp;
  /** Left number as shown: addend, minuend, factor, or dividend. */
  a: number;
  /** Right number as shown: addend, subtrahend, factor, or divisor. */
  b: number;
  /**
   * Digits the player committed, as an integer. Equals `expected` when the
   * move is correct.
   */
  answer: number;
  /** Correct value of `a` and `b` under `op`. */
  expected: number;
  /** Settings for the sprint. Same shape as the session `meta`. */
  settings: ZetamacSettings;
}

declare module "#aloft/stats-payloads" {
  interface GameMovePayloads {
    zetamac: ZetamacMovePayload;
  }
}
