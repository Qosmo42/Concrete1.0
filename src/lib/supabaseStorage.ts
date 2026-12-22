import { supabase } from '../supabaseClient.js';

export const STORAGE_BUCKET = 'app-files';
const SIGNED_URL_EXPIRY_SECONDS = 3600;
const SIGNED_URL_CACHE_BUFFER_MS = 5 * 60 * 1000;

interface CachedSignedUrl {
  url: string;
  expiresAt: number;
}

const signedUrlCache = new Map<string, CachedSignedUrl>();

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
  'text/plain': 'txt',
};

function sanitizeSegment(raw: string, fallback: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  return cleaned || fallback;
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${Math.random()
    .toString(36)
    .slice(2, 10)}`;
}

function resolveFileExtension(file: File): string {
  if (file.type && MIME_TO_EXT[file.type.toLowerCase()]) {
    return MIME_TO_EXT[file.type.toLowerCase()];
  }
  const parts = file.name.split('.');
  if (parts.length > 1) {
    const ext = parts[parts.length - 1].toLowerCase().replace(/[^a-z0-9]/g, '');
    if (ext) return ext.slice(0, 10);
  }
  return 'bin';
}

/**
 * Returns true when the value is a private Supabase Storage path inside `app-files`
 * rather than an external URL, data URI, blob URI, or empty string.
 */
export function isStorageFilePath(value: string | null | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('/')
  ) {
    return false;
  }
  return trimmed.includes('/');
}

/**
 * Builds a strict user-scoped storage path:
 * `${userId}/${featureName}/${itemId}/${uuid}.${extension}`
 */
export function buildUserStoragePath(
  userId: string,
  featureName: string,
  itemId: string,
  file: File
): string {
  const safeUid = userId.trim();
  if (!safeUid || safeUid.includes('/') || safeUid.includes('..')) {
    throw new Error('Authenticated user ID is required for storage uploads.');
  }
  const safeFeature = sanitizeSegment(featureName, 'files');
  const safeItem = sanitizeSegment(itemId, 'default');
  const uuid = generateUuid();
  const ext = resolveFileExtension(file);
  return `${safeUid}/${safeFeature}/${safeItem}/${uuid}.${ext}`;
}

/**
 * Uploads a file to the private `app-files` bucket under `${auth.uid()}/...`
 * and returns the stored path for saving in the database.
 */
export async function uploadUserFile(params: {
  featureName: string;
  itemId: string;
  file: File;
}): Promise<{ path?: string; error?: string }> {
  const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
  const authUserId = sessionData?.session?.user?.id;
  if (sessionErr || !authUserId) {
    return { error: 'Please sign in before uploading files.' };
  }

  let storagePath: string;
  try {
    storagePath = buildUserStoragePath(authUserId, params.featureName, params.itemId, params.file);
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Invalid storage file path.' };
  }

  const { data, error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(storagePath, params.file, {
      cacheControl: '3600',
      upsert: false,
      contentType: params.file.type || undefined,
    });

  if (error || !data?.path) {
    return { error: error?.message || 'Failed to upload file to storage.' };
  }

  return { path: data.path };
}

/**
 * Creates (and caches) a temporary signed URL for a private file path in `app-files`.
 * External URLs or data URIs are returned unchanged.
 */
export async function getSignedFileUrl(
  pathOrUrl: string,
  expiresInSeconds: number = SIGNED_URL_EXPIRY_SECONDS
): Promise<{ url?: string; error?: string }> {
  if (!pathOrUrl) return { url: '' };
  if (!isStorageFilePath(pathOrUrl)) {
    return { url: pathOrUrl };
  }

  const cached = signedUrlCache.get(pathOrUrl);
  if (cached && cached.expiresAt - SIGNED_URL_CACHE_BUFFER_MS > Date.now()) {
    return { url: cached.url };
  }

  const { data, error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .createSignedUrl(pathOrUrl, expiresInSeconds);

  if (error || !data?.signedUrl) {
    return { error: error?.message || 'Unable to generate signed file URL.' };
  }

  signedUrlCache.set(pathOrUrl, {
    url: data.signedUrl,
    expiresAt: Date.now() + expiresInSeconds * 1000,
  });

  return { url: data.signedUrl };
}

/**
 * Deletes a file from the private `app-files` bucket if it belongs to the signed-in user.
 */
export async function deleteUserFile(path: string): Promise<{ error?: string }> {
  if (!isStorageFilePath(path)) {
    return {};
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const authUserId = sessionData?.session?.user?.id;
  if (!authUserId) {
    return { error: 'Not authenticated.' };
  }

  if (!path.startsWith(`${authUserId}/`)) {
    return { error: 'Cannot delete file outside your user folder.' };
  }

  signedUrlCache.delete(path);
  const { error } = await supabase.storage.from(STORAGE_BUCKET).remove([path]);
  return error ? { error: error.message } : {};
}
