import React from 'react';
import { Cloud, History, RotateCcw, Trash2 } from 'lucide-react';
import type { CloudSavedSnippet } from '../services/firestore.ts';
import type { SavedHistoryEntry, SupportedLanguage } from '../shared/types.ts';

interface AboutSectionProps {
  isAuthenticated: boolean;
  cloudSnippets: CloudSavedSnippet[];
  loadingCloudSnippets: boolean;
  onRestoreCloudSnippet: (snippet: CloudSavedSnippet) => void;
  onDeleteCloudSnippet: (snippetId: string) => void;
  history: SavedHistoryEntry[];
  onRestoreHistory: (entry: SavedHistoryEntry) => void;
  onClearHistory: () => void;
  onOpenLogin: () => void;
}

export const AboutSection: React.FC<AboutSectionProps> = ({
  isAuthenticated,
  cloudSnippets,
  loadingCloudSnippets,
  onRestoreCloudSnippet,
  onDeleteCloudSnippet,
  history,
  onRestoreHistory,
  onClearHistory,
  onOpenLogin,
}) => {
  const formatLanguageBadge = (lang: SupportedLanguage) => lang;

  return (
    <section
      id="about-section"
      aria-labelledby="about-heading"
      className="mx-auto max-w-[1360px] space-y-10 border-t border-white/[0.08] px-4 py-16 sm:px-6"
    >
      {/* Cloud Saved Snippets (Signed-In Users) */}
      {isAuthenticated ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Cloud className="h-4 w-4 text-violet-300" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold text-white">
                Your Cloud Saved Snippets
              </h2>
            </div>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {cloudSnippets.length} saved
            </span>
          </div>

          {loadingCloudSnippets ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3" aria-busy="true">
              <div className="h-28 rounded-xl border border-white/[0.06] bg-white/[0.03]" />
              <div className="h-28 rounded-xl border border-white/[0.06] bg-white/[0.03]" />
              <div className="h-28 rounded-xl border border-white/[0.06] bg-white/[0.03]" />
            </div>
          ) : cloudSnippets.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#0C0C14]/80 p-6 text-sm text-slate-400">
              No snippets saved to your cloud library yet. Analyze any code above and click{' '}
              <strong className="font-semibold text-white">Save Snippet</strong> to keep it synced
              across sessions.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {cloudSnippets.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between rounded-xl border border-white/10 bg-[#0C0C14]/85 p-4"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span className="font-semibold text-violet-300">
                        {formatLanguageBadge(item.language)}
                      </span>
                      <span className="font-mono tabular-nums">
                        {new Date(item.createdAtMs).toLocaleDateString()}
                      </span>
                    </div>
                    <h3 className="mt-1.5 line-clamp-1 font-display text-sm font-bold text-white">
                      {item.title}
                    </h3>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-400">{item.overview}</p>
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                    <button
                      type="button"
                      onClick={() => onRestoreCloudSnippet(item)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-300 hover:text-white hover:underline cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      Load in Editor
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCloudSnippet(item.id)}
                      aria-label={`Delete saved snippet ${item.title}`}
                      className="rounded p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#0C0C14]/85 p-5 sm:p-6">
          <div>
            <h2 className="font-display text-base font-bold text-white">
              Sync Your Learning Progress in the Cloud
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Sign in with Google via the Student or Administrator portal to save code snippets and
              lessons across devices.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenLogin}
            className="whitespace-nowrap shrink-0 rounded-lg border border-white/15 bg-white/[0.06] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/12 cursor-pointer"
          >
            Open Sign-In Portal
          </button>
        </div>
      )}

      {/* Local Recent Analyses */}
      {history.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-slate-400" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold text-white">
                Recent Browser Sessions
              </h2>
            </div>
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-rose-300 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Clear History
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {history.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-col justify-between rounded-xl border border-white/10 bg-[#0C0C14]/85 p-4"
              >
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="font-semibold text-violet-300">{entry.language}</span>
                    <span className="font-mono tabular-nums">{entry.createdAt}</span>
                  </div>
                  <p className="mt-2 line-clamp-2 text-sm text-slate-300">{entry.overview}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onRestoreHistory(entry)}
                  className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-violet-300 hover:text-white hover:underline cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Restore Snippet & Explanation
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Problem & Solution Overview */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-white/10 bg-[#0C0C14]/80 p-6">
          <h2 id="about-heading" className="font-display text-lg font-bold text-white">
            Why FIXORA Exists
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">
            Beginners often stall not because programming logic is out of reach, but because cryptic
            compiler errors and dense terminology make small bugs feel overwhelming. FIXORA reads
            every line with you like a calm senior engineer.
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0C0C14]/80 p-6">
          <h3 className="font-display text-lg font-bold text-white">
            How It Accelerates Learning
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">
            Every line gets a plain-English explanation and real-world analogy. Bugs are translated
            into clear root causes, and two fix modes let learners compare Beginner and Smart
            approaches side by side.
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0C0C14]/80 p-6">
          <h3 className="font-display text-lg font-bold text-white">
            Powered by Google AI & Firebase
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">
            Built with the Google GenAI Interactions API using Gemini structured outputs on a
            Node/Express server alongside Firebase Authentication and role-scoped Firestore cloud
            persistence.
          </p>
        </div>
      </div>
    </section>
  );
};
