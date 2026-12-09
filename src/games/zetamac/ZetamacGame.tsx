import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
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
    setSessionMeta(meta);
    setProblem(first);
    setSolved([]);
    setRemainingMs(limitMs);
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

  return (
    <div className={styles.wrap}>
      {phase !== "setup" && sessionMeta != null ? (
        <SessionBridge key={runId} meta={sessionMeta} apiRef={apiRef} />
      ) : null}
      <div className={styles.column} onPointerDown={holdFocus}>
        {phase === "setup" ? (
          <>
            <div className={styles.presets} role="group" aria-label="Mode">
              <button
                type="button"
                className={activity === "sprint" ? styles.presetOn : styles.preset}
                aria-pressed={activity === "sprint"}
                onClick={() => setActivity("sprint")}
              >
                Sprint
              </button>
              <button
                type="button"
                className={activity === "drill" ? styles.presetOn : styles.preset}
                aria-pressed={activity === "drill"}
                onClick={() => setActivity("drill")}
              >
                Drill
              </button>
            </div>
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
          </>
        ) : null}
        {playing ? (
          <div className={styles.play}>
            {runMode.kind === "drill" ? (
              <p className={styles.drillSkill} data-testid="zetamac-drill-skill">
                {skillById(runMode.categoryId)?.label ?? "Drill"}
              </p>
            ) : null}
            <div className={styles.hud}>
              <p className={styles.clock} data-testid="zetamac-time">
                {runMode.kind === "drill" && runMode.goal === "problems" ? (
                  <>
                    <span className={styles.srOnly}>Progress </span>
                    {score} / {runMode.count}
                  </>
                ) : (
                  <>
                    <span className={styles.srOnly}>Time left </span>
                    {formatClock(remainingMs)}
                  </>
                )}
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
    <section className={styles.setup} aria-labelledby="zetamac-drill-title">
      <h2 id="zetamac-drill-title" className={styles.setupTitle}>
        Drill
      </h2>
      <p className={styles.lede}>
        Same as a sprint: the next problem starts when the answer is right. Facts you miss, or take
        longer on, come up more often.
      </p>
      {waiting ? (
        <p className={styles.rangeNote} role="status">
          Checking your sprint log…
        </p>
      ) : missedWeakest ? (
        <p className={styles.rangeNote} role="status">
          Not enough sprint tries to pick a weakest skill yet.
        </p>
      ) : weakestLabel && weakestLabel === skill?.label ? (
        <p className={styles.rangeNote} role="status">
          Your weakest sprint skill right now is {weakestLabel}.
        </p>
      ) : null}
      <label className={styles.skillLabel}>
        Skill
        <select
          className={styles.skillSelect}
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
      <p id="zetamac-skill-blurb" className={styles.rangeNote}>
        {skill?.blurb}
      </p>
      <div className={styles.presets} role="group" aria-label="Drill goal">
        <button
          type="button"
          className={goal === "problems" ? styles.presetOn : styles.preset}
          aria-pressed={goal === "problems"}
          onClick={() => onGoal("problems")}
        >
          {DRILL_PROBLEM_GOAL} problems
        </button>
        <button
          type="button"
          className={goal === "seconds" ? styles.presetOn : styles.preset}
          aria-pressed={goal === "seconds"}
          onClick={() => onGoal("seconds")}
        >
          {DRILL_SECOND_GOAL} seconds
        </button>
      </div>
      <button
        type="button"
        className={styles.primary}
        data-testid="zetamac-start-drill"
        disabled={starting || waiting}
        onClick={onStart}
      >
        {starting ? "Starting…" : "Start drill"}
      </button>
    </section>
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
      <p className={styles.drillSkill}>{label}</p>
      <h2 id="zetamac-drill-done" className={styles.scoreHero}>
        {score}
        <span className={styles.srOnly}>{score === 1 ? " problem solved" : " problems solved"}</span>
      </h2>
      <p className={styles.scoreLine}>
        {run.goal === "problems" ? `of ${run.count} problems` : `in ${run.count} seconds`}
      </p>
      <p className={styles.scoreLine}>
        {meanMs == null ? "No problems solved" : `${formatDuration(meanMs)} average`}
      </p>
      {mistypes > 0 ? (
        <p className={styles.mistypeTotal}>
          {mistypes} {mistypes === 1 ? "mistype" : "mistypes"}
        </p>
      ) : null}
      <p className={tone} data-testid="zetamac-drill-compare">
        {comparison.speed}
      </p>
      {comparison.errors ? <p className={styles.saved}>{comparison.errors}</p> : null}
      {prior ? (
        <p className={styles.saved}>
          Last drill: {prior.solved} solved · {formatDuration(prior.meanMs)} average
          {prior.errors > 0
            ? ` · ${prior.errors} ${prior.errors === 1 ? "mistype" : "mistypes"}`
            : ""}
        </p>
      ) : null}
      <p className={styles.saved}>{saveError ?? "Saved on this device."}</p>
      {slow.length > 0 ? (
        <>
          <h3 className={styles.subhead}>Slowest this drill</h3>
          <ol className={styles.slowList}>
            {slow.map((row, index) => (
              <li key={`${row.problem.op}-${row.problem.a}-${row.problem.b}-${index}`} className={styles.slowItem}>
                <span className={styles.slowFact}>
                  {formatProblem(row.problem)} = {row.problem.expected}
                </span>
                <span className={styles.slowTime}>{formatDuration(row.durationMs)}</span>
              </li>
            ))}
          </ol>
        </>
      ) : null}
      <div className={styles.doneActions}>
        <button ref={replayRef} type="button" className={styles.primary} onClick={onReplay}>
          Drill again
        </button>
        <button type="button" className={styles.secondary} onClick={onPick}>
          Another skill
        </button>
        <button type="button" className={styles.secondary} onClick={onExit}>
          Home
        </button>
      </div>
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
