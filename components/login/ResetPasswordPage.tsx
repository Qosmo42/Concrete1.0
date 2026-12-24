import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowRight, Check, CheckCircle2, Loader2, Lock, ShieldAlert } from 'lucide-react';
import { supabase } from '../../integrations/supabase/client';
import { MIN_PASSWORD_LENGTH, scorePassword, validateNewPassword } from '../../lib/passwordStrength';
import AuthShell from './AuthShell';
import AuthField from './AuthField';
import { AUTH_NOTICE_KEY } from './loginContent';

interface Props {
  /** message from an expired / used link, detected before the app started */
  linkError?: string | null;
  /** called once the flow is over (success or "request a new link") */
  onFinished: () => void;
}

type Phase = 'checking' | 'ready' | 'invalid' | 'done';

/** Lets a person with a valid recovery session choose a new password. */
const ResetPasswordPage: React.FC<Props> = ({ linkError, onFinished }) => {
  const [phase, setPhase] = useState<Phase>(linkError ? 'invalid' : 'checking');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The recovery link creates a session; wait briefly for the client to finish reading the URL.
  useEffect(() => {
    if (linkError) return;
    let cancelled = false;
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && !cancelled) setPhase('ready');
    });
    (async () => {
      for (let i = 0; i < 20 && !cancelled; i++) {
        const { data } = await supabase.auth.getSession();
        if (data.session) { setPhase('ready'); return; }
        await new Promise((r) => setTimeout(r, 300));
      }
      if (!cancelled) setPhase((p) => (p === 'checking' ? 'invalid' : p));
    })();
    return () => { cancelled = true; sub.subscription.unsubscribe(); };
  }, [linkError]);

  const strength = useMemo(() => scorePassword(password), [password]);
  const validation = touched ? validateNewPassword(password, confirm) : null;
  const confirmMismatch = touched && confirm.length > 0 && password !== confirm ? 'The two passwords do not match.' : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setError(null);
    if (validateNewPassword(password, confirm)) return;
    setSaving(true);
    try {
      const { error: authError } = await supabase.auth.updateUser({ password });
      if (authError) {
        if (/same|different/i.test(authError.message)) setError('Your new password must be different from the old one.');
        else if (/weak|short|characters/i.test(authError.message)) setError(authError.message);
        else if (/session|expired|jwt|not authenticated/i.test(authError.message)) { setPhase('invalid'); return; }
        else setError('We could not update your password. Please try again.');
        return;
      }
      try { sessionStorage.setItem(AUTH_NOTICE_KEY, 'Password updated. Sign in with your new password.'); } catch { /* ignore */ }
      setPhase('done');
      await supabase.auth.signOut(); // end the temporary recovery session
      onFinished();
    } catch {
      setError('Network problem. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  if (phase === 'checking') {
    return (
      <AuthShell heading="Verifying your link" subtitle="One moment please">
        <div className="wl-card" role="status"><div className="wl-center"><Loader2 className="wl-spin" size={28} aria-hidden="true" /><p className="wl-muted">Checking your reset link…</p></div></div>
      </AuthShell>
    );
  }

  if (phase === 'invalid') {
    return (
      <AuthShell heading="Link not valid" subtitle="This reset link cannot be used" icon={<ShieldAlert size={28} strokeWidth={1.8} aria-hidden="true" />}>
        <div className="wl-card" role="alert">
          <div className="wl-alert"><AlertCircle size={18} aria-hidden="true" /><span>{linkError ?? 'This reset link is invalid, expired or was already used.'}</span></div>
          <a className="wl-submit wl-linkbtn" href="#/forgot-password" onClick={onFinished}><span>Request a new link</span><ArrowRight className="arrow" size={20} aria-hidden="true" /></a>
        </div>
        <a className="wl-back" href="#/login" onClick={onFinished}>Back to sign in</a>
      </AuthShell>
    );
  }

  if (phase === 'done') {
    return (
      <AuthShell heading="Password updated" subtitle="You can now sign in" icon={<CheckCircle2 size={28} strokeWidth={1.8} aria-hidden="true" />}>
        <div className="wl-card" role="status"><div className="wl-center"><Loader2 className="wl-spin" size={24} aria-hidden="true" /><p className="wl-muted">Taking you to sign in…</p></div></div>
      </AuthShell>
    );
  }

  const checks = [
    { ok: password.length >= MIN_PASSWORD_LENGTH, text: `At least ${MIN_PASSWORD_LENGTH} characters` },
    { ok: /[a-z]/.test(password) && /[A-Z]/.test(password), text: 'Upper and lower case letters' },
    { ok: /\d/.test(password) || /[^A-Za-z0-9]/.test(password), text: 'A number or symbol' },
  ];

  return (
    <AuthShell heading="Choose a new password" subtitle="Use something you do not use anywhere else">
      <div className="wl-card">
        <form noValidate onSubmit={submit} aria-busy={saving}>
          {error && <div className="wl-alert" role="alert"><AlertCircle size={18} aria-hidden="true" /><span>{error}</span></div>}
          <AuthField label="New password" icon={<Lock size={18} />} password name="new-password" autoComplete="new-password" placeholder="At least 8 characters"
            value={password} onValueChange={setPassword} disabled={saving} error={touched && validation && !confirmMismatch && validation !== 'The two passwords do not match.' ? validation : null}
            hint={(
              <div>
                <div className="wl-meter" role="meter" aria-label="Password strength" aria-valuemin={0} aria-valuemax={4} aria-valuenow={strength.score} aria-valuetext={strength.label}>
                  {[1, 2, 3, 4].map((i) => <span key={i} className={i <= strength.score && password ? `on s${strength.score}` : ''} />)}
                </div>
                <p className="wl-meter-label">{password ? strength.label : ' '}</p>
                <ul className="wl-checks">{checks.map((c) => <li key={c.text} className={c.ok ? 'ok' : ''}><Check size={13} aria-hidden="true" />{c.text}</li>)}</ul>
              </div>
            )} />
          <AuthField label="Confirm new password" icon={<Lock size={18} />} password name="confirm-password" autoComplete="new-password" placeholder="Repeat the password"
            value={confirm} onValueChange={setConfirm} disabled={saving} error={confirmMismatch} />
          <button type="submit" className="wl-submit" disabled={saving}>
            {saving ? (<><Loader2 className="wl-spin" size={20} aria-hidden="true" /><span>Updating…</span></>) : (<><span>Update password</span><ArrowRight className="arrow" size={20} aria-hidden="true" /></>)}
          </button>
        </form>
      </div>
    </AuthShell>
  );
};

export default ResetPasswordPage;
