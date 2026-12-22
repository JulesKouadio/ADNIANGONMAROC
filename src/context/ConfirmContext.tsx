import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Trash2 } from 'lucide-react';

export type ConfirmVariant = 'primary' | 'danger' | 'success';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: ConfirmVariant;
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

export const ConfirmProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolverRef = useRef<((value: boolean) => void) | null>(null);

  const settle = useCallback((result: boolean) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setOptions(null);
    if (resolve) resolve(result);
  }, []);

  const confirm = useCallback<ConfirmFn>((nextOptions) => {
    // If another dialog was somehow still open, cancel it cleanly first.
    if (resolverRef.current) {
      resolverRef.current(false);
    }
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
      setOptions(nextOptions);
    });
  }, []);

  useEffect(() => {
    if (!options) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        settle(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [options, settle]);

  useEffect(() => {
    return () => {
      if (resolverRef.current) {
        resolverRef.current(false);
        resolverRef.current = null;
      }
    };
  }, []);

  const variant: ConfirmVariant = options?.variant || 'primary';
  const confirmBtnClass =
    variant === 'danger'
      ? 'bg-rose-700 hover:bg-rose-800 text-white'
      : variant === 'success'
      ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
      : 'bg-indigo-900 hover:bg-indigo-800 text-white';

  const Icon =
    variant === 'danger'
      ? Trash2
      : variant === 'success'
      ? CheckCircle2
      : AlertTriangle;

  const iconWrapClass =
    variant === 'danger'
      ? 'bg-rose-50 text-rose-700 border-rose-200'
      : variant === 'success'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : 'bg-indigo-50 text-indigo-900 border-indigo-200';

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {options && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-2xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="app-confirm-title"
          onClick={() => settle(false)}
        >
          <div
            className="bg-white rounded-[5px] max-w-md w-full p-5 border border-slate-300 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className={`p-2 rounded-[5px] border shrink-0 ${iconWrapClass}`}>
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3
                  id="app-confirm-title"
                  className="text-sm font-bold text-slate-900 uppercase"
                >
                  {options.title}
                </h3>
                <p className="text-xs text-slate-700 leading-relaxed mt-1.5 whitespace-pre-line">
                  {options.message}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => settle(false)}
                className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-[5px] text-xs font-bold"
              >
                {options.cancelLabel || 'Annuler'}
              </button>
              <button
                type="button"
                onClick={() => settle(true)}
                className={`px-4 py-1.5 rounded-[5px] text-xs font-bold ${confirmBtnClass}`}
              >
                {options.confirmLabel || 'Confirmer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
};

export const useConfirm = (): ConfirmFn => {
  const ctx = useContext(ConfirmContext);
  if (!ctx) {
    throw new Error('useConfirm must be used within a ConfirmProvider');
  }
  return ctx;
};
