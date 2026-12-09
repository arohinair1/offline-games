import { nowEpochMs } from "./clock";
import { STATS_DB_VERSION, openStatsDb } from "./db";
import { StatsError } from "./errors";
import {
  STATS_FORMAT,
  STATS_FORMAT_VERSION,
  type ImportResult,
  type StatsArchive,
} from "./types";
import { assertMove, assertSession, assertUniqueIds, isRecord } from "./validate";

export interface ImportOptions {
  /** `merge` upserts by id. `replace` drops local sessions and moves first. */
  mode?: "merge" | "replace";
}

/**
 * Full on-device log as a versioned JSON document.
 * The stats dashboard should download this string. Do not invent a second format.
 */
export async function exportStats(): Promise<StatsArchive> {
  const db = await openStatsDb();
  const [sessions, moves] = await Promise.all([db.getAll("sessions"), db.getAll("moves")]);
  return {
    format: STATS_FORMAT,
    formatVersion: STATS_FORMAT_VERSION,
    exportedAt: nowEpochMs(),
    schemaVersion: STATS_DB_VERSION,
    sessions,
    moves,
  };
}

export async function exportStatsJson(): Promise<string> {
  return JSON.stringify(await exportStats(), null, 2);
}

export async function importStats(data: unknown, options?: ImportOptions): Promise<ImportResult> {
  const mode = options?.mode ?? "merge";
  if (mode !== "merge" && mode !== "replace") {
    throw new StatsError("Import mode must be merge or replace", "invalid");
  }
  const archive = parseArchive(data);
  const known = new Map(archive.sessions.map((session) => [session.id, session.gameId]));

  for (const move of archive.moves) {
    const gameId = known.get(move.sessionId);
    if (gameId !== undefined && gameId !== move.gameId) {
      throw new StatsError(`Move ${move.id} gameId does not match its session`, "invalid");
    }
    if (mode === "replace" && gameId === undefined) {
      throw new StatsError(`Move ${move.id} references missing session ${move.sessionId}`, "invalid");
    }
  }

  const db = await openStatsDb();
  const tx = db.transaction(["sessions", "moves"], "readwrite");
  try {
    if (mode === "replace") {
      await tx.objectStore("sessions").clear();
      await tx.objectStore("moves").clear();
    } else {
      for (const move of archive.moves) {
        if (known.has(move.sessionId)) continue;
        const existing = await tx.objectStore("sessions").get(move.sessionId);
        if (!existing) {
          throw new StatsError(`Move ${move.id} references missing session ${move.sessionId}`, "invalid");
        }
        if (existing.gameId !== move.gameId) {
          throw new StatsError(`Move ${move.id} gameId does not match its session`, "invalid");
        }
      }
    }
    for (const session of archive.sessions) {
      await tx.objectStore("sessions").put(session);
    }
    for (const move of archive.moves) {
      await tx.objectStore("moves").put(move);
    }
    await tx.done;
  } catch (error) {
    try {
      tx.abort();
    } catch {
      // The transaction is already aborting.
    }
    try {
      await tx.done;
    } catch {
      // Abort rejects the transaction; that rejection is the one we just threw.
    }
    throw error;
  }

  return { mode, sessions: archive.sessions.length, moves: archive.moves.length };
}

function parseArchive(data: unknown): StatsArchive {
  if (!isRecord(data)) throw new StatsError("Archive must be an object", "invalid");
  if (data.format !== STATS_FORMAT) {
    throw new StatsError(`Archive format must be ${STATS_FORMAT}`, "invalid");
  }
  if (data.formatVersion !== STATS_FORMAT_VERSION) {
    throw new StatsError(
      `This build reads ${STATS_FORMAT} version ${STATS_FORMAT_VERSION} only`,
      "unsupported-version",
    );
  }
  if (!Array.isArray(data.sessions) || !Array.isArray(data.moves)) {
    throw new StatsError("Archive sessions and moves must be arrays", "invalid");
  }
  const sessions = data.sessions.map((session) => assertSession(session));
  const moves = data.moves.map((move) => assertMove(move));
  assertUniqueIds(sessions.map((session) => session.id), "session");
  assertUniqueIds(moves.map((move) => move.id), "move");
  if (
    data.schemaVersion !== undefined &&
    (typeof data.schemaVersion !== "number" ||
      !Number.isInteger(data.schemaVersion) ||
      data.schemaVersion < 1)
  ) {
    throw new StatsError("schemaVersion must be a positive integer", "invalid");
  }
  const exportedAt = typeof data.exportedAt === "number" && Number.isFinite(data.exportedAt) ? data.exportedAt : 0;
  const schemaVersion =
    typeof data.schemaVersion === "number" ? data.schemaVersion : STATS_DB_VERSION;
  return {
    format: STATS_FORMAT,
    formatVersion: STATS_FORMAT_VERSION,
    exportedAt,
    schemaVersion,
    sessions,
    moves,
  };
}
