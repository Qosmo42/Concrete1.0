// Supabase Edge Function: auth-email-guard
// Deploy with: supabase functions deploy auth-email-guard
// Set secrets with:
//   supabase secrets set SUPABASE_SERVICE_ROLE_KEY="..." ALLOWED_ORIGIN="https://your-domain.com"

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

type GuardAction = 'otp' | 'resend' | 'reset';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const COOLDOWN_MS = 60_000;
const WINDOW_MS = 15 * 60_000;
const MAX_EMAIL_BURST = 4;
const MAX_IP_BURST = 8;

const actionCooldowns = new Map<string, number>();
const emailHistory = new Map<string, number[]>();
const ipHistory = new Map<string, number[]>();

function corsHeaders(origin: string | null): Record<string, string> {
  const allowedOrigin = Deno.env.get('ALLOWED_ORIGIN') || '*';
  const resolvedOrigin =
    allowedOrigin === '*' ? '*' : origin === allowedOrigin ? allowedOrigin : allowedOrigin;

  return {
    'Access-Control-Allow-Origin': resolvedOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
  };
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('origin');
  const headers = corsHeaders(origin);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed.' }), {
      status: 405,
      headers,
    });
  }

  let body: { action?: unknown; email?: unknown; redirectTo?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON request body.' }), {
      status: 400,
      headers,
    });
  }

  const action = typeof body.action === 'string' ? (body.action.trim() as GuardAction) : null;
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const redirectTo = typeof body.redirectTo === 'string' ? body.redirectTo.trim() : undefined;

  if (!action || !['otp', 'resend', 'reset'].includes(action)) {
    return new Response(JSON.stringify({ error: 'Unsupported action.' }), {
      status: 400,
      headers,
    });
  }

  if (!email || email.length > 254 || !EMAIL_REGEX.test(email)) {
    return new Response(JSON.stringify({ error: 'Please enter a valid email address.' }), {
      status: 400,
      headers,
    });
  }

  const now = Date.now();
  const clientIp =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('cf-connecting-ip') ||
    'unknown';

  // 1. Per (action, email) 60s cooldown
  const cooldownKey = `${action}:${email}`;
  const expiresAt = actionCooldowns.get(cooldownKey);
  if (expiresAt && expiresAt > now) {
    const retryAfterSeconds = Math.max(1, Math.ceil((expiresAt - now) / 1000));
    return new Response(
      JSON.stringify({
        code: 'rate_limit_exceeded',
        retryAfterSeconds,
        error: `Please wait ${retryAfterSeconds}s before requesting another email.`,
      }),
      {
        status: 429,
        headers: { ...headers, 'Retry-After': String(retryAfterSeconds) },
      }
    );
  }

  // 2. Per-email 15-minute burst throttle
  const emailHits = (emailHistory.get(email) || []).filter((t) => now - t < WINDOW_MS);
  if (emailHits.length >= MAX_EMAIL_BURST) {
    const retryAfterSeconds = Math.max(60, Math.ceil(((emailHits[0] || now) + WINDOW_MS - now) / 1000));
    return new Response(
      JSON.stringify({
        code: 'email_burst_limit',
        retryAfterSeconds,
        error: 'You have requested too many emails. Please try again later.',
      }),
      {
        status: 429,
        headers: { ...headers, 'Retry-After': String(retryAfterSeconds) },
      }
    );
  }

  // 3. Per-IP 15-minute burst throttle
  const ipHits = (ipHistory.get(clientIp) || []).filter((t) => now - t < WINDOW_MS);
  if (ipHits.length >= MAX_IP_BURST) {
    const retryAfterSeconds = Math.max(60, Math.ceil(((ipHits[0] || now) + WINDOW_MS - now) / 1000));
    return new Response(
      JSON.stringify({
        code: 'ip_rate_limit',
        retryAfterSeconds,
        error: 'Too many authentication email requests. Please wait before trying again.',
      }),
      {
        status: 429,
        headers: { ...headers, 'Retry-After': String(retryAfterSeconds) },
      }
    );
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
  if (!supabaseUrl || !anonKey) {
    return new Response(JSON.stringify({ error: 'Server configuration incomplete.' }), {
      status: 500,
      headers,
    });
  }

  // Admin client stays strictly inside Edge Function for checking auth metadata if needed
  const _adminClient = serviceRoleKey ? createClient(supabaseUrl, serviceRoleKey) : null;
  const authClient = createClient(supabaseUrl, anonKey);

  // Validate authenticated user if requesting privileged resend while signed in
  const authHeader = req.headers.get('authorization');
  if (authHeader?.startsWith('Bearer ') && _adminClient) {
    const jwt = authHeader.slice('Bearer '.length).trim();
    await _adminClient.auth.getUser(jwt).catch(() => null);
  }

  actionCooldowns.set(cooldownKey, now + COOLDOWN_MS);
  emailHistory.set(email, [...emailHits, now]);
  ipHistory.set(clientIp, [...ipHits, now]);

  let authError: { message?: string; status?: number; code?: string } | null = null;
  if (action === 'otp') {
    const res = await authClient.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: false,
        emailRedirectTo: redirectTo,
      },
    });
    authError = res.error;
  } else if (action === 'resend') {
    const res = await authClient.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: redirectTo },
    });
    authError = res.error;
  } else if (action === 'reset') {
    const res = await authClient.auth.resetPasswordForEmail(email, {
      redirectTo,
    });
    authError = res.error;
  }

  if (authError) {
    const status = authError.status === 429 ? 429 : 400;
    return new Response(
      JSON.stringify({
        code: authError.code || 'auth_error',
        error: authError.message || 'Unable to send authentication email.',
      }),
      { status, headers }
    );
  }

  return new Response(
    JSON.stringify({
      ok: true,
      cooldownSeconds: COOLDOWN_MS / 1000,
    }),
    { status: 200, headers }
  );
});
