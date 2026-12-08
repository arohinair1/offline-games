import { deleteDB, openDB, type DBSchema, type IDBPDatabase } from "idb";
import { StatsError } from "./errors";
import type { Move, Session } from "./types";

export const STATS_DB_NAME = "aloft";

/**
 * IndexedDB schema version.
 * To migrate: bump this number and add an `if (oldVersion < N)` block below.
 * Do not rewrite the meaning of an existing field without a backfill in that block.
 */
export const STATS_DB_VERSION = 1;

interface AloftDB extends DBSchema {
  sessions: {
    key: string;
    value: Session;
    indexes: {
      "by-game": string;
      "by-startedAt": number;
      "by-game-startedAt": [string, number];
    };
  };
  moves: {
    key: string;
    value: Move;
    indexes: {
      "by-session": string;
      "by-game": string;
      "by-at": number;
      "by-game-at": [string, number];
      "by-session-at": [string, number];
    };
  };
}

let dbPromise: Promise<IDBPDatabase<AloftDB>> | null = null;

export function openStatsDb(): Promise<IDBPDatabase<AloftDB>> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new StatsError("IndexedDB is not available in this browser", "invalid"));
  }
  if (!dbPromise) {
    dbPromise = openDB<AloftDB>(STATS_DB_NAME, STATS_DB_VERSION, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          const sessions = db.createObjectStore("sessions", { keyPath: "id" });
          sessions.createIndex("by-game", "gameId");
          sessions.createIndex("by-startedAt", "startedAt");
          sessions.createIndex("by-game-startedAt", ["gameId", "startedAt"]);

          const moves = db.createObjectStore("moves", { keyPath: "id" });
          moves.createIndex("by-session", "sessionId");
          moves.createIndex("by-game", "gameId");
          moves.createIndex("by-at", "at");
          moves.createIndex("by-game-at", ["gameId", "at"]);
          moves.createIndex("by-session-at", ["sessionId", "at"]);
        }
        // Version 2 example (do not enable until the schema actually changes):
        // if (oldVersion < 2) {
        //   const moves = transaction.objectStore("moves");
        //   moves.createIndex("by-correct", "correct");
        // }
      },
    }).catch((error: unknown) => {
      dbPromise = null;
      throw error;
    });
  }
  return dbPromise;
}

/** Closes and deletes the database. Used by tests; not part of the game API. */
export async function deleteStatsDb(): Promise<void> {
  const pending = dbPromise;
  dbPromise = null;
  if (pending) {
    const db = await pending.catch(() => null);
    db?.close();
  }
  await deleteDB(STATS_DB_NAME);
}

export type { AloftDB };
