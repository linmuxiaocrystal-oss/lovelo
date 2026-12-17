import { BowMark } from './BowMark';

export function CornerFlourishes({ compact = false }: { compact?: boolean }) {
  const corners = [
    { key: 'tl', pos: compact ? 'top-1 left-1 sm:top-1.5 sm:left-1.5' : 'top-1.5 left-1.5', transform: undefined },
    { key: 'tr', pos: compact ? 'top-1 right-1 sm:top-1.5 sm:right-1.5' : 'top-1.5 right-1.5', transform: 'scale(-1, 1)' },
    { key: 'bl', pos: compact ? 'bottom-1 left-1 sm:bottom-1.5 sm:left-1.5' : 'bottom-1.5 left-1.5', transform: 'scale(1, -1)' },
    { key: 'br', pos: compact ? 'bottom-1 right-1 sm:bottom-1.5 sm:right-1.5' : 'bottom-1.5 right-1.5', transform: 'scale(-1, -1)' },
  ];

  const sizeClass = compact ? 'w-3.5 h-3.5 sm:w-6 sm:h-6' : 'w-6 h-6';

  return (
    <>
      {corners.map((c) => (
        <svg
          key={c.key}
          viewBox="0 0 36 36"
          className={`${sizeClass} absolute ${c.pos} pointer-events-none z-10`}
          style={c.transform ? { transform: c.transform } : undefined}
          aria-hidden="true"
        >
          <path d="M3 28 C3 12, 12 3, 28 3" fill="none" stroke="#E4C0A2" strokeWidth="1.4" strokeLinecap="round" />
          <path
            d="M7 22 C7 13, 13 7, 22 7"
            fill="none"
            stroke="#F2D7DF"
            strokeWidth="1.2"
            strokeDasharray="2 2"
          />
          <circle cx="8" cy="8" r="2.2" fill="#D96B8A" fillOpacity="0.68" />
        </svg>
      ))}
    </>
  );
}

export function PearlDivider({ className = '' }: { className?: string }) {
  return (
    <div className={`flex items-center justify-center gap-2 py-1 ${className}`} aria-hidden="true">
      <span className="h-px flex-1 bg-[#F2D7DF]" />
      <span className="w-1.5 h-1.5 rounded-full bg-[#E4C0A2]" />
      <span className="w-2.5 h-2.5 rounded-full bg-[#FFFDFB] border border-[#D96B8A]" />
      <span className="w-1.5 h-1.5 rounded-full bg-[#E4C0A2]" />
      <span className="h-px flex-1 bg-[#F2D7DF]" />
    </div>
  );
}

export function CameoBrand({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  if (size === 'lg') {
    return (
      <div className="cameo-medallion inline-flex items-center gap-3 px-6 py-2.5 rounded-full">
        <BowMark className="w-8 h-7" />
        <span className="font-brand text-3xl sm:text-4xl text-[var(--ink)] leading-none">LOVELO</span>
      </div>
    );
  }
  return (
    <div className="cameo-medallion inline-flex items-center gap-2 px-4 py-1.5 rounded-full">
      <BowMark className="w-6 h-5" />
      <span className="font-brand text-xl sm:text-2xl text-[var(--ink)] leading-none">LOVELO</span>
    </div>
  );
}
