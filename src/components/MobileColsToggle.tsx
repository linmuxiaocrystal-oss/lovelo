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
            className={`px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
              active ? 'bg-[var(--accent)] text-white shadow-xs' : 'text-[var(--ink-muted)]'
            }`}
          >
            {cols}列
          </button>
        );
      })}
    </div>
  );
}
