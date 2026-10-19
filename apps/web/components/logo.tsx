// The Idest logomark: the mascot's face, still (same shapes as app/icon.svg), themed by CSS tokens.
export function Mark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="24 30 112 112" aria-hidden="true">
      <path
        d="M80 40 C108 38 128 58 130 86 C132 114 112 132 82 132 C50 133 28 116 30 88 C32 60 52 42 80 40 Z"
        fill="var(--accent)"
      />
      <ellipse cx="56" cy="102" rx="9" ry="6" fill="var(--pop)" opacity=".8" />
      <ellipse cx="105" cy="99" rx="8" ry="5.5" fill="var(--pop)" opacity=".8" />
      <ellipse cx="66" cy="86" rx="7" ry="9.5" fill="var(--ink)" />
      <ellipse cx="95" cy="84" rx="6.4" ry="9" fill="var(--ink)" />
      <path d="M75 102 Q81 109 88 101" stroke="var(--ink)" strokeWidth="4.5" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="logo">
      <span className="logo-mark">
        <Mark size={26} />
      </span>
      <span className="logo-word">Idest</span>
    </span>
  );
}
