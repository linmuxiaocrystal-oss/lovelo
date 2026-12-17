import { useEffect, useState } from 'react';

const STORAGE_KEY = 'lovelo_mobile_cols';

export type MobileCols = 2 | 3;

export function useMobileCols(): [MobileCols, (cols: MobileCols) => void] {
  const [cols, setCols] = useState<MobileCols>(() => {
    if (typeof window === 'undefined') return 3;
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved === '2' ? 2 : 3;
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, String(cols));
    } catch {
      // Ignore storage quota errors
    }
  }, [cols]);

  return [cols, setCols];
}
