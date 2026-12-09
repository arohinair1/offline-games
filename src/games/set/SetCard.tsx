import { useId } from "react";
import type { SetCard as Card } from "./payload";

const COLORS = ["var(--set-red)", "var(--set-green)", "var(--set-purple)"] as const;
const PAPER = "var(--set-paper)";
/** Vertical S, same box as the diamond and oval. Original curve, not the commercial squiggle. */
const SQUIGGLE = "M0,-12 C-11,-10.5 -11,-3.2 0,0 C11,3.2 11,10.5 0,12";

interface SetCardFaceProps {
  card: Card;
  marks: boolean;
}

export function SetCardFace({ card, marks }: SetCardFaceProps) {
  const [number, shape, colorIndex, shading] = card;
  const color = COLORS[colorIndex] ?? COLORS[0];
  const rawId = useId().replace(/:/g, "");
  const patternId = `set-stripe-${rawId}`;
  const count = number + 1;
  const centers = count === 1 ? [78] : count === 2 ? [58, 100] : [44, 78, 112];

  return (
    <svg viewBox="0 0 100 146" aria-hidden="true" focusable="false">
      {shading === 1 ? (
        <defs>
          <pattern
            id={patternId}
            patternUnits="userSpaceOnUse"
            width="7"
            height="7"
            patternTransform="rotate(40)"
          >
            <line x1="0" y1="0" x2="0" y2="7" stroke={color} strokeWidth="3.1" />
          </pattern>
        </defs>
      ) : null}
      {centers.map((y) => (
        <g key={y} transform={`translate(50 ${y})`}>
          <Symbol
            shape={shape}
            shading={shading}
            color={color}
            patternId={patternId}
            maskId={`${rawId}-${y}`}
          />
        </g>
      ))}
      {marks ? <ColorPip colorIndex={colorIndex} color={color} /> : null}
    </svg>
  );
}

function Symbol({
  shape,
  shading,
  color,
  patternId,
  maskId,
}: {
  shape: number;
  shading: number;
  color: string;
  patternId: string;
  maskId: string;
}) {
  if (shape === 2) return <Squiggle shading={shading} color={color} patternId={patternId} maskId={maskId} />;
  const paint =
    shading === 1
      ? { fill: `url(#${patternId})`, stroke: color, strokeWidth: 2.3 }
      : shading === 2
        ? { fill: "none", stroke: color, strokeWidth: 3.4 }
        : { fill: color, stroke: "none" as const };
  const line = { strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
  if (shape === 1) return <ellipse cx="0" cy="0" rx="12" ry="16.2" {...paint} {...line} />;
  return <polygon points="0,-16.2 13.2,0 0,16.2 -13.2,0" {...paint} {...line} />;
}

function Squiggle({
  shading,
  color,
  patternId,
  maskId,
}: {
  shading: number;
  color: string;
  patternId: string;
  maskId: string;
}) {
  if (shading === 2) {
    return <path d={SQUIGGLE} fill="none" stroke={color} strokeWidth={3.1} strokeLinecap="round" />;
  }
  if (shading === 0) {
    return <path d={SQUIGGLE} fill="none" stroke={color} strokeWidth={7.6} strokeLinecap="round" />;
  }
  return (
    <>
      <path d={SQUIGGLE} fill="none" stroke={color} strokeWidth={7.6} strokeLinecap="round" />
      <path d={SQUIGGLE} fill="none" stroke={PAPER} strokeWidth={4.4} strokeLinecap="round" />
      <mask id={maskId}>
        <path d={SQUIGGLE} fill="none" stroke="white" strokeWidth={4.4} strokeLinecap="round" />
      </mask>
      <rect x="-16" y="-16" width="32" height="32" fill={`url(#${patternId})`} mask={`url(#${maskId})`} />
    </>
  );
}

function ColorPip({ colorIndex, color }: { colorIndex: number; color: string }) {
  if (colorIndex === 1) {
    return <polygon points="86,9.4 90.8,17.6 81.2,17.6" fill={color} />;
  }
  if (colorIndex === 2) {
    return <rect x="81.6" y="9.6" width="8.6" height="8.6" rx="1.4" fill={color} />;
  }
  return <circle cx="86" cy="13.6" r="4.3" fill={color} />;
}
