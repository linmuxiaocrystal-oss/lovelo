import { useCallback, useEffect, useRef, useState } from 'react';

interface UseLongPressOptions {
  onLongPress: () => void;
  delayMs?: number;
  moveThresholdPx?: number;
}

export function useLongPress({
  onLongPress,
  delayMs = 300,
  moveThresholdPx = 10,
}: UseLongPressOptions) {
  const [pressing, setPressing] = useState(false);
  const timerRef = useRef<number | null>(null);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const triggeredRef = useRef(false);
  const callbackRef = useRef(onLongPress);
  callbackRef.current = onLongPress;

  const cancel = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    startRef.current = null;
    setPressing(false);
  }, []);

  useEffect(() => cancel, [cancel]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      triggeredRef.current = false;
      startRef.current = { x: e.clientX, y: e.clientY };
      setPressing(true);
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        startRef.current = null;
        triggeredRef.current = true;
        setPressing(false);
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          try {
            navigator.vibrate(15);
          } catch {
            // ignore
          }
        }
        callbackRef.current();
      }, delayMs);
    },
    [delayMs],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!startRef.current) return;
      if (Math.hypot(e.clientX - startRef.current.x, e.clientY - startRef.current.y) > moveThresholdPx) {
        cancel();
      }
    },
    [cancel, moveThresholdPx],
  );

  const onContextMenu = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      cancel();
      callbackRef.current();
    },
    [cancel],
  );

  const consumeClickIfLongPressed = useCallback(() => {
    if (triggeredRef.current) {
      triggeredRef.current = false;
      return true;
    }
    return false;
  }, []);

  return {
    pressing,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: cancel,
      onPointerCancel: cancel,
      onPointerLeave: cancel,
      onContextMenu,
    },
    consumeClickIfLongPressed,
  };
}
