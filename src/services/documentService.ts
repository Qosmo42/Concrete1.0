import {
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_MB,
  STORAGE_BUCKET,
  requireSupabase,
  toUserErrorMessage,
} from '../lib/supabase';
import type { DocumentRecord } from '../types';
import type { Database } from '../types/database.types';

type DocumentRow = Database['public']['Tables']['documents']['Row'];

function mapDocument(row: DocumentRow): DocumentRecord {
  return {
    documentId: row.id,
    ownerId: row.user_id,
    title: row.title,
    originalFileName: row.original_filename,
    fileType: row.file_type,
    fileSize: Number(row.file_size || 0),
    processingStatus: row.processing_status,
    processingError: row.error_message,
    processingErrorCode: row.error_code,
    pageCount: row.page_count,
    chunkCount: row.chunk_count,
    charCount: 0,
    isFavourite: row.is_favourite,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function sanitizeFilename(name: string): string {
  const base = name.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');
  const ensured = base.toLowerCase().endsWith('.pdf') ? base : `${base || 'document'}.pdf`;
  return ensured.slice(0, 120);
}

export async function listDocuments(options?: {
  search?: string;
  status?: string;
  sort?: string;
  limit?: number;
  offset?: number;
}): Promise<DocumentRecord[]> {
  const supabase = requireSupabase();
  const limit = options?.limit ?? 50;
  const offset = options?.offset ?? 0;

  let query = supabase
    .from('documents')
    .select('*')
    .range(offset, offset + limit - 1);

  if (options?.status && options.status !== 'all') {
    query = query.eq('processing_status', options.status);
  }
  if (options?.search && options.search.trim()) {
    const term = options.search.trim().replace(/[%_]/g, '\\$&');
    query = query.ilike('title', `%${term}%`);
  }

  switch (options?.sort) {
    case 'date_asc':
      query = query.order('created_at', { ascending: true });
      break;
    case 'name_asc':
      query = query.order('title', { ascending: true });
      break;
    case 'name_desc':
      query = query.order('title', { ascending: false });
      break;
    default:
      query = query.order('created_at', { ascending: false });
  }

  const { data, error } = await query;
  if (error) throw new Error(toUserErrorMessage(error, 'Unable to load documents.'));
  return ((data ?? []) as DocumentRow[]).map(mapDocument);
}

export async function getDocumentDetail(documentId: string): Promise<{
  document: DocumentRecord;
  chunks: Array<{ chunkId: string; pageNumber: number; chunkIndex: number; text: string }>;
}> {
  const supabase = requireSupabase();
  const [docRes, chunkRes] = await Promise.all([
    supabase.from('documents').select('*').eq('id', documentId).single(),
    supabase
      .from('document_chunks')
      .select('id, page_number, chunk_index, content')
      .eq('document_id', documentId)
      .order('chunk_index', { ascending: true })
      .limit(120),
  ]);

  if (docRes.error || !docRes.data) {
    throw new Error(toUserErrorMessage(docRes.error, 'Document not found.'));
  }

  return {
    document: mapDocument(docRes.data as DocumentRow),
    chunks: (chunkRes.data ?? []).map((c) => ({
      chunkId: c.id as string,
      pageNumber: c.page_number as number,
      chunkIndex: c.chunk_index as number,
      text: c.content as string,
    })),
  };
}

export async function createSignedDocumentUrl(storagePath: string, expiresInSeconds = 300): Promise<string> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds);

  if (error || !data?.signedUrl) {
    throw new Error(toUserErrorMessage(error, 'Unable to generate secure download link.'));
  }
  return data.signedUrl;
}

export async function getSignedUrlForDocument(documentId: string, expiresInSeconds = 300): Promise<string> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('documents')
    .select('storage_path')
    .eq('id', documentId)
    .single();
  if (error || !data?.storage_path) {
    throw new Error(toUserErrorMessage(error, 'Document not found.'));
  }
  return createSignedDocumentUrl(data.storage_path, expiresInSeconds);
}

export async function uploadDocument(
  file: File,
  onProgress?: (percent: number) => void
): Promise<DocumentRecord> {
  const supabase = requireSupabase();

  const lowerName = file.name.toLowerCase();
  if (!lowerName.endsWith('.pdf') || (file.type && file.type !== 'application/pdf')) {
    throw new Error('Only PDF files (.pdf) are supported right now.');
  }
  if (file.size === 0) {
    throw new Error('The selected file is empty.');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(`File exceeds the maximum allowed size of ${MAX_UPLOAD_MB} MB.`);
  }

  // Validate PDF magic bytes client-side before uploading
  const headerSlice = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  const isPdfHeader =
    headerSlice.length >= 5 &&
    headerSlice[0] === 0x25 &&
    headerSlice[1] === 0x50 &&
    headerSlice[2] === 0x44 &&
    headerSlice[3] === 0x46 &&
    headerSlice[4] === 0x2d;
  if (!isPdfHeader) {
    throw new Error('The selected file does not appear to be a valid PDF document.');
  }

  const { data: userData, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userData.user) {
    throw new Error('Please sign in before uploading documents.');
  }
  const userId = userData.user.id;
  const documentId = crypto.randomUUID();
  const safeName = sanitizeFilename(file.name);
  const storagePath = `${userId}/${documentId}/${safeName}`;
  const title = file.name.replace(/\.pdf$/i, '').trim().slice(0, 180) || 'Untitled PDF';

  onProgress?.(15);

  // 1. Upload file to private Supabase Storage bucket
  const { error: uploadErr } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(storagePath, file, {
      contentType: 'application/pdf',
      upsert: false,
    });

  if (uploadErr) {
    throw new Error(toUserErrorMessage(uploadErr, 'Failed to upload PDF to storage.'));
  }

  onProgress?.(60);

  // 2. Create document database record
  const { data: row, error: dbErr } = await supabase
    .from('documents')
    .insert({
      id: documentId,
      user_id: userId,
      title,
      original_filename: safeName,
      storage_path: storagePath,
      file_type: 'application/pdf',
      file_size: file.size,
      processing_status: 'processing',
    })
    .select('*')
    .single();

  if (dbErr || !row) {
    await supabase.storage.from(STORAGE_BUCKET).remove([storagePath]);
    throw new Error(toUserErrorMessage(dbErr, 'Failed to save document metadata.'));
  }

  onProgress?.(85);

  // 3. Trigger Edge Function asynchronously so UI responds immediately
  void triggerProcessDocument(documentId).catch(() => {
    // Edge Function updates document status to 'failed' with safe message
  });

  onProgress?.(100);
  return mapDocument(row as DocumentRow);
}

export async function triggerProcessDocument(documentId: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.functions.invoke('process-document', {
    body: { documentId },
  });
  if (error) {
    throw new Error(toUserErrorMessage(error, 'Document processing failed. You can retry from My Vault.'));
  }
}

export async function updateDocument(
  documentId: string,
  updates: { title?: string; isFavourite?: boolean }
): Promise<DocumentRecord> {
  const supabase = requireSupabase();
  const payload: Database['public']['Tables']['documents']['Update'] = {};
  if (updates.title !== undefined) payload.title = updates.title.trim();
  if (updates.isFavourite !== undefined) payload.is_favourite = updates.isFavourite;

  const { data, error } = await supabase
    .from('documents')
    .update(payload)
    .eq('id', documentId)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(toUserErrorMessage(error, 'Could not update document.'));
  }
  return mapDocument(data as DocumentRow);
}

export async function deleteDocument(documentId: string): Promise<void> {
  const supabase = requireSupabase();
  const { data: doc, error: fetchErr } = await supabase
    .from('documents')
    .select('storage_path')
    .eq('id', documentId)
    .single();

  if (fetchErr || !doc) {
    throw new Error(toUserErrorMessage(fetchErr, 'Document not found.'));
  }

  const { error: delErr } = await supabase.from('documents').delete().eq('id', documentId);
  if (delErr) {
    throw new Error(toUserErrorMessage(delErr, 'Could not delete document.'));
  }

  // Clean up underlying private Storage object
  await supabase.storage.from(STORAGE_BUCKET).remove([doc.storage_path as string]);
}

export async function searchDocuments(queryText: string): Promise<DocumentRecord[]> {
  return listDocuments({ search: queryText, limit: 30 });
}

export async function countDocuments(): Promise<{ total: number; ready: number }> {
  const supabase = requireSupabase();
  const [totalRes, readyRes] = await Promise.all([
    supabase.from('documents').select('id', { count: 'exact', head: true }),
    supabase
      .from('documents')
      .select('id', { count: 'exact', head: true })
      .eq('processing_status', 'ready'),
  ]);
  return {
    total: totalRes.count ?? 0,
    ready: readyRes.count ?? 0,
  };
}
