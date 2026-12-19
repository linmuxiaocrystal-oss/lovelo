import { useMemo, type CSSProperties } from 'react';
import { WandSparkles } from 'lucide-react';

type CSSVars = CSSProperties & Record<`--${string}`, string | number>;

/* ------------------------------ 飘落花瓣 ------------------------------ */

interface PetalSpec {
  left: number;
  size: number;
  duration: number;
  delay: number;
  drift: number;
  spin: number;
  opacity: number;
  color: string;
}

const PETAL_SPECS: PetalSpec[] = [
  { left: 3, size: 11, duration: 16, delay: -2, drift: 8, spin: 420, opacity: 0.5, color: '#f9c3d4' },
  { left: 12, size: 8, duration: 19, delay: -11, drift: -6, spin: -360, opacity: 0.42, color: '#fde0ea' },
  { left: 21, size: 13, duration: 17, delay: -6, drift: 10, spin: 520, opacity: 0.46, color: '#f6b3c8' },
  { left: 33, size: 9, duration: 21, delay: -15, drift: -5, spin: -480, opacity: 0.4, color: '#f3d4c1' },
  { left: 44, size: 12, duration: 16, delay: -9, drift: 7, spin: 400, opacity: 0.46, color: '#fbd0dd' },
  { left: 55, size: 8, duration: 20, delay: -4, drift: -8, spin: -320, opacity: 0.42, color: '#f9c3d4' },
  { left: 66, size: 14, duration: 18, delay: -13, drift: 9, spin: 540, opacity: 0.44, color: '#f6b3c8' },
  { left: 77, size: 9, duration: 15, delay: -7, drift: -6, spin: -420, opacity: 0.46, color: '#fde2ea' },
  { left: 86, size: 12, duration: 22, delay: -17, drift: 8, spin: 460, opacity: 0.42, color: '#f4c3d4' },
  { left: 94, size: 10, duration: 17, delay: -5, drift: -7, spin: -380, opacity: 0.46, color: '#f3d4c1' },
];

export function PetalLayer() {
  return (
    <div className="petal-layer" aria-hidden="true">
      {PETAL_SPECS.map((petal, index) => {
        const style: CSSVars = {
          left: `${petal.left}%`,
          width: petal.size,
          height: petal.size,
          background: `linear-gradient(135deg, ${petal.color} 0%, #fff1f6 100%)`,
          '--petal-duration': `${petal.duration}s`,
          '--petal-delay': `${petal.delay}s`,
          '--petal-opacity': petal.opacity,
          '--petal-x1': `${(petal.drift * 0.55).toFixed(2)}vw`,
          '--petal-x2': `${(-petal.drift * 0.22).toFixed(2)}vw`,
          '--petal-x3': `${petal.drift}vw`,
          '--petal-r1': `${Math.round(petal.spin * 0.3)}deg`,
          '--petal-r2': `${Math.round(petal.spin * 0.62)}deg`,
          '--petal-r3': `${petal.spin}deg`,
        };
        return <span key={index} className="petal" style={style} />;
      })}
    </div>
  );
}

/* ------------------------------ 补尾款彩带 ------------------------------ */

const CONFETTI_COLORS = ['#E87F9F', '#F6B3C8', '#E4C0A2', '#B89AE0', '#F4D27A', '#F9E4EA'];
const CONFETTI_COUNT = 46;

function seededRandom(seed: number) {
  let state = (seed * 9301 + 49297) % 233280;
  return () => {
    state = (state * 9301 + 49297) % 233280;
    return state / 233280;
  };
}

export function CelebrationOverlay({ seed }: { seed: number }) {
  const pieces = useMemo(() => {
    const random = seededRandom(seed);
    return Array.from({ length: CONFETTI_COUNT }, (_, index) => {
      const round = index % 4 === 0;
      const width = 6 + random() * 5;
      const height = round ? width : 11 + random() * 9;
      const style: CSSVars = {
        width: `${width.toFixed(1)}px`,
        height: `${height.toFixed(1)}px`,
        backgroundColor: CONFETTI_COLORS[Math.floor(random() * CONFETTI_COLORS.length)],
        '--confetti-x-peak': `${((random() * 2 - 1) * 28).toFixed(1)}vw`,
        '--confetti-x-end': `${((random() * 2 - 1) * 40).toFixed(1)}vw`,
        '--confetti-peak': `${(-16 - random() * 32).toFixed(1)}vh`,
        '--confetti-end': `${(18 + random() * 40).toFixed(1)}vh`,
        '--confetti-spin-mid': `${Math.round((random() * 2 - 1) * 320)}deg`,
        '--confetti-spin-end': `${Math.round((random() * 2 - 1) * 760)}deg`,
        '--confetti-duration': `${Math.round(1400 + random() * 850)}ms`,
        '--confetti-delay': `${Math.round(random() * 140)}ms`,
      };
      return { round, style };
    });
  }, [seed]);

  return (
    <div className="celebration-layer" aria-hidden="true">
      {pieces.map((piece, index) => (
        <i
          key={index}
          className={piece.round ? 'confetti-piece confetti-piece-round' : 'confetti-piece'}
          style={piece.style}
        />
      ))}
      <span className="celebration-banner">♡ 尾款结清 · 新裙子到家啦 ♡</span>
    </div>
  );
}

/* ------------------------------ 点赞爱心迸发 ------------------------------ */

interface HeartParticle {
  icon: '♥' | '✦';
  dx: number;
  dy: number;
  spin: number;
  size: number;
  color: string;
  delay: number;
}

const HEART_PARTICLES: HeartParticle[] = [
  { icon: '♥', dx: 0, dy: -34, spin: 0, size: 15, color: '#e95384', delay: 0 },
  { icon: '♥', dx: -28, dy: -23, spin: -24, size: 13, color: '#ee7898', delay: 20 },
  { icon: '♥', dx: 28, dy: -25, spin: 24, size: 13, color: '#ee7898', delay: 20 },
  { icon: '♥', dx: -39, dy: 4, spin: -38, size: 11, color: '#f291ad', delay: 45 },
  { icon: '♥', dx: 39, dy: 4, spin: 38, size: 11, color: '#f291ad', delay: 45 },
  { icon: '✦', dx: -18, dy: -38, spin: -15, size: 11, color: '#dcae7f', delay: 40 },
  { icon: '✦', dx: 18, dy: -38, spin: 15, size: 11, color: '#dcae7f', delay: 40 },
  { icon: '♥', dx: -21, dy: 19, spin: -18, size: 9, color: '#f4a6bf', delay: 70 },
  { icon: '♥', dx: 21, dy: 19, spin: 18, size: 9, color: '#f4a6bf', delay: 70 },
];

export function HeartBurst({ burstKey }: { burstKey: number }) {
  if (burstKey <= 0) return null;
  return (
    <span className="heart-burst" aria-hidden="true">
      {HEART_PARTICLES.map((particle, index) => {
        const style: CSSVars = {
          '--burst-x': `${particle.dx}px`,
          '--burst-y': `${particle.dy}px`,
          '--burst-spin': `${particle.spin}deg`,
          '--burst-delay': `${particle.delay}ms`,
          fontSize: `${particle.size}px`,
          color: particle.color,
        };
        return (
          <i key={index} className={particle.icon === '✦' ? 'heart-burst-spark' : undefined} style={style}>
            {particle.icon}
          </i>
        );
      })}
    </span>
  );
}

/* ------------------------------ AI 魔法棒 ------------------------------ */

export function AiMagicWand() {
  return (
    <span className="ai-wand" aria-hidden="true">
      <WandSparkles className="ai-wand-icon" />
      <span className="ai-wand-star ai-wand-star-a">✦</span>
      <span className="ai-wand-star ai-wand-star-b">✧</span>
      <span className="ai-wand-star ai-wand-star-c">✦</span>
    </span>
  );
}
