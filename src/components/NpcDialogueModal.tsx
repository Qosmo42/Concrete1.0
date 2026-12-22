import { compileKit } from '../game/powerSystem';
import React, { useEffect, useState } from 'react';
import { AlertTriangle, ChevronRight, MessageSquare, Play, Sparkles, X } from 'lucide-react';
import { DISTRICTS } from '../data/districts';
import { getContextualQuestForNpc } from '../data/missions';
import {
  ActiveQuestState,
  NpcDefinition,
  PlayerProgression,
  QuestDefinition,
  QuestDialogueChoice,
} from '../types/game';

interface NpcDialogueModalProps {
  npc: NpcDefinition;
  progression: PlayerProgression;
  activeQuest: ActiveQuestState | null;
  justCompletedTalkStep: boolean;
  /** scripted lines for this conversation (quest talk objectives) */
  customLines?: string[] | null;
  onAcceptQuest: (quest: QuestDefinition) => void;
  /** a reply was picked: apply its trust / fear */
  onChoice?: (choice: QuestDialogueChoice) => void;
  onOpenSkills: () => void;
  onClose: () => void;
}

export const NpcDialogueModal: React.FC<NpcDialogueModalProps> = ({
  npc,
  progression,
  activeQuest,
  justCompletedTalkStep,
  customLines,
  onAcceptQuest,
  onChoice,
  onOpenSkills,
  onClose,
}) => {
  const contextualQuest = getContextualQuestForNpc(
    npc.id,
    progression,
    activeQuest?.questId ?? null,
  );

  const lines: string[] = customLines?.length
    ? customLines
    : contextualQuest
    ? contextualQuest.npcDialogue
    : justCompletedTalkStep
      ? [
          'Good to see you made it here in one piece. Let me review that intel right away—talk to me again whenever you’re ready for our next chapter.',
        ]
      : [npc.idleLines[progression.completedMainChapters % npc.idleLines.length]];

  const [beatIdx, setBeatIdx] = useState(0);
  const [selectedChoiceIdx, setSelectedChoiceIdx] = useState<number | null>(null);

  useEffect(() => {
    setBeatIdx(0);
    setSelectedChoiceIdx(null);
  }, [npc.id, contextualQuest?.id]);

  const isLastBeat = beatIdx >= lines.length - 1;
  const heroChoices = contextualQuest?.heroChoices ?? null;
  const awaitingChoice = Boolean(contextualQuest && isLastBeat && heroChoices && selectedChoiceIdx === null);
  const chosenReply =
    heroChoices && selectedChoiceIdx !== null ? heroChoices[selectedChoiceIdx] : null;
  const showOfferCard = Boolean(contextualQuest && isLastBeat && (!heroChoices || selectedChoiceIdx !== null));

  const hasAntiAirPower = Object.values(compileKit(progression).actives).some((a) => a.kind === 'bolt' || a.kind === 'command') || compileKit(progression).passives.canFly;
  const showAntiAirWarning = Boolean(
    showOfferCard && contextualQuest?.requiresAntiAirTip && !hasAntiAirPower,
  );

  const district = DISTRICTS[npc.district];

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/65 p-2.5 sm:p-4 md:items-center">
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-white/15 bg-[#0b111e] shadow-2xl">
        {/* NPC Identity Header */}
        <div className="flex items-center justify-between border-b border-white/10 bg-[#080d17] px-5 py-3.5 sm:px-6 sm:py-4 [@media(max-height:480px)]:py-2">
          <div className="flex items-center gap-3.5">
            <div
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/20 font-display text-lg font-extrabold text-white"
              style={{ backgroundColor: npc.primaryColor }}
            >
              {npc.name.charAt(0)}
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-white sm:text-lg">{npc.name}</h2>
              <div className="text-xs text-slate-400">
                {npc.role} · <span style={{ color: district.accentHex }}>{district.name}</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sequential Dialogue Beat + Interactive RPG Hero Choices */}
        <div className="overflow-y-auto p-5 sm:p-6 [@media(max-height:480px)]:py-3">
          {chosenReply ? (
            <div className="space-y-3">
              <div className="rounded-lg border border-cyan-400/30 bg-cyan-950/25 px-3.5 py-2.5 text-xs text-cyan-100">
                <span className="font-bold text-cyan-300">{progression.heroProfile.name}: </span>
                {chosenReply.label}
              </div>
              <p className="min-h-[60px] text-sm leading-relaxed text-slate-100 sm:text-base">
                “{chosenReply.npcReply}”
              </p>
            </div>
          ) : (
            <p className={`${awaitingChoice ? '' : 'min-h-[72px]'} text-sm leading-relaxed text-slate-100 sm:text-base`}>
              “{lines[beatIdx]}”
            </p>
          )}

          {/* Beat progress indicator */}
          {lines.length > 1 && !chosenReply && !awaitingChoice && (
            <div className="mt-4 flex items-center gap-1.5">
              {lines.map((_, idx) => (
                <span
                  key={idx}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === beatIdx
                      ? 'w-7 bg-cyan-400'
                      : idx < beatIdx
                        ? 'w-3 bg-cyan-400/50'
                        : 'w-3 bg-slate-700'
                  }`}
                />
              ))}
              <span className="ml-2 font-mono-num text-[11px] text-slate-500">
                {beatIdx + 1} / {lines.length}
              </span>
            </div>
          )}

          {/* Interactive RPG Role-Play Hero Responses */}
          {awaitingChoice && heroChoices && (
            <div className="mt-3 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                <MessageSquare className="h-3.5 w-3.5" />
                <span>Choose Your Response ({progression.heroProfile.name})</span>
              </div>
              {heroChoices.map((choice, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setSelectedChoiceIdx(idx);
                    onChoice?.(choice);
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-lg border border-white/15 bg-[#111a2d] px-4 py-2.5 text-left transition-colors hover:border-cyan-400/60 hover:bg-[#17233b]"
                >
                  <span className="text-xs font-medium leading-snug text-slate-100 sm:text-sm">
                    {choice.label}
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <span className="rounded bg-cyan-400/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-cyan-300">
                      {choice.tone}
                    </span>
                    {choice.trust ? <span className="text-[10px] font-bold text-emerald-300">+Trust</span> : null}
                    {choice.fear ? <span className="text-[10px] font-bold text-rose-300">+Fear</span> : null}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Chapter 3 Anti-Air Drone Tactical Advisory */}
          {showAntiAirWarning && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-orange-400/45 bg-orange-950/30 px-4 py-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-orange-400" />
                <div className="text-xs leading-snug text-orange-100">
                  <span className="font-bold text-orange-300">Aerial Drones Ahead: </span>
                  Grounded punches can’t reach hovering drones. Unlock{' '}
                  <span className="font-bold text-white">Solar Flare [E]</span> or{' '}
                  <span className="font-bold text-white">Skybound Flight [F]</span> first!
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenSkills}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-cyan-400 px-3 py-1.5 font-display text-[11px] font-bold text-slate-950 hover:bg-cyan-300"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>
                  Open Skills{progression.skillPoints > 0 ? ` (${progression.skillPoints} SP)` : ''}
                </span>
              </button>
            </div>
          )}

          {/* Contextual Mission Offer Card */}
          {contextualQuest && showOfferCard && (
            <div
              className={`mt-4 rounded-lg border p-4 ${
                contextualQuest.category === 'main'
                  ? 'border-amber-400/45 bg-amber-950/20'
                  : 'border-cyan-400/40 bg-cyan-950/20'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div
                    className={`text-[11px] font-bold uppercase tracking-wider ${
                      contextualQuest.category === 'main' ? 'text-amber-400' : 'text-cyan-400'
                    }`}
                  >
                    {contextualQuest.category === 'main'
                      ? `Main Story · ${contextualQuest.steps.length} Objectives`
                      : 'Secondary Story Contract'}
                  </div>
                  <h3 className="mt-0.5 font-display text-base font-bold text-white sm:text-lg">
                    {contextualQuest.title}
                  </h3>
                </div>
                <div className="flex items-center gap-3 font-mono-num text-xs font-bold">
                  <span className="text-amber-300">+${contextualQuest.rewardMoney}</span>
                  <span className="text-sky-300">+{contextualQuest.rewardXp} XP</span>
                  {contextualQuest.rewardSkillPoints > 0 && <span className="text-emerald-300">+{contextualQuest.rewardSkillPoints} SP</span>}
                          <span className={progression.level < contextualQuest.recommendedLevel ? "font-bold text-rose-400" : "text-slate-300"}>Rec. Lv {contextualQuest.recommendedLevel}</span>
                </div>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                {contextualQuest.summary}
              </p>
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="flex items-center justify-between border-t border-white/10 bg-[#080d17] px-5 py-3.5 sm:px-6 sm:py-4 [@media(max-height:480px)]:py-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
          >
            {contextualQuest ? 'Maybe Later' : 'Back to New Meridian'}
          </button>

          {!isLastBeat ? (
            <button
              type="button"
              onClick={() => setBeatIdx((prev) => Math.min(lines.length - 1, prev + 1))}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400 px-5 py-2 font-display text-xs font-bold text-slate-950 hover:bg-cyan-300 transition-colors"
            >
              <span>Continue</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          ) : showOfferCard && contextualQuest ? (
            <button
              type="button"
              onClick={() => onAcceptQuest(contextualQuest)}
              className={`inline-flex items-center gap-2 rounded-lg px-5 py-2.5 font-display text-xs font-bold text-slate-950 transition-colors ${
                contextualQuest.category === 'main'
                  ? 'bg-amber-400 hover:bg-amber-300'
                  : 'bg-cyan-400 hover:bg-cyan-300'
              }`}
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>
                {contextualQuest.category === 'main' ? 'Begin Story Chapter' : 'Accept Contract'}
              </span>
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
};
