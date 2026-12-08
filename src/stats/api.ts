import type { GameMovePayloads } from "#aloft/stats-payloads";
import { nowEpochMs } from "./clock";
import { openStatsDb } from "./db";
import { StatsError } from "./errors";
import type { Move, MoveQuery, Session, SessionQuery } from "./types";
import {
  assertCorrect,
  assertDuration,
  assertGameId,
  assertId,
  assertJsonValue,
  assertTimestamp,
} from "./validate";

const MIN_TIME = Number.MIN_SAFE_INTEGER;
const MAX_TIME = Number.MAX_SAFE_INTEGER;

export interface StartSessionInput<G extends keyof GameMovePayloads & string> {
  gameId: G;
  /** JSON-compatible settings for this sitting. Checked at runtime. */
  meta?: unknown;
  /** Override the clock. Omit during play; set it when restoring or in tests. */
  startedAt?: number;
}

export async function startSession<G extends keyof GameMovePayloads & string>(
  input: StartSessionInput<G>,
): Promise<Session> {
  assertGameId(input.gameId);
  const meta: unknown = input.meta === undefined ? null : input.meta;
  assertJsonValue(meta, "meta");
  if (input.startedAt !== undefined) assertTimestamp(input.startedAt, "startedAt");

  const session: Session = {
    id: crypto.randomUUID(),
    gameId: input.gameId,
    startedAt: input.startedAt ?? nowEpochMs(),
    endedAt: null,
    durationMs: null,
    meta,
  };
  const db = await openStatsDb();
  await db.put("sessions", session);
  return session;
}

/** Marks a session ended. Calling it again returns the existing record. */
export async function endSession(sessionId: string): Promise<Session> {
  assertId(sessionId, "sessionId");
  const db = await openStatsDb();
  const tx = db.transaction("sessions", "readwrite");
  const existing = await tx.store.get(sessionId);
  if (!existing) throw new StatsError(`No session ${sessionId}`, "not-found");
  if (existing.endedAt != null) {
    await tx.done;
    return existing;
  }
  const endedAt = nowEpochMs();
  const next: Session = {
    ...existing,
    endedAt,
    durationMs: Math.max(0, endedAt - existing.startedAt),
  };
  await tx.store.put(next);
  await tx.done;
  return next;
}

export interface RecordMoveInput<G extends keyof GameMovePayloads & string> {
  sessionId: string;
  gameId: G;
  at: number;
  durationMs: number;
  correct: boolean | null;
  payload: GameMovePayloads[G];
}

export async function recordMove<G extends keyof GameMovePayloads & string>(
  input: RecordMoveInput<G>,
): Promise<Move<GameMovePayloads[G]>> {
  assertId(input.sessionId, "sessionId");
  assertGameId(input.gameId);
  assertTimestamp(input.at, "at");
  const durationMs = assertDuration(input.durationMs);
  const correct = assertCorrect(input.correct);
  const payload: unknown = input.payload;
  assertJsonValue(payload, "payload");

  const db = await openStatsDb();
  const tx = db.transaction(["sessions", "moves"], "readwrite");
  const session = await tx.objectStore("sessions").get(input.sessionId);
  if (!session || session.gameId !== input.gameId) {
    await tx.done;
    if (!session) throw new StatsError(`No session ${input.sessionId}`, "not-found");
    throw new StatsError("Move gameId does not match the session", "conflict");
  }
  const move: Move<GameMovePayloads[G]> = {
    id: crypto.randomUUID(),
    sessionId: input.sessionId,
    gameId: input.gameId,
    at: input.at,
    durationMs,
    correct,
    payload: input.payload,
  };
  await tx.objectStore("moves").put(move);
  await tx.done;
  return move;
}

export async function getSession(sessionId: string): Promise<Session | undefined> {
  assertId(sessionId, "sessionId");
  const db = await openStatsDb();
  return db.get("sessions", sessionId);
}

export function isGameMove<G extends keyof GameMovePayloads & string>(
  move: Move,
  gameId: G,
): move is Move<GameMovePayloads[G]> & { gameId: G } {
  return move.gameId === gameId;
}

export async function listSessions(query: SessionQuery = {}): Promise<Session[]> {
  const { limit, order, from, to } = normalizeTime(query, "desc");
  if (limit === 0 || (from != null && to != null && from > to)) return [];
  if (query.gameId !== undefined) assertGameId(query.gameId);

  const db = await openStatsDb();
  const tx = db.transaction("sessions");
  const direction = order === "asc" ? "next" : "prev";
  const index = query.gameId
    ? tx.store.index("by-game-startedAt")
    : tx.store.index("by-startedAt");
  const range = query.gameId
    ? IDBKeyRange.bound([query.gameId, from ?? MIN_TIME], [query.gameId, to ?? MAX_TIME])
    : from == null && to == null
      ? undefined
      : IDBKeyRange.bound(from ?? MIN_TIME, to ?? MAX_TIME);

  const rows: Session[] = [];
  let cursor = await index.openCursor(range, direction);
  while (cursor) {
    rows.push(cursor.value);
    if (limit != null && rows.length >= limit) break;
    cursor = await cursor.continue();
  }
  return rows;
}

export async function listMoves(query: MoveQuery = {}): Promise<Move[]> {
  const { limit, order, from, to } = normalizeTime(query, "desc");
  if (limit === 0 || (from != null && to != null && from > to)) return [];
  if (query.gameId !== undefined) assertGameId(query.gameId);
  if (query.sessionId !== undefined) assertId(query.sessionId, "sessionId");
  if (query.correct !== undefined) assertCorrect(query.correct);

  const db = await openStatsDb();
  const tx = db.transaction("moves");
  const direction = order === "asc" ? "next" : "prev";

  let range: IDBKeyRange | undefined;
  const index = query.sessionId
    ? tx.store.index("by-session-at")
    : query.gameId
      ? tx.store.index("by-game-at")
      : tx.store.index("by-at");

  if (query.sessionId) {
    range = IDBKeyRange.bound(
      [query.sessionId, from ?? MIN_TIME],
      [query.sessionId, to ?? MAX_TIME],
    );
  } else if (query.gameId) {
    range = IDBKeyRange.bound([query.gameId, from ?? MIN_TIME], [query.gameId, to ?? MAX_TIME]);
  } else if (from != null || to != null) {
    range = IDBKeyRange.bound(from ?? MIN_TIME, to ?? MAX_TIME);
  }

  const rows: Move[] = [];
  let cursor = await index.openCursor(range, direction);
  while (cursor) {
    const move = cursor.value;
    const gameOk = query.gameId === undefined || move.gameId === query.gameId;
    const correctOk = query.correct === undefined || move.correct === query.correct;
    if (gameOk && correctOk) {
      rows.push(move);
      if (limit != null && rows.length >= limit) break;
    }
    cursor = await cursor.continue();
  }
  return rows;
}

/** Moves in a session, oldest first, so a dashboard can replay them. */
export async function getSessionMoves(sessionId: string): Promise<Move[]> {
  return listMoves({ sessionId, order: "asc" });
}

export async function countSessions(query?: SessionQuery): Promise<number> {
  if (!hasQuery(query)) {
    const db = await openStatsDb();
    return db.count("sessions");
  }
  return (await listSessions(query)).length;
}

export async function countMoves(query?: MoveQuery): Promise<number> {
  if (!hasQuery(query)) {
    const db = await openStatsDb();
    return db.count("moves");
  }
  return (await listMoves(query)).length;
}

function hasQuery(query: object | undefined): query is object {
  if (!query) return false;
  return Object.values(query).some((value) => value !== undefined);
}

function normalizeTime(
  query: { from?: number; to?: number; limit?: number; order?: "asc" | "desc" },
  fallback: "asc" | "desc",
): { from?: number; to?: number; limit?: number; order: "asc" | "desc" } {
  if (query.from !== undefined) assertTimestamp(query.from, "from");
  if (query.to !== undefined) assertTimestamp(query.to, "to");
  if (query.order !== undefined && query.order !== "asc" && query.order !== "desc") {
    throw new StatsError("order must be asc or desc", "invalid");
  }
  if (query.limit !== undefined && (!Number.isInteger(query.limit) || query.limit < 0)) {
    throw new StatsError("limit must be a non-negative integer", "invalid");
  }
  return {
    from: query.from,
    to: query.to,
    limit: query.limit,
    order: query.order ?? fallback,
  };
}
