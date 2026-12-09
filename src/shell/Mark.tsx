export function Mark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 32 32" aria-hidden="true">
      <path
        d="M16 5 L25 19 H7 Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path d="M9 24 H23" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
