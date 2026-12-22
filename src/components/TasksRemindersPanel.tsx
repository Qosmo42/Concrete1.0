import { useState, type FormEvent } from 'react';
import { CheckSquare, Plus, Square, Trash2 } from 'lucide-react';
import type { ActiveTask, ContactItem, MemoryFact, ReminderItem } from '../types';
import { HudPanel } from './HudPanel';

interface TasksRemindersPanelProps {
  tasks: ActiveTask[];
  reminders: ReminderItem[];
  contacts: ContactItem[];
  memories: MemoryFact[];
  onAddReminder: (title: string, minutesFromNow: number) => void;
  onToggleReminder: (id: string) => void;
  onDeleteReminder: (id: string) => void;
  onAddContact: (name: string, email: string, relation?: string) => void;
  onDeleteContact: (id: string) => void;
  onDeleteMemory: (id: string) => void;
  delayMs?: number;
}

export function TasksRemindersPanel({
  tasks,
  reminders,
  contacts,
  memories,
  onAddReminder,
  onToggleReminder,
  onDeleteReminder,
  onAddContact,
  onDeleteContact,
  onDeleteMemory,
  delayMs = 160,
}: TasksRemindersPanelProps) {
  const [tab, setTab] = useState<'reminders' | 'contacts' | 'tasks' | 'memory'>('reminders');
  const [title, setTitle] = useState('');
  const [mins, setMins] = useState('15');
  const [cName, setCName] = useState('');
  const [cEmail, setCEmail] = useState('');

  function submitReminder(e: FormEvent) {
    e.preventDefault();
    const clean = title.trim();
    if (!clean) return;
    onAddReminder(clean, Math.max(1, Number(mins) || 15));
    setTitle('');
  }

  function submitContact(e: FormEvent) {
    e.preventDefault();
    const cleanName = cName.trim();
    const cleanEmail = cEmail.trim();
    if (!cleanName || !cleanEmail) return;
    onAddContact(cleanName, cleanEmail);
    setCName('');
    setCEmail('');
  }

  return (
    <HudPanel
      title="Assistant Hub"
      delayMs={delayMs}
      rightSlot={
        <div className="flex items-center gap-0.5 text-[9.5px] font-mono">
          {(['reminders', 'contacts', 'tasks', 'memory'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-1.5 py-0.5 uppercase tracking-wider rounded-[2px] border cursor-pointer transition-colors ${
                tab === t
                  ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-200'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {t === 'reminders' ? 'rem' : t === 'contacts' ? 'mail' : t === 'memory' ? 'mem' : 'task'}
            </button>
          ))}
        </div>
      }
    >
      {tab === 'reminders' && (
        <div className="space-y-3">
          <form onSubmit={submitReminder} className="flex items-center gap-1.5">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="New reminder…"
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-slate-950/85 border border-cyan-500/30 rounded-[2px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-300"
            />
            <input
              type="number"
              min={1}
              max={1440}
              value={mins}
              onChange={(e) => setMins(e.target.value)}
              aria-label="Minutes from now"
              className="w-12 px-1.5 py-1.5 text-xs font-mono text-center bg-slate-950/85 border border-cyan-500/30 rounded-[2px] text-amber-200 focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Add reminder"
              className="p-1.5 rounded-[2px] border border-cyan-400/50 bg-cyan-500/18 text-cyan-200 hover:bg-cyan-500/30 cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </form>

          <div className="max-h-[160px] overflow-y-auto space-y-1.5">
            {reminders.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">No active reminders.</p>
            ) : (
              reminders.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-2 py-1.5 border-b border-cyan-500/10 last:border-b-0"
                >
                  <button
                    type="button"
                    onClick={() => onToggleReminder(r.id)}
                    className="flex items-start gap-2 min-w-0 text-left cursor-pointer"
                  >
                    {r.done ? (
                      <CheckSquare className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <Square className="w-3.5 h-3.5 text-cyan-400/80 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div
                        className={`text-xs truncate ${
                          r.done ? 'line-through text-slate-500' : 'text-slate-100'
                        }`}
                      >
                        {r.title}
                      </div>
                      <div className="text-[10px] font-mono text-amber-300/85">
                        {r.dueLabel}
                        {r.triggered && !r.done ? ' · DUE' : ''}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteReminder(r.id)}
                    aria-label="Delete reminder"
                    className="text-slate-500 hover:text-rose-400 p-1 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'contacts' && (
        <div className="space-y-3">
          <form onSubmit={submitContact} className="space-y-1.5">
            <input
              type="text"
              value={cName}
              onChange={(e) => setCName(e.target.value)}
              placeholder="Name (e.g. Ali Raza)"
              className="w-full px-2.5 py-1.5 text-xs bg-slate-950/85 border border-cyan-500/30 rounded-[2px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-300"
            />
            <div className="flex items-center gap-1.5">
              <input
                type="email"
                value={cEmail}
                onChange={(e) => setCEmail(e.target.value)}
                placeholder="email@example.com"
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-slate-950/85 border border-cyan-500/30 rounded-[2px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-300"
              />
              <button
                type="submit"
                aria-label="Save contact"
                className="p-1.5 rounded-[2px] border border-cyan-400/50 bg-cyan-500/18 text-cyan-200 hover:bg-cyan-500/30 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>

          <div className="max-h-[145px] overflow-y-auto space-y-1.5">
            {contacts.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">
                Save contacts here to say &ldquo;Tariq ko mail bhejo…&rdquo;
              </p>
            ) : (
              contacts.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-2 py-1.5 border-b border-cyan-500/10 last:border-b-0"
                >
                  <div className="min-w-0">
                    <div className="text-xs text-slate-100 truncate">
                      {c.name}
                      {c.relation ? <span className="text-slate-400"> · {c.relation}</span> : null}
                    </div>
                    <div className="text-[10px] font-mono text-cyan-300/85 truncate">{c.email}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteContact(c.id)}
                    aria-label="Delete contact"
                    className="text-slate-500 hover:text-rose-400 p-1 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'tasks' && (
        <div className="max-h-[200px] overflow-y-auto space-y-1.5">
          {tasks.length === 0 ? (
            <p className="text-xs text-slate-400 py-2">No recent assistant tasks.</p>
          ) : (
            tasks.map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between gap-2 py-1.5 border-b border-cyan-500/10 last:border-b-0 text-xs"
              >
                <span className="text-slate-200 truncate">{t.label}</span>
                <span
                  className={`font-mono text-[10px] uppercase shrink-0 ${
                    t.status === 'running'
                      ? 'text-cyan-300'
                      : t.status === 'done'
                      ? 'text-emerald-400'
                      : t.status === 'cancelled'
                      ? 'text-amber-400'
                      : 'text-rose-400'
                  }`}
                >
                  {t.status}
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'memory' && (
        <div className="max-h-[200px] overflow-y-auto space-y-1.5">
          {memories.length === 0 ? (
            <p className="text-xs text-slate-400 py-2">
              Say &ldquo;Remember that…&rdquo; to store facts in local memory.json.
            </p>
          ) : (
            memories.map((m) => (
              <div
                key={m.id}
                className="flex items-start justify-between gap-2 py-1.5 border-b border-cyan-500/10 last:border-b-0 text-xs"
              >
                <span className="text-slate-200 leading-snug">{m.text}</span>
                <button
                  type="button"
                  onClick={() => onDeleteMemory(m.id)}
                  aria-label="Forget fact"
                  className="text-slate-500 hover:text-rose-400 p-0.5 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </HudPanel>
  );
}
