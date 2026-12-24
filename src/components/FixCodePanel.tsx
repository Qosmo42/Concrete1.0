import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, Copy, Sparkles, Wrench } from 'lucide-react';
import { computeLineDiff, summarizeDiff } from '../shared/diff.ts';
import type { FixCodeResult, FixMode } from '../shared/types.ts';

interface FixCodePanelProps {
  fixResult: FixCodeResult | null;
  fixMode: FixMode;
  isLoading: boolean;
  onModeChange: (mode: FixMode) => void;
  onRunFix: (mode: FixMode) => void;
  onApplyToEditor: (correctedCode: string) => void;
}

export const FixCodePanel: React.FC<FixCodePanelProps> = ({
  fixResult,
  fixMode,
  isLoading,
  onModeChange,
  onRunFix,
  onApplyToEditor,
}) => {
  const [viewType, setViewType] = useState<'diff' | 'clean'>('diff');
  const [copied, setCopied] = useState(false);

  const diffLines = useMemo(() => {
    if (!fixResult) return [];
    return computeLineDiff(fixResult.original_code, fixResult.corrected_code);
  }, [fixResult]);

  const diffStats = useMemo(() => summarizeDiff(diffLines), [diffLines]);

  const handleCopy = async () => {
    if (!fixResult?.corrected_code) return;
    try {
      await navigator.clipboard.writeText(fixResult.corrected_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-5 p-5">
      {/* Mode & Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
        <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#07070D] p-1">
          <button
            type="button"
            onClick={() => {
              onModeChange('beginner');
              if (fixResult) onRunFix('beginner');
            }}
            className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              fixMode === 'beginner'
                ? 'bg-violet-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Beginner Mode
          </button>
          <button
            type="button"
            onClick={() => {
              onModeChange('smart');
              if (fixResult) onRunFix('smart');
            }}
            className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              fixMode === 'smart'
                ? 'bg-violet-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Smart Mode
          </button>
        </div>

        <button
          type="button"
          onClick={() => onRunFix(fixMode)}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-60 cursor-pointer"
        >
          <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
          {isLoading
            ? 'Generating Fix...'
            : `Fix My Code (${fixMode === 'beginner' ? 'Beginner' : 'Smart'})`}
        </button>
      </div>

      {isLoading && (
        <div className="space-y-3" aria-busy="true" aria-label="Generating fixed code">
          <div className="h-16 rounded-xl border border-white/[0.06] bg-white/[0.04]" />
          <div className="h-48 rounded-xl border border-white/[0.06] bg-white/[0.04]" />
        </div>
      )}

      {!isLoading && !fixResult && (
        <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-300">
            <Sparkles className="h-6 w-6" aria-hidden="true" />
          </div>
          <h3 className="mt-4 font-display text-lg font-bold text-white">
            Fix & Improve Your Code
          </h3>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-400">
            Choose <strong className="text-slate-100">Beginner Mode</strong> for simple, easy-to-trace
            code or <strong className="text-slate-100">Smart Mode</strong> for cleaner best practices.
            Your intended logic stays intact.
          </p>
        </div>
      )}

      {!isLoading && fixResult && (
        <div className="space-y-5">
          {/* Summary */}
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
              <span className="font-semibold text-emerald-300">
                {fixResult.mode === 'beginner' ? 'Beginner Mode Applied' : 'Smart Mode Applied'}
              </span>
              <span className="font-mono tabular-nums">
                +{diffStats.added} added · -{diffStats.removed} removed
              </span>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-slate-200">{fixResult.summary}</p>
            <p className="mt-2 text-xs text-slate-400">{fixResult.logic_preserved_note}</p>
          </div>

          {/* Comparison / Clean View Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#07070D] p-1">
              <button
                type="button"
                onClick={() => setViewType('diff')}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1 text-xs font-medium cursor-pointer ${
                  viewType === 'diff'
                    ? 'bg-white/12 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                Compare Original vs Fixed
              </button>
              <button
                type="button"
                onClick={() => setViewType('clean')}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1 text-xs font-medium cursor-pointer ${
                  viewType === 'clean'
                    ? 'bg-white/12 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                Corrected Code Only
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.09] cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                    Copied Fix
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    Copy Corrected Code
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => onApplyToEditor(fixResult.corrected_code)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 cursor-pointer"
              >
                Apply to Editor
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Code Diff or Clean Output */}
          {viewType === 'diff' ? (
            <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#050509] py-2 font-mono text-xs leading-6">
              {diffLines.map((line, idx) => {
                const rowStyle =
                  line.type === 'added'
                    ? 'bg-emerald-500/15 text-emerald-200'
                    : line.type === 'removed'
                    ? 'bg-rose-500/15 text-rose-200'
                    : 'text-slate-300';
                const prefix = line.type === 'added' ? '+' : line.type === 'removed' ? '-' : ' ';

                return (
                  <div key={idx} className={`flex px-3 ${rowStyle}`}>
                    <span className="w-8 shrink-0 select-none pr-2 text-right text-slate-600 tabular-nums">
                      {line.oldLineNumber ?? ''}
                    </span>
                    <span className="w-8 shrink-0 select-none pr-3 text-right text-slate-600 tabular-nums">
                      {line.newLineNumber ?? ''}
                    </span>
                    <span className="w-4 shrink-0 select-none font-bold">{prefix}</span>
                    <span className="whitespace-pre">{line.content}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <pre className="overflow-x-auto rounded-xl border border-white/10 bg-[#050509] p-4 font-mono text-xs leading-6 text-slate-100">
              <code>{fixResult.corrected_code}</code>
            </pre>
          )}

          {/* Modifications List */}
          {fixResult.modifications.length > 0 && (
            <section aria-labelledby="mods-heading" className="space-y-2.5">
              <h4 id="mods-heading" className="font-display text-sm font-bold text-white">
                What Changed & Why
              </h4>
              <div className="space-y-2">
                {fixResult.modifications.map((mod, idx) => (
                  <div
                    key={`${mod.title}-${idx}`}
                    className="rounded-xl border border-white/10 bg-[#08080F] p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-white">{mod.title}</span>
                      <span className="font-mono text-xs text-violet-300 tabular-nums">
                        {mod.line_range}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-400">
                      {mod.explanation}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
