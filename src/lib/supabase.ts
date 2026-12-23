import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const supabasePublishableKey =
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() || '';

const parsedMaxMb = Number(import.meta.env.VITE_MAX_UPLOAD_MB);
export const MAX_UPLOAD_MB =
  Number.isFinite(parsedMaxMb) && parsedMaxMb >= 1 && parsedMaxMb <= 50 ? parsedMaxMb : 15;
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
export const STORAGE_BUCKET = 'brainvault-documents';
export const GOOGLE_AUTH_ENABLED =
  String(import.meta.env.VITE_ENABLE_GOOGLE_AUTH || '').toLowerCase() === 'true';

function validateConfig(): string | null {
  const missing: string[] = [];
  if (!supabaseUrl) missing.push('VITE_SUPABASE_URL');
  if (!supabasePublishableKey) missing.push('VITE_SUPABASE_PUBLISHABLE_KEY');

  if (missing.length > 0) {
    return `Missing required Supabase configuration: ${missing.join(', ')}. Add them in your environment secrets to enable authentication, database, storage, and AI features.`;
  }

  try {
    const parsed = new URL(supabaseUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return 'VITE_SUPABASE_URL must be a valid HTTP or HTTPS URL.';
    }
  } catch {
    return 'VITE_SUPABASE_URL is not a valid URL.';
  }

  return null;
}

export const supabaseConfigError: string | null = validateConfig();
export const isSupabaseConfigured: boolean = supabaseConfigError === null;

let clientInstance: SupabaseClient | null = null;

if (isSupabaseConfigured) {
  clientInstance = createClient(supabaseUrl, supabasePublishableKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
} else {
  console.warn(`[BrainVault] ${supabaseConfigError}`);
}

export const supabase: SupabaseClient | null = clientInstance;

export function requireSupabase(): SupabaseClient {
  if (!clientInstance) {
    throw new Error(
      supabaseConfigError ||
        'Supabase is not configured. Please set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.'
    );
  }
  return clientInstance;
}

/**
 * Converts raw Supabase / Postgres / network errors into safe, friendly messages
 * without leaking SQL internals, keys, or table structures.
 */
export function toUserErrorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const raw =
    err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
      ? err.message
      : typeof err === 'string'
        ? err
        : '';

  const lower = raw.toLowerCase();
  if (!raw) return fallback;
  if (lower.includes('invalid login credentials')) return 'Incorrect email address or password.';
  if (lower.includes('user already registered') || lower.includes('already exists')) {
    return 'An account with this email address already exists.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Please confirm your email address using the link we sent before signing in.';
  }
  if (lower.includes('password should be at least')) {
    return 'Password must be at least 8 characters long.';
  }
  if (lower.includes('jwt expired') || lower.includes('invalid jwt') || lower.includes('session')) {
    return 'Your session has expired. Please sign in again.';
  }
  if (lower.includes('row-level security') || lower.includes('permission denied')) {
    return 'You do not have permission to perform this action.';
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'Unable to connect to Supabase. Please check your network and try again.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests') || lower.includes('429')) {
    return 'Too many requests right now. Please wait a moment and try again.';
  }
  if (lower.includes('missing required supabase configuration')) return raw;
  return raw.length <= 220 ? raw : fallback;
}
