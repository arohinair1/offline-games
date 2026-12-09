import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type {
  Dispatch,
  FocusEvent,
  FormEvent,
  KeyboardEvent,
  PointerEvent,
  SetStateAction,
} from "react";
import { listMoves, nowEpochMs, useGameSession } from "../../stats";
import type { GamePlayProps } from "../types";
import {
  DRILL_PROBLEM_GOAL,
  DRILL_SECOND_GOAL,
  describeDrillComparison,
  generateDrillProblem,
  historiesForCategory,
  noteAttempt,
  parseDrillQuery,
  previousDrill,
  type DrillScore,
  type FactHistory,
} from "./drill";
import {
  type DraftResult,
  type SettingsDraft,
  type SolvedRow,
  type ZetamacProblem,
  classifyEntry,
  defaultSettings,
  digitsOnly,
  draftFromSettings,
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
import { weakestSkillId } from "./skills";
import { categoriesInGroup, factKey, skillById, SKILL_GROUPS } from "./taxonomy";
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

type RunMode =
  | { kind: "sprint" }
  | { kind: "drill"; categoryId: string; goal: "problems" | "seconds"; count: number };

const DEFAULT_SKILL = "add-two-digit-carry";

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
  const drillRequest = useState(() =>
    typeof window === "undefined"
      ? { open: false, categoryId: null, weakest: false }
      : parseDrillQuery(window.location.search),
  )[0];
  const [activity, setActivity] = useState<"sprint" | "drill">(drillRequest.open ? "drill" : "sprint");
  const [drillCategory, setDrillCategory] = useState(drillRequest.categoryId ?? DEFAULT_SKILL);
  const [drillGoal, setDrillGoal] = useState<"problems" | "seconds">("problems");
  const [starting, setStarting] = useState(false);
  const [weakestChecked, setWeakestChecked] = useState(!drillRequest.weakest);
  const [weakestLabel, setWeakestLabel] = useState<string | null>(null);
  const [runMode, setRunMode] = useState<RunMode>({ kind: "sprint" });
  const [sessionMeta, setSessionMeta] = useState<unknown>(null);
  const [priorDrill, setPriorDrill] = useState<DrillScore | null>(null);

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
  const runModeRef = useRef<RunMode>({ kind: "sprint" });
  const historyRef = useRef<Map<string, FactHistory>>(new Map());
  const lastKeyRef = useRef<string | null>(null);
  const startingRef = useRef(false);
  const categoryTouched = useRef(drillRequest.categoryId != null);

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
    const run = runModeRef.current;
    setLive(`${run.kind === "drill" ? "Drill done." : "Time."} ${scoreRef.current} solved.`);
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
    if (!drillRequest.weakest) return;
    let cancelled = false;
    void listMoves({ gameId: zetamacGameId })
      .then((moves) => {
        if (cancelled) return;
        const id = weakestSkillId(moves);
        const skill = id ? skillById(id) : undefined;
        if (skill && !categoryTouched.current) {
          setDrillCategory(skill.id);
          setWeakestLabel(skill.label);
        } else if (skill) {
          setWeakestLabel(skill.label);
        }
        setWeakestChecked(true);
      })
      .catch(() => {
        if (!cancelled) setWeakestChecked(true);
      });
    return () => {
      cancelled = true;
    };
  }, [drillRequest.weakest]);

  useEffect(() => {
    if (phase !== "play") return;
    const mode = runModeRef.current;
    const timed = mode.kind === "sprint" || mode.goal === "seconds";
    if (!timed) return;
    const total = mode.kind === "drill" ? mode.count * 1000 : activeRef.current.seconds * 1000;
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

  useEffect(() => {
    if (phase !== "play") return;
    const input = inputRef.current;
    if (!input) return;
    const pin = () => {
      input.scrollIntoView({ block: "center", inline: "nearest" });
    };
    const viewport = window.visualViewport;
    viewport?.addEventListener("resize", pin);
    return () => viewport?.removeEventListener("resize", pin);
  }, [phase, runId, problem]);

  const flashWrong = useCallback(() => {
    setWrongFlash(true);
    if (flashTimer.current != null) window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => {
      flashTimer.current = null;
      if (aliveRef.current) setWrongFlash(false);
    }, 220);
  }, []);

  const taggedPayload = useCallback((problem: ZetamacProblem, answer: number, settings: ZetamacSettings) => {
    const run = runModeRef.current;
    if (run.kind === "drill") {
      return movePayload(problem, answer, settings, { mode: "drill", category: run.categoryId });
    }
    return movePayload(problem, answer, settings, { mode: "sprint" });
  }, []);

  const commitCorrect = useCallback(
    (current: ZetamacProblem) => {
      if (endedRef.current || solvingRef.current) return;
      solvingRef.current = true;
      const durationMs = Math.max(0, performance.now() - shownAtRef.current);
      const mistakes = mistakesRef.current;
      mistakesRef.current = 0;
      const settings = activeRef.current;
      const run = runModeRef.current;
      if (run.kind === "drill") {
        const key = factKey(current);
        historyRef.current.set(key, noteAttempt(historyRef.current.get(key), true, durationMs));
        lastKeyRef.current = key;
      }
      scoreRef.current += 1;
      const reachedGoal =
        run.kind === "drill" && run.goal === "problems" && scoreRef.current >= run.count;
      if (!reachedGoal) {
        const next =
          run.kind === "drill"
            ? generateDrillProblem(run.categoryId, historyRef.current, Math.random, lastKeyRef.current)
            : generateProblem(settings);
        problemRef.current = next;
        shownAtRef.current = performance.now();
        setProblem(next);
      }
      if (inputRef.current) inputRef.current.value = "";
      setSolved((rows) => [...rows, { problem: current, durationMs, mistakes }]);
      setLive(`Correct. ${speakProblem(current)} is ${current.expected}. Score ${scoreRef.current}.`);
      enqueue(() =>
        persistMove({
          durationMs,
          correct: true,
          payload: taggedPayload(current, current.expected, settings),
        }).catch((caught: unknown) => {
          if (!aliveRef.current) return;
          setSaveError(caught instanceof Error ? caught.message : "Couldn't save that answer.");
        }),
      );
      solvingRef.current = false;
      if (reachedGoal) void finish();
    },
    [enqueue, finish, persistMove, taggedPayload],
  );

  const commitIncorrect = useCallback(
    (current: ZetamacProblem, answer: number) => {
      if (endedRef.current || !Number.isInteger(answer)) return;
      const durationMs = Math.max(0, performance.now() - shownAtRef.current);
      mistakesRef.current += 1;
      const run = runModeRef.current;
      if (run.kind === "drill") {
        const key = factKey(current);
        historyRef.current.set(key, noteAttempt(historyRef.current.get(key), false, durationMs));
      }
      if (inputRef.current) inputRef.current.value = "";
      flashWrong();
      setLive("Not a match. Keep going.");
      const settings = activeRef.current;
      enqueue(() =>
        persistMove({
          durationMs,
          correct: false,
          payload: taggedPayload(current, answer, settings),
        }).catch((caught: unknown) => {
          if (!aliveRef.current) return;
          setSaveError(caught instanceof Error ? caught.message : "Couldn't save that answer.");
        }),
      );
    },
    [enqueue, flashWrong, persistMove, taggedPayload],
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

  function beginPlay(first: ZetamacProblem, limitMs: number, meta: unknown) {
    const now = performance.now();
    startedAtRef.current = now;
    shownAtRef.current = now;
    endedRef.current = false;
    solvingRef.current = false;
    mistakesRef.current = 0;
    scoreRef.current = 0;
    writeChain.current = Promise.resolve();
    problemRef.current = first;
    phaseRef.current = "play";
    // Paint the field before focusing so a phone keypad opens on the visible input.
    flushSync(() => {
      setSessionMeta(meta);
      setProblem(first);
      setSolved([]);
      setRemainingMs(limitMs);
      setSaveError(null);
      setWrongFlash(false);
      setDroppedMistakes(0);
      setLive("");
      setRunId((value) => value + 1);
      setPhase("play");
    });
    const el = inputRef.current;
    if (el) {
      el.readOnly = false;
      el.value = "";
      el.focus();
    }
  }

  function start(settings: ZetamacSettings) {
    saveSettings(settings);
    setStored(settings);
    setActive(settings);
    activeRef.current = settings;
    const run: RunMode = { kind: "sprint" };
    runModeRef.current = run;
    setRunMode(run);
    setPriorDrill(null);
    beginPlay(generateProblem(settings), settings.seconds * 1000, sprintMeta(settings));
  }

  async function startDrill() {
    if (startingRef.current) return;
    startingRef.current = true;
    setStarting(true);
    const categoryId = drillCategory;
    const goal = drillGoal;
    const count = goal === "problems" ? DRILL_PROBLEM_GOAL : DRILL_SECOND_GOAL;
    let logged: Awaited<ReturnType<typeof listMoves>>;
    try {
      logged = await listMoves({ gameId: zetamacGameId });
    } catch {
      logged = [];
    }
    if (!aliveRef.current) return;
    historyRef.current = historiesForCategory(logged, categoryId);
    lastKeyRef.current = null;
    const prior = previousDrill(logged, categoryId);
    setPriorDrill(prior);
    const run: RunMode = { kind: "drill", categoryId, goal, count };
    runModeRef.current = run;
    setRunMode(run);
    beginPlay(
      generateDrillProblem(categoryId, historyRef.current, Math.random, null),
      goal === "seconds" ? count * 1000 : 0,
      { mode: "drill", category: categoryId, goal, count },
    );
    startingRef.current = false;
    if (aliveRef.current) setStarting(false);
  }

  const score = solved.length;
  const slow = phase === "done" ? slowestSolved(solved) : [];
  const mistypeTotal =
    solved.reduce((sum, row) => sum + row.mistakes, 0) + (phase === "done" ? droppedMistakes : 0);
  const playing = phase === "play";
  const secondsLeft = Math.max(0, Math.ceil(remainingMs / 1000));
  const problemDrill = playing && runMode.kind === "drill" && runMode.goal === "problems";

  return (
    <div className={styles.root} data-phase={phase} onPointerDown={holdFocus}>
      {phase !== "setup" && sessionMeta != null ? (
        <SessionBridge key={runId} meta={sessionMeta} apiRef={apiRef} />
      ) : null}
      {phase === "setup" ? (
        <div className={styles.sheet}>
          <fieldset className={styles.mode}>
            <legend className={styles.srOnly}>Mode</legend>
            <label>
              <input
                type="radio"
                name="zetamac-mode"
                checked={activity === "sprint"}
                onChange={() => setActivity("sprint")}
              />
              Sprint
            </label>
            <label>
              <input
                type="radio"
                name="zetamac-mode"
                checked={activity === "drill"}
                onChange={() => setActivity("drill")}
              />
              Drill
            </label>
          </fieldset>
          {activity === "sprint" ? (
            <Setup initial={stored} onStart={start} />
          ) : (
            <DrillSetup
              categoryId={drillCategory}
              goal={drillGoal}
              starting={starting}
              waiting={drillRequest.weakest && !weakestChecked}
              weakestLabel={drillRequest.weakest ? weakestLabel : null}
              missedWeakest={drillRequest.weakest && weakestChecked && weakestLabel == null}
              onCategory={(id) => {
                categoryTouched.current = true;
                setDrillCategory(id);
              }}
              onGoal={setDrillGoal}
              onStart={() => void startDrill()}
            />
          )}
        </div>
      ) : null}
      {playing ? (
        <div className={styles.hud}>
          <p className={styles.hudSide} data-testid="zetamac-time">
            {problemDrill && runMode.kind === "drill" ? (
              <>
                <span className={styles.srOnly}>Progress </span>
                {score} / {runMode.count}
              </>
            ) : (
              <>Seconds left: {secondsLeft}</>
            )}
          </p>
          <p className={styles.hudSide}>
            Score: <span data-testid="zetamac-score">{score}</span>
          </p>
        </div>
      ) : null}
      {playing && runMode.kind === "drill" ? (
        <p className={styles.drillSkill} data-testid="zetamac-drill-skill">
          {skillById(runMode.categoryId)?.label ?? "Drill"}
        </p>
      ) : null}
      <div className={styles.band} data-phase={phase}>
        <div className={styles.expr}>
          {playing ? (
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
                {problem.a} {operationSymbol(problem.op)} {problem.b}
              </span>
            </p>
          ) : null}
          <span className={styles.field}>
            {playing ? (
              <span className={styles.equals} aria-hidden="true">
                =
              </span>
            ) : null}
            <label className={playing ? styles.answerLabel : styles.ghost} aria-hidden={playing ? undefined : true}>
              <span className={styles.srOnly}>Answer</span>
              <input
                ref={inputRef}
                className={playing && wrongFlash ? `${styles.answer} ${styles.miss}` : styles.answer}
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
            </label>
          </span>
        </div>
        {playing ? (
          <p id="zetamac-keys" className={styles.keys}>
            Digits 0–9, Backspace
          </p>
        ) : null}
        {playing && saveError ? (
          <p className={styles.formError} role="status">
            {saveError}
          </p>
        ) : null}
        {phase === "done" && runMode.kind === "sprint" ? (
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
              setActivity("sprint");
              setPhase("setup");
            }}
            onExit={onExit}
          />
        ) : null}
        {phase === "done" && runMode.kind === "drill" ? (
          <DrillDone
            score={score}
            run={runMode}
            solved={solved}
            mistypes={mistypeTotal}
            prior={priorDrill}
            slow={slow}
            saveError={saveError}
            replayRef={replayRef}
            onReplay={() => void startDrill()}
            onPick={() => {
              phaseRef.current = "setup";
              setActivity("drill");
              setPhase("setup");
            }}
            onExit={onExit}
          />
        ) : null}
      </div>
      <p className={styles.srOnly} role="status" aria-live="polite">
        {live}
      </p>
    </div>
  );
}

function sprintMeta(settings: ZetamacSettings) {
  return {
    seconds: settings.seconds,
    operations: [...settings.operations],
    ranges: settings.ranges,
    mode: "sprint" as const,
  };
}

function SessionBridge({
  meta,
  apiRef,
}: {
  meta: unknown;
  apiRef: { current: SprintApi | null };
}) {
  // Mounted only when a run starts, so the session meta is this sprint or drill.
  const { begin, endSession, recordMove } = useGameSession(zetamacGameId, meta, {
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

const DURATION_OPTIONS = ["30", "60", "120", "300", "600"] as const;

function DrillSetup({
  categoryId,
  goal,
  starting,
  waiting,
  weakestLabel,
  missedWeakest,
  onCategory,
  onGoal,
  onStart,
}: {
  categoryId: string;
  goal: "problems" | "seconds";
  starting: boolean;
  waiting: boolean;
  weakestLabel: string | null;
  missedWeakest: boolean;
  onCategory: (id: string) => void;
  onGoal: (goal: "problems" | "seconds") => void;
  onStart: () => void;
}) {
  const skill = skillById(categoryId);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!starting && !waiting) onStart();
      }}
    >
      <h2 id="zetamac-drill-title" className={styles.sheetTitle}>
        Drill
      </h2>
      <p className={styles.lede}>
        Same rules as a sprint. Facts you miss, or take longer on, come up more often.
      </p>
      {waiting ? (
        <p className={styles.note} role="status">
          Checking your sprint log…
        </p>
      ) : missedWeakest ? (
        <p className={styles.note} role="status">
          Not enough sprint tries to pick a weakest skill yet.
        </p>
      ) : weakestLabel && weakestLabel === skill?.label ? (
        <p className={styles.note} role="status">
          Your weakest sprint skill right now is {weakestLabel}.
        </p>
      ) : null}
      <label className={styles.stackLabel}>
        Skill
        <select
          className={styles.select}
          value={categoryId}
          aria-describedby="zetamac-skill-blurb"
          onChange={(event) => onCategory(event.target.value)}
        >
          {SKILL_GROUPS.map((group) => (
            <optgroup key={group.id} label={group.label}>
              {categoriesInGroup(group.id).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      <p id="zetamac-skill-blurb" className={styles.note}>
        {skill?.blurb}
      </p>
      <fieldset className={styles.mode}>
        <legend className={styles.srOnly}>Drill goal</legend>
        <label>
          <input
            type="radio"
            name="zetamac-goal"
            checked={goal === "problems"}
            onChange={() => onGoal("problems")}
          />
          {DRILL_PROBLEM_GOAL} problems
        </label>
        <label>
          <input
            type="radio"
            name="zetamac-goal"
            checked={goal === "seconds"}
            onChange={() => onGoal("seconds")}
          />
          {DRILL_SECOND_GOAL} seconds
        </label>
      </fieldset>
      <div className={styles.actions}>
        <button
          type="submit"
          className={styles.start}
          data-testid="zetamac-start-drill"
          disabled={starting || waiting}
        >
          {starting ? "Starting…" : "Start drill"}
        </button>
      </div>
    </form>
  );
}

function DrillDone({
  score,
  run,
  solved,
  mistypes,
  prior,
  slow,
  saveError,
  replayRef,
  onReplay,
  onPick,
  onExit,
}: {
  score: number;
  run: Extract<RunMode, { kind: "drill" }>;
  solved: SolvedRow[];
  mistypes: number;
  prior: DrillScore | null;
  slow: SolvedRow[];
  saveError: string | null;
  replayRef: { current: HTMLButtonElement | null };
  onReplay: () => void;
  onPick: () => void;
  onExit: () => void;
}) {
  const meanMs =
    solved.length === 0 ? null : solved.reduce((sum, row) => sum + row.durationMs, 0) / solved.length;
  const comparison = describeDrillComparison(
    { meanMs, errors: mistypes },
    prior ? { meanMs: prior.meanMs, errors: prior.errors } : null,
  );
  const tone =
    comparison.tone === "faster" ? styles.faster : comparison.tone === "slower" ? styles.slower : styles.same;
  const label = skillById(run.categoryId)?.label ?? "This skill";
  return (
    <section className={styles.done} aria-labelledby="zetamac-drill-done">
      <p className={styles.note}>{label}</p>
      <h2 id="zetamac-drill-done" className={styles.scoreLine}>
        Score: {score}
        <span className={styles.srOnly}>{score === 1 ? " problem solved" : " problems solved"}</span>
      </h2>
      <p className={styles.note}>
        {run.goal === "problems" ? `of ${run.count} problems` : `in ${run.count} seconds`}
        {meanMs == null ? "" : ` · ${formatDuration(meanMs)} average`}
      </p>
      {mistypes > 0 ? (
        <p className={styles.note}>
          {mistypes} {mistypes === 1 ? "mistype" : "mistypes"}
        </p>
      ) : null}
      <p className={tone} data-testid="zetamac-drill-compare">
        {comparison.speed}
      </p>
      {comparison.errors ? <p className={styles.note}>{comparison.errors}</p> : null}
      {prior ? (
        <p className={styles.note}>
          Last drill: {prior.solved} solved · {formatDuration(prior.meanMs)} average
          {prior.errors > 0
            ? ` · ${prior.errors} ${prior.errors === 1 ? "mistype" : "mistypes"}`
            : ""}
        </p>
      ) : null}
      <p className={styles.note}>{saveError ?? "Saved on this device."}</p>
      {slow.length > 0 ? (
        <>
          <h3 className={styles.subhead}>Slowest this drill</h3>
          <ol className={styles.slowList}>
            {slow.map((row, index) => (
              <li key={`${row.problem.op}-${row.problem.a}-${row.problem.b}-${index}`}>
                <span>
                  {formatProblem(row.problem)} = {row.problem.expected}
                </span>
                <span>{formatDuration(row.durationMs)}</span>
              </li>
            ))}
          </ol>
        </>
      ) : null}
      <p className={styles.endLinks}>
        <button ref={replayRef} type="button" className={styles.linkButton} onClick={onReplay}>
          Try again
        </button>
        {" or "}
        <button type="button" className={styles.linkButton} onClick={onPick}>
          pick another skill
        </button>
        .
      </p>
      <p className={styles.endLinks}>
        <button type="button" className={styles.linkButton} onClick={onExit}>
          Home
        </button>
      </p>
    </section>
  );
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
  const knownDuration = (DURATION_OPTIONS as readonly string[]).includes(draft.seconds);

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
    <form
      aria-labelledby="zetamac-setup-title"
      onSubmit={(event) => {
        event.preventDefault();
        if (parsed.ok) onStart(parsed.settings);
      }}
    >
      <h2 id="zetamac-setup-title" className={styles.sheetTitle}>
        Arithmetic Game
      </h2>
      <p className={styles.lede}>
        A fast speed drill. You get two minutes to solve as many problems as you can.
      </p>
      <p className={styles.lede}>Type the answer. The next problem starts the moment it’s right.</p>
      <dl className={styles.options}>
        <dt>
          <label>
            <input type="checkbox" checked={draft.add} onChange={() => toggle("add")} />
            Addition
          </label>
        </dt>
        <dd>
          <RangeLine draft={draft} setDraft={setDraft} prefix="add" group="Addition" symbol="+" />
        </dd>
        <dt>
          <label>
            <input type="checkbox" checked={draft.sub} onChange={() => toggle("sub")} />
            Subtraction
          </label>
        </dt>
        <dd>Addition problems in reverse.</dd>
        <dt>
          <label>
            <input type="checkbox" checked={draft.mul} onChange={() => toggle("mul")} />
            Multiplication
          </label>
        </dt>
        <dd>
          <RangeLine
            draft={draft}
            setDraft={setDraft}
            prefix="mul"
            group="Multiplication"
            symbol="×"
          />
        </dd>
        <dt>
          <label>
            <input type="checkbox" checked={draft.div} onChange={() => toggle("div")} />
            Division
          </label>
        </dt>
        <dd>Multiplication problems in reverse.</dd>
      </dl>
      <p id="zetamac-settings-error" className={styles.formError} role="status">
        {parsed.ok ? "" : parsed.message}
      </p>
      <div className={styles.actions}>
        <label>
          Duration
          <select
            className={styles.select}
            aria-label="Duration"
            value={knownDuration ? draft.seconds : "custom"}
            onChange={(event) => {
              const value = event.target.value;
              if (value === "custom") return;
              setDraft((current) => ({ ...current, seconds: value }));
            }}
          >
            {DURATION_OPTIONS.map((seconds) => (
              <option key={seconds} value={seconds}>
                {seconds} seconds
              </option>
            ))}
            {knownDuration ? null : (
              <option value="custom">
                {draft.seconds.trim() === "" ? "Custom" : `${draft.seconds} seconds`}
              </option>
            )}
          </select>
        </label>
        <label>
          Seconds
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
        <button type="submit" className={styles.start} data-testid="zetamac-start" disabled={!parsed.ok}>
          Start
        </button>
      </div>
      <button
        type="button"
        className={styles.linkButton}
        onClick={() => setDraft(draftFromSettings(defaultSettings()))}
      >
        Reset ranges
      </button>
    </form>
  );
}

function RangeLine({
  draft,
  setDraft,
  prefix,
  group,
  symbol,
}: {
  draft: SettingsDraft;
  setDraft: Dispatch<SetStateAction<SettingsDraft>>;
  prefix: "add" | "mul";
  group: string;
  symbol: string;
}) {
  const fields = [
    ["LeftMin", "left minimum"],
    ["LeftMax", "left maximum"],
    ["RightMin", "right minimum"],
    ["RightMax", "right maximum"],
  ] as const;
  const inputs = fields.map(([suffix, name]) => {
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
        onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value }))}
      />
    );
  });
  return (
    <span className={styles.rangeLine}>
      <span>Range:</span>
      <span className={styles.rangeGroup}>
        <span>(</span>
        {inputs[0]}
        <span>to</span>
        {inputs[1]}
        <span>)</span>
      </span>
      <span className={styles.rangeGroup}>
        <span>{symbol}</span>
        <span>(</span>
        {inputs[2]}
        <span>to</span>
        {inputs[3]}
        <span>)</span>
      </span>
    </span>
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
      <h2 id="zetamac-done-title" className={styles.scoreLine}>
        Score: {score}
        <span className={styles.srOnly}>{score === 1 ? " problem solved" : " problems solved"}</span>
      </h2>
      <p className={styles.endLinks}>
        <button ref={replayRef} type="button" className={styles.linkButton} onClick={onReplay}>
          Try again
        </button>
        {" or "}
        <button type="button" className={styles.linkButton} onClick={onSettings}>
          change settings
        </button>
        .
      </p>
      <p className={styles.note}>in {seconds} seconds</p>
      {mistypes > 0 ? (
        <p className={styles.note}>
          {mistypes} {mistypes === 1 ? "mistype" : "mistypes"}
        </p>
      ) : null}
      <p className={styles.note}>{saveError ?? "Saved on this device."}</p>
      {slow.length === 0 ? (
        <p className={styles.note}>No problems solved.</p>
      ) : (
        <>
          <h3 className={styles.subhead}>Slowest problems</h3>
          {solvedCount > slow.length ? (
            <p className={styles.note}>
              Showing the {slow.length} slowest of {solvedCount}.
            </p>
          ) : null}
          <ol className={styles.slowList}>
            {slow.map((row, index) => (
              <li key={`${row.problem.op}-${row.problem.a}-${row.problem.b}-${index}`}>
                <span>
                  {formatProblem(row.problem)} = {row.problem.expected}
                </span>
                <span>{formatDuration(row.durationMs)}</span>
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
      <p className={styles.endLinks}>
        <button type="button" className={styles.linkButton} onClick={onExit}>
          Home
        </button>
      </p>
    </section>
  );
}
