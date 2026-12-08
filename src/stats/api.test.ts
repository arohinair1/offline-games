import { describe, expect, it } from "vitest";
import {
  countMoves,
  countSessions,
  endSession,
  getSession,
  getSessionMoves,
  listMoves,
  listSessions,
  recordMove,
  startSession,
} from "./api";
import { openStatsDb, STATS_DB_VERSION } from "./db";
import { StatsError } from "./errors";
import { exportStats, exportStatsJson, importStats } from "./export";

const even = { n: 2, choice: "even" as const };
const oddWrong = { n: 3, choice: "even" as const };

describe("stats log", () => {
  it("opens schema version 1 with the query indexes", async () => {
    const db = await openStatsDb();
    expect(db.version).toBe(STATS_DB_VERSION);
    const names = [...db.transaction("moves").store.indexNames];
    expect(names).toEqual(
      expect.arrayContaining(["by-game", "by-at", "by-game-at", "by-session-at"]),
    );
  });

  it("starts a session, records moves, and ends it once", async () => {
    const session = await startSession({ gameId: "parity", meta: { rounds: 8 } });
    expect(session.endedAt).toBeNull();
    expect(session.meta).toEqual({ rounds: 8 });

    const move = await recordMove({
      sessionId: session.id,
      gameId: "parity",
      at: 1_700_000_000_000.5,
      durationMs: 842.2,
      correct: true,
      payload: even,
    });
    expect(move.payload).toEqual(even);
    expect(move.durationMs).toBe(842.2);

    const ended = await endSession(session.id);
    expect(ended.endedAt).not.toBeNull();
    expect(ended.durationMs).toBeGreaterThanOrEqual(0);
    const again = await endSession(session.id);
    expect(again.endedAt).toBe(ended.endedAt);

    const stored = await getSession(session.id);
    expect(stored?.id).toBe(session.id);
    expect(await getSessionMoves(session.id)).toEqual([move]);
  });

  it("rejects a move that does not belong to the session", async () => {
    await expect(
      recordMove({
        sessionId: "missing-session",
        gameId: "parity",
        at: 10,
        durationMs: 1,
        correct: false,
        payload: oddWrong,
      }),
    ).rejects.toMatchObject({ code: "not-found" });

    const session = await startSession({ gameId: "parity" });
    await importStats(
      {
        format: "aloft-stats",
        formatVersion: 1,
        exportedAt: 1,
        schemaVersion: 1,
        sessions: [
          {
            id: "other-session",
            gameId: "other-game",
            startedAt: 50,
            endedAt: null,
            durationMs: null,
            meta: null,
          },
        ],
        moves: [],
      },
      { mode: "merge" },
    );
    await expect(
      recordMove({
        sessionId: "other-session",
        gameId: "parity",
        at: 60,
        durationMs: 1,
        correct: null,
        payload: even,
      }),
    ).rejects.toBeInstanceOf(StatsError);

    expect(session.gameId).toBe("parity");
    await expect(
      recordMove({
        sessionId: session.id,
        gameId: "parity",
        at: 10,
        durationMs: -1,
        correct: true,
        payload: even,
      }),
    ).rejects.toMatchObject({ code: "invalid" });
  });

  it("queries sessions and moves by game, session, time, correctness, and limit", async () => {
    const first = await startSession({ gameId: "parity", startedAt: 1_000 });
    const second = await startSession({ gameId: "parity", startedAt: 3_000 });
    await startSession({ gameId: "parity", startedAt: 2_000 });

    expect((await listSessions({ gameId: "parity" })).map((session) => session.startedAt)).toEqual([
      3_000, 2_000, 1_000,
    ]);
    expect(
      (await listSessions({ gameId: "parity", order: "asc", limit: 2 })).map(
        (session) => session.startedAt,
      ),
    ).toEqual([1_000, 2_000]);
    expect((await listSessions({ from: 1_500, to: 2_500 })).map((session) => session.startedAt)).toEqual([
      2_000,
    ]);

    await recordMove({
      sessionId: first.id,
      gameId: "parity",
      at: 1_500,
      durationMs: 40,
      correct: true,
      payload: even,
    });
    await recordMove({
      sessionId: first.id,
      gameId: "parity",
      at: 2_500,
      durationMs: 10,
      correct: false,
      payload: oddWrong,
    });
    await recordMove({
      sessionId: second.id,
      gameId: "parity",
      at: 3_200,
      durationMs: 15,
      correct: null,
      payload: { n: 4, choice: "odd" },
    });

    await importStats({
      format: "aloft-stats",
      formatVersion: 1,
      exportedAt: 1,
      schemaVersion: 1,
      sessions: [
        {
          id: "s-other",
          gameId: "other-game",
          startedAt: 5_000,
          endedAt: 5_100,
          durationMs: 100,
          meta: { source: "import" },
        },
      ],
      moves: [
        {
          id: "m-other",
          sessionId: "s-other",
          gameId: "other-game",
          at: 5_050,
          durationMs: 8,
          correct: true,
          payload: { tag: "imported" },
        },
      ],
    });

    expect(await countSessions()).toBe(4);
    expect(await countMoves()).toBe(4);
    expect(await countMoves({ gameId: "parity" })).toBe(3);
    expect((await listMoves({ gameId: "other-game" })).map((move) => move.id)).toEqual(["m-other"]);
    expect((await listMoves({ sessionId: first.id, order: "asc" })).map((move) => move.at)).toEqual([
      1_500, 2_500,
    ]);
    expect(await listMoves({ from: 2_000, to: 4_000, order: "asc" })).toHaveLength(2);
    expect(await listMoves({ correct: false })).toHaveLength(1);
    expect(await listMoves({ correct: null })).toHaveLength(1);
    expect(await listMoves({ gameId: "parity", limit: 0 })).toEqual([]);
    expect(second.id).not.toBe(first.id);
  });

  it("round-trips a JSON backup and can replace local data", async () => {
    const session = await startSession({ gameId: "parity", startedAt: 20 });
    await recordMove({
      sessionId: session.id,
      gameId: "parity",
      at: 25,
      durationMs: 5,
      correct: true,
      payload: even,
    });
    const archive = await exportStats();
    const json = JSON.parse(await exportStatsJson()) as typeof archive;
    expect(json.format).toBe("aloft-stats");
    expect(json.sessions).toHaveLength(1);

    await importStats(
      {
        format: "aloft-stats",
        formatVersion: 1,
        exportedAt: 1,
        schemaVersion: 1,
        sessions: [
          {
            id: "only",
            gameId: "other-game",
            startedAt: 1,
            endedAt: null,
            durationMs: null,
            meta: null,
          },
        ],
        moves: [],
      },
      { mode: "replace" },
    );
    expect(await countSessions()).toBe(1);
    expect(await countMoves()).toBe(0);
    expect((await getSession("only"))?.gameId).toBe("other-game");

    const merged = await importStats(archive, { mode: "merge" });
    expect(merged.sessions).toBe(1);
    expect(await countSessions()).toBe(2);
    expect((await getSessionMoves(session.id))[0]?.payload).toEqual(even);

    await expect(
      importStats({ format: "aloft-stats", formatVersion: 2, sessions: [], moves: [] }),
    ).rejects.toMatchObject({ code: "unsupported-version" });

    await expect(
      importStats({
        format: "aloft-stats",
        formatVersion: 1,
        sessions: [],
        moves: [
          {
            id: "orphan",
            sessionId: "missing",
            gameId: "parity",
            at: 1,
            durationMs: 1,
            correct: true,
            payload: even,
          },
        ],
      }),
    ).rejects.toMatchObject({ code: "invalid" });
  });
});
