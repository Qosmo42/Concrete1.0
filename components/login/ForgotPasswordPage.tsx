import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, KeyRound, Loader2, Mail } from 'lucide-react';
import { supabase } from '../../integrations/supabase/client';
import { loginSchema } from '../../lib/validations';
import AuthShell from './AuthShell';
import AuthField from './AuthField';

const RESEND_SECONDS = 60;

const emailError = (email: string): string | null => {
  const probe = loginSchema.safeParse({ email, password: 'placeholder-ok' });
  return probe.success ? null : (probe.error?.errors?.[0]?.message ?? 'Enter a valid email address.');
};

/** Requests a password-reset email through Supabase Auth. */
const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [touched, setTouched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setTouched(true);
    setError(null);
    const invalid = emailError(email);
    if (invalid) return;
    setLoading(true);
    try {
      const { error: authError } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/` });
      if (authError) {
        const status = (authError as { status?: number }).status;
        if (status === 429 || /rate limit|too many/i.test(authError.message)) {
          setError('Too many reset requests. Please wait a few minutes and try again.');
        } else {
          setError('We could not send the reset email right now. Please try again shortly.');
        }
        return;
      }
      // Always the same confirmation, whether or not the address has an account (no account enumeration).
      setSentTo(email.trim());
      setCooldown(RESEND_SECONDS);
    } catch {
      setError('Network problem. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  const fieldError = touched ? emailError(email) : null;

  return (
    <AuthShell heading={sentTo ? 'Check your email' : 'Reset your password'} subtitle={sentTo ? 'We have sent you reset instructions' : 'We will email you a secure reset link'} icon={sentTo ? <Mail size={28} strokeWidth={1.8} aria-hidden="true" /> : <KeyRound size={28} strokeWidth={1.8} aria-hidden="true" />}>
      <div className="wl-card">
        {sentTo ? (
          <div role="status">
            <div className="wl-ok"><CheckCircle2 size={18} aria-hidden="true" /><span>If <b>{sentTo}</b> belongs to a CRM account, a reset link is on its way. It can take a couple of minutes; check spam too.</span></div>
            <p className="wl-muted">The link works once and expires after a short time. Opening it lets you choose a new password.</p>
            <button type="button" className="wl-submit wl-secondary" disabled={loading || cooldown > 0} onClick={() => void send()}>
              {loading ? <Loader2 className="wl-spin" size={18} aria-hidden="true" /> : null}
              <span>{cooldown > 0 ? `Send again in ${cooldown}s` : 'Send the email again'}</span>
            </button>
          </div>
        ) : (
          <form noValidate onSubmit={send} aria-busy={loading}>
            {error && <div className="wl-alert" role="alert"><AlertCircle size={18} aria-hidden="true" /><span>{error}</span></div>}
            <AuthField label="Email / Login ID" icon={<Mail size={18} />} type="email" name="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false}
              placeholder="admin@waruwenjo.com" value={email} onValueChange={setEmail} disabled={loading} error={fieldError} onBlur={() => setTouched(true)} />
            <button type="submit" className="wl-submit" disabled={loading}>
              {loading ? (<><Loader2 className="wl-spin" size={20} aria-hidden="true" /><span>Sending…</span></>) : (<><span>Send reset link</span><ArrowRight className="arrow" size={20} aria-hidden="true" /></>)}
            </button>
          </form>
        )}
      </div>
      <a className="wl-back" href="#/login"><ArrowLeft size={16} aria-hidden="true" /> Back to sign in</a>
    </AuthShell>
  );
};

export default ForgotPasswordPage;
