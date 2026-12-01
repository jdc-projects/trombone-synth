/** A trombone's bell and slide, drawn as a simple mark. */
export function TromboneMark({ className }: Readonly<{ className?: string }>) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {/* The slide: two long tubes joined by a crook. */}
      <path d="M4 12h18M4 17h18M4 12a2.5 2.5 0 0 0 0 5" />
      {/* The bell section, flaring at the left. */}
      <path d="M22 12c3 0 5 1 5 2.5S25 17 22 17" />
      <path d="M13 17v5h-6" />
      <path d="M7 19.5 3 22l4 2.5z" fill="currentColor" />
    </svg>
  );
}
