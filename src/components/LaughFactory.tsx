import { useState } from 'react';
import { Check, Copy, RefreshCw, Sparkles, Wand2 } from 'lucide-react';
import type { QuizQuestion } from '../lib/store';
import { audioEngine } from '../lib/audio';

type ArcadeTab = 'quiz' | 'compliments' | 'mood' | 'wishes';

interface MoodOption {
  id: string;
  title: string;
  caption: string;
  response: string;
  accentBg: string;
  accentText: string;
}

const MOOD_OPTIONS: MoodOption[] = [
  {
    id: 'radiant',
    title: 'Main Character Energy',
    caption: 'Ready to shine',
    response: 'Today belongs entirely to you. Walk slowly, soak up every compliment, and let the room adjust to your light.',
    accentBg: 'bg-rose-electric',
    accentText: 'text-alabaster',
  },
  {
    id: 'cozy',
    title: 'Cozy & Grateful',
    caption: 'Soft celebration',
    response: 'No noise required. Good food, peaceful hours, favourite songs, and the quiet certainty that you are deeply loved.',
    accentBg: 'bg-gold-champagne',
    accentText: 'text-plum-velvet',
  },
  {
    id: 'mischief',
    title: 'Playful & Loud',
    caption: 'Bring the laughter',
    response: 'Official permission granted for extra cake, spontaneous plans, dramatic toasts, and laughing way too hard today.',
    accentBg: 'bg-tangerine',
    accentText: 'text-alabaster',
  },
  {
    id: 'reflective',
    title: 'Reflective & Hopeful',
    caption: 'Looking ahead',
    response: 'You have made it through every single chapter that brought you here. May the next twelve months answer your quietest prayers.',
    accentBg: 'bg-plum-deep',
    accentText: 'text-alabaster',
  },
];

interface LaughFactoryProps {
  recipientName: string;
  quizQuestions: QuizQuestion[];
  compliments: string[];
  wishTemplates: string[];
  selectedMood: string | null;
  onSelectMood: (moodId: string) => void;
  onTriggerConfetti: (intensity: 'light' | 'medium') => void;
  onOpenPersonalize: () => void;
}

export function LaughFactory({
  recipientName,
  quizQuestions,
  compliments,
  wishTemplates,
  selectedMood,
  onSelectMood,
  onTriggerConfetti,
  onOpenPersonalize,
}: LaughFactoryProps) {
  const [activeTab, setActiveTab] = useState<ArcadeTab>('compliments');

  // Quiz state
  const [qIndex, setQIndex] = useState(0);
  const [chosenOption, setChosenOption] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [quizDone, setQuizDone] = useState(false);

  // Compliment Machine state
  const [compIndex, setCompIndex] = useState(0);
  const [compCount, setCompCount] = useState(0);
  const [compKey, setCompKey] = useState(0);

  // Wish Generator state
  const [wishIndex, setWishIndex] = useState(0);
  const [wishKey, setWishKey] = useState(0);
  const [copiedWish, setCopiedWish] = useState(false);

  const currentQuestion = quizQuestions[qIndex];
  const activeMoodObj = MOOD_OPTIONS.find((m) => m.id === selectedMood) ?? null;

  const spinCompliment = () => {
    const next = compliments.length > 1 ? (compIndex + 1 + Math.floor(Math.random() * (compliments.length - 1))) % compliments.length : 0;
    setCompIndex(next);
    setCompCount((c) => c + 1);
    setCompKey((k) => k + 1);
    audioEngine.playSfx('sparkle');
    if ((compCount + 1) % 3 === 0) onTriggerConfetti('light');
  };

  const generateWish = () => {
    const next = wishTemplates.length > 1 ? (wishIndex + 1 + Math.floor(Math.random() * (wishTemplates.length - 1))) % wishTemplates.length : 0;
    setWishIndex(next);
    setWishKey((k) => k + 1);
    setCopiedWish(false);
    audioEngine.playSfx('chime');
  };

  const copyWish = async () => {
    try {
      await navigator.clipboard.writeText(wishTemplates[wishIndex]);
      setCopiedWish(true);
      audioEngine.playSfx('pop');
      window.setTimeout(() => setCopiedWish(false), 2200);
    } catch {
      // Clipboard optional
    }
  };

  const answerQuiz = (optIdx: number) => {
    if (chosenOption !== null) return;
    setChosenOption(optIdx);
    const isCorrect = optIdx === currentQuestion.correctIndex;
    if (isCorrect) {
      setScore((s) => s + 1);
      audioEngine.playSfx('correct');
    } else {
      audioEngine.playSfx('gentle');
    }
  };

  const nextQuestion = () => {
    if (qIndex + 1 >= quizQuestions.length) {
      setQuizDone(true);
      onTriggerConfetti('medium');
      audioEngine.playSfx('fanfare');
    } else {
      setQIndex((i) => i + 1);
      setChosenOption(null);
    }
  };

  const restartQuiz = () => {
    setQIndex(0);
    setChosenOption(null);
    setScore(0);
    setQuizDone(false);
    audioEngine.playSfx('pop');
  };

  return (
    <section id="laugh-factory" className="bg-lavender-soft/65 border-b border-parchment py-20 sm:py-28">
      <div className="max-w-7xl mx-auto px-5 sm:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
          <div className="max-w-2xl space-y-4">
            <div className="text-xs font-mono text-plum-muted tracking-wide">
              Destination 03 · The Laugh Factory
            </div>
            <h2
              className="font-serif font-light text-plum-ink tracking-tight leading-[1.08]"
              style={{ fontSize: 'clamp(2rem, 4vw, 3.25rem)' }}
            >
              Let&apos;s have some fun
            </h2>
            <p className="text-base sm:text-lg text-plum-muted leading-relaxed">
              Four playful birthday corners built for quick smiles — dispense a compliment, test your birthday trivia, pick a mood, or generate a wish.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenPersonalize}
            className="text-sm font-medium text-plum-ink underline underline-offset-4 hover:text-rose-electric transition-colors self-start lg:self-auto whitespace-nowrap shrink-0"
          >
            Customize quiz & compliments
          </button>
        </div>

        {/* Clean segmented control tabs */}
        <div
          role="tablist"
          aria-label="Laugh Factory activities"
          className="inline-flex flex-wrap items-center gap-1 p-1.5 bg-alabaster border border-parchment rounded-sm mb-10"
        >
          {(
            [
              { id: 'compliments', label: 'Compliment Machine' },
              { id: 'quiz', label: 'Birthday Quiz' },
              { id: 'mood', label: 'Birthday Mood' },
              { id: 'wishes', label: 'Wish Generator' },
            ] as { id: ArcadeTab; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => {
                setActiveTab(tab.id);
                audioEngine.playSfx('pop');
              }}
              className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 ${
                activeTab === tab.id
                  ? 'bg-plum-ink text-alabaster'
                  : 'text-plum-muted hover:text-plum-ink hover:bg-linen'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Active Arcade Stage */}
        <div className="bg-alabaster border border-parchment p-6 sm:p-12 min-h-[380px] flex flex-col justify-between rounded-sm">
          {/* 1. Compliment Machine */}
          {activeTab === 'compliments' && (
            <div className="max-w-3xl mx-auto w-full text-center flex-1 flex flex-col justify-center items-center py-6 space-y-8">
              <div className="text-xs font-mono text-gold-champagne tracking-wide">
                Dispenser ready · Dispensed <span className="tabular-nums">{compCount}</span> time{compCount === 1 ? '' : 's'}
              </div>

              <div className="min-h-[120px] flex items-center justify-center px-4">
                <p
                  key={compKey}
                  className="font-serif text-3xl sm:text-5xl font-light text-plum-ink leading-tight card-reveal"
                >
                  &ldquo;{compliments[compIndex]}&rdquo;
                </p>
              </div>

              <button
                type="button"
                onClick={spinCompliment}
                className="inline-flex items-center gap-2.5 px-7 py-4 text-sm font-medium bg-rose-electric text-alabaster rounded-sm hover:bg-[#b8195b] active:scale-[0.98] transition-all shadow-md"
              >
                <Sparkles className="w-4 h-4" />
                <span>Dispense another compliment</span>
              </button>
            </div>
          )}

          {/* 2. Birthday Quiz */}
          {activeTab === 'quiz' && (
            <div className="max-w-2xl mx-auto w-full space-y-7 py-2">
              {quizDone ? (
                <div className="text-center py-10 space-y-6 card-reveal">
                  <div className="font-mono text-xs text-gold-champagne tracking-wide">
                    Quiz complete
                  </div>
                  <h3 className="font-serif text-4xl sm:text-5xl font-light text-plum-ink">
                    {score} of {quizQuestions.length} right!
                  </h3>
                  <p className="text-base text-plum-muted max-w-md mx-auto leading-relaxed">
                    Whether you aced every question or guessed with style, the prize is the same: today belongs completely to {recipientName}.
                  </p>
                  <button
                    type="button"
                    onClick={restartQuiz}
                    className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium bg-plum-ink text-alabaster rounded-sm hover:bg-rose-electric transition-colors"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>Play again</span>
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between text-xs font-mono text-plum-muted border-b border-parchment pb-4">
                    <span className="tabular-nums">
                      Question {qIndex + 1} of {quizQuestions.length}
                    </span>
                    <span className="tabular-nums">Score: {score}</span>
                  </div>

                  <h3 className="font-serif text-2xl sm:text-3xl font-normal text-plum-ink leading-snug">
                    {currentQuestion.question}
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {currentQuestion.options.map((opt, idx) => {
                      const isChosen = chosenOption === idx;
                      const isCorrect = idx === currentQuestion.correctIndex;
                      let btnClass =
                        'bg-linen/50 border-parchment text-plum-ink hover:border-plum-ink';

                      if (chosenOption !== null) {
                        if (isCorrect) {
                          btnClass = 'bg-gold-soft border-gold-champagne text-plum-ink';
                        } else if (isChosen) {
                          btnClass = 'bg-rose-soft border-rose-electric text-plum-ink';
                        } else {
                          btnClass = 'bg-alabaster border-parchment/60 text-plum-muted/70';
                        }
                      }

                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => answerQuiz(idx)}
                          disabled={chosenOption !== null}
                          className={`text-left px-5 py-4 border rounded-sm text-sm sm:text-base font-medium transition-all flex items-center justify-between gap-3 ${btnClass}`}
                        >
                          <span>{opt}</span>
                          {chosenOption !== null && isCorrect && (
                            <Check className="w-4 h-4 text-gold-champagne shrink-0" aria-hidden="true" />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {chosenOption !== null && (
                    <div className="pt-4 border-t border-parchment flex flex-col sm:flex-row sm:items-center justify-between gap-4 card-reveal">
                      <p className="text-sm text-plum-muted leading-relaxed">
                        {currentQuestion.note}
                      </p>
                      <button
                        type="button"
                        onClick={nextQuestion}
                        className="px-5 py-2.5 text-sm font-medium bg-plum-ink text-alabaster rounded-sm hover:bg-rose-electric transition-colors whitespace-nowrap shrink-0"
                      >
                        {qIndex + 1 >= quizQuestions.length ? 'See result' : 'Next question'}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* 3. Pick Your Birthday Mood */}
          {activeTab === 'mood' && (
            <div className="space-y-8 py-2">
              <div className="text-center max-w-xl mx-auto space-y-2">
                <h3 className="font-serif text-2xl sm:text-3xl font-normal text-plum-ink">
                  How are you celebrating today, {recipientName}?
                </h3>
                <p className="text-sm text-plum-muted">
                  Pick the vibe that matches your mood right now.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {MOOD_OPTIONS.map((mood) => {
                  const active = selectedMood === mood.id;
                  return (
                    <button
                      key={mood.id}
                      type="button"
                      onClick={() => {
                        onSelectMood(mood.id);
                        audioEngine.playSfx('chime');
                        onTriggerConfetti('light');
                      }}
                      className={`text-left p-6 border rounded-sm transition-all duration-200 flex flex-col justify-between min-h-[140px] ${
                        active
                          ? `${mood.accentBg} ${mood.accentText} border-transparent shadow-lg -translate-y-0.5`
                          : 'bg-linen/50 border-parchment text-plum-ink hover:border-plum-ink'
                      }`}
                    >
                      <span className={`font-mono text-[11px] ${active ? 'opacity-85' : 'text-plum-muted'}`}>
                        {mood.caption}
                      </span>
                      <span className="font-serif text-xl sm:text-2xl leading-snug pt-4">
                        {mood.title}
                      </span>
                    </button>
                  );
                })}
              </div>

              {activeMoodObj && (
                <div className="border-t border-parchment pt-7 text-center max-w-2xl mx-auto card-reveal">
                  <p className="font-serif italic text-xl sm:text-2xl text-plum-ink leading-relaxed">
                    &ldquo;{activeMoodObj.response}&rdquo;
                  </p>
                </div>
              )}
            </div>
          )}

          {/* 4. Birthday Wish Generator */}
          {activeTab === 'wishes' && (
            <div className="max-w-3xl mx-auto w-full text-center flex-1 flex flex-col justify-center items-center py-6 space-y-8">
              <div className="text-xs font-mono text-plum-muted tracking-wide">
                Curated birthday wish generator · Wish <span className="tabular-nums">{wishIndex + 1}</span> of <span className="tabular-nums">{wishTemplates.length}</span>
              </div>

              <div className="min-h-[130px] flex items-center justify-center px-2">
                <p
                  key={wishKey}
                  className="font-serif italic text-2xl sm:text-4xl font-light text-plum-ink leading-snug card-reveal"
                >
                  &ldquo;{wishTemplates[wishIndex]}&rdquo;
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={generateWish}
                  className="inline-flex items-center gap-2.5 px-6 py-3.5 text-sm font-medium bg-plum-ink text-alabaster rounded-sm hover:bg-rose-electric transition-colors"
                >
                  <Wand2 className="w-4 h-4" />
                  <span>Generate another wish</span>
                </button>
                <button
                  type="button"
                  onClick={copyWish}
                  className="inline-flex items-center gap-2 px-5 py-3.5 text-sm font-medium bg-linen text-plum-ink border border-parchment rounded-sm hover:border-plum-ink transition-colors"
                >
                  {copiedWish ? <Check className="w-4 h-4 text-gold-champagne" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedWish ? 'Copied' : 'Copy wish'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
