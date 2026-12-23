import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  MessageSquare,
  BookOpen,
  Download,
  Star,
  Trash2,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';
import { AppLayout } from '../components/AppLayout';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useToast } from '../context/ToastContext';
import {
  deleteDocument,
  getDocumentDetail,
  getSignedUrlForDocument,
  triggerProcessDocument,
  updateDocument,
} from '../services/documentService';
import { formatBytes, formatDate, statusLabel } from '../lib/format';
import type { DocumentRecord } from '../types';

interface ChunkPreview {
  chunkId: string;
  pageNumber: number;
  chunkIndex: number;
  text: string;
}

export function DocumentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const highlightedPage = Number(searchParams.get('page')) || null;

  const [doc, setDoc] = useState<DocumentRecord | null>(null);
  const [chunks, setChunks] = useState<ChunkPreview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'text' | 'pdf'>('text');
  const [signedPdfUrl, setSignedPdfUrl] = useState('');
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!id) return;
    setError('');
    try {
      const res = await getDocumentDetail(id);
      setDoc(res.document);
      setChunks(res.chunks);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load document.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const loadSignedPdf = useCallback(async (documentId: string) => {
    setLoadingPdf(true);
    setPdfError('');
    try {
      const url = await getSignedUrlForDocument(documentId, 300);
      setSignedPdfUrl(url);
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'Unable to open PDF preview.');
    } finally {
      setLoadingPdf(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'pdf' && doc && !signedPdfUrl && !loadingPdf) {
      void loadSignedPdf(doc.documentId);
    }
  }, [tab, doc, signedPdfUrl, loadingPdf, loadSignedPdf]);

  const handleDownload = async () => {
    if (!doc || downloading) return;
    setDownloading(true);
    try {
      const url = await getSignedUrlForDocument(doc.documentId, 120);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.originalFileName;
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to prepare download.', 'error');
    } finally {
      setDownloading(false);
    }
  };

  const toggleFavourite = async () => {
    if (!doc) return;
    try {
      const updated = await updateDocument(doc.documentId, { isFavourite: !doc.isFavourite });
      setDoc(updated);
      showToast(
        updated.isFavourite ? 'Added to favourites' : 'Removed from favourites',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update favourite.', 'error');
    }
  };

  const handleRetry = async () => {
    if (!doc) return;
    try {
      await triggerProcessDocument(doc.documentId);
      setDoc({ ...doc, processingStatus: 'processing', processingError: null });
      showToast('Processing restarted. Refresh shortly to view status.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Retry failed.', 'error');
    }
  };

  const handleDelete = async () => {
    if (!doc) return;
    setDeleting(true);
    try {
      await deleteDocument(doc.documentId);
      showToast(`Deleted "${doc.title}"`, 'success');
      navigate('/vault', { replace: true });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete document.', 'error');
      setDeleting(false);
    }
  };

  return (
    <AppLayout title={doc?.title || 'Document'}>
      <div className="space-y-6">
        <Link
          to="/vault"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-[#172554] dark:text-slate-400 dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to My Vault
        </Link>

        {loading ? (
          <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
        ) : error || !doc ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error || 'Document not found.'}</span>
            </div>
          </div>
        ) : (
          <>
            <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                <div className="min-w-0">
                  <h2 className="text-xl font-bold tracking-tight text-[#172554] dark:text-white">
                    {doc.title}
                  </h2>
                  <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <span>{doc.originalFileName}</span>
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono tabular-nums">{formatBytes(doc.fileSize)}</span>
                    {doc.pageCount > 0 && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono tabular-nums">{doc.pageCount} pages</span>
                      </>
                    )}
                    <span aria-hidden="true"> · </span>
                    <span>Added {formatDate(doc.createdAt)}</span>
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

                <div className="flex flex-wrap items-center gap-2">
                  {doc.processingStatus === 'ready' && (
                    <>
                      <Link
                        to={`/chat?doc=${encodeURIComponent(doc.documentId)}`}
                        className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                      >
                        <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                        Ask AI
                      </Link>
                      <Link
                        to={`/summaries?doc=${encodeURIComponent(doc.documentId)}`}
                        className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        Summarize
                      </Link>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDownload()}
                    disabled={downloading}
                    className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    {downloading ? 'Preparing...' : 'Download'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleFavourite()}
                    aria-label={doc.isFavourite ? 'Remove from favourites' : 'Add to favourites'}
                    className={`rounded-lg border border-slate-200 p-2 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800 ${
                      doc.isFavourite ? 'text-amber-500' : 'text-slate-500'
                    }`}
                  >
                    <Star
                      className="h-4 w-4"
                      fill={doc.isFavourite ? 'currentColor' : 'none'}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    aria-label="Delete document"
                    className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {doc.processingError && (
                <div
                  role="alert"
                  className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                >
                  <span>{doc.processingError}</span>
                  {doc.processingErrorCode !== 'NO_EXTRACTABLE_TEXT' && (
                    <button
                      type="button"
                      onClick={() => void handleRetry()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-white px-3 py-1 text-xs font-medium text-red-700 dark:border-red-800 dark:bg-slate-900 dark:text-red-300"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Retry processing
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Viewer tabs */}
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 w-fit dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setTab('text')}
                className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  tab === 'text'
                    ? 'bg-white text-[#172554] shadow-xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                Extracted passages ({chunks.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('pdf')}
                className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  tab === 'pdf'
                    ? 'bg-white text-[#172554] shadow-xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                Original PDF
              </button>
            </div>

            {tab === 'pdf' ? (
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                {loadingPdf ? (
                  <div className="flex h-[480px] items-center justify-center text-sm text-slate-500 dark:text-slate-400">
                    Generating secure PDF preview link...
                  </div>
                ) : pdfError ? (
                  <div className="flex h-[300px] flex-col items-center justify-center gap-3 p-6 text-center text-sm text-red-600 dark:text-red-400">
                    <span>{pdfError}</span>
                    <button
                      type="button"
                      onClick={() => void loadSignedPdf(doc.documentId)}
                      className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 dark:border-red-800 dark:bg-slate-900 dark:text-red-300"
                    >
                      Retry preview
                    </button>
                  </div>
                ) : signedPdfUrl ? (
                  <iframe
                    src={`${signedPdfUrl}${highlightedPage ? `#page=${highlightedPage}` : ''}`}
                    title={doc.title}
                    className="h-[680px] w-full"
                  />
                ) : null}
              </div>
            ) : chunks.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                {doc.processingStatus === 'processing'
                  ? 'BrainVault is extracting text and indexing this PDF. Refresh in a few seconds.'
                  : 'No extracted text passages are available for this document.'}
              </div>
            ) : (
              <div className="space-y-3">
                {chunks.map((chunk) => {
                  const isHighlighted = highlightedPage === chunk.pageNumber;
                  return (
                    <article
                      key={chunk.chunkId}
                      className={`rounded-xl border p-5 ${
                        isHighlighted
                          ? 'border-[#2563EB] bg-blue-50/40 dark:border-blue-500 dark:bg-blue-950/20'
                          : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                      }`}
                    >
                      <p className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                        Page {chunk.pageNumber} · Passage {chunk.chunkIndex + 1}
                        {isHighlighted ? ' · Referenced by AI citation' : ''}
                      </p>
                      <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                        {chunk.text}
                      </p>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete document?"
        description={`This will permanently remove "${doc?.title ?? ''}", its PDF file, extracted passages, and linked summaries.`}
        confirmLabel="Delete document"
        destructive
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </AppLayout>
  );
}
