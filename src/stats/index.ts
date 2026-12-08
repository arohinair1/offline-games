export { nowEpochMs } from "./clock";
export { StatsError, type StatsErrorCode } from "./errors";
export { STATS_DB_NAME, STATS_DB_VERSION } from "./db";
export type { GameMovePayloads } from "#aloft/stats-payloads";
export {
  countMoves,
  countSessions,
  endSession,
  getSession,
  getSessionMoves,
  isGameMove,
  listMoves,
  listSessions,
  recordMove,
  startSession,
  type RecordMoveInput,
  type StartSessionInput,
} from "./api";
export { exportStats, exportStatsJson, importStats, type ImportOptions } from "./export";
export { requestPersistentStorage } from "./persist";
export { useGameSession, type GameSessionMove } from "./useGameSession";
export {
  STATS_FORMAT,
  STATS_FORMAT_VERSION,
  type ImportResult,
  type JsonValue,
  type Move,
  type MoveQuery,
  type PersistentStorageStatus,
  type Session,
  type SessionQuery,
  type StatsArchive,
  type TimeQuery,
} from "./types";
