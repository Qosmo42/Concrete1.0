import { useRef, useState } from 'react';
import { Download, Plus, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import type { ExperienceData } from '../lib/store';
import type { ExpansionData, FortuneCategory } from '../lib/expansions';

type EditorTab =
  | 'basics'
  | 'notes'
  | 'envelopes'
  | 'quiz'
  | 'letters'
  | 'arcade'
  | 'treasure'
  | 'booth'
  | 'fortunes'
  | 'capsule';

interface PersonalizeDrawerProps {
  open: boolean;
  data: ExperienceData;
  expansionData: ExpansionData;
  initialTab?: EditorTab;
  onClose: () => void;
  onChange: (next: ExperienceData) => void;
  onChangeExpansion: (next: ExpansionData) => void;
  onReplayIntro: () => void;
  onResetDefaults: () => void;
}

const FORTUNE_CATS: FortuneCategory[] = [
  'Energy & Vibe',
  'Dance Moves',
  'First Meeting',
  'Her Beauty',
  'Romance Dept.',
  'Friendship',
];

export function PersonalizeDrawer({
  open,
  data,
  expansionData,
  initialTab = 'basics',
  onClose,
  onChange,
  onChangeExpansion,
  onReplayIntro,
  onResetDefaults,
}: PersonalizeDrawerProps) {
  const [tab, setTab] = useState<EditorTab>(initialTab);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const flash = (msg: string) => {
    setStatusMsg(msg);
    window.setTimeout(() => setStatusMsg(null), 2600);
  };

  const handleExport = () => {
    const payload = { data, expansionData };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jeridah-experience-backup.json`;
    a.click();
    URL.revokeObjectURL(url);
    flash('Full backup JSON downloaded');
  };

  const handleImport = (file: File | undefined) => {
    if (!file) return;
    const isPlainObject = (v: unknown): v is Record<string, unknown> =>
      typeof v === 'object' && v !== null && !Array.isArray(v);
    const stripUnsafeKeys = <T extends Record<string, unknown>>(obj: T): Partial<T> => {
      const clean: Record<string, unknown> = {};
      for (const key of Object.keys(obj)) {
        if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
        clean[key] = obj[key];
      }
      return clean as Partial<T>;
    };

    if (file.size > 1024 * 1024) {
      flash('Backup file is too large (max 1 MB)');
      if (importRef.current) importRef.current.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => {
      flash('Could not read backup file');
      if (importRef.current) importRef.current.value = '';
    };
    reader.onload = () => {
      try {
        const parsed: unknown = JSON.parse(String(reader.result));
        if (!isPlainObject(parsed)) {
          flash('Invalid backup format');
          return;
        }
        if (isPlainObject(parsed.data)) {
          onChange({ ...data, ...(stripUnsafeKeys(parsed.data) as Partial<ExperienceData>) });
          if (isPlainObject(parsed.expansionData)) {
            onChangeExpansion({
              ...expansionData,
              ...(stripUnsafeKeys(parsed.expansionData) as Partial<ExpansionData>),
            });
          }
        } else {
          onChange({ ...data, ...(stripUnsafeKeys(parsed) as Partial<ExperienceData>) });
        }
        flash('Personalization restored');
      } catch {
        flash('Could not read backup file');
      } finally {
        if (importRef.current) importRef.current.value = '';
      }
    };
    reader.readAsText(file);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Personalize the birthday experience"
      className="fixed inset-0 z-50 flex justify-end bg-plum-velvet/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-alabaster text-plum-ink h-full flex flex-col border-l border-parchment shadow-2xl card-reveal"
      >
        {/* Header */}
        <div className="px-6 py-5 border-b border-parchment flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="font-serif text-2xl font-normal text-plum-ink leading-tight">
              Personalize Studio
            </h2>
            <p className="text-xs text-plum-muted mt-0.5">
              Changes save automatically in this browser.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close personalization studio"
            className="w-9 h-9 inline-flex items-center justify-center text-plum-muted hover:text-plum-ink transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Tabs */}
        <div className="px-6 py-3 border-b border-parchment bg-linen/50 flex items-center gap-1.5 overflow-x-auto shrink-0">
          {(
            [
              { id: 'basics', label: 'Basics' },
              { id: 'notes', label: 'Notes' },
              { id: 'envelopes', label: 'Envelopes' },
              { id: 'quiz', label: 'Laugh Quiz' },
              { id: 'letters', label: 'Vault & Letter' },
              { id: 'arcade', label: 'Arcade 10Q' },
              { id: 'treasure', label: 'Treasure' },
              { id: 'booth', label: 'Magazine' },
              { id: 'fortunes', label: 'Fortunes' },
              { id: 'capsule', label: 'Time Capsule' },
            ] as { id: EditorTab; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 ${
                tab === t.id
                  ? 'bg-plum-ink text-alabaster'
                  : 'text-plum-muted hover:text-plum-ink hover:bg-alabaster'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Content body */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
          {statusMsg && (
            <div className="text-xs font-mono text-gold-champagne bg-gold-soft px-3 py-2 rounded-sm">
              {statusMsg}
            </div>
          )}

          {tab === 'basics' && (
            <div className="space-y-5">
              <label className="block space-y-1.5">
                <span className="text-xs font-mono text-plum-muted">Recipient Name</span>
                <input
                  type="text"
                  value={data.recipientName}
                  onChange={(e) => onChange({ ...data, recipientName: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-white border border-parchment rounded-sm text-plum-ink"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-mono text-plum-muted">Your Name (Sender)</span>
                <input
                  type="text"
                  value={data.senderName}
                  onChange={(e) => onChange({ ...data, senderName: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-white border border-parchment rounded-sm text-plum-ink"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-mono text-plum-muted">Edition Subtitle</span>
                <input
                  type="text"
                  value={data.editionLabel}
                  onChange={(e) => onChange({ ...data, editionLabel: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-white border border-parchment rounded-sm text-plum-ink"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-mono text-plum-muted">Compliments (one per line)</span>
                <textarea
                  rows={6}
                  value={data.compliments.join('\n')}
                  onChange={(e) =>
                    onChange({
                      ...data,
                      compliments: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean),
                    })
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-parchment rounded-sm text-plum-ink"
                />
              </label>
              <div className="pt-4 border-t border-parchment">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onReplayIntro();
                  }}
                  className="px-4 py-2 text-xs font-medium bg-linen text-plum-ink border border-parchment rounded-sm hover:border-plum-ink transition-colors"
                >
                  Replay grand entrance
                </button>
              </div>
            </div>
          )}

          {tab === 'notes' && (
            <div className="space-y-6">
              {data.appreciationItems.map((item, idx) => (
                <div key={item.id} className="pb-5 border-b border-parchment space-y-2.5">
                  <span className="text-[11px] font-mono text-plum-muted">
                    Appreciation Note {String(idx + 1).padStart(2, '0')}
                  </span>
                  <input
                    type="text"
                    value={item.title}
                    onChange={(e) => {
                      const next = [...data.appreciationItems];
                      next[idx] = { ...item, title: e.target.value };
                      onChange({ ...data, appreciationItems: next });
                    }}
                    className="w-full px-3 py-1.5 text-sm font-serif bg-white border border-parchment rounded-sm"
                  />
                  <textarea
                    rows={3}
                    value={item.note}
                    onChange={(e) => {
                      const next = [...data.appreciationItems];
                      next[idx] = { ...item, note: e.target.value };
                      onChange({ ...data, appreciationItems: next });
                    }}
                    className="w-full px-3 py-2 text-sm bg-white border border-parchment rounded-sm"
                  />
                </div>
              ))}
            </div>
          )}

          {tab === 'envelopes' && (
            <div className="space-y-6">
              {data.secretEnvelopes.map((env, idx) => (
                <div key={env.id} className="pb-5 border-b border-parchment space-y-2.5">
                  <span className="text-[11px] font-mono text-plum-muted">
                    Envelope {String(idx + 1).padStart(2, '0')}
                  </span>
                  <input
                    type="text"
                    value={env.label}
                    onChange={(e) => {
                      const next = [...data.secretEnvelopes];
                      next[idx] = { ...env, label: e.target.value };
                      onChange({ ...data, secretEnvelopes: next });
                    }}
                    className="w-full px-3 py-1.5 text-sm font-serif bg-white border border-parchment rounded-sm"
                  />
                  <textarea
                    rows={3}
                    value={env.message}
                    onChange={(e) => {
                      const next = [...data.secretEnvelopes];
                      next[idx] = { ...env, message: e.target.value };
                      onChange({ ...data, secretEnvelopes: next });
                    }}
                    className="w-full px-3 py-2 text-sm bg-white border border-parchment rounded-sm"
                  />
                </div>
              ))}
            </div>
          )}

          {tab === 'quiz' && (
            <div className="space-y-6">
              {data.quizQuestions.map((q, qIdx) => (
                <div key={q.id} className="pb-6 border-b border-parchment space-y-3">
                  <span className="text-[11px] font-mono text-plum-muted">Question {qIdx + 1}</span>
                  <input
                    type="text"
                    value={q.question}
                    onChange={(e) => {
                      const next = [...data.quizQuestions];
                      next[qIdx] = { ...q, question: e.target.value };
                      onChange({ ...data, quizQuestions: next });
                    }}
                    className="w-full px-3 py-2 text-sm font-medium bg-white border border-parchment rounded-sm"
                  />
                  <div className="space-y-2">
                    {q.options.map((opt, optIdx) => (
                      <div key={optIdx} className="flex items-center gap-2">
                        <input
                          type="radio"
                          name={`correct-${q.id}`}
                          checked={q.correctIndex === optIdx}
                          onChange={() => {
                            const next = [...data.quizQuestions];
                            next[qIdx] = { ...q, correctIndex: optIdx };
                            onChange({ ...data, quizQuestions: next });
                          }}
                          className="accent-rose-electric"
                        />
                        <input
                          type="text"
                          value={opt}
                          onChange={(e) => {
                            const nextOpts = [...q.options];
                            nextOpts[optIdx] = e.target.value;
                            const next = [...data.quizQuestions];
                            next[qIdx] = { ...q, options: nextOpts };
                            onChange({ ...data, quizQuestions: next });
                          }}
                          className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-parchment rounded-sm"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'letters' && (
            <div className="space-y-5">
              <label className="block space-y-1.5">
                <span className="text-xs font-mono text-plum-muted">Vault Letter Message</span>
                <textarea
                  rows={4}
                  value={data.vaultLetterBody}
                  onChange={(e) => onChange({ ...data, vaultLetterBody: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-white border border-parchment rounded-sm"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-mono text-plum-muted">Birthday Blessing</span>
                <textarea
                  rows={3}
                  value={data.vaultBlessing}
                  onChange={(e) => onChange({ ...data, vaultBlessing: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-white border border-parchment rounded-sm"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-mono text-plum-muted">Hidden Secret Message</span>
                <textarea
                  rows={3}
                  value={data.vaultHiddenMessage}
                  onChange={(e) => onChange({ ...data, vaultHiddenMessage: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-white border border-parchment rounded-sm"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-mono text-plum-muted">Final Chapter Letter</span>
                <textarea
                  rows={8}
                  value={data.finaleLetter}
                  onChange={(e) => onChange({ ...data, finaleLetter: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-white border border-parchment rounded-sm leading-relaxed"
                />
              </label>
            </div>
          )}

          {/* NEW: Friendship Arcade 10 Questions */}
          {tab === 'arcade' && (
            <div className="space-y-6">
              <label className="block space-y-1.5">
                <span className="text-xs font-mono text-plum-muted">Arcade Final Victory Message</span>
                <textarea
                  rows={3}
                  value={expansionData.arcadeFinalMessage}
                  onChange={(e) =>
                    onChangeExpansion({ ...expansionData, arcadeFinalMessage: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-parchment rounded-sm"
                />
              </label>
              {expansionData.arcadeQuestions.map((q, qIdx) => (
                <div key={q.id} className="pb-5 border-b border-parchment space-y-2.5">
                  <span className="text-[11px] font-mono text-plum-muted">
                    Arcade Question {qIdx + 1}
                  </span>
                  <input
                    type="text"
                    value={q.question}
                    onChange={(e) => {
                      const next = [...expansionData.arcadeQuestions];
                      next[qIdx] = { ...q, question: e.target.value };
                      onChangeExpansion({ ...expansionData, arcadeQuestions: next });
                    }}
                    className="w-full px-3 py-2 text-sm font-medium bg-white border border-parchment rounded-sm"
                  />
                  {q.options.map((opt, optIdx) => (
                    <div key={optIdx} className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={opt.label}
                        placeholder="Option label"
                        onChange={(e) => {
                          const nextOpts = [...q.options];
                          nextOpts[optIdx] = { ...opt, label: e.target.value };
                          const next = [...expansionData.arcadeQuestions];
                          next[qIdx] = { ...q, options: nextOpts };
                          onChangeExpansion({ ...expansionData, arcadeQuestions: next });
                        }}
                        className="px-2.5 py-1.5 text-xs bg-white border border-parchment rounded-sm"
                      />
                      <input
                        type="text"
                        value={opt.reaction}
                        placeholder="Reaction message"
                        onChange={(e) => {
                          const nextOpts = [...q.options];
                          nextOpts[optIdx] = { ...opt, reaction: e.target.value };
                          const next = [...expansionData.arcadeQuestions];
                          next[qIdx] = { ...q, options: nextOpts };
                          onChangeExpansion({ ...expansionData, arcadeQuestions: next });
                        }}
                        className="px-2.5 py-1.5 text-xs bg-white border border-parchment rounded-sm"
                      />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}

          {/* NEW: Mystery Treasure Hunt */}
          {tab === 'treasure' && (
            <div className="space-y-6">
              <label className="block space-y-1.5">
                <span className="text-xs font-mono text-plum-muted">Final Treasure Chest Message</span>
                <textarea
                  rows={4}
                  value={expansionData.treasureFinalLetter}
                  onChange={(e) =>
                    onChangeExpansion({ ...expansionData, treasureFinalLetter: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-parchment rounded-sm"
                />
              </label>
              {expansionData.treasureClues.map((clue, idx) => (
                <div key={clue.id} className="pb-5 border-b border-parchment space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono text-plum-muted">
                      Clue {idx + 1} · Located in {clue.sectionLabel}
                    </span>
                    <input
                      type="text"
                      maxLength={2}
                      value={clue.secretPiece}
                      aria-label="Secret letter"
                      onChange={(e) => {
                        const next = [...expansionData.treasureClues];
                        next[idx] = { ...clue, secretPiece: e.target.value.toUpperCase() };
                        onChangeExpansion({ ...expansionData, treasureClues: next });
                      }}
                      className="w-12 text-center font-mono text-xs px-2 py-1 bg-white border border-parchment rounded-sm"
                    />
                  </div>
                  <input
                    type="text"
                    value={clue.title}
                    onChange={(e) => {
                      const next = [...expansionData.treasureClues];
                      next[idx] = { ...clue, title: e.target.value };
                      onChangeExpansion({ ...expansionData, treasureClues: next });
                    }}
                    className="w-full px-3 py-1.5 text-sm font-serif bg-white border border-parchment rounded-sm"
                  />
                  <textarea
                    rows={2}
                    value={clue.hint}
                    onChange={(e) => {
                      const next = [...expansionData.treasureClues];
                      next[idx] = { ...clue, hint: e.target.value };
                      onChangeExpansion({ ...expansionData, treasureClues: next });
                    }}
                    className="w-full px-3 py-1.5 text-xs bg-white border border-parchment rounded-sm"
                  />
                </div>
              ))}
            </div>
          )}

          {/* NEW: Photo Booth Magazine Cover */}
          {tab === 'booth' && (
            <div className="space-y-5">
              <label className="block space-y-1.5">
                <span className="text-xs font-mono text-plum-muted">Magazine Masthead</span>
                <input
                  type="text"
                  value={expansionData.magazineTitle}
                  onChange={(e) =>
                    onChangeExpansion({ ...expansionData, magazineTitle: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-parchment rounded-sm"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-mono text-plum-muted">Cover Headline</span>
                <input
                  type="text"
                  value={expansionData.magazineHeadline}
                  onChange={(e) =>
                    onChangeExpansion({ ...expansionData, magazineHeadline: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm font-serif bg-white border border-parchment rounded-sm"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-mono text-plum-muted">Issue Line</span>
                <input
                  type="text"
                  value={expansionData.magazineIssue}
                  onChange={(e) =>
                    onChangeExpansion({ ...expansionData, magazineIssue: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-parchment rounded-sm"
                />
              </label>
            </div>
          )}

          {/* NEW: Fortune Cookie Messages */}
          {tab === 'fortunes' && (
            <div className="space-y-4">
              {expansionData.fortuneMessages.map((f, idx) => (
                <div key={f.id} className="pb-4 border-b border-parchment space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <select
                      value={f.category}
                      onChange={(e) => {
                        const next = [...expansionData.fortuneMessages];
                        next[idx] = { ...f, category: e.target.value as FortuneCategory };
                        onChangeExpansion({ ...expansionData, fortuneMessages: next });
                      }}
                      className="text-xs font-mono bg-white border border-parchment px-2 py-1 rounded-sm"
                    >
                      {FORTUNE_CATS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      aria-label="Remove fortune"
                      onClick={() =>
                        onChangeExpansion({
                          ...expansionData,
                          fortuneMessages: expansionData.fortuneMessages.filter((_, i) => i !== idx),
                        })
                      }
                      className="p-1 text-plum-muted hover:text-rose-electric"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={f.text}
                    onChange={(e) => {
                      const next = [...expansionData.fortuneMessages];
                      next[idx] = { ...f, text: e.target.value };
                      onChangeExpansion({ ...expansionData, fortuneMessages: next });
                    }}
                    className="w-full px-3 py-1.5 text-sm bg-white border border-parchment rounded-sm"
                  />
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  onChangeExpansion({
                    ...expansionData,
                    fortuneMessages: [
                      ...expansionData.fortuneMessages,
                      {
                        id: `f-${Date.now()}`,
                        category: 'Energy & Vibe',
                        text: 'Add a playful, encouraging fortune message here!',
                      },
                    ],
                  })
                }
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-plum-ink text-alabaster rounded-sm hover:bg-rose-electric"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add fortune message</span>
              </button>
            </div>
          )}

          {/* NEW: Time Capsule */}
          {tab === 'capsule' && (
            <div className="space-y-5">
              <label className="block space-y-1.5">
                <span className="text-xs font-mono text-plum-muted">Future Letter Unlock Date</span>
                <input
                  type="date"
                  value={expansionData.capsuleUnlockDate}
                  onChange={(e) =>
                    onChangeExpansion({ ...expansionData, capsuleUnlockDate: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-parchment rounded-sm"
                />
                <span className="text-[11px] text-plum-muted block">
                  Uses the recipient&apos;s device clock (client-side countdown, not cryptographically encrypted).
                </span>
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-mono text-plum-muted">A. Message for Today</span>
                <textarea
                  rows={3}
                  value={expansionData.capsuleTodayMessage}
                  onChange={(e) =>
                    onChangeExpansion({ ...expansionData, capsuleTodayMessage: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-parchment rounded-sm"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-mono text-plum-muted">C. Wishes (one per line)</span>
                <textarea
                  rows={4}
                  value={expansionData.capsuleWishes.join('\n')}
                  onChange={(e) =>
                    onChangeExpansion({
                      ...expansionData,
                      capsuleWishes: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean),
                    })
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-parchment rounded-sm"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-mono text-plum-muted">D. Promises of More Memories</span>
                <textarea
                  rows={3}
                  value={expansionData.capsulePromises}
                  onChange={(e) =>
                    onChangeExpansion({ ...expansionData, capsulePromises: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-parchment rounded-sm"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-mono text-plum-muted">E. Letter to the Future</span>
                <textarea
                  rows={6}
                  value={expansionData.capsuleFutureLetter}
                  onChange={(e) =>
                    onChangeExpansion({ ...expansionData, capsuleFutureLetter: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-parchment rounded-sm leading-relaxed"
                />
              </label>
            </div>
          )}
        </div>

        {/* Footer backup & reset bar */}
        <div className="px-6 py-4 border-t border-parchment bg-linen/70 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-alabaster border border-parchment rounded-sm hover:border-plum-ink transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export JSON</span>
            </button>
            <input
              ref={importRef}
              type="file"
              accept="application/json"
              className="sr-only"
              onChange={(e) => handleImport(e.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => importRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-alabaster border border-parchment rounded-sm hover:border-plum-ink transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import JSON</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              onResetDefaults();
              flash('Reset to default text');
            }}
            className="inline-flex items-center gap-1.5 text-xs text-plum-muted hover:text-rose-electric transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset text</span>
          </button>
        </div>
      </div>
    </div>
  );
}
