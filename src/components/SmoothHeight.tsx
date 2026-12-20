import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { m } from 'motion/react';
import { IOS_HEIGHT_TRANSITION } from '../lib/motion';

interface SmoothHeightProps {
  children: ReactNode;
  className?: string;
  innerClassName?: string;
  /** 可滚动抽屉模式：高度在内容高度与可用视口高度之间平滑过渡 */
  scrollable?: boolean;
  maxHeightRatio?: number;
  reservedElementRef?: RefObject<HTMLElement | null>;
  /** 切换 Tab 时自动把滚动位置重置到顶部 */
  scrollResetKey?: string | number;
}

/**
 * 实测内容高度并平滑过渡容器 height（零 scaleY 变形，文字图片始终清晰）
 * 适用于模式切换抽屉、动态表单卡片、多端切换面板等高度变化较大的场景。
 */
export function SmoothHeight({
  children,
  className = '',
  innerClassName = '',
  scrollable = false,
  maxHeightRatio = 0.92,
  reservedElementRef,
  scrollResetKey,
}: SmoothHeightProps) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const [height, setHeight] = useState<number | null>(null);

  const measure = useCallback(() => {
    const inner = innerRef.current;
    if (!inner) return;
    const rawHeight = Math.ceil(inner.getBoundingClientRect().height || inner.offsetHeight);
    let nextHeight = rawHeight;

    if (scrollable && typeof window !== 'undefined') {
      const vpHeight = window.visualViewport?.height ?? window.innerHeight;
      const reservedHeight = reservedElementRef?.current
        ? Math.ceil(reservedElementRef.current.getBoundingClientRect().height)
        : 0;
      const maxAvailable = Math.max(180, Math.floor(vpHeight * maxHeightRatio - reservedHeight - 6));
      nextHeight = Math.min(rawHeight, maxAvailable);
    }

    setHeight((prev) => (prev === nextHeight ? prev : nextHeight));
  }, [maxHeightRatio, reservedElementRef, scrollable]);

  useLayoutEffect(() => {
    measure();
  }, [measure]);

  useEffect(() => {
    if (scrollResetKey === undefined) return;
    if (outerRef.current) {
      outerRef.current.scrollTop = 0;
    }
  }, [scrollResetKey]);

  useEffect(() => {
    const inner = innerRef.current;
    if (!inner) return;

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            measure();
          })
        : null;
    ro?.observe(inner);

    const reservedEl = reservedElementRef?.current;
    if (ro && reservedEl) {
      ro.observe(reservedEl);
    }

    const onResize = () => measure();
    window.addEventListener('resize', onResize, { passive: true });
    window.visualViewport?.addEventListener('resize', onResize);

    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
    };
  }, [measure, reservedElementRef]);

  return (
    <m.div
      ref={outerRef}
      initial={false}
      animate={height !== null ? { height } : undefined}
      transition={IOS_HEIGHT_TRANSITION}
      className={`${scrollable ? 'overflow-y-auto overflow-x-hidden overscroll-contain' : 'overflow-hidden'} ${className}`}
    >
      <div ref={innerRef} className={innerClassName}>
        {children}
      </div>
    </m.div>
  );
}
