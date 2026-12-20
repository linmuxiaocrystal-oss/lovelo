import type { MobileCols } from '../lib/useMobileCols';

export function MobileColsToggle({
  value,
  onChange,
}: {
  value: MobileCols;
  onChange: (next: MobileCols) => void;
}) {
  const handlePick = (cols: MobileCols) => {
    if (cols === value) return;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => unknown;
    };
    if (!reduced && typeof doc.startViewTransition === 'function') {
      doc.startViewTransition(() => onChange(cols));
    } else {
      onChange(cols);
    }
  };

  return (
    <div
      className="sm:hidden relative grid grid-cols-2 items-center p-0.5 rounded-full bg-[var(--surface-blush)] border border-[var(--border-lace)] shrink-0 min-w-[88px]"
      role="group"
      aria-label="每行显示数量"
    >
      <span
        aria-hidden="true"
        className="sliding-pill-thumb absolute top-0.5 left-0.5 bottom-0.5 w-[calc(50%-2px)] rounded-full bg-[var(--accent)] shadow-xs pointer-events-none"
        style={{ transform: `translateX(${value === 3 ? '100%' : '0%'})` }}
      />
      {([2, 3] as const).map((cols) => {
        const active = value === cols;
        return (
          <button
            key={cols}
            type="button"
            onClick={() => handlePick(cols)}
            className={`relative z-10 px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
              active ? 'text-white' : 'text-[var(--ink-muted)]'
            }`}
          >
            {cols}列
          </button>
        );
      })}
    </div>
  );
}
