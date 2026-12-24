import React, { useLayoutEffect, useMemo, useRef } from 'react';
import Prism from 'prismjs';
import 'prismjs/components/prism-clike';
import 'prismjs/components/prism-c';
import 'prismjs/components/prism-cpp';
import 'prismjs/components/prism-css';
import 'prismjs/components/prism-java';
import 'prismjs/components/prism-javascript';
import 'prismjs/components/prism-markup';
import 'prismjs/components/prism-python';
import 'prismjs/components/prism-typescript';
import {
  BookOpen,
  Check,
  Copy,
  FileCode2,
  Play,
  Sparkles,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  computeClosingBraceOutdent,
  computeEnterIndent,
  computeSmartBackspace,
  computeTabIndent,
  getIndentSize,
  type EditResult,
} from '../shared/indentation.ts';
import { SUPPORTED_LANGUAGES, type SupportedLanguage } from '../shared/types.ts';

interface CodeEditorProps {
  code: string;
  language: SupportedLanguage;
  activeLine: number | null;
  errorLines: number[];
  isLoading: boolean;
  loadingAction: 'explain' | 'debug' | 'fix' | null;
  onCodeChange: (nextCode: string) => void;
  onLanguageChange: (nextLanguage: SupportedLanguage) => void;
  onAnalyze: () => void;
  onExplain: () => void;
  onFix: () => void;
  onOpenConcept: () => void;
  onOpenSamples: () => void;
  onClear: () => void;
}

const PRISM_LANG_MAP: Record<SupportedLanguage, string> = {
  Python: 'python',
  Java: 'java',
  C: 'c',
  'C++': 'cpp',
  JavaScript: 'javascript',
  TypeScript: 'typescript',
  HTML: 'markup',
  CSS: 'css',
};

export const CodeEditor: React.FC<CodeEditorProps> = ({
  code,
  language,
  activeLine,
  errorLines,
  isLoading,
  loadingAction,
  onCodeChange,
  onLanguageChange,
  onAnalyze,
  onExplain,
  onFix,
  onOpenConcept,
  onOpenSamples,
  onClear,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const pendingSelectionRef = useRef<{ start: number; end: number } | null>(null);
  const [copied, setCopied] = React.useState(false);

  const indentSize = useMemo(() => getIndentSize(language), [language]);
  const tabClass = indentSize === 4 ? 'code-tab-4' : 'code-tab-2';

  const lines = useMemo(() => {
    const split = code.split('\n');
    return split.length > 0 ? split : [''];
  }, [code]);

  const highlightedHtml = useMemo(() => {
    const prismKey = PRISM_LANG_MAP[language] || 'javascript';
    const grammar = Prism.languages[prismKey] || Prism.languages.javascript;
    const safeCode = code.endsWith('\n') ? `${code} ` : code;
    if (!safeCode) return '';
    return Prism.highlight(safeCode, grammar, prismKey);
  }, [code, language]);

  useLayoutEffect(() => {
    const pending = pendingSelectionRef.current;
    if (pending && textareaRef.current) {
      pendingSelectionRef.current = null;
      textareaRef.current.selectionStart = pending.start;
      textareaRef.current.selectionEnd = pending.end;
      handleScroll();
    }
  });

  const applyEdit = (result: EditResult) => {
    pendingSelectionRef.current = {
      start: result.selectionStart,
      end: result.selectionEnd,
    };
    onCodeChange(result.code);
  };

  const handleScroll = () => {
    if (!textareaRef.current) return;
    const { scrollTop, scrollLeft } = textareaRef.current;
    if (preRef.current) {
      preRef.current.scrollTop = scrollTop;
      preRef.current.scrollLeft = scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = scrollTop;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;

    const target = e.currentTarget;
    const start = target.selectionStart;
    const end = target.selectionEnd;

    if (e.key === 'Tab') {
      e.preventDefault();
      applyEdit(computeTabIndent(code, start, end, indentSize, e.shiftKey));
      return;
    }

    if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      applyEdit(computeEnterIndent(code, start, end, language));
      return;
    }

    if (e.key === 'Backspace' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const dedented = computeSmartBackspace(code, start, end, indentSize);
      if (dedented) {
        e.preventDefault();
        applyEdit(dedented);
      }
      return;
    }

    if (e.key === '}' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const outdented = computeClosingBraceOutdent(code, start, end, language, e.key);
      if (outdented) {
        e.preventDefault();
        applyEdit(outdented);
      }
    }
  };

  const handleCopy = async () => {
    if (!code.trim()) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const errorSet = useMemo(() => new Set(errorLines), [errorLines]);

  return (
    <section
      aria-label="Code editor studio"
      className="flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#0B0B13]"
    >
      {/* Studio Editor Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-[#10101B] px-4 py-3">
        <div className="flex items-center gap-3">
          <label htmlFor="language-select" className="text-xs font-medium text-slate-400">
            Language
          </label>
          <select
            id="language-select"
            aria-label="Programming language"
            value={language}
            onChange={(e) => onLanguageChange(e.target.value as SupportedLanguage)}
            className="rounded-lg border border-white/12 bg-[#07070D] px-3 py-1.5 text-sm font-medium text-slate-100 focus:border-violet-500 focus:outline-none cursor-pointer"
          >
            {SUPPORTED_LANGUAGES.map((lang) => (
              <option key={lang} value={lang} className="bg-[#0B0B13] text-slate-100">
                {lang}
              </option>
            ))}
          </select>
          <span className="hidden sm:inline font-mono text-xs text-slate-500 tabular-nums">
            {lines.length} {lines.length === 1 ? 'line' : 'lines'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenSamples}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:border-violet-400/40 hover:bg-violet-500/10 hover:text-white cursor-pointer"
          >
            <FileCode2 className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
            Samples
          </button>
          <button
            type="button"
            onClick={handleCopy}
            disabled={!code.trim()}
            aria-label="Copy editor code"
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-white/[0.08] hover:text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                Copy
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onClear}
            disabled={!code}
            aria-label="Clear Code"
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-200 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Clear Code
          </button>
        </div>
      </div>

      {/* High-Contrast Obsidian Syntax-Highlighted Canvas */}
      <div className="relative flex h-[280px] sm:h-[430px] bg-[#07070D]">
        {/* Line Numbers Gutter */}
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="w-12 shrink-0 select-none overflow-hidden border-r border-white/[0.06] bg-[#050509] py-4 text-right font-mono text-[13px] leading-6 tabular-nums"
        >
          {lines.map((_, idx) => {
            const lineNum = idx + 1;
            const isHighlighted = activeLine === lineNum;
            const hasError = errorSet.has(lineNum);
            return (
              <div
                key={lineNum}
                className={`px-2.5 transition-colors ${
                  hasError
                    ? 'bg-rose-500/20 text-rose-300 font-semibold'
                    : isHighlighted
                    ? 'bg-violet-500/25 text-violet-200 font-semibold'
                    : 'text-slate-600'
                }`}
              >
                {lineNum}
              </div>
            );
          })}
        </div>

        {/* Synchronized Highlight Layer + Accessible Textarea */}
        <div className="relative flex-1 overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden py-4"
          >
            {lines.map((_, idx) => {
              const lineNum = idx + 1;
              const isHighlighted = activeLine === lineNum;
              const hasError = errorSet.has(lineNum);
              return (
                <div
                  key={lineNum}
                  className={`h-6 w-full ${
                    hasError
                      ? 'bg-rose-500/12'
                      : isHighlighted
                      ? 'bg-violet-500/15'
                      : ''
                  }`}
                />
              );
            })}
          </div>

          <pre
            ref={preRef}
            aria-hidden="true"
            className={`code-highlight-layer ${tabClass} pointer-events-none absolute inset-0 m-0 box-border overflow-hidden whitespace-pre p-4 font-mono text-[13px] leading-6`}
          >
            <code dangerouslySetInnerHTML={{ __html: highlightedHtml }} />
          </pre>

          <textarea
            ref={textareaRef}
            aria-label="Source code editor"
            value={code}
            onChange={(e) => onCodeChange(e.target.value)}
            onScroll={handleScroll}
            onKeyDown={handleKeyDown}
            wrap="off"
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            placeholder={`Paste or type your ${language} code here...`}
            className={`code-editor-input ${tabClass} relative z-10 box-border h-full w-full resize-none overflow-auto whitespace-pre bg-transparent p-4 font-mono text-[13px] leading-6 text-transparent caret-violet-400 placeholder:text-slate-600 focus:outline-none selection:bg-violet-500/35`}
          />
        </div>
      </div>

      {/* Primary Action Controls */}
      <div className="flex flex-col gap-2 border-t border-white/[0.08] bg-[#10101B] px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
          <button
            type="button"
            onClick={onAnalyze}
            disabled={isLoading}
            className="col-span-2 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white shadow-[0_0_20px_-6px_rgba(124,58,237,0.85)] transition-colors hover:bg-violet-500 disabled:opacity-60 disabled:cursor-not-allowed sm:col-span-1 cursor-pointer"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            {loadingAction === 'explain' ? 'Analyzing...' : 'Analyze Code'}
          </button>

          <button
            type="button"
            onClick={onExplain}
            disabled={isLoading}
            className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-white/[0.09] hover:text-white disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
            Explain Code
          </button>

          <button
            type="button"
            onClick={onFix}
            disabled={isLoading}
            className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-white/[0.09] hover:text-white disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            <Wrench className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            {loadingAction === 'fix' ? 'Fixing...' : 'Fix My Code'}
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenConcept}
          className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-violet-500/30 bg-violet-500/10 px-3 py-2 text-xs font-medium text-violet-200 transition-colors hover:bg-violet-500/20 hover:text-white cursor-pointer"
        >
          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
          Explain Concept
        </button>
      </div>
    </section>
  );
};
