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
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import { CelebrationOverlay } from '../components/MotionEffects';
import { hapticSuccess } from '../lib/haptics';

const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';
const LEGACY_STORAGE_KEY = 'lovelo_motion_enabled';

function readReduced(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(REDUCED_QUERY).matches;
}

interface MotionContextValue {
  /** 实际是否播放动效：仅当系统未要求「减少动态效果」时为 true */
  motionOn: boolean;
  systemReducedMotion: boolean;
  /** 播放一次补尾款庆祝彩带 */
  celebrate: () => void;
}

const MotionContext = createContext<MotionContextValue | null>(null);

export function MotionProvider({ children }: { children: ReactNode }) {
  const [systemReducedMotion, setSystemReducedMotion] = useState<boolean>(readReduced);
  const [celebration, setCelebration] = useState<{ id: number } | null>(null);
  const timerRef = useRef<number | null>(null);
  const seqRef = useRef(0);

  const motionOn = !systemReducedMotion;

  // Clean up the preference key used by the removed motion toggle.
  useEffect(() => {
    try {
      window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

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

  const celebrate = useCallback(() => {
    hapticSuccess();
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
    () => ({ motionOn, systemReducedMotion, celebrate }),
    [motionOn, systemReducedMotion, celebrate],
  );

  return (
    <MotionContext.Provider value={value}>
      <LazyMotion features={domMax}>
        <MotionConfig reducedMotion="user">
          {children}
          {motionOn && celebration && <CelebrationOverlay key={celebration.id} seed={celebration.id} />}
        </MotionConfig>
      </LazyMotion>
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
