import { requireSupabase, toUserErrorMessage } from '../lib/supabase';
import type { SummaryRecord } from '../types';
import type { Database } from '../types/database.types';

type SummaryRow = Database['public']['Tables']['summaries']['Row'];

function mapSummary(row: SummaryRow): SummaryRecord {
  return {
    summaryId: row.id,
    ownerId: row.user_id,
    documentId: row.document_id,
    documentTitle: row.title,
    style: row.style,
    content: row.content,
    isFavourite: row.is_favourite,
    createdAt: row.created_at,
  };
}

export async function listSummaries(search?: string, limit = 100): Promise<SummaryRecord[]> {
  const supabase = requireSupabase();
  let query = supabase
    .from('summaries')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (search && search.trim()) {
    const term = search.trim().replace(/[%_]/g, '\\$&');
    query = query.or(`title.ilike.%${term}%,content.ilike.%${term}%`);
  }

  const { data, error } = await query;
  if (error) throw new Error(toUserErrorMessage(error, 'Unable to load summaries.'));
  return ((data ?? []) as SummaryRow[]).map(mapSummary);
}

export async function generateSummary(
  documentId: string,
  style: SummaryRecord['style']
): Promise<SummaryRecord> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.functions.invoke('generate-summary', {
    body: { documentId, style },
  });
  if (error || !data?.summary) {
    throw new Error(
      toUserErrorMessage(error || data?.error, 'Failed to generate document summary.')
    );
  }
  return mapSummary(data.summary as SummaryRow);
}

export async function toggleSummaryFavourite(
  summaryId: string,
  isFavourite: boolean
): Promise<SummaryRecord> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('summaries')
    .update({ is_favourite: isFavourite })
    .eq('id', summaryId)
    .select('*')
    .single();
  if (error || !data) throw new Error(toUserErrorMessage(error, 'Could not update favourite.'));
  return mapSummary(data as SummaryRow);
}

export async function deleteSummary(summaryId: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.from('summaries').delete().eq('id', summaryId);
  if (error) throw new Error(toUserErrorMessage(error, 'Could not delete summary.'));
}

export async function countSummaries(): Promise<number> {
  const supabase = requireSupabase();
  const { count } = await supabase
    .from('summaries')
    .select('id', { count: 'exact', head: true });
  return count ?? 0;
}
