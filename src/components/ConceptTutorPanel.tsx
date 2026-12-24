import React, { useState } from 'react';
import { BookOpen, Eye, HelpCircle, Search } from 'lucide-react';
import { CONCEPT_TOPICS } from '../shared/samples.ts';
import type { ConceptTutorResult, SupportedLanguage } from '../shared/types.ts';

interface ConceptTutorPanelProps {
  language: SupportedLanguage;
  conceptResult: ConceptTutorResult | null;
  isLoading: boolean;
  onAskConcept: (topic: string) => void;
  onLoadExampleToEditor: (code: string) => void;
}

export const ConceptTutorPanel: React.FC<ConceptTutorPanelProps> = ({
  language,
  conceptResult,
  isLoading,
  onAskConcept,
  onLoadExampleToEditor,
}) => {
  const [topicInput, setTopicInput] = useState('');
  const [showHint, setShowHint] = useState(false);
  const [showAnswer, setShowAnswer] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!topicInput.trim()) return;
    setShowHint(false);
    setShowAnswer(false);
    onAskConcept(topicInput.trim());
  };

  const handleQuickTopic = (topic: string) => {
    setTopicInput(topic);
    setShowHint(false);
    setShowAnswer(false);
    onAskConcept(topic);
  };

  return (
    <div className="space-y-5 p-5">
      {/* Concept Search Form */}
      <form onSubmit={handleSubmit} className="space-y-3">
        <label htmlFor="concept-topic-input" className="block text-xs font-semibold text-slate-300">
          Ask about any programming concept ({language} examples)
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <input
              id="concept-topic-input"
              type="text"
              value={topicInput}
              onChange={(e) => setTopicInput(e.target.value)}
              placeholder="e.g., Loops, Recursion, Pointers, Dictionaries..."
              className="w-full rounded-lg border border-white/10 bg-[#07070D] py-2 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={isLoading || !topicInput.trim()}
            className="whitespace-nowrap shrink-0 rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-violet-500 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {isLoading ? 'Teaching...' : 'Explain Concept'}
          </button>
        </div>
      </form>

      {/* Popular Topics */}
      <div>
        <div className="mb-2 text-xs font-medium text-slate-400">Popular beginner topics</div>
        <div className="flex flex-wrap gap-1.5">
          {CONCEPT_TOPICS.map((topic) => (
            <button
              key={topic}
              type="button"
              onClick={() => handleQuickTopic(topic)}
              disabled={isLoading}
              className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-violet-400/50 hover:bg-violet-500/15 hover:text-white cursor-pointer"
            >
              {topic}
            </button>
          ))}
        </div>
      </div>

      {isLoading && (
        <div className="space-y-3" aria-busy="true" aria-label="Loading concept lesson">
          <div className="h-24 rounded-xl border border-white/[0.06] bg-white/[0.04]" />
          <div className="h-32 rounded-xl border border-white/[0.06] bg-white/[0.04]" />
        </div>
      )}

      {!isLoading && !conceptResult && (
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-6 text-center">
          <BookOpen className="mx-auto h-7 w-7 text-violet-300" aria-hidden="true" />
          <h3 className="mt-3 font-display text-base font-bold text-white">
            Pick a topic or ask a question above
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
            FIXORA will break it down in plain English with a real-world analogy, a mini code
            example, line-by-line notes, and a practice question.
          </p>
        </div>
      )}

      {!isLoading && conceptResult && (
        <div className="space-y-4">
          <section className="space-y-3 rounded-xl border border-white/10 bg-white/[0.03] p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-white">
                {conceptResult.topic}
              </h3>
              <span className="text-xs font-medium text-violet-300">{conceptResult.language}</span>
            </div>
            <p className="text-sm leading-relaxed text-slate-300">
              {conceptResult.simple_explanation}
            </p>
            {conceptResult.analogy && (
              <p className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-200">
                <strong className="font-semibold text-amber-100">Real-world analogy: </strong>
                {conceptResult.analogy}
              </p>
            )}
          </section>

          {conceptResult.code_example && (
            <section className="space-y-3 rounded-xl border border-white/10 bg-[#08080F] p-4">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-display text-sm font-bold text-white">
                  Mini Example
                </h4>
                <button
                  type="button"
                  onClick={() => onLoadExampleToEditor(conceptResult.code_example)}
                  className="text-xs font-semibold text-violet-300 hover:text-white hover:underline cursor-pointer"
                >
                  Try in Editor
                </button>
              </div>
              <pre className="overflow-x-auto rounded-lg border border-white/[0.06] bg-[#050509] p-3 font-mono text-xs leading-6 text-slate-100">
                <code>{conceptResult.code_example}</code>
              </pre>

              {conceptResult.line_by_line.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {conceptResult.line_by_line.map((line, idx) => (
                    <div
                      key={`${line.line_number}-${idx}`}
                      className="flex flex-col gap-0.5 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-xs sm:flex-row sm:items-baseline sm:gap-3"
                    >
                      <span className="shrink-0 font-mono font-semibold text-violet-300 tabular-nums">
                        Line {line.line_number}
                      </span>
                      <span className="text-slate-300">{line.explanation}</span>
                    </div>
                  ))}
                </div>
              )}

              {conceptResult.expected_output && (
                <div className="text-xs text-emerald-300">
                  <span className="font-semibold">Expected output: </span>
                  <code className="font-mono">{conceptResult.expected_output}</code>
                </div>
              )}
            </section>
          )}

          {conceptResult.recap && (
            <p className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 text-xs leading-relaxed text-slate-300">
              <strong className="font-semibold text-white">Quick recap: </strong>
              {conceptResult.recap}
            </p>
          )}

          {/* Practice Question */}
          <section className="space-y-3 rounded-xl border border-white/10 bg-[#08080F] p-4">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <HelpCircle className="h-4 w-4 text-violet-300" aria-hidden="true" />
              Practice Question
            </div>
            <p className="text-sm leading-relaxed text-slate-300">
              {conceptResult.practice_question.question}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowHint((v) => !v)}
                className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.09] cursor-pointer"
              >
                {showHint ? 'Hide Hint' : 'Show Hint'}
              </button>
              <button
                type="button"
                onClick={() => setShowAnswer((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/35 bg-violet-500/15 px-3 py-1.5 text-xs font-semibold text-violet-200 hover:bg-violet-500/25 cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                {showAnswer ? 'Hide Answer' : 'Reveal Answer'}
              </button>
            </div>
            {showHint && (
              <p className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-3 text-xs text-amber-200">
                Hint: {conceptResult.practice_question.hint}
              </p>
            )}
            {showAnswer && (
              <p className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                Answer: {conceptResult.practice_question.answer}
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
