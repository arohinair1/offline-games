import type { GameIconProps } from "../types";

export function SetIcon({ className, title }: GameIconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 48 48"
      role={title ? "img" : "presentation"}
      aria-hidden={title ? undefined : true}
    >
      {title ? <title>{title}</title> : null}
      <rect x="3" y="3" width="42" height="42" rx="13" fill="currentColor" opacity="0.14" />
      <path d="M13.5 15.5 18 24l-4.5 8.5L9 24Z" fill="currentColor" />
      <path
        d="M24 16.2 28.2 24 24 31.8 19.8 24Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M34.5 15.5 39 24l-4.5 8.5L30 24Z" fill="currentColor" opacity="0.42" />
    </svg>
  );
}
