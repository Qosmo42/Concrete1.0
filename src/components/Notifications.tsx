import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { NotificationItem } from '../shared/types';

interface NotificationsProps {
  items: NotificationItem[];
  onDismiss: (id: string) => void;
}

export function Notifications({ items, onDismiss }: NotificationsProps) {
  if (items.length === 0) return null;

  return (
    <div
      className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 w-[min(92vw,360px)]"
      role="status"
      aria-live="polite"
    >
      {items.map((item) => {
        const isOk = item.kind === 'success';
        const isErr = item.kind === 'error' || item.kind === 'database';
        const isWarn = item.kind === 'validation' || item.kind === 'voting';

        const Icon = isOk ? CheckCircle2 : isErr || isWarn ? AlertCircle : Info;
        const iconColor = isOk
          ? 'text-[var(--ok)]'
          : isErr
            ? 'text-[var(--danger)]'
            : isWarn
              ? 'text-[var(--warn)]'
              : 'text-[var(--ink)]';

        return (
          <div
            key={item.id}
            className="bg-[var(--surface)] border border-[var(--border)] rounded-xl px-4 py-3 shadow-md flex items-start gap-3"
          >
            <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${iconColor}`} />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[var(--ink)]">{item.title}</div>
              <p className="mt-0.5 text-xs text-[var(--ink-secondary)] leading-snug">
                {item.message}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(item.id)}
              className="text-[var(--ink-muted)] hover:text-[var(--ink)] p-0.5 cursor-pointer shrink-0"
              aria-label="Закрити"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
