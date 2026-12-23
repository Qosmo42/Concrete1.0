import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Play,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { LEVELS, dedupeBirdSquad } from '../game/levels';
import { BIRD_META, BIRD_TYPES, type BirdType } from '../game/types';
import { BirdPortrait } from './CharacterPortraits';
import { LevelPreviewSvg } from './LevelPreviewSvg';

const SHOWCASE_ANIMATION: Record<BirdType, string> = {
  red: 'animate-showcase-red',
  chuck: 'animate-showcase-chuck',
  bomb: 'animate-showcase-bomb',
  blues: 'animate-showcase-blues',
  matilda: 'animate-showcase-matilda',
  terence: 'animate-showcase-terence',
  hal: 'animate-showcase-hal',
  bubbles: 'animate-showcase-bubbles',
  stella: 'animate-showcase-stella',
  silver: 'animate-showcase-silver',
};

const STAT_ROWS: Array<{
  key: 'power' | 'speed' | 'blast' | 'weight';
  label: string;
  barClass: string;
}> = [
  { key: 'power', label: 'Power', barClass: 'bg-rose-400' },
  { key: 'speed', label: 'Speed', barClass: 'bg-sky-400' },
  { key: 'blast', label: 'Blast', barClass: 'bg-amber-400' },
  { key: 'weight', label: 'Weight', barClass: 'bg-emerald-400' },
];

interface CharacterSelectProps {
  levelId: number;
  onBack: () => void;
  onLaunch: (levelId: number, squad: BirdType[]) => void;
}

export function CharacterSelect({ levelId, onBack, onLaunch }: CharacterSelectProps) {
  const level = LEVELS.find((l) => l.id === levelId) ?? LEVELS[0];
  const slotCount = level.birds.length;

  const [squad, setSquad] = useState<BirdType[]>(() => [...level.birds]);
  const [selectedSlot, setSelectedSlot] = useState(0);
  const [featuredBird, setFeaturedBird] = useState<BirdType>(() => level.birds[0] ?? 'red');

  useEffect(() => {
    setSquad([...level.birds]);
    setSelectedSlot(0);
    setFeaturedBird(level.birds[0] ?? 'red');
  }, [level]);

  const meta = BIRD_META[featuredBird];
  const isCustomOrder = squad.some((b, i) => b !== level.birds[i]);

  const handleSelectRosterBird = (type: BirdType) => {
    setFeaturedBird(type);
  };

  const handleAssignToSlot = (type: BirdType) => {
    setFeaturedBird(type);
    const activeIdx = Math.min(Math.max(0, selectedSlot), slotCount - 1);
    const existingIdx = squad.indexOf(type);
    if (existingIdx === activeIdx) return;

    setSquad((prev) => {
      const next = [...prev];
      const prevIdx = next.indexOf(type);
      if (prevIdx !== -1 && prevIdx !== activeIdx) {
        // Swap positions so no bird can ever be selected twice in the same level
        const tmp = next[activeIdx];
        next[activeIdx] = type;
        next[prevIdx] = tmp;
        return next;
      }
      next[activeIdx] = type;
      return next;
    });
    setSelectedSlot((prev) => (prev + 1 < slotCount ? prev + 1 : prev));
  };

  const handleMoveSlot = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= squad.length) return;
    setSquad((prev) => {
      const next = [...prev];
      const tmp = next[index];
      next[index] = next[target];
      next[target] = tmp;
      return next;
    });
    setSelectedSlot(target);
    setFeaturedBird(squad[index]);
  };

  const handleResetDefault = () => {
    setSquad([...level.birds]);
    setSelectedSlot(0);
    setFeaturedBird(level.birds[0] ?? 'red');
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6 md:p-8">
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/65 via-slate-950/50 to-slate-950/78" />

      {/* Header bar */}
      <div className="relative z-10 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="pointer-events-auto flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-950/82 px-4 py-2 text-sm font-semibold text-white border border-white/15 hover:bg-slate-900 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back</span>
        </button>

        <div className="min-w-0 text-right text-white drop-shadow">
          <div className="font-display text-base sm:text-xl font-bold text-amber-300 truncate">
            Lv {level.id} · {level.name}
          </div>
          <div className="text-xs font-medium text-slate-200 tabular-nums">
            {slotCount} birds · {level.pigs.length} {level.pigs.length === 1 ? 'pig' : 'pigs'}
          </div>
        </div>
      </div>

      {/* Main Character Selection Panel */}
      <div className="relative z-10 my-3 flex min-h-0 flex-1 items-center justify-center">
        <div className="pointer-events-auto flex max-h-full w-full max-w-5xl flex-col gap-4 overflow-y-auto rounded-3xl bg-slate-950/90 p-4 sm:p-6 text-white shadow-2xl border border-white/15 backdrop-blur-md">
          {/* Top section: Roster + Spotlight Showcase */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left column: Interactive 10-bird roster */}
            <div className="flex flex-col gap-3 lg:col-span-6">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-display text-2xl font-bold text-white">Choose Your Flock</h2>
                <span className="text-xs font-medium text-slate-300 tabular-nums">
                  Slot #{selectedSlot + 1} active
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-2 xl:grid-cols-5 gap-2">
                {BIRD_TYPES.map((type) => {
                  const info = BIRD_META[type];
                  const selected = featuredBird === type;
                  const existingIdx = squad.indexOf(type);
                  const inActiveSlot = existingIdx === selectedSlot;
                  const inOtherSlot = existingIdx !== -1 && !inActiveSlot;
                  return (
                    <div
                      key={type}
                      className={`flex flex-col justify-between rounded-2xl border p-2 transition-all ${
                        selected
                          ? 'bg-slate-800/95 border-amber-300/75 shadow-[0_0_20px_rgba(251,191,36,0.18)]'
                          : 'bg-slate-900/85 border-white/12 hover:border-white/30'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectRosterBird(type)}
                        className="flex flex-col items-center gap-1 text-center cursor-pointer"
                        aria-pressed={selected}
                      >
                        <BirdPortrait
                          type={type}
                          className="h-10 w-10 sm:h-11 sm:w-11 drop-shadow"
                        />
                        <div className="font-display text-xs sm:text-[13px] font-bold text-white leading-tight">
                          {info.name}
                        </div>
                        <div className="text-[10px] font-medium text-slate-300 line-clamp-1">
                          {info.role}
                        </div>
                      </button>

                      <button
                        type="button"
                        disabled={inActiveSlot}
                        onClick={() => handleAssignToSlot(type)}
                        className={`mt-2 flex min-h-[30px] w-full items-center justify-center rounded-lg px-1.5 py-1 text-[10px] font-semibold transition-colors whitespace-nowrap ${
                          inActiveSlot
                            ? 'bg-amber-400/20 text-amber-200 border border-amber-300/35 cursor-default'
                            : inOtherSlot
                              ? 'bg-white/10 text-sky-200 hover:bg-sky-400 hover:text-slate-950 cursor-pointer'
                              : 'bg-white/10 text-white hover:bg-amber-400 hover:text-slate-950 cursor-pointer'
                        }`}
                      >
                        {inActiveSlot
                          ? `In Slot #${selectedSlot + 1}`
                          : inOtherSlot
                            ? `Swap #${existingIdx + 1}`
                            : `Use #${selectedSlot + 1}`}
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Level preview diorama */}
              <div className="hidden lg:block overflow-hidden rounded-2xl border border-white/12 bg-slate-900">
                <LevelPreviewSvg level={level} className="h-24 w-full object-cover" />
                <div className="flex items-center justify-between px-3 py-1.5 text-[11px] font-medium text-slate-300">
                  <span className="truncate">{level.subtitle}</span>
                </div>
              </div>
            </div>

            {/* Right column: Animated Character Spotlight & Stats */}
            <div className="flex flex-col justify-between gap-4 rounded-2xl bg-slate-900/82 border border-white/12 p-4 sm:p-5 lg:col-span-6">
              <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-5">
                {/* Animated portrait stage */}
                <div
                  className="relative flex h-32 w-32 sm:h-36 sm:w-36 shrink-0 items-center justify-center rounded-3xl border border-white/12 bg-slate-950/75 overflow-hidden"
                  style={{
                    background: `radial-gradient(circle at 50% 45%, ${meta.color}44 0%, rgba(15,23,42,0.92) 72%)`,
                  }}
                >
                  <div className={SHOWCASE_ANIMATION[featuredBird]}>
                    <BirdPortrait
                      type={featuredBird}
                      className="h-22 w-22 sm:h-26 sm:w-26 drop-shadow-[0_10px_18px_rgba(0,0,0,0.45)]"
                      title={meta.name}
                    />
                  </div>
                </div>

                {/* Details & ability description */}
                <div className="min-w-0 flex-1 text-center sm:text-left">
                  <div className="text-xs font-semibold tracking-wide text-amber-300">
                    {meta.role}
                  </div>
                  <h3 className="font-display text-3xl sm:text-4xl font-bold text-white leading-tight">
                    {meta.name}
                  </h3>
                  <div className="mt-2 flex items-center justify-center sm:justify-start gap-1.5 text-sm font-semibold text-sky-300">
                    <Sparkles className="h-4 w-4 shrink-0" />
                    <span>{meta.abilityLabel}</span>
                  </div>
                  <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-slate-200">
                    {meta.abilityDescription}
                  </p>
                  <div className="mt-2 text-xs font-medium text-slate-400">
                    Best against:{' '}
                    <span className="font-semibold text-emerald-300">{meta.bestAgainst}</span>
                  </div>
                </div>
              </div>

              {/* Character stat bars */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 border-t border-white/10 pt-4">
                {STAT_ROWS.map((row) => {
                  const val = meta.stats[row.key];
                  return (
                    <div key={row.key} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
                        <span className="text-slate-300">{row.label}</span>
                        <span className="text-white">{val}/5</span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${row.barClass}`}
                          style={{ width: `${(val / 5) * 100}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {(() => {
                const featuredIdx = squad.indexOf(featuredBird);
                const featuredInActive = featuredIdx === selectedSlot;
                const featuredInOther = featuredIdx !== -1 && !featuredInActive;
                return (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-slate-400">
                      Each bird can only join a level once.
                    </span>
                    <button
                      type="button"
                      disabled={featuredInActive}
                      onClick={() => handleAssignToSlot(featuredBird)}
                      className={`flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl px-5 py-2 text-sm font-bold transition-colors whitespace-nowrap ${
                        featuredInActive
                          ? 'bg-slate-800 text-amber-200 border border-amber-300/35 cursor-default'
                          : 'bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer'
                      }`}
                    >
                      <span>
                        {featuredInActive
                          ? `${meta.name} in Slot #${selectedSlot + 1}`
                          : featuredInOther
                            ? `Swap ${meta.name} (#${featuredIdx + 1}) to #${selectedSlot + 1}`
                            : `Assign ${meta.name} to Slot #${selectedSlot + 1}`}
                      </span>
                    </button>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Bottom section: Interactive launch queue & Launch Level CTA */}
          <div className="flex flex-col gap-3 border-t border-white/12 pt-4 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-col gap-2 min-w-0">
              <div className="flex items-center gap-3 text-xs font-semibold text-slate-300">
                <span>Launch Order</span>
                {isCustomOrder && (
                  <button
                    type="button"
                    onClick={handleResetDefault}
                    className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reset default</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {squad.map((birdType, idx) => {
                  const isActiveSlot = idx === selectedSlot;
                  return (
                    <div
                      key={`${idx}-${birdType}`}
                      className={`flex shrink-0 flex-col items-center rounded-2xl border p-2 transition-colors ${
                        isActiveSlot
                          ? 'bg-slate-800 border-amber-300/80'
                          : 'bg-slate-900/85 border-white/12'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSlot(idx);
                          setFeaturedBird(birdType);
                        }}
                        className="flex flex-col items-center gap-0.5 cursor-pointer px-1"
                        aria-label={`Select slot ${idx + 1}: ${BIRD_META[birdType].name}`}
                        aria-pressed={isActiveSlot}
                      >
                        <span className="text-[10px] font-bold text-slate-400 tabular-nums">
                          #{idx + 1}
                        </span>
                        <BirdPortrait type={birdType} className="h-9 w-9 sm:h-10 sm:w-10" />
                        <span className="text-[10px] font-semibold text-white">
                          {BIRD_META[birdType].name}
                        </span>
                      </button>

                      <div className="mt-1 flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveSlot(idx, -1)}
                          className="flex h-6 w-6 items-center justify-center rounded-md bg-white/10 text-slate-200 hover:bg-white/20 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                          aria-label={`Move slot ${idx + 1} left`}
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === squad.length - 1}
                          onClick={() => handleMoveSlot(idx, 1)}
                          className="flex h-6 w-6 items-center justify-center rounded-md bg-white/10 text-slate-200 hover:bg-white/20 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                          aria-label={`Move slot ${idx + 1} right`}
                        >
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onLaunch(level.id, dedupeBirdSquad(squad, slotCount))}
              className="font-display flex min-h-[54px] shrink-0 items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-amber-300 via-amber-400 to-orange-500 px-8 py-3 text-lg font-bold text-slate-950 shadow-[0_10px_24px_rgba(245,158,11,0.35)] border-b-4 border-orange-700 hover:brightness-105 active:translate-y-0.5 transition-all cursor-pointer whitespace-nowrap"
            >
              <Play className="h-5 w-5 fill-slate-950" />
              <span>Launch Level</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
