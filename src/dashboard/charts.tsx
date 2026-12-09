import styles from "./StatsScreen.module.css";

export interface ChartPoint {
  key: string;
  label: string;
  value: number;
}

export function BarChart({ label, points }: { label: string; points: readonly ChartPoint[] }) {
  if (points.length === 0) return null;
  const max = Math.max(1, ...points.map((point) => point.value));
  const slot = 12;
  const width = points.length * slot;
  const height = 100;
  const baseline = 88;
  return (
    <figure className={styles.chart}>
      <svg
        className={styles.chartSvg}
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={label}
      >
        <title>{label}</title>
        <line
          x1="0"
          x2={width}
          y1={baseline}
          y2={baseline}
          stroke="var(--line)"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
        {points.map((point, index) => {
          const barHeight = point.value === 0 ? 2 : Math.max(4, (point.value / max) * 78);
          const last = index === points.length - 1;
          return (
            <rect
              key={point.key}
              x={index * slot + 2}
              y={baseline - barHeight}
              width={slot - 4}
              height={barHeight}
              rx="1"
              fill={
                point.value === 0 ? "var(--line)" : last ? "var(--accent-2)" : "var(--accent)"
              }
            />
          );
        })}
      </svg>
      <figcaption className={styles.axis}>
        <span>{points[0]?.label}</span>
        {points.length > 1 ? <span>{points[points.length - 1]?.label}</span> : null}
      </figcaption>
    </figure>
  );
}

export function Sparkline({ values, label }: { values: readonly number[]; label: string }) {
  if (values.length < 2) return null;
  const width = 168;
  const height = 44;
  const pad = 4;
  const xFor = (index: number) => pad + (index / (values.length - 1)) * (width - pad * 2);
  const yFor = (value: number) => {
    const clamped = Math.min(1, Math.max(0, value));
    return pad + (1 - clamped) * (height - pad * 2);
  };
  const line = values.map((value, index) => `${xFor(index)},${yFor(value)}`).join(" ");
  const showDots = values.length <= 12;
  return (
    <svg className={styles.spark} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      <title>{label}</title>
      <polyline
        points={line}
        fill="none"
        stroke="var(--accent)"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      {showDots
        ? values.map((value, index) => (
            <circle
              key={index}
              cx={xFor(index)}
              cy={yFor(value)}
              r="2.4"
              fill="var(--accent-2)"
            />
          ))
        : null}
    </svg>
  );
}
