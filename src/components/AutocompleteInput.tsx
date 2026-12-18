import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

const BRAND_ALIASES: Record<string, string[]> = {
  'Angelic Pretty': ['ap'],
  'Baby, the Stars Shine Bright': ['baby', 'btssb'],
  'Alice and the Pirates': ['aatp', 'ap'],
  Metamorphose: ['meta'],
  'Innocent World': ['iw'],
  'Victorian Maiden': ['vm'],
  'Mary Magdalene': ['mm'],
  'Emily Temple Cute': ['etc'],
  'Moi-même-Moitié': ['mmm', 'moitie'],
  'Classical Puppets': ['cp'],
  'Liz Lisa': ['lizlisa', 'll'],
  'Ank Rouge': ['ank', 'ar'],
  'Secret Honey': ['sh', '蜜糖'],
  ROJITA: ['rj'],
  'MA*RS': ['mars'],
  DearMyLove: ['dml', '梦展望'],
  'Honey Cinnamon': ['hc'],
  GALFY: ['ガルフィー', '狗头'],
  'KRY clothing': ['kry'],
  DimMoire: ['dim', 'ディムモアール'],
  Amilige: ['アミリージュ'],
  REFLEM: ['レフレム'],
};

interface AutocompleteInputProps {
  value: string;
  onChange: (value: string) => void;
  options: string[];
  placeholder?: string;
  className?: string;
}

export function AutocompleteInput({
  value,
  onChange,
  options,
  placeholder,
  className = '',
}: AutocompleteInputProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, []);

  const filtered = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => {
      if (opt.toLowerCase().includes(q)) return true;
      const aliases = BRAND_ALIASES[opt];
      return aliases ? aliases.some((a) => a.includes(q)) : false;
    });
  }, [value, options]);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <input
        type="text"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        value={value}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        placeholder={placeholder}
        className="w-full pl-3.5 pr-9 py-2.5 rounded-xl border border-[var(--border-lace)] focus:outline-none focus:border-[var(--accent)] text-sm bg-white"
      />
      <button
        type="button"
        tabIndex={-1}
        onClick={() => setOpen((v) => !v)}
        aria-label="展开备选项"
        className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center text-[var(--ink-muted)] hover:bg-[var(--surface-blush)] cursor-pointer"
      >
        <ChevronDown className={`w-4 h-4 transition-transform duration-150 ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && filtered.length > 0 && (
        <ul
          role="listbox"
          className="absolute z-40 left-0 right-0 mt-1 max-h-48 overflow-y-auto rounded-2xl bg-white border border-[var(--border-lace)] shadow-lg py-1"
        >
          {filtered.map((opt) => (
            <li key={opt}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(opt);
                  setOpen(false);
                }}
                onClick={() => {
                  onChange(opt);
                  setOpen(false);
                }}
                className={`w-full text-left px-3.5 py-2 text-sm hover:bg-[var(--surface-blush)] cursor-pointer transition-colors ${
                  value === opt ? 'font-semibold text-[var(--accent-hover)] bg-[var(--surface-soft)]' : 'text-[var(--ink)]'
                }`}
              >
                {opt}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
