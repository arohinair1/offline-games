import { Link } from "react-router";
import type { GameStatsViewProps } from "../types";
import { cardLabel } from "./logic";
import { differenceHeading } from "./patterns";
import { SetCardFace } from "./SetCard";
import { buildTypeCatalog, formatFindTime, type TypeSummary } from "./typeStats";
import styles from "./SetStats.module.css";

export default function SetStats({ sessions, moves }: GameStatsViewProps) {
  const catalog = buildTypeCatalog({ sessions, moves });
  const groups = [4, 3, 2, 1, 0];
  const weakest = catalog.weakest;

  return (
    <section className={styles.wrap} aria-labelledby="set-type-catalog">
      <h4 id="set-type-catalog" className={styles.catalogTitle}>
        Every type
      </h4>
      <div className={styles.weakest}>
        <Link className={styles.drillPrimary} to="/play/set?practice=weakest">
          Practice my weakest
        </Link>
        <p className={styles.lead}>
          {weakest
            ? `Slowest so far: ${weakest.label}.`
            : "Not enough classic sets of one type yet. This drills all four different."}
        </p>
      </div>
      {groups.map((count) => {
        const types = catalog.types.filter((type) => type.differenceCount === count);
        if (types.length === 0) return null;
        return (
          <section key={count} className={styles.group} aria-label={differenceHeading(count)}>
            <h5 className={styles.groupTitle}>{differenceHeading(count)}</h5>
            <ul className={styles.list}>
              {types.map((type) => (
                <li key={type.code}>
                  <TypeRow type={type} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </section>
  );
}

function TypeRow({ type }: { type: TypeSummary }) {
  const cards = type.example;
  const caption = !type.playable
    ? "Not a real set. The three cards would be identical."
    : type.exampleSource === "history"
      ? "From your games"
      : "Example";

  return (
    <article className={styles.type} data-type={type.code}>
      <h6 className={styles.typeName}>{type.label}</h6>
      {cards ? (
        <figure className={styles.trio} aria-label={`${caption}. ${cards.map((card) => cardLabel(card)).join(", ")}`}>
          <div className={styles.examples} aria-hidden="true">
            {cards.map((card, index) => (
              <div
                key={`${type.code}-${index}`}
                className={styles.example}
                data-testid="type-example"
                data-card={card.join(",")}
              >
                <SetCardFace card={card} marks={false} />
              </div>
            ))}
          </div>
          <figcaption className={styles.caption}>{caption}</figcaption>
        </figure>
      ) : null}
      <p className={styles.counts}>{classicLine(type)}</p>
      {type.practiceCount > 0 ? (
        <p className={styles.counts}>{practiceLine(type)}</p>
      ) : null}
      {type.playable ? (
        <Link
          className={styles.drill}
          to={`/play/set?practice=${type.code}`}
          aria-label={`Practice ${type.label}`}
        >
          Practice this type
        </Link>
      ) : (
        <p className={styles.unranked}>Nothing to practice here.</p>
      )}
    </article>
  );
}

function classicLine(type: TypeSummary): string {
  if (type.classicCount === 0) return "None in classic or junior yet";
  const noun = type.classicCount === 1 ? "set" : "sets";
  const average = formatFindTime(type.classicMean ?? 0);
  const ranked = type.ranked ? "" : " · not ranked yet";
  return `${type.classicCount} ${noun} · ${average} average${ranked}`;
}

function practiceLine(type: TypeSummary): string {
  const noun = type.practiceCount === 1 ? "set" : "sets";
  return `Practice ${formatFindTime(type.practiceMean ?? 0)} · ${type.practiceCount} ${noun}`;
}
