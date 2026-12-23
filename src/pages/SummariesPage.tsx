import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import { BookOpen, Copy, Check, Download, Star, Trash2, AlertCircle } from 'lucide-react';
import { AppLayout } from '../components/AppLayout';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useToast } from '../context/ToastContext';
import { listDocuments } from '../services/documentService';
import {
  deleteSummary,
  generateSummary,
  listSummaries,
  toggleSummaryFavourite,
} from '../services/summaryService';
import { downloadTextFile, formatDateTime } from '../lib/format';
import type { DocumentRecord, SummaryRecord } from '../types';

const STYLE_LABELS: Record<SummaryRecord['style'], string> = {
  concise: 'Concise overview',
  detailed: 'Detailed summary',
  bullets: 'Key bullet points',
  study_guide: 'Study guide & revision',
};

export function SummariesPage() {
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const preselectedDoc = searchParams.get('doc') || '';
  const preselectedSummary = searchParams.get('id') || '';

  const [docs, setDocs] = useState<DocumentRecord[]>([]);
  const [summaries, setSummaries] = useState<SummaryRecord[]>([]);
  const [selectedDocId, setSelectedDocId] = useState(preselectedDoc);
  const [style, setStyle] = useState<SummaryRecord['style']>('concise');
  const [activeId, setActiveId] = useState<string | null>(preselectedSummary || null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SummaryRecord | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [docList, sumList] = await Promise.all([
        listDocuments({ status: 'ready', limit: 100 }),
        listSummaries(),
      ]);
      setDocs(docList);
      setSummaries(sumList);
      if (!selectedDocId && docList.length > 0) {
        setSelectedDocId(preselectedDoc || docList[0].documentId);
      }
      if (!activeId && sumList.length > 0) {
        setActiveId(preselectedSummary || sumList[0].summaryId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load summaries.');
    } finally {
      setLoading(false);
    }
  }, [activeId, preselectedDoc, preselectedSummary, selectedDocId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDocId || generating) return;
    setError('');
    setGenerating(true);
    try {
      const created = await generateSummary(selectedDocId, style);
      setSummaries((prev) => [created, ...prev]);
      setActiveId(created.summaryId);
      showToast('Summary generated and saved', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate summary.');
    } finally {
      setGenerating(false);
    }
  };

  const toggleFav = async (sum: SummaryRecord) => {
    try {
      const updated = await toggleSummaryFavourite(sum.summaryId, !sum.isFavourite);
      setSummaries((prev) =>
        prev.map((s) => (s.summaryId === sum.summaryId ? updated : s))
      );
      showToast(
        updated.isFavourite ? 'Saved summary to favourites' : 'Removed from favourites',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update favourite.', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteSummary(deleteTarget.summaryId);
      const remaining = summaries.filter((s) => s.summaryId !== deleteTarget.summaryId);
      setSummaries(remaining);
      if (activeId === deleteTarget.summaryId) {
        setActiveId(remaining[0]?.summaryId ?? null);
      }
      setDeleteTarget(null);
      showToast('Summary deleted', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete summary.', 'error');
    }
  };

  const activeSummary = summaries.find((s) => s.summaryId === activeId) || null;

  const copySummary = async () => {
    if (!activeSummary) return;
    try {
      await navigator.clipboard.writeText(activeSummary.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast('Could not copy summary.', 'error');
    }
  };

  const exportSummary = () => {
    if (!activeSummary) return;
    const safeName = activeSummary.documentTitle.replace(/[^a-z0-9-_]+/gi, '-').toLowerCase();
    const md = `# ${activeSummary.documentTitle} — ${STYLE_LABELS[activeSummary.style]}\n\n${activeSummary.content}\n`;
    downloadTextFile(`${safeName}-summary.md`, md);
  };

  return (
    <AppLayout title="Summaries">
      <div className="space-y-6">
        {/* Generator bar */}
        <form
          onSubmit={handleGenerate}
          className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="text-base font-semibold text-[#172554] dark:text-white">
            Generate a document summary
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Select a processed PDF from My Vault and choose the format you prefer.
          </p>

          {docs.length === 0 && !loading ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-[#F4F7FB] p-4 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
              <span>Upload and process a PDF before generating a summary.</span>
              <Link
                to="/vault?upload=1"
                className="rounded-lg bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Go to My Vault
              </Link>
            </div>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-12">
              <div className="sm:col-span-5">
                <label htmlFor="summary-doc" className="sr-only">
                  Choose document
                </label>
                <select
                  id="summary-doc"
                  value={selectedDocId}
                  onChange={(e) => setSelectedDocId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {docs.map((d) => (
                    <option key={d.documentId} value={d.documentId}>
                      {d.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-4">
                <label htmlFor="summary-style" className="sr-only">
                  Summary format
                </label>
                <select
                  id="summary-style"
                  value={style}
                  onChange={(e) => setStyle(e.target.value as SummaryRecord['style'])}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {Object.entries(STYLE_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3">
                <button
                  type="submit"
                  disabled={generating || !selectedDocId}
                  className="w-full rounded-lg bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {generating ? 'Generating...' : 'Generate summary'}
                </button>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
        </form>

        {/* Saved summaries split view */}
        <div className="grid gap-4 lg:grid-cols-12">
          <aside className="rounded-xl border border-slate-200 bg-white lg:col-span-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-[#172554] dark:border-slate-800 dark:text-white">
              Saved summaries ({summaries.length})
            </div>
            <div className="max-h-[480px] divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
              {loading ? (
                <div className="space-y-2 p-4">
                  {[1, 2].map((n) => (
                    <div key={n} className="h-14 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
                  ))}
                </div>
              ) : summaries.length === 0 ? (
                <p className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  Generated summaries are saved here automatically.
                </p>
              ) : (
                summaries.map((sum) => (
                  <button
                    key={sum.summaryId}
                    type="button"
                    onClick={() => setActiveId(sum.summaryId)}
                    className={`flex w-full items-start justify-between gap-2 px-4 py-3 text-left transition-colors ${
                      activeId === sum.summaryId
                        ? 'bg-blue-50/80 dark:bg-blue-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#172554] dark:text-white">
                        {sum.documentTitle}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {STYLE_LABELS[sum.style]} · {formatDateTime(sum.createdAt)}
                      </p>
                    </div>
                    {sum.isFavourite && (
                      <Star
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500"
                        fill="currentColor"
                        aria-label="Favourite"
                      />
                    )}
                  </button>
                ))
              )}
            </div>
          </aside>

          <section className="rounded-xl border border-slate-200 bg-white lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
            {!activeSummary ? (
              <div className="flex h-full min-h-[300px] flex-col items-center justify-center p-10 text-center">
                <BookOpen className="h-9 w-9 text-slate-300 dark:text-slate-600" aria-hidden="true" />
                <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
                  Select a saved summary or generate a new one above.
                </p>
              </div>
            ) : (
              <div>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
                  <div className="min-w-0">
                    <Link
                      to={`/vault/${encodeURIComponent(activeSummary.documentId)}`}
                      className="text-lg font-semibold text-[#172554] hover:text-[#2563EB] dark:text-white dark:hover:text-blue-400"
                    >
                      {activeSummary.documentTitle}
                    </Link>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {STYLE_LABELS[activeSummary.style]} · {formatDateTime(activeSummary.createdAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void copySummary()}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      {copied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-green-600" aria-hidden="true" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          Copy
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={exportSummary}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      Export
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleFav(activeSummary)}
                      aria-label={activeSummary.isFavourite ? 'Remove from favourites' : 'Add to favourites'}
                      className={`rounded-md p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 ${
                        activeSummary.isFavourite ? 'text-amber-500' : 'text-slate-400'
                      }`}
                    >
                      <Star
                        className="h-4 w-4"
                        fill={activeSummary.isFavourite ? 'currentColor' : 'none'}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(activeSummary)}
                      aria-label="Delete summary"
                      className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div className="bv-markdown px-6 py-5 text-sm text-slate-700 dark:text-slate-200">
                  <ReactMarkdown>{activeSummary.content}</ReactMarkdown>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete summary?"
        description={`This will permanently delete the saved summary for "${deleteTarget?.documentTitle ?? ''}".`}
        confirmLabel="Delete"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </AppLayout>
  );
}
