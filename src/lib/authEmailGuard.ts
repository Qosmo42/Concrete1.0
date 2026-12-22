import { supabase } from '../supabaseClient.js';

export type AuthEmailAction = 'signup' | 'otp' | 'resend' | 'reset';

export type AuthErrorCategory =
  | 'rate_limit_supabase'
  | 'rate_limit_smtp'
  | 'too_many_otp'
  | 'invalid_email'
  | 'invalid_otp'
  | 'expired_otp'
  | 'network'
  | 'smtp_config'
  | 'unverified_domain'
  | 'delivery_failure'
  | 'email_not_confirmed'
  | 'invalid_credentials'
  | 'unknown';

export interface ClassifiedAuthError {
  category: AuthErrorCategory;
  message: string;
  retryAfterSeconds?: number;
  isTransient?: boolean;
}

const COOLDOWN_STORAGE_PREFIX = 'lifeos_auth_cooldown_v1:';
export const DEFAULT_EMAIL_COOLDOWN_SECONDS = 60;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const OTP_6_DIGIT_REGEX = /^\d{6}$/;

// In-memory synchronous lock to prevent concurrent / double-click duplicate calls
const inFlightLocks = new Set<string>();

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  const normalized = normalizeEmail(email);
  return normalized.length > 0 && normalized.length <= 254 && EMAIL_REGEX.test(normalized);
}

export function normalizeOtpCode(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 6);
}

export function isValidSixDigitOtp(raw: string): boolean {
  return OTP_6_DIGIT_REGEX.test(raw.trim());
}

function getCooldownKey(action: AuthEmailAction, email: string): string {
  return `${COOLDOWN_STORAGE_PREFIX}${action}:${normalizeEmail(email) || 'global'}`;
}

export function getRemainingCooldownSeconds(action: AuthEmailAction, email: string): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(getCooldownKey(action, email));
    if (!raw) return 0;
    const expiresAt = Number(raw);
    if (!Number.isFinite(expiresAt)) return 0;
    const remainingMs = expiresAt - Date.now();
    if (remainingMs <= 0) {
      window.localStorage.removeItem(getCooldownKey(action, email));
      return 0;
    }
    return Math.ceil(remainingMs / 1000);
  } catch {
    return 0;
  }
}

export function setEmailCooldown(
  action: AuthEmailAction,
  email: string,
  seconds: number = DEFAULT_EMAIL_COOLDOWN_SECONDS
): number {
  const clamped = Math.max(1, Math.ceil(seconds));
  if (typeof window !== 'undefined') {
    try {
      const expiresAt = Date.now() + clamped * 1000;
      window.localStorage.setItem(getCooldownKey(action, email), String(expiresAt));
    } catch {
      // Ignore storage quota issues
    }
  }
  return clamped;
}

export function acquireAuthLock(lockKey: string): boolean {
  if (inFlightLocks.has(lockKey)) return false;
  inFlightLocks.add(lockKey);
  return true;
}

export function releaseAuthLock(lockKey: string): void {
  inFlightLocks.delete(lockKey);
}

/**
 * Classifies Supabase Auth, SMTP, OTP, and network errors into safe,
 * user-friendly messages without exposing internal credentials or stack details.
 */
export function classifySupabaseAuthError(
  err: unknown,
  context: 'signup' | 'login' | 'otp_send' | 'otp_verify' | 'resend' | 'reset' = 'login'
): ClassifiedAuthError {
  const obj = (err && typeof err === 'object' ? err : {}) as {
    message?: string;
    code?: string;
    status?: number;
  };
  const rawMessage = typeof err === 'string' ? err : obj.message || '';
  const msg = rawMessage.toLowerCase();
  const code = (obj.code || '').toLowerCase();
  const status = obj.status;

  // 1. Network interruption
  if (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('err_internet_disconnected') ||
    (typeof navigator !== 'undefined' && navigator.onLine === false)
  ) {
    return {
      category: 'network',
      message: 'Network connection interrupted. Please check your internet connection and try again.',
      isTransient: true,
    };
  }

  // 2. Expired OTP / Verification link
  if (
    code === 'otp_expired' ||
    msg.includes('otp_expired') ||
    msg.includes('token has expired') ||
    (msg.includes('expired') && (msg.includes('otp') || msg.includes('token') || msg.includes('code') || msg.includes('link')))
  ) {
    return {
      category: 'expired_otp',
      message: 'Your verification code has expired. Please request a new 6-digit code.',
    };
  }

  // 3. Invalid OTP
  if (
    context === 'otp_verify' &&
    (code === 'otp_disabled' ||
      msg.includes('invalid') ||
      msg.includes('token') ||
      msg.includes('otp') ||
      status === 400 ||
      status === 401 ||
      status === 403)
  ) {
    return {
      category: 'invalid_otp',
      message: 'Invalid verification code. Please check the 6-digit code in your email and try again.',
    };
  }

  // 4. Too many OTP / verification requests or Supabase email rate limit
  if (
    code === 'over_email_send_rate_limit' ||
    msg.includes('over_email_send_rate_limit') ||
    msg.includes('email rate limit exceeded') ||
    (msg.includes('for security purposes, you can only request this after') && msg.includes('second'))
  ) {
    const match = rawMessage.match(/(\d+)\s*second/i);
    if (match) {
      const parsedSeconds = Number(match[1]);
      const waitSeconds = Math.max(DEFAULT_EMAIL_COOLDOWN_SECONDS, parsedSeconds);
      return {
        category: 'rate_limit_supabase',
        message: `Please wait ${waitSeconds} seconds before requesting another verification email.`,
        retryAfterSeconds: waitSeconds,
      };
    }
    return {
      category: 'rate_limit_supabase',
      message:
        'Email sending limit reached on the Supabase email provider. Please wait a few minutes before requesting another verification email, or configure Custom SMTP in Supabase Dashboard.',
      retryAfterSeconds: 300,
    };
  }

  // 5. SMTP provider rate limit
  if (
    msg.includes('smtp') &&
    (msg.includes('rate') || msg.includes('limit') || msg.includes('quota') || msg.includes('421') || msg.includes('429'))
  ) {
    return {
      category: 'rate_limit_smtp',
      message: 'You have requested too many emails. Please try again after some time.',
      retryAfterSeconds: 120,
    };
  }

  // 6. General 429 / too many OTP or auth requests
  if (
    status === 429 ||
    code === 'over_request_rate_limit' ||
    msg.includes('too many requests') ||
    msg.includes('rate limit')
  ) {
    const match = rawMessage.match(/(\d+)\s*second/i);
    const waitSeconds = match
      ? Math.max(DEFAULT_EMAIL_COOLDOWN_SECONDS, Number(match[1]))
      : DEFAULT_EMAIL_COOLDOWN_SECONDS;
    return {
      category: 'too_many_otp',
      message: `Too many verification requests. Please wait ${waitSeconds} seconds and try again.`,
      retryAfterSeconds: waitSeconds,
    };
  }

  // 7. Unverified sender domain
  if (
    msg.includes('domain') && (msg.includes('not verified') || msg.includes('unverified') || msg.includes('sandbox')) ||
    msg.includes('sender') && (msg.includes('rejected') || msg.includes('verified'))
  ) {
    return {
      category: 'unverified_domain',
      message: 'Your verification email could not be delivered because the sender domain is not verified yet.',
    };
  }

  // 8. SMTP configuration error
  if (
    msg.includes('smtp') ||
    msg.includes('535') ||
    msg.includes('econnrefused') ||
    msg.includes('authentication failed') ||
    msg.includes('error sending confirmation email') ||
    msg.includes('error sending recovery email') ||
    msg.includes('error sending magic link')
  ) {
    return {
      category: 'smtp_config',
      message: 'Your verification email could not be delivered due to an email server configuration issue. Please try again later.',
    };
  }

  // 9. Generic email delivery failure
  if (msg.includes('unable to send') || msg.includes('failed to send') || msg.includes('delivery')) {
    return {
      category: 'delivery_failure',
      message: 'Your verification email could not be delivered. Please try again later.',
    };
  }

  // 10. Invalid email address
  if (
    code === 'validation_failed' && msg.includes('email') ||
    msg.includes('unable to validate email address') ||
    msg.includes('invalid email')
  ) {
    return {
      category: 'invalid_email',
      message: 'Please enter a valid email address.',
    };
  }

  // 11. Email not confirmed on login
  if (code === 'email_not_confirmed' || msg.includes('email not confirmed')) {
    return {
      category: 'email_not_confirmed',
      message: 'Please verify your email address before signing in. You can enter your 6-digit code or resend the email below.',
    };
  }

  // 12. Invalid login credentials
  if (code === 'invalid_credentials' || msg.includes('invalid login credentials')) {
    return {
      category: 'invalid_credentials',
      message: 'Incorrect email or password. Please check your credentials or sign in with a 6-digit email code.',
    };
  }

  // 13. Unregistered email when shouldCreateUser is false on OTP sign-in
  if (code === 'otp_disabled' || msg.includes('signups not allowed for otp')) {
    return {
      category: 'invalid_email',
      message: 'No account found for this email address. Please sign up first to verify your email.',
    };
  }

  return {
    category: 'unknown',
    message: rawMessage || 'Authentication request failed. Please try again.',
    isTransient: typeof status === 'number' && status >= 500,
  };
}

/**
 * Checks the optional trusted Express server-side throttling endpoint (/api/auth/email-guard)
 * when available, while gracefully falling back to client-side cooldown protection if running
 * in a static-only host. Never treats a 429 from the server as a fallback pass.
 */
export async function checkServerEmailThrottle(
  action: AuthEmailAction,
  email: string
): Promise<{ allowed: boolean; retryAfterSeconds?: number; message?: string }> {
  const normalized = normalizeEmail(email);
  const localWait = getRemainingCooldownSeconds(action, normalized);
  if (localWait > 0) {
    return {
      allowed: false,
      retryAfterSeconds: localWait,
      message: `Please wait ${localWait}s before requesting another email.`,
    };
  }

  try {
    const res = await fetch('/api/auth/email-guard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, email: normalized }),
    });

    if (res.status === 429) {
      const payload = (await res.json().catch(() => ({}))) as {
        retryAfterSeconds?: number;
        error?: string;
      };
      const retryAfter = Number(payload.retryAfterSeconds) || DEFAULT_EMAIL_COOLDOWN_SECONDS;
      setEmailCooldown(action, normalized, retryAfter);
      return {
        allowed: false,
        retryAfterSeconds: retryAfter,
        message:
          payload.error ||
          `Please wait ${retryAfter}s before requesting another verification email.`,
      };
    }

    if (res.status === 400) {
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      return {
        allowed: false,
        message: payload.error || 'Please enter a valid email address.',
      };
    }

    // 200 OK or non-Express static hosting (404/405): proceed
    return { allowed: true };
  } catch {
    // Static deployment without Express backend: rely on client cooldown + Supabase Auth limits
    return { allowed: true };
  }
}

/**
 * Exponential backoff ONLY for transient 5xx server failures (never for 429 rate-limits or 4xx errors).
 */
export async function runWithTransientRetry<T extends { error: unknown | null }>(
  operation: () => Promise<T>,
  maxRetries = 1
): Promise<T> {
  let attempt = 0;
  while (true) {
    const result = await operation();
    if (!result.error) return result;

    const status =
      typeof result.error === 'object' && result.error !== null && 'status' in result.error
        ? Number((result.error as { status?: number }).status)
        : 0;

    // Never retry 429 rate limits or 4xx validation/auth errors
    if (status === 429 || (status >= 400 && status < 500) || attempt >= maxRetries) {
      return result;
    }

    const classified = classifySupabaseAuthError(result.error);
    if (!classified.isTransient || classified.category === 'network') {
      return result;
    }

    attempt += 1;
    const delayMs = 600 * Math.pow(2, attempt - 1);
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
}

let otpRequestInProgress = false;

export interface RequestEmailOtpResult {
  success: boolean;
  reason?: 'REQUEST_IN_PROGRESS' | 'RATE_LIMITED' | 'AUTH_ERROR';
  message?: string;
  retryAfterSeconds?: number;
  data?: unknown;
}

export async function requestEmailOtp(
  email: string,
  options?: { shouldCreateUser?: boolean; emailRedirectTo?: string }
): Promise<RequestEmailOtpResult> {
  if (otpRequestInProgress) {
    return {
      success: false,
      reason: 'REQUEST_IN_PROGRESS',
    };
  }

  otpRequestInProgress = true;

  try {
    const normalizedEmail = normalizeEmail(email);
    if (!isValidEmail(normalizedEmail)) {
      return {
        success: false,
        reason: 'AUTH_ERROR',
        message: 'Please enter a valid email address.',
      };
    }

    const throttle = await checkServerEmailThrottle('otp', normalizedEmail);
    if (!throttle.allowed) {
      return {
        success: false,
        reason: 'RATE_LIMITED',
        retryAfterSeconds: throttle.retryAfterSeconds ?? DEFAULT_EMAIL_COOLDOWN_SECONDS,
        message: throttle.message || 'Please wait before requesting another 6-digit code.',
      };
    }

    const { data, error } = await supabase.auth.signInWithOtp(
      options
        ? { email: normalizedEmail, options }
        : { email: normalizedEmail }
    );

    if (error) {
      const classified = classifySupabaseAuthError(error, 'otp_send');
      const isRateLimited =
        /rate.?limit|too many requests|over_email_send_rate_limit/i.test(error.message) ||
        error.status === 429 ||
        classified.category === 'rate_limit_supabase' ||
        classified.category === 'rate_limit_smtp' ||
        classified.category === 'too_many_otp';

      if (classified.retryAfterSeconds) {
        setEmailCooldown('otp', normalizedEmail, classified.retryAfterSeconds);
      }

      return {
        success: false,
        reason: isRateLimited ? 'RATE_LIMITED' : 'AUTH_ERROR',
        retryAfterSeconds: classified.retryAfterSeconds,
        message: classified.message || error.message,
      };
    }

    setEmailCooldown('otp', normalizedEmail, DEFAULT_EMAIL_COOLDOWN_SECONDS);
    return {
      success: true,
      data,
    };
  } finally {
    otpRequestInProgress = false;
  }
}
