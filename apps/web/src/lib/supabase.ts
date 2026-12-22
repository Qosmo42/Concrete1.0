import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type UserRole = 'member' | 'gym_owner' | 'admin';

export interface UserProfile {
  id: string;
  email: string;
  display_name: string;
  role: UserRole;
  preferred_unit?: 'kg' | 'lb';
  preferred_locale?: 'zh-HK' | 'en';
}

export interface DbGymRow {
  id: string;
  chain: '247' | 'anytime' | 'efx24' | 'snap' | 'go24' | 'pure' | 'independent';
  name_zh: string;
  name_en: string;
  region: 'hk-island' | 'kowloon' | 'new-territories' | 'islands';
  district: string;
  mtr_zh: string;
  mtr_en: string;
  address?: string;
  drop_in_hkd: number;
  monthly_hkd: number;
  chalk_ok: boolean;
  combo_rack: boolean;
  calibrated_plates: boolean;
  open_24h: boolean;
  tags: string[];
  note_zh: string;
  note_en: string;
  whatsapp_contact?: string;
  ig_handle?: string;
  opening_hours?: string;
  claim_target_id?: string | null;
  status: 'pending' | 'approved' | 'rejected';
  verified: boolean;
  submitted_by?: string | null;
  owner_proof: string;
  admin_review_note?: string;
  reviewed_at?: string | null;
  created_at?: string;
}

export interface DbGymRatingSummary {
  gym_id: string;
  avg_rating: number;
  rating_count: number;
  avg_rack: number | null;
  avg_queue: number | null;
  avg_vibe: number | null;
}

export interface DbGymReview {
  gym_id: string;
  user_id: string;
  stars: number;
  rack_score?: number | null;
  queue_score?: number | null;
  vibe_score?: number | null;
  comment: string;
  reviewer_name?: string;
  updated_at: string;
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';

let cachedClient: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(
    supabaseUrl &&
      supabaseAnonKey &&
      !supabaseUrl.includes('YOUR_PROJECT_ID') &&
      !supabaseAnonKey.includes('YOUR_SUPABASE_ANON_KEY'),
  );
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!cachedClient) {
    cachedClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return cachedClient;
}
