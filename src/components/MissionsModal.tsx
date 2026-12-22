import React, { useState } from 'react';
import { Check, Lock, MapPin, Play, X } from 'lucide-react';
import { DISTRICTS } from '../data/districts';
import { getUnlockedSideQuests, QUESTS } from '../data/missions';
import { NPCS } from '../data/npcs';
import { ActiveQuestState, PlayerProgression, QuestDefinition } from '../types/game';

interface MissionsModalProps {
  progression: PlayerProgression;
  activeQuest: ActiveQuestState | null;
  onStartQuest: (quest: QuestDefinition) => void;
  onClose: () => void;
}

export const MissionsModal: React.FC<MissionsModalProps> = ({
  progression,
  activeQuest,
  onStartQuest,
  onClose,
}) => {
  const [tab, setTab] = useState<'main' | 'secondary'>('main');

  const mainChapters = QUESTS.filter((q) => q.category === 'main').sort(
    (a, b) => (a.chapterNumber ?? 0) - (b.chapterNumber ?? 0),
  );
  const unlockedSides = getUnlockedSideQuests(progression);

  const npcName = (id: string) => NPCS.find((n) => n.id === id)?.name ?? 'Contact';

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-2 sm:p-4">
      <div className="flex h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-white/15 bg-[#0b111e] shadow-2xl sm:h-[85dvh]">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h2 className="truncate font-display text-lg font-bold text-white sm:text-xl">
              New Meridian Story Journal
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-400 sm:text-xs">
              Campaign Progress:{' '}
              <span className="font-mono-num font-bold text-amber-400">
                {progression.completedMainChapters} / 6 Chapters
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Category Tabs */}
        <div className="flex gap-2 border-b border-white/10 bg-[#080d17] px-6 py-3">
          <button
            type="button"
            onClick={() => setTab('main')}
            className={`rounded-md px-4 py-1.5 text-xs font-bold transition-colors ${
              tab === 'main'
                ? 'bg-amber-400 text-slate-950'
                : 'bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            Main Story Campaign ({progression.completedMainChapters}/6)
          </button>
          <button
            type="button"
            onClick={() => setTab('secondary')}
            className={`rounded-md px-4 py-1.5 text-xs font-bold transition-colors ${
              tab === 'secondary'
                ? 'bg-cyan-400 text-slate-950'
                : 'bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            Secondary Side Stories ({unlockedSides.length} Unlocked)
          </button>
        </div>

        {/* Quest List */}
        <div className="flex-1 space-y-3 overflow-y-auto p-6">
          {tab === 'main'
            ? mainChapters.map((q) => {
                const ch = q.chapterNumber ?? 1;
                const isDone = progression.completedMainChapters >= ch;
                const isAvailable = progression.completedMainChapters + 1 === ch;
                const isLocked = ch > progression.completedMainChapters + 1;
                const isActive = activeQuest?.questId === q.id && !activeQuest.completed;
                const dist = DISTRICTS[q.district];

                if (isLocked) {
                  return (
                    <div
                      key={q.id}
                      className="flex items-center justify-between rounded-lg border border-white/5 bg-[#090e1a] px-4 py-3.5 opacity-60"
                    >
                      <div className="flex items-center gap-3">
                        <Lock className="h-4 w-4 text-slate-500" />
                        <div>
                          <div className="font-display text-sm font-bold text-slate-400">
                            Chapter {ch} · Classified Lead
                          </div>
                          <div className="text-xs text-slate-500">
                            Complete Chapter {ch - 1} to uncover the next Vektor Syndicate trail.
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={q.id}
                    className={`rounded-lg border p-4 transition-colors ${
                      isActive
                        ? 'border-amber-400 bg-amber-950/25'
                        : isDone
                          ? 'border-emerald-500/30 bg-emerald-950/15'
                          : 'border-amber-400/45 bg-[#101829]'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-bold uppercase tracking-wider text-amber-400">
                            {isDone ? 'Completed' : isActive ? 'Active Chapter' : 'Next Story Chapter'}
                          </span>
                          <span className="text-slate-500">·</span>
                          <span style={{ color: dist.accentHex }} className="font-semibold">
                            {dist.name}
                          </span>
                          <span className="text-slate-500">·</span>
                          <span className="text-slate-400">Contact: {npcName(q.giverNpcId)}</span>
                        </div>
                        <h3 className="mt-1 font-display text-base font-bold text-white">
                          {q.title}
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-slate-300">{q.summary}</p>
                      </div>

                      <div className="flex flex-col items-end gap-2">
                        <div className="flex gap-2.5 font-mono-num text-xs font-bold">
                          <span className="text-amber-300">+${q.rewardMoney}</span>
                          <span className="text-sky-300">+{q.rewardXp} XP</span>
                          {q.rewardSkillPoints > 0 && <span className="text-emerald-300">+{q.rewardSkillPoints} SP</span>}
                          <span className={progression.level < q.recommendedLevel ? "font-bold text-rose-400" : "text-slate-300"}>Rec. Lv {q.recommendedLevel}</span>
                        </div>

                        {isDone ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-400">
                            <Check className="h-3.5 w-3.5" /> Chapter Cleared
                          </span>
                        ) : isActive ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300">
                            <MapPin className="h-3.5 w-3.5" /> Tracking ({activeQuest.stepIndex + 1}/{activeQuest.totalSteps})
                          </span>
                        ) : isAvailable ? (
                          <button
                            type="button"
                            onClick={() => onStartQuest(q)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-4 py-1.5 font-display text-xs font-bold text-slate-950 hover:bg-amber-300 transition-colors"
                          >
                            <Play className="h-3.5 w-3.5 fill-current" />
                            <span>Start Chapter</span>
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                );
              })
            : unlockedSides.length === 0 ? (
                <div className="rounded-lg border border-white/10 bg-[#101829] p-6 text-center">
                  <p className="text-sm font-semibold text-slate-200">
                    Complete Chapter 1 (Neighborhood Watch) to unlock district Side Stories!
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Talk to Marcus Bell at Bell’s Corner Market in Old Brick Quarter to begin.
                  </p>
                </div>
              ) : (
                unlockedSides.map((q) => {
                  const isActive = activeQuest?.questId === q.id && !activeQuest.completed;
                  const completedBefore = progression.completedQuestIds.includes(q.id);
                  const dist = DISTRICTS[q.district];
                  return (
                    <div
                      key={q.id}
                      className={`rounded-lg border p-4 ${
                        isActive
                          ? 'border-cyan-400 bg-cyan-950/25'
                          : 'border-white/10 bg-[#101829]'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 text-xs">
                            <span style={{ color: dist.accentHex }} className="font-semibold">
                              {dist.name}
                            </span>
                            <span className="text-slate-500">·</span>
                            <span className="text-slate-400">{npcName(q.giverNpcId)}</span>
                            {completedBefore && (
                              <>
                                <span className="text-slate-500">·</span>
                                <span className="text-emerald-400 font-semibold">Cleared (Repeatable)</span>
                              </>
                            )}
                          </div>
                          <h3 className="mt-1 font-display text-base font-bold text-white">
                            {q.title}
                          </h3>
                          <p className="mt-1 text-xs text-slate-300">{q.summary}</p>
                        </div>

                        <div className="flex flex-col items-end gap-2">
                          <div className="flex gap-2.5 font-mono-num text-xs font-bold">
                            <span className="text-amber-300">+${q.rewardMoney}</span>
                            <span className="text-sky-300">+{q.rewardXp} XP</span>
                            {q.rewardSkillPoints > 0 && <span className="text-emerald-300">+{q.rewardSkillPoints} SP</span>}
                          <span className={progression.level < q.recommendedLevel ? "font-bold text-rose-400" : "text-slate-300"}>Rec. Lv {q.recommendedLevel}</span>
                          </div>
                          {isActive ? (
                            <span className="text-xs font-bold text-cyan-300">Active Contract</span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onStartQuest(q)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400 px-4 py-1.5 font-display text-xs font-bold text-slate-950 hover:bg-cyan-300 transition-colors"
                            >
                              <Play className="h-3.5 w-3.5 fill-current" />
                              <span>{completedBefore ? 'Replay Contract' : 'Deploy'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
        </div>
      </div>
    </div>
  );
};
