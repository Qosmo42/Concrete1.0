import type { Session, User } from '@supabase/supabase-js';
import { requireSupabase, toUserErrorMessage } from '../lib/supabase';
import type { UserPreferences, UserProfile } from '../types';
import type { Database } from '../types/database.types';

type ProfileRow = Database['public']['Tables']['profiles']['Row'];

function mapProfile(row: ProfileRow | null, user: User): UserProfile {
  const defaultPrefs: UserPreferences = {
    theme: 'light',
    notifications: {
      documentProcessed: true,
      summaryReady: true,
      weeklyDigest: false,
    },
  };

  return {
    uid: user.id,
    displayName:
      row?.full_name ||
      (user.user_metadata?.full_name as string | undefined) ||
      user.email?.split('@')[0] ||
      'BrainVault User',
    email: user.email || '',
    createdAt: row?.created_at || user.created_at || new Date().toISOString(),
    preferences: {
      theme: row?.theme_preference || defaultPrefs.theme,
      notifications: {
        ...defaultPrefs.notifications,
        ...(row?.notification_preferences || {}),
      },
    },
  };
}

export async function getCurrentSession(): Promise<Session | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.auth.getSession();
  if (error) throw new Error(toUserErrorMessage(error, 'Unable to read session.'));
  return data.session;
}

export async function fetchProfile(user: User): Promise<UserProfile> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, avatar_url, theme_preference, notification_preferences, created_at, updated_at')
    .eq('id', user.id)
    .maybeSingle();

  if (error) {
    throw new Error(toUserErrorMessage(error, 'Unable to load your profile.'));
  }

  return mapProfile(data as ProfileRow | null, user);
}

export async function signUpWithEmail(
  fullName: string,
  email: string,
  password: string
): Promise<{ user: UserProfile | null; needsEmailConfirmation: boolean }> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
    options: {
      data: { full_name: fullName.trim() },
      emailRedirectTo: `${window.location.origin}/dashboard`,
    },
  });

  if (error) throw new Error(toUserErrorMessage(error, 'Registration failed.'));
  if (!data.user) {
    throw new Error('Account could not be created. Please try again.');
  }

  if (!data.session) {
    return { user: null, needsEmailConfirmation: true };
  }

  const profile = await fetchProfile(data.user);
  return { user: profile, needsEmailConfirmation: false };
}

export async function signInWithEmail(email: string, password: string): Promise<UserProfile> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });

  if (error || !data.user) {
    throw new Error(toUserErrorMessage(error, 'Incorrect email address or password.'));
  }

  return fetchProfile(data.user);
}

export async function signInWithGoogle(): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${window.location.origin}/dashboard`,
    },
  });
  if (error) {
    throw new Error(toUserErrorMessage(error, 'Google sign-in is not available.'));
  }
}

export async function signOut(): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.auth.signOut();
  if (error) throw new Error(toUserErrorMessage(error, 'Unable to sign out right now.'));
}

export async function requestPasswordReset(email: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: `${window.location.origin}/reset-password`,
  });
  if (error) throw new Error(toUserErrorMessage(error, 'Unable to send reset email.'));
}

export async function updatePassword(newPassword: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw new Error(toUserErrorMessage(error, 'Unable to update your password.'));
}

export async function updateProfile(
  userId: string,
  updates: {
    displayName?: string;
    preferences?: Partial<UserPreferences>;
  }
): Promise<UserProfile> {
  const supabase = requireSupabase();
  const payload: Database['public']['Tables']['profiles']['Update'] = {};
  if (updates.displayName !== undefined) {
    payload.full_name = updates.displayName.trim();
  }
  if (updates.preferences?.theme) {
    payload.theme_preference = updates.preferences.theme;
  }
  if (updates.preferences?.notifications) {
    payload.notification_preferences = {
      documentProcessed: Boolean(updates.preferences.notifications.documentProcessed),
      summaryReady: Boolean(updates.preferences.notifications.summaryReady),
      weeklyDigest: Boolean(updates.preferences.notifications.weeklyDigest),
    };
  }

  const { error } = await supabase
    .from('profiles')
    .update(payload)
    .eq('id', userId);

  if (error) throw new Error(toUserErrorMessage(error, 'Could not save profile changes.'));

  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error('Your session has expired. Please sign in again.');
  return fetchProfile(userData.user);
}

export async function exportUserData(userId: string): Promise<Record<string, unknown>> {
  const supabase = requireSupabase();
  const [profileRes, docsRes, notesRes, sumsRes, convsRes, msgsRes] = await Promise.all([
    supabase.from('profiles').select('id, full_name, avatar_url, theme_preference, notification_preferences, created_at, updated_at').eq('id', userId).maybeSingle(),
    supabase.from('documents').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(500),
    supabase.from('notes').select('*').eq('user_id', userId).order('updated_at', { ascending: false }).limit(500),
    supabase.from('summaries').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(500),
    supabase.from('conversations').select('*').eq('user_id', userId).order('updated_at', { ascending: false }).limit(500),
    supabase.from('messages').select('*').eq('user_id', userId).order('created_at', { ascending: true }).limit(2000),
  ]);

  return {
    exportedAt: new Date().toISOString(),
    profile: profileRes.data ?? null,
    documents: docsRes.data ?? [],
    notes: notesRes.data ?? [],
    summaries: sumsRes.data ?? [],
    conversations: convsRes.data ?? [],
    messages: msgsRes.data ?? [],
  };
}
