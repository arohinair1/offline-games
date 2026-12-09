import { describe, expect, it } from "vitest";
import type { GameStatsAnalyzer } from "../games/types";
import { parityCalls } from "../games/parity/stats";
import { setPatternAnalyzer } from "./analyzers/set";
import { analyzersFor, builtinAnalyzers, mergeAnalyzers, runAnalyzers, statsViewFor } from "./extensions";

describe("stats extensions", () => {
  it("uses a game analyzer and fills in built-ins the game did not replace", () => {
    const custom: GameStatsAnalyzer = {
      id: "set-patterns",
      title: "Custom sets",
      analyze: () => null,
    };
    expect(mergeAnalyzers([custom], builtinAnalyzers, "set").map((analyzer) => analyzer.title)).toEqual([
      "Custom sets",
    ]);
    expect(mergeAnalyzers(undefined, builtinAnalyzers, "zetamac").map((analyzer) => analyzer.id)).toEqual([
      "zetamac-facts",
    ]);
    expect(mergeAnalyzers([custom], builtinAnalyzers, "zetamac").map((analyzer) => analyzer.id)).toEqual([
      "set-patterns",
      "zetamac-facts",
    ]);
  });

  it("reads Parity from the registry and Set from the built-in list", () => {
    expect(analyzersFor("parity").map((analyzer) => analyzer.id)).toEqual(["parity-calls"]);
    expect(analyzersFor("set").map((analyzer) => analyzer.id)).toEqual(["set-patterns"]);
    expect(analyzersFor("set")[0]).toBe(setPatternAnalyzer);
    expect(statsViewFor("parity")).toBeUndefined();
  });

  it("drops analyzers that throw or return nothing", () => {
    const boom: GameStatsAnalyzer = {
      id: "boom",
      title: "Boom",
      analyze() {
        throw new Error("nope");
      },
    };
    const empty: GameStatsAnalyzer = {
      id: "empty",
      title: "Empty",
      analyze: () => ({ metrics: [] }),
    };
    const ran = runAnalyzers([boom, empty, parityCalls], {
      sessions: [],
      moves: [
        {
          id: "m",
          sessionId: "s",
          gameId: "parity",
          at: 1,
          durationMs: 100,
          correct: true,
          payload: { n: 2, choice: "even" },
        },
      ],
    });
    expect(ran.map((item) => item.analyzer.id)).toEqual(["parity-calls"]);
  });
});
