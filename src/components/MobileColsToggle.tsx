import { m } from 'motion/react';
import { IOS_SPRING_PILL } from '../lib/motion';
import type { MobileCols } from '../lib/useMobileCols';

export function MobileColsToggle({
  value,
  onChange,
}: {
  value: MobileCols;
  onChange: (next: MobileCols) => void;
}) {
  return (
    <div
      className="sm:hidden inline-flex items-center p-0.5 rounded-full bg-[var(--surface-blush)] border border-[var(--border-lace)] shrink-0"
      role="group"
      aria-label="每行显示数量"
    >
      {([2, 3] as const).map((cols) => {
        const active = value === cols;
        return (
          <button
            key={cols}
            type="button"
            onClick={() => onChange(cols)}
            className={`relative px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer transition-colors duration-[260ms] ease-[var(--ease-ios)] ${
              active ? 'text-white' : 'text-[var(--ink-muted)]'
            }`}
          >
            {active && (
              <m.span
                layoutId="mobile-cols-pill"
                transition={IOS_SPRING_PILL}
                className="absolute inset-0 rounded-full bg-[var(--accent)] shadow-xs"
              />
            )}
            <span className="relative z-10">{cols}列</span>
          </button>
        );
      })}
    </div>
  );
}
