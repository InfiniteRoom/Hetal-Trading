'use client';

import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import { FiAlertTriangle, FiAlertCircle, FiCheckCircle, FiInfo, FiX } from 'react-icons/fi';

export type DialogVariant = 'danger' | 'warning' | 'info' | 'success' | 'error';

export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: DialogVariant;
}

export interface AlertOptions {
  title?: string;
  message: string;
  confirmText?: string;
  variant?: DialogVariant;
}

interface ActiveDialogState {
  type: 'confirm' | 'alert';
  title: string;
  message: string;
  confirmText: string;
  cancelText: string;
  variant: DialogVariant;
}

interface AppDialogContextValue {
  showConfirm: (options: string | ConfirmOptions) => Promise<boolean>;
  showAlert: (options: string | AlertOptions) => Promise<void>;
}

const AppDialogContext = createContext<AppDialogContextValue | null>(null);

export function useAppDialog(): AppDialogContextValue {
  const ctx = useContext(AppDialogContext);
  if (!ctx) {
    throw new Error('useAppDialog must be used within AppDialogProvider');
  }
  return ctx;
}

export function AppDialogProvider({ children }: { children: React.ReactNode }) {
  const [dialog, setDialog] = useState<ActiveDialogState | null>(null);
  const resolverRef = useRef<((value: boolean) => void) | null>(null);

  const closeWithResult = useCallback((result: boolean) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setDialog(null);
    if (resolve) {
      resolve(result);
    }
  }, []);

  const showConfirm = useCallback((options: string | ConfirmOptions): Promise<boolean> => {
    const opts: ConfirmOptions = typeof options === 'string' ? { message: options } : options;
    const variant = opts.variant ?? 'danger';
    if (resolverRef.current) {
      resolverRef.current(false);
      resolverRef.current = null;
    }
    setDialog({
      type: 'confirm',
      title: opts.title ?? (variant === 'danger' ? 'Confirm Delete' : 'Confirm Action'),
      message: opts.message,
      confirmText: opts.confirmText ?? (variant === 'danger' ? 'Delete' : 'Confirm'),
      cancelText: opts.cancelText ?? 'Cancel',
      variant,
    });
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
    });
  }, []);

  const showAlert = useCallback((options: string | AlertOptions): Promise<void> => {
    const opts: AlertOptions = typeof options === 'string' ? { message: options } : options;
    const variant = opts.variant ?? 'error';
    if (resolverRef.current) {
      resolverRef.current(false);
      resolverRef.current = null;
    }
    setDialog({
      type: 'alert',
      title:
        opts.title ??
        (variant === 'error'
          ? 'Action Required'
          : variant === 'success'
          ? 'Success'
          : variant === 'warning'
          ? 'Warning'
          : 'Information'),
      message: opts.message,
      confirmText: opts.confirmText ?? 'OK',
      cancelText: '',
      variant,
    });
    return new Promise<void>((resolve) => {
      resolverRef.current = () => resolve();
    });
  }, []);

  useEffect(() => {
    if (!dialog) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeWithResult(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [dialog, closeWithResult]);

  const iconStyle =
    dialog?.variant === 'danger' || dialog?.variant === 'error'
      ? { bg: 'bg-rose-100 text-rose-600 border-rose-200', Icon: FiAlertTriangle }
      : dialog?.variant === 'warning'
      ? { bg: 'bg-amber-100 text-amber-600 border-amber-200', Icon: FiAlertCircle }
      : dialog?.variant === 'success'
      ? { bg: 'bg-emerald-100 text-emerald-600 border-emerald-200', Icon: FiCheckCircle }
      : { bg: 'bg-[#E6F5FC] text-[#0B2747] border-[#1BA8E6]/30', Icon: FiInfo };

  const confirmButtonClass =
    dialog?.variant === 'danger' || dialog?.variant === 'error'
      ? 'bg-rose-600 hover:bg-rose-700 text-white'
      : dialog?.variant === 'warning'
      ? 'bg-amber-600 hover:bg-amber-700 text-white'
      : dialog?.variant === 'success'
      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
      : 'bg-[#0B2747] hover:bg-[#1BA8E6] text-white';

  return (
    <AppDialogContext.Provider value={{ showConfirm, showAlert }}>
      {children}
      {dialog && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-zinc-950/50 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => closeWithResult(false)}
        >
          <div
            className="bg-white rounded-2xl border border-zinc-200 shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 flex items-start gap-3.5">
              <div className={`p-2.5 rounded-xl border flex-shrink-0 ${iconStyle.bg}`}>
                <iconStyle.Icon className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-base font-bold text-zinc-900">{dialog.title}</h3>
                  <button
                    type="button"
                    onClick={() => closeWithResult(false)}
                    className="p-1 text-zinc-400 hover:text-zinc-600 rounded-lg hover:bg-zinc-100 transition-colors cursor-pointer"
                  >
                    <FiX className="h-4 w-4" />
                  </button>
                </div>
                <p className="text-xs sm:text-sm text-zinc-600 mt-1.5 leading-relaxed whitespace-pre-line break-words">
                  {dialog.message}
                </p>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-zinc-50 border-t border-zinc-100 flex justify-end gap-2.5">
              {dialog.type === 'confirm' && (
                <button
                  type="button"
                  onClick={() => closeWithResult(false)}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold text-zinc-700 bg-white border border-zinc-200 hover:bg-zinc-100 rounded-xl transition-colors cursor-pointer"
                >
                  {dialog.cancelText}
                </button>
              )}
              <button
                type="button"
                autoFocus
                onClick={() => closeWithResult(true)}
                className={`px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl shadow-xs transition-colors cursor-pointer ${confirmButtonClass}`}
              >
                {dialog.confirmText}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppDialogContext.Provider>
  );
}
