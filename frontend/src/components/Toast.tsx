import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { cx } from "./ui";

type ToastTone = "success" | "error" | "info" | "warning";

interface ToastItem {
  id: number;
  tone: ToastTone;
  title: string;
  message?: string;
}

interface ToastApi {
  push: (tone: ToastTone, title: string, message?: string) => void;
  success: (title: string, message?: string) => void;
  error: (title: string, message?: string) => void;
  info: (title: string, message?: string) => void;
  warning: (title: string, message?: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const TONE_STYLE: Record<ToastTone, { ring: string; icon: ReactNode }> = {
  success: { ring: "border-emerald-400/30", icon: <CheckCircle2 className="h-4 w-4 text-emerald-300" /> },
  error: { ring: "border-rose-500/35", icon: <XCircle className="h-4 w-4 text-rose-300" /> },
  warning: { ring: "border-amber-400/30", icon: <AlertTriangle className="h-4 w-4 text-amber-300" /> },
  info: { ring: "border-sky-400/30", icon: <Info className="h-4 w-4 text-sky-300" /> },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counter = useRef(0);
  const timers = useRef<Map<number, number>>(new Map());

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
    const timer = timers.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const push = useCallback(
    (tone: ToastTone, title: string, message?: string) => {
      counter.current += 1;
      const id = counter.current;
      setToasts((current) => [...current.slice(-3), { id, tone, title, message }]);
      const timer = window.setTimeout(() => dismiss(id), tone === "error" ? 7000 : 4200);
      timers.current.set(id, timer);
    },
    [dismiss],
  );

  const api = useMemo<ToastApi>(
    () => ({
      push,
      success: (title, message) => push("success", title, message),
      error: (title, message) => push("error", title, message),
      info: (title, message) => push("info", title, message),
      warning: (title, message) => push("warning", title, message),
    }),
    [push],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed right-4 bottom-4 z-[70] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className={cx(
              "pointer-events-auto flex animate-slide-up items-start gap-3 rounded-xl border bg-ink-850/95 px-4 py-3 shadow-pop backdrop-blur",
              TONE_STYLE[toast.tone].ring,
            )}
          >
            <span className="mt-0.5 shrink-0">{TONE_STYLE[toast.tone].icon}</span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-mist-100">{toast.title}</p>
              {toast.message ? <p className="mt-0.5 text-[12.5px] break-words text-mist-400">{toast.message}</p> : null}
            </div>
            <button
              type="button"
              className="icon-btn -mt-1 -mr-1.5 h-7 w-7"
              onClick={() => dismiss(toast.id)}
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside ToastProvider");
  return context;
}
