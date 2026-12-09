import type { GameIconProps } from "../types";

export function ZetamacIcon({ className, title }: GameIconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 48 48"
      role={title ? "img" : "presentation"}
      aria-hidden={title ? undefined : true}
    >
      {title ? <title>{title}</title> : null}
      <rect x="3" y="3" width="42" height="42" rx="13" fill="currentColor" opacity="0.14" />
      <rect x="9" y="20" width="14" height="3.4" rx="1.2" fill="currentColor" />
      <rect x="14.3" y="14.7" width="3.4" height="14" rx="1.2" fill="currentColor" />
      <rect x="28" y="20.2" width="12" height="3.2" rx="1.2" fill="currentColor" />
      <circle cx="34" cy="15.2" r="1.7" fill="currentColor" />
      <circle cx="34" cy="28.6" r="1.7" fill="currentColor" />
    </svg>
  );
}
