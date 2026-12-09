import { Component, Suspense, createElement, useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { gameRegistry, getGame } from "../games/registry";
import type { GameStatsExtension } from "../games/types";
import { listMoves, listSessions } from "../stats";
import type { Move, Session } from "../stats";
import { BackupPanel } from "./BackupPanel";
import { BarChart, Sparkline } from "./charts";
import { analyzersFor, runAnalyzers } from "./extensions";
import { formatDuration, formatPercent, formatPlayTime, formatWhen } from "./format";
import {
  gameTrends,
  recentMoves,
  sessionsOverTime,
  totals,
  type GameTrend,
  type TimeSeries,
} from "./overview";
import styles from "./StatsScreen.module.css";

interface Log {
  sessions: Session[];
  moves: Move[];
}

export function StatsScreen() {
  const navigate = useNavigate();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [log, setLog] = useState<Log | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const goHome = useCallback(() => {
    void navigate("/");
  }, [navigate]);

  useEffect(() => {
    document.title = "Stats · Aloft";
    headingRef.current?.focus();
    return () => {
      document.title = "Aloft";
    };
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      goHome();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goHome]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([listSessions({ order: "asc" }), listMoves({ order: "desc" })])
      .then(([sessions, moves]) => {
        if (!cancelled) {
          setLog({ sessions, moves });
          setError(null);
        }
      })
      .catch(() => {
        if (!cancelled) setError("Couldn't read the log on this device.");
      });
    return () => {
      cancelled = true;
    };
  }, [tick]);

  const reload = useCallback(() => setTick((value) => value + 1), []);
  const summary = log ? totals(log.sessions, log.moves) : null;
  const series = log ? sessionsOverTime(log.sessions) : null;
  const trends = log ? gameTrends(log.sessions, log.moves, gameRegistry.map((game) => game.id)) : [];
  const recent = log ? recentMoves(log.moves) : [];
  const empty = summary != null && summary.sessions === 0 && summary.moves === 0;

  return (
    <main id="main" className={styles.page}>
      <header className={styles.bar}>
        <Link className={styles.back} to="/">
          Home
        </Link>
        <p className={styles.kicker}>On this device</p>
      </header>
      <h1 ref={headingRef} tabIndex={-1} className={styles.title}>
        Stats
      </h1>
      <p className={styles.lede}>Saved here, and nowhere else.</p>
      {error ? <p className={styles.bad}>{error}</p> : null}
      {log == null && error == null ? <p className={styles.sectionLead}>Loading stats…</p> : null}
      {summary && !empty ? (
        <>
          <section className={styles.panel} aria-labelledby="stats-totals">
            <h2 id="stats-totals">Totals</h2>
            <dl className={styles.tiles}>
              <Tile label="Sessions" value={String(summary.sessions)} />
              <Tile label="Moves" value={String(summary.moves)} />
              <Tile
                label="Accuracy"
                value={summary.accuracy == null ? "—" : formatPercent(summary.accuracy)}
              />
              <Tile label="Time played" value={formatPlayTime(summary.playMs)} />
            </dl>
          </section>
          {series && series.points.length > 0 ? <SessionsChart series={series} /> : null}
          {recent.length > 0 ? (
            <section className={styles.panel} aria-labelledby="stats-recent">
              <h2 id="stats-recent">Recent</h2>
              <ol className={styles.recent}>
                {recent.map((move) => (
                  <li key={move.id}>
                    <span className={styles.recentGame}>{gameTitle(move.gameId)}</span>
                    <ResultText correct={move.correct} />
                    <span className={styles.recentDuration}>{formatDuration(move.durationMs)}</span>
                    <time dateTime={isoStamp(move.at)}>{formatWhen(move.at)}</time>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
          {trends.length > 0 ? (
            <section aria-labelledby="stats-games">
              <h2 id="stats-games" className={styles.gamesHeading}>
                By game
              </h2>
              <div className={styles.games}>
                {trends.map((trend) => (
                  <GameCard key={trend.gameId} trend={trend} log={log} />
                ))}
              </div>
            </section>
          ) : null}
        </>
      ) : null}
      {empty ? (
        <p className={styles.empty}>Nothing saved on this device yet. Play a game, or import a backup.</p>
      ) : null}
      <BackupPanel onChanged={reload} />
    </main>
  );
}

export default StatsScreen;

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className={styles.tile}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function SessionsChart({ series }: { series: TimeSeries }) {
  const peak = series.points.reduce((best, point) => (point.value >= best.value ? point : best));
  const noun = series.grain === "week" ? "week" : "day";
  const busiest =
    peak.value > 0
      ? ` Busiest ${noun === "week" ? "week of" : "day"} ${peak.label}, ${peak.value} ${peak.value === 1 ? "session" : "sessions"}.`
      : "";
  const label = `Sessions over time. One bar per ${noun}.${busiest}`;
  return (
    <section className={styles.panel} aria-labelledby="stats-sessions">
      <h2 id="stats-sessions">Sessions</h2>
      <p className={styles.sectionLead}>
        One bar per {noun}.{busiest}
      </p>
      <BarChart label={label} points={series.points} />
    </section>
  );
}

function GameCard({ trend, log }: { trend: GameTrend; log: Log | null }) {
  if (!log) return null;
  const sessions = log.sessions.filter((session) => session.gameId === trend.gameId);
  const moves = log.moves.filter((move) => move.gameId === trend.gameId);
  const reports = runAnalyzers(analyzersFor(trend.gameId), { sessions, moves });
  const view = getGame(trend.gameId)?.stats?.view;
  const first = trend.points[0];
  const last = trend.points[trend.points.length - 1];
  const trendText =
    trend.points.length >= 2 && first != null && last != null
      ? `${formatPercent(first)} to ${formatPercent(last)} across sessions`
      : trend.points.length === 1 && first != null
        ? `${formatPercent(first)} this session`
        : "No scored moves yet";
  const sparkLabel =
    trend.points.length >= 2 && first != null && last != null
      ? `${gameTitle(trend.gameId)} accuracy from ${formatPercent(first)} to ${formatPercent(last)}`
      : "";
  const summary = [
    countLabel(trend.sessions, "session"),
    countLabel(trend.moves, "move"),
    trend.accuracy == null ? null : formatPercent(trend.accuracy),
  ]
    .filter((part) => part != null)
    .join(" · ");

  return (
    <article className={styles.game} aria-labelledby={`stats-game-${trend.gameId}`}>
      <header className={styles.gameHead}>
        <h3 id={`stats-game-${trend.gameId}`}>{gameTitle(trend.gameId)}</h3>
        {getGame(trend.gameId) ? (
          <Link className={styles.play} to={`/play/${trend.gameId}`}>
            Play
          </Link>
        ) : null}
      </header>
      <p className={styles.gameSummary}>{summary}</p>
      <p className={styles.trend}>{trendText}</p>
      {sparkLabel ? <Sparkline values={trend.points} label={sparkLabel} /> : null}
      {reports.map(({ analyzer, report }) => (
        <section key={analyzer.id} className={styles.analysis} aria-label={analyzer.title}>
          <h4>{analyzer.title}</h4>
          {analyzer.description ? <p className={styles.analysisLead}>{analyzer.description}</p> : null}
          {report.metrics && report.metrics.length > 0 ? (
            <dl className={styles.metrics}>
              {report.metrics.map((metric, index) => (
                <div key={`${metric.label}-${index}`}>
                  <dt>{metric.label}</dt>
                  <dd>
                    <span className={styles.metricValue}>{metric.value}</span>
                    {metric.hint ? <span className={styles.hint}>{metric.hint}</span> : null}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
          {report.rows && report.rows.length > 0 ? (
            <ul className={styles.rows}>
              {report.rows.map((row, index) => (
                <li key={`${row.label}-${index}`}>
                  <span className={styles.rowLabel}>{row.label}</span>
                  <span className={styles.rowMeta}>
                    {row.detail ? <span className={styles.detail}>{row.detail}</span> : null}
                    <span className={styles.rowValue}>{row.value}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {report.note ? <p className={styles.note}>{report.note}</p> : null}
        </section>
      ))}
      {view ? (
        <StatsPlugin view={view} sessions={sessions} moves={moves} title={gameTitle(trend.gameId)} />
      ) : null}
    </article>
  );
}

function StatsPlugin({
  view,
  sessions,
  moves,
  title,
}: {
  view: NonNullable<GameStatsExtension["view"]>;
  sessions: readonly Session[];
  moves: readonly Move[];
  title: string;
}) {
  return (
    <StatsViewBoundary>
      <Suspense fallback={<p className={styles.note}>Loading {title} stats…</p>}>
        {createElement(view, { sessions, moves })}
      </Suspense>
    </StatsViewBoundary>
  );
}

class StatsViewBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return <p className={styles.note}>This game's stats view hit a problem.</p>;
    }
    return this.props.children;
  }
}

function gameTitle(id: string): string {
  const named = getGame(id)?.name;
  if (named) return named;
  return id
    .split("-")
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function ResultText({ correct }: { correct: boolean | null }) {
  const tone = correct === true ? "good" : correct === false ? "bad" : "faint";
  return (
    <span className={`${styles.result} ${styles[tone]}`}>
      <ResultIcon tone={tone} />
      {resultLabel(correct)}
    </span>
  );
}

function ResultIcon({ tone }: { tone: "good" | "bad" | "faint" }) {
  const d =
    tone === "good"
      ? "M3.2 8.2 6.4 11.2 12.8 4.6"
      : tone === "bad"
        ? "M4.2 4.2 11.8 11.8M11.8 4.2 4.2 11.8"
        : "M3 8h10";
  return (
    <svg className={styles.glyph} viewBox="0 0 16 16" aria-hidden="true">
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

function resultLabel(correct: boolean | null): string {
  if (correct === true) return "Correct";
  if (correct === false) return "Incorrect";
  return "Unscored";
}

function countLabel(count: number, singular: string): string {
  return `${count} ${count === 1 ? singular : `${singular}s`}`;
}

function isoStamp(ms: number): string | undefined {
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return undefined;
  try {
    return date.toISOString();
  } catch {
    return undefined;
  }
}
