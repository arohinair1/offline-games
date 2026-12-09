import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type {
  Dispatch,
  FocusEvent,
  FormEvent,
  KeyboardEvent,
  PointerEvent,
  SetStateAction,
} from "react";
import { nowEpochMs, useGameSession } from "../../stats";
import type { GamePlayProps } from "../types";
import {
  DURATION_PRESETS,
  type DraftResult,
  type SettingsDraft,
  type SolvedRow,
  type ZetamacProblem,
  classifyEntry,
  defaultSettings,
  digitsOnly,
  draftFromSettings,
  formatClock,
  formatDuration,
  formatProblem,
  generateProblem,
  operationSymbol,
  loadSettings,
  movePayload,
  saveSettings,
  settingsFromDraft,
  slowestSolved,
  speakProblem,
} from "./logic";
import { zetamacGameId, type ZetamacMovePayload, type ZetamacOp, type ZetamacSettings } from "./payload";
import styles from "./ZetamacGame.module.css";

interface SprintApi {
  begin: () => Promise<string>;
  endSession: () => Promise<void>;
  recordMove: (input: {
    at: number;
    durationMs: number;
    correct: boolean | null;
    payload: ZetamacMovePayload;
  }) => Promise<unknown>;
}

const OP_LABEL: Record<ZetamacOp, string> = {
  add: "Addition",
  sub: "Subtraction",
  mul: "Multiplication",
  div: "Division",
};

export default function ZetamacGame({ onExit }: GamePlayProps) {
  const [stored, setStored] = useState(loadSettings);
  const [active, setActive] = useState(stored);
  const [phase, setPhase] = useState<"setup" | "play" | "done">("setup");
  const [runId, setRunId] = useState(0);
  const [problem, setProblem] = useState<ZetamacProblem>(() => generateProblem(defaultSettings()));
  const [solved, setSolved] = useState<SolvedRow[]>([]);
  const [remainingMs, setRemainingMs] = useState(stored.seconds * 1000);
  const [wrongFlash, setWrongFlash] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [live, setLive] = useState("");
  const [droppedMistakes, setDroppedMistakes] = useState(0);

  const apiRef = useRef<SprintApi | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const replayRef = useRef<HTMLButtonElement>(null);
  const phaseRef = useRef(phase);
  const endedRef = useRef(false);
  const solvingRef = useRef(false);
  const problemRef = useRef(problem);
  const activeRef = useRef(active);
  const shownAtRef = useRef(0);
  const startedAtRef = useRef(0);
  const mistakesRef = useRef(0);
  const scoreRef = useRef(0);
  const writeChain = useRef(Promise.resolve());
  const aliveRef = useRef(true);
  const flashTimer = useRef<number | null>(null);

  useEffect(() => {
    phaseRef.current = phase;
    problemRef.current = problem;
    activeRef.current = active;
  }, [active, phase, problem]);

  const persistMove = useCallback(
    async (input: { durationMs: number; correct: boolean; payload: ZetamacMovePayload }) => {
      const api = apiRef.current;
      if (!api) throw new Error("Couldn't save that answer.");
      await api.recordMove({
        at: nowEpochMs(),
        durationMs: input.durationMs,
        correct: input.correct,
        payload: input.payload,
      });
      if (aliveRef.current) setSaveError(null);
    },
    [],
  );

  const enqueue = useCallback((task: () => Promise<void>) => {
    writeChain.current = writeChain.current.then(task, task);
  }, []);

  const finish = useCallback(async () => {
    if (endedRef.current) return;
    endedRef.current = true;
    phaseRef.current = "done";
    if (flashTimer.current != null) {
      window.clearTimeout(flashTimer.current);
      flashTimer.current = null;
    }
    setDroppedMistakes(mistakesRef.current);
    setRemainingMs(0);
    setWrongFlash(false);
    if (inputRef.current) {
      inputRef.current.value = "";
      inputRef.current.blur();
    }
    try {
      await writeChain.current;
      await apiRef.current?.endSession();
    } catch (caught) {
      if (aliveRef.current) {
        setSaveError(caught instanceof Error ? caught.message : "Couldn't save this sprint.");
      }
    }
    if (!aliveRef.current) return;
    setLive(`Time. ${scoreRef.current} solved.`);
    setPhase("done");
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      if (flashTimer.current != null) window.clearTimeout(flashTimer.current);
    };
  }, []);

  useEffect(() => {
    if (phase !== "play") return;
    const total = activeRef.current.seconds * 1000;
    const started = startedAtRef.current;
    let cancelled = false;
    const id = window.setInterval(() => {
      const left = total - (performance.now() - started);
      if (left <= 0) {
        window.clearInterval(id);
        if (!cancelled) {
          setRemainingMs(0);
          void finish();
        }
        return;
      }
      if (!cancelled) setRemainingMs(left);
    }, 100);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [phase, runId, finish]);

  useEffect(() => {
    if (phase === "done") replayRef.current?.focus();
  }, [phase]);

  useLayoutEffect(() => {
    if (phase !== "play") return;
    const el = inputRef.current;
    if (!el) return;
    el.readOnly = false;
    el.focus();
  }, [phase, runId, problem]);

  const flashWrong = useCallback(() => {
    setWrongFlash(true);
    if (flashTimer.current != null) window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => {
      flashTimer.current = null;
      if (aliveRef.current) setWrongFlash(false);
    }, 220);
  }, []);

  const commitCorrect = useCallback(
    (current: ZetamacProblem) => {
      if (endedRef.current || solvingRef.current) return;
      solvingRef.current = true;
      const durationMs = Math.max(0, performance.now() - shownAtRef.current);
      const mistakes = mistakesRef.current;
      mistakesRef.current = 0;
      const settings = activeRef.current;
      const next = generateProblem(settings);
      problemRef.current = next;
      shownAtRef.current = performance.now();
      scoreRef.current += 1;
      if (inputRef.current) inputRef.current.value = "";
      setProblem(next);
      setSolved((rows) => [...rows, { problem: current, durationMs, mistakes }]);
      setLive(`Correct. ${speakProblem(current)} is ${current.expected}. Score ${scoreRef.current}.`);
      enqueue(() =>
        persistMove({
          durationMs,
          correct: true,
          payload: movePayload(current, current.expected, settings),
        }).catch((caught: unknown) => {
          if (!aliveRef.current) return;
          setSaveError(caught instanceof Error ? caught.message : "Couldn't save that answer.");
        }),
      );
      solvingRef.current = false;
    },
    [enqueue, persistMove],
  );

  const commitIncorrect = useCallback(
    (current: ZetamacProblem, answer: number) => {
      if (endedRef.current || !Number.isInteger(answer)) return;
      const durationMs = Math.max(0, performance.now() - shownAtRef.current);
      mistakesRef.current += 1;
      if (inputRef.current) inputRef.current.value = "";
      flashWrong();
      setLive("Not a match. Keep going.");
      const settings = activeRef.current;
      enqueue(() =>
        persistMove({
          durationMs,
          correct: false,
          payload: movePayload(current, answer, settings),
        }).catch((caught: unknown) => {
          if (!aliveRef.current) return;
          setSaveError(caught instanceof Error ? caught.message : "Couldn't save that answer.");
        }),
      );
    },
    [enqueue, flashWrong, persistMove],
  );

  function onAnswer(event: FormEvent<HTMLInputElement>) {
    const el = event.currentTarget;
    if (phaseRef.current !== "play" || endedRef.current) {
      el.value = "";
      return;
    }
    const digits = digitsOnly(el.value);
    const current = problemRef.current;
    const kind = classifyEntry(digits, current.expected);
    if (kind === "empty" || kind === "prefix") {
      if (el.value !== digits) el.value = digits;
      return;
    }
    el.value = "";
    if (kind === "correct") commitCorrect(current);
    else if (digits.length > 0) commitIncorrect(current, Number(digits));
  }

  function onAnswerKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") event.preventDefault();
  }

  function onAnswerBlur(event: FocusEvent<HTMLInputElement>) {
    if (phaseRef.current !== "play" || endedRef.current) return;
    const next = event.relatedTarget;
    if (next instanceof Element && next.closest("button, a")) return;
    window.setTimeout(() => {
      if (phaseRef.current !== "play" || endedRef.current) return;
      const focused = document.activeElement;
      if (focused instanceof Element && focused.closest("button, a")) return;
      inputRef.current?.focus();
    }, 0);
  }

  function holdFocus(event: PointerEvent<HTMLDivElement>) {
    if (phaseRef.current !== "play") return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest("input, button, a, label")) return;
    event.preventDefault();
  }

  function start(settings: ZetamacSettings) {
    saveSettings(settings);
    setStored(settings);
    setActive(settings);
    activeRef.current = settings;
    const now = performance.now();
    startedAtRef.current = now;
    shownAtRef.current = now;
    endedRef.current = false;
    solvingRef.current = false;
    mistakesRef.current = 0;
    scoreRef.current = 0;
    writeChain.current = Promise.resolve();
    const first = generateProblem(settings);
    problemRef.current = first;
    setProblem(first);
    setSolved([]);
    setRemainingMs(settings.seconds * 1000);
    setSaveError(null);
    setWrongFlash(false);
    setDroppedMistakes(0);
    setLive("");
    phaseRef.current = "play";
    const el = inputRef.current;
    if (el) {
      el.readOnly = false;
      el.value = "";
      el.focus();
    }
    setRunId((value) => value + 1);
    setPhase("play");
  }

  const score = solved.length;
  const slow = phase === "done" ? slowestSolved(solved) : [];
  const mistypeTotal =
    solved.reduce((sum, row) => sum + row.mistakes, 0) + (phase === "done" ? droppedMistakes : 0);
  const playing = phase === "play";

  return (
    <div className={styles.wrap}>
      {phase !== "setup" ? (
        <SessionBridge key={runId} settings={active} apiRef={apiRef} />
      ) : null}
      <div className={styles.column} onPointerDown={holdFocus}>
        {phase === "setup" ? (
          <Setup initial={stored} onStart={start} />
        ) : null}
        {playing ? (
          <div className={styles.play}>
            <div className={styles.hud}>
              <p className={styles.clock} data-testid="zetamac-time">
                <span className={styles.srOnly}>Time left </span>
                {formatClock(remainingMs)}
              </p>
              <p className={styles.solved}>
                <span className={styles.solvedNum} data-testid="zetamac-score">
                  {score}
                </span>
                <span className={styles.solvedLabel}>solved</span>
              </p>
            </div>
            <p
              id="zetamac-problem"
              className={styles.problem}
              data-testid="zetamac-problem"
              data-op={problem.op}
              data-a={problem.a}
              data-b={problem.b}
              data-expected={problem.expected}
              aria-label={speakProblem(problem)}
            >
              <span aria-hidden="true">
                {problem.a}
                <span className={styles.symbol}>{operationSymbol(problem.op)}</span>
                {problem.b}
              </span>
            </p>
          </div>
        ) : null}
        {phase === "done" ? (
          <Done
            score={score}
            seconds={active.seconds}
            slow={slow}
            solvedCount={solved.length}
            mistypes={mistypeTotal}
            saveError={saveError}
            replayRef={replayRef}
            onReplay={() => start(active)}
            onSettings={() => {
              phaseRef.current = "setup";
              setPhase("setup");
            }}
            onExit={onExit}
          />
        ) : null}
        <label className={playing ? styles.answerBlock : styles.ghost}
          aria-hidden={playing ? undefined : true}
        >
          <span className={playing ? styles.answerCaption : styles.srOnly}>Answer</span>
          <input
            ref={inputRef}
            className={
              playing
                ? wrongFlash
                  ? `${styles.answer} ${styles.answerBad}`
                  : styles.answer
                : styles.ghostInput
            }
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            enterKeyHint="done"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            name="zetamac-answer"
            aria-label="Answer"
            aria-describedby={playing ? "zetamac-problem zetamac-keys" : undefined}
            tabIndex={playing ? 0 : -1}
            readOnly={!playing}
            data-testid="zetamac-answer"
            onInput={onAnswer}
            onKeyDown={onAnswerKeyDown}
            onBlur={onAnswerBlur}
          />
          <span id="zetamac-keys" className={playing ? styles.keys : styles.srOnly}>
            Digits 0–9, Backspace
          </span>
          {playing && saveError ? (
            <span className={styles.hintBad} role="status">
              {saveError}
            </span>
          ) : null}
        </label>
        <p className={styles.srOnly} role="status" aria-live="polite">
          {live}
        </p>
      </div>
    </div>
  );
}

function SessionBridge({
  settings,
  apiRef,
}: {
  settings: ZetamacSettings;
  apiRef: { current: SprintApi | null };
}) {
  // Mounted only when a sprint starts, so the session meta is this run's settings.
  const { begin, endSession, recordMove } = useGameSession(zetamacGameId, settings, {
    autostart: false,
  });
  useEffect(() => {
    apiRef.current = { begin, endSession, recordMove };
  }, [apiRef, begin, endSession, recordMove]);
  useEffect(() => {
    void begin().catch(() => {});
  }, [begin]);
  return null;
}

function Setup({
  initial,
  onStart,
}: {
  initial: ZetamacSettings;
  onStart: (settings: ZetamacSettings) => void;
}) {
  const [draft, setDraft] = useState<SettingsDraft>(() => draftFromSettings(initial));
  const parsed: DraftResult = settingsFromDraft(draft);

  useEffect(() => {
    const next = settingsFromDraft(draft);
    if (next.ok) saveSettings(next.settings);
  }, [draft]);

  function toggle(op: ZetamacOp) {
    setDraft((current) => ({
      ...current,
      add: op === "add" ? !current.add : current.add,
      sub: op === "sub" ? !current.sub : current.sub,
      mul: op === "mul" ? !current.mul : current.mul,
      div: op === "div" ? !current.div : current.div,
    }));
  }

  return (
    <section className={styles.setup} aria-labelledby="zetamac-setup-title">
      <h2 id="zetamac-setup-title" className={styles.setupTitle}>
        Sprint
      </h2>
      <p className={styles.lede}>
        Type the answer. The next problem starts the moment it’s right — no Enter.
      </p>
      <div className={styles.presets} role="group" aria-label="Duration presets">
        {DURATION_PRESETS.map((seconds) => {
          const label = seconds % 60 === 0 ? `${seconds / 60} min` : `${seconds}s`;
          const selected = draft.seconds === String(seconds);
          return (
            <button
              key={seconds}
              type="button"
              className={selected ? styles.presetOn : styles.preset}
              aria-pressed={selected}
              onClick={() => setDraft((current) => ({ ...current, seconds: String(seconds) }))}
            >
              {label}
            </button>
          );
        })}
      </div>
      <label className={styles.secondsRow}>
        <span>Seconds</span>
        <input
          className={styles.secondsInput}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          aria-label="Seconds"
          value={draft.seconds}
          onChange={(event) =>
            setDraft((current) => ({ ...current, seconds: event.target.value }))
          }
        />
      </label>
      <div className={styles.ops} role="group" aria-label="Operations">
        {(["add", "sub", "mul", "div"] as const).map((op) => {
          const on = draft[op];
          return (
            <button
              key={op}
              type="button"
              className={on ? styles.opOn : styles.op}
              aria-pressed={on}
              onClick={() => toggle(op)}
            >
              <span>{OP_LABEL[op]}</span>
              <span className={styles.flag}>{on ? "On" : "Off"}</span>
            </button>
          );
        })}
      </div>
      <fieldset className={styles.ranges}>
        <legend className={styles.legend}>Addition operands</legend>
        <p className={styles.rangeNote}>Subtraction reverses these additions.</p>
        <RangeFields
          draft={draft}
          setDraft={setDraft}
          prefix="add"
          group="Addition"
        />
      </fieldset>
      <fieldset className={styles.ranges}>
        <legend className={styles.legend}>Multiplication factors</legend>
        <p className={styles.rangeNote}>Division reverses these multiplications.</p>
        <RangeFields
          draft={draft}
          setDraft={setDraft}
          prefix="mul"
          group="Multiplication"
        />
      </fieldset>
      <p id="zetamac-settings-error" className={styles.formError} role="status">
        {parsed.ok ? "" : parsed.message}
      </p>
      <button
        type="button"
        className={styles.primary}
        data-testid="zetamac-start"
        disabled={!parsed.ok}
        onClick={() => {
          if (parsed.ok) onStart(parsed.settings);
        }}
      >
        Start
      </button>
      <button
        type="button"
        className={styles.secondary}
        onClick={() => setDraft(draftFromSettings(defaultSettings()))}
      >
        Reset ranges
      </button>
    </section>
  );
}

function RangeFields({
  draft,
  setDraft,
  prefix,
  group,
}: {
  draft: SettingsDraft;
  setDraft: Dispatch<SetStateAction<SettingsDraft>>;
  prefix: "add" | "mul";
  group: string;
}) {
  const fields = [
    ["LeftMin", "left minimum"],
    ["LeftMax", "left maximum"],
    ["RightMin", "right minimum"],
    ["RightMax", "right maximum"],
  ] as const;
  return (
    <div className={styles.rangeTable}>
      <span />
      <span className={styles.colHead}>Min</span>
      <span className={styles.colHead}>Max</span>
      <span className={styles.rowHead}>Left</span>
      {fields.slice(0, 2).map(([suffix, name]) => {
        const key = `${prefix}${suffix}` as keyof SettingsDraft;
        return (
          <input
            key={suffix}
            className={styles.bound}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            aria-label={`${group} ${name}`}
            value={String(draft[key])}
            onChange={(event) =>
              setDraft((current) => ({ ...current, [key]: event.target.value }))
            }
          />
        );
      })}
      <span className={styles.rowHead}>Right</span>
      {fields.slice(2).map(([suffix, name]) => {
        const key = `${prefix}${suffix}` as keyof SettingsDraft;
        return (
          <input
            key={suffix}
            className={styles.bound}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            aria-label={`${group} ${name}`}
            value={String(draft[key])}
            onChange={(event) =>
              setDraft((current) => ({ ...current, [key]: event.target.value }))
            }
          />
        );
      })}
    </div>
  );
}

function Done({
  score,
  seconds,
  slow,
  solvedCount,
  mistypes,
  saveError,
  replayRef,
  onReplay,
  onSettings,
  onExit,
}: {
  score: number;
  seconds: number;
  slow: SolvedRow[];
  solvedCount: number;
  mistypes: number;
  saveError: string | null;
  replayRef: { current: HTMLButtonElement | null };
  onReplay: () => void;
  onSettings: () => void;
  onExit: () => void;
}) {
  return (
    <section className={styles.done} aria-labelledby="zetamac-done-title">
      <h2 id="zetamac-done-title" className={styles.scoreHero}>
        {score}
        <span className={styles.srOnly}>{score === 1 ? " problem solved" : " problems solved"}</span>
      </h2>
      <p className={styles.scoreLine}>in {seconds} seconds</p>
      {mistypes > 0 ? (
        <p className={styles.mistypeTotal}>
          {mistypes} {mistypes === 1 ? "mistype" : "mistypes"}
        </p>
      ) : null}
      <p className={styles.saved}>{saveError ?? "Saved on this device."}</p>
      {slow.length === 0 ? (
        <p className={styles.emptySlow}>No problems solved.</p>
      ) : (
        <>
          <h3 className={styles.subhead}>Slowest problems</h3>
          {solvedCount > slow.length ? (
            <p className={styles.more}>
              Showing the {slow.length} slowest of {solvedCount}.
            </p>
          ) : null}
          <ol className={styles.slowList}>
            {slow.map((row, index) => (
              <li key={`${row.problem.op}-${row.problem.a}-${row.problem.b}-${index}`} className={styles.slowItem}>
                <span className={styles.slowFact}>
                  {formatProblem(row.problem)} = {row.problem.expected}
                </span>
                <span className={styles.slowTime}>{formatDuration(row.durationMs)}</span>
                {row.mistakes > 0 ? (
                  <span className={styles.slowMeta}>
                    {row.mistakes} {row.mistakes === 1 ? "mistype" : "mistypes"}
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
        </>
      )}
      <div className={styles.doneActions}>
        <button ref={replayRef} type="button" className={styles.primary} onClick={onReplay}>
          Play again
        </button>
        <button type="button" className={styles.secondary} onClick={onSettings}>
          Settings
        </button>
        <button type="button" className={styles.secondary} onClick={onExit}>
          Home
        </button>
      </div>
    </section>
  );
}
