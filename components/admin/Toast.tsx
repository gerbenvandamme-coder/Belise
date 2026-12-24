'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { X } from 'lucide-react';
import { FOCUS_RING } from '@/lib/admin/ui';

type ToastOptions = {
  tone?: 'info' | 'error';
  /** Knop in de melding, bv. 'Ongedaan maken'. */
  action?: { label: string; run: () => void };
};

type Toast = ToastOptions & { id: number; message: string };
type ShowToast = (message: string, options?: ToastOptions) => void;

const ToastContext = createContext<ShowToast>(() => undefined);

const INFO_MS = 5000;
const ACTION_MS = 10000;

/** Korte melding onderaan het scherm, zichtbaar waar je ook gescrold bent. */
export function useToast(): ShowToast {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);

  const show = useCallback<ShowToast>((message, options) => {
    setToast({ id: Date.now() + Math.random(), message, ...options });
  }, []);

  // Fouten blijven staan tot ze gesloten worden; de rest verdwijnt vanzelf.
  useEffect(() => {
    if (!toast || toast.tone === 'error') return;
    const timer = window.setTimeout(() => setToast(null), toast.action ? ACTION_MS : INFO_MS);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const isError = toast?.tone === 'error';
  const box = useMemo(
    () =>
      toast && (
        <div
          key={toast.id}
          className={`pointer-events-auto flex w-full max-w-md items-center gap-2 rounded-2xl py-1.5 pl-4 pr-1.5 text-sm text-white shadow-lg ${
            isError ? 'bg-red-800' : 'bg-primary'
          }`}
        >
          <p className="flex-1 py-2 leading-snug">{toast.message}</p>
          {toast.action && (
            <button
              type="button"
              onClick={() => {
                const run = toast.action?.run;
                setToast(null);
                run?.();
              }}
              className={`min-h-12 shrink-0 rounded-xl px-3 font-semibold underline underline-offset-4 focus-visible:outline-white ${FOCUS_RING}`}
            >
              {toast.action.label}
            </button>
          )}
          <button
            type="button"
            aria-label="Melding sluiten"
            onClick={() => setToast(null)}
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl focus-visible:outline-white ${FOCUS_RING}`}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      ),
    [toast, isError],
  );

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[60] flex justify-center px-4 lg:bottom-6">
        <div role="status" className="contents">
          {!isError && box}
        </div>
        <div role="alert" className="contents">
          {isError && box}
        </div>
      </div>
    </ToastContext.Provider>
  );
}
