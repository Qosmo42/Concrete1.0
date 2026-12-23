import { createClient, SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || '';
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseServiceRoleKey &&
    !supabaseUrl.includes('your-project') &&
    !supabaseServiceRoleKey.includes('your-service-role-key')
);

// Server-side admin client (NEVER expose service_role key to frontend/mobile)
export const supabaseAdmin: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
  : null;

export const supabaseAuthClient: SupabaseClient | null =
  isSupabaseConfigured && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      })
    : null;

export async function uploadToSupabaseStorage(params: {
  bucket: 'learning-materials' | 'question-attachments' | 'assessment-attachments' | 'student-submissions';
  path: string;
  buffer: Buffer;
  contentType: string;
}) {
  if (!supabaseAdmin) return null;
  const { data, error } = await supabaseAdmin.storage
    .from(params.bucket)
    .upload(params.path, params.buffer, {
      contentType: params.contentType,
      upsert: true,
    });
  if (error) throw new Error(`Supabase Storage upload failed: ${error.message}`);
  return data;
}

export async function getSupabaseSignedUrl(params: {
  bucket: 'learning-materials' | 'question-attachments' | 'assessment-attachments' | 'student-submissions';
  path: string;
  expiresInSeconds?: number;
  downloadName?: string;
}) {
  if (!supabaseAdmin) return null;
  const { data, error } = await supabaseAdmin.storage
    .from(params.bucket)
    .createSignedUrl(params.path, params.expiresInSeconds ?? 3600, {
      download: params.downloadName,
    });
  if (error) throw new Error(`Failed to generate signed URL: ${error.message}`);
  return data.signedUrl;
}

export async function refreshSupabaseAnalyticsViews() {
  if (!supabaseAdmin) return;
  const { error } = await supabaseAdmin.rpc('refresh_analytics_views');
  if (error) console.error('Failed to refresh Supabase analytics views:', error.message);
}
