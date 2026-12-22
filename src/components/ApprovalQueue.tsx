import { Check, ShieldAlert, X } from 'lucide-react';
import type { ApprovalItem } from '../types';
import { HudPanel } from './HudPanel';

interface ApprovalQueueProps {
  approvals: ApprovalItem[];
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
  delayMs?: number;
}

export function ApprovalQueue({
  approvals,
  onApprove,
  onReject,
  delayMs = 100,
}: ApprovalQueueProps) {
  const pending = approvals.filter((a) => a.status === 'pending');
  const recent = approvals.filter((a) => a.status !== 'pending').slice(0, 3);

  return (
    <HudPanel
      title={`Approval Queue${pending.length > 0 ? ` (${pending.length})` : ''}`}
      subtitle={
        pending.length > 0
          ? 'Review exact details · Say "haan bhejo" or click Approve'
          : 'Sensitive actions wait here before running'
      }
      accent={pending.length > 0 ? 'amber' : 'cyan'}
      delayMs={delayMs}
    >
      {pending.length === 0 && recent.length === 0 ? (
        <p className="text-xs text-slate-400 py-2">
          No pending approvals. Emails, file changes, shell commands, input control, and power actions always require your confirmation.
        </p>
      ) : (
        <div className="space-y-3">
          {pending.map((item) => (
            <div
              key={item.id}
              className="rounded-[2px] border border-amber-400/50 bg-slate-950/80 p-3 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-amber-200 truncate">
                      {item.title}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      {item.toolName} · {item.riskLevel.toUpperCase()} RISK
                    </div>
                  </div>
                </div>
                <span className="text-[10px] font-mono text-amber-300 shrink-0">
                  {new Date(item.createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>

              {/* Exact details (for email: To, Subject, full Body) */}
              <div className="space-y-1.5 border-t border-amber-500/20 pt-2 text-xs">
                {Object.entries(item.details).map(([key, val]) => (
                  <div key={key} className="grid grid-cols-[72px_1fr] gap-2">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-amber-300/80 pt-0.5">
                      {key}
                    </span>
                    <pre className="whitespace-pre-wrap break-words font-mono text-[11px] text-slate-100 bg-slate-900/80 border border-slate-700/60 rounded-[2px] px-2 py-1 max-h-36 overflow-y-auto">
                      {val}
                    </pre>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onReject(item.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider rounded-[2px] bg-slate-900 text-rose-300 border border-rose-500/50 hover:bg-rose-950/60 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Reject
                </button>
                <button
                  type="button"
                  onClick={() => onApprove(item.id)}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold uppercase tracking-wider rounded-[2px] bg-emerald-500/22 text-emerald-200 border border-emerald-400/70 hover:bg-emerald-500/32 transition-colors cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  Approve
                </button>
              </div>
            </div>
          ))}

          {recent.length > 0 && (
            <div className="space-y-1.5 pt-1 border-t border-cyan-500/15">
              {recent.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 text-[11px] text-slate-400"
                >
                  <span className="truncate">
                    {item.title} — <span className="text-slate-300">{item.result || item.status}</span>
                  </span>
                  <span
                    className={`font-mono uppercase shrink-0 ${
                      item.status === 'executed'
                        ? 'text-emerald-400'
                        : item.status === 'rejected' || item.status === 'cancelled'
                        ? 'text-amber-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {item.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </HudPanel>
  );
}
