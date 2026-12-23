import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Search, Star, Trash2, Check, AlertCircle, FileText } from 'lucide-react';
import { AppLayout } from '../components/AppLayout';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useToast } from '../context/ToastContext';
import {
  createNote as createNoteRecord,
  deleteNote as deleteNoteRecord,
  listNotes,
  updateNote,
} from '../services/noteService';
import { formatDateTime } from '../lib/format';
import type { NoteRecord } from '../types';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export function NotesPage() {
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const noteIdParam = searchParams.get('id');

  const [notes, setNotes] = useState<NoteRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [activeId, setActiveId] = useState<string | null>(noteIdParam);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [deleteTarget, setDeleteTarget] = useState<NoteRecord | null>(null);

  const saveTimerRef = useRef<number | null>(null);
  const isHydratingRef = useRef(false);

  const loadNotes = useCallback(async (q = '') => {
    try {
      const items = await listNotes(q.trim() || undefined);
      setNotes(items);
      return items;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load notes.', 'error');
      return [];
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  const selectNote = useCallback((note: NoteRecord) => {
    isHydratingRef.current = true;
    setActiveId(note.noteId);
    setDraftTitle(note.title);
    setDraftContent(note.content);
    setSaveState('idle');
    window.setTimeout(() => {
      isHydratingRef.current = false;
    }, 0);
  }, []);

  const createNote = useCallback(async () => {
    try {
      const created = await createNoteRecord('Untitled Note', '');
      setNotes((prev) => [created, ...prev]);
      selectNote(created);
      showToast('Created new note', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create note.', 'error');
    }
  }, [selectNote, showToast]);

  useEffect(() => {
    let active = true;
    (async () => {
      const list = await loadNotes('');
      if (!active) return;
      if (searchParams.get('new') === '1') {
        setSearchParams({}, { replace: true });
        await createNote();
        return;
      }
      if (noteIdParam) {
        const match = list.find((n) => n.noteId === noteIdParam);
        if (match) {
          selectNote(match);
          return;
        }
      }
      if (list.length > 0) {
        selectNote(list[0]);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadNotes(search);
    }, 250);
    return () => window.clearTimeout(t);
  }, [search, loadNotes]);

  const persistActiveNote = useCallback(
    async (noteId: string, title: string, content: string) => {
      setSaveState('saving');
      try {
        const updatedNote = await updateNote(noteId, { title, content });
        setNotes((prev) => {
          const updated = prev.map((n) => (n.noteId === noteId ? updatedNote : n));
          return [...updated].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        });
        setSaveState('saved');
      } catch {
        setSaveState('error');
      }
    },
    []
  );

  // Debounced autosave (900ms after stopping typing)
  useEffect(() => {
    if (!activeId || isHydratingRef.current) return;
    const current = notes.find((n) => n.noteId === activeId);
    if (!current) return;
    if (current.title === draftTitle && current.content === draftContent) return;

    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    setSaveState('saving');
    saveTimerRef.current = window.setTimeout(() => {
      void persistActiveNote(activeId, draftTitle, draftContent);
    }, 900);

    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [draftTitle, draftContent, activeId, notes, persistActiveNote]);

  const toggleFavourite = async (note: NoteRecord) => {
    try {
      const updated = await updateNote(note.noteId, { isFavourite: !note.isFavourite });
      setNotes((prev) => prev.map((n) => (n.noteId === note.noteId ? updated : n)));
      showToast(
        updated.isFavourite ? 'Added note to favourites' : 'Removed from favourites',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update favourite.', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteNoteRecord(deleteTarget.noteId);
      const remaining = notes.filter((n) => n.noteId !== deleteTarget.noteId);
      setNotes(remaining);
      if (activeId === deleteTarget.noteId) {
        if (remaining.length > 0) selectNote(remaining[0]);
        else {
          setActiveId(null);
          setDraftTitle('');
          setDraftContent('');
        }
      }
      setDeleteTarget(null);
      showToast('Note deleted', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete note.', 'error');
    }
  };

  const activeNote = notes.find((n) => n.noteId === activeId) || null;

  return (
    <AppLayout title="My Notes">
      <div className="grid min-h-[calc(100vh-9rem)] gap-4 lg:grid-cols-12">
        {/* Notes list */}
        <aside className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="space-y-3 border-b border-slate-200 p-4 dark:border-slate-800">
            <button
              type="button"
              onClick={() => void createNote()}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New note
            </button>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search notes..."
                aria-label="Search notes"
                className="w-full rounded-lg border border-slate-200 bg-[#F4F7FB] py-1.5 pl-9 pr-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="max-h-[520px] flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {loading ? (
              <div className="space-y-2 p-4">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-14 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
                ))}
              </div>
            ) : notes.length === 0 ? (
              <p className="px-4 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                {search ? 'No notes match your search.' : 'Create your first note to get started.'}
              </p>
            ) : (
              notes.map((note) => (
                <button
                  key={note.noteId}
                  type="button"
                  onClick={() => selectNote(note)}
                  className={`flex w-full items-start justify-between gap-2 px-4 py-3 text-left transition-colors ${
                    activeId === note.noteId
                      ? 'bg-blue-50/80 dark:bg-blue-950/40'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#172554] dark:text-white">
                      {note.title || 'Untitled Note'}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                      {note.content.slice(0, 80) || 'Empty note'}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {formatDateTime(note.updatedAt)}
                    </p>
                  </div>
                  {note.isFavourite && (
                    <Star
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500"
                      fill="currentColor"
                      aria-label="Favourite note"
                    />
                  )}
                </button>
              ))
            )}
          </div>
        </aside>

        {/* Note editor */}
        <section className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
          {!activeNote ? (
            <div className="flex flex-1 flex-col items-center justify-center p-12 text-center">
              <FileText className="h-10 w-10 text-slate-300 dark:text-slate-600" aria-hidden="true" />
              <h2 className="mt-3 text-base font-semibold text-[#172554] dark:text-white">
                Select or create a note
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Changes save automatically as you write.
              </p>
              <button
                type="button"
                onClick={() => void createNote()}
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Create note
              </button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3 dark:border-slate-800">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  {saveState === 'saving' && <span>Saving...</span>}
                  {saveState === 'saved' && (
                    <span className="inline-flex items-center gap-1 text-green-700 dark:text-green-400">
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      Saved
                    </span>
                  )}
                  {saveState === 'error' && (
                    <button
                      type="button"
                      onClick={() =>
                        void persistActiveNote(activeNote.noteId, draftTitle, draftContent)
                      }
                      className="inline-flex items-center gap-1 text-red-600 hover:underline dark:text-red-400"
                    >
                      <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      Error saving — Retry
                    </button>
                  )}
                  {saveState === 'idle' && (
                    <span>Updated {formatDateTime(activeNote.updatedAt)}</span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void persistActiveNote(activeNote.noteId, draftTitle, draftContent)}
                    className="rounded-md border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Save now
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleFavourite(activeNote)}
                    aria-label={activeNote.isFavourite ? 'Remove from favourites' : 'Add to favourites'}
                    className={`rounded-md p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 ${
                      activeNote.isFavourite ? 'text-amber-500' : 'text-slate-400'
                    }`}
                  >
                    <Star
                      className="h-4 w-4"
                      fill={activeNote.isFavourite ? 'currentColor' : 'none'}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(activeNote)}
                    aria-label="Delete note"
                    className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="flex flex-1 flex-col p-5">
                <input
                  type="text"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  maxLength={200}
                  placeholder="Note title"
                  aria-label="Note title"
                  className="border-0 bg-transparent text-xl font-bold text-[#172554] placeholder:text-slate-300 focus:outline-none dark:text-white dark:placeholder:text-slate-600"
                />
                <textarea
                  value={draftContent}
                  onChange={(e) => setDraftContent(e.target.value)}
                  placeholder="Start writing your notes, study outlines, or key ideas..."
                  aria-label="Note content"
                  className="mt-4 min-h-[380px] flex-1 resize-none border-0 bg-transparent text-sm leading-relaxed text-slate-700 placeholder:text-slate-400 focus:outline-none dark:text-slate-200"
                />
              </div>
            </>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete note?"
        description={`"${deleteTarget?.title || 'Untitled Note'}" will be permanently removed.`}
        confirmLabel="Delete note"
        destructive
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </AppLayout>
  );
}
