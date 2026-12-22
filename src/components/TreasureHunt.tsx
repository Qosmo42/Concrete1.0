import { useState } from 'react';
import { ArrowLeft, ArrowUpRight, Check, KeyRound, Lock, RotateCcw, Sparkles } from 'lucide-react';
import { EDITORIAL_ASSETS } from '../lib/assets';
import type { ClueSectionId, TreasureClue } from '../lib/expansions';
import { audioEngine } from '../lib/audio';

interface TreasureHuntProps {
  recipientName: string;
  clues: TreasureClue[];
  finalLetter: string;
  huntStarted: boolean;
  discoveredClues: string[];
  chestOpened: boolean;
  onStartHunt: () => void;
  onSolveClue: (clue: TreasureClue) => void;
  onJumpToSection: (sectionId: ClueSectionId) => void;
  onOpenChest: () => void;
  onReplayHunt: () => void;
  onTriggerConfetti: (intensity: 'grand') => void;
  onBackToHub: () => void;
  onOpenPersonalize: () => void;
}

export function TreasureHunt({
  recipientName,
  clues,
  finalLetter,
  huntStarted,
  discoveredClues,
  chestOpened,
  onStartHunt,
  onSolveClue,
  onJumpToSection,
  onOpenChest,
  onReplayHunt,
  onTriggerConfetti,
  onBackToHub,
  onOpenPersonalize,
}: TreasureHuntProps) {
  const [wrongMsgById, setWrongMsgById] = useState<Record<string, string>>({});

  const discoveredCount = clues.filter((c) => discoveredClues.includes(c.id)).length;
  const allFound = discoveredCount === clues.length;

  // Determine the next unlocked sequential stage index
  const firstUnsolvedIdx = clues.findIndex((c) => !discoveredClues.includes(c.id));

  const handleRiddleAnswer = (clue: TreasureClue, optIdx: number) => {
    if (optIdx === clue.correctOptionIndex) {
      setWrongMsgById((prev) => {
        const next = { ...prev };
        delete next[clue.id];
        return next;
      });
      audioEngine.playSfx('correct');
      onSolveClue(clue);
    } else {
      audioEngine.playSfx('gentle');
      setWrongMsgById((prev) => ({
        ...prev,
        [clue.id]: 'Nice try, detective — obviously not that one! Check the evidence again.',
      }));
    }
  };

  const handleUnlockChest = () => {
    if (!allFound) return;
    onOpenChest();
    onTriggerConfetti('grand');
    audioEngine.playSfx('fanfare');
  };

  return (
    <section
      id="treasure-hunt"
      aria-label="Operation Jeridah mystery investigation"
      className="relative bg-[#160b21] text-alabaster py-20 sm:py-28 border-b border-gold-champagne/25 overflow-hidden"
    >
      {/* Floating golden light motes */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {[
          { left: '8%', top: '18%', delay: '0s' },
          { left: '24%', top: '72%', delay: '1.2s' },
          { left: '52%', top: '14%', delay: '2.1s' },
          { left: '78%', top: '64%', delay: '0.8s' },
          { left: '90%', top: '28%', delay: '1.7s' },
        ].map((m, i) => (
          <span
            key={i}
            className="gold-mote absolute w-2 h-2 rounded-full bg-gold-soft/75 blur-[1px]"
            style={{ left: m.left, top: m.top, animationDelay: m.delay }}
          />
        ))}
      </div>

      <div className="relative z-10 max-w-6xl mx-auto px-5 sm:px-8">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 mb-10 text-xs font-mono">
          <button
            type="button"
            onClick={onBackToHub}
            className="inline-flex items-center gap-2 text-gold-soft hover:text-white transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Experiences</span>
          </button>
          <div className="flex items-center gap-5">
            <span className="text-gold-champagne tabular-nums">
              CASES SOLVED: {discoveredCount}/{clues.length}
            </span>
            <button
              type="button"
              onClick={onOpenPersonalize}
              className="text-alabaster/75 underline underline-offset-4 hover:text-gold-soft transition-colors"
            >
              Edit cases & letter
            </button>
          </div>
        </div>

        {/* Hero Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center mb-14">
          <div className="lg:col-span-6 space-y-5">
            <div className="text-xs font-mono text-gold-champagne tracking-wide">
              Experience 02 · Five-Stage Investigation
            </div>
            <h2
              className="font-serif font-light text-alabaster leading-[1.08] tracking-tight"
              style={{ fontSize: 'clamp(2.1rem, 4.2vw, 3.4rem)' }}
            >
              {chestOpened ? `Case Closed, ${recipientName}!` : `Operation ${recipientName}`}
            </h2>
            <p className="text-base sm:text-lg text-alabaster/78 leading-relaxed">
              {chestOpened
                ? 'Every suspicious clue regarding the party, the nickname, and the unofficial Romance Department has been verified.'
                : 'A dramatic five-stage investigation into how one party introduction spiralled into teasing, sarcasm, and suspiciously affectionate friendship. Solve each case to unlock the next.'}
            </p>

            {/* Secret code tiles */}
            <div className="pt-2 space-y-2.5">
              <span className="text-[11px] font-mono text-alabaster/60 block">
                Clearance code
              </span>
              <div className="flex items-center gap-2.5">
                {clues.map((clue) => {
                  const found = discoveredClues.includes(clue.id);
                  return (
                    <span
                      key={clue.id}
                      className={`w-11 h-12 rounded-sm border flex items-center justify-center font-mono text-lg transition-all ${
                        found
                          ? 'bg-gold-champagne text-plum-velvet border-gold-soft shadow-[0_0_16px_rgba(198,150,58,0.45)]'
                          : 'bg-white/5 border-gold-champagne/30 text-alabaster/40'
                      }`}
                    >
                      {found ? clue.secretPiece : '?'}
                    </span>
                  );
                })}
              </div>
            </div>

            {!huntStarted && !chestOpened && (
              <div className="pt-3">
                <button
                  type="button"
                  onClick={() => {
                    onStartHunt();
                    audioEngine.playSfx('chime');
                  }}
                  className="inline-flex items-center gap-2.5 px-7 py-4 text-sm font-medium bg-gold-champagne text-plum-velvet rounded-sm hover:bg-gold-soft transition-colors shadow-lg"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>Open Case 01</span>
                </button>
              </div>
            )}

            {allFound && !chestOpened && (
              <div className="pt-3">
                <button
                  type="button"
                  onClick={handleUnlockChest}
                  className="inline-flex items-center gap-2.5 px-7 py-4 text-sm font-medium bg-rose-electric text-alabaster rounded-sm hover:bg-gold-champagne hover:text-plum-velvet transition-colors shadow-lg key-beacon"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Unlock the final evidence chest</span>
                </button>
              </div>
            )}
          </div>

          {/* Chest Artwork */}
          <div className="lg:col-span-6">
            <div className="relative overflow-hidden rounded-sm border border-gold-champagne/40 shadow-2xl bg-[#100619]">
              <img
                src={EDITORIAL_ASSETS.treasureChestGolden}
                alt="Ornate antique brass and dark wood treasure chest glowing softly from within beside a golden key"
                referrerPolicy="no-referrer"
                className={`w-full aspect-[4/3] object-cover transition-transform duration-700 ${
                  chestOpened ? 'scale-105 brightness-110' : ''
                }`}
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#160b21]/85 via-transparent to-transparent"
              />
              <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6 flex items-center justify-between gap-4">
                <span className="font-mono text-xs text-gold-soft">
                  {chestOpened
                    ? 'Evidence chest unsealed · Case closed'
                    : allFound
                    ? 'Clearance code complete — ready to unlock!'
                    : 'Classified · Clear all 5 cases sequentially'}
                </span>
                {chestOpened ? (
                  <Sparkles className="w-5 h-5 text-gold-soft" />
                ) : (
                  <Lock className="w-5 h-5 text-gold-champagne/80" />
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Unlocked Treasure Letter OR Sequential 5-Stage Case Board */}
        {chestOpened ? (
          <div className="bg-[#231333] border border-gold-champagne/45 p-8 sm:p-12 rounded-sm space-y-6 card-reveal">
            <div className="text-xs font-mono text-gold-champagne tracking-wide">
              Final Verdict · Declassified Message
            </div>
            <h3 className="font-serif text-3xl sm:text-4xl font-light text-alabaster">
              You found it, {recipientName}!
            </h3>
            <p className="font-serif text-lg sm:text-xl leading-relaxed text-alabaster/90 max-w-3xl whitespace-pre-line">
              {finalLetter}
            </p>
            <div className="pt-4 border-t border-gold-champagne/25 flex flex-wrap items-center justify-between gap-4">
              <span className="font-mono text-xs text-gold-soft">
                Clearance word: {clues.map((c) => c.secretPiece).join('')}
              </span>
              <button
                type="button"
                onClick={onReplayHunt}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium border border-gold-champagne/50 text-alabaster rounded-sm hover:bg-gold-champagne hover:text-plum-velvet transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reopen investigation</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {clues.map((clue, idx) => {
              const found = discoveredClues.includes(clue.id);
              const unlocked = found || idx === firstUnsolvedIdx;
              const isCurrent = !found && idx === firstUnsolvedIdx && huntStarted;

              return (
                <div
                  key={clue.id}
                  className={`border rounded-sm p-5 sm:p-6 transition-all ${
                    found
                      ? 'bg-[#211230]/80 border-gold-champagne/40'
                      : isCurrent
                      ? 'bg-[#251436] border-gold-champagne shadow-lg'
                      : 'bg-[#1a0d26]/65 border-white/10 opacity-75'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="space-y-1.5 max-w-2xl">
                      <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono">
                        <span className={found ? 'text-gold-soft' : 'text-gold-champagne'}>
                          {clue.stageTitle}
                        </span>
                        <span aria-hidden="true" className="text-alabaster/30">·</span>
                        <span className="text-alabaster/55">{clue.caseFile}</span>
                        {found && (
                          <span className="inline-flex items-center gap-1 text-gold-soft">
                            <Check className="w-3.5 h-3.5" />
                            Key &ldquo;{clue.secretPiece}&rdquo;
                          </span>
                        )}
                      </div>
                      <h3 className="font-serif text-xl sm:text-2xl text-alabaster">
                        {clue.title}
                      </h3>
                      <p className="text-sm text-alabaster/75 leading-relaxed">
                        {found
                          ? clue.discoveryMessage
                          : unlocked
                          ? clue.hint
                          : 'Locked — solve the previous case file to unseal this stage.'}
                      </p>
                    </div>

                    {unlocked && !found && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!huntStarted) onStartHunt();
                          onJumpToSection(clue.sectionId);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-mono text-gold-soft border border-gold-champagne/40 rounded-sm hover:bg-gold-champagne hover:text-plum-velvet transition-colors whitespace-nowrap shrink-0 self-start"
                      >
                        <span>Visit {clue.sectionLabel}</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {!unlocked && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-mono text-alabaster/45 self-start">
                        <Lock className="w-3.5 h-3.5" />
                        <span>Locked</span>
                      </span>
                    )}
                  </div>

                  {/* Interactive Sequential Case Question */}
                  {unlocked && !found && (
                    <div className="mt-5 pt-5 border-t border-gold-champagne/20 space-y-3 card-reveal">
                      <p className="text-sm font-medium text-gold-soft">
                        Detective Check: {clue.riddleQuestion}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {clue.riddleOptions.map((opt, optIdx) => (
                          <button
                            key={optIdx}
                            type="button"
                            onClick={() => handleRiddleAnswer(clue, optIdx)}
                            className="text-left px-4 py-3 text-sm bg-[#160b21] border border-gold-champagne/35 rounded-sm text-alabaster hover:border-gold-soft hover:bg-gold-champagne/15 transition-colors"
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                      {wrongMsgById[clue.id] && (
                        <p className="text-xs font-mono text-rose-soft" role="alert">
                          {wrongMsgById[clue.id]}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
