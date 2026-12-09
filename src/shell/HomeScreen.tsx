import { useEffect, useState } from "react";
import { Link } from "react-router";
import { gameRegistry } from "../games/registry";
import { countMoves } from "../stats";
import styles from "./HomeScreen.module.css";
import { Mark } from "./Mark";

export function HomeScreen() {
  const [savedMoves, setSavedMoves] = useState<number | null>(null);

  useEffect(() => {
    document.title = "Aloft";
  }, []);

  useEffect(() => {
    let cancelled = false;
    void countMoves()
      .then((count) => {
        if (!cancelled) setSavedMoves(count);
      })
      .catch(() => {
        if (!cancelled) setSavedMoves(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main id="main" className={styles.home}>
      <header className={styles.hero}>
        <p className={styles.kickerRow}>
          <Mark className={styles.mark} />
          Offline games
        </p>
        <h1 className={styles.wordmark}>Aloft</h1>
        <p className={styles.lede}>
          A pocket of games for the hours with no wifi. Open Aloft once online and it stays on
          this device.
        </p>
      </header>
      <section className={styles.games} aria-label="Games">
        {gameRegistry.length === 0 ? (
          <p>No games registered yet.</p>
        ) : (
          <ul className={styles.list}>
            {gameRegistry.map((game) => {
              const Icon = game.icon;
              return (
                <li key={game.id}>
                  <Link className={styles.card} data-game={game.id} to={`/play/${game.id}`}>
                    <span className={styles.iconPlate}>
                      <Icon className={styles.icon} />
                    </span>
                    <span className={styles.cardText}>
                      <span className={styles.cardName}>{game.name}</span>
                      <span className={styles.play}>Play</span>
                      <span className={styles.cardDesc}>{game.description}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <footer className={styles.foot}>
        <p>{savedCopy(savedMoves)}</p>
        <p>
          <Link className={styles.statsLink} to="/stats">
            Stats
          </Link>
          <span aria-hidden="true"> · </span>
          Works offline after the first visit.
        </p>
      </footer>
    </main>
  );
}

function savedCopy(count: number | null): string {
  if (count == null) return "Scores stay on this device.";
  if (count === 0) return "Nothing saved on this device yet.";
  if (count === 1) return "1 move saved on this device.";
  return `${count} moves saved on this device.`;
}
