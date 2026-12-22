import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Send } from 'lucide-react';
import type { ChatTurn } from '../types';
import { HudPanel } from './HudPanel';

interface TranscriptPanelProps {
  turns: ChatTurn[];
  onSendCommand: (text: string) => void;
  delayMs?: number;
}

const QUICK_PROMPTS = [
  'Mera inbox check karo',
  'System stats batao',
  'Take a screenshot',
  'Remind me in 15 min to drink water',
];

function isRtlText(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

export function TranscriptPanel({ turns, onSendCommand, delayMs = 140 }: TranscriptPanelProps) {
  const [input, setInput] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [turns.length]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const clean = input.trim();
    if (!clean) return;
    onSendCommand(clean);
    setInput('');
  }

  return (
    <HudPanel
      title="Conversation Transcript"
      subtitle="Urdu · Roman Urdu · Hindi · English (last 20 turns)"
      delayMs={delayMs}
      bodyClassName="flex flex-col gap-3"
    >
      <div className="max-h-[250px] min-h-[160px] overflow-y-auto space-y-2.5 pr-1">
        {turns.length === 0 ? (
          <p className="text-xs text-slate-400 py-4 text-center">
            No conversation yet. Speak or type a command below.
          </p>
        ) : (
          turns.map((turn) => {
            const isUser = turn.role === 'user';
            const rtl = isRtlText(turn.text);
            return (
              <div
                key={turn.id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
              >
                <div className="flex items-center gap-2 text-[10px] font-mono text-slate-400 mb-0.5">
                  <span className={isUser ? 'text-amber-300' : 'text-cyan-300'}>
                    {isUser ? 'YOU' : 'JARVIS'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {new Date(turn.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  {turn.toolsUsed && turn.toolsUsed.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-300/90">{turn.toolsUsed.join(', ')}</span>
                    </>
                  )}
                </div>
                <div
                  dir={rtl ? 'rtl' : 'ltr'}
                  className={`max-w-[92%] px-3 py-2 text-sm leading-relaxed rounded-[2px] border ${
                    isUser
                      ? 'bg-amber-500/12 border-amber-500/35 text-amber-50'
                      : 'bg-cyan-500/10 border-cyan-500/28 text-slate-100'
                  }`}
                >
                  {turn.text}
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Quick suggestions */}
      <div className="flex flex-wrap gap-1.5">
        {QUICK_PROMPTS.map((sample) => (
          <button
            key={sample}
            type="button"
            onClick={() => onSendCommand(sample)}
            className="text-[11px] px-2.5 py-1 rounded-[2px] border border-cyan-500/25 bg-slate-900/70 text-slate-300 hover:text-cyan-200 hover:border-cyan-400/50 transition-colors cursor-pointer"
          >
            {sample}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder='Command JARVIS (e.g. "Mera inbox check karo" or "Open Chrome")…'
          className="flex-1 min-w-0 px-3 py-2 text-sm bg-slate-950/90 border border-cyan-500/35 rounded-[2px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-300"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold uppercase tracking-wider rounded-[2px] bg-cyan-500/22 text-cyan-100 border border-cyan-400/65 hover:bg-cyan-500/34 transition-colors cursor-pointer shrink-0"
        >
          <Send className="w-3.5 h-3.5" />
          Send
        </button>
      </form>
    </HudPanel>
  );
}
