import { Check, CheckCheck, ShieldX, AlertCircle } from 'lucide-react';
import type { TransactionRecord } from '../types';

export function TickStatus({
  status,
  compact = false,
}: {
  status: TransactionRecord['status'];
  compact?: boolean;
}) {
  if (status === 'confirmed') {
    return (
      <span
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0"
        aria-label="Confirmed by receiver, Green Tick"
      >
        <CheckCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
        {!compact && <span>Green Tick · Confirmed</span>}
      </span>
    );
  }
  if (status === 'sent_pending_confirm') {
    return (
      <span
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-400 whitespace-nowrap shrink-0"
        aria-label="Money sent, awaiting receiver confirmation, Blue Tick"
      >
        <Check className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
        {!compact && <span>Blue Tick · Sent</span>}
      </span>
    );
  }
  if (status === 'blocked_high_risk') {
    return (
      <span
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-400 whitespace-nowrap shrink-0"
        aria-label="Blocked due to high risk"
      >
        <ShieldX className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
        {!compact && <span>Blocked · High Risk</span>}
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap shrink-0"
      aria-label="Payment failed"
    >
      <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
      {!compact && <span>Failed</span>}
    </span>
  );
}
