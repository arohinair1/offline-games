import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { nowEpochMs, useGameSession } from "../../stats";
import type { GamePlayProps } from "../types";
import SetPractice from "./SetPractice";
import {
  SET_MODES,
  buildMovePayload,
  cardKey,
  cardKeyCap,
  cardLabel,
  dealMore,
  hasSet,
  hintCards,
  indexForCardKey,
  isDealOver,
  isSet,
  openTable,
  playSet,
  formatClock,
  formatPace,
  type Table,
} from "./logic";
import type { SetCard, SetMode, SetTimedFrom } from "./payload";
import { setGameId } from "./payload";
import { SetCardFace } from "./SetCard";
import styles from "./SetGame.module.css";

const FEEDBACK_MS = 320;

interface Status {
  text: string;
  tone: "prompt" | "good" | "bad";
}

interface Flash {
  tone: "good" | "bad";
  indexes: readonly number[];
}

export default function SetGame({ onExit }: GamePlayProps) {
  const [params, setParams] = useSearchParams();
  const practice = params.get("practice");
  const [run, setRun] = useState(0);
  const [mode, setMode] = useState<SetMode | null>(null);
  const [marks, setMarks] = useState(true);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key.toLowerCase() !== "m") return;
      event.preventDefault();
      setMarks((value) => !value);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (practice) {
    return (
      <SetPractice
        key={practice}
        request={practice}
        marks={marks}
        onMarks={() => setMarks((value) => !value)}
        onExit={onExit}
        onMenu={() => setParams({}, { replace: true })}
      />
    );
  }

  if (mode == null) {
    return (
      <SetMenu
        marks={marks}
        onMarks={setMarks}
        onStart={setMode}
        onPractice={() => setParams({ practice: "weakest" }, { replace: true })}
      />
    );
  }

  return (
    <SetTable
      key={`${mode}-${run}`}
      mode={mode}
      marks={marks}
      onMarks={() => setMarks((value) => !value)}
      onExit={onExit}
      onAgain={() => setRun((value) => value + 1)}
      onMenu={() => setMode(null)}
    />
  );
}

function SetMenu({
  marks,
  onMarks,
  onStart,
  onPractice,
}: {
  marks: boolean;
  onMarks: (marks: boolean) => void;
  onStart: (mode: SetMode) => void;
  onPractice: () => void;
}) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === "p") {
        event.preventDefault();
        onPractice();
        return;
      }
      if (key !== "c" && key !== "j") return;
      event.preventDefault();
      onStart(key === "c" ? "classic" : "junior");
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onPractice, onStart]);

  return (
    <section className={styles.root} aria-label="Choose a Set game">
      <p className={styles.rules}>
        Three cards are a set when every trait is all the same or all different: how many, which
        shape, which color, and solid, striped, or open.
      </p>
      <div className={styles.modes}>
        <button
          type="button"
          className={`${styles.mode} ${styles.modePrimary}`}
          onClick={() => onStart("classic")}
          aria-keyshortcuts="C"
        >
          <span className={styles.modeHead}>
            <span className={styles.modeName}>Classic</span>
            <span className={styles.key} aria-hidden="true">
              C
            </span>
          </span>
          <span className={styles.modeCopy}>81 cards. Twelve on the table. Timed.</span>
        </button>
        <button
          type="button"
          className={styles.mode}
          onClick={() => onStart("junior")}
          aria-keyshortcuts="J"
        >
          <span className={styles.modeHead}>
            <span className={styles.modeName}>Junior</span>
            <span className={styles.key} aria-hidden="true">
              J
            </span>
          </span>
          <span className={styles.modeCopy}>Solid shapes only. Nine cards, a shorter deck.</span>
        </button>
        <button type="button" className={styles.mode} onClick={onPractice} aria-keyshortcuts="P">
          <span className={styles.modeHead}>
            <span className={styles.modeName}>Practice</span>
            <span className={styles.key} aria-hidden="true">
              P
            </span>
          </span>
          <span className={styles.modeCopy}>Ten sets of the type that has been slowest.</span>
        </button>
      </div>
      <label className={styles.marks}>
        <input
          type="checkbox"
          checked={marks}
          onChange={(event) => onMarks(event.target.checked)}
        />
        <span>
          Color marks
          <span className={styles.key} aria-hidden="true">
            {" "}
            M
          </span>
        </span>
      </label>
      <p className={styles.note}>A corner pip repeats the color. It is not a fifth trait.</p>
    </section>
  );
}

function SetTable({
  mode,
  marks,
  onMarks,
  onExit,
  onAgain,
  onMenu,
}: {
  mode: SetMode;
  marks: boolean;
  onMarks: () => void;
  onExit: () => void;
  onAgain: () => void;
  onMenu: () => void;
}) {
  const rules = SET_MODES[mode];
  const { begin, endSession, recordMove } = useGameSession(
    setGameId,
    { mode: rules.mode, deckSize: rules.deckSize, dealSize: rules.dealSize, play: "classic" },
    { autostart: false },
  );
  const [table, setTable] = useState(() => openTable(mode));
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
  const againRef = useRef<HTMLButtonElement>(null);
  const boardShownAt = useRef(0);
  const lastSetAt = useRef<number | null>(null);
  const timedFromRef = useRef<SetTimedFrom>("deal");
  const hintsRef = useRef(0);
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

  const applyBoard = useCallback((next: Table, from: SetTimedFrom) => {
    boardShownAt.current = performance.now();
    timedFromRef.current = from;
    hintsRef.current = 0;
    setHintIndexes([]);
    setSelected([]);
    setTable(next);
  }, []);

  const finishDeal = useCallback(() => {
    lock.current = true;
    setDoneAt(performance.now());
    setPhase("done");
    void endSession();
  }, [endSession]);

  const later = useCallback(
    (run: () => void) => {
      clearTimer();
      timer.current = window.setTimeout(run, FEEDBACK_MS);
    },
    [clearTimer],
  );

  const finishClaim = useCallback(
    async (indexes: readonly number[]) => {
      const current = table;
      const ordered = [...indexes].sort((a, b) => a - b);
      const cards = ordered
        .map((index) => current.board[index])
        .filter((card): card is SetCard => card != null);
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
            mode,
            board: current.board,
            claim,
            hintsUsed: hintsRef.current,
            timedFrom: timing.timedFrom,
            msSinceLastSet: timing.msSinceLastSet,
            play: "classic",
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
      if (ok) {
        lastSetAt.current = performance.now();
        const next = playSet(current, ordered, rules.dealSize);
        setSetsFound((count) => count + 1);
        setStatus({ text: "That's a set.", tone: "good" });
        later(() => {
          setFlash(null);
          applyBoard(next, "set");
          if (isDealOver(next)) finishDeal();
          else {
            lock.current = false;
            setStatus({ text: "Find a set.", tone: "prompt" });
          }
        });
        return;
      }
      setMisses((count) => count + 1);
      setStatus({ text: "Not a set.", tone: "bad" });
      later(() => {
        setFlash(null);
        setSelected([]);
        lock.current = false;
        setStatus({ text: "Find a set.", tone: "prompt" });
      });
    },
    [applyBoard, finishDeal, later, mode, recordMove, rules.dealSize, table, takeTiming],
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

  const callNoSet = useCallback(async () => {
    if (lock.current || phase !== "play") return;
    const current = table;
    if (current.deck.length === 0) {
      setStatus({ text: "The deck is empty.", tone: "prompt" });
      return;
    }
    lock.current = true;
    const ok = !hasSet(current.board);
    const timing = takeTiming();
    try {
      await recordMove({
        at: nowEpochMs(),
        durationMs: timing.durationMs,
        correct: ok,
        payload: buildMovePayload({
          mode,
          board: current.board,
          claim: null,
          hintsUsed: hintsRef.current,
          timedFrom: timing.timedFrom,
          msSinceLastSet: timing.msSinceLastSet,
          play: "classic",
        }),
      });
    } catch (caught) {
      lock.current = false;
      setError(caught instanceof Error ? caught.message : "Couldn't save that call.");
      return;
    }
    setError(null);
    if (!ok) {
      setMisses((count) => count + 1);
      setStatus({ text: "There is a set on the board.", tone: "bad" });
      later(() => {
        lock.current = false;
        setStatus({ text: "Find a set.", tone: "prompt" });
      });
      return;
    }
    const draw = Math.min(rules.addCount, current.deck.length);
    const next = dealMore(current, draw);
    setStatus({ text: addedCopy(draw), tone: "good" });
    later(() => {
      applyBoard(next, "added");
      if (isDealOver(next)) finishDeal();
      else {
        lock.current = false;
        setStatus({ text: "Find a set.", tone: "prompt" });
      }
    });
  }, [applyBoard, finishDeal, later, mode, phase, recordMove, rules.addCount, table, takeTiming]);

  const giveHint = useCallback(() => {
    if (lock.current || phase !== "play") return;
    if (hintsRef.current < 3) {
      hintsRef.current += 1;
      setHintsTotal((count) => count + 1);
    }
    const marked = hintCards(table.board, hintsRef.current);
    setHintIndexes(marked);
    setStatus(
      marked.length > 0
        ? { text: "Those cards are part of a set.", tone: "prompt" }
        : { text: "No set on the board.", tone: "prompt" },
    );
  }, [phase, table.board]);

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
      if (key === "n") {
        event.preventDefault();
        void callNoSet();
        return;
      }
      const index = indexForCardKey(key, rules.columns, table.board.length);
      if (index == null) return;
      event.preventDefault();
      choose(index);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [callNoSet, choose, giveHint, phase, rules.columns, table.board.length]);

  const elapsed = Math.max(0, (doneAt ?? clock) - startedAt);

  if (phase === "done") {
    return (
      <section className={styles.done} aria-labelledby="set-done-title" data-mode={mode}>
        <h2 id="set-done-title" className={styles.doneTitle}>
          Deck clear
        </h2>
        <p className={styles.score}>
          {setsFound === 1 ? "1 set" : `${setsFound} sets`}
          <span aria-hidden="true"> · </span>
          <span className={styles.mean}>{formatClock(elapsed)}</span>
        </p>
        <p className={styles.sub}>
          {formatPace(elapsed, setsFound)}
          <span aria-hidden="true"> · </span>
          {tally(misses, "miss", "misses")}
          <span aria-hidden="true"> · </span>
          {tally(hintsTotal, "hint", "hints")}
        </p>
        <p className={styles.saved}>Saved on this device.</p>
        <div className={styles.doneActions}>
          <button ref={againRef} type="button" className={styles.primary} onClick={onAgain}>
            Play again
          </button>
          <button type="button" className={styles.secondary} onClick={onMenu}>
            Modes
          </button>
          <button type="button" className={styles.secondary} onClick={onExit}>
            Home
          </button>
        </div>
      </section>
    );
  }

  const tone = error ? styles.bad : styles[status.tone];

  return (
    <section className={styles.root} data-mode={mode} aria-label={`${rules.mode} Set`}>
      <p className={styles.kicker}>{mode === "classic" ? "Classic" : "Junior"}</p>
      <p className={styles.stats}>
        <span className={styles.clock}>{formatClock(elapsed)}</span>
        <span>{setsFound === 1 ? "1 set" : `${setsFound} sets`}</span>
        <span>{table.deck.length} left</span>
      </p>
      <p className={tone} role={error ? "alert" : "status"} aria-live="polite">
        {error ?? status.text}
      </p>
      <div
        className={styles.board}
        data-testid="set-board"
        data-cols={rules.columns}
        data-marks={marks ? "true" : "false"}
        role="group"
        aria-label="Cards on the table"
      >
        {table.board.map((card, index) => {
          const keyCap = cardKeyCap(index, rules.columns);
          const picked = selected.includes(index);
          const hinted = hintIndexes.includes(index);
          const flashed = flash?.indexes.includes(index) ?? false;
          const label = cardLabel(card);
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
                keyCap
                  ? `${label}, key ${keyCap.toUpperCase()}${hinted ? ", hinted" : ""}`
                  : label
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
      <div className={styles.tools}>
        <button type="button" className={styles.tool} onClick={giveHint} aria-keyshortcuts="H">
          Hint
          <span className={styles.key} aria-hidden="true">
            H
          </span>
        </button>
        <button
          type="button"
          className={styles.tool}
          onClick={() => void callNoSet()}
          disabled={table.deck.length === 0}
          aria-keyshortcuts="N"
        >
          No set
          <span className={styles.key} aria-hidden="true">
            N
          </span>
        </button>
        <button
          type="button"
          className={styles.tool}
          onClick={onMarks}
          aria-pressed={marks}
          aria-keyshortcuts="M"
        >
          Marks
          <span className={styles.key} aria-hidden="true">
            M
          </span>
        </button>
      </div>
      <p className={styles.keys}>Tap three cards, or press the key on each one.</p>
    </section>
  );
}

function addedCopy(count: number): string {
  if (count === 1) return "No set. One more card.";
  return `No set. ${count} more cards.`;
}

function tally(count: number, singular: string, plural: string): string {
  if (count === 0) return `No ${plural}`;
  if (count === 1) return `1 ${singular}`;
  return `${count} ${plural}`;
}

function cx(...names: Array<string | false | null | undefined>): string {
  return names.filter((name): name is string => Boolean(name)).join(" ");
}
