import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { CheckCircle2, Info, AlertCircle } from 'lucide-react';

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
      {toastState && (
        <div
          key={toastState.id}
          role="status"
          aria-live="polite"
          className="fixed top-[max(4.5rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[90] modal-pop-anim pointer-events-none px-4 max-w-[92vw]"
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
        </div>
      )}

      {/* Styled Confirm Dialog */}
      {confirmState && (
        <div
          className="fixed inset-0 z-[95] bg-[#3D242C]/38 backdrop-blur-xs flex items-center justify-center p-4 modal-backdrop-anim"
          role="alertdialog"
          aria-modal="true"
          onClick={() => handleConfirmClose(false)}
        >
          <div
            className="w-full max-w-xs bg-white border-2 border-[var(--gold)]/85 rounded-3xl p-6 text-center shadow-2xl space-y-4 modal-pop-anim"
            onClick={(e) => e.stopPropagation()}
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
                className={`px-5 py-2 rounded-full text-sm font-semibold text-white cursor-pointer transition-transform active:scale-95 ${
                  confirmState.danger
                    ? 'bg-[#B83B5E] hover:bg-[#9E2E4E]'
                    : 'btn-primary'
                }`}
              >
                {confirmState.confirmText || '确认'}
              </button>
            </div>
          </div>
        </div>
      )}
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
