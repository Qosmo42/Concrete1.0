import { requireSupabase, toUserErrorMessage } from '../lib/supabase';
import { countDocuments, listDocuments } from './documentService';
import { countNotes, listNotes } from './noteService';
import { countConversations, listConversations, listFavouriteMessages } from './chatService';
import { countSummaries, listSummaries } from './summaryService';
import type { ActivityRecord, DashboardData, FavouritesData, SearchResults } from '../types';

export async function getDashboardData(): Promise<DashboardData> {
  const supabase = requireSupabase();
  const [docCounts, totalNotes, totalConversations, totalSummaries, recentDocs, recentNotes, recentConvs, recentSums, favDocsRes, favNotesRes, favMsgsRes, favSumsRes] =
    await Promise.all([
      countDocuments(),
      countNotes(),
      countConversations(),
      countSummaries(),
      listDocuments({ sort: 'date_desc', limit: 5 }),
      listNotes(undefined, 4),
      listConversations(4),
      listSummaries(undefined, 4),
      supabase.from('documents').select('id', { count: 'exact', head: true }).eq('is_favourite', true),
      supabase.from('notes').select('id', { count: 'exact', head: true }).eq('is_favourite', true),
      supabase.from('messages').select('id', { count: 'exact', head: true }).eq('is_favourite', true),
      supabase.from('summaries').select('id', { count: 'exact', head: true }).eq('is_favourite', true),
    ]);

  const totalFavourites =
    (favDocsRes.count ?? 0) +
    (favNotesRes.count ?? 0) +
    (favMsgsRes.count ?? 0) +
    (favSumsRes.count ?? 0);

  const activities: ActivityRecord[] = [
    ...recentDocs.map((d) => ({
      activityId: `doc-${d.documentId}`,
      ownerId: d.ownerId,
      type: (d.processingStatus === 'ready'
        ? 'document_processed'
        : d.processingStatus === 'failed'
          ? 'document_failed'
          : 'document_uploaded') as ActivityRecord['type'],
      label:
        d.processingStatus === 'ready'
          ? 'Document ready'
          : d.processingStatus === 'failed'
            ? 'Processing needs attention'
            : 'Document uploaded',
      detail: d.title,
      entityId: d.documentId,
      createdAt: d.updatedAt || d.createdAt,
    })),
    ...recentNotes.map((n) => ({
      activityId: `note-${n.noteId}`,
      ownerId: n.ownerId,
      type: 'note_updated' as ActivityRecord['type'],
      label: 'Note updated',
      detail: n.title || 'Untitled Note',
      entityId: n.noteId,
      createdAt: n.updatedAt || n.createdAt,
    })),
    ...recentConvs.map((c) => ({
      activityId: `conv-${c.conversationId}`,
      ownerId: c.ownerId,
      type: 'chat_started' as ActivityRecord['type'],
      label: 'AI conversation',
      detail: c.title,
      entityId: c.conversationId,
      createdAt: c.updatedAt || c.createdAt,
    })),
    ...recentSums.map((s) => ({
      activityId: `sum-${s.summaryId}`,
      ownerId: s.ownerId,
      type: 'summary_created' as ActivityRecord['type'],
      label: 'Summary saved',
      detail: s.documentTitle,
      entityId: s.summaryId,
      createdAt: s.createdAt,
    })),
  ]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 8);

  return {
    stats: {
      totalDocuments: docCounts.total,
      readyDocuments: docCounts.ready,
      totalNotes,
      totalConversations,
      totalFavourites,
      totalSummaries,
    },
    recentDocuments: recentDocs,
    recentActivity: activities,
  };
}

export async function getFavouritesData(): Promise<FavouritesData> {
  const [docs, notes, messages, summaries] = await Promise.all([
    listDocuments({ limit: 100 }).then((all) => all.filter((d) => d.isFavourite)),
    listNotes(undefined, 100).then((all) => all.filter((n) => n.isFavourite)),
    listFavouriteMessages(),
    listSummaries(undefined, 100).then((all) => all.filter((s) => s.isFavourite)),
  ]);
  return { documents: docs, notes, messages, summaries };
}

export async function runUnifiedSearch(
  query: string,
  scope: 'all' | 'documents' | 'notes' | 'summaries'
): Promise<SearchResults> {
  const trimmed = query.trim();
  if (!trimmed) {
    return { query: '', documents: [], notes: [], summaries: [] };
  }
  try {
    const [documents, notes, summaries] = await Promise.all([
      scope === 'all' || scope === 'documents' ? listDocuments({ search: trimmed, limit: 30 }) : Promise.resolve([]),
      scope === 'all' || scope === 'notes' ? listNotes(trimmed, 30) : Promise.resolve([]),
      scope === 'all' || scope === 'summaries' ? listSummaries(trimmed, 30) : Promise.resolve([]),
    ]);
    return { query: trimmed, documents, notes, summaries };
  } catch (err) {
    throw new Error(toUserErrorMessage(err, 'Search failed. Please try again.'));
  }
}
