import { extractText, getDocumentProxy } from 'npm:unpdf';
import { HttpError, isValidUuid, requireAuthenticatedClient } from '../_shared/auth.ts';
import { getCorsHeaders, jsonResponse } from '../_shared/cors.ts';
import { embedTexts } from '../_shared/gemini.ts';

const CHUNK_SIZE = 950;
const CHUNK_OVERLAP = 150;
const MAX_CHUNKS = 120;

interface TextChunk {
  content: string;
  pageNumber: number;
  chunkIndex: number;
}

function normalize(text: string): string {
  return text
    .replace(/\u0000/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function hasPdfMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 5) return false;
  return (
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d    // -
  );
}

function chunkPages(pages: Array<{ pageNumber: number; text: string }>): TextChunk[] {
  const chunks: TextChunk[] = [];
  let chunkIndex = 0;

  for (const page of pages) {
    if (chunkIndex >= MAX_CHUNKS) break;
    const text = page.text;
    if (!text || text.length < 20) continue;

    if (text.length <= CHUNK_SIZE) {
      chunks.push({ content: text, pageNumber: page.pageNumber, chunkIndex });
      chunkIndex += 1;
      continue;
    }

    let start = 0;
    while (start < text.length && chunkIndex < MAX_CHUNKS) {
      let end = Math.min(start + CHUNK_SIZE, text.length);
      if (end < text.length) {
        const para = text.lastIndexOf('\n\n', end);
        const sent = text.lastIndexOf('. ', end);
        const space = text.lastIndexOf(' ', end);
        if (para > start + CHUNK_SIZE * 0.5) end = para;
        else if (sent > start + CHUNK_SIZE * 0.5) end = sent + 1;
        else if (space > start + CHUNK_SIZE * 0.5) end = space;
      }
      const slice = text.slice(start, end).trim();
      if (slice.length >= 25) {
        chunks.push({ content: slice, pageNumber: page.pageNumber, chunkIndex });
        chunkIndex += 1;
      }
      if (end >= text.length) break;
      start = Math.max(end - CHUNK_OVERLAP, start + 1);
    }
  }

  return chunks;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse(req, { error: 'Method not allowed.' }, 405);
  }

  let documentId = '';
  let supabaseRef: Awaited<ReturnType<typeof requireAuthenticatedClient>>['supabase'] | null = null;
  let userId = '';

  try {
    const { supabase, user } = await requireAuthenticatedClient(req);
    supabaseRef = supabase;
    userId = user.id;

    const body = await req.json().catch(() => null);
    if (!body || !isValidUuid(body.documentId)) {
      throw new HttpError('A valid document ID is required.', 400);
    }
    documentId = body.documentId;

    // Fetch document strictly under caller RLS
    const { data: doc, error: docErr } = await supabase
      .from('documents')
      .select('id, user_id, title, storage_path, file_size')
      .eq('id', documentId)
      .eq('user_id', user.id)
      .single();

    if (docErr || !doc) {
      throw new HttpError('Document not found.', 404);
    }

    // Transition status to processing
    await supabase
      .from('documents')
      .update({
        processing_status: 'processing',
        error_message: null,
        error_code: null,
      })
      .eq('id', documentId)
      .eq('user_id', user.id);

    // Download PDF from private bucket under caller JWT
    const { data: fileBlob, error: downloadErr } = await supabase.storage
      .from('brainvault-documents')
      .download(doc.storage_path);

    if (downloadErr || !fileBlob) {
      throw new HttpError('Unable to read the uploaded PDF from storage.', 404);
    }

    const bytes = new Uint8Array(await fileBlob.arrayBuffer());
    if (!hasPdfMagicBytes(bytes)) {
      throw new HttpError('The uploaded file is not a valid PDF document.', 400);
    }

    const proxy = await getDocumentProxy(bytes);
    const extracted = await extractText(proxy, { mergePages: false });
    const rawPages = Array.isArray(extracted.text) ? extracted.text : [String(extracted.text || '')];
    const pages = rawPages.map((p, idx) => ({
      pageNumber: idx + 1,
      text: normalize(String(p || '')),
    }));
    const totalChars = pages.reduce((sum, p) => sum + p.text.length, 0);
    const pageCount = extracted.totalPages || pages.length;

    if (totalChars < 30) {
      const msg =
        'This PDF appears to be scanned or contains no extractable text. OCR support is not available yet.';
      await supabase
        .from('documents')
        .update({
          processing_status: 'failed',
          page_count: pageCount,
          chunk_count: 0,
          error_code: 'NO_EXTRACTABLE_TEXT',
          error_message: msg,
        })
        .eq('id', documentId)
        .eq('user_id', user.id);

      return jsonResponse(req, {
        status: 'failed',
        errorCode: 'NO_EXTRACTABLE_TEXT',
        error: msg,
      }, 422);
    }

    const chunks = chunkPages(pages);
    if (chunks.length === 0) {
      const msg =
        'No usable text passages could be extracted from this PDF. OCR support is not available yet.';
      await supabase
        .from('documents')
        .update({
          processing_status: 'failed',
          page_count: pageCount,
          chunk_count: 0,
          error_code: 'NO_EXTRACTABLE_TEXT',
          error_message: msg,
        })
        .eq('id', documentId)
        .eq('user_id', user.id);

      return jsonResponse(req, {
        status: 'failed',
        errorCode: 'NO_EXTRACTABLE_TEXT',
        error: msg,
      }, 422);
    }

    const embeddings = await embedTexts(chunks.map((c) => c.content));

    // Clear previous chunks (supports safe retry without duplicates)
    await supabase
      .from('document_chunks')
      .delete()
      .eq('document_id', documentId)
      .eq('user_id', user.id);

    // Insert chunks in batches
    const rows = chunks.map((chunk, i) => ({
      document_id: documentId,
      user_id: user.id,
      content: chunk.content,
      page_number: chunk.pageNumber,
      chunk_index: chunk.chunkIndex,
      embedding: `[${embeddings[i].join(',')}]`,
    }));

    const batchSize = 25;
    for (let i = 0; i < rows.length; i += batchSize) {
      const { error: insertErr } = await supabase
        .from('document_chunks')
        .insert(rows.slice(i, i + batchSize));
      if (insertErr) {
        throw new HttpError('Failed to save indexed document passages.', 500);
      }
    }

    const { data: updatedDoc, error: updErr } = await supabase
      .from('documents')
      .update({
        processing_status: 'ready',
        page_count: pageCount,
        chunk_count: chunks.length,
        error_code: null,
        error_message: null,
      })
      .eq('id', documentId)
      .eq('user_id', user.id)
      .select()
      .single();

    if (updErr) {
      throw new HttpError('Failed to finalize document status.', 500);
    }

    return jsonResponse(req, { status: 'ready', document: updatedDoc }, 200);
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    const message =
      err instanceof HttpError
        ? err.message
        : 'Unable to process this PDF right now. Please try again.';

    if (supabaseRef && documentId && userId) {
      await supabaseRef
        .from('documents')
        .update({
          processing_status: 'failed',
          error_code: status === 429 ? 'RATE_LIMITED' : 'PROCESSING_ERROR',
          error_message: message.slice(0, 900),
        })
        .eq('id', documentId)
        .eq('user_id', userId);
    }

    return jsonResponse(req, { error: message }, status);
  }
});
