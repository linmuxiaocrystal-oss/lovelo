import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { CelebrationOverlay, PetalLayer } from '../components/MotionEffects';

const STORAGE_KEY = 'lovelo_motion_enabled';
const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';

function readEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

function readReduced(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(REDUCED_QUERY).matches;
}

interface MotionContextValue {
  /** 用户手动开关（保存在本机） */
  enabled: boolean;
  setEnabled: (next: boolean) => void;
  /** 实际是否播放动效：开关开启且系统未要求「减少动态效果」 */
  motionOn: boolean;
  systemReducedMotion: boolean;
  /** 播放一次补尾款庆祝彩带 */
  celebrate: () => void;
}

const MotionContext = createContext<MotionContextValue | null>(null);

export function MotionProvider({ children }: { children: ReactNode }) {
  const [enabled, setEnabledState] = useState<boolean>(readEnabled);
  const [systemReducedMotion, setSystemReducedMotion] = useState<boolean>(readReduced);
  const [celebration, setCelebration] = useState<{ id: number } | null>(null);
  const timerRef = useRef<number | null>(null);
  const seqRef = useRef(0);

  const motionOn = enabled && !systemReducedMotion;

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0');
    } catch {
      // Ignore storage quota errors
    }
  }, [enabled]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.motion = motionOn ? 'on' : 'off';
  }, [motionOn]);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(REDUCED_QUERY);
    const handleChange = () => setSystemReducedMotion(media.matches);
    handleChange();
    media.addEventListener('change', handleChange);
    return () => media.removeEventListener('change', handleChange);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  const setEnabled = useCallback((next: boolean) => setEnabledState(next), []);

  const celebrate = useCallback(() => {
    if (!motionOn) return;
    seqRef.current += 1;
    setCelebration({ id: seqRef.current });
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setCelebration(null);
      timerRef.current = null;
    }, 2700);
  }, [motionOn]);

  const value = useMemo(
    () => ({ enabled, setEnabled, motionOn, systemReducedMotion, celebrate }),
    [enabled, setEnabled, motionOn, systemReducedMotion, celebrate],
  );

  return (
    <MotionContext.Provider value={value}>
      {children}
      {motionOn && <PetalLayer />}
      {motionOn && celebration && <CelebrationOverlay key={celebration.id} seed={celebration.id} />}
    </MotionContext.Provider>
  );
}

export function useMotion() {
  const ctx = useContext(MotionContext);
  if (!ctx) {
    throw new Error('useMotion must be used within MotionProvider');
  }
  return ctx;
}
