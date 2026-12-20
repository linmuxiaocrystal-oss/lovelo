import { useCallback, useEffect, useRef, useState, type PointerEvent, type WheelEvent } from 'react';
import { AnimatePresence } from 'motion/react';
import { RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { LaceDivider } from './LaceDivider';
import { MotionDialogModal } from './MotionOverlay';

interface AiPhotoCropModalProps {
  file: File | null;
  uploading?: boolean;
  onCancel: () => void;
  onUseOriginal: (file: File) => Promise<void> | void;
  onConfirm: (croppedFile: File) => Promise<void> | void;
}

const VIEW_W = 280;
const VIEW_H = 340;
const CROP_W = 228;
const CROP_H = 304;
const OUT_W = 900;
const OUT_H = 1200;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;

export function AiPhotoCropModal({
  file,
  uploading = false,
  onCancel,
  onUseOriginal,
  onConfirm,
}: AiPhotoCropModalProps) {
  const [previewUrl, setPreviewUrl] = useState('');
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [processing, setProcessing] = useState(false);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const lastCenterRef = useRef<{ x: number; y: number } | null>(null);
  const lastPinchDistRef = useRef<number | null>(null);
  const zoomRef = useRef(zoom);
  const offsetRef = useRef(offset);

  zoomRef.current = zoom;
  offsetRef.current = offset;

  useEffect(() => {
    if (!file) {
      setPreviewUrl('');
      setNaturalSize(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    setNaturalSize(null);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    pointersRef.current.clear();
    lastCenterRef.current = null;
    lastPinchDistRef.current = null;
    return () => {
      window.setTimeout(() => URL.revokeObjectURL(url), 350);
    };
  }, [file]);

  const baseScale = naturalSize
    ? Math.max(CROP_W / naturalSize.w, CROP_H / naturalSize.h)
    : 1;

  const clampOffset = useCallback(
    (x: number, y: number, targetZoom: number) => {
      if (!naturalSize) return { x: 0, y: 0 };
      const s = Math.max(CROP_W / naturalSize.w, CROP_H / naturalSize.h) * targetZoom;
      const maxX = Math.max(0, (naturalSize.w * s - CROP_W) / 2);
      const maxY = Math.max(0, (naturalSize.h * s - CROP_H) / 2);
      return {
        x: Math.max(-maxX, Math.min(maxX, x)),
        y: Math.max(-maxY, Math.min(maxY, y)),
      };
    },
    [naturalSize],
  );

  const applyZoom = useCallback(
    (nextZoomRaw: number, deltaX = 0, deltaY = 0) => {
      const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextZoomRaw));
      const ratio = nextZoom / zoomRef.current;
      const nextX = offsetRef.current.x * ratio + deltaX;
      const nextY = offsetRef.current.y * ratio + deltaY;
      const clamped = clampOffset(nextX, nextY, nextZoom);
      zoomRef.current = nextZoom;
      offsetRef.current = clamped;
      setZoom(nextZoom);
      setOffset(clamped);
    },
    [clampOffset],
  );

  const syncGestureAnchors = () => {
    const pts = Array.from(pointersRef.current.values());
    if (pts.length === 1) {
      lastCenterRef.current = { x: pts[0].x, y: pts[0].y };
      lastPinchDistRef.current = null;
    } else if (pts.length >= 2) {
      lastCenterRef.current = {
        x: (pts[0].x + pts[1].x) / 2,
        y: (pts[0].y + pts[1].y) / 2,
      };
      lastPinchDistRef.current = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    } else {
      lastCenterRef.current = null;
      lastPinchDistRef.current = null;
    }
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    syncGestureAnchors();
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId) || !naturalSize) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = Array.from(pointersRef.current.values());

    if (pts.length === 1 && lastCenterRef.current) {
      const dx = pts[0].x - lastCenterRef.current.x;
      const dy = pts[0].y - lastCenterRef.current.y;
      lastCenterRef.current = { x: pts[0].x, y: pts[0].y };
      const clamped = clampOffset(offsetRef.current.x + dx, offsetRef.current.y + dy, zoomRef.current);
      offsetRef.current = clamped;
      setOffset(clamped);
    } else if (pts.length >= 2 && lastCenterRef.current && lastPinchDistRef.current) {
      const center = {
        x: (pts[0].x + pts[1].x) / 2,
        y: (pts[0].y + pts[1].y) / 2,
      };
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const dx = center.x - lastCenterRef.current.x;
      const dy = center.y - lastCenterRef.current.y;
      const factor = lastPinchDistRef.current > 0 ? dist / lastPinchDistRef.current : 1;
      lastCenterRef.current = center;
      lastPinchDistRef.current = dist;
      applyZoom(zoomRef.current * factor, dx, dy);
    }
  };

  const handlePointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    pointersRef.current.delete(e.pointerId);
    syncGestureAnchors();
  };

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const step = e.deltaY < 0 ? 0.14 : -0.14;
    applyZoom(zoomRef.current + step);
  };

  const handleReset = () => {
    zoomRef.current = 1;
    offsetRef.current = { x: 0, y: 0 };
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };

  const handleConfirm = async () => {
    const img = imgRef.current;
    if (!img || !naturalSize || !file) return;
    setProcessing(true);
    try {
      const scale = baseScale * zoom;
      const srcW = CROP_W / scale;
      const srcH = CROP_H / scale;
      const srcX = naturalSize.w / 2 + (-CROP_W / 2 - offset.x) / scale;
      const srcY = naturalSize.h / 2 + (-CROP_H / 2 - offset.y) / scale;

      const canvas = document.createElement('canvas');
      canvas.width = OUT_W;
      canvas.height = OUT_H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, OUT_W, OUT_H);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, OUT_W, OUT_H);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9),
      );
      if (!blob) return;

      const baseName = file.name.replace(/\.[^.]+$/, '') || 'dress';
      const croppedFile = new File([blob], `${baseName}-crop.jpg`, { type: 'image/jpeg' });
      await onConfirm(croppedFile);
    } finally {
      setProcessing(false);
    }
  };

  const busy = processing || uploading;
  const effectiveScale = baseScale * zoom;

  return (
    <AnimatePresence>
      {file && (
        <MotionDialogModal
          zIndexClass="z-[70]"
          backdropClassName="bg-[#3D242C]/48 md:backdrop-blur-[2px]"
          panelClassName="glass-dialog w-full max-w-sm max-h-[92dvh] flex flex-col rounded-3xl border-2 border-[var(--gold)]/80 overflow-hidden"
          ariaLabel="框选裙子主体"
          disableBackdropClose
        >
        <div className="bg-[rgba(255,246,248,0.78)]">
          <div className="px-5 py-3.5 flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-[var(--ink)]">框选裙子主体</h2>
              <p className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                裁掉人脸与背景，上身照识图更准
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              aria-label="关闭"
              className="w-8 h-8 rounded-full hover:bg-[var(--surface-blush)] flex items-center justify-center text-[var(--ink-muted)] cursor-pointer disabled:opacity-50"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <LaceDivider />
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <div
            className="relative mx-auto rounded-2xl overflow-hidden bg-[#2D1C22] select-none cursor-grab active:cursor-grabbing"
            style={{ width: VIEW_W, height: VIEW_H, touchAction: 'none' }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            onWheel={handleWheel}
          >
            {previewUrl && (
              <img
                ref={imgRef}
                src={previewUrl}
                alt="待裁剪裙子"
                draggable={false}
                onLoad={(e) => {
                  const target = e.currentTarget;
                  setNaturalSize({ w: target.naturalWidth, h: target.naturalHeight });
                  setZoom(1);
                  setOffset({ x: 0, y: 0 });
                }}
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: '50%',
                  width: naturalSize ? naturalSize.w : 'auto',
                  height: naturalSize ? naturalSize.h : 'auto',
                  maxWidth: 'none',
                  maxHeight: 'none',
                  opacity: naturalSize ? 1 : 0,
                  transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px) scale(${effectiveScale})`,
                  transformOrigin: 'center center',
                  pointerEvents: 'none',
                }}
              />
            )}

            <div
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-xl border-2 border-white/95 pointer-events-none"
              style={{
                width: CROP_W,
                height: CROP_H,
                boxShadow: '0 0 0 9999px rgba(45, 28, 34, 0.52)',
              }}
            >
              <div className="w-full h-full rounded-[10px] border border-dashed border-white/55" />
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => applyZoom(zoom - 0.25)}
              aria-label="缩小"
              className="p-1.5 rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-soft)] cursor-pointer disabled:opacity-50"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <input
              type="range"
              min={MIN_ZOOM}
              max={MAX_ZOOM}
              step={0.02}
              value={zoom}
              disabled={!naturalSize || busy}
              onChange={(e) => applyZoom(Number(e.target.value))}
              aria-label="缩放比例"
              className="flex-1 accent-[var(--accent)] cursor-pointer"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => applyZoom(zoom + 0.25)}
              aria-label="放大"
              className="p-1.5 rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-soft)] cursor-pointer disabled:opacity-50"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleReset}
              title="重置"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs text-[var(--ink-muted)] hover:bg-[var(--surface-soft)] cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              重置
            </button>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => onUseOriginal(file)}
              className="btn-soft px-4 py-2 rounded-full text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              直接使用原图
            </button>
            <button
              type="button"
              disabled={!naturalSize || busy}
              onClick={handleConfirm}
              className="btn-primary px-5 py-2 rounded-full text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              {busy ? '上传中...' : '裁剪后上传'}
            </button>
          </div>
        </div>
        </MotionDialogModal>
      )}
    </AnimatePresence>
  );
}
