import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, Compass, Flame, Shield, Sparkles } from 'lucide-react';
import { HeroProfile } from '../types/game';
import { STRAINS } from '../data/tomes';

interface StoryIntroModalProps {
  profile: HeroProfile;
  touchMode: boolean;
  onComplete: () => void;
}

export const StoryIntroModal: React.FC<StoryIntroModalProps> = ({
  profile,
  touchMode,
  onComplete,
}) => {
  const [sceneIdx, setSceneIdx] = useState(0);

  const strainName = STRAINS.find((x) => x.id === profile.strain)?.name ?? 'Unknown';
  const scenes = [
    {
      eyebrow: 'The Genesis blast',
      heading: 'You came back',
      body: 'The Genesis core went into you. Your heart stopped, and then it started again. The light is still inside you.',
      accent: '#38bdf8',
      icon: Sparkles,
      tag: `Your strain: ${strainName}`,
    },
    {
      eyebrow: 'Hours later',
      heading: `${profile.name} wakes up`,
      body: 'You wake in your own bed. Jules found you outside the lab and brought you home. Thorne says the power will grow, and that others were hit too.',
      accent: '#f59e0b',
      icon: Flame,
      tag: 'Talk to Marcus at the gold marker',
    },
    {
      eyebrow: 'How to grow',
      heading: 'Stop crime, get stronger',
      body: 'Stop street crimes for XP. Points unlock new powers. Story missions open new tomes (max 3).',
      accent: '#10b981',
      icon: Shield,
      tag: 'Grey Lv = easy · Yellow = fair · Orange = hard · Red = deadly',
    },
  ];

  const current = scenes[sceneIdx];
  const Icon = current.icon;
  const isLast = sceneIdx === scenes.length - 1;

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-[#060a14]/80 p-3 sm:items-center sm:p-6">
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0b111e] shadow-2xl">
        {/* Top Progress Header */}
        <div className="flex items-center justify-between border-b border-white/10 bg-[#080d17] px-5 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15"
              style={{ backgroundColor: `${current.accent}22`, color: current.accent }}
            >
              <Icon className="h-4 w-4" />
            </div>
            <span
              className="text-[11px] font-bold uppercase tracking-wider"
              style={{ color: current.accent }}
            >
              {current.eyebrow}
            </span>
          </div>

          <button
            type="button"
            onClick={onComplete}
            className="text-xs font-semibold text-slate-400 hover:text-white transition-colors"
          >
            Skip
          </button>
        </div>

        {/* Narrative Body */}
        <div className="overflow-y-auto px-5 py-6 sm:px-8 sm:py-8">
          <h2 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            {current.heading}
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-slate-200 sm:text-base sm:leading-relaxed">
            {current.body}
          </p>

          <div
            className="mt-5 rounded-lg border px-4 py-3 text-xs font-semibold"
            style={{
              borderColor: `${current.accent}45`,
              backgroundColor: `${current.accent}14`,
              color: '#f8fafc',
            }}
          >
            {current.tag}
          </div>

          {/* Scene Dots */}
          <div className="mt-6 flex items-center gap-2">
            {scenes.map((_, idx) => (
              <span
                key={idx}
                className={`h-1.5 rounded-full transition-all ${
                  idx === sceneIdx
                    ? 'w-8 bg-amber-400'
                    : idx < sceneIdx
                      ? 'w-4 bg-amber-400/50'
                      : 'w-4 bg-slate-700'
                }`}
              />
            ))}
            <span className="ml-2 font-mono-num text-[11px] text-slate-400">
            </span>
          </div>
        </div>

        {/* Footer Controls */}
        <div className="flex items-center justify-between border-t border-white/10 bg-[#080d17] px-5 py-4 sm:px-6">
          <button
            type="button"
            disabled={sceneIdx === 0}
            onClick={() => setSceneIdx((i) => Math.max(0, i - 1))}
            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-4 py-3 text-sm font-semibold text-slate-300 disabled:opacity-35 hover:bg-white/10 hover:text-white transition-colors"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>Back</span>
          </button>

          {!isLast ? (
            <button
              type="button"
              onClick={() => setSceneIdx((i) => Math.min(scenes.length - 1, i + 1))}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400 px-6 py-3 font-display text-sm font-bold text-slate-950 hover:bg-cyan-300 transition-colors"
            >
              <span>Next</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onComplete}
              className="inline-flex items-center gap-2 rounded-lg bg-amber-400 px-6 py-3 font-display text-sm font-bold text-slate-950 hover:bg-amber-300 transition-colors"
            >
              <Compass className="h-4 w-4" />
              <span>Let’s go</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
