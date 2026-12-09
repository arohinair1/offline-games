import { Link } from "react-router";
import type { GameStatsViewProps } from "../types";
import { formatDuration } from "./logic";
import { skillTrend, sprintSkillRollup, weakestSkillId, type SkillRollup, type SkillTrend } from "./skills";
import { skillById, SKILL_CATEGORIES } from "./taxonomy";
import styles from "./ZetamacStats.module.css";

export default function ZetamacStats({ moves }: GameStatsViewProps) {
  const zetamac = moves.some(
    (move) => move.gameId === "zetamac" && (move.correct === true || move.correct === false),
  );
  if (!zetamac) return null;

  const { ranked, hidden } = sprintSkillRollup(moves);
  const weakestId = weakestSkillId(moves);
  const weakest = weakestId ? skillById(weakestId) : undefined;
  const rankedIds = new Set(ranked.map((skill) => skill.id));
  const extras = SKILL_CATEGORIES.filter((skill) => {
    if (rankedIds.has(skill.id)) return false;
    return skillTrend(moves, skill.id, "drill") != null;
  });

  return (
    <section className={styles.practice} aria-labelledby="zetamac-practice">
      <h4 id="zetamac-practice">Practice</h4>
      <p className={styles.lead}>
        Slowest problems from sprints. Drills are weighted toward the facts you miss or take longest.
      </p>
      {weakest ? (
        <Link className={styles.weak} to="/play/zetamac?drill=weakest">
          Drill my weakest
          <span>{weakest.label}</span>
        </Link>
      ) : (
        <p className={styles.lead}>
          {hidden > 0
            ? "Not enough sprint tries to pick a weakest skill yet."
            : "Pick a skill and drill it."}
        </p>
      )}
      {weakest ? null : (
        <Link className={styles.drill} to="/play/zetamac?drill=pick">
          Pick a skill to drill
        </Link>
      )}
      <div className={styles.cards}>
        {ranked.map((skill) => (
          <SkillCard
            key={skill.id}
            skill={skill}
            weakest={skill.id === weakestId}
            sprintTrend={skillTrend(moves, skill.id, "sprint")}
            drillTrend={skillTrend(moves, skill.id, "drill")}
          />
        ))}
        {extras.map((skill) => (
          <article key={skill.id} className={styles.card}>
            <h5>{skill.label}</h5>
            <p className={styles.meta}>Not enough sprint tries to rank.</p>
            <TrendLines
              sprintTrend={skillTrend(moves, skill.id, "sprint")}
              drillTrend={skillTrend(moves, skill.id, "drill")}
            />
            <Link className={styles.drill} to={`/play/zetamac?drill=${skill.id}`}>
              Drill {skill.label}
            </Link>
          </article>
        ))}
      </div>
    </section>
  );
}

function SkillCard({
  skill,
  weakest,
  sprintTrend,
  drillTrend,
}: {
  skill: SkillRollup;
  weakest: boolean;
  sprintTrend: SkillTrend | null;
  drillTrend: SkillTrend | null;
}) {
  const time = skill.meanMs == null ? "Not enough solves to time" : `${formatDuration(skill.meanMs)} average`;
  return (
    <article className={weakest ? `${styles.card} ${styles.cardWeak}` : styles.card}>
      <h5>{skill.label}</h5>
      <p className={styles.meta}>
        {time}
        <span>
          {percent(skill.errorRate)} errors · {skill.attempts} {skill.attempts === 1 ? "try" : "tries"}
        </span>
      </p>
      {skill.slowest.length > 0 ? (
        <>
          <h6>Slowest problems</h6>
          <ol className={styles.examples}>
            {skill.slowest.map((example) => (
              <li key={example.label}>
                <span>{example.label}</span>
                <span>{formatDuration(example.durationMs)}</span>
              </li>
            ))}
          </ol>
        </>
      ) : null}
      <TrendLines sprintTrend={sprintTrend} drillTrend={drillTrend} />
      <Link className={styles.drill} to={`/play/zetamac?drill=${skill.id}`}>
        Drill {skill.label}
      </Link>
    </article>
  );
}

function TrendLines({
  sprintTrend,
  drillTrend,
}: {
  sprintTrend: SkillTrend | null;
  drillTrend: SkillTrend | null;
}) {
  const sprint = trendLine("Sprints", sprintTrend, 100);
  const drills = trendLine("Drills", drillTrend, 0);
  if (!sprint && !drills) return null;
  return (
    <div className={styles.trend}>
      {drills ? <p>{drills}</p> : null}
      {sprint ? <p>{sprint}</p> : null}
    </div>
  );
}

function trendLine(label: string, trend: SkillTrend | null, minGap: number): string | null {
  if (!trend || trend.earlierMeanMs == null || trend.recentMeanMs == null) return null;
  if (Math.abs(trend.recentMeanMs - trend.earlierMeanMs) < minGap) return null;
  return `${label} ${formatDuration(trend.earlierMeanMs)} → ${formatDuration(trend.recentMeanMs)}`;
}

function percent(ratio: number): string {
  if (!Number.isFinite(ratio)) return "—";
  return `${Math.round(ratio * 100)}%`;
}
