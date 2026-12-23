import React, { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  FileUp,
  Search,
  LayoutGrid,
  List,
  Star,
  Pencil,
  Trash2,
  ExternalLink,
  RefreshCw,
  AlertCircle,
  FileText,
  X,
  MessageSquare,
} from 'lucide-react';
import { AppLayout } from '../components/AppLayout';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { SupabaseConfigNotice } from '../components/SupabaseConfigNotice';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useDocuments } from '../hooks/useDocuments';
import { formatBytes, formatDate, statusLabel } from '../lib/format';
import type { DocumentRecord } from '../types';

export function VaultPage() {
  const { config, configError } = useAuth();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [viewMode, setViewMode] = useState<'grid' | 'list'>('list');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('date_desc');

  const {
    documents,
    loading,
    error,
    refresh: loadDocuments,
    upload,
    rename,
    toggleFavourite: toggleDocFavourite,
    remove,
    retry,
  } = useDocuments({
    search: search.trim() || undefined,
    status: statusFilter,
    sort: sortBy,
  });

  const [uploadPanelOpen, setUploadPanelOpen] = useState(searchParams.get('upload') === '1');
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState('');

  const [renameTarget, setRenameTarget] = useState<DocumentRecord | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renaming, setRenaming] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<DocumentRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const openUploadPanel = () => {
    setUploadPanelOpen(true);
    setUploadError('');
    setSearchParams({}, { replace: true });
  };

  const handleUploadFile = async (file: File) => {
    if (uploading) return;
    setUploadError('');

    const nameLower = file.name.toLowerCase();
    const isPdf = nameLower.endsWith('.pdf') && (!file.type || file.type === 'application/pdf' || file.type === 'application/x-pdf');
    if (!isPdf) {
      setUploadError('Please select a valid PDF file (.pdf). Other file formats are not supported yet.');
      return;
    }
    const maxBytes = config.maxUploadMb * 1024 * 1024;
    if (file.size === 0) {
      setUploadError('This file is empty. Please choose a PDF that contains text.');
      return;
    }
    if (file.size > maxBytes) {
      setUploadError(`File exceeds the ${config.maxUploadMb} MB upload limit.`);
      return;
    }

    setUploading(true);
    setUploadProgress(5);
    try {
      const created = await upload(file, (pct) => setUploadProgress(pct));
      showToast(`Uploaded "${created.title}". Processing text and index...`, 'success');
      setUploadPanelOpen(false);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed. Please try again.');
    } finally {
      setUploading(false);
      setUploadProgress(0);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleUploadFile(file);
    }
  };

  const toggleFavourite = async (doc: DocumentRecord) => {
    try {
      const updated = await toggleDocFavourite(doc);
      showToast(
        updated.isFavourite ? 'Added to favourites' : 'Removed from favourites',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update favourite.', 'error');
    }
  };

  const handleRetry = async (doc: DocumentRecord) => {
    try {
      await retry(doc.documentId);
      showToast(`Retrying processing for "${doc.title}"`, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Retry failed.', 'error');
    }
  };

  const submitRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget) return;
    const trimmed = renameValue.trim();
    if (!trimmed) return;
    setRenaming(true);
    try {
      await rename(renameTarget.documentId, trimmed);
      setRenameTarget(null);
      showToast('Document renamed', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Rename failed.', 'error');
    } finally {
      setRenaming(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await remove(deleteTarget.documentId);
      showToast(`Deleted "${deleteTarget.title}"`, 'success');
      setDeleteTarget(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AppLayout title="My Vault">
      <div className="space-y-6">
        {configError && <SupabaseConfigNotice />}
        {/* Toolbar header */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Upload, organise, and inspect your PDF documents. Max file size: {config.maxUploadMb} MB.
            </p>
          </div>
          <button
            type="button"
            onClick={openUploadPanel}
            className="inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <FileUp className="h-4 w-4" aria-hidden="true" />
            <span>Upload PDF</span>
          </button>
        </div>

        {/* Upload panel */}
        {uploadPanelOpen && (
          <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-[#172554] dark:text-white">
                  Upload PDF document
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Text-based PDFs up to {config.maxUploadMb} MB are validated, extracted page by page, and indexed for semantic search.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUploadPanelOpen(false)}
                aria-label="Close upload panel"
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              className={`mt-4 flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
                dragActive
                  ? 'border-[#2563EB] bg-blue-50/60 dark:bg-blue-950/30'
                  : 'border-slate-300 bg-[#F4F7FB] dark:border-slate-700 dark:bg-slate-950'
              }`}
            >
              <FileUp className="h-8 w-8 text-[#2563EB] dark:text-blue-400" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-[#172554] dark:text-white">
                Drag and drop your PDF here
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                or select a file from your computer
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,application/pdf"
                className="sr-only"
                id="vault-file-input"
                disabled={uploading}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleUploadFile(file);
                }}
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="mt-4 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {uploading ? 'Uploading...' : 'Choose PDF file'}
              </button>

              {uploading && (
                <div className="mt-5 w-full max-w-xs">
                  <div className="flex justify-between text-xs text-slate-600 dark:text-slate-400">
                    <span>Uploading</span>
                    <span className="font-mono tabular-nums">{uploadProgress}%</span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div
                      className="h-full bg-[#2563EB] transition-all duration-150"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {uploadError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{uploadError}</span>
              </div>
            )}
          </section>
        )}

        {/* Filter & Search controls */}
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by document title..."
              aria-label="Filter documents by title"
              className="w-full rounded-lg border border-slate-200 bg-[#F4F7FB] py-2 pl-9 pr-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by processing status"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="all">All statuses</option>
              <option value="ready">Ready</option>
              <option value="processing">Processing</option>
              <option value="failed">Needs attention</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="Sort documents"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="date_desc">Newest first</option>
              <option value="date_asc">Oldest first</option>
              <option value="name_asc">Name (A–Z)</option>
              <option value="name_desc">Name (Z–A)</option>
            </select>

            <div className="flex items-center rounded-lg border border-slate-200 bg-[#F4F7FB] p-0.5 dark:border-slate-700 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-label="List view"
                aria-pressed={viewMode === 'list'}
                className={`rounded-md p-1.5 ${
                  viewMode === 'list'
                    ? 'bg-white text-[#172554] shadow-xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                <List className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Grid view"
                aria-pressed={viewMode === 'grid'}
                className={`rounded-md p-1.5 ${
                  viewMode === 'grid'
                    ? 'bg-white text-[#172554] shadow-xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Error state */}
        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadDocuments()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 dark:border-red-800 dark:bg-slate-900 dark:text-red-300"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </button>
          </div>
        )}

        {/* Documents content */}
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-16 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
              />
            ))}
          </div>
        ) : documents.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white px-6 py-16 text-center dark:border-slate-800 dark:bg-slate-900">
            <FileText className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" aria-hidden="true" />
            <h3 className="mt-3 text-base font-semibold text-[#172554] dark:text-white">
              {search || statusFilter !== 'all'
                ? 'No matching documents found'
                : 'No documents in your vault yet'}
            </h3>
            <p className="mx-auto mt-1.5 max-w-sm text-sm text-slate-500 dark:text-slate-400">
              {search || statusFilter !== 'all'
                ? 'Try clearing your search or status filter.'
                : 'Upload your first text-based PDF to extract pages, generate summaries, and chat with citations.'}
            </p>
            {!search && statusFilter === 'all' && (
              <button
                type="button"
                onClick={openUploadPanel}
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
              >
                <FileUp className="h-4 w-4" aria-hidden="true" />
                Upload PDF
              </button>
            )}
          </div>
        ) : viewMode === 'list' ? (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-[#F4F7FB] text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="px-5 py-3">Document</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Pages</th>
                    <th className="px-4 py-3">Size</th>
                    <th className="px-4 py-3">Uploaded</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {documents.map((doc) => (
                    <tr
                      key={doc.documentId}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-5 py-3.5">
                        <Link
                          to={`/vault/${encodeURIComponent(doc.documentId)}`}
                          className="font-semibold text-[#172554] hover:text-[#2563EB] dark:text-white dark:hover:text-blue-400"
                        >
                          {doc.title}
                        </Link>
                        {doc.processingError && (
                          <p className="mt-0.5 max-w-md text-xs text-red-600 dark:text-red-400">
                            {doc.processingError}
                          </p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <span
                          className={`text-xs font-medium ${
                            doc.processingStatus === 'ready'
                              ? 'text-green-700 dark:text-green-400'
                              : doc.processingStatus === 'failed'
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-blue-600 dark:text-blue-400'
                          }`}
                        >
                          {statusLabel(doc.processingStatus)}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs text-slate-600 tabular-nums dark:text-slate-400">
                        {doc.pageCount > 0 ? doc.pageCount : '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs text-slate-600 tabular-nums dark:text-slate-400">
                        {formatBytes(doc.fileSize)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-500 dark:text-slate-400">
                        {formatDate(doc.createdAt)}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <div className="flex items-center justify-end gap-1">
                          {doc.processingStatus === 'ready' && (
                            <Link
                              to={`/chat?doc=${encodeURIComponent(doc.documentId)}`}
                              aria-label={`Ask AI about ${doc.title}`}
                              title="Ask AI"
                              className="rounded-md p-1.5 text-slate-500 hover:bg-blue-50 hover:text-blue-600 dark:text-slate-400 dark:hover:bg-blue-950/40"
                            >
                              <MessageSquare className="h-4 w-4" />
                            </Link>
                          )}
                          {doc.processingStatus === 'failed' &&
                            doc.processingErrorCode !== 'NO_EXTRACTABLE_TEXT' && (
                              <button
                                type="button"
                                onClick={() => void handleRetry(doc)}
                                aria-label={`Retry processing ${doc.title}`}
                                title="Retry processing"
                                className="rounded-md p-1.5 text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
                              >
                                <RefreshCw className="h-4 w-4" />
                              </button>
                            )}
                          <button
                            type="button"
                            onClick={() => void toggleFavourite(doc)}
                            aria-label={
                              doc.isFavourite
                                ? `Remove ${doc.title} from favourites`
                                : `Add ${doc.title} to favourites`
                            }
                            title="Favourite"
                            className={`rounded-md p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 ${
                              doc.isFavourite
                                ? 'text-amber-500'
                                : 'text-slate-400 hover:text-amber-500'
                            }`}
                          >
                            <Star
                              className="h-4 w-4"
                              fill={doc.isFavourite ? 'currentColor' : 'none'}
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenameTarget(doc);
                              setRenameValue(doc.title);
                            }}
                            aria-label={`Rename ${doc.title}`}
                            title="Rename"
                            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <Link
                            to={`/vault/${encodeURIComponent(doc.documentId)}`}
                            aria-label={`Open ${doc.title}`}
                            title="Open"
                            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#172554] dark:hover:bg-slate-800 dark:hover:text-white"
                          >
                            <ExternalLink className="h-4 w-4" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(doc)}
                            aria-label={`Delete ${doc.title}`}
                            title="Delete"
                            className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {documents.map((doc) => (
              <div
                key={doc.documentId}
                className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-start justify-between gap-2">
                  <Link
                    to={`/vault/${encodeURIComponent(doc.documentId)}`}
                    className="line-clamp-2 text-base font-semibold text-[#172554] hover:text-[#2563EB] dark:text-white dark:hover:text-blue-400"
                  >
                    {doc.title}
                  </Link>
                  <button
                    type="button"
                    onClick={() => void toggleFavourite(doc)}
                    aria-label={
                      doc.isFavourite
                        ? `Remove ${doc.title} from favourites`
                        : `Add ${doc.title} to favourites`
                    }
                    className={`shrink-0 rounded-md p-1 ${
                      doc.isFavourite
                        ? 'text-amber-500'
                        : 'text-slate-400 hover:text-amber-500'
                    }`}
                  >
                    <Star
                      className="h-4 w-4"
                      fill={doc.isFavourite ? 'currentColor' : 'none'}
                    />
                  </button>
                </div>

                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>PDF</span>
                  <span aria-hidden="true"> · </span>
                  <span className="font-mono tabular-nums">{formatBytes(doc.fileSize)}</span>
                  {doc.pageCount > 0 && (
                    <>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono tabular-nums">{doc.pageCount}p</span>
                    </>
                  )}
                </p>
                <p className="mt-1 text-xs">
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
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                    {' '}·{' '}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {formatDate(doc.createdAt)}
                  </span>
                </p>

                {doc.processingError && (
                  <p className="mt-2.5 text-xs leading-relaxed text-red-600 dark:text-red-400">
                    {doc.processingError}
                  </p>
                )}

                <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-4 text-xs dark:border-slate-800">
                  <Link
                    to={`/vault/${encodeURIComponent(doc.documentId)}`}
                    className="font-semibold text-[#2563EB] hover:underline dark:text-blue-400"
                  >
                    Open document
                  </Link>
                  <div className="flex items-center gap-1">
                    {doc.processingStatus === 'failed' &&
                      doc.processingErrorCode !== 'NO_EXTRACTABLE_TEXT' && (
                        <button
                          type="button"
                          onClick={() => void handleRetry(doc)}
                          aria-label={`Retry processing ${doc.title}`}
                          className="rounded-md p-1.5 text-blue-600 hover:bg-blue-50 dark:text-blue-400"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                      )}
                    <button
                      type="button"
                      onClick={() => {
                        setRenameTarget(doc);
                        setRenameValue(doc.title);
                      }}
                      aria-label={`Rename ${doc.title}`}
                      className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(doc)}
                      aria-label={`Delete ${doc.title}`}
                      className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Rename Modal */}
      {renameTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rename-doc-title"
          onClick={() => setRenameTarget(null)}
        >
          <form
            onSubmit={submitRename}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <h2
              id="rename-doc-title"
              className="text-lg font-semibold text-[#172554] dark:text-white"
            >
              Rename document
            </h2>
            <label
              htmlFor="rename-input"
              className="mt-4 block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Document title
            </label>
            <input
              id="rename-input"
              type="text"
              required
              maxLength={180}
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={renaming || !renameValue.trim()}
                className="rounded-lg bg-[#2563EB] px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {renaming ? 'Saving...' : 'Save name'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete document?"
        description={`This will permanently remove "${deleteTarget?.title ?? ''}", its stored PDF file, its search index, and any linked summaries.`}
        confirmLabel="Delete"
        destructive
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </AppLayout>
  );
}
