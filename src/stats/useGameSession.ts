import { useCallback, useEffect, useRef } from "react";
import type { GameMovePayloads } from "#aloft/stats-payloads";
import { endSession as endSessionRecord, recordMove as writeMove, startSession } from "./api";
import { StatsError } from "./errors";
import type { Move } from "./types";

export interface GameSessionMove<G extends keyof GameMovePayloads & string> {
  at: number;
  durationMs: number;
  correct: boolean | null;
  payload: GameMovePayloads[G];
}

interface Slot {
  id: string | null;
  pending: Promise<string> | null;
  ended: boolean;
  generation: symbol;
}

/**
 * Session lifecycle for a mounted game.
 *
 * With `autostart` (the default) a session begins when the component mounts and
 * ends on unmount. Pass `{ autostart: false }` and call `begin()` from the
 * control that actually starts play (a Zetamac "go" button, a Set deal).
 *
 * React Strict Mode in development may write one extra, immediately-ended
 * session when autostart is on. Production runs the effect once.
 * `meta` is read on the first start only; keep it stable or omit it.
 */
export function useGameSession<G extends keyof GameMovePayloads & string>(
  gameId: G,
  meta?: unknown,
  options?: { autostart?: boolean },
) {
  const autostart = options?.autostart !== false;
  const metaRef = useRef(meta);
  const gameIdRef = useRef(gameId);

  const slotRef = useRef<Slot>({
    id: null,
    pending: null,
    ended: false,
    generation: Symbol("init"),
  });

  const begin = useCallback(() => {
    const slot = slotRef.current;
    if (slot.ended) {
      return Promise.reject(new StatsError("This session has ended", "conflict"));
    }
    if (slot.pending) return slot.pending;
    const generation = Symbol("session");
    slot.generation = generation;
    slot.pending = startSession({
      gameId: gameIdRef.current,
      meta: metaRef.current ?? null,
    }).then(
      (session) => {
        if (slot.generation !== generation || slot.ended) {
          void endSessionRecord(session.id).catch(() => {});
          throw new StatsError("This session has ended", "conflict");
        }
        slot.id = session.id;
        return session.id;
      },
      (error: unknown) => {
        if (slot.generation === generation) slot.pending = null;
        throw error;
      },
    );
    return slot.pending;
  }, []);

  const endSession = useCallback(async () => {
    const slot = slotRef.current;
    if (slot.ended) return;
    const id = slot.id;
    const pending = slot.pending;
    slot.ended = true;
    slot.generation = Symbol("closed");
    slot.pending = null;
    slot.id = null;
    if (id) {
      await endSessionRecord(id);
      return;
    }
    if (!pending) return;
    try {
      const startedId = await pending;
      await endSessionRecord(startedId);
    } catch {
      // A cancelled start ends its own row inside `begin`.
    }
  }, []);

  const recordMove = useCallback(
    async (input: GameSessionMove<G>): Promise<Move<GameMovePayloads[G]>> => {
      const slot = slotRef.current;
      if (slot.ended) throw new StatsError("This session has ended", "conflict");
      const id = slot.id ?? (await begin());
      if (slotRef.current.ended || slotRef.current.id !== id) {
        throw new StatsError("This session has ended", "conflict");
      }
      return writeMove({
        sessionId: id,
        gameId: gameIdRef.current,
        at: input.at,
        durationMs: input.durationMs,
        correct: input.correct,
        payload: input.payload,
      });
    },
    [begin],
  );

  useEffect(() => {
    gameIdRef.current = gameId;
    const slot = slotRef.current;
    slot.ended = false;
    if (autostart) void begin().catch(() => {});
    return () => {
      const id = slot.id;
      slot.ended = true;
      slot.generation = Symbol("closed");
      slot.pending = null;
      slot.id = null;
      if (id) void endSessionRecord(id).catch(() => {});
    };
  }, [autostart, begin, gameId]);

  return { begin, endSession, recordMove };
}
