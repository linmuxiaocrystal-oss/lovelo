export function LaceDivider({ className = '' }: { className?: string }) {
  return (
    <div className={`w-full overflow-hidden select-none ${className}`} aria-hidden="true">
      <svg viewBox="0 0 1200 32" preserveAspectRatio="none" className="w-full h-6 block">
        <defs>
          <pattern id="lovelo-pearl-canopy" width="48" height="32" patternUnits="userSpaceOnUse">
            <path
              d="M0 0 H48 V9 Q36 25 24 9 Q12 25 0 9 Z"
              fill="var(--glass-lace-fill, #FFFFFF)"
              stroke="#E4C0A2"
              strokeWidth="1.15"
            />
            <path
              d="M0 12 Q24 30 48 12"
              fill="none"
              stroke="#F2D7DF"
              strokeWidth="1.4"
              strokeDasharray="1 4"
              strokeLinecap="round"
            />
            <circle cx="12" cy="13" r="2.1" fill="#FFFDFB" stroke="#E4C0A2" strokeWidth="0.9" />
            <circle cx="36" cy="13" r="2.1" fill="#FFFDFB" stroke="#E4C0A2" strokeWidth="0.9" />
            <circle cx="24" cy="22" r="2.4" fill="#FFFDFB" stroke="#D96B8A" strokeWidth="0.9" />
          </pattern>
        </defs>
        <rect width="1200" height="32" fill="url(#lovelo-pearl-canopy)" />
      </svg>
    </div>
  );
}
