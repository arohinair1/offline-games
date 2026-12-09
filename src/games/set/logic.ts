import {
  SET_ATTRIBUTES,
  SET_VALUE_LABELS,
  type SetAttributeRelation,
  type SetCard,
  type SetMode,
  type SetMovePayload,
  type SetPlay,
  type SetRelations,
  type SetTimedFrom,
} from "./payload";

export interface SetRules {
  mode: SetMode;
  /** Cards in a fresh deck. */
  deckSize: number;
  /** Cards placed on the table at the start. */
  dealSize: number;
  /** Cards added when the player is right that no Set is showing. */
  addCount: number;
  columns: 3 | 4;
}

export const SET_MODES: Record<SetMode, SetRules> = {
  classic: { mode: "classic", deckSize: 81, dealSize: 12, addCount: 3, columns: 4 },
  junior: { mode: "junior", deckSize: 27, dealSize: 9, addCount: 3, columns: 3 },
};

export interface Table {
  /** Cards still to draw, front first. */
  deck: readonly SetCard[];
  /** Cards on the table, in reading order. */
  board: readonly SetCard[];
}

const KEY_ROWS: Record<3 | 4, readonly (readonly string[])[]> = {
  4: [
    ["1", "2", "3", "4"],
    ["q", "w", "e", "r"],
    ["a", "s", "d", "f"],
    ["z", "x", "c", "v"],
    ["5", "6", "7", "8"],
    ["t", "y", "u", "i"],
  ],
  3: [
    ["1", "2", "3"],
    ["q", "w", "e"],
    ["a", "s", "d"],
    ["z", "x", "c"],
    ["5", "6", "7"],
    ["t", "y", "u"],
    ["g", "h", "j"],
  ],
};

export function cardKey(card: SetCard): string {
  return card.join(",");
}

/** Every legal card for the mode, in a stable order, before shuffling. */
export function fullDeck(mode: SetMode): SetCard[] {
  const cards: SetCard[] = [];
  for (let number = 0; number < 3; number++) {
    for (let shape = 0; shape < 3; shape++) {
      for (let color = 0; color < 3; color++) {
        for (let shading = 0; shading < 3; shading++) {
          if (mode === "junior" && shading !== 0) continue;
          cards.push([number, shape, color, shading]);
        }
      }
    }
  }
  return cards;
}

/**
 * Fisher-Yates. `random` should return a number in [0, 1). Values outside that
 * range are clamped so a caller cannot walk off the end of the array.
 */
export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const next = items.slice();
  for (let i = next.length - 1; i > 0; i--) {
    const sample = random();
    const unit = Number.isFinite(sample) ? Math.min(0.999999, Math.max(0, sample)) : 0;
    const j = Math.floor(unit * (i + 1));
    const swap = next[i]!;
    next[i] = next[j]!;
    next[j] = swap;
  }
  return next;
}

export function createDeck(mode: SetMode, random: () => number = Math.random): SetCard[] {
  return shuffle(fullDeck(mode), random);
}

export function openTable(mode: SetMode, random: () => number = Math.random): Table {
  const deck = createDeck(mode, random);
  const dealSize = SET_MODES[mode].dealSize;
  return { board: deck.slice(0, dealSize), deck: deck.slice(dealSize) };
}

function isAxisValue(value: number): boolean {
  return value === 0 || value === 1 || value === 2;
}

/** The third value that makes 0–2 all the same or all different. */
export function thirdValue(a: number, b: number): number {
  return (3 - ((a + b) % 3)) % 3;
}

/** The unique card that completes a Set with `a` and `b`. */
export function completeCard(a: SetCard, b: SetCard): SetCard {
  return [thirdValue(a[0], b[0]), thirdValue(a[1], b[1]), thirdValue(a[2], b[2]), thirdValue(a[3], b[3])];
}

export function attributeRelation(values: readonly number[]): SetAttributeRelation | null {
  if (values.length !== 3 || values.some((value) => !isAxisValue(value))) return null;
  const [a, b, c] = values;
  if (a === b && b === c) return "same";
  if (a !== b && b !== c && a !== c) return "different";
  return "mixed";
}

export function attributeRelations(cards: readonly [SetCard, SetCard, SetCard]): SetRelations {
  const relations = {} as SetRelations;
  SET_ATTRIBUTES.forEach((attribute, index) => {
    relations[attribute] =
      attributeRelation([cards[0][index], cards[1][index], cards[2][index]]) ?? "mixed";
  });
  return relations;
}

/** Three cards form a Set when every attribute is all the same or all different. */
export function isSet(cards: readonly SetCard[]): boolean {
  if (cards.length !== 3) return false;
  const relations = attributeRelations([cards[0]!, cards[1]!, cards[2]!]);
  return SET_ATTRIBUTES.every(
    (attribute) => relations[attribute] === "same" || relations[attribute] === "different",
  );
}

export function findSetIndexes(board: readonly SetCard[]): number[][] {
  const found: number[][] = [];
  for (let i = 0; i < board.length; i++) {
    for (let j = i + 1; j < board.length; j++) {
      for (let k = j + 1; k < board.length; k++) {
        if (isSet([board[i]!, board[j]!, board[k]!])) found.push([i, j, k]);
      }
    }
  }
  return found;
}

export function hasSet(board: readonly SetCard[]): boolean {
  for (let i = 0; i < board.length; i++) {
    for (let j = i + 1; j < board.length; j++) {
      for (let k = j + 1; k < board.length; k++) {
        if (isSet([board[i]!, board[j]!, board[k]!])) return true;
      }
    }
  }
  return false;
}

/** Indexes of the first `count` cards in the earliest Set, or empty when none exists. */
export function hintCards(board: readonly SetCard[], count: number): number[] {
  if (count <= 0) return [];
  const found = findSetIndexes(board)[0];
  if (!found) return [];
  return found.slice(0, Math.min(3, count));
}

/**
 * Remove three cards. Refill toward `dealSize` only when the table would
 * otherwise drop below it. A board that had grown past the deal (15, 18, …)
 * shrinks by three and does not draw. New cards are appended; the rest keep
 * their order.
 */
export function playSet(table: Table, indexes: readonly number[], dealSize: number): Table {
  const removing = [...new Set(indexes)];
  if (
    removing.length !== 3 ||
    removing.some((index) => !Number.isInteger(index) || index < 0 || index >= table.board.length)
  ) {
    throw new Error("A set removes three distinct cards on the board");
  }
  const gone = new Set(removing);
  const kept = table.board.filter((_, index) => !gone.has(index));
  const draw = Math.min(table.deck.length, Math.max(0, dealSize - kept.length));
  return {
    board: kept.concat(table.deck.slice(0, draw)),
    deck: table.deck.slice(draw),
  };
}

/** Move up to `count` cards from the deck onto the end of the board. */
export function dealMore(table: Table, count: number): Table {
  const draw = Math.min(table.deck.length, Math.max(0, Math.floor(count)));
  if (draw === 0) return table;
  return {
    board: table.board.concat(table.deck.slice(0, draw)),
    deck: table.deck.slice(draw),
  };
}

/** The deal is over when nothing is left to draw and the board has no Set. */
export function isDealOver(table: Table): boolean {
  return table.deck.length === 0 && !hasSet(table.board);
}

export function cardLabel(card: SetCard): string {
  const number = SET_VALUE_LABELS.number[card[0]] ?? "card";
  const shape = SET_VALUE_LABELS.shape[card[1]] ?? "shape";
  const color = SET_VALUE_LABELS.color[card[2]] ?? "colored";
  const shading = SET_VALUE_LABELS.shading[card[3]] ?? "marked";
  const noun = card[0] === 0 ? shape : `${shape}s`;
  return `${number} ${color} ${shading} ${noun}`;
}

/** Key printed on the card at `index`, or null when the board outgrows the keymap. */
export function cardKeyCap(index: number, columns: 3 | 4): string | null {
  if (!Number.isInteger(index) || index < 0) return null;
  const row = Math.floor(index / columns);
  const col = index % columns;
  return KEY_ROWS[columns][row]?.[col] ?? null;
}

export function indexForCardKey(key: string, columns: 3 | 4, boardLength: number): number | null {
  const normalized = key.toLowerCase();
  for (let index = 0; index < boardLength; index++) {
    if (cardKeyCap(index, columns) === normalized) return index;
  }
  return null;
}

export function formatClock(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "0:00";
  const total = Math.floor(ms / 1000);
  const seconds = total % 60;
  const minutes = Math.floor(total / 60);
  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60);
    const remain = minutes % 60;
    return `${hours}:${remain.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
  }
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export function formatPace(elapsedMs: number, sets: number): string {
  if (!Number.isFinite(elapsedMs) || sets <= 0) return "no pace yet";
  const per = Math.max(0, elapsedMs) / sets / 1000;
  if (per < 10) return `${per.toFixed(1)}s per set`;
  return `${Math.round(per)}s per set`;
}

export function buildMovePayload(input: {
  mode: SetMode;
  board: readonly SetCard[];
  claim: readonly SetCard[] | null;
  hintsUsed: number;
  timedFrom: SetTimedFrom;
  msSinceLastSet: number;
  play?: SetPlay;
  /** Four-letter type code. Stored only when `play` is `practice`. */
  drill?: string;
}): SetMovePayload {
  const claim =
    input.claim == null
      ? null
      : (input.claim.map(cloneCard) as [SetCard, SetCard, SetCard]);
  const relations =
    claim && claim.length === 3 ? attributeRelations([claim[0], claim[1], claim[2]]) : null;
  const play: SetPlay = input.play === "practice" ? "practice" : "classic";
  const payload: SetMovePayload = {
    mode: input.mode,
    kind: claim ? "claim" : "no-set",
    board: input.board.map(cloneCard),
    boardSize: input.board.length,
    claim,
    relations,
    hintsUsed: finiteCount(input.hintsUsed),
    timedFrom: input.timedFrom,
    msSinceLastSet: finiteCount(input.msSinceLastSet),
    play,
  };
  const drill = normalizeDrill(input.drill);
  if (play === "practice" && drill) payload.drill = drill;
  return payload;
}

function normalizeDrill(value: string | undefined): string | null {
  if (typeof value !== "string") return null;
  const code = value.toUpperCase();
  return /^[DS]{4}$/.test(code) ? code : null;
}

function cloneCard(card: SetCard): SetCard {
  return [card[0], card[1], card[2], card[3]];
}

function finiteCount(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.round(value);
}
