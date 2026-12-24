import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { CODE_SAMPLES, type CodeSample } from '../shared/samples.ts';

interface SampleModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectSample: (sample: CodeSample) => void;
  customSamples?: CodeSample[];
}

const CATEGORIES = ['All', 'Valid Demo', 'Syntax Error', 'Undefined Variable', 'Logic Bug'] as const;

export const SampleModal: React.FC<SampleModalProps> = ({
  isOpen,
  onClose,
  onSelectSample,
  customSamples = [],
}) => {
  const [filter, setFilter] = useState<(typeof CATEGORIES)[number]>('All');

  const allSamples = useMemo(
    () => [...customSamples, ...CODE_SAMPLES],
    [customSamples]
  );

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const filtered =
    filter === 'All'
      ? allSamples
      : allSamples.filter((sample) => sample.category === filter);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sample-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040407]/88 p-4"
    >
      <div className="relative flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#0C0C14] shadow-2xl">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-violet-400/60 to-transparent"
        />

        <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] px-6 py-4">
          <div>
            <h2 id="sample-modal-title" className="font-display text-lg font-bold text-white">
              Sample Programs for Quick Demo
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Load a beginner snippet to test FIXORA’s explanations, bug detection, and fixes.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sample modal"
            className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Category Filter Buttons */}
        <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.08] bg-[#08080F] px-6 py-3">
          {CATEGORIES.map((category) => (
            <button
              key={category}
              type="button"
              onClick={() => setFilter(category)}
              className={`whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                filter === category
                  ? 'bg-violet-600 text-white'
                  : 'border border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08] hover:text-white'
              }`}
            >
              {category}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-3 overflow-y-auto p-6 sm:grid-cols-2">
          {filtered.map((sample) => (
            <button
              key={sample.id}
              type="button"
              onClick={() => {
                onSelectSample(sample);
                onClose();
              }}
              className="flex flex-col items-start rounded-xl border border-white/10 bg-[#08080F] p-4 text-left transition-colors hover:border-violet-400/50 hover:bg-violet-500/[0.07] cursor-pointer"
            >
              <div className="flex w-full items-center justify-between gap-2 text-xs text-slate-400">
                <span className="font-semibold text-violet-300">{sample.language}</span>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    sample.category === 'Valid Demo'
                      ? 'font-medium text-emerald-300'
                      : sample.category === 'Logic Bug'
                      ? 'font-medium text-amber-300'
                      : 'font-medium text-rose-300'
                  }
                >
                  {sample.category}
                </span>
              </div>
              <h3 className="mt-1.5 font-display text-sm font-bold text-white">
                {sample.title}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                {sample.description}
              </p>
              <pre className="mt-3 w-full overflow-hidden rounded-lg border border-white/[0.06] bg-[#050509] p-2.5 font-mono text-[11px] leading-4 text-slate-300">
                <code className="line-clamp-4">{sample.code}</code>
              </pre>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
