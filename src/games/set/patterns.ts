import { attributeRelations, shuffle } from "./logic";
import { SET_ATTRIBUTES, type SetAttribute, type SetCard, type SetRelations } from "./payload";

/** Same or different on each trait. `mixed` is not a type: that triple is not a set. */
export type SetPattern = Record<SetAttribute, "same" | "different">;

/**
 * A type needs this many classic or junior finds before it is called easiest
 * or hardest. Fewer than this still show a count and an average.
 */
export const MIN_TYPE_SAMPLES = 3;

/** Sets to find in one practice round. */
export const PRACTICE_GOAL = 10;

const SINGULAR: Record<SetAttribute, string> = {
  number: "number",
  shape: "shape",
  color: "color",
  shading: "shading",
};

const PLURAL: Record<SetAttribute, string> = {
  number: "numbers",
  shape: "shapes",
  color: "colors",
  shading: "shading",
};

/**
 * Three quotient points with no three-term line. A board made of the parallel
 * lines over these points has no set in any other direction.
 */
const CAP: readonly (readonly [number, number, number])[] = [
  [0, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
];

/** All 16 same/different combinations, most differences first. */
export function allPatterns(): SetPattern[] {
  const patterns: SetPattern[] = [];
  for (let mask = 0; mask < 16; mask++) {
    const pattern = {} as SetPattern;
    SET_ATTRIBUTES.forEach((attribute, index) => {
      pattern[attribute] = (mask & (1 << (3 - index))) !== 0 ? "different" : "same";
    });
    patterns.push(pattern);
  }
  return patterns.sort((a, b) => {
    const byCount = differenceCount(b) - differenceCount(a);
    if (byCount !== 0) return byCount;
    return patternCode(a).localeCompare(patternCode(b));
  });
}

export function differenceCount(pattern: SetPattern): number {
  return SET_ATTRIBUTES.filter((attribute) => pattern[attribute] === "different").length;
}

/** Three identical cards are not in the deck, so this type never occurs. */
export function isPlayablePattern(pattern: SetPattern): boolean {
  return differenceCount(pattern) > 0;
}

/** `D` = different, `S` = same, in number, shape, color, shading order. */
export function patternCode(pattern: SetPattern): string {
  return SET_ATTRIBUTES.map((attribute) => (pattern[attribute] === "different" ? "D" : "S")).join("");
}

export function patternFromCode(code: string): SetPattern | null {
  const normalized = code.trim().toUpperCase();
  if (!/^[DS]{4}$/.test(normalized)) return null;
  const pattern = {} as SetPattern;
  SET_ATTRIBUTES.forEach((attribute, index) => {
    pattern[attribute] = normalized[index] === "D" ? "different" : "same";
  });
  return pattern;
}

export function patternFromRelations(relations: SetRelations): SetPattern | null {
  const pattern = {} as SetPattern;
  for (const attribute of SET_ATTRIBUTES) {
    const relation = relations[attribute];
    if (relation !== "same" && relation !== "different") return null;
    pattern[attribute] = relation;
  }
  return pattern;
}

/** The type of three cards, or null when they are not a set. */
export function patternOf(cards: readonly [SetCard, SetCard, SetCard]): SetPattern | null {
  return patternFromRelations(attributeRelations(cards));
}

export function differenceHeading(count: number): string {
  if (count <= 0) return "No trait differs";
  if (count === 1) return "One trait differs";
  if (count === 4) return "Four traits differ";
  const words = ["Zero", "One", "Two", "Three", "Four"];
  return `${words[count] ?? String(count)} traits differ`;
}

/**
 * A phrase such as "Different shapes, different colors, same number, same shading"
 * or "All four different".
 */
export function describePattern(pattern: SetPattern): string {
  const different = SET_ATTRIBUTES.filter((attribute) => pattern[attribute] === "different");
  const same = SET_ATTRIBUTES.filter((attribute) => pattern[attribute] === "same");
  if (different.length === 4) return "All four different";
  if (same.length === 4) return "All four the same";
  const parts = [
    ...different.map((attribute) => `different ${PLURAL[attribute]}`),
    ...same.map((attribute) => `same ${SINGULAR[attribute]}`),
  ];
  const phrase = parts.join(", ");
  return phrase.charAt(0).toUpperCase() + phrase.slice(1);
}

/** "two traits different", used inside a sentence. */
export function traitCountPhrase(count: number): string {
  if (count <= 0) return "no traits different";
  if (count === 1) return "one trait different";
  if (count === 4) return "all four different";
  const words = ["zero", "one", "two", "three", "four"];
  return `${words[count] ?? String(count)} traits different`;
}

/**
 * One set of this type. The first card is all zeros, and each different trait
 * runs 0, 1, 2. Returns null for the impossible all-same type.
 */
export function generatedExample(pattern: SetPattern): [SetCard, SetCard, SetCard] | null {
  if (!isPlayablePattern(pattern)) return null;
  const first: SetCard = [0, 0, 0, 0];
  const direction: SetCard = [0, 0, 0, 0];
  SET_ATTRIBUTES.forEach((attribute, index) => {
    if (pattern[attribute] === "different") direction[index] = 1;
  });
  return [first, addCards(first, direction), addCards(first, addCards(direction, direction))];
}

/** Three copies of one card, to show why "all four the same" cannot be dealt. */
export function identicalExample(): [SetCard, SetCard, SetCard] {
  const card: SetCard = [1, 0, 2, 0];
  return [card, card, card];
}

/**
 * Nine cards whose only sets are three disjoint sets of `pattern`.
 * `variant` changes which cards appear. Null for the all-same type.
 */
export function buildPracticeBoard(pattern: SetPattern, variant = 0): SetCard[] | null {
  if (!isPlayablePattern(pattern)) return null;
  const pivot = SET_ATTRIBUTES.findIndex((attribute) => pattern[attribute] === "different");
  if (pivot < 0) return null;

  const n = Number.isFinite(variant) ? Math.abs(Math.floor(variant)) : 0;
  const shiftIndex = n % 27;
  const shift: readonly [number, number, number] = [
    shiftIndex % 3,
    Math.floor(shiftIndex / 3) % 3,
    Math.floor(shiftIndex / 9) % 3,
  ];
  const stepBits = Math.floor(n / 27) % 16;
  const direction: SetCard = [0, 0, 0, 0];
  let bit = 0;
  SET_ATTRIBUTES.forEach((attribute, index) => {
    if (pattern[attribute] !== "different") return;
    direction[index] = ((stepBits >> bit) & 1) === 1 ? 2 : 1;
    bit += 1;
  });

  const cards: SetCard[] = [];
  for (const point of CAP) {
    const start: SetCard = [0, 0, 0, 0];
    let quotient = 0;
    for (let index = 0; index < 4; index++) {
      if (index === pivot) {
        start[index] = 0;
      } else {
        start[index] = (point[quotient]! + shift[quotient]!) % 3;
        quotient += 1;
      }
    }
    cards.push(start, addCards(start, direction), addCards(start, addCards(direction, direction)));
  }
  return shuffle(cards, mulberry32(n + 1));
}

export function addCards(a: SetCard, b: SetCard): SetCard {
  return [(a[0] + b[0]) % 3, (a[1] + b[1]) % 3, (a[2] + b[2]) % 3, (a[3] + b[3]) % 3];
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
