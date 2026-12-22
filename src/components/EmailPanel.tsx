import { RefreshCw } from 'lucide-react';
import type { EmailPanelState } from '../types';
import { AnimatedNumber } from './AnimatedNumber';
import { HudPanel } from './HudPanel';

interface EmailPanelProps {
  emails: EmailPanelState;
  onRefresh: () => void;
  delayMs?: number;
}

export function EmailPanel({ emails, onRefresh, delayMs = 80 }: EmailPanelProps) {
  return (
    <HudPanel
      title="Inbox Monitor"
      subtitle={
        emails.configured
          ? emails.lastChecked
            ? `Checked ${new Date(emails.lastChecked).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })} · Read-only`
            : 'Gmail IMAP ready'
          : 'Gmail App Password required'
      }
      delayMs={delayMs}
      rightSlot={
        <div className="flex items-center gap-2">
          <span className="text-xs font-mono text-amber-300">
            <AnimatedNumber value={emails.unreadCount} decimals={0} /> unread
          </span>
          <button
            type="button"
            onClick={onRefresh}
            aria-label="Refresh inbox"
            className="p-1 text-cyan-300 hover:text-cyan-100 border border-cyan-500/30 rounded-[2px] hover:bg-cyan-500/15 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      }
    >
      {emails.error && (
        <p className="text-xs text-amber-200 bg-amber-950/40 border border-amber-500/35 px-2.5 py-2 rounded-[2px] mb-2.5">
          {emails.error}
        </p>
      )}

      {emails.items.length === 0 ? (
        <p className="text-xs text-slate-400 py-2">
          {emails.configured ? 'No emails fetched yet. Click refresh.' : 'Set GMAIL_USER and GMAIL_APP_PASSWORD in .env.'}
        </p>
      ) : (
        <div className="max-h-[196px] overflow-y-auto divide-y divide-cyan-500/12">
          {emails.items.map((mail) => (
            <div key={mail.id} className="py-2 first:pt-0 last:pb-0">
              <div className="flex items-baseline justify-between gap-2">
                <div
                  className={`text-xs truncate ${
                    mail.unread ? 'font-semibold text-cyan-100' : 'text-slate-300'
                  }`}
                >
                  {mail.unread ? '● ' : ''}
                  {mail.subject}
                </div>
                <span className="text-[10px] font-mono text-slate-500 shrink-0">
                  {mail.date}
                </span>
              </div>
              <div className="text-[11px] text-amber-300/80 truncate mt-0.5">{mail.from}</div>
              <div className="text-[11px] text-slate-400 truncate mt-0.5">{mail.snippet}</div>
            </div>
          ))}
        </div>
      )}
    </HudPanel>
  );
}
