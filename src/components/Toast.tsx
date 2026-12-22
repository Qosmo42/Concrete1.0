import { AlertCircle, CheckCircle2, Info, X, AlertTriangle } from 'lucide-react';
import { useUIStore } from '../store/useUIStore';
import { ToastType } from '../types';

const TYPE_STYLES: Record<ToastType, { icon: typeof Info; accentClass: string }> = {
  success: { icon: CheckCircle2, accentClass: 'text-emerald-500 dark:text-emerald-400' },
  error: { icon: AlertCircle, accentClass: 'text-rose-500 dark:text-rose-400' },
  warning: { icon: AlertTriangle, accentClass: 'text-amber-500 dark:text-amber-400' },
  info: { icon: Info, accentClass: 'text-[var(--accent)]' },
};

export function Toast() {
  const toasts = useUIStore((s) => s.toasts);
  const dismissToast = useUIStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div
      role="region"
      aria-label="Notifications"
      aria-live="polite"
      className="fixed bottom-24 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
    >
      {toasts.map((toast) => {
        const { icon: Icon, accentClass } = TYPE_STYLES[toast.type];
        return (
          <div
            key={toast.id}
            role="status"
            className="pointer-events-auto flex items-start gap-3 px-4 py-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] shadow-lg text-sm text-[var(--text-primary)] transition-all duration-150"
          >
            <Icon size={17} className={`${accentClass} shrink-0 mt-0.5`} aria-hidden="true" />
            <p className="flex-1 leading-snug">{toast.message}</p>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-0.5 rounded transition-colors"
            >
              <X size={15} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
