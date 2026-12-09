import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { listMoves, listSessions, nowEpochMs, useGameSession } from "../../stats";
import {
  buildMovePayload,
  cardKey,
  cardKeyCap,
  cardLabel,
  formatClock,
  formatPace,
  hasSet,
  hintCards,
  indexForCardKey,
  isSet,
} from "./logic";
import {
  PRACTICE_GOAL,
  buildPracticeBoard,
  describePattern,
  isPlayablePattern,
  patternCode,
  patternFromCode,
  type SetPattern,
} from "./patterns";
import type { SetCard, SetTimedFrom } from "./payload";
import { setGameId } from "./payload";
import { SetCardFace } from "./SetCard";
import { buildTypeCatalog, describePracticeRound, weakestPattern } from "./typeStats";
import styles from "./SetGame.module.css";

const FEEDBACK_MS = 320;
const COLUMNS = 3 as const;

interface Status {
  text: string;
  tone: "prompt" | "good" | "bad";
}

interface Flash {
  tone: "good" | "bad";
  indexes: readonly number[];
}

type Resolved =
  | { status: "loading" }
  | { status: "invalid" }
  | { status: "ready"; pattern: SetPattern; note: string | null };

export default function SetPractice({
  request,
  marks,
  onMarks,
  onExit,
  onMenu,
}: {
  request: string;
  marks: boolean;
  onMarks: () => void;
  onExit: () => void;
  onMenu: () => void;
}) {
  const [run, setRun] = useState(0);
  const [resolved, setResolved] = useState<Resolved>(() => resolveRequest(request));

  useEffect(() => {
    if (request !== "weakest") return;
    let alive = true;
    void Promise.all([listSessions({ gameId: setGameId }), listMoves({ gameId: setGameId })])
      .then(([sessions, moves]) => {
        if (!alive) return;
        const weakest = weakestPattern({ sessions, moves });
        const pattern = weakest ?? patternFromCode("DDDD");
        if (!pattern) {
          setResolved({ status: "invalid" });
          return;
        }
        setResolved({
          status: "ready",
          pattern,
          note: weakest
            ? null
            : "Not enough classic sets of one type yet. This round drills all four different.",
        });
      })
      .catch(() => {
        if (!alive) return;
        const pattern = patternFromCode("DDDD");
        if (!pattern) {
          setResolved({ status: "invalid" });
          return;
        }
        setResolved({
          status: "ready",
          pattern,
          note: "Couldn't read past games. This round drills all four different.",
        });
      });
    return () => {
      alive = false;
    };
  }, [request]);

  if (resolved.status === "loading") {
    return <p className={styles.prompt}>Checking which type to drill…</p>;
  }
  if (resolved.status === "invalid") {
    return (
      <section className={styles.root} aria-label="Unknown practice type">
        <p className={styles.rules}>That isn't a type of set.</p>
        <button type="button" className={styles.primary} onClick={onMenu}>
          Modes
        </button>
      </section>
    );
  }

  return (
    <PracticeTable
      key={run}
      pattern={resolved.pattern}
      note={resolved.note}
      marks={marks}
      onMarks={onMarks}
      onExit={onExit}
      onMenu={onMenu}
      onAgain={() => setRun((value) => value + 1)}
    />
  );
}

function resolveRequest(request: string): Resolved {
  if (request === "weakest") return { status: "loading" };
  const pattern = patternFromCode(request);
  if (!pattern || !isPlayablePattern(pattern)) return { status: "invalid" };
  return { status: "ready", pattern, note: null };
}

function PracticeTable({
  pattern,
  note,
  marks,
  onMarks,
  onExit,
  onMenu,
  onAgain,
}: {
  pattern: SetPattern;
  note: string | null;
  marks: boolean;
  onMarks: () => void;
  onExit: () => void;
  onMenu: () => void;
  onAgain: () => void;
}) {
  const code = patternCode(pattern);
  const label = describePattern(pattern);
  const { begin, endSession, recordMove } = useGameSession(
    setGameId,
    { mode: "classic", deckSize: 81, dealSize: 9, play: "practice", drill: code },
    { autostart: false },
  );
  const [seed] = useState(() => Math.floor(Math.random() * 81));
  const [board, setBoard] = useState<readonly SetCard[]>(() => buildPracticeBoard(pattern, seed) ?? []);
  const [selected, setSelected] = useState<number[]>([]);
  const [hintIndexes, setHintIndexes] = useState<number[]>([]);
  const [status, setStatus] = useState<Status>({ text: "Find a set.", tone: "prompt" });
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [phase, setPhase] = useState<"play" | "done">("play");
  const [setsFound, setSetsFound] = useState(0);
  const [misses, setMisses] = useState(0);
  const [hintsTotal, setHintsTotal] = useState(0);
  const [startedAt] = useState(() => performance.now());
  const [clock, setClock] = useState(startedAt);
  const [doneAt, setDoneAt] = useState<number | null>(null);
  const [comparison, setComparison] = useState<string | null>(null);
  const againRef = useRef<HTMLButtonElement>(null);
  const boardShownAt = useRef(0);
  const lastSetAt = useRef<number | null>(null);
  const timedFromRef = useRef<SetTimedFrom>("deal");
  const hintsRef = useRef(0);
  const foundRef = useRef(0);
  const durationsRef = useRef<number[]>([]);
  const boardNumber = useRef(0);
  const lock = useRef(false);
  const timer = useRef<number | null>(null);

  useLayoutEffect(() => {
    boardShownAt.current = startedAt;
  }, [startedAt]);

  const clearTimer = useCallback(() => {
    if (timer.current != null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  useEffect(() => {
    let alive = true;
    void begin().catch((caught: unknown) => {
      if (!alive) return;
      setError(caught instanceof Error ? caught.message : "Couldn't start saving this game.");
    });
    return () => {
      alive = false;
    };
  }, [begin]);

  useEffect(() => {
    if (phase === "done") return;
    const id = window.setInterval(() => setClock(performance.now()), 200);
    return () => window.clearInterval(id);
  }, [phase]);

  useEffect(() => {
    if (phase === "done") againRef.current?.focus();
  }, [phase]);

  const takeTiming = useCallback(() => {
    const now = performance.now();
    return {
      durationMs: Math.max(0, Math.round(now - boardShownAt.current)),
      msSinceLastSet: Math.max(0, Math.round(now - (lastSetAt.current ?? startedAt))),
      timedFrom: timedFromRef.current,
    };
  }, [startedAt]);

  const applyCards = useCallback((next: readonly SetCard[], from: SetTimedFrom) => {
    boardShownAt.current = performance.now();
    timedFromRef.current = from;
    hintsRef.current = 0;
    setHintIndexes([]);
    setSelected([]);
    setBoard(next);
  }, []);

  const finishRound = useCallback(
    (durations: readonly number[]) => {
      lock.current = true;
      setDoneAt(performance.now());
      setPhase("done");
      void endSession();
      const roundMean =
        durations.length === 0 ? 0 : durations.reduce((sum, value) => sum + value, 0) / durations.length;
      void Promise.all([listSessions({ gameId: setGameId }), listMoves({ gameId: setGameId })])
        .then(([sessions, moves]) => {
          const type = buildTypeCatalog({ sessions, moves }).types.find((item) => item.code === code);
          const roundTotal = durations.reduce((sum, value) => sum + value, 0);
          const priorCount = Math.max(0, (type?.practiceCount ?? 0) - durations.length);
          const priorTotal =
            type?.practiceMean != null ? type.practiceMean * type.practiceCount - roundTotal : 0;
          const priorMean = priorCount > 0 ? priorTotal / priorCount : null;
          setComparison(
            describePracticeRound({
              roundMeanMs: roundMean,
              classicMeanMs: type && type.classicCount > 0 ? type.classicMean : null,
              classicCount: type?.classicCount ?? 0,
              priorPracticeMeanMs: priorMean != null && priorMean >= 0 ? priorMean : null,
              priorPracticeCount: priorMean != null && priorMean >= 0 ? priorCount : 0,
            }),
          );
        })
        .catch(() => setComparison("Saved on this device."));
    },
    [code, endSession],
  );

  const dealNext = useCallback(() => {
    boardNumber.current += 1;
    const next = buildPracticeBoard(pattern, seed + boardNumber.current);
    if (!next || !hasSet(next)) {
      finishRound(durationsRef.current);
      return;
    }
    applyCards(next, "set");
    lock.current = false;
    setStatus({ text: "Find a set.", tone: "prompt" });
  }, [applyCards, finishRound, pattern, seed]);

  const later = useCallback(
    (runLater: () => void) => {
      clearTimer();
      timer.current = window.setTimeout(runLater, FEEDBACK_MS);
    },
    [clearTimer],
  );

  const finishClaim = useCallback(
    async (indexes: readonly number[]) => {
      const ordered = [...indexes].sort((a, b) => a - b);
      const cards = ordered.map((index) => board[index]).filter((card): card is SetCard => card != null);
      if (cards.length !== 3) {
        lock.current = false;
        return;
      }
      const claim = cards as [SetCard, SetCard, SetCard];
      const ok = isSet(claim);
      const timing = takeTiming();
      try {
        await recordMove({
          at: nowEpochMs(),
          durationMs: timing.durationMs,
          correct: ok,
          payload: buildMovePayload({
            mode: "classic",
            board,
            claim,
            hintsUsed: hintsRef.current,
            timedFrom: timing.timedFrom,
            msSinceLastSet: timing.msSinceLastSet,
            play: "practice",
            drill: code,
          }),
        });
      } catch (caught) {
        lock.current = false;
        setSelected([]);
        setError(caught instanceof Error ? caught.message : "Couldn't save that set.");
        return;
      }
      setError(null);
      setFlash({ tone: ok ? "good" : "bad", indexes: ordered });
      if (!ok) {
        setMisses((count) => count + 1);
        setStatus({ text: "Not a set.", tone: "bad" });
        later(() => {
          setFlash(null);
          setSelected([]);
          lock.current = false;
          setStatus({ text: "Find a set.", tone: "prompt" });
        });
        return;
      }
      lastSetAt.current = performance.now();
      durationsRef.current.push(timing.durationMs);
      foundRef.current += 1;
      const found = foundRef.current;
      setSetsFound(found);
      setStatus({ text: "That's a set.", tone: "good" });
      const gone = new Set(ordered);
      const remaining = board.filter((_, index) => !gone.has(index));
      later(() => {
        setFlash(null);
        if (found >= PRACTICE_GOAL) {
          finishRound(durationsRef.current);
          return;
        }
        if (hasSet(remaining)) {
          applyCards(remaining, "set");
          lock.current = false;
          setStatus({ text: "Find a set.", tone: "prompt" });
          return;
        }
        dealNext();
      });
    },
    [applyCards, board, code, dealNext, finishRound, later, recordMove, takeTiming],
  );

  const choose = useCallback(
    (index: number) => {
      if (lock.current || phase !== "play") return;
      if (selected.includes(index)) {
        setSelected(selected.filter((item) => item !== index));
        return;
      }
      const next = [...selected, index];
      setSelected(next);
      if (next.length === 3) {
        lock.current = true;
        void finishClaim(next);
      }
    },
    [finishClaim, phase, selected],
  );

  const giveHint = useCallback(() => {
    if (lock.current || phase !== "play") return;
    if (hintsRef.current < 3) {
      hintsRef.current += 1;
      setHintsTotal((count) => count + 1);
    }
    const marked = hintCards(board, hintsRef.current);
    setHintIndexes(marked);
    setStatus(
      marked.length > 0
        ? { text: "Those cards are part of a set.", tone: "prompt" }
        : { text: "No set on the board.", tone: "prompt" },
    );
  }, [board, phase]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      if (lock.current || phase !== "play") return;
      const key = event.key.toLowerCase();
      if (key === "h") {
        event.preventDefault();
        giveHint();
        return;
      }
      const index = indexForCardKey(key, COLUMNS, board.length);
      if (index == null) return;
      event.preventDefault();
      choose(index);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [board.length, choose, giveHint, phase]);

  const elapsed = Math.max(0, (doneAt ?? clock) - startedAt);

  if (phase === "done") {
    const title = setsFound === PRACTICE_GOAL ? "Ten sets" : setsFound === 1 ? "1 set" : `${setsFound} sets`;
    return (
      <section className={styles.done} aria-labelledby="practice-done-title" data-mode="practice">
        <h2 id="practice-done-title" className={styles.doneTitle}>
          {title}
        </h2>
        <p className={styles.typeLine}>{label}</p>
        <p className={styles.score}>
          <span className={styles.mean}>{formatClock(elapsed)}</span>
          <span aria-hidden="true"> · </span>
          {formatPace(elapsed, setsFound)}
        </p>
        <p className={styles.sub}>{comparison ?? "Checking your other games…"}</p>
        <p className={styles.sub}>
          {tally(misses, "miss", "misses")}
          <span aria-hidden="true"> · </span>
          {tally(hintsTotal, "hint", "hints")}
        </p>
        <p className={styles.saved}>Saved on this device.</p>
        <div className={styles.doneActions}>
          <button ref={againRef} type="button" className={styles.primary} onClick={onAgain}>
            Practice again
          </button>
          <button type="button" className={styles.secondary} onClick={onMenu}>
            Modes
          </button>
          <Link className={styles.secondary} to="/stats">
            Stats
          </Link>
          <button type="button" className={styles.secondary} onClick={onExit}>
            Home
          </button>
        </div>
      </section>
    );
  }

  const tone = error ? styles.bad : styles[status.tone];

  return (
    <section className={styles.root} data-mode="practice" data-drill={code} aria-label={`Practice ${label}`}>
      <p className={styles.kicker}>Practice</p>
      <p className={styles.typeLine}>{label}</p>
      {note ? <p className={styles.notice}>{note}</p> : null}
      <p className={styles.stats}>
        <span className={styles.clock}>{formatClock(elapsed)}</span>
        <span>
          {setsFound} of {PRACTICE_GOAL}
        </span>
      </p>
      <p className={tone} role={error ? "alert" : "status"} aria-live="polite">
        {error ?? status.text}
      </p>
      <div
        className={styles.board}
        data-testid="set-board"
        data-cols={COLUMNS}
        data-marks={marks ? "true" : "false"}
        role="group"
        aria-label="Cards on the table"
      >
        {board.map((card, index) => {
          const keyCap = cardKeyCap(index, COLUMNS);
          const picked = selected.includes(index);
          const hinted = hintIndexes.includes(index);
          const flashed = flash?.indexes.includes(index) ?? false;
          const name = cardLabel(card);
          return (
            <button
              key={cardKey(card)}
              type="button"
              className={cx(
                styles.card,
                picked && styles.selected,
                hinted && styles.hinted,
                flashed && (flash?.tone === "good" ? styles.goodCard : styles.badCard),
              )}
              data-testid="set-card"
              data-card={cardKey(card)}
              data-hint={hinted ? "true" : undefined}
              aria-pressed={picked}
              aria-keyshortcuts={keyCap ?? undefined}
              aria-label={
                keyCap ? `${name}, key ${keyCap.toUpperCase()}${hinted ? ", hinted" : ""}` : name
              }
              onClick={() => choose(index)}
            >
              <SetCardFace card={card} marks={marks} />
              {keyCap ? (
                <span className={styles.keycap} aria-hidden="true">
                  {keyCap}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      <div className={`${styles.tools} ${styles.toolsDuo}`}>
        <button type="button" className={styles.tool} onClick={giveHint} aria-keyshortcuts="H">
          Hint
          <span className={styles.key} aria-hidden="true">
            H
          </span>
        </button>
        <button type="button" className={styles.tool} onClick={onMarks} aria-pressed={marks} aria-keyshortcuts="M">
          Marks
          <span className={styles.key} aria-hidden="true">
            M
          </span>
        </button>
      </div>
      <p className={styles.keys}>Tap three cards. Every set on the table is this type.</p>
    </section>
  );
}

function tally(count: number, singular: string, plural: string): string {
  if (count === 0) return `No ${plural}`;
  if (count === 1) return `1 ${singular}`;
  return `${count} ${plural}`;
}

function cx(...names: Array<string | false | null | undefined>): string {
  return names.filter((name): name is string => Boolean(name)).join(" ");
}
