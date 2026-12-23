import { requireSupabase, toUserErrorMessage } from '../lib/supabase';
import type { NoteRecord } from '../types';
import type { Database } from '../types/database.types';

type NoteRow = Database['public']['Tables']['notes']['Row'];

function mapNote(row: NoteRow): NoteRecord {
  return {
    noteId: row.id,
    ownerId: row.user_id,
    title: row.title,
    content: row.content,
    isFavourite: row.is_favourite,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listNotes(search?: string, limit = 100): Promise<NoteRecord[]> {
  const supabase = requireSupabase();
  let query = supabase
    .from('notes')
    .select('*')
    .order('updated_at', { ascending: false })
    .limit(limit);

  if (search && search.trim()) {
    const term = search.trim().replace(/[%_]/g, '\\$&');
    query = query.or(`title.ilike.%${term}%,content.ilike.%${term}%`);
  }

  const { data, error } = await query;
  if (error) throw new Error(toUserErrorMessage(error, 'Unable to load notes.'));
  return ((data ?? []) as NoteRow[]).map(mapNote);
}

export async function createNote(title = 'Untitled Note', content = ''): Promise<NoteRecord> {
  const supabase = requireSupabase();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error('Please sign in to create notes.');

  const { data, error } = await supabase
    .from('notes')
    .insert({
      user_id: userData.user.id,
      title: title.trim() || 'Untitled Note',
      content,
    })
    .select('*')
    .single();

  if (error || !data) throw new Error(toUserErrorMessage(error, 'Could not create note.'));
  return mapNote(data as NoteRow);
}

export async function updateNote(
  noteId: string,
  updates: { title?: string; content?: string; isFavourite?: boolean }
): Promise<NoteRecord> {
  const supabase = requireSupabase();
  const payload: Database['public']['Tables']['notes']['Update'] = {};
  if (updates.title !== undefined) payload.title = updates.title || 'Untitled Note';
  if (updates.content !== undefined) payload.content = updates.content;
  if (updates.isFavourite !== undefined) payload.is_favourite = updates.isFavourite;

  const { data, error } = await supabase
    .from('notes')
    .update(payload)
    .eq('id', noteId)
    .select('*')
    .single();

  if (error || !data) throw new Error(toUserErrorMessage(error, 'Could not save note.'));
  return mapNote(data as NoteRow);
}

export async function deleteNote(noteId: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.from('notes').delete().eq('id', noteId);
  if (error) throw new Error(toUserErrorMessage(error, 'Could not delete note.'));
}

export async function countNotes(): Promise<number> {
  const supabase = requireSupabase();
  const { count } = await supabase.from('notes').select('id', { count: 'exact', head: true });
  return count ?? 0;
}
