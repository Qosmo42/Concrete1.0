import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  FileUp,
  MessageSquare,
  FilePlus2,
  FolderOpen,
  Trash2,
  ExternalLink,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { AppLayout } from '../components/AppLayout';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getDashboardData } from '../services/dashboardService';
import { deleteDocument } from '../services/documentService';
import { formatDate, formatRelativeTime, statusLabel } from '../lib/format';
import type { DashboardData, DocumentRecord } from '../types';

export function DashboardPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [docToDelete, setDocToDelete] = useState<DocumentRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadDashboard = useCallback(async () => {
    setError('');
    try {
      const res = await getDashboardData();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleConfirmDelete = async () => {
    if (!docToDelete) return;
    setDeleting(true);
    try {
      await deleteDocument(docToDelete.documentId);
      showToast(`Deleted "${docToDelete.title}"`, 'success');
      setDocToDelete(null);
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete document.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const firstName = user?.displayName?.split(/\s+/)[0] || 'there';

  return (
    <AppLayout title="Dashboard">
      <div className="space-y-6">
        {/* Greeting */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-[#172554] dark:text-white">
              Welcome back, {firstName}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Here is an overview of your personal knowledge space.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/vault?upload=1"
              className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-[#2563EB] px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              <FileUp className="h-4 w-4" aria-hidden="true" />
              <span>Upload Document</span>
            </Link>
            <Link
              to="/chat"
              className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <MessageSquare className="h-4 w-4" aria-hidden="true" />
              <span>Ask AI</span>
            </Link>
          </div>
        </div>

        {/* Error banner */}
        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
          >
            <div className="flex items-center gap-2.5">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                void loadDashboard();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-slate-900 dark:text-red-300"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </button>
          </div>
        )}

        {/* Stats row */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[
            { label: 'Total Documents', value: data?.stats.totalDocuments ?? 0, to: '/vault' },
            { label: 'Total Notes', value: data?.stats.totalNotes ?? 0, to: '/notes' },
            { label: 'AI Conversations', value: data?.stats.totalConversations ?? 0, to: '/chat' },
            { label: 'Saved Favourites', value: data?.stats.totalFavourites ?? 0, to: '/favourites' },
          ].map((stat) => (
            <Link
              key={stat.label}
              to={stat.to}
              className="rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-700"
            >
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {stat.label}
              </p>
              {loading ? (
                <div className="mt-2 h-8 w-14 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
              ) : (
                <p className="mt-1.5 font-mono text-2xl font-semibold text-[#172554] tabular-nums dark:text-white">
                  {stat.value}
                </p>
              )}
            </Link>
          ))}
        </div>

        {/* Quick actions */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'Upload Document', desc: 'Add a PDF to your vault', icon: FileUp, to: '/vault?upload=1' },
            { label: 'Ask AI', desc: 'Query your documents', icon: MessageSquare, to: '/chat' },
            { label: 'Create Note', desc: 'Capture thoughts and ideas', icon: FilePlus2, to: '/notes?new=1' },
            { label: 'View My Vault', desc: 'Organise all uploaded files', icon: FolderOpen, to: '/vault' },
          ].map(({ label, desc, icon: Icon, to }) => (
            <Link
              key={label}
              to={to}
              className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300 hover:bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700 dark:hover:bg-slate-800/70"
            >
              <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB] dark:text-blue-400" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#172554] dark:text-white">{label}</p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{desc}</p>
              </div>
            </Link>
          ))}
        </div>

        {/* Main 2-column content */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Recent documents */}
          <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-8">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
              <h3 className="text-base font-semibold text-[#172554] dark:text-white">
                Recent documents
              </h3>
              <Link
                to="/vault"
                className="text-xs font-medium text-[#2563EB] hover:underline dark:text-blue-400"
              >
                View all
              </Link>
            </div>

            {loading ? (
              <div className="space-y-3 p-5">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-12 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
                ))}
              </div>
            ) : !data || data.recentDocuments.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <FolderOpen className="mx-auto h-9 w-9 text-slate-300 dark:text-slate-600" aria-hidden="true" />
                <h4 className="mt-3 text-base font-semibold text-[#172554] dark:text-white">
                  Your vault is ready for its first document
                </h4>
                <p className="mx-auto mt-1.5 max-w-sm text-sm text-slate-500 dark:text-slate-400">
                  Upload a lecture PDF, research paper, or report to unlock semantic search, summaries, and grounded AI Q&amp;A.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('/vault?upload=1')}
                  className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                >
                  <FileUp className="h-4 w-4" aria-hidden="true" />
                  Upload your first PDF
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.recentDocuments.map((doc) => (
                  <div
                    key={doc.documentId}
                    className="flex flex-col justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70 sm:flex-row sm:items-center dark:hover:bg-slate-800/40"
                  >
                    <div className="min-w-0 flex-1">
                      <Link
                        to={`/vault/${encodeURIComponent(doc.documentId)}`}
                        className="block truncate text-sm font-semibold text-[#172554] hover:text-[#2563EB] dark:text-white dark:hover:text-blue-400"
                      >
                        {doc.title}
                      </Link>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        <span>PDF</span>
                        <span aria-hidden="true"> · </span>
                        <span>{formatDate(doc.createdAt)}</span>
                        <span aria-hidden="true"> · </span>
                        <span
                          className={
                            doc.processingStatus === 'ready'
                              ? 'font-medium text-green-700 dark:text-green-400'
                              : doc.processingStatus === 'failed'
                                ? 'font-medium text-red-600 dark:text-red-400'
                                : 'font-medium text-blue-600 dark:text-blue-400'
                          }
                        >
                          {statusLabel(doc.processingStatus)}
                        </span>
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Link
                        to={`/vault/${encodeURIComponent(doc.documentId)}`}
                        aria-label={`Open ${doc.title}`}
                        className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-[#172554] dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        Open
                      </Link>
                      <button
                        type="button"
                        onClick={() => setDocToDelete(doc)}
                        aria-label={`Delete ${doc.title}`}
                        className="inline-flex items-center rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Recent activity */}
          <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:col-span-4">
            <div className="border-b border-slate-100 px-5 py-4 dark:border-slate-800">
              <h3 className="text-base font-semibold text-[#172554] dark:text-white">
                Recent activity
              </h3>
            </div>
            {loading ? (
              <div className="space-y-3 p-5">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-10 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
                ))}
              </div>
            ) : !data || data.recentActivity.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                Actions you take across documents, notes, and AI chat will appear here.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.recentActivity.map((act) => (
                  <li key={act.activityId} className="px-5 py-3">
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                      {act.label}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                      {act.detail} · {formatRelativeTime(act.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(docToDelete)}
        title="Delete document?"
        description={`This will permanently remove "${docToDelete?.title ?? ''}", its extracted text index, and any summaries linked to it.`}
        confirmLabel="Delete document"
        destructive
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDocToDelete(null)}
      />
    </AppLayout>
  );
}
