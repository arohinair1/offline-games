import { describe, expect, it } from "vitest";
import type { Move, Session } from "../stats";
import { gameTrends, orderedGameIds, recentMoves, sessionsOverTime, totals } from "./overview";

function session(
  id: string,
  gameId: string,
  startedAt: number,
  durationMs = 60_000,
): Session {
  return {
    id,
    gameId,
    startedAt,
    endedAt: startedAt + durationMs,
    durationMs,
    meta: null,
  };
}

function move(
  id: string,
  sessionId: string,
  gameId: string,
  at: number,
  correct: boolean | null,
): Move {
  return {
    id,
    sessionId,
    gameId,
    at,
    durationMs: 100,
    correct,
    payload: null,
  };
}

describe("dashboard overview", () => {
  it("totals scored accuracy and time played", () => {
    const summary = totals(
      [session("a", "parity", 1, 30_000), session("b", "set", 2, 90_000)],
      [
        move("m1", "a", "parity", 1, true),
        move("m2", "a", "parity", 2, false),
        move("m3", "b", "set", 3, null),
      ],
    );
    expect(summary.sessions).toBe(2);
    expect(summary.moves).toBe(3);
    expect(summary.correct).toBe(1);
    expect(summary.scored).toBe(2);
    expect(summary.accuracy).toBe(0.5);
    expect(summary.playMs).toBe(120_000);
  });

  it("orders registry games before unknown ids", () => {
    const sessions = [session("z", "zetamac", 1), session("p", "parity", 2)];
    const moves = [move("s", "missing", "set", 3, true)];
    expect(orderedGameIds(sessions, moves, ["parity"])).toEqual(["parity", "set", "zetamac"]);
  });

  it("builds a per-session accuracy trend", () => {
    const sessions = [
      session("later", "parity", 50),
      session("earlier", "parity", 10),
    ];
    const moves = [
      move("a", "earlier", "parity", 11, true),
      move("b", "earlier", "parity", 12, false),
      move("c", "later", "parity", 51, true),
    ];
    const [trend] = gameTrends(sessions, moves, ["parity"]);
    expect(trend?.points).toEqual([0.5, 1]);
    expect(trend?.accuracy).toBeCloseTo(2 / 3);
    expect(trend?.sessions).toBe(2);
  });

  it("fills empty days and switches to weeks when the span is long", () => {
    const dec1 = Date.UTC(2026, 11, 1, 15);
    const dec3 = Date.UTC(2026, 11, 3, 15);
    const daily = sessionsOverTime(
      [session("a", "parity", dec1), session("b", "parity", dec1 + 1000), session("c", "set", dec3)],
      "UTC",
    );
    expect(daily.grain).toBe("day");
    expect(daily.points.map((point) => point.value)).toEqual([2, 0, 1]);
    expect(daily.points.map((point) => point.label)).toEqual(["Dec 1", "Dec 2", "Dec 3"]);

    const weekly = sessionsOverTime(
      [session("a", "parity", Date.UTC(2026, 0, 1, 12)), session("b", "parity", Date.UTC(2026, 2, 1, 12))],
      "UTC",
    );
    expect(weekly.grain).toBe("week");
    expect(weekly.points[0]?.value).toBe(1);
    expect(weekly.points.at(-1)?.value).toBe(1);
    expect(weekly.points.some((point) => point.value === 0)).toBe(true);
    expect(weekly.points.length).toBeGreaterThan(6);
  });

  it("returns the newest moves", () => {
    const moves = [move("old", "s", "parity", 1, true), move("new", "s", "parity", 5, false)];
    expect(recentMoves(moves, 1).map((item) => item.id)).toEqual(["new"]);
  });
});
