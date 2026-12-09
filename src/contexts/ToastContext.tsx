import { useState, useCallback, useRef, useEffect, type ReactNode } from "react";
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from "lucide-react";
import {
  type ToastType,
  type ToastItem,
  type ToastContextType,
  ToastContext,
} from "./toastContextDef";

export type { ToastType, ToastItem, ToastContextType };

const DEFAULT_DURATION = 4000;

interface ToastProviderProps {
  children: ReactNode;
}

export function ToastProvider({ children }: ToastProviderProps) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const clearToasts = useCallback(() => {
    timersRef.current.forEach((timer) => clearTimeout(timer));
    timersRef.current.clear();
    setToasts([]);
  }, []);

  const showToast = useCallback(
    (message: string, type: ToastType = "info", duration = DEFAULT_DURATION) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const newToast: ToastItem = { id, type, message, duration };

      setToasts((prev) => [...prev, newToast]);

      if (duration > 0) {
        const timer = setTimeout(() => {
          dismissToast(id);
        }, duration);
        timersRef.current.set(id, timer);
      }
    },
    [dismissToast],
  );

  const success = useCallback(
    (message: string, duration?: number) => showToast(message, "success", duration),
    [showToast],
  );
  const error = useCallback(
    (message: string, duration?: number) => showToast(message, "error", duration),
    [showToast],
  );
  const info = useCallback(
    (message: string, duration?: number) => showToast(message, "info", duration),
    [showToast],
  );
  const warning = useCallback(
    (message: string, duration?: number) => showToast(message, "warning", duration),
    [showToast],
  );

  useEffect(() => {
    const currentTimers = timersRef.current;
    return () => {
      currentTimers.forEach((timer) => clearTimeout(timer));
      currentTimers.clear();
    };
  }, []);

  return (
    <ToastContext.Provider
      value={{
        toasts,
        showToast,
        success,
        error,
        info,
        warning,
        dismissToast,
        clearToasts,
      }}
    >
      {children}
      {/* 전역 토스트 렌더링 컨테이너 */}
      <section
        aria-label="알림 메시지"
        className="pointer-events-none fixed inset-x-4 top-[4.25rem] z-50 flex flex-col gap-2 sm:inset-x-auto sm:right-6 sm:top-20 sm:w-96"
      >
        {toasts.map((toast) => {
          const isAlert = toast.type === "error" || toast.type === "warning";
          return (
            <div
              key={toast.id}
              role={isAlert ? "alert" : "status"}
              aria-live="polite"
              className="pointer-events-auto flex items-start justify-between gap-3 rounded-lg border border-line-strong bg-surface py-3 pr-2 pl-3.5 text-ink shadow-[0_8px_24px_rgb(0_0_0/0.12)]"
            >
              <div className="flex items-start gap-2.5">
                {toast.type === "success" && (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-gain" aria-hidden="true" />
                )}
                {toast.type === "error" && (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-cost" aria-hidden="true" />
                )}
                {toast.type === "warning" && (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-mark-ink" aria-hidden="true" />
                )}
                {toast.type === "info" && (
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-ink-subtle" aria-hidden="true" />
                )}
                <p className="text-[13px] leading-relaxed font-medium whitespace-pre-wrap">{toast.message}</p>
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="shrink-0 rounded-md p-1.5 text-ink-subtle transition-colors hover:bg-sunken hover:text-ink"
                aria-label="알림 닫기"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </section>
    </ToastContext.Provider>
  );
}
