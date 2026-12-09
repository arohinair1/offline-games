import type { Move, Session } from "../stats";

export interface Totals {
  sessions: number;
  moves: number;
  scored: number;
  correct: number;
  accuracy: number | null;
  playMs: number;
}

export interface TimePoint {
  key: string;
  label: string;
  value: number;
}

export interface TimeSeries {
  grain: "day" | "week";
  points: TimePoint[];
}

export interface GameTrend {
  gameId: string;
  sessions: number;
  moves: number;
  accuracy: number | null;
  /** Accuracy of each scored session, oldest first. */
  points: number[];
}

const DAILY_LIMIT = 42;

export function totals(sessions: readonly Session[], moves: readonly Move[]): Totals {
  const scored = moves.filter((move) => move.correct != null);
  const correct = scored.filter((move) => move.correct === true).length;
  let playMs = 0;
  for (const session of sessions) {
    if (typeof session.durationMs === "number" && Number.isFinite(session.durationMs)) {
      playMs += Math.max(0, session.durationMs);
    }
  }
  return {
    sessions: sessions.length,
    moves: moves.length,
    scored: scored.length,
    correct,
    accuracy: scored.length === 0 ? null : correct / scored.length,
    playMs,
  };
}

/** Registry order first, then any other game id that actually has rows. */
export function orderedGameIds(
  sessions: readonly Session[],
  moves: readonly Move[],
  registryIds: readonly string[],
): string[] {
  const present = new Set<string>();
  for (const session of sessions) present.add(session.gameId);
  for (const move of moves) present.add(move.gameId);
  const ordered = registryIds.filter((id) => present.has(id));
  const known = new Set(ordered);
  const rest = [...present].filter((id) => !known.has(id)).sort();
  return [...ordered, ...rest];
}

export function gameTrends(
  sessions: readonly Session[],
  moves: readonly Move[],
  registryIds: readonly string[],
): GameTrend[] {
  return orderedGameIds(sessions, moves, registryIds).map((gameId) => {
    const gameSessions = sessions
      .filter((session) => session.gameId === gameId)
      .sort((a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id));
    const gameMoves = moves.filter((move) => move.gameId === gameId);
    const scored = gameMoves.filter((move) => move.correct != null);
    const correct = scored.filter((move) => move.correct === true).length;
    const points: number[] = [];
    for (const session of gameSessions) {
      const inSession = scored.filter((move) => move.sessionId === session.id);
      if (inSession.length === 0) continue;
      const hits = inSession.filter((move) => move.correct === true).length;
      points.push(hits / inSession.length);
    }
    return {
      gameId,
      sessions: gameSessions.length,
      moves: gameMoves.length,
      accuracy: scored.length === 0 ? null : correct / scored.length,
      points,
    };
  });
}

export function recentMoves(moves: readonly Move[], limit = 8): Move[] {
  return [...moves]
    .filter((move) => Number.isFinite(move.at))
    .sort((a, b) => b.at - a.at || b.id.localeCompare(a.id))
    .slice(0, limit);
}

export function sessionsOverTime(
  sessions: readonly Session[],
  timeZone = "UTC",
): TimeSeries {
  const counts = new Map<string, number>();
  for (const session of sessions) {
    if (!Number.isFinite(session.startedAt)) continue;
    const key = dayKey(session.startedAt, timeZone);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const keys = [...counts.keys()].sort();
  if (keys.length === 0) return { grain: "day", points: [] };

  const start = keys[0] ?? "";
  const end = keys[keys.length - 1] ?? start;
  if (daySpan(start, end) <= DAILY_LIMIT) {
    return { grain: "day", points: fill(start, end, 1, counts) };
  }

  const weeks = new Map<string, number>();
  for (const [day, count] of counts) {
    const week = mondayKey(day);
    weeks.set(week, (weeks.get(week) ?? 0) + count);
  }
  return {
    grain: "week",
    points: fill(mondayKey(start), mondayKey(end), 7, weeks),
  };
}

function fill(
  start: string,
  end: string,
  step: number,
  counts: ReadonlyMap<string, number>,
): TimePoint[] {
  const points: TimePoint[] = [];
  for (let cursor = start; cursor <= end; cursor = addDays(cursor, step)) {
    points.push({
      key: cursor,
      label: formatDayLabel(cursor),
      value: counts.get(cursor) ?? 0,
    });
    if (points.length > 400) break;
  }
  return points;
}

function dayKey(ms: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(ms));
  const year = parts.find((part) => part.type === "year")?.value ?? "0000";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const day = parts.find((part) => part.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

function formatDayLabel(key: string): string {
  const [year, month, day] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, (month ?? 1) - 1, day ?? 1, 12)));
}

function addDays(key: string, days: number): string {
  const [year, month, day] = key.split("-").map(Number);
  const next = new Date(Date.UTC(year, (month ?? 1) - 1, day ?? 1) + days * 86_400_000);
  return next.toISOString().slice(0, 10);
}

function daySpan(start: string, end: string): number {
  const a = Date.parse(`${start}T00:00:00Z`);
  const b = Date.parse(`${end}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

function mondayKey(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  const utc = new Date(Date.UTC(year, (month ?? 1) - 1, date ?? 1));
  const weekday = utc.getUTCDay();
  const delta = weekday === 0 ? -6 : 1 - weekday;
  utc.setUTCDate(utc.getUTCDate() + delta);
  return utc.toISOString().slice(0, 10);
}
