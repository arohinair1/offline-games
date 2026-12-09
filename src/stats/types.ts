export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };

/** One sitting of a game, from the moment play starts until it ends or the player leaves. */
export interface Session {
  id: string;
  gameId: string;
  /** Epoch ms. Fractional when the clock provides it. */
  startedAt: number;
  endedAt: number | null;
  /** Wall time from startedAt to endedAt. Null while the session is open. */
  durationMs: number | null;
  meta: JsonValue;
}

/**
 * One player action. `durationMs` is how long that action took (stimulus shown
 * to answer committed), measured with a monotonic clock. `at` is when it was
 * committed, on the same epoch clock as sessions.
 *
 * `TPayload` is the game's move type. The database stores it as JSON; writers
 * reject values that are not JSON.
 */
export interface Move<TPayload = unknown> {
  id: string;
  sessionId: string;
  gameId: string;
  at: number;
  durationMs: number;
  /** Null when the action is not scored. */
  correct: boolean | null;
  payload: TPayload;
}

export interface TimeQuery {
  /** Inclusive lower bound on the record's time field. */
  from?: number;
  /** Inclusive upper bound on the record's time field. */
  to?: number;
  limit?: number;
  order?: "asc" | "desc";
}

export interface SessionQuery extends TimeQuery {
  gameId?: string;
}

export interface MoveQuery extends TimeQuery {
  gameId?: string;
  sessionId?: string;
  /** When set, keep only moves with this correctness. `null` means unscored. */
  correct?: boolean | null;
}

export const STATS_FORMAT = "aloft-stats" as const;
export const STATS_FORMAT_VERSION = 1 as const;

/** JSON backup. `formatVersion` is the file contract; `schemaVersion` is the IndexedDB schema that wrote it. */
export interface StatsArchive {
  format: typeof STATS_FORMAT;
  formatVersion: typeof STATS_FORMAT_VERSION;
  exportedAt: number;
  schemaVersion: number;
  sessions: Session[];
  moves: Move[];
}

export interface ImportResult {
  mode: "merge" | "replace";
  sessions: number;
  moves: number;
}

export interface PersistentStorageStatus {
  supported: boolean;
  persisted: boolean;
}
