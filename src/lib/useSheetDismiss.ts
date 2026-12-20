import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';

const EXIT_MS = 175;
const DISMISS_THRESHOLD = 90;

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function useSheetDismiss(onClose: () => void) {
  const [closing, setClosing] = useState(false);
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);

  const onCloseRef = useRef(onClose);
  const closingRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const startYRef = useRef<number | null>(null);
  const dragYRef = useRef(0);

  onCloseRef.current = onClose;

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setDragging(false);
    setDragY(0);
    dragYRef.current = 0;

    if (prefersReducedMotion()) {
      onCloseRef.current();
      return;
    }

    setClosing(true);
    timerRef.current = window.setTimeout(() => {
      onCloseRef.current();
    }, EXIT_MS);
  }, []);

  const handlePointerDown = useCallback((e: PointerEvent<HTMLElement>) => {
    if (closingRef.current) return;
    if (typeof window !== 'undefined' && window.innerWidth >= 640) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea')) return;

    startYRef.current = e.clientY;
    dragYRef.current = 0;
    setDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if pointer capture isn't supported
    }
  }, []);

  const handlePointerMove = useCallback((e: PointerEvent<HTMLElement>) => {
    if (startYRef.current === null) return;
    const next = Math.max(0, e.clientY - startYRef.current);
    dragYRef.current = next;
    setDragY(next);
  }, []);

  const finishDrag = useCallback(
    (e: PointerEvent<HTMLElement>) => {
      if (startYRef.current === null) return;
      startYRef.current = null;
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
      setDragging(false);
      if (dragYRef.current > DISMISS_THRESHOLD) {
        requestClose();
      } else {
        dragYRef.current = 0;
        setDragY(0);
      }
    },
    [requestClose],
  );

  const backdropStyle: CSSProperties | undefined =
    !closing && dragY > 0
      ? { opacity: Math.max(0.18, 1 - dragY / 320), transition: dragging ? 'none' : 'opacity 180ms ease' }
      : undefined;

  const sheetStyle: CSSProperties | undefined =
    !closing && dragY > 0
      ? {
          transform: `translate3d(0, ${dragY}px, 0)`,
          transition: dragging ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
        }
      : dragging
        ? { transition: 'none' }
        : undefined;

  return {
    closing,
    dragY,
    dragging,
    requestClose,
    backdropStyle,
    sheetStyle,
    dragHandlers: {
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: finishDrag,
      onPointerCancel: finishDrag,
    },
  };
}
