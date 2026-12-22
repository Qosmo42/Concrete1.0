import {
  Ban,
  CheckCircle2,
  Clock,
  Loader2,
  MinusCircle,
  XCircle,
} from 'lucide-react';
import type { StageStatus } from '../types';

const CONFIG: Record<StageStatus, { label: string; textClass: string; Icon: typeof CheckCircle2; spin?: boolean }> = {
  successful: {
    label: 'Successful',
    textClass: 'text-emerald-700 dark:text-emerald-400',
    Icon: CheckCircle2,
  },
  running: {
    label: 'Running',
    textClass: 'text-blue-700 dark:text-blue-400',
    Icon: Loader2,
    spin: true,
  },
  pending: {
    label: 'Pending',
    textClass: 'text-amber-700 dark:text-amber-400',
    Icon: Clock,
  },
  failed: {
    label: 'Failed',
    textClass: 'text-red-700 dark:text-red-400',
    Icon: XCircle,
  },
  cancelled: {
    label: 'Cancelled',
    textClass: 'text-slate-600 dark:text-slate-400',
    Icon: Ban,
  },
  skipped: {
    label: 'Skipped',
    textClass: 'text-slate-500 dark:text-slate-500',
    Icon: MinusCircle,
  },
};

export function StatusIndicator({ status }: { status: StageStatus }) {
  const cfg = CONFIG[status] || CONFIG.pending;
  const Icon = cfg.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${cfg.textClass}`}>
      <Icon className={`h-3.5 w-3.5 shrink-0 ${cfg.spin ? 'animate-spin' : ''}`} aria-hidden="true" />
      <span>{cfg.label}</span>
    </span>
  );
}
