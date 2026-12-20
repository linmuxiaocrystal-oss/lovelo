import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { m, useDragControls, type DragControls, type PanInfo } from 'motion/react';
import {
  IOS_BACKDROP_ENTER,
  IOS_BACKDROP_EXIT,
  IOS_MODAL_ENTER,
  IOS_MODAL_EXIT,
  IOS_SHEET_ENTER,
  IOS_SHEET_EXIT,
} from '../lib/motion';

function useIsMobileSheet(): boolean {
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(max-width: 639px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const onChange = () => setIsMobile(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isMobile;
}

interface MotionSheetModalProps {
  onClose?: () => void;
  zIndexClass?: string;
  backdropClassName?: string;
  panelClassName: string;
  role?: 'dialog' | 'alertdialog';
  ariaLabel?: string;
  disableBackdropClose?: boolean;
  disableDragDismiss?: boolean;
  showDragHandle?: boolean;
  children: ReactNode | ((dragControls: DragControls) => ReactNode);
}

/**
 * 移动端底部抽屉 + 桌面端居中弹窗：
 * - 移动端遮罩移除实时高斯模糊，保 120Hz 满帧；桌面端保留轻磨砂
 * - 支持 AnimatePresence 丝滑退场
 * - 移动端支持通过顶部拉手或标题栏下滑关闭（不冲突内部滚动）
 */
export function MotionSheetModal({
  onClose,
  zIndexClass = 'z-50',
  backdropClassName = 'bg-[#3D242C]/38 md:backdrop-blur-[2px]',
  panelClassName,
  role = 'dialog',
  ariaLabel,
  disableBackdropClose = false,
  disableDragDismiss = false,
  showDragHandle = false,
  children,
}: MotionSheetModalProps) {
  const isMobile = useIsMobileSheet();
  const dragControls = useDragControls();
  const canDrag = isMobile && !disableDragDismiss && Boolean(onClose);

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (!canDrag || !onClose) return;
    if (info.offset.y > 90 || info.velocity.y > 450) {
      onClose();
    }
  };

  const panelInitial = isMobile
    ? { y: '100%', opacity: 1 }
    : { opacity: 0, scale: 0.96, y: 12 };
  const panelAnimate = isMobile
    ? { y: 0, opacity: 1, transition: IOS_SHEET_ENTER }
    : { opacity: 1, scale: 1, y: 0, transition: IOS_MODAL_ENTER };
  const panelExit = isMobile
    ? { y: '100%', opacity: 1, transition: IOS_SHEET_EXIT }
    : { opacity: 0, scale: 0.96, y: 10, transition: IOS_MODAL_EXIT };

  const content = (
    <m.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: IOS_BACKDROP_ENTER }}
      exit={{ opacity: 0, transition: IOS_BACKDROP_EXIT }}
      className={`fixed inset-0 ${zIndexClass} ${backdropClassName} flex items-end sm:items-center justify-center p-0 sm:p-4 will-change-[opacity]`}
      role={role}
      aria-modal="true"
      aria-label={ariaLabel}
      onClick={(e) => {
        e.stopPropagation();
        if (!disableBackdropClose) onClose?.();
      }}
    >
      <m.div
        initial={panelInitial}
        animate={panelAnimate}
        exit={panelExit}
        drag={canDrag ? 'y' : false}
        dragListener={false}
        dragControls={dragControls}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0.05, bottom: 0.35 }}
        onDragEnd={handleDragEnd}
        className={`${panelClassName} will-change-transform [contain:layout_style]`}
        onClick={(e) => e.stopPropagation()}
      >
        {showDragHandle && (
          <div
            onPointerDown={(e) => {
              if (canDrag) dragControls.start(e);
            }}
            className="sm:hidden pt-2.5 pb-1.5 flex justify-center touch-none shrink-0 cursor-grab active:cursor-grabbing"
          >
            <div className="w-9 h-1 rounded-full bg-[var(--border-lace)]" />
          </div>
        )}
        {typeof children === 'function' ? children(dragControls) : children}
      </m.div>
    </m.div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}

interface MotionDialogModalProps {
  onClose?: () => void;
  zIndexClass?: string;
  backdropClassName?: string;
  panelClassName: string;
  role?: 'dialog' | 'alertdialog';
  ariaLabel?: string;
  disableBackdropClose?: boolean;
  children: ReactNode;
}

/**
 * 全端居中弹窗：
 * - 移动端遮罩移除实时高斯模糊，桌面端保留轻磨砂
 * - iOS 丝滑阻尼缩放进退场
 */
export function MotionDialogModal({
  onClose,
  zIndexClass = 'z-50',
  backdropClassName = 'bg-[#3D242C]/40 md:backdrop-blur-[2px]',
  panelClassName,
  role = 'dialog',
  ariaLabel,
  disableBackdropClose = false,
  children,
}: MotionDialogModalProps) {
  const content = (
    <m.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: IOS_BACKDROP_ENTER }}
      exit={{ opacity: 0, transition: IOS_BACKDROP_EXIT }}
      className={`fixed inset-0 ${zIndexClass} ${backdropClassName} flex items-center justify-center p-4 will-change-[opacity]`}
      role={role}
      aria-modal="true"
      aria-label={ariaLabel}
      onClick={(e) => {
        e.stopPropagation();
        if (!disableBackdropClose) onClose?.();
      }}
    >
      <m.div
        initial={{ opacity: 0, scale: 0.95, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0, transition: IOS_MODAL_ENTER }}
        exit={{ opacity: 0, scale: 0.96, y: 8, transition: IOS_MODAL_EXIT }}
        className={`${panelClassName} will-change-transform [contain:layout_style]`}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </m.div>
    </m.div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}
