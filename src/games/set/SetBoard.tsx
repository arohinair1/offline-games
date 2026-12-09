import { cardKey, cardKeyCap, cardLabel } from "./logic";
import type { SetCard } from "./payload";
import { SetCardFace } from "./SetCard";
import styles from "./SetGame.module.css";

export interface SetFlash {
  tone: "good" | "bad";
  indexes: readonly number[];
}

export function SetBoard({
  cards,
  columns,
  marks,
  selected,
  hintIndexes,
  flash,
  onChoose,
}: {
  cards: readonly SetCard[];
  columns: 3 | 4;
  marks: boolean;
  selected: readonly number[];
  hintIndexes: readonly number[];
  flash: SetFlash | null;
  onChoose: (index: number) => void;
}) {
  return (
    <div
      className={styles.board}
      data-testid="set-board"
      data-cols={columns}
      data-marks={marks ? "true" : "false"}
      role="group"
      aria-label="Cards on the table"
    >
      {cards.map((card, index) => {
        const keyCap = cardKeyCap(index, columns);
        const picked = selected.includes(index);
        const hinted = hintIndexes.includes(index);
        const flashed = flash?.indexes.includes(index) ?? false;
        const label = cardLabel(card);
        return (
          <button
            key={cardKey(card)}
            type="button"
            className={cx(
              styles.tile,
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
              keyCap ? `${label}, key ${keyCap.toUpperCase()}${hinted ? ", hinted" : ""}` : label
            }
            onClick={() => onChoose(index)}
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
  );
}

function cx(...names: Array<string | false | null | undefined>): string {
  return names.filter((name): name is string => Boolean(name)).join(" ");
}
