// Detects a Supabase password-recovery link BEFORE the app (and the Supabase client) consume the URL.
// Import this module first in index.tsx: it reads the URL synchronously at load time.
//
// A recovery email opens  https://<site>/#access_token=...&type=recovery   (implicit flow)
// or                      https://<site>/?code=...&type=recovery           (PKCE),
// and an expired / used link comes back as  #error=access_denied&error_code=otp_expired.
// Without this, the app would see the freshly created recovery session and open the dashboard
// instead of asking for the new password.

export interface RecoveryLinkInfo {
  /** the URL is a password-recovery link (valid or not) */
  isRecovery: boolean;
  /** the link was rejected by Supabase (expired, already used, ...) */
  error: string | null;
}

const params = (fragmentOrQuery: string): URLSearchParams =>
  new URLSearchParams(fragmentOrQuery.replace(/^[#?]/, '').replace(/^\//, ''));

export const parseRecoveryLink = (hash: string, search: string): RecoveryLinkInfo => {
  const h = params(hash);
  const q = params(search);
  const type = h.get('type') ?? q.get('type');
  const errorCode = h.get('error_code') ?? q.get('error_code');
  const errorDescription = h.get('error_description') ?? q.get('error_description');
  const hasError = !!(h.get('error') ?? q.get('error')) && (errorCode === 'otp_expired' || type === 'recovery' || /recover|reset|expired/i.test(errorDescription ?? ''));
  const isRecovery = type === 'recovery' || hasError;
  let error: string | null = null;
  if (hasError) {
    error = errorCode === 'otp_expired'
      ? 'This reset link has expired or was already used. Request a new one.'
      : (errorDescription ? errorDescription.replace(/\+/g, ' ') : 'This reset link is not valid. Request a new one.');
  }
  return { isRecovery, error };
};

export const RECOVERY_LINK: RecoveryLinkInfo =
  typeof window === 'undefined' ? { isRecovery: false, error: null } : parseRecoveryLink(window.location.hash, window.location.search);
