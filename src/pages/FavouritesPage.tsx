import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Star, FileText, NotebookPen, MessageSquare, BookOpen } from 'lucide-react';
import { AppLayout } from '../components/AppLayout';
import { useToast } from '../context/ToastContext';
import { getFavouritesData } from '../services/dashboardService';
import { updateDocument } from '../services/documentService';
import { updateNote } from '../services/noteService';
import { toggleMessageFavourite } from '../services/chatService';
import { toggleSummaryFavourite } from '../services/summaryService';
import { formatDate } from '../lib/format';
import type { FavouritesData } from '../types';

type Tab = 'all' | 'documents' | 'notes' | 'messages' | 'summaries';

export function FavouritesPage() {
  const { showToast } = useToast();
  const [data, setData] = useState<FavouritesData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('all');

  const loadFavourites = useCallback(async () => {
    try {
      const res = await getFavouritesData();
      setData(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load favourites.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadFavourites();
  }, [loadFavourites]);

  const unstarDocument = async (id: string) => {
    try {
      await updateDocument(id, { isFavourite: false });
      await loadFavourites();
      showToast('Removed document from favourites', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  const unstarNote = async (id: string) => {
    try {
      await updateNote(id, { isFavourite: false });
      await loadFavourites();
      showToast('Removed note from favourites', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  const unstarMessage = async (id: string) => {
    try {
      await toggleMessageFavourite(id, false);
      await loadFavourites();
      showToast('Removed response from favourites', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  const unstarSummary = async (id: string) => {
    try {
      await toggleSummaryFavourite(id, false);
      await loadFavourites();
      showToast('Removed summary from favourites', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  const totalCount =
    (data?.documents.length ?? 0) +
    (data?.notes.length ?? 0) +
    (data?.messages.length ?? 0) +
    (data?.summaries.length ?? 0);

  return (
    <AppLayout title="Favourites">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-white p-1 w-fit dark:border-slate-800 dark:bg-slate-900">
          {[
            { id: 'all' as Tab, label: `All (${totalCount})` },
            { id: 'documents' as Tab, label: `Documents (${data?.documents.length ?? 0})` },
            { id: 'notes' as Tab, label: `Notes (${data?.notes.length ?? 0})` },
            { id: 'messages' as Tab, label: `AI Responses (${data?.messages.length ?? 0})` },
            { id: 'summaries' as Tab, label: `Summaries (${data?.summaries.length ?? 0})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                tab === item.id
                  ? 'bg-[#172554] text-white dark:bg-blue-600'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-20 animate-pulse rounded-xl bg-white dark:bg-slate-900" />
            ))}
          </div>
        ) : totalCount === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white px-6 py-16 text-center dark:border-slate-800 dark:bg-slate-900">
            <Star className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" aria-hidden="true" />
            <h2 className="mt-3 text-base font-semibold text-[#172554] dark:text-white">
              No saved favourites yet
            </h2>
            <p className="mx-auto mt-1.5 max-w-sm text-sm text-slate-500 dark:text-slate-400">
              Star important documents, notes, summaries, or AI answers to keep them close for quick review.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {(tab === 'all' || tab === 'documents') && data && data.documents.length > 0 && (
              <section>
                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#172554] dark:text-white">
                  <FileText className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
                  Documents
                </h2>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                  {data.documents.map((doc) => (
                    <div key={doc.documentId} className="flex items-center justify-between gap-4 px-5 py-3.5">
                      <div className="min-w-0">
                        <Link
                          to={`/vault/${encodeURIComponent(doc.documentId)}`}
                          className="truncate text-sm font-semibold text-[#172554] hover:text-[#2563EB] dark:text-white"
                        >
                          {doc.title}
                        </Link>
                        <p className="text-xs text-slate-500">PDF · {formatDate(doc.createdAt)}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void unstarDocument(doc.documentId)}
                        aria-label={`Remove ${doc.title} from favourites`}
                        className="rounded-md p-1.5 text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Star className="h-4 w-4" fill="currentColor" />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {(tab === 'all' || tab === 'notes') && data && data.notes.length > 0 && (
              <section>
                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#172554] dark:text-white">
                  <NotebookPen className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
                  Notes
                </h2>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                  {data.notes.map((note) => (
                    <div key={note.noteId} className="flex items-center justify-between gap-4 px-5 py-3.5">
                      <div className="min-w-0">
                        <Link
                          to={`/notes?id=${encodeURIComponent(note.noteId)}`}
                          className="truncate text-sm font-semibold text-[#172554] hover:text-[#2563EB] dark:text-white"
                        >
                          {note.title}
                        </Link>
                        <p className="truncate text-xs text-slate-500">
                          {note.content.slice(0, 120) || 'Empty note'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void unstarNote(note.noteId)}
                        aria-label={`Remove ${note.title} from favourites`}
                        className="rounded-md p-1.5 text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Star className="h-4 w-4" fill="currentColor" />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {(tab === 'all' || tab === 'messages') && data && data.messages.length > 0 && (
              <section>
                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#172554] dark:text-white">
                  <MessageSquare className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
                  AI Responses
                </h2>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                  {data.messages.map((msg) => (
                    <div key={msg.messageId} className="flex items-start justify-between gap-4 px-5 py-4">
                      <div className="min-w-0">
                        <Link
                          to={`/chat?conversation=${encodeURIComponent(msg.conversationId)}`}
                          className="text-xs font-medium text-[#2563EB] hover:underline dark:text-blue-400"
                        >
                          {msg.conversationTitle}
                        </Link>
                        <p className="mt-1 line-clamp-3 text-sm text-slate-700 dark:text-slate-200">
                          {msg.content}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void unstarMessage(msg.messageId)}
                        aria-label="Remove AI response from favourites"
                        className="shrink-0 rounded-md p-1.5 text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Star className="h-4 w-4" fill="currentColor" />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {(tab === 'all' || tab === 'summaries') && data && data.summaries.length > 0 && (
              <section>
                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#172554] dark:text-white">
                  <BookOpen className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
                  Summaries
                </h2>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                  {data.summaries.map((sum) => (
                    <div key={sum.summaryId} className="flex items-center justify-between gap-4 px-5 py-3.5">
                      <div className="min-w-0">
                        <Link
                          to={`/summaries?id=${encodeURIComponent(sum.summaryId)}`}
                          className="truncate text-sm font-semibold text-[#172554] hover:text-[#2563EB] dark:text-white"
                        >
                          {sum.documentTitle}
                        </Link>
                        <p className="text-xs text-slate-500">
                          {sum.style.replace('_', ' ')} · {formatDate(sum.createdAt)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void unstarSummary(sum.summaryId)}
                        aria-label={`Remove ${sum.documentTitle} summary from favourites`}
                        className="rounded-md p-1.5 text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Star className="h-4 w-4" fill="currentColor" />
                      </button>
                    </div>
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
