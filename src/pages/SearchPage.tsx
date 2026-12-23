import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search as SearchIcon, FileText, NotebookPen, BookOpen } from 'lucide-react';
import { AppLayout } from '../components/AppLayout';
import { runUnifiedSearch } from '../services/dashboardService';
import { formatDate } from '../lib/format';
import type { SearchResults } from '../types';

export function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get('q') || '';

  const [query, setQuery] = useState(initialQuery);
  const [scope, setScope] = useState<'all' | 'documents' | 'notes' | 'summaries'>('all');
  const [results, setResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const runSearch = useCallback(
    async (q: string, activeScope: 'all' | 'documents' | 'notes' | 'summaries') => {
      const trimmed = q.trim();
      if (!trimmed) {
        setResults(null);
        return;
      }
      setLoading(true);
      setError('');
      try {
        const res = await runUnifiedSearch(trimmed, activeScope);
        setResults(res);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Search failed. Please try again.');
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (initialQuery) {
      void runSearch(initialQuery, scope);
    }
  }, [initialQuery, scope, runSearch]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    setSearchParams(trimmed ? { q: trimmed } : {}, { replace: true });
    void runSearch(trimmed, scope);
  };

  const totalMatches =
    (results?.documents.length ?? 0) +
    (results?.notes.length ?? 0) +
    (results?.summaries.length ?? 0);

  return (
    <AppLayout title="Search">
      <div className="mx-auto max-w-4xl space-y-6">
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <SearchIcon
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search documents, notes, and summaries..."
                aria-label="Unified search"
                className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <button
              type="submit"
              className="shrink-0 whitespace-nowrap rounded-lg bg-[#2563EB] px-6 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Search
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {(['all', 'documents', 'notes', 'summaries'] as const).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => {
                  setScope(item);
                  if (query.trim()) void runSearch(query, item);
                }}
                className={`rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors ${
                  scope === item
                    ? 'bg-[#172554] text-white dark:bg-blue-600'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {item}
              </button>
            ))}
          </div>
        </form>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-xl bg-white dark:bg-slate-900" />
            ))}
          </div>
        ) : !results ? (
          <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center dark:border-slate-800 dark:bg-slate-900">
            <SearchIcon className="mx-auto h-9 w-9 text-slate-300 dark:text-slate-600" aria-hidden="true" />
            <h2 className="mt-3 text-base font-semibold text-[#172554] dark:text-white">
              Search your private knowledge library
            </h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
              Type a keyword, document name, or phrase to search exclusively across your own uploaded files, notes, and saved summaries.
            </p>
          </div>
        ) : totalMatches === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold text-[#172554] dark:text-white">
              No results found for “{results.query}”
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Try a broader keyword or switch the search filter back to All.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Found <span className="font-mono tabular-nums">{totalMatches}</span> matching result
              {totalMatches === 1 ? '' : 's'} for “{results.query}”
            </p>

            {results.documents.length > 0 && (
              <section>
                <h2 className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-[#172554] dark:text-white">
                  <FileText className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
                  Documents ({results.documents.length})
                </h2>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                  {results.documents.map((doc) => (
                    <Link
                      key={doc.documentId}
                      to={`/vault/${encodeURIComponent(doc.documentId)}`}
                      className="block px-5 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    >
                      <p className="text-sm font-semibold text-[#172554] dark:text-white">
                        {doc.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        PDF · {doc.originalFileName} · {formatDate(doc.createdAt)}
                      </p>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {results.notes.length > 0 && (
              <section>
                <h2 className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-[#172554] dark:text-white">
                  <NotebookPen className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
                  Notes ({results.notes.length})
                </h2>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                  {results.notes.map((note) => (
                    <Link
                      key={note.noteId}
                      to={`/notes?id=${encodeURIComponent(note.noteId)}`}
                      className="block px-5 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    >
                      <p className="text-sm font-semibold text-[#172554] dark:text-white">
                        {note.title}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">
                        {note.content || 'Empty note'}
                      </p>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {results.summaries.length > 0 && (
              <section>
                <h2 className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-[#172554] dark:text-white">
                  <BookOpen className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
                  Summaries ({results.summaries.length})
                </h2>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                  {results.summaries.map((sum) => (
                    <Link
                      key={sum.summaryId}
                      to={`/summaries?id=${encodeURIComponent(sum.summaryId)}`}
                      className="block px-5 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    >
                      <p className="text-sm font-semibold text-[#172554] dark:text-white">
                        {sum.documentTitle}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">
                        {sum.content.slice(0, 160)}
                      </p>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
