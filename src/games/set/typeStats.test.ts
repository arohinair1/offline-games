import { describe, expect, it } from "vitest";
import type { Move, Session } from "../../stats/types";
import { cardKey } from "./logic";
import { generatedExample, patternFromCode } from "./patterns";
import type { SetCard, SetMovePayload, SetRelations } from "./payload";
import { buildTypeCatalog, describePracticeRound, formatFindTime } from "./typeStats";

const allDifferent = patternFromCode("DDDD")!;
const shapesAndColors = patternFromCode("SDDS")!;
const onlyNumber = patternFromCode("DSSS")!;
const colorsAndShading = patternFromCode("SSDD")!;

function session(id: string, play: "classic" | "practice" = "classic"): Session {
  return {
    id,
    gameId: "set",
    startedAt: 1,
    endedAt: 2,
    durationMs: 1,
    meta: { mode: "classic", deckSize: 81, dealSize: 12, play },
  };
}

function found(
  id: string,
  durationMs: number,
  relations: SetRelations,
  options: { play?: "classic" | "practice"; at?: number; claim?: [SetCard, SetCard, SetCard] | null; sessionId?: string; hintsUsed?: number } = {},
): Move {
  const claim = options.claim === undefined ? generatedExample(relationsToPattern(relations)) : options.claim;
  const payload: SetMovePayload = {
    mode: "classic",
    kind: "claim",
    board: claim ?? [],
    boardSize: 12,
    claim,
    relations,
    hintsUsed: options.hintsUsed ?? 0,
    timedFrom: "deal",
    msSinceLastSet: durationMs,
    play: options.play ?? "classic",
  };
  return {
    id,
    sessionId: options.sessionId ?? "s",
    gameId: "set",
    at: options.at ?? durationMs,
    durationMs,
    correct: true,
    payload,
  };
}

function relationsToPattern(relations: SetRelations) {
  return {
    number: relations.number === "different" ? "different" : "same",
    shape: relations.shape === "different" ? "different" : "same",
    color: relations.color === "different" ? "different" : "same",
    shading: relations.shading === "different" ? "different" : "same",
  } as const;
}

function relationsOf(code: string): SetRelations {
  const pattern = patternFromCode(code)!;
  return pattern;
}

function repeats(code: string, durations: number[], play: "classic" | "practice" = "classic", at = 1): Move[] {
  return durations.map((durationMs, index) =>
    found(`${code}-${play}-${index}`, durationMs, relationsOf(code), { play, at: at + index }),
  );
}

describe("type catalog", () => {
  it("ranks only types with at least three classic finds", () => {
    const catalog = buildTypeCatalog({
      sessions: [session("s")],
      moves: [
        ...repeats("DDDD", [2000, 2200, 1800]),
        ...repeats("SDDS", [9000, 8000]),
      ],
    });
    expect(catalog.ranked.map((type) => type.code)).toEqual(["DDDD"]);
    expect(catalog.easiest?.label).toBe("All four different");
    expect(catalog.weakest?.code).toBe("DDDD");
    const partial = catalog.types.find((type) => type.code === "SDDS");
    expect(partial?.ranked).toBe(false);
    expect(partial?.classicCount).toBe(2);
    expect(partial?.classicMean).toBe(8500);
    expect(catalog.insight).toMatch(/only type with at least 3 finds/);
  });

  it("keeps practice finds out of the classic ranking and reports the gap", () => {
    const catalog = buildTypeCatalog({
      sessions: [session("s"), session("p", "practice")],
      moves: [
        ...repeats("DDDD", [3000, 3000, 3000]),
        ...repeats("DSSS", [9000, 9000, 9000]),
        ...repeats("DSSS", [4000, 4000, 4000], "practice", 50),
        ...repeats("DDDD", [1000, 1000, 1000], "practice", 80),
      ],
    });
    expect(catalog.easiest?.code).toBe("DDDD");
    expect(catalog.hardest?.code).toBe("DSSS");
    expect(catalog.easiest?.classicMean).toBe(3000);
    expect(catalog.types.find((type) => type.code === "DSSS")?.practiceMean).toBe(4000);
    expect(catalog.insight).toMatch(/how many traits differ/);
    expect(catalog.insight).toMatch(/Practice on "Different numbers, same shape, same color, same shading" is faster/);
  });

  it("treats a move as practice when the session says so, even without a payload tag", () => {
    const move = found("hidden", 1000, relationsOf("DDDD"), { sessionId: "drill" });
    delete (move.payload as SetMovePayload).play;
    const catalog = buildTypeCatalog({
      sessions: [session("drill", "practice")],
      moves: [move, ...repeats("SDDS", [5000, 5000, 5000])],
    });
    expect(catalog.easiest?.code).toBe("SDDS");
    expect(catalog.types.find((type) => type.code === "DDDD")?.classicCount).toBe(0);
    expect(catalog.types.find((type) => type.code === "DDDD")?.practiceCount).toBe(1);
  });

  it("uses a found set from history, and a generated one when there is none", () => {
    const claim: [SetCard, SetCard, SetCard] = [
      [2, 0, 0, 1],
      [2, 1, 1, 1],
      [2, 2, 2, 1],
    ];
    const catalog = buildTypeCatalog({
      sessions: [],
      moves: [found("own", 4000, relationsOf("SDDS"), { claim, at: 20 })],
    });
    const seen = catalog.types.find((type) => type.code === "SDDS");
    expect(seen?.exampleSource).toBe("history");
    expect(seen?.example?.map(cardKey)).toEqual(claim.map(cardKey));
    const unseen = catalog.types.find((type) => type.code === "DDDD");
    expect(unseen?.exampleSource).toBe("generated");
    expect(unseen?.example).toEqual(generatedExample(allDifferent));
    const impossible = catalog.types.find((type) => type.code === "SSSS");
    expect(impossible?.playable).toBe(false);
    expect(impossible?.example?.[0]).toEqual(impossible?.example?.[1]);
  });

  it("says which traits differ when types with the same count are far apart", () => {
    const catalog = buildTypeCatalog({
      sessions: [],
      moves: [
        ...repeats("SDDS", [3000, 3000, 3000, 3000]),
        ...repeats("SSDD", [9000, 9000, 9000, 9000]),
        ...repeats("DDDD", [6000, 6000, 6000]),
      ],
    });
    expect(catalog.insight).toMatch(/Which traits differ matters more than how many/);
    expect(catalog.insight).toMatch(/Different shapes, different colors, same number, same shading/);
    expect(catalog.easiest?.code).toBe("SDDS");
    expect(catalog.hardest?.code).toBe("SSDD");
    expect(shapesAndColors).toBeTruthy();
    expect(colorsAndShading).toBeTruthy();
    expect(onlyNumber).toBeTruthy();
  });

  it("describes a practice round against classic history", () => {
    expect(
      describePracticeRound({
        roundMeanMs: 4200,
        classicMeanMs: 9000,
        classicCount: 12,
        priorPracticeMeanMs: null,
        priorPracticeCount: 0,
      }),
    ).toBe(
      "This round averaged 4.2 s. That's 4.8 s faster than classic and junior games (9.0 s over 12 sets).",
    );
    expect(
      describePracticeRound({
        roundMeanMs: 8000,
        classicMeanMs: null,
        classicCount: 0,
        priorPracticeMeanMs: 6000,
        priorPracticeCount: 4,
      }),
    ).toMatch(/No classic or junior sets of this type yet/);
    expect(formatFindTime(800)).toBe("800 ms");
  });
});
