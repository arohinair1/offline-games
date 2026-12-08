import { StatsError } from "./errors";
import type { JsonValue, Move, Session } from "./types";

const GAME_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function assertJsonValue(value: unknown, path = "value"): asserts value is JsonValue {
  if (value === null || typeof value === "boolean" || typeof value === "string") return;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new StatsError(`${path} must be a finite number`, "invalid");
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertJsonValue(item, `${path}[${index}]`));
    return;
  }
  if (isRecord(value)) {
    for (const [key, item] of Object.entries(value)) {
      assertJsonValue(item, `${path}.${key}`);
    }
    return;
  }
  throw new StatsError(`${path} is not JSON data`, "invalid");
}

export function assertGameId(value: unknown): asserts value is string {
  if (typeof value !== "string" || value.length > 64 || !GAME_ID.test(value)) {
    throw new StatsError(
      "gameId must be kebab-case (lowercase letters, digits, hyphens) and at most 64 characters",
      "invalid",
    );
  }
}

export function assertId(value: unknown, label: string): asserts value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > 80) {
    throw new StatsError(`${label} must be a non-empty string up to 80 characters`, "invalid");
  }
}

export function assertTimestamp(value: unknown, label: string): asserts value is number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new StatsError(`${label} must be a finite number of epoch milliseconds`, "invalid");
  }
}

export function assertDuration(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new StatsError("durationMs must be a finite number ≥ 0", "invalid");
  }
  return value;
}

export function assertCorrect(value: unknown): boolean | null {
  if (value === null || typeof value === "boolean") return value;
  throw new StatsError("correct must be true, false, or null", "invalid");
}

export function assertSession(value: unknown): Session {
  if (!isRecord(value)) throw new StatsError("Session must be an object", "invalid");
  assertId(value.id, "session id");
  assertGameId(value.gameId);
  assertTimestamp(value.startedAt, "startedAt");
  const meta = value.meta === undefined ? null : value.meta;
  assertJsonValue(meta, "meta");

  let endedAt: number | null = null;
  let durationMs: number | null = null;
  if (value.endedAt == null) {
    if (value.durationMs != null) {
      throw new StatsError("An open session cannot have durationMs", "invalid");
    }
  } else {
    assertTimestamp(value.endedAt, "endedAt");
    durationMs = assertDuration(value.durationMs);
    endedAt = value.endedAt;
  }

  return {
    id: value.id,
    gameId: value.gameId,
    startedAt: value.startedAt,
    endedAt,
    durationMs,
    meta,
  };
}

export function assertMove(value: unknown): Move {
  if (!isRecord(value)) throw new StatsError("Move must be an object", "invalid");
  assertId(value.id, "move id");
  assertId(value.sessionId, "sessionId");
  assertGameId(value.gameId);
  assertTimestamp(value.at, "at");
  const payload = value.payload === undefined ? null : value.payload;
  assertJsonValue(payload, "payload");
  return {
    id: value.id,
    sessionId: value.sessionId,
    gameId: value.gameId,
    at: value.at,
    durationMs: assertDuration(value.durationMs),
    correct: assertCorrect(value.correct),
    payload,
  };
}

export function assertUniqueIds(ids: readonly string[], label: string): void {
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) throw new StatsError(`Duplicate ${label} id ${id}`, "invalid");
    seen.add(id);
  }
}
