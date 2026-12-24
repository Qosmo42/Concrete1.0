import React, { useState } from 'react';
import {
  BookmarkCheck,
  BookmarkPlus,
  ChevronDown,
  ChevronRight,
  Lightbulb,
  Terminal,
} from 'lucide-react';
import type { CodeAnalysisResult } from '../shared/types.ts';

interface ExplanationPanelProps {
  analysis: CodeAnalysisResult | null;
  isLoading: boolean;
  activeLine: number | null;
  canSaveToCloud: boolean;
  isSavingCloud: boolean;
  isSavedCloud: boolean;
  onSaveToCloud: () => void;
  onSelectLine: (lineNumber: number) => void;
  onExplainConceptTopic: (topic: string) => void;
  onAnalyze: () => void;
  onOpenSamples: () => void;
}

export const ExplanationPanel: React.FC<ExplanationPanelProps> = ({
  analysis,
  isLoading,
  activeLine,
  canSaveToCloud,
  isSavingCloud,
  isSavedCloud,
  onSaveToCloud,
  onSelectLine,
  onExplainConceptTopic,
  onAnalyze,
  onOpenSamples,
}) => {
  const [collapsedLines, setCollapsedLines] = useState<Record<number, boolean>>({});

  if (isLoading) {
    return (
      <div className="space-y-4 p-5" aria-busy="true" aria-label="Loading explanation">
        <div className="h-20 rounded-xl border border-white/[0.06] bg-white/[0.04]" />
        <div className="h-14 rounded-xl border border-white/[0.06] bg-white/[0.04]" />
        <div className="space-y-2.5">
          <div className="h-24 rounded-xl border border-white/[0.06] bg-white/[0.04]" />
          <div className="h-24 rounded-xl border border-white/[0.06] bg-white/[0.04]" />
          <div className="h-24 rounded-xl border border-white/[0.06] bg-white/[0.04]" />
        </div>
      </div>
    );
  }

  if (!analysis) {
    return (
      <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-violet-500/30 bg-violet-500/10 text-violet-300">
          <Lightbulb className="h-6 w-6" aria-hidden="true" />
        </div>
        <h3 className="mt-4 font-display text-lg font-bold text-white">
          Ready to translate code into plain English
        </h3>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-400">
          Click <strong className="font-semibold text-slate-100">Analyze Code</strong> or{' '}
          <strong className="font-semibold text-slate-100">Explain Code</strong> to get a
          line-by-line walkthrough, real-world analogies, expected output, and a quick sanity check
          for bugs.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onAnalyze}
            className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-violet-500 cursor-pointer"
          >
            Analyze Current Code
          </button>
          <button
            type="button"
            onClick={onOpenSamples}
            className="rounded-lg border border-white/10 bg-white/[0.04] px-4 py-2 text-sm font-medium text-slate-200 transition-colors hover:bg-white/[0.08] cursor-pointer"
          >
            Browse Samples
          </button>
        </div>
      </div>
    );
  }

  const toggleLine = (idx: number) => {
    setCollapsedLines((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  return (
    <div className="space-y-6 p-5">
      {/* Program Overview */}
      <section
        aria-labelledby="overview-heading"
        className="rounded-xl border border-white/10 bg-white/[0.03] p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="overview-heading" className="font-display text-base font-bold text-white">
            Program Overview
          </h3>
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-400 tabular-nums">
              {analysis.language} · {analysis.line_explanations.length} explained steps
            </span>
            {canSaveToCloud && (
              <button
                type="button"
                onClick={onSaveToCloud}
                disabled={isSavingCloud || isSavedCloud}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  isSavedCloud
                    ? 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                    : 'border border-white/12 bg-white/[0.05] text-slate-200 hover:bg-white/10'
                }`}
              >
                {isSavedCloud ? (
                  <>
                    <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Saved to Cloud
                  </>
                ) : (
                  <>
                    <BookmarkPlus className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
                    {isSavingCloud ? 'Saving...' : 'Save Snippet'}
                  </>
                )}
              </button>
            )}
          </div>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-slate-300">
          {analysis.program_overview}
        </p>
        {analysis.beginner_summary && (
          <p className="mt-3 border-t border-white/[0.08] pt-3 text-sm leading-relaxed text-violet-200">
            {analysis.beginner_summary}
          </p>
        )}
      </section>

      {/* Expected Output & Concepts Used */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section
          aria-labelledby="output-heading"
          className="rounded-xl border border-white/10 bg-[#08080F] p-4"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
            <Terminal className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            <h3 id="output-heading" className="font-display text-sm font-bold text-white">
              Expected Output
            </h3>
          </div>
          <pre className="mt-2.5 overflow-x-auto whitespace-pre-wrap rounded-lg border border-white/[0.06] bg-[#050509] p-3 font-mono text-xs leading-relaxed text-emerald-300">
            {analysis.expected_output}
          </pre>
        </section>

        <section
          aria-labelledby="concepts-heading"
          className="rounded-xl border border-white/10 bg-[#08080F] p-4"
        >
          <h3 id="concepts-heading" className="font-display text-sm font-bold text-white">
            Concepts Used
          </h3>
          {analysis.concepts_used.length > 0 ? (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {analysis.concepts_used.map((concept) => (
                <button
                  key={concept}
                  type="button"
                  onClick={() => onExplainConceptTopic(concept)}
                  className="rounded-lg border border-violet-500/25 bg-violet-500/10 px-2.5 py-1 text-xs font-medium text-violet-200 transition-colors hover:border-violet-400/50 hover:bg-violet-500/20 hover:text-white cursor-pointer"
                >
                  {concept}
                </button>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-400">
              Core syntax and program structure.
            </p>
          )}
          <p className="mt-3 text-xs text-slate-500">
            Click any concept above to open a beginner lesson on it.
          </p>
        </section>
      </div>

      {/* Line-by-Line Explanation */}
      <section aria-labelledby="lines-heading" className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 id="lines-heading" className="font-display text-base font-bold text-white">
            Line-by-Line Explanation
          </h3>
          <span className="text-xs text-slate-400">
            Click a line to highlight it in the editor
          </span>
        </div>

        <div className="space-y-2.5">
          {analysis.line_explanations.map((item, idx) => {
            const isCollapsed = Boolean(collapsedLines[idx]);
            const isActive = activeLine === item.line_number;

            return (
              <div
                key={`${item.line_number}-${idx}`}
                className={`rounded-xl border transition-colors ${
                  isActive
                    ? 'border-violet-500/60 bg-violet-500/[0.08]'
                    : 'border-white/10 bg-[#08080F] hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => onSelectLine(item.line_number)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
                  >
                    <span className="shrink-0 font-mono text-xs font-semibold text-violet-300 tabular-nums">
                      Line {item.line_number}
                    </span>
                    <code className="truncate font-mono text-xs text-slate-200">
                      {item.code || '(blank or block)'}
                    </code>
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="hidden sm:inline text-xs text-slate-400">
                      {item.concept}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleLine(idx)}
                      aria-expanded={!isCollapsed}
                      aria-label={`Toggle details for line ${item.line_number}`}
                      className="rounded-md p-1 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
                    >
                      {isCollapsed ? (
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {!isCollapsed && (
                  <div className="border-t border-white/[0.06] px-4 py-3 text-sm leading-relaxed text-slate-300">
                    <p>{item.explanation}</p>
                    {item.analogy && (
                      <p className="mt-2 text-xs leading-relaxed text-amber-300/90">
                        Analogy: {item.analogy}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {analysis.execution_note && (
        <p className="border-t border-white/[0.08] pt-3 text-xs text-slate-500">
          {analysis.execution_note}
        </p>
      )}
    </div>
  );
};
