import React from 'react';
import { AlertTriangle, Bug, CheckCircle2, Info, ShieldAlert } from 'lucide-react';
import type { CodeIssue, DebugAnalysisResult } from '../shared/types.ts';

interface DebugPanelProps {
  debugResult: DebugAnalysisResult | null;
  fallbackIssues: CodeIssue[];
  isLoading: boolean;
  onRunDebug: () => void;
  onSelectLine: (lineNumber: number) => void;
  onFixCode: () => void;
}

export const DebugPanel: React.FC<DebugPanelProps> = ({
  debugResult,
  fallbackIssues,
  isLoading,
  onRunDebug,
  onSelectLine,
  onFixCode,
}) => {
  if (isLoading) {
    return (
      <div className="space-y-4 p-5" aria-busy="true" aria-label="Loading error analysis">
        <div className="h-16 rounded-xl border border-white/[0.06] bg-white/[0.04]" />
        <div className="h-36 rounded-xl border border-white/[0.06] bg-white/[0.04]" />
        <div className="h-36 rounded-xl border border-white/[0.06] bg-white/[0.04]" />
      </div>
    );
  }

  const issues = debugResult ? debugResult.issues : fallbackIssues;
  const hasAnyData = Boolean(debugResult) || fallbackIssues.length > 0;

  if (!hasAnyData) {
    return (
      <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-300">
          <Bug className="h-6 w-6" aria-hidden="true" />
        </div>
        <h3 className="mt-4 font-display text-lg font-bold text-white">
          Error Detection & Debugging
        </h3>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-400">
          Run a bug check to spot syntax mistakes, undefined variables, indentation problems,
          and tricky logic bugs — explained without confusing compiler jargon.
        </p>
        <button
          type="button"
          onClick={onRunDebug}
          className="mt-6 rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-violet-500 cursor-pointer"
        >
          Scan for Bugs
        </button>
      </div>
    );
  }

  const errorCount = issues.filter((i) => i.severity === 'Error').length;
  const warningCount = issues.filter((i) => i.severity === 'Warning').length;
  const unverifiedCount = issues.filter((i) => i.severity === 'Unverified').length;

  return (
    <div className="space-y-5 p-5">
      {/* Status Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4">
        <div className="flex items-start gap-3">
          {issues.length === 0 ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" aria-hidden="true" />
          ) : (
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" aria-hidden="true" />
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 tabular-nums">
              <span
                className={
                  issues.length === 0 ? 'font-semibold text-emerald-300' : 'font-semibold text-rose-300'
                }
              >
                {issues.length === 0 ? 'Valid · No Confirmed Errors' : `${issues.length} Issue(s) Detected`}
              </span>
              {errorCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-rose-300">{errorCount} Error</span>
                </>
              )}
              {warningCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-300">{warningCount} Warning</span>
                </>
              )}
              {unverifiedCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-blue-300">{unverifiedCount} Runtime Check</span>
                </>
              )}
            </div>
            <p className="mt-1 text-sm text-slate-200">
              {debugResult?.summary ??
                (issues.length === 0
                  ? 'Everything looks clean and valid!'
                  : 'Review the issues below and click Fix These Issues to apply repairs.')}
            </p>
            {debugResult?.beginner_summary && (
              <p className="mt-1.5 text-xs text-violet-300">{debugResult.beginner_summary}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRunDebug}
            className="whitespace-nowrap shrink-0 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.09] cursor-pointer"
          >
            Re-scan
          </button>
          {issues.length > 0 && (
            <button
              type="button"
              onClick={onFixCode}
              className="whitespace-nowrap shrink-0 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer"
            >
              Fix These Issues
            </button>
          )}
        </div>
      </div>

      {/* Issue Cards */}
      {issues.length > 0 && (
        <div className="space-y-4">
          {issues.map((issue, idx) => {
            const severityStyles =
              issue.severity === 'Error'
                ? {
                    text: 'text-rose-300',
                    Icon: ShieldAlert,
                    label: 'Error',
                  }
                : issue.severity === 'Unverified'
                ? {
                    text: 'text-blue-300',
                    Icon: Info,
                    label: 'Needs Execution',
                  }
                : {
                    text: 'text-amber-300',
                    Icon: AlertTriangle,
                    label: 'Warning',
                  };

            const StatusIcon = severityStyles.Icon;

            return (
              <article
                key={`${issue.title}-${idx}`}
                className="space-y-3 rounded-xl border border-white/10 bg-[#08080F] p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className={`inline-flex items-center gap-1 font-semibold ${severityStyles.text}`}>
                        <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        {severityStyles.label}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span className="text-slate-400">{issue.type}</span>
                      {issue.line_number !== null && (
                        <>
                          <span aria-hidden="true" className="text-slate-600">·</span>
                          <button
                            type="button"
                            onClick={() => onSelectLine(issue.line_number!)}
                            className="font-mono font-semibold text-violet-300 hover:underline tabular-nums cursor-pointer"
                          >
                            Line {issue.line_number}
                          </button>
                        </>
                      )}
                    </div>
                    <h4 className="mt-1 font-display text-base font-bold text-white">
                      {issue.title}
                    </h4>
                  </div>
                </div>

                <p className="text-sm leading-relaxed text-slate-300">{issue.description}</p>

                <div className="rounded-lg border border-white/[0.08] bg-white/[0.03] p-3 text-xs leading-relaxed text-slate-300">
                  <span className="font-semibold text-white">Why it happens: </span>
                  {issue.why_it_happens}
                </div>

                {(issue.original_code || issue.suggested_fix) && (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <div>
                      <div className="mb-1 text-xs font-semibold text-rose-300">
                        Problematic Code
                      </div>
                      <pre className="overflow-x-auto rounded-lg border border-rose-500/20 bg-[#050509] p-2.5 font-mono text-xs text-rose-300">
                        <code>{issue.original_code || '(missing syntax)'}</code>
                      </pre>
                    </div>
                    <div>
                      <div className="mb-1 text-xs font-semibold text-emerald-300">
                        Corrected Code
                      </div>
                      <pre className="overflow-x-auto rounded-lg border border-emerald-500/20 bg-[#050509] p-2.5 font-mono text-xs text-emerald-300">
                        <code>{issue.suggested_fix || '(remove or adjust line)'}</code>
                      </pre>
                    </div>
                  </div>
                )}

                <p className="text-xs leading-relaxed text-slate-400">
                  <span className="font-semibold text-slate-200">How the fix works: </span>
                  {issue.reason}
                </p>

                {issue.humor_note && (
                  <p className="border-t border-white/[0.06] pt-2.5 text-xs italic text-violet-300">
                    {issue.humor_note}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}

      <p className="border-t border-white/[0.08] pt-3 text-xs text-slate-500">
        {debugResult?.execution_caveat ??
          'Note: FIXORA performs static AI analysis without executing your code in a live compiler or sandbox.'}
      </p>
    </div>
  );
};
