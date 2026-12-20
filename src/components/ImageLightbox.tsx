import { useEffect, useRef, useState } from 'react';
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
  }, [index]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft' && images.length > 1) {
        setIndex((prev) => (prev - 1 + images.length) % images.length);
      } else if (e.key === 'ArrowRight' && images.length > 1) {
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
    setIndex((prev) => (prev - 1 + images.length) % images.length);
  };

  const handleNext = (e: React.MouseEvent) => {
    e.stopPropagation();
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
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLImageElement>) => {
    e.stopPropagation();
    const state = dragRef.current;
    dragRef.current = null;
    if (!state) return;

    const dx = e.clientX - state.x;
    if (!state.moved) {
      toggleZoom();
    } else if (!zoomed && images.length > 1 && Math.abs(dx) > 48) {
      setIndex((prev) => (prev + (dx < 0 ? 1 : -1) + images.length) % images.length);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-[#24161B]/90 backdrop-blur-xs flex flex-col modal-backdrop-anim"
      role="dialog"
      aria-modal="true"
      aria-label="图片放大预览"
      onClick={onClose}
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
            onClick={onClose}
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
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoomed ? 1.85 : 1})`,
          }}
          className={`max-h-[82dvh] max-w-[92vw] object-contain rounded-2xl shadow-2xl touch-none select-none ${
            dragRef.current && zoomed ? '' : 'transition-transform duration-200'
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

      {images.length > 1 && (
        <div className="pb-[max(0.75rem,env(safe-area-inset-bottom))] text-center text-[11px] text-white/65 pointer-events-none">
          点击放大/还原 · 左右滑动切图 · 放大后可拖动查看细节
        </div>
      )}
    </div>
  );
}
