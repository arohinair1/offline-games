import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { nowEpochMs, useGameSession } from "../../stats";
import type { GamePlayProps } from "../types";
import { PARITY_ROUNDS, formatDuration, isCorrect, nextNumber } from "./logic";
import { parityGameId, type ParityChoice } from "./payload";
import styles from "./ParityGame.module.css";

interface RoundResult {
  n: number;
  choice: ParityChoice;
  correct: boolean;
  durationMs: number;
}

export default function ParityGame({ onExit }: GamePlayProps) {
  const [deal, setDeal] = useState(0);
  return (
    <ParityDeal
      key={deal}
      onExit={onExit}
      onReplay={() => setDeal((value) => value + 1)}
    />
  );
}

function StatusMark({ correct }: { correct: boolean }) {
  const d = correct ? "M3.2 8.2 6.4 11.2 12.8 4.6" : "M4.2 4.2 11.8 11.8M11.8 4.2 4.2 11.8";
  return (
    <svg className={styles.mark} viewBox="0 0 16 16" aria-hidden="true">
      <path
        d={d}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ParityDeal({ onExit, onReplay }: GamePlayProps & { onReplay: () => void }) {
  const { recordMove, endSession } = useGameSession(parityGameId, { rounds: PARITY_ROUNDS });
  const [n, setN] = useState(() => nextNumber());
  const [results, setResults] = useState<RoundResult[]>([]);
  const [phase, setPhase] = useState<"play" | "done">("play");
  const [feedback, setFeedback] = useState<null | { correct: boolean }>(null);
  const [error, setError] = useState<string | null>(null);
  const shownAt = useRef(0);
  const lock = useRef(false);
  const timer = useRef<number | null>(null);
  const replayRef = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    if (phase === "play") shownAt.current = performance.now();
  }, [n, phase]);

  useEffect(() => {
    return () => {
      if (timer.current != null) window.clearTimeout(timer.current);
    };
  }, []);

  useEffect(() => {
    if (phase === "done") replayRef.current?.focus();
  }, [phase]);

  const answer = useCallback(
    async (choice: ParityChoice) => {
      if (phase !== "play" || lock.current) return;
      lock.current = true;
      const durationMs = Math.max(0, performance.now() - shownAt.current);
      const correct = isCorrect(n, choice);
      try {
        await recordMove({
          at: nowEpochMs(),
          durationMs,
          correct,
          payload: { n, choice },
        });
      } catch (caught) {
        lock.current = false;
        setError(caught instanceof Error ? caught.message : "Couldn't save that move.");
        return;
      }
      setError(null);
      const next = [...results, { n, choice, correct, durationMs }];
      setResults(next);
      setFeedback({ correct });
      timer.current = window.setTimeout(() => {
        setFeedback(null);
        if (next.length >= PARITY_ROUNDS) {
          void endSession();
          setPhase("done");
        } else {
          setN(nextNumber());
          lock.current = false;
        }
      }, 280);
    },
    [endSession, n, phase, recordMove, results],
  );

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.repeat) return;
      if (event.key === "e" || event.key === "E") {
        event.preventDefault();
        void answer("even");
      } else if (event.key === "o" || event.key === "O") {
        event.preventDefault();
        void answer("odd");
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [answer]);

  if (phase === "done") {
    const correctCount = results.filter((result) => result.correct).length;
    const mean =
      results.reduce((sum, result) => sum + result.durationMs, 0) / Math.max(1, results.length);
    return (
      <section className={styles.done} aria-labelledby="parity-done-title">
        <h2 id="parity-done-title" className={styles.doneTitle}>
          Eight calls
        </h2>
        <p className={styles.score}>
          {correctCount} of {PARITY_ROUNDS} correct
          <span aria-hidden="true"> · </span>
          <span className={styles.mean}>{formatDuration(mean)} average</span>
        </p>
        <p className={styles.saved}>Saved on this device.</p>
        <div className={styles.doneActions}>
          <button ref={replayRef} type="button" className={styles.primary} onClick={onReplay}>
            Play again
          </button>
          <button type="button" className={styles.secondary} onClick={onExit}>
            Home
          </button>
        </div>
      </section>
    );
  }

  const callNumber = feedback ? results.length : results.length + 1;
  const status = error
    ? error
    : feedback
      ? feedback.correct
        ? "Correct"
        : "Incorrect"
      : "Even or odd?";

  return (
    <section className={styles.play} aria-labelledby="parity-round">
      <p id="parity-round" className={styles.progress}>
        {callNumber} of {PARITY_ROUNDS}
      </p>
      <p className={styles.number} data-testid="parity-number">
        {n}
      </p>
      <p
        className={
          error ? styles.bad : feedback ? (feedback.correct ? styles.good : styles.bad) : styles.prompt
        }
        role="status"
        aria-live="polite"
      >
        {feedback && !error ? <StatusMark correct={feedback.correct} /> : null}
        {status}
      </p>
      <div className={styles.choices}>
        <button
          type="button"
          className={styles.choice}
          onClick={() => void answer("even")}
          disabled={feedback !== null}
        >
          Even
          <span className={styles.key} aria-hidden="true">
            E
          </span>
        </button>
        <button
          type="button"
          className={styles.choice}
          onClick={() => void answer("odd")}
          disabled={feedback !== null}
        >
          Odd
          <span className={styles.key} aria-hidden="true">
            O
          </span>
        </button>
      </div>
    </section>
  );
}
