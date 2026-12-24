import React, { useState } from 'react';
import { ArrowUpRight, Bug, Lightbulb, Sparkles, Wrench } from 'lucide-react';

interface HeroCodeVisualProps {
  onTryInStudio: () => void;
}

type PreviewPerspective = 'understand' | 'debug' | 'fix';

const PREVIEW_SCENES: Record<
  PreviewPerspective,
  {
    label: string;
    fileName: string;
    highlightLine: number;
    badgeText: string;
    insightTitle: string;
    insightBody: string;
    codeDiffNote: string;
  }
> = {
  understand: {
    label: 'Understand',
    fileName: 'countdown.py',
    highlightLine: 3,
    badgeText: 'Plain-English Walkthrough',
    insightTitle: 'Line 3 controls when the countdown stops',
    insightBody:
      'Think of a while-loop like checking a fuel gauge before each mile. As long as count stays above 1, Python repeats the print and subtracts 1.',
    codeDiffNote: 'Expected output: T-minus 5, 4, 3, 2, Liftoff!',
  },
  debug: {
    label: 'Detect Bug',
    fileName: 'countdown.py',
    highlightLine: 3,
    badgeText: 'Logic Bug Spotted · Line 3',
    insightTitle: 'Off-by-one condition skips printing 1',
    insightBody:
      'Because the condition checks count > 1 instead of count >= 1, the loop stops early right before printing "T-minus 1".',
    codeDiffNote: 'Impact: Countdown jumps straight from 2 to Liftoff!',
  },
  fix: {
    label: 'Smart Fix',
    fileName: 'countdown.py',
    highlightLine: 3,
    badgeText: 'Clean Fix Applied',
    insightTitle: 'Adjust boundary to count >= 1',
    insightBody:
      'Changing > to >= keeps your original loop design intact while guaranteeing every step from 5 down to 1 prints in order.',
    codeDiffNote: '+ while count >= 1:  (intended logic preserved)',
  },
};

const CODE_LINES = [
  { num: 1, tokens: [{ text: 'count', cls: 'text-slate-100' }, { text: ' = ', cls: 'text-blue-400' }, { text: '5', cls: 'text-amber-300' }] },
  { num: 2, tokens: [{ text: '', cls: '' }] },
  {
    num: 3,
    tokens: [
      { text: 'while', cls: 'text-violet-300' },
      { text: ' count ', cls: 'text-slate-100' },
      { text: '>', cls: 'text-rose-400 font-semibold' },
      { text: ' ', cls: '' },
      { text: '1', cls: 'text-amber-300' },
      { text: ':', cls: 'text-slate-400' },
    ],
  },
  {
    num: 4,
    tokens: [
      { text: '    print', cls: 'text-blue-300' },
      { text: '(', cls: 'text-slate-400' },
      { text: '"T-minus"', cls: 'text-emerald-300' },
      { text: ', count)', cls: 'text-slate-200' },
    ],
  },
  {
    num: 5,
    tokens: [
      { text: '    count', cls: 'text-slate-100' },
      { text: ' = ', cls: 'text-blue-400' },
      { text: 'count - ', cls: 'text-slate-200' },
      { text: '1', cls: 'text-amber-300' },
    ],
  },
  {
    num: 6,
    tokens: [
      { text: 'print', cls: 'text-blue-300' },
      { text: '(', cls: 'text-slate-400' },
      { text: '"Liftoff!"', cls: 'text-emerald-300' },
      { text: ')', cls: 'text-slate-400' },
    ],
  },
];

export const HeroCodeVisual: React.FC<HeroCodeVisualProps> = ({ onTryInStudio }) => {
  const [scene, setScene] = useState<PreviewPerspective>('understand');
  const active = PREVIEW_SCENES[scene];

  return (
    <div className="relative mx-auto mt-12 w-full max-w-5xl">
      {/* Ambient Violet Backdrop Halo */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-10 -bottom-6 rounded-[40px] sm:-inset-x-12 sm:-top-12 sm:-bottom-8"
        style={{
          background:
            'radial-gradient(ellipse 68% 58% at 50% 35%, rgba(124, 58, 237, 0.24) 0%, rgba(99, 102, 241, 0.08) 55%, transparent 78%)',
        }}
      />

      {/* Cinematic Dark Glass Console Frame */}
      <div className="relative overflow-hidden rounded-2xl border border-white/12 bg-[#0A0A12]/95 shadow-[0_30px_90px_-20px_rgba(6,6,10,0.95),0_0_60px_-20px_rgba(124,58,237,0.35)]">
        {/* Top Luminous Hairline */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-12 top-0 h-px bg-gradient-to-r from-transparent via-violet-400/70 to-transparent"
        />

        {/* Console Chrome Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-white/[0.02] px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="font-mono text-xs font-medium text-slate-300">
              {active.fileName}
            </span>
            <span className="text-xs text-slate-500">Python · Static Walkthrough</span>
          </div>

          <div
            role="tablist"
            aria-label="Preview analysis mode"
            className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#06060A] p-1"
          >
            {(
              [
                { id: 'understand', label: 'Understand', Icon: Lightbulb },
                { id: 'debug', label: 'Detect Bug', Icon: Bug },
                { id: 'fix', label: 'Smart Fix', Icon: Wrench },
              ] as const
            ).map(({ id, label, Icon }) => {
              const selected = scene === id;
              return (
                <button
                  key={id}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  onClick={() => setScene(id)}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    selected
                      ? 'bg-violet-600/90 text-white'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-3 w-3" aria-hidden="true" />
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Split Code + Intelligence Grid */}
        <div className="grid grid-cols-1 divide-y divide-white/[0.08] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
          {/* Left: Scanning Code Pane */}
          <div className="relative overflow-hidden bg-[#08080F] p-5 sm:p-6 lg:col-span-6">
            {/* Animated Vertical Code Scan Beam */}
            <div
              aria-hidden="true"
              className="animate-fixora-scan pointer-events-none absolute inset-x-0 top-3 h-12 bg-gradient-to-b from-transparent via-violet-500/15 to-transparent border-b border-violet-400/25"
            />

            <div className="space-y-1.5 font-mono text-[13px] leading-6">
              {CODE_LINES.map((line) => {
                const isFocus = line.num === active.highlightLine;
                const displayTokens =
                  scene === 'fix' && line.num === 3
                    ? [
                        { text: 'while', cls: 'text-violet-300' },
                        { text: ' count ', cls: 'text-slate-100' },
                        { text: '>=', cls: 'text-emerald-400 font-semibold' },
                        { text: ' ', cls: '' },
                        { text: '1', cls: 'text-amber-300' },
                        { text: ':', cls: 'text-slate-400' },
                      ]
                    : line.tokens;

                return (
                  <div
                    key={line.num}
                    className={`flex items-center rounded-md px-2.5 py-0.5 transition-colors ${
                      isFocus
                        ? scene === 'debug'
                          ? 'bg-rose-500/15 ring-1 ring-rose-500/30'
                          : scene === 'fix'
                          ? 'bg-emerald-500/12 ring-1 ring-emerald-500/30'
                          : 'bg-violet-500/15 ring-1 ring-violet-400/30'
                        : ''
                    }`}
                  >
                    <span className="w-7 shrink-0 select-none text-xs text-slate-500 tabular-nums">
                      {line.num}
                    </span>
                    <span className="whitespace-pre">
                      {displayTokens.map((tok, idx) => (
                        <span key={idx} className={tok.cls}>
                          {tok.text}
                        </span>
                      ))}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Live Insight Pane */}
          <div className="flex flex-col justify-between bg-[#0C0C16]/80 p-5 text-left sm:p-6 lg:col-span-6">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-violet-300">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{active.badgeText}</span>
              </div>
              <h3 className="mt-2 font-display text-lg font-bold text-white">
                {active.insightTitle}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">
                {active.insightBody}
              </p>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-4">
              <code className="font-mono text-xs text-emerald-300">
                {active.codeDiffNote}
              </code>
              <button
                type="button"
                onClick={onTryInStudio}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-300 transition-colors hover:text-white cursor-pointer"
              >
                Open Live Studio
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
