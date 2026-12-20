import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'motion/react';
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from 'lucide-react';
import { assetUrl } from '../lib/config';
import {
  IOS_BACKDROP_ENTER,
  IOS_BACKDROP_EXIT,
  IOS_EASE,
  IOS_LIGHTBOX_TRANSITION,
} from '../lib/motion';

interface ImageLightboxProps {
  images: string[];
  initialIndex?: number;
  onClose: () => void;
}

const slideVariants = {
  enter: (dir: number) => ({
    opacity: 0,
    x: dir === 0 ? 0 : dir > 0 ? 44 : -44,
    scale: dir === 0 ? 0.94 : 0.985,
  }),
  center: {
    opacity: 1,
    x: 0,
    scale: 1,
    transition: IOS_LIGHTBOX_TRANSITION,
  },
  exit: (dir: number) => ({
    opacity: 0,
    x: dir === 0 ? 0 : dir > 0 ? -44 : 44,
    scale: dir === 0 ? 0.95 : 0.985,
    transition: { duration: 0.26, ease: IOS_EASE },
  }),
};

export function ImageLightbox({ images, initialIndex = 0, onClose }: ImageLightboxProps) {
  const safeMax = Math.max(0, images.length - 1);
  const [index, setIndex] = useState(() => Math.min(Math.max(0, initialIndex), safeMax));
  const [direction, setDirection] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [swipeOffset, setSwipeOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{
    x: number;
    y: number;
    px: number;
    py: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    setIndex((prev) => Math.min(Math.max(0, prev), safeMax));
  }, [safeMax]);

  useEffect(() => {
    setZoomed(false);
    setPan({ x: 0, y: 0 });
    setSwipeOffset(0);
  }, [index]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft' && images.length > 1) {
        setDirection(-1);
        setIndex((prev) => (prev - 1 + images.length) % images.length);
      } else if (e.key === 'ArrowRight' && images.length > 1) {
        setDirection(1);
        setIndex((prev) => (prev + 1) % images.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [images.length, onClose]);

  if (images.length === 0) return null;

  const currentUrl = images[index] || images[0];

  const handlePrev = (e: React.MouseEvent) => {
    e.stopPropagation();
    setDirection(-1);
    setIndex((prev) => (prev - 1 + images.length) % images.length);
  };

  const handleNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    setDirection(1);
    setIndex((prev) => (prev + 1) % images.length);
  };

  const toggleZoom = () => {
    setZoomed((z) => {
      if (z) setPan({ x: 0, y: 0 });
      return !z;
    });
  };

  const onPointerDown = (e: React.PointerEvent<HTMLImageElement>) => {
    e.stopPropagation();
    dragRef.current = {
      x: e.clientX,
      y: e.clientY,
      px: pan.x,
      py: pan.y,
      moved: false,
    };
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLImageElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    if (Math.hypot(dx, dy) > 6) {
      dragRef.current.moved = true;
    }
    if (zoomed) {
      const limitX = Math.max(180, window.innerWidth * 0.45);
      const limitY = Math.max(200, window.innerHeight * 0.45);
      setPan({
        x: Math.max(-limitX, Math.min(limitX, dragRef.current.px + dx)),
        y: Math.max(-limitY, Math.min(limitY, dragRef.current.py + dy)),
      });
    } else if (images.length > 1) {
      setSwipeOffset(Math.max(-96, Math.min(96, dx * 0.55)));
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLImageElement>) => {
    e.stopPropagation();
    const state = dragRef.current;
    dragRef.current = null;
    setDragging(false);
    setSwipeOffset(0);
    if (!state) return;

    const dx = e.clientX - state.x;
    if (!state.moved) {
      toggleZoom();
    } else if (!zoomed && images.length > 1 && Math.abs(dx) > 48) {
      const dir = dx < 0 ? 1 : -1;
      setDirection(dir);
      setIndex((prev) => (prev + dir + images.length) % images.length);
    }
  };

  const tx = zoomed ? pan.x : swipeOffset;
  const ty = zoomed ? pan.y : 0;

  const content = (
    <m.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: IOS_BACKDROP_ENTER }}
      exit={{ opacity: 0, transition: IOS_BACKDROP_EXIT }}
      className="fixed inset-0 z-[80] bg-[#24161B]/92 md:backdrop-blur-[2px] flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="图片放大预览"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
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
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-xs font-semibold cursor-pointer transition-[background-color,transform] duration-[260ms] ease-[var(--ease-ios)] active:scale-95"
            aria-label={zoomed ? '还原比例' : '放大查看'}
          >
            {zoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
            <span>{zoomed ? '还原' : '放大'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer transition-[background-color,transform] duration-[260ms] ease-[var(--ease-ios)] active:scale-95"
            aria-label="关闭预览"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main image stage */}
      <m.div
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1, transition: IOS_LIGHTBOX_TRANSITION }}
        exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.26, ease: IOS_EASE } }}
        className="relative flex-1 min-h-0 flex items-center justify-center p-4 overflow-hidden select-none"
      >
        {images.length > 1 && (
          <button
            type="button"
            onClick={handlePrev}
            className="fixed left-3 sm:left-6 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-white/18 hover:bg-white/30 text-white flex items-center justify-center cursor-pointer transition-[background-color,transform] duration-[260ms] ease-[var(--ease-ios)] active:scale-90"
            aria-label="上一张"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        <AnimatePresence initial={false} custom={direction} mode="popLayout">
          <m.div
            key={`${currentUrl}-${index}`}
            custom={direction}
            variants={slideVariants}
            initial="enter"
            animate="center"
            exit="exit"
            className="flex items-center justify-center"
          >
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
                transform: `translate3d(${tx}px, ${ty}px, 0) scale(${zoomed ? 1.85 : 1})`,
              }}
              className={`max-h-[82dvh] max-w-[92vw] object-contain rounded-2xl shadow-2xl touch-none select-none ${
                dragging ? '' : 'transition-transform duration-[340ms] ease-[cubic-bezier(0.32,0.72,0,1)]'
              } ${zoomed ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'}`}
            />
          </m.div>
        </AnimatePresence>

        {images.length > 1 && (
          <button
            type="button"
            onClick={handleNext}
            className="fixed right-3 sm:right-6 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-white/18 hover:bg-white/30 text-white flex items-center justify-center cursor-pointer transition-[background-color,transform] duration-[260ms] ease-[var(--ease-ios)] active:scale-90"
            aria-label="下一张"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </m.div>

      {images.length > 1 && (
        <div className="pb-[max(0.75rem,env(safe-area-inset-bottom))] text-center text-[11px] text-white/65 pointer-events-none">
          点击放大/还原 · 左右滑动切图 · 放大后可拖动查看细节
        </div>
      )}
    </m.div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}
