import { useId } from "react";
import type { SetCard as Card } from "./payload";
import styles from "./SetCard.module.css";

const COLORS = ["var(--set-red)", "var(--set-green)", "var(--set-purple)"] as const;

/**
 * Outlines in a 200×400 box, drawn to the Set with Friends card:
 * a stadium oval, a diamond, and a squiggle. Symbols sit side by side
 * on a landscape card. Shading is solid, horizontal stripes, or empty.
 */
const DIAMOND =
  "M98.5 10.3 10.7 199.6l88.2 189.7 88.9-190.4L98.5 10.3z";
const OVAL =
  "M11.5 95.9C11.5 51.3 48.9 13.9 93.5 13.9h12c44.6 0 82 37.4 82 82v206.1c0 44.6-37.4 82-82 82h-12c-44.6 0-82-37.4-82-82V95.9z";
const SQUIGGLE =
  "M67.9 12.7c43.2-6.7 107.4 6.6 121 58.8 13.7 52.1-44.8 161.5-45.1 204.6 4.6 57 83.8 87.9 22.3 105.8-61.5 17.9-126.1-1.9-143.7-41.9-17.6-40.1 49.3-120.1 46.1-188.1-3.1-68-21.9-70.3-49.6-80.2-27.7-9.9 5.7-52.3 48.9-59z";

const SHAPES = [DIAMOND, OVAL, SQUIGGLE] as const;

interface SetCardFaceProps {
  card: Card;
  marks: boolean;
}

export function SetCardFace({ card, marks }: SetCardFaceProps) {
  const [number, shape, colorIndex, shading] = card;
  const color = COLORS[colorIndex] ?? COLORS[0];
  const rawId = `s${useId().replace(/:/g, "")}`;
  const count = number + 1;

  return (
    <span className={styles.face}>
      {Array.from({ length: count }, (_, index) => (
        <svg
          key={index}
          className={styles.symbol}
          viewBox="0 0 200 400"
          aria-hidden="true"
          focusable="false"
        >
          <Symbol shape={shape} shading={shading} color={color} patternId={`${rawId}-${index}`} />
        </svg>
      ))}
      {marks ? <ColorPip colorIndex={colorIndex} color={color} /> : null}
    </span>
  );
}

function Symbol({
  shape,
  shading,
  color,
  patternId,
}: {
  shape: number;
  shading: number;
  color: string;
  patternId: string;
}) {
  const maskId = `${patternId}-mask`;
  const d = SHAPES[shape] ?? SHAPES[0];
  const striped = shading === 1;
  return (
    <>
      {striped ? (
        <defs>
          <pattern id={patternId} width="2" height="20" patternUnits="userSpaceOnUse">
            <rect width="2" height="8" fill="#fff" />
          </pattern>
          <mask
            id={maskId}
            maskUnits="userSpaceOnUse"
            maskContentUnits="userSpaceOnUse"
            x="0"
            y="0"
            width="200"
            height="400"
          >
            <rect width="200" height="400" fill={`url(#${patternId})`} />
          </mask>
        </defs>
      ) : null}
      <path
        d={d}
        fill={shading === 2 ? "transparent" : color}
        mask={striped ? `url(#${maskId})` : undefined}
      />
      <path d={d} fill="none" stroke={color} strokeWidth={18} strokeLinejoin="miter" />
    </>
  );
}

function ColorPip({ colorIndex, color }: { colorIndex: number; color: string }) {
  return (
    <svg className={styles.pip} viewBox="0 0 12 12" aria-hidden="true" focusable="false">
      {colorIndex === 1 ? (
        <polygon points="6,1.1 11.1,10.6 0.9,10.6" fill={color} />
      ) : colorIndex === 2 ? (
        <rect x="1.3" y="1.3" width="9.4" height="9.4" rx="1.5" fill={color} />
      ) : (
        <circle cx="6" cy="6" r="4.5" fill={color} />
      )}
    </svg>
  );
}
