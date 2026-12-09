import { useEffect, useRef } from "react";
import { cardKey, formatClock } from "./logic";
import type { SetCard } from "./payload";
import { SetCardFace } from "./SetCard";
import styles from "./SetGame.module.css";

export interface FoundEntry {
  id: number;
  cards: readonly [SetCard, SetCard, SetCard];
  atMs: number;
}

export function FoundLog({ entries }: { entries: readonly FoundEntry[] }) {
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const left = list.scrollWidth;
    const top = list.scrollHeight;
    if (typeof list.scrollTo === "function") list.scrollTo({ left, top });
    else {
      list.scrollLeft = left;
      list.scrollTop = top;
    }
  }, [entries.length]);

  return (
    <aside className={styles.log} aria-label="Sets found">
      <h2 className={styles.logTitle}>Found</h2>
      {entries.length === 0 ? (
        <p className={styles.logEmpty}>Sets you find show up here.</p>
      ) : (
        <ol ref={listRef} className={styles.logList}>
          {entries.map((entry) => (
            <li key={entry.id} className={styles.logItem}>
              <span className={styles.logTime}>{formatClock(entry.atMs)}</span>
              <span className={styles.logCards}>
                {entry.cards.map((card, index) => (
                  <span key={`${entry.id}-${index}-${cardKey(card)}`} className={styles.mini}>
                    <SetCardFace card={card} marks={false} />
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ol>
      )}
    </aside>
  );
}
