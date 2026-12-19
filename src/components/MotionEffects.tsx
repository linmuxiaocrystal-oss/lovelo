import { useMemo, type CSSProperties } from 'react';
import { WandSparkles } from 'lucide-react';

type CSSVars = CSSProperties & Record<`--${string}`, string | number>;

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
