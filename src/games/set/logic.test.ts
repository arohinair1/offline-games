import { describe, expect, it } from "vitest";
import {
  SET_MODES,
  attributeRelations,
  buildMovePayload,
  cardKey,
  cardKeyCap,
  cardLabel,
  completeCard,
  createDeck,
  dealMore,
  findSetIndexes,
  formatClock,
  formatPace,
  fullDeck,
  hasSet,
  hintCards,
  indexForCardKey,
  isDealOver,
  isSet,
  openTable,
  playSet,
  shuffle,
  thirdValue,
  type Table,
} from "./logic";
import type { SetCard } from "./payload";

const same: SetCard = [1, 2, 0, 1];
const allDifferent: [SetCard, SetCard, SetCard] = [
  [0, 0, 0, 0],
  [1, 1, 1, 1],
  [2, 2, 2, 2],
];

function sortedKeys(cards: readonly SetCard[]): string[] {
  return cards.map(cardKey).sort();
}

describe("set validity", () => {
  it("accepts three cards that are all the same on every attribute", () => {
    expect(isSet([same, same, same])).toBe(true);
    expect(attributeRelations([same, same, same])).toEqual({
      number: "same",
      shape: "same",
      color: "same",
      shading: "same",
    });
  });

  it("accepts all-different on every attribute, in any order", () => {
    expect(isSet(allDifferent)).toBe(true);
    expect(isSet([allDifferent[2], allDifferent[0], allDifferent[1]])).toBe(true);
    expect(attributeRelations(allDifferent)).toEqual({
      number: "different",
      shape: "different",
      color: "different",
      shading: "different",
    });
  });

  it("accepts a mix of same and different attributes", () => {
    const cards: [SetCard, SetCard, SetCard] = [
      [0, 0, 0, 0],
      [1, 0, 1, 0],
      [2, 0, 2, 0],
    ];
    expect(isSet(cards)).toBe(true);
    expect(attributeRelations(cards)).toEqual({
      number: "different",
      shape: "same",
      color: "different",
      shading: "same",
    });
  });

  it("rejects a triple that is mixed on any attribute", () => {
    const cards: [SetCard, SetCard, SetCard] = [
      [0, 0, 0, 0],
      [0, 1, 0, 1],
      [1, 2, 0, 1],
    ];
    expect(isSet(cards)).toBe(false);
    expect(attributeRelations(cards)).toEqual({
      number: "mixed",
      shape: "different",
      color: "same",
      shading: "mixed",
    });
  });

  it("rejects the wrong length and values outside 0–2", () => {
    expect(isSet([allDifferent[0], allDifferent[1]])).toBe(false);
    expect(isSet([])).toBe(false);
    expect(isSet([[0, 0, 0, 0], [1, 1, 1, 1], [2, 2, 2, 3]])).toBe(false);
  });

  it("completes every pair with the unique third card", () => {
    expect(thirdValue(0, 0)).toBe(0);
    expect(thirdValue(1, 1)).toBe(1);
    expect(thirdValue(2, 2)).toBe(2);
    expect(thirdValue(0, 1)).toBe(2);
    expect(thirdValue(1, 2)).toBe(0);
    const deck = fullDeck("classic");
    const a = deck[4]!;
    const b = deck[40]!;
    const third = completeCard(a, b);
    expect(completeCard(b, a)).toEqual(third);
    expect(isSet([a, b, third])).toBe(true);
    expect(completeCard(a, third)).toEqual(b);
    expect(deck.map(cardKey)).toContain(cardKey(third));
  });
});

describe("deck generation", () => {
  it("builds the classic 81-card deck once each", () => {
    const deck = fullDeck("classic");
    expect(deck).toHaveLength(SET_MODES.classic.deckSize);
    expect(new Set(deck.map(cardKey)).size).toBe(81);
    expect(deck[0]).toEqual([0, 0, 0, 0]);
    expect(deck[80]).toEqual([2, 2, 2, 2]);
    for (const card of deck) {
      expect(card.every((value) => value === 0 || value === 1 || value === 2)).toBe(true);
    }
  });

  it("builds the junior deck from solid cards only", () => {
    const deck = fullDeck("junior");
    expect(deck).toHaveLength(27);
    expect(deck.every((card) => card[3] === 0)).toBe(true);
    expect(new Set(deck.map(cardKey)).size).toBe(27);
    expect(sortedKeys(deck)).toEqual(
      sortedKeys(fullDeck("classic").filter((card) => card[3] === 0)),
    );
  });

  it("shuffles a permutation and keeps a fixed random stream stable", () => {
    expect(sortedKeys(createDeck("classic", () => 0))).toEqual(sortedKeys(fullDeck("classic")));
    expect(createDeck("classic", () => 0.999999)).toEqual(fullDeck("classic"));
    expect(createDeck("classic", () => 0).map(cardKey).join("|")).not.toBe(
      createDeck("classic", () => 0.999999).map(cardKey).join("|"),
    );
    expect(shuffle([1, 2, 3, 4], () => 0)).toEqual([2, 3, 4, 1]);
    expect(shuffle([1, 2, 3, 4], () => 1)).toEqual([1, 2, 3, 4]);
    const once = createDeck("junior", () => 0.25);
    const twice = createDeck("junior", () => 0.25);
    expect(twice).toEqual(once);
  });

  it("deals 12 classic cards or 9 junior cards and leaves the rest in the deck", () => {
    const classic = openTable("classic", () => 0.999999);
    expect(classic.board).toEqual(fullDeck("classic").slice(0, 12));
    expect(classic.deck).toHaveLength(69);
    const junior = openTable("junior", () => 0.999999);
    expect(junior.board).toHaveLength(9);
    expect(junior.deck).toHaveLength(18);
    expect([...junior.board, ...junior.deck]).toEqual(fullDeck("junior"));
  });
});

describe("table rules", () => {
  const deck = fullDeck("classic");

  it("finds the only set on a board and ignores a set-free board", () => {
    const board: SetCard[] = [
      [0, 0, 0, 0],
      [1, 0, 1, 0],
      [2, 0, 2, 0],
      [0, 1, 2, 1],
    ];
    expect(findSetIndexes(board)).toEqual([[0, 1, 2]]);
    expect(hasSet(board.slice(0, 2).concat(board.slice(3)))).toBe(false);
    expect(hintCards(board, 1)).toEqual([0]);
    expect(hintCards(board, 3)).toEqual([0, 1, 2]);
    expect(hintCards(board.slice(3), 2)).toEqual([]);
  });

  it("replaces a set on a 12-card table and shrinks a crowded one", () => {
    const table: Table = { board: deck.slice(0, 12), deck: deck.slice(12) };
    const next = playSet(table, [0, 5, 11], 12);
    expect(next.board).toHaveLength(12);
    expect(next.deck).toHaveLength(66);
    expect(next.board.slice(0, 9).map(cardKey)).toEqual(
      deck
        .slice(0, 12)
        .filter((_, index) => index !== 0 && index !== 5 && index !== 11)
        .map(cardKey),
    );
    expect(next.board.slice(9)).toEqual(deck.slice(12, 15));

    const crowded: Table = { board: deck.slice(0, 15), deck: deck.slice(15) };
    const shrunk = playSet(crowded, [1, 2, 3], 12);
    expect(shrunk.board).toHaveLength(12);
    expect(shrunk.deck).toHaveLength(66);
    expect(shrunk.board).toEqual(deck.slice(0, 15).filter((_, index) => ![1, 2, 3].includes(index)));
  });

  it("draws only what the deck has left", () => {
    const table: Table = { board: deck.slice(0, 12), deck: deck.slice(12, 14) };
    const next = playSet(table, [0, 1, 2], 12);
    expect(next.board).toHaveLength(11);
    expect(next.deck).toEqual([]);
    const grown = dealMore({ board: deck.slice(0, 12), deck: deck.slice(12, 14) }, 3);
    expect(grown.board).toHaveLength(14);
    expect(grown.deck).toEqual([]);
    expect(dealMore(grown, 3)).toBe(grown);
  });

  it("ends only when the deck is empty and no set remains", () => {
    expect(hasSet(deck.slice(0, 3))).toBe(true);
    expect(isDealOver({ board: deck.slice(0, 3), deck: [] })).toBe(false);
    expect(isDealOver({ board: [deck[0]!], deck: [] })).toBe(true);
    expect(isDealOver({ board: [deck[0]!], deck: [deck[1]!] })).toBe(false);
  });

  it("plays out a shuffled deck without duplicating or dropping a card", () => {
    for (const mode of ["classic", "junior"] as const) {
      let table = openTable(mode, () => 0.37);
      const opening = [...table.board, ...table.deck].map(cardKey);
      const rules = SET_MODES[mode];
      let steps = 0;
      while (!isDealOver(table)) {
        const set = findSetIndexes(table.board)[0];
        table = set ? playSet(table, set, rules.dealSize) : dealMore(table, rules.addCount);
        steps += 1;
        expect(steps).toBeLessThan(80);
      }
      expect(table.deck).toEqual([]);
      expect(hasSet(table.board)).toBe(false);
      expect((rules.deckSize - table.board.length) % 3).toBe(0);
      const left = table.board.map(cardKey);
      expect(new Set(left).size).toBe(left.length);
      for (const key of left) expect(opening).toContain(key);
    }
  });

  it("refuses a set that is not three on-board indexes", () => {
    const table = openTable("classic", () => 0);
    expect(() => playSet(table, [0, 0, 1], 12)).toThrow(/three distinct/);
    expect(() => playSet(table, [0, 1, 40], 12)).toThrow(/three distinct/);
  });
});

describe("labels, keys, and the logged payload", () => {
  it("names cards the way a screen reader should hear them", () => {
    expect(cardLabel([0, 0, 0, 0])).toBe("one red solid diamond");
    expect(cardLabel([1, 1, 1, 1])).toBe("two green striped ovals");
    expect(cardLabel([2, 2, 2, 2])).toBe("three purple open squiggles");
  });

  it("prints a unique key on every card of a full table", () => {
    const classic = Array.from({ length: 24 }, (_, index) => cardKeyCap(index, 4));
    expect(classic.every((key) => key != null)).toBe(true);
    expect(new Set(classic).size).toBe(24);
    expect(cardKeyCap(0, 4)).toBe("1");
    expect(cardKeyCap(4, 4)).toBe("q");
    expect(cardKeyCap(0, 3)).toBe("1");
    expect(cardKeyCap(3, 3)).toBe("q");
    expect(indexForCardKey("Q", 4, 12)).toBe(4);
    expect(indexForCardKey("m", 4, 12)).toBeNull();
    expect(cardKeyCap(40, 4)).toBeNull();
  });

  it("formats the clock and the pace", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(61000)).toBe("1:01");
    expect(formatClock(-20)).toBe("0:00");
    expect(formatClock(3_661_000)).toBe("1:01:01");
    expect(formatPace(4200, 1)).toBe("4.2s per set");
    expect(formatPace(20_000, 1)).toBe("20s per set");
    expect(formatPace(1000, 0)).toBe("no pace yet");
  });

  it("builds a claim payload and a no-set payload", () => {
    const board: SetCard[] = [
      [0, 0, 0, 0],
      [1, 0, 1, 0],
      [2, 0, 2, 0],
    ];
    const claim = buildMovePayload({
      mode: "classic",
      board,
      claim: [board[2]!, board[0]!, board[1]!],
      hintsUsed: 2,
      timedFrom: "set",
      msSinceLastSet: 1800.4,
    });
    expect(claim).toEqual({
      mode: "classic",
      kind: "claim",
      board,
      boardSize: 3,
      claim: [board[2], board[0], board[1]],
      relations: {
        number: "different",
        shape: "same",
        color: "different",
        shading: "same",
      },
      hintsUsed: 2,
      timedFrom: "set",
      msSinceLastSet: 1800,
      play: "classic",
    });
    expect(claim.board[0]).not.toBe(board[0]);

    const none = buildMovePayload({
      mode: "junior",
      board,
      claim: null,
      hintsUsed: -1,
      timedFrom: "added",
      msSinceLastSet: Number.NaN,
    });
    expect(none.kind).toBe("no-set");
    expect(none.claim).toBeNull();
    expect(none.relations).toBeNull();
    expect(none.hintsUsed).toBe(0);
    expect(none.msSinceLastSet).toBe(0);
    expect(none.boardSize).toBe(board.length);
    expect(none.play).toBe("classic");
    expect(none.drill).toBeUndefined();
    expect(JSON.parse(JSON.stringify(none))).toEqual(none);

    const practice = buildMovePayload({
      mode: "classic",
      board,
      claim: board,
      hintsUsed: 0,
      timedFrom: "deal",
      msSinceLastSet: 1000,
      play: "practice",
      drill: "sdds",
    });
    expect(practice.play).toBe("practice");
    expect(practice.drill).toBe("SDDS");
  });
});
