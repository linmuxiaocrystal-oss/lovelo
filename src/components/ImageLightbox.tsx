import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from 'lucide-react';
import { assetUrl } from '../lib/config';

interface ImageLightboxProps {
  images: string[];
  initialIndex?: number;
  onClose: () => void;
}

export function ImageLightbox({ images, initialIndex = 0, onClose }: ImageLightboxProps) {
  const safeMax = Math.max(0, images.length - 1);
  const [index, setIndex] = useState(() => Math.min(Math.max(0, initialIndex), safeMax));
  const [zoomed, setZoomed] = useState(false);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dismissY, setDismissY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [closing, setClosing] = useState(false);

  const closingRef = useRef(false);
  const closeTimerRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const dragRef = useRef<{
    x: number;
    y: number;
    px: number;
    py: number;
    moved: boolean;
    axis: 'none' | 'x' | 'y';
  } | null>(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setIsDragging(false);
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      onCloseRef.current();
      return;
    }
    setClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      onCloseRef.current();
    }, 170);
  }, []);

  useEffect(() => {
    setIndex((prev) => Math.min(Math.max(0, prev), safeMax));
  }, [safeMax]);

  useEffect(() => {
    setZoomed(false);
    setPan({ x: 0, y: 0 });
    setDismissY(0);
  }, [index]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        requestClose();
      } else if (e.key === 'ArrowLeft' && images.length > 1) {
        setIndex((prev) => (prev - 1 + images.length) % images.length);
      } else if (e.key === 'ArrowRight' && images.length > 1) {
        setIndex((prev) => (prev + 1) % images.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [images.length, requestClose]);

  if (images.length === 0) return null;

  const currentUrl = images[index] || images[0];

  const handlePrev = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIndex((prev) => (prev - 1 + images.length) % images.length);
  };

  const handleNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIndex((prev) => (prev + 1) % images.length);
  };

  const toggleZoom = () => {
    setDismissY(0);
    setZoomed((z) => {
      if (z) setPan({ x: 0, y: 0 });
      return !z;
    });
  };

  const onPointerDown = (e: React.PointerEvent<HTMLImageElement>) => {
    if (closingRef.current) return;
    e.stopPropagation();
    dragRef.current = {
      x: e.clientX,
      y: e.clientY,
      px: pan.x,
      py: pan.y,
      moved: false,
      axis: 'none',
    };
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLImageElement>) => {
    const st = dragRef.current;
    if (!st) return;
    const dx = e.clientX - st.x;
    const dy = e.clientY - st.y;
    if (Math.hypot(dx, dy) > 6) {
      st.moved = true;
    }
    if (zoomed) {
      const limitX = Math.max(180, window.innerWidth * 0.45);
      const limitY = Math.max(200, window.innerHeight * 0.45);
      setPan({
        x: Math.max(-limitX, Math.min(limitX, st.px + dx)),
        y: Math.max(-limitY, Math.min(limitY, st.py + dy)),
      });
      return;
    }
    if (st.axis === 'none' && Math.hypot(dx, dy) > 8) {
      if (dy > 0 && dy > Math.abs(dx) * 1.15) {
        st.axis = 'y';
      } else if (Math.abs(dx) >= Math.abs(dy)) {
        st.axis = 'x';
      }
    }
    if (st.axis === 'y') {
      setDismissY(Math.max(0, dy));
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLImageElement>) => {
    e.stopPropagation();
    const state = dragRef.current;
    dragRef.current = null;
    setIsDragging(false);
    if (!state) return;

    const dx = e.clientX - state.x;
    const dy = e.clientY - state.y;
    if (!state.moved) {
      toggleZoom();
    } else if (!zoomed && state.axis === 'y') {
      if (dy > 100) {
        requestClose();
      } else {
        setDismissY(0);
      }
    } else if (!zoomed && state.axis === 'x' && images.length > 1 && Math.abs(dx) > 48) {
      setIndex((prev) => (prev + (dx < 0 ? 1 : -1) + images.length) % images.length);
    } else {
      setDismissY(0);
    }
  };

  const dragScale = !zoomed && dismissY > 0 ? Math.max(0.7, 1 - dismissY / 650) : 1;
  const imgScale = closing ? 0.92 : zoomed ? 1.85 : dragScale;
  const imgTransform = zoomed
    ? `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${imgScale})`
    : `translate3d(0, ${dismissY}px, 0) scale(${imgScale})`;
  const backdropOpacity =
    !closing && dismissY > 0 ? Math.max(0.15, 1 - dismissY / 320) : undefined;

  return (
    <div
      className={`fixed inset-0 z-[80] bg-[#24161B]/90 backdrop-blur-xs flex flex-col ${
        closing ? 'modal-backdrop-exit' : 'modal-backdrop-anim'
      }`}
      style={
        backdropOpacity !== undefined
          ? { opacity: backdropOpacity, transition: isDragging ? 'none' : 'opacity 180ms ease' }
          : undefined
      }
      role="dialog"
      aria-modal="true"
      aria-label="图片放大预览"
      onClick={requestClose}
    >
      {/* Top toolbar */}
      <div
        className="flex items-center justify-between px-4 py-3 text-white shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-[60px]">
          {images.length > 1 && (
            <span className="px-3 py-1 rounded-full bg-white/15 text-xs font-semibold tabular-nums">
              {index + 1} / {images.length}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleZoom}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-xs font-semibold cursor-pointer transition-colors active:scale-95"
            aria-label={zoomed ? '还原比例' : '放大查看'}
          >
            {zoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
            <span>{zoomed ? '还原' : '放大'}</span>
          </button>
          <button
            type="button"
            onClick={requestClose}
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer transition-colors active:scale-95"
            aria-label="关闭预览"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main image stage */}
      <div className="relative flex-1 min-h-0 flex items-center justify-center p-4 overflow-hidden select-none">
        {images.length > 1 && (
          <button
            type="button"
            onClick={handlePrev}
            className="fixed left-3 sm:left-6 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-white/18 hover:bg-white/30 text-white flex items-center justify-center cursor-pointer transition-colors active:scale-90"
            aria-label="上一张"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        <img
          src={assetUrl(currentUrl)}
          alt={`预览图 ${index + 1}`}
          draggable={false}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          style={{
            transform: imgTransform,
            opacity: closing ? 0 : 1,
          }}
          className={`max-h-[82dvh] max-w-[92vw] object-contain rounded-2xl shadow-2xl touch-none select-none ${
            isDragging ? '' : 'transition-all duration-200 ease-out'
          } ${zoomed ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'}`}
        />

        {images.length > 1 && (
          <button
            type="button"
            onClick={handleNext}
            className="fixed right-3 sm:right-6 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-white/18 hover:bg-white/30 text-white flex items-center justify-center cursor-pointer transition-colors active:scale-90"
            aria-label="下一张"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      <div className="pb-[max(0.75rem,env(safe-area-inset-bottom))] text-center text-[11px] text-white/65 pointer-events-none">
        {images.length > 1
          ? '点击放大 · 左右滑动切图 · 下拉关闭'
          : '点击放大/还原 · 下拉关闭'}
      </div>
    </div>
  );
}
