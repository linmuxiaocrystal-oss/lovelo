import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { CheckCircle2, Info, AlertCircle } from 'lucide-react';
import { IOS_MODAL_ENTER, IOS_MODAL_EXIT } from '../lib/motion';
import { MotionDialogModal } from './MotionOverlay';

type ToastTone = 'default' | 'success' | 'error';

interface ConfirmOptions {
  title: string;
  message?: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
}

interface FeedbackContextValue {
  toast: (message: string, tone?: ToastTone) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toastState, setToastState] = useState<{ id: number; message: string; tone: ToastTone } | null>(
    null,
  );
  const timerRef = useRef<number | null>(null);

  const [confirmState, setConfirmState] = useState<
    (ConfirmOptions & { resolve: (ok: boolean) => void }) | null
  >(null);

  const toast = useCallback((message: string, tone: ToastTone = 'success') => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    setToastState({ id: Date.now(), message, tone });
    timerRef.current = window.setTimeout(() => {
      setToastState(null);
      timerRef.current = null;
    }, 2400);
  }, []);

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setConfirmState({ ...options, resolve });
    });
  }, []);

  const handleConfirmClose = (accepted: boolean) => {
    setConfirmState((prev) => {
      prev?.resolve(accepted);
      return null;
    });
  };

  return (
    <FeedbackContext.Provider value={{ toast, confirm }}>
      {children}

      {/* Floating Toast */}
      <AnimatePresence>
        {toastState && (
          <m.div
            key={toastState.id}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: -12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: IOS_MODAL_ENTER }}
            exit={{ opacity: 0, y: -10, scale: 0.96, transition: IOS_MODAL_EXIT }}
            className="fixed top-[max(4.5rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[90] pointer-events-none px-4 max-w-[92vw]"
          >
            <div
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs sm:text-sm font-semibold shadow-lg border ${
                toastState.tone === 'error'
                  ? 'bg-[#B83B5E] text-white border-[#9E2E4E]'
                  : 'bg-[#3D242C]/95 text-white border-[var(--gold)]/60'
              }`}
            >
              {toastState.tone === 'success' && <CheckCircle2 className="w-4 h-4 text-[#F8B7C9] shrink-0" />}
              {toastState.tone === 'error' && <AlertCircle className="w-4 h-4 text-white shrink-0" />}
              {toastState.tone === 'default' && <Info className="w-4 h-4 text-[#F8B7C9] shrink-0" />}
              <span className="truncate">{toastState.message}</span>
            </div>
          </m.div>
        )}
      </AnimatePresence>

      {/* Styled Confirm Dialog */}
      <AnimatePresence>
        {confirmState && (
          <MotionDialogModal
            onClose={() => handleConfirmClose(false)}
            zIndexClass="z-[95]"
            backdropClassName="bg-[#3D242C]/38 md:backdrop-blur-[2px]"
            panelClassName="w-full max-w-xs bg-white border-2 border-[var(--gold)]/85 rounded-3xl p-6 text-center shadow-2xl space-y-4"
            role="alertdialog"
            ariaLabel={confirmState.title}
          >
            <div className="space-y-1.5">
              <h3 className="font-display text-xl font-bold text-[var(--ink)]">{confirmState.title}</h3>
              {confirmState.message && (
                <p className="text-sm text-[var(--ink-muted)] leading-relaxed">{confirmState.message}</p>
              )}
            </div>
            <div className="flex items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => handleConfirmClose(false)}
                className="btn-soft px-5 py-2 rounded-full text-sm font-semibold cursor-pointer"
              >
                {confirmState.cancelText || '取消'}
              </button>
              <button
                type="button"
                onClick={() => handleConfirmClose(true)}
                className={`px-5 py-2 rounded-full text-sm font-semibold text-white cursor-pointer transition-transform duration-[260ms] ease-[var(--ease-ios)] active:scale-96 ${
                  confirmState.danger
                    ? 'bg-[#B83B5E] hover:bg-[#9E2E4E]'
                    : 'btn-primary'
                }`}
              >
                {confirmState.confirmText || '确认'}
              </button>
            </div>
          </MotionDialogModal>
        )}
      </AnimatePresence>
    </FeedbackContext.Provider>
  );
}

export function useFeedback() {
  const ctx = useContext(FeedbackContext);
  if (!ctx) {
    throw new Error('useFeedback must be used within FeedbackProvider');
  }
  return ctx;
}
