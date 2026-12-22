import { useState } from 'react';
import type { AuditEntry } from '../types';
import { HudPanel } from './HudPanel';

interface AuditLogPanelProps {
  entries: AuditEntry[];
  delayMs?: number;
}

const STATUS_STYLE: Record<AuditEntry['status'], string> = {
  ok: 'text-emerald-400',
  approved: 'text-emerald-300',
  pending: 'text-amber-300',
  rejected: 'text-amber-400',
  cancelled: 'text-amber-400',
  blocked: 'text-rose-400',
  error: 'text-rose-400',
};

export function AuditLogPanel({ entries, delayMs = 180 }: AuditLogPanelProps) {
  const [filter, setFilter] = useState<'all' | 'approval' | 'blocked'>('all');

  const filtered =
    filter === 'all' ? entries : entries.filter((e) => e.category === filter);

  return (
    <HudPanel
      title="Audit Log"
      subtitle="Mirrored to local audit.log"
      delayMs={delayMs}
      rightSlot={
        <div className="flex items-center gap-1 text-[10px] font-mono">
          {(['all', 'approval', 'blocked'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-1.5 py-0.5 uppercase tracking-wider rounded-[2px] border cursor-pointer transition-colors ${
                filter === f
                  ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-200'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      }
    >
      {filtered.length === 0 ? (
        <p className="text-xs text-slate-400 py-2">No audit entries recorded yet.</p>
      ) : (
        <div className="max-h-[210px] overflow-y-auto space-y-2 pr-1 font-mono text-[10.5px]">
          {filtered.slice(0, 40).map((entry) => (
            <div
              key={entry.id}
              className="pb-2 border-b border-cyan-500/12 last:border-b-0 last:pb-0"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-cyan-200 font-semibold truncate">{entry.tool}</span>
                <span className={`uppercase shrink-0 ${STATUS_STYLE[entry.status]}`}>
                  {entry.status}
                </span>
              </div>
              <div className="text-slate-400 truncate mt-0.5">{entry.resultPreview}</div>
              <div className="text-[9.5px] text-slate-500 mt-0.5 tabular-nums">
                {new Date(entry.timestamp).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}{' '}
                · {entry.category}
              </div>
            </div>
          ))}
        </div>
      )}
    </HudPanel>
  );
}
