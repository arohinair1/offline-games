import type { GameIconProps } from "../types";

export function ParityIcon({ className, title }: GameIconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 48 48"
      role={title ? "img" : "presentation"}
      aria-hidden={title ? undefined : true}
    >
      {title ? <title>{title}</title> : null}
      <rect x="3" y="3" width="42" height="42" rx="13" fill="currentColor" opacity="0.14" />
      <circle cx="18" cy="18" r="3.1" fill="currentColor" />
      <circle cx="30" cy="18" r="3.1" fill="currentColor" />
      <circle cx="18" cy="30" r="3.1" fill="currentColor" />
      <circle cx="30" cy="30" r="3.1" fill="currentColor" />
    </svg>
  );
}
