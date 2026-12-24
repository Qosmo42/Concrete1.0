import React from 'react';
import { CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';

const ICONS = {
  success: CheckCircle2,
  info: Info,
  warning: AlertTriangle,
};

const STYLES = {
  success: 'bg-forest text-white border-forest-600',
  info: 'bg-white text-charcoal border-sage-200',
  warning: 'bg-peach-50 text-charcoal border-peach-300',
};

export default function ToastContainer() {
  const { toasts, dismissToast } = useApp();

  if (!toasts.length) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-5 right-5 z-[100] flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2.5rem)] pointer-events-none"
    >
      {toasts.map((toast) => {
        const Icon = ICONS[toast.type] || CheckCircle2;
        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto animate-slide-in-right flex items-start gap-3 rounded-2xl border px-4 py-3.5 shadow-elevated ${
              STYLES[toast.type] || STYLES.success
            }`}
          >
            <Icon
              className={`h-5 w-5 shrink-0 mt-0.5 ${
                toast.type === 'success'
                  ? 'text-peach'
                  : toast.type === 'warning'
                  ? 'text-peach-600'
                  : 'text-forest'
              }`}
            />
            <div className="flex-1 min-w-0">
              {toast.title && (
                <p className="text-sm font-semibold leading-tight">{toast.title}</p>
              )}
              <p
                className={`text-xs leading-relaxed ${
                  toast.title ? 'mt-0.5 opacity-90' : 'text-sm font-medium'
                }`}
              >
                {toast.message}
              </p>
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="opacity-70 hover:opacity-100 transition-opacity p-0.5"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
