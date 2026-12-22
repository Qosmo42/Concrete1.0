import { useState } from 'react';
import { ArrowLeft, ArrowRight, RotateCcw, Trophy } from 'lucide-react';
import { EDITORIAL_ASSETS } from '../lib/assets';
import type { ArcadeOption, ArcadeQuestion } from '../lib/expansions';
import { audioEngine } from '../lib/audio';

interface FriendshipArcadeProps {
  recipientName: string;
  questions: ArcadeQuestion[];
  finalMessage: string;
  bestScore: number;
  onComplete: (score: number) => void;
  onTriggerConfetti: (intensity: 'grand' | 'medium') => void;
  onBackToHub: () => void;
  onOpenPersonalize: () => void;
}

function getFriendshipTitle(score: number, maxScore: number): string {
  const ratio = maxScore > 0 ? score / maxScore : 0;
  if (ratio >= 0.9) return 'Suspiciously Iconic Duo · Uncontested';
  if (ratio >= 0.78) return 'Certified Romance Dept. Suspects';
  if (ratio >= 0.65) return 'High-Voltage Banter Besties';
  return 'Party Plot Twist · Still Chaotic';
}

export function FriendshipArcade({
  recipientName,
  questions,
  finalMessage,
  bestScore,
  onComplete,
  onTriggerConfetti,
  onBackToHub,
  onOpenPersonalize,
}: FriendshipArcadeProps) {
  const [phase, setPhase] = useState<'title' | 'playing' | 'result'>('title');
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [picked, setPicked] = useState<ArcadeOption | null>(null);
  const [pickedIdx, setPickedIdx] = useState<number | null>(null);

  const currentQ = questions[index];
  const maxPossible = questions.reduce(
    (sum, q) => sum + Math.max(...q.options.map((o) => o.points), 10),
    0
  );

  const startGame = () => {
    setIndex(0);
    setScore(0);
    setPicked(null);
    setPickedIdx(null);
    setPhase('playing');
    audioEngine.playSfx('sparkle');
  };

  const handleAnswer = (opt: ArcadeOption, optIdx: number) => {
    if (picked) return;
    setPicked(opt);
    setPickedIdx(optIdx);
    setScore((s) => s + opt.points);
    audioEngine.playSfx('correct');
  };

  const handleNext = () => {
    if (index + 1 >= questions.length) {
      const finalScore = score;
      setPhase('result');
      onComplete(finalScore);
      onTriggerConfetti('grand');
      audioEngine.playSfx('fanfare');
    } else {
      setIndex((i) => i + 1);
      setPicked(null);
      setPickedIdx(null);
      audioEngine.playSfx('pop');
    }
  };

  return (
    <section
      id="arcade"
      aria-label="Friendship Arcade"
      className="relative bg-[#0d051a] text-alabaster py-20 sm:py-28 border-b border-[#ff45b4]/30 overflow-hidden"
    >
      {/* Retro neon grid background artwork */}
      <div className="absolute inset-0">
        <img
          src={EDITORIAL_ASSETS.arcadeNeonHorizon}
          alt="Retro synthwave arcade neon grid floor and starry purple horizon"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-55"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-[#0d051a]/90 via-[#120624]/65 to-[#0d051a]/95"
        />
        <div aria-hidden="true" className="absolute inset-0 arcade-scanlines opacity-35 pointer-events-none" />
      </div>

      <div className="relative z-10 max-w-4xl mx-auto px-5 sm:px-8">
        {/* Top utility row */}
        <div className="flex flex-wrap items-center justify-between gap-4 mb-8 text-xs font-mono">
          <button
            type="button"
            onClick={onBackToHub}
            className="inline-flex items-center gap-2 text-[#9ceeff] hover:text-white transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Experiences</span>
          </button>
          <div className="flex items-center gap-5">
            {bestScore > 0 && (
              <span className="text-[#ff8ed3] tabular-nums">HIGH SCORE: {bestScore}</span>
            )}
            <button
              type="button"
              onClick={onOpenPersonalize}
              className="text-alabaster/80 underline underline-offset-4 hover:text-[#39f3ff] transition-colors"
            >
              Edit 10 questions
            </button>
          </div>
        </div>

        {/* Arcade Cabinet CRT Console */}
        <div className="relative rounded-sm border-2 border-[#ff45b4]/70 bg-[#120726]/88 backdrop-blur-md shadow-[0_0_50px_rgba(255,69,180,0.22)] p-6 sm:p-12 min-h-[460px] flex flex-col justify-between">
          {/* HUD Bar */}
          <div className="flex items-center justify-between gap-4 pb-5 border-b border-[#39f3ff]/25 text-xs tabular-nums" style={{ fontFamily: 'var(--font-pixel)' }}>
            <span className="text-[#39f3ff]">P1: {recipientName.toUpperCase()}</span>
            <span className="text-[#ff6ac1]">
              SCORE: {String(score).padStart(3, '0')}
            </span>
          </div>

          {/* TITLE SCREEN */}
          {phase === 'title' && (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-10 space-y-6 card-reveal">
              <div
                className="text-xs sm:text-sm text-[#39f3ff] tracking-widest"
                style={{ fontFamily: 'var(--font-pixel)' }}
              >
                PLAYER 1: {recipientName.toUpperCase()}
              </div>
              <h2
                className="text-xl sm:text-3xl lg:text-4xl text-white leading-tight drop-shadow-[0_0_18px_rgba(255,69,180,0.55)] max-w-2xl"
                style={{ fontFamily: 'var(--font-pixel)' }}
              >
                The {recipientName} Compatibility Test
              </h2>
              <p className="text-sm sm:text-base text-[#d9cff0] max-w-lg leading-relaxed">
                Party origins, &ldquo;my pretty little girl&rdquo;, and our suspiciously romantic teasing — scored strictly for comedy.
              </p>

              {/* Pixel hearts / star emblem inline SVG */}
              <div className="flex items-center gap-3 py-1" aria-hidden="true">
                <span className="w-3 h-3 bg-[#ff45b4] inline-block rotate-45 shadow-[0_0_10px_#ff45b4]" />
                <span className="w-3 h-3 bg-[#39f3ff] inline-block shadow-[0_0_10px_#39f3ff]" />
                <span className="w-3 h-3 bg-[#ffd45c] inline-block rotate-45 shadow-[0_0_10px_#ffd45c]" />
              </div>

              <button
                type="button"
                onClick={startGame}
                className="px-8 py-4 text-sm sm:text-base text-[#0d051a] bg-[#39f3ff] hover:bg-[#ff45b4] hover:text-white rounded-sm shadow-[0_0_26px_rgba(57,243,255,0.55)] hover:shadow-[0_0_26px_rgba(255,69,180,0.65)] transition-all active:scale-95"
                style={{ fontFamily: 'var(--font-pixel)' }}
              >
                START GAME
              </button>

              <p className="text-[11px] font-mono text-alabaster/60 pt-2">
                {questions.length} customizable friendship rounds · Mobile & desktop friendly
              </p>
            </div>
          )}

          {/* ACTIVE QUIZ SCREEN */}
          {phase === 'playing' && currentQ && (
            <div className="flex-1 flex flex-col justify-between py-6 space-y-6 card-reveal">
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs font-mono text-[#a99bc9]">
                  <span className="tabular-nums">
                    Stage {index + 1} / {questions.length}
                  </span>
                  <div className="w-32 sm:w-44 h-2 bg-white/10 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#ff45b4] to-[#39f3ff] transition-all duration-300"
                      style={{ width: `${((index + (picked ? 1 : 0)) / questions.length) * 100}%` }}
                    />
                  </div>
                </div>

                <h3 className="font-serif text-2xl sm:text-3xl font-light text-white leading-snug">
                  {currentQ.question}
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {currentQ.options.map((opt, optIdx) => {
                  const isChosen = pickedIdx === optIdx;
                  const stateStyle = picked
                    ? isChosen
                      ? 'bg-[#ff45b4]/25 border-[#ff45b4] text-white shadow-[0_0_18px_rgba(255,69,180,0.35)]'
                      : 'bg-white/5 border-white/10 text-alabaster/55'
                    : 'bg-[#1c0f38]/85 border-[#39f3ff]/40 text-alabaster hover:border-[#39f3ff] hover:bg-[#27154f]';

                  return (
                    <button
                      key={optIdx}
                      type="button"
                      disabled={picked !== null}
                      onClick={() => handleAnswer(opt, optIdx)}
                      className={`text-left px-5 py-4 border rounded-sm text-sm sm:text-base font-medium transition-all flex items-center justify-between gap-3 ${stateStyle}`}
                    >
                      <span>{opt.label}</span>
                      {picked && isChosen && (
                        <span className="font-mono text-xs text-[#39f3ff] shrink-0">
                          +{opt.points}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {picked && (
                <div className="pt-4 border-t border-[#39f3ff]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-4 card-reveal">
                  <p className="text-sm sm:text-base text-[#ffd45c] font-medium leading-relaxed">
                    {picked.reaction}
                  </p>
                  <button
                    type="button"
                    onClick={handleNext}
                    className="inline-flex items-center justify-center gap-2 px-6 py-3 text-xs bg-[#39f3ff] text-[#0d051a] rounded-sm hover:bg-[#ff45b4] hover:text-white transition-colors whitespace-nowrap shrink-0"
                    style={{ fontFamily: 'var(--font-pixel)' }}
                  >
                    <span>{index + 1 >= questions.length ? 'FINISH' : 'NEXT LEVEL'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* RESULT SCREEN */}
          {phase === 'result' && (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 space-y-6 card-reveal">
              <div className="w-16 h-16 rounded-full bg-[#ffd45c]/15 border border-[#ffd45c] flex items-center justify-center text-[#ffd45c] shadow-[0_0_24px_rgba(255,212,92,0.35)]">
                <Trophy className="w-8 h-8" />
              </div>

              <div className="space-y-2">
                <div
                  className="text-xs text-[#39f3ff]"
                  style={{ fontFamily: 'var(--font-pixel)' }}
                >
                  COMPATIBILITY: {Math.round((score / Math.max(maxPossible, 1)) * 100)}% · {score} / {maxPossible} PTS
                </div>
                <h3 className="font-serif text-3xl sm:text-4xl font-light text-white">
                  {getFriendshipTitle(score, maxPossible)}
                </h3>
              </div>

              <p className="text-base text-[#d9cff0] max-w-lg leading-relaxed">
                {finalMessage}
              </p>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={startGame}
                  className="inline-flex items-center gap-2 px-6 py-3.5 text-xs bg-[#ff45b4] text-white rounded-sm hover:bg-[#39f3ff] hover:text-[#0d051a] transition-colors"
                  style={{ fontFamily: 'var(--font-pixel)' }}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>PLAY AGAIN</span>
                </button>
                <button
                  type="button"
                  onClick={onBackToHub}
                  className="px-5 py-3.5 text-xs font-mono border border-white/25 text-alabaster rounded-sm hover:border-[#39f3ff] transition-colors"
                >
                  Explore other worlds
                </button>
              </div>
            </div>
          )}

          {/* Footer cabinet strip */}
          <div className="pt-4 border-t border-white/10 flex items-center justify-between text-[11px] font-mono text-alabaster/55">
            <span>Insert Coin · Birthday Cabinet</span>
            <span>Edit inside jokes anytime</span>
          </div>
        </div>
      </div>
    </section>
  );
}
