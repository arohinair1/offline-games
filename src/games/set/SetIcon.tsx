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
      <rect
        x="3.5"
        y="12"
        width="41"
        height="24"
        rx="3.5"
        fill="currentColor"
        opacity="0.12"
      />
      <rect
        x="3.5"
        y="12"
        width="41"
        height="24"
        rx="3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <ellipse cx="14" cy="24" rx="3.1" ry="6.2" fill="currentColor" />
      <path d="M24 16.2 27.6 24 24 31.8 20.4 24Z" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M32.2 17.2c1.7-.3 4.2.3 4.7 2.3.5 2-1.8 6.3-1.8 8 .2 2.2 3.3 3.4.9 4.1-2.4.7-4.9-.1-5.6-1.6-.7-1.6 1.9-4.7 1.8-7.3-.1-2.7-.9-2.8-1.9-3.1-1.1-.4.2-2 1.9-2.4z"
        fill="currentColor"
        opacity="0.45"
      />
    </svg>
  );
}
